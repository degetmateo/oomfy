export type MediaMigrationKind =
  | 'publication_image'
  | 'member_icon'
  | 'member_banner'
  | 'chat_media'
  | 'emote';

export type MediaMigrationStatus =
  | 'pending_migration'
  | 'migrating'
  | 'migrated_grace'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface MediaMigrationJobSummary {
  id: string;
  kind: MediaMigrationKind;
  entity_id: string;
  status: MediaMigrationStatus;
  cloudinary_public_id: string;
  cloudinary_url: string;
  imgbb_url: string | null;
  size_bytes: number;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  next_attempt_at: string | null;
  migrated_at: string | null;
  cloudinary_delete_after: string | null;
  completed_at: string | null;
}

export interface MediaMigrationCycleResult {
  skipped_reason: string | null;
  migrated_job_id: string | null;
  cleaned_job_id: string | null;
  error: string | null;
  circuit_open_until: string | null;
}

export interface MediaMigrationKindBreakdown {
  total: number;
  pending: number;
  grace: number;
  completed: number;
  failed: number;
}

export interface MediaMigrationStatsResponse {
  providers: {
    cloudinary_configured: boolean;
    cloudinary_cloud_name: string | null;
    imgbb_configured: boolean;
    active_upload_provider: 'cloudinary' | 'imgbb' | 'none';
    migration_ready: boolean;
  };
  worker: {
    enabled: boolean;
    running: boolean;
    circuit_open_until: string | null;
    interval_ms: number;
    min_age_minutes: number;
    grace_hours: number;
    max_attempts: number;
    last_cycle_at: string | null;
    last_cycle_result: MediaMigrationCycleResult | null;
  };
  counts: Record<MediaMigrationStatus, number> & { total_jobs: number };
  by_kind: Record<MediaMigrationKind, MediaMigrationKindBreakdown>;
  storage: {
    cloudinary_active_bytes: number;
    cloudinary_grace_bytes: number;
    cloudinary_freed_bytes: number;
    total_tracked_bytes: number;
  };
}
