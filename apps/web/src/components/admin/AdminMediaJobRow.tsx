import React from 'react';
import { MediaMigrationJobSummary, MediaMigrationKind, MediaMigrationStatus } from '@oomfy/shared';
import { ExternalLink, RotateCcw } from 'lucide-react';
import { formatBytes } from './AdminMediaSummaryCards.js';

const KIND_BADGE: Record<MediaMigrationKind, string> = {
  publication_image: 'Publicación',
  member_icon: 'Avatar',
  member_banner: 'Banner',
  chat_media: 'Chat',
  emote: 'Emote',
};

const STATUS_STYLE: Record<MediaMigrationStatus, { label: string; cls: string }> = {
  pending_migration: { label: 'Pendiente', cls: 'border-sky-500/40 text-sky-400' },
  migrating: { label: 'Migrando', cls: 'border-indigo-500/40 text-indigo-400' },
  migrated_grace: { label: 'Gracia 24h', cls: 'border-amber-500/40 text-amber-400' },
  completed: { label: 'Completado', cls: 'border-brand-500/40 text-brand-400' },
  failed: { label: 'Fallido', cls: 'border-red-500/40 text-red-400' },
  cancelled: { label: 'Cancelado', cls: 'border-dark-border text-dark-muted' },
};

interface Props {
  job: MediaMigrationJobSummary;
  onRetry: (id: string) => void;
  retrying: boolean;
}

export const AdminMediaJobRow: React.FC<Props> = ({ job, onRetry, retrying }) => {
  const st = STATUS_STYLE[job.status] || { label: job.status, cls: 'border-dark-border text-dark-muted' };
  const canRetry = job.status === 'failed' || job.status === 'cancelled';

  return (
    <div className="p-3 flex flex-col gap-1.5 hover:bg-dark-card/30 transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-1.5 py-0.5 border border-dark-border bg-dark-card text-white font-bold text-[10px]">
            {KIND_BADGE[job.kind] || job.kind}
          </span>
          <span className={`px-1.5 py-0.5 border text-[10px] font-bold ${st.cls}`}>{st.label}</span>
          <span className="text-white font-bold">{formatBytes(job.size_bytes)}</span>
          <span className="text-dark-muted">Intentos: {job.attempts}/{job.max_attempts}</span>
          <span className="text-dark-muted text-[10px] truncate max-w-[180px]" title={job.entity_id}>
            Entidad: {job.entity_id.slice(0, 8)}...
          </span>
        </div>

        <div className="flex items-center gap-2">
          <a href={job.cloudinary_url} target="_blank" rel="noreferrer" className="text-[10px] text-sky-400 hover:underline flex items-center gap-0.5">
            Cloudinary <ExternalLink className="w-2.5 h-2.5" />
          </a>
          {job.imgbb_url && (
            <a href={job.imgbb_url} target="_blank" rel="noreferrer" className="text-[10px] text-brand-400 hover:underline flex items-center gap-0.5">
              ImgBB <ExternalLink className="w-2.5 h-2.5" />
            </a>
          )}
          {canRetry && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => onRetry(job.id)}
              className="px-2 py-1 border border-brand-500/50 text-brand-400 hover:bg-brand-500/10 flex items-center gap-1 text-[10px] font-bold"
            >
              <RotateCcw className="w-3 h-3" /> Reintentar
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[10px] text-dark-muted">
        <span className="truncate max-w-[260px]" title={job.cloudinary_public_id}>ID: {job.cloudinary_public_id}</span>
        <span>Creado: {new Date(job.created_at).toLocaleString()}</span>
        {job.status === 'pending_migration' && job.next_attempt_at && (
          <span>Próximo intento: {new Date(job.next_attempt_at).toLocaleString()}</span>
        )}
        {job.status === 'migrated_grace' && job.cloudinary_delete_after && (
          <span className="text-amber-400">Borra Cloudinary: {new Date(job.cloudinary_delete_after).toLocaleString()}</span>
        )}
        {job.completed_at && (
          <span className="text-brand-400">Liberado: {new Date(job.completed_at).toLocaleString()}</span>
        )}
      </div>

      {job.last_error && (
        <div className="px-2 py-1 bg-red-500/10 border border-red-500/30 text-red-300 text-[10px] break-all">
          Error: {job.last_error}
        </div>
      )}
    </div>
  );
};
