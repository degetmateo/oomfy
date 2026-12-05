import {
  MediaMigrationJobSummary,
  MediaMigrationKind,
  MediaMigrationStatsResponse,
  MediaMigrationStatus,
} from '@oomfy/shared';
import { Environment } from '../../config/Environment.js';
import { NotFoundError } from '../../errors/AppError.js';
import { CloudinaryStorageAdapter } from '../../infrastructure/adapters/CloudinaryStorageAdapter.js';
import { ImgBBStorageAdapter } from '../../infrastructure/adapters/ImgBBStorageAdapter.js';
import { MongoMediaMigrationQueries } from '../../infrastructure/repositories/mongo/MongoMediaMigrationQueries.js';
import { MediaMigrationWorker } from '../media/MediaMigrationWorker.js';

export class AdminMediaMigrationService {
  public static async getStats(): Promise<MediaMigrationStatsResponse> {
    const cloudinaryConfigured = CloudinaryStorageAdapter.isConfigured();
    const imgbbConfigured = ImgBBStorageAdapter.isConfigured();
    const activeUploadProvider = cloudinaryConfigured ? 'cloudinary' : imgbbConfigured ? 'imgbb' : 'none';
    const metrics = await MongoMediaMigrationQueries.getAggregatedMetrics();

    return {
      providers: {
        cloudinary_configured: cloudinaryConfigured,
        cloudinary_cloud_name: cloudinaryConfigured ? Environment.CLOUDINARY_CLOUD_NAME : null,
        imgbb_configured: imgbbConfigured,
        active_upload_provider: activeUploadProvider,
        migration_ready: cloudinaryConfigured && imgbbConfigured,
      },
      worker: MediaMigrationWorker.getRuntimeState(),
      ...metrics,
    };
  }

  public static async listJobs(filters: {
    status?: MediaMigrationStatus | null;
    kind?: MediaMigrationKind | null;
    limit?: number;
    offset?: number;
  }): Promise<{ items: MediaMigrationJobSummary[]; total: number }> {
    return MongoMediaMigrationQueries.listJobs(filters);
  }

  public static async retryAllFailed(): Promise<{ retried: number }> {
    const retried = await MongoMediaMigrationQueries.retryAllFailed();
    return { retried };
  }

  public static async retryJob(id: string): Promise<MediaMigrationJobSummary> {
    const updated = await MongoMediaMigrationQueries.retryJobById(id);
    if (!updated) {
      throw new NotFoundError('Job de migración no encontrado o no está en estado reintentable.');
    }
    return updated;
  }

  public static async runCycleNow() {
    return MediaMigrationWorker.runCycle({ ignoreMinAge: true, resetCircuit: true });
  }
}
