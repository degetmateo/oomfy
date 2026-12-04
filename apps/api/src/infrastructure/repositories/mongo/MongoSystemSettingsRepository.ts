import { LIMITS, SystemSettings } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';

const DEFAULT_SETTINGS: SystemSettings = {
  disable_post_creation: false,
  disable_profile_editing: false,
  disable_signups: false,
  disable_signins: false,
  invite_only_signups: false,
  allow_member_invites: false,
  member_invite_cooldown_hours: LIMITS.INVITE_COOLDOWN_HOURS_DEFAULT,
  invite_cooldown_global_reset_at: null,
};

const BOOL_KEYS = [
  'disable_post_creation',
  'disable_profile_editing',
  'disable_signups',
  'disable_signins',
  'invite_only_signups',
  'allow_member_invites',
] as const;

export class MongoSystemSettingsRepository {
  private static getCollection() {
    return MongoDatabase.getDb().collection<any>('system_settings');
  }

  public static async getSettings(): Promise<SystemSettings> {
    const doc = await this.getCollection().findOne({ _id: 'global' as any });
    if (!doc) return { ...DEFAULT_SETTINGS };
    const rawHours = Number(doc.member_invite_cooldown_hours);
    const cooldownHours = Number.isFinite(rawHours) && rawHours >= LIMITS.INVITE_COOLDOWN_HOURS_MIN
      ? Math.min(Math.floor(rawHours), LIMITS.INVITE_COOLDOWN_HOURS_MAX)
      : LIMITS.INVITE_COOLDOWN_HOURS_DEFAULT;
    return {
      disable_post_creation: Boolean(doc.disable_post_creation),
      disable_profile_editing: Boolean(doc.disable_profile_editing),
      disable_signups: Boolean(doc.disable_signups),
      disable_signins: Boolean(doc.disable_signins),
      invite_only_signups: Boolean(doc.invite_only_signups),
      allow_member_invites: Boolean(doc.allow_member_invites),
      member_invite_cooldown_hours: cooldownHours,
      invite_cooldown_global_reset_at: doc.invite_cooldown_global_reset_at || null,
    };
  }

  public static async updateSettings(partial: Partial<SystemSettings>): Promise<SystemSettings> {
    const sanitized: Record<string, any> = {};
    for (const key of BOOL_KEYS) {
      if (typeof partial[key] === 'boolean') sanitized[key] = partial[key];
    }
    if (typeof partial.member_invite_cooldown_hours === 'number' && Number.isFinite(partial.member_invite_cooldown_hours)) {
      sanitized.member_invite_cooldown_hours = Math.min(
        LIMITS.INVITE_COOLDOWN_HOURS_MAX,
        Math.max(LIMITS.INVITE_COOLDOWN_HOURS_MIN, Math.floor(partial.member_invite_cooldown_hours))
      );
    }
    await this.getCollection().updateOne(
      { _id: 'global' as any },
      { $set: { ...sanitized, updated_at: new Date() } },
      { upsert: true }
    );
    return this.getSettings();
  }

  public static async setGlobalInviteCooldownReset(iso: string): Promise<void> {
    await this.getCollection().updateOne(
      { _id: 'global' as any },
      { $set: { invite_cooldown_global_reset_at: iso, updated_at: new Date() } },
      { upsert: true }
    );
  }
}
