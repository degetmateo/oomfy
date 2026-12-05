import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MediaMigrationJobSummary, MediaMigrationStatsResponse } from '@oomfy/shared';
import { Play, RefreshCw, RotateCcw } from 'lucide-react';
import { ApiClient } from '../../services/api.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { AdminMediaSummaryCards } from './AdminMediaSummaryCards.js';
import { AdminMediaJobRow } from './AdminMediaJobRow.js';

export const AdminMediaTab: React.FC = () => {
  const queryClient = useQueryClient();
  const dialog = useDialogStore();
  const [statusFilter, setStatusFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const statsQuery = useQuery<{ success: boolean; data: MediaMigrationStatsResponse }>({
    queryKey: ['admin-media-stats'],
    queryFn: () => ApiClient.get('/admin/media-migration/stats'),
    refetchInterval: 15000,
  });

  const q = new URLSearchParams({ limit: '50', offset: '0' });
  if (statusFilter) q.set('status', statusFilter);
  if (kindFilter) q.set('kind', kindFilter);

  const jobsQuery = useQuery<{ success: boolean; data: { items: MediaMigrationJobSummary[]; total: number } }>({
    queryKey: ['admin-media-jobs', statusFilter, kindFilter],
    queryFn: () => ApiClient.get(`/admin/media-migration/jobs?${q.toString()}`),
    refetchInterval: 15000,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-media-stats'] });
    queryClient.invalidateQueries({ queryKey: ['admin-media-jobs'] });
  };

  const runNowMutation = useMutation({
    mutationFn: () => ApiClient.post<{ success: boolean; data: any }>('/admin/media-migration/run-now'),
    onSuccess: (res) => {
      const d = res?.data;
      setFeedback(
        d?.migrated_job_id || d?.cleaned_job_id
          ? `Ciclo ejecutado (migrado: ${d?.migrated_job_id ? 'sí' : 'no'}, limpiado: ${d?.cleaned_job_id ? 'sí' : 'no'}).`
          : d?.error
            ? `Ciclo con error: ${d.error}`
            : 'Ciclo ejecutado: sin jobs listos en cola.'
      );
      invalidate();
    },
    onError: (err: Error) => dialog.alert(err.message, 'Error al ejecutar ciclo'),
  });

  const retryFailedMutation = useMutation({
    mutationFn: () => ApiClient.post<{ success: boolean; data: { retried: number } }>('/admin/media-migration/retry-failed'),
    onSuccess: (res) => {
      setFeedback(`Se reencolaron ${res?.data?.retried ?? 0} jobs fallidos.`);
      invalidate();
    },
    onError: (err: Error) => dialog.alert(err.message, 'Error al reintentar'),
  });

  const retryOneMutation = useMutation({
    mutationFn: (id: string) => ApiClient.post(`/admin/media-migration/jobs/${id}/retry`),
    onSuccess: () => {
      setFeedback('Job reencolado para reintento inmediato.');
      invalidate();
    },
    onError: (err: Error) => dialog.alert(err.message, 'Error al reintentar job'),
  });

  const stats = statsQuery.data?.data;
  const jobs = jobsQuery.data?.data?.items || [];
  const failedCount = stats?.counts?.failed ?? 0;

  return (
    <div className="flex flex-col gap-3 p-4 font-mono text-xs">
      {statsQuery.isLoading ? (
        <div className="p-6 text-center text-dark-muted border border-dark-border">Cargando métricas de medios...</div>
      ) : stats ? (
        <AdminMediaSummaryCards stats={stats} />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-dark-card/50 border border-dark-border">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filtrar estado de migración" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-dark-bg border border-dark-border px-2.5 py-1.5 text-white">
            <option value="">Todos los estados</option>
            <option value="pending_migration">Pendiente</option>
            <option value="migrating">Migrando</option>
            <option value="migrated_grace">Gracia 24h</option>
            <option value="completed">Completado</option>
            <option value="failed">Fallido</option>
            <option value="cancelled">Cancelado</option>
          </select>
          <select aria-label="Filtrar superficie de migración" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} className="bg-dark-bg border border-dark-border px-2.5 py-1.5 text-white">
            <option value="">Todas las superficies</option>
            <option value="publication_image">Publicaciones</option>
            <option value="member_icon">Avatares</option>
            <option value="member_banner">Banners</option>
            <option value="chat_media">Chats</option>
            <option value="emote">Emotes</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={invalidate} className="px-2.5 py-1.5 border border-dark-border text-dark-muted hover:text-white flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Actualizar
          </button>
          <button
            type="button"
            disabled={retryFailedMutation.isPending || failedCount === 0}
            onClick={() => retryFailedMutation.mutate()}
            className="px-3 py-1.5 border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 disabled:opacity-40 flex items-center gap-1 font-bold"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reintentar fallidos ({failedCount})
          </button>
          <button
            type="button"
            disabled={runNowMutation.isPending}
            onClick={() => runNowMutation.mutate()}
            className="px-3 py-1.5 bg-brand-500 hover:bg-brand-400 text-black font-bold flex items-center gap-1 pixel-button"
          >
            <Play className="w-3.5 h-3.5" /> {runNowMutation.isPending ? 'Ejecutando...' : 'Ejecutar ciclo ahora'}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-3 py-2 border border-brand-500/40 bg-brand-500/10 text-brand-300 text-[11px]">
          {feedback}
        </div>
      )}

      <div className="divide-y divide-dark-border border border-dark-border bg-dark-bg">
        {jobsQuery.isLoading ? (
          <div className="p-8 text-center text-dark-muted">Cargando cola de migración...</div>
        ) : jobs.length === 0 ? (
          <div className="p-8 text-center text-dark-muted">No hay jobs de migración para estos filtros.</div>
        ) : (
          jobs.map((job) => (
            <AdminMediaJobRow
              key={job.id}
              job={job}
              onRetry={(id) => retryOneMutation.mutate(id)}
              retrying={retryOneMutation.isPending}
            />
          ))
        )}
      </div>
    </div>
  );
};
