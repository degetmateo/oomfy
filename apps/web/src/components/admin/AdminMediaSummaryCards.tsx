import React from 'react';
import { MediaMigrationKind, MediaMigrationStatsResponse } from '@oomfy/shared';
import { Activity, AlertTriangle, CheckCircle2, Clock, Cloud, Database, HardDrive, Layers } from 'lucide-react';

const KIND_LABELS: Record<MediaMigrationKind, string> = {
  publication_image: 'Publicaciones',
  member_icon: 'Avatares',
  member_banner: 'Banners',
  chat_media: 'Chats',
  emote: 'Emotes',
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminMediaSummaryCards: React.FC<{ stats: MediaMigrationStatsResponse }> = ({ stats }) => {
  const { providers, worker, counts, by_kind, storage } = stats;
  const providerLabel =
    providers.active_upload_provider === 'cloudinary'
      ? `Cloudinary (${providers.cloudinary_cloud_name || 'activo'}) -> ImgBB`
      : providers.active_upload_provider === 'imgbb'
        ? 'ImgBB (Cloudinary inactivo)'
        : 'Sin proveedor configurado';

  const cards = [
    { label: 'En Cloudinary (activo)', value: formatBytes(storage.cloudinary_active_bytes), sub: `${counts.pending_migration + counts.migrating} pend.`, icon: Cloud, color: 'text-sky-400' },
    { label: 'En gracia 24h', value: formatBytes(storage.cloudinary_grace_bytes), sub: `${counts.migrated_grace} jobs`, icon: Clock, color: 'text-amber-400' },
    { label: 'Liberado de Cloudinary', value: formatBytes(storage.cloudinary_freed_bytes), sub: `${counts.completed} compl.`, icon: CheckCircle2, color: 'text-brand-400' },
    { label: 'Fallidos', value: String(counts.failed), sub: `${counts.total_jobs} totales`, icon: AlertTriangle, color: counts.failed > 0 ? 'text-red-400' : 'text-dark-muted' },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="p-3 bg-dark-card border border-dark-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-brand-400 shrink-0" />
          <span className="text-white font-bold">{providerLabel}</span>
          <span className={`px-1.5 py-0.5 border text-[10px] ${providers.migration_ready ? 'border-brand-500/40 text-brand-400' : 'border-amber-500/40 text-amber-400'}`}>
            {providers.migration_ready ? 'Híbrido listo' : 'Migración incompleta'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-dark-muted">
          <span className="flex items-center gap-1">
            <Activity className={`w-3.5 h-3.5 ${worker.running ? 'text-brand-400' : 'text-dark-muted'}`} />
            Worker: {worker.running ? 'activo' : worker.enabled ? 'en espera' : 'desactivado'}
          </span>
          <span>Cada {Math.round(worker.interval_ms / 1000)}s · Min {worker.min_age_minutes}m · Gracia {worker.grace_hours}h</span>
          {worker.circuit_open_until && (
            <span className="text-red-400 font-bold">
              Circuit breaker hasta {new Date(worker.circuit_open_until).toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {cards.map((c) => (
          <div key={c.label} className="p-3 bg-dark-card border border-dark-border flex flex-col gap-1">
            <div className="flex items-center justify-between text-dark-muted text-[10px]">
              <span className="font-bold">{c.label}</span>
              <c.icon className={`w-3.5 h-3.5 ${c.color}`} />
            </div>
            <span className={`text-lg font-bold ${c.color}`}>{c.value}</span>
            <span className="text-[10px] text-dark-muted">{c.sub}</span>
          </div>
        ))}
      </div>

      <div className="p-3 bg-dark-card/60 border border-dark-border flex flex-wrap items-center gap-3 text-[11px]">
        <span className="flex items-center gap-1 text-dark-muted font-bold">
          <Layers className="w-3.5 h-3.5" /> Por superficie:
        </span>
        {(Object.keys(KIND_LABELS) as MediaMigrationKind[]).map((kind) => {
          const item = by_kind[kind];
          return (
            <span key={kind} className="px-2 py-0.5 bg-dark-bg border border-dark-border text-white">
              {KIND_LABELS[kind]}: <strong>{item?.total ?? 0}</strong>{' '}
              <span className="text-dark-muted">({item?.pending ?? 0}p / {item?.grace ?? 0}g / {item?.completed ?? 0}c)</span>
            </span>
          );
        })}
        <span className="ml-auto flex items-center gap-1 text-dark-muted">
          <Database className="w-3.5 h-3.5" /> Total rastreado: {formatBytes(storage.total_tracked_bytes)}
        </span>
      </div>
    </div>
  );
};
