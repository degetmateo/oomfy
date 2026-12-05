import { MediaMigrationCycleResult } from '@oomfy/shared';
import { Environment } from '../../config/Environment.js';
import { CloudinaryStorageAdapter } from '../../infrastructure/adapters/CloudinaryStorageAdapter.js';
import { ImgBBStorageAdapter, ImgBBUploadError, ImgBBUploadResult } from '../../infrastructure/adapters/ImgBBStorageAdapter.js';
import { MongoMediaMigrationRepository } from '../../infrastructure/repositories/mongo/MongoMediaMigrationRepository.js';
import { MediaReferenceRewriter } from './MediaReferenceRewriter.js';

const BACKOFF_MINUTES = [5, 15, 60, 240, 720];
const LEASE_MS = 120_000;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;

export class MediaMigrationWorker {
  private static timer: NodeJS.Timeout | null = null;
  private static isCycleActive = false;
  private static circuitOpenUntil: number | null = null;
  private static lastCycleAt: string | null = null;
  private static lastCycleResult: MediaMigrationCycleResult | null = null;

  public static start(): void {
    const isTest = Environment.NODE_ENV === 'test' || process.env.VITEST === 'true';
    if (isTest || this.timer || !Environment.MEDIA_MIGRATION_ENABLED) return;
    if (!CloudinaryStorageAdapter.isConfigured() || !ImgBBStorageAdapter.isConfigured()) return;
    this.timer = setInterval(() => void this.runCycle(), Environment.MEDIA_MIGRATION_INTERVAL_MS);
    this.timer.unref?.();
    console.log(`🟩 Worker de migración Cloudinary -> ImgBB iniciado (${Environment.MEDIA_MIGRATION_INTERVAL_MS}ms).`);
  }

  public static stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public static resetRuntimeStateForTest(): void {
    this.stop();
    this.isCycleActive = false;
    this.circuitOpenUntil = null;
    this.lastCycleAt = null;
    this.lastCycleResult = null;
  }

  public static getRuntimeState() {
    return {
      enabled: Environment.MEDIA_MIGRATION_ENABLED,
      running: Boolean(this.timer),
      circuit_open_until: this.circuitOpenUntil && this.circuitOpenUntil > Date.now()
        ? new Date(this.circuitOpenUntil).toISOString()
        : null,
      interval_ms: Environment.MEDIA_MIGRATION_INTERVAL_MS,
      min_age_minutes: Environment.MEDIA_MIGRATION_MIN_AGE_MINUTES,
      grace_hours: Environment.MEDIA_MIGRATION_GRACE_HOURS,
      max_attempts: Environment.MEDIA_MIGRATION_MAX_ATTEMPTS,
      last_cycle_at: this.lastCycleAt,
      last_cycle_result: this.lastCycleResult,
    };
  }

  private static async transferToImgBB(cloudinaryUrl: string): Promise<ImgBBUploadResult> {
    try {
      return await ImgBBStorageAdapter.uploadFromUrl(cloudinaryUrl, 25_000);
    } catch (err: any) {
      if (err instanceof ImgBBUploadError && (err.isTimeout || err.isRateLimited)) throw err;
      const parsed = new URL(cloudinaryUrl);
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
        throw err;
      }
      const res = await fetch(cloudinaryUrl, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw err;
      const arrBuf = await res.arrayBuffer();
      if (arrBuf.byteLength > MAX_DOWNLOAD_BYTES) {
        throw new Error('La imagen excede el tamaño máximo permitible (15MB) para migrar.');
      }
      return ImgBBStorageAdapter.upload(Buffer.from(arrBuf), 25_000);
    }
  }

  public static async runCycle(options?: { ignoreMinAge?: boolean; resetCircuit?: boolean }): Promise<MediaMigrationCycleResult> {
    if (this.isCycleActive) {
      return {
        skipped_reason: 'cycle_already_running',
        migrated_job_id: null,
        cleaned_job_id: null,
        error: null,
        circuit_open_until: this.getRuntimeState().circuit_open_until,
      };
    }
    this.isCycleActive = true;
    if (options?.resetCircuit) this.circuitOpenUntil = null;
    const result: MediaMigrationCycleResult = {
      skipped_reason: null, migrated_job_id: null, cleaned_job_id: null, error: null, circuit_open_until: null,
    };

    try {
      const now = new Date();
      if (ImgBBStorageAdapter.isConfigured() && (!this.circuitOpenUntil || Date.now() >= this.circuitOpenUntil)) {
        const pending = await MongoMediaMigrationRepository.claimNextPending(now, LEASE_MS, Boolean(options?.ignoreMinAge));
        if (pending) {
          try {
            const imgbb = await this.transferToImgBB(pending.cloudinary_url);
            const { stillReferenced } = await MediaReferenceRewriter.rewrite(pending, imgbb);
            const deleteAfter = stillReferenced
              ? new Date(Date.now() + Environment.MEDIA_MIGRATION_GRACE_HOURS * 3_600_000)
              : new Date();
            await MongoMediaMigrationRepository.markMigratedGrace(pending.id, imgbb, deleteAfter);
            result.migrated_job_id = pending.id;
          } catch (err: any) {
            const msg = err?.message || 'Error migrando imagen a ImgBB.';
            result.error = msg;
            if (err instanceof ImgBBUploadError && (err.isTimeout || err.isRateLimited)) {
              this.circuitOpenUntil = Date.now() + Environment.MEDIA_MIGRATION_CIRCUIT_BREAKER_MS;
            }
            const delayMs = BACKOFF_MINUTES[Math.min(pending.attempts, BACKOFF_MINUTES.length - 1)] * 60_000;
            await MongoMediaMigrationRepository.markAttemptFailed(
              pending.id, pending.attempts, pending.max_attempts, msg, delayMs, 'pending_migration'
            );
          }
        }
      } else if (this.circuitOpenUntil && Date.now() < this.circuitOpenUntil) {
        result.skipped_reason = 'circuit_breaker_open';
      }

      if (CloudinaryStorageAdapter.isConfigured()) {
        const ready = await MongoMediaMigrationRepository.claimNextReadyForCleanup(new Date(), LEASE_MS);
        if (ready) {
          const destroyed = await CloudinaryStorageAdapter.destroy(ready.cloudinary_public_id);
          if (destroyed) {
            await MongoMediaMigrationRepository.markCompleted(ready.id);
            result.cleaned_job_id = ready.id;
          } else {
            const delayMs = BACKOFF_MINUTES[Math.min(ready.attempts, BACKOFF_MINUTES.length - 1)] * 60_000;
            await MongoMediaMigrationRepository.markAttemptFailed(
              ready.id, ready.attempts, ready.max_attempts, 'Fallo al destruir recurso en Cloudinary.', delayMs, 'migrated_grace'
            );
          }
        }
      }

      result.circuit_open_until = this.getRuntimeState().circuit_open_until;
      this.lastCycleAt = new Date().toISOString();
      this.lastCycleResult = result;
      return result;
    } finally {
      this.isCycleActive = false;
    }
  }
}
