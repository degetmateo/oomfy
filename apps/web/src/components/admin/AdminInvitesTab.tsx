import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { InviteCodeRecord } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey.js';
import { withIdempotencyKey } from '../../utils/idempotencyKey.js';
import { AdminInviteRow } from './AdminInviteRow.js';

export const AdminInvitesTab: React.FC = () => {
  const queryClient = useQueryClient();
  const dialog = useDialogStore();
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'used' | 'revoked'>('all');
  const [creatorFilter, setCreatorFilter] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [count, setCount] = useState(1);
  const idem = useIdempotencyKey('admin-invite', `${customCode.trim()}|${count}`);

  const q = new URLSearchParams({ status: statusFilter, limit: '50' });
  if (creatorFilter.trim()) q.set('creator_username', creatorFilter.trim());

  const { data, isLoading } = useQuery<{ success: boolean; data: InviteCodeRecord[] }>({
    queryKey: ['admin-invites', statusFilter, creatorFilter],
    queryFn: () => ApiClient.get(`/admin/invites?${q.toString()}`),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-invites'] });

  const createMutation = useMutation({
    mutationFn: () =>
      ApiClient.post<{ success: boolean; data: InviteCodeRecord[] }>(
        '/admin/invites',
        {
          code: customCode.trim() || null,
          count: customCode.trim() ? 1 : count,
        },
        withIdempotencyKey(idem.getKey())
      ),
    onSuccess: (res) => {
      idem.rotate();
      setCustomCode('');
      invalidate();
      const firstCode = res?.data?.[0]?.code;
      dialog.alert(res?.data?.length === 1 && firstCode ? `Código creado: ${firstCode}` : `${res?.data?.length || 0} códigos creados.`, 'Invitaciones');
    },
    onError: (err: Error) => dialog.alert(err.message, 'Error al crear'),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => ApiClient.delete(`/admin/invites/${id}`),
    onSuccess: invalidate,
    onError: (err: Error) => dialog.alert(err.message, 'Error al revocar'),
  });

  const handleRevoke = async (inv: InviteCodeRecord) => {
    const ok = await dialog.confirm({ title: 'Revocar código', message: `¿Revocar el código ${inv.code}?`, isDanger: true, confirmText: 'Revocar' });
    if (ok) revokeMutation.mutate(inv.id);
  };

  const invites = data?.data || [];

  return (
    <div className="flex flex-col gap-3 p-4 font-mono text-xs">
      <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(); }} className="p-3 border border-dark-border bg-dark-card/50 flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[160px]">
          <label htmlFor="admin-custom-invite" className="block text-[10px] uppercase text-dark-muted mb-1">Código personalizado (opcional)</label>
          <input id="admin-custom-invite" value={customCode} onChange={(e) => setCustomCode(e.target.value)} placeholder="OOMFY-VIP-2026" className="w-full bg-dark-bg border border-dark-border px-2.5 py-1.5 text-white uppercase" />
        </div>
        {!customCode.trim() && (
          <div>
            <label htmlFor="admin-invite-count" className="block text-[10px] uppercase text-dark-muted mb-1">Cantidad</label>
            <input id="admin-invite-count" type="number" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} className="w-20 bg-dark-bg border border-dark-border px-2 py-1.5 text-white" />
          </div>
        )}
        <button type="submit" disabled={createMutation.isPending} className="px-3.5 py-1.5 bg-brand-500 hover:bg-brand-400 text-black font-bold flex items-center gap-1 pixel-button">
          <Plus className="w-3.5 h-3.5" /><span>{createMutation.isPending ? 'Creando...' : 'Generar código'}</span>
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Filtrar estado de invitaciones" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="bg-dark-card border border-dark-border px-2.5 py-1.5 text-white">
          <option value="all">Todos</option><option value="available">Disponibles</option><option value="used">Usados</option><option value="revoked">Revocados</option>
        </select>
        <input value={creatorFilter} onChange={(e) => setCreatorFilter(e.target.value)} placeholder="Filtrar por creador (@usuario)..." className="flex-1 min-w-[160px] bg-dark-card border border-dark-border px-2.5 py-1.5 text-white" />
      </div>

      <div className="divide-y divide-dark-border border border-dark-border bg-dark-bg">
        {isLoading ? (
          <div className="p-8 text-center text-dark-muted">Cargando invitaciones...</div>
        ) : invites.length === 0 ? (
          <div className="p-8 text-center text-dark-muted">No hay códigos de invitación con estos filtros.</div>
        ) : invites.map((inv) => <AdminInviteRow key={inv.id} invite={inv} onRevoke={handleRevoke} />)}
      </div>
    </div>
  );
};
