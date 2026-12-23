import crypto from 'crypto';
import { v7 as uuidv7 } from 'uuid';
import {
  AdminCreateInviteInput, AdminInviteQueryInput, InviteCodeRecord,
  MemberInviteSummary, PublicSignupConfig, Role,
} from '@oomfy/shared';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, TooManyRequestsError } from '../../errors/AppError.js';
import { PostgresInviteCodeRepository } from '../../infrastructure/repositories/postgres/PostgresInviteCodeRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoSystemSettingsRepository } from '../../infrastructure/repositories/mongo/MongoSystemSettingsRepository.js';
import { Environment } from '../../config/Environment.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class InviteCodeService {
  private static generateRandomCode(): string {
    const bytes = crypto.randomBytes(8);
    let out = 'OOMFY-';
    for (let i = 0; i < 8; i++) {
      if (i === 4) out += '-';
      out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return out;
  }

  private static computeCooldownWindow(
    cooldownHours: number,
    globalResetAt: string | null | undefined,
    memberResetAt: string | null | undefined,
    latestInviteCreatedAt: string | null | undefined
  ): { canGenerate: boolean; nextAvailableAt: string | null } {
    if (!latestInviteCreatedAt) return { canGenerate: true, nextAvailableAt: null };
    const latestMs = Date.parse(latestInviteCreatedAt);
    const resetCandidates = [globalResetAt, memberResetAt]
      .filter((v): v is string => Boolean(v))
      .map((v) => Date.parse(v))
      .filter((n) => !Number.isNaN(n));
    const latestResetMs = resetCandidates.length > 0 ? Math.max(...resetCandidates) : 0;
    if (latestMs <= latestResetMs) return { canGenerate: true, nextAvailableAt: null };
    const nextMs = latestMs + cooldownHours * 3_600_000;
    if (Date.now() >= nextMs) return { canGenerate: true, nextAvailableAt: null };
    return { canGenerate: false, nextAvailableAt: new Date(nextMs).toISOString() };
  }

  public static async getPublicSignupConfig(): Promise<PublicSignupConfig> {
    const s = await SystemSettingsService.getSettings();
    const siteKey = Environment.TURNSTILE_SITE_KEY || null;
    return {
      disable_signups: s.disable_signups,
      invite_only_signups: s.invite_only_signups,
      turnstile_site_key: siteKey,
      turnstile_enabled: Boolean(Environment.TURNSTILE_ENABLED && siteKey),
    };
  }

  public static async getMemberSummary(userId: string, role: Role): Promise<MemberInviteSummary> {
    const [settings, codes, memberDoc, latestMemberCode] = await Promise.all([
      SystemSettingsService.getSettings(),
      PostgresInviteCodeRepository.listByCreator(userId, 50),
      MongoMemberRepository.getRawInviteMeta(userId),
      PostgresInviteCodeRepository.findLatestMemberInviteSince(userId, null),
    ]);
    const isAdmin = role === 'admin';
    const cooldown = isAdmin
      ? { canGenerate: true, nextAvailableAt: null }
      : this.computeCooldownWindow(
          settings.member_invite_cooldown_hours,
          settings.invite_cooldown_global_reset_at,
          memberDoc?.invite_cooldown_reset_at,
          latestMemberCode?.created_at
        );
    return {
      invite_only_signups: settings.invite_only_signups,
      allow_member_invites: settings.allow_member_invites,
      cooldown_hours: settings.member_invite_cooldown_hours,
      can_generate: (isAdmin || settings.allow_member_invites) && cooldown.canGenerate,
      next_available_at: cooldown.nextAvailableAt,
      invited_count: codes.filter((c) => c.status === 'used').length,
      codes,
    };
  }

  public static async generateForMember(user: { id: string; username: string; role: Role }): Promise<InviteCodeRecord> {
    const settings = await SystemSettingsService.getSettings();
    if (user.role !== 'admin' && !settings.allow_member_invites) {
      throw new ForbiddenError('Los miembros no tienen habilitada la creación de códigos de invitación.');
    }
    if (user.role !== 'admin') {
      const summary = await this.getMemberSummary(user.id, user.role);
      if (!summary.can_generate) {
        const when = summary.next_available_at ? new Date(summary.next_available_at).toLocaleString('es-AR') : 'más tarde';
        throw new TooManyRequestsError(`Debes esperar antes de generar otra invitación (disponible: ${when}).`);
      }
    }
    const [created] = await PostgresInviteCodeRepository.createMany([{
      id: uuidv7(), code: this.generateRandomCode(), created_by_id: user.id,
      created_by_username: user.username, created_by_role: user.role, is_admin_created: user.role === 'admin', created_at: new Date(),
    }]);
    return created;
  }

  public static async createByAdmin(admin: { id: string; username: string; role: Role }, input: AdminCreateInviteInput): Promise<InviteCodeRecord[]> {
    const now = new Date();
    const docs = input.code
      ? [{ id: uuidv7(), code: input.code, created_by_id: admin.id, created_by_username: admin.username, created_by_role: admin.role, is_admin_created: true, created_at: now }]
      : Array.from({ length: input.count || 1 }, () => ({
          id: uuidv7(), code: this.generateRandomCode(), created_by_id: admin.id,
          created_by_username: admin.username, created_by_role: admin.role, is_admin_created: true, created_at: now,
        }));
    try {
      return await PostgresInviteCodeRepository.createMany(docs);
    } catch (err: any) {
      if (err?.code === '23505' || err?.code === 11000) throw new ConflictError('Ese código de invitación ya existe.');
      throw err;
    }
  }

  public static listAdmin = (q: AdminInviteQueryInput) => PostgresInviteCodeRepository.listAdmin(q);

  public static async revokeByAdmin(id: string): Promise<void> {
    const existing = await PostgresInviteCodeRepository.findById(id);
    if (!existing) throw new NotFoundError('Código de invitación no encontrado.');
    if (existing.status === 'used') throw new BadRequestError('No se puede revocar un código que ya fue utilizado.');
    await PostgresInviteCodeRepository.revokeById(id);
  }

  public static async resetCooldown(userId?: string | null): Promise<{ message: string }> {
    const nowIso = new Date().toISOString();
    if (userId) {
      await MongoMemberRepository.setInviteCooldownResetAt(userId, nowIso);
      return { message: 'Cooldown de invitaciones reseteado para el usuario.' };
    }
    await MongoSystemSettingsRepository.setGlobalInviteCooldownReset(nowIso);
    return { message: 'Cooldown de invitaciones reseteado globalmente.' };
  }
}
