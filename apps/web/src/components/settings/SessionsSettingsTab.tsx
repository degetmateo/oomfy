import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Session } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { SessionListItem } from './SessionListItem.js';

export const SessionsSettingsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const dialog = useDialogStore();

  const { data: sessionsData, isLoading } = useQuery<{ success: boolean; data: Session[] }>({
    queryKey: ['sessions'],
    queryFn: () => ApiClient.get('/sessions'),
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (id: string) => ApiClient.delete(`/sessions/${id}`),
    onSuccess: (_data, revokedId) => {
      const current = sessionsData?.data?.find((s) => s.id === revokedId);
      if (current?.is_current) {
        useAuthStore.getState().logout(false);
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
  });

  const handleRevokeSession = async (sess: Session) => {
    const confirmed = await dialog.confirm({
      title: sess.is_current ? 'Cerrar sesión actual' : 'Revocar sesión',
      message: sess.is_current
        ? '¿Deseas cerrar tu sesión en este dispositivo? Tendrás que volver a iniciar sesión.'
        : '¿Deseas cerrar esta sesión? El dispositivo deberá volver a identificarse.',
      isDanger: true,
      confirmText: 'Cerrar sesión',
    });
    if (confirmed) revokeSessionMutation.mutate(sess.id);
  };

  const handleRevokeAllOthers = async () => {
    const confirmed = await dialog.confirm({
      title: 'Cerrar otras sesiones',
      message: '¿Deseas cerrar todas las sesiones abiertas en otros dispositivos?',
      isDanger: true,
      confirmText: 'Cerrar todas',
    });
    if (confirmed) {
      await ApiClient.delete('/sessions/others');
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      await dialog.alert('Todas las demás sesiones fueron cerradas.', 'Sesiones');
    }
  };

  const sessions = sessionsData?.data || [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white mb-0.5">Sesiones Activas</h3>
          <p className="text-xs text-dark-muted font-sans">
            Tus sesiones permanecen abiertas en cada dispositivo hasta que las cierres aquí.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRevokeAllOthers}
          className="px-3 py-1.5 border border-red-500 text-red-400 hover:bg-red-500 hover:text-black font-bold text-[11px] pixel-button transition-colors shrink-0"
        >
          Cerrar las demás
        </button>
      </div>

      <div className="divide-y divide-dark-border border border-dark-border bg-dark-card/30">
        {isLoading ? (
          <div className="p-6 text-center text-xs text-dark-muted">Cargando sesiones...</div>
        ) : sessions.length > 0 ? (
          sessions.map((sess) => (
            <SessionListItem key={sess.id} session={sess} onRevoke={handleRevokeSession} />
          ))
        ) : (
          <div className="p-6 text-center text-xs text-dark-muted">No hay sesiones activas registradas.</div>
        )}
      </div>
    </div>
  );
};
