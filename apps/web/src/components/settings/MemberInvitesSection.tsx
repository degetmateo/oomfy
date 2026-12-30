import React, { useCallback, useEffect, useState } from 'react';
import { Ticket, Copy, Check } from 'lucide-react';
import { MemberInviteSummary } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey.js';
import { withIdempotencyKey } from '../../utils/idempotencyKey.js';

interface Props {
  standalone?: boolean;
  refreshSignal?: number;
}

export const MemberInvitesSection: React.FC<Props> = ({ standalone = false, refreshSignal = 0 }) => {
  const dialog = useDialogStore();
  const [summary, setSummary] = useState<MemberInviteSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const idem = useIdempotencyKey('invite-me');

  const loadInvites = useCallback(async () => {
    try {
      const res = await ApiClient.get<{ success: boolean; data: MemberInviteSummary }>('/invites/me');
      if (res?.data) setSummary(res.data);
    } catch {
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInvites();
  }, [loadInvites, refreshSignal]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await ApiClient.post('/invites/me', {}, withIdempotencyKey(idem.getKey()));
      idem.rotate();
      await loadInvites();
      dialog.alert('Código de invitación generado.', 'Invitaciones');
    } catch (err: any) {
      dialog.alert(err.message || 'No se pudo generar el código.', 'Invitaciones');
    } finally {
      setGenerating(false);
    }
  };

  const copyInvite = async (code: string, id: string) => {
    const url = `${window.location.origin}/signup?invite=${encodeURIComponent(code)}`;
    try { await navigator.clipboard?.writeText(url); } catch {}
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className={standalone ? 'p-4 font-mono' : 'pt-6 mt-6 border-t border-dark-border font-mono'}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Ticket className="w-4 h-4 text-brand-400" />
          <span>Códigos de invitación</span>
        </div>
        {summary && <span className="text-[11px] text-brand-400 font-bold">Invitados: {summary.invited_count}</span>}
      </div>
      {isLoading || !summary ? (
        <p className="text-xs text-dark-muted">{isLoading ? 'Cargando invitaciones...' : 'Invitaciones no disponibles.'}</p>
      ) : !summary.allow_member_invites ? (
        <p className="text-xs text-dark-muted font-sans">Las invitaciones generadas por miembros están desactivadas actualmente.</p>
      ) : (
        <div className="flex flex-col gap-3 text-xs">
          <p className="text-[11px] text-dark-muted font-sans">
            Cooldown entre códigos: {summary.cooldown_hours}h.{' '}
            {!summary.can_generate && summary.next_available_at && (
              <span className="text-yellow-300">Próximo disponible: {new Date(summary.next_available_at).toLocaleString()}</span>
            )}
          </p>
          <button type="button" disabled={!summary.can_generate || generating} onClick={handleGenerate} className="py-2 px-4 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black font-bold uppercase pixel-button self-start">
            {generating ? 'Generando...' : 'Generar código de invitación'}
          </button>
          {summary.codes.length > 0 && (
            <div className="divide-y divide-dark-border border border-dark-border bg-dark-card/50">
              {summary.codes.map((c) => (
                <div key={c.id} className="p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <code className="text-white font-bold">{c.code}</code>
                    <span className="ml-2 text-[10px] text-dark-muted">
                      {c.used_by_username ? `Usado por @${c.used_by_username}` : c.status === 'revoked' ? 'Revocado' : 'Disponible'}
                    </span>
                  </div>
                  {c.status === 'available' && (
                    <button type="button" onClick={() => copyInvite(c.code, c.id)} className="text-brand-400 text-[11px] inline-flex items-center gap-1">
                      {copiedId === c.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === c.id ? 'Copiado' : 'Copiar link'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
