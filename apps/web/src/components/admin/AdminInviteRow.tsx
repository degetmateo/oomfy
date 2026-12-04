import React, { useState } from 'react';
import { Copy, Check, Trash2 } from 'lucide-react';
import { InviteCodeRecord } from '@oomfy/shared';

interface Props {
  invite: InviteCodeRecord;
  onRevoke: (invite: InviteCodeRecord) => void;
}

const STATUS_STYLE: Record<InviteCodeRecord['status'], { label: string; cls: string }> = {
  available: { label: 'DISPONIBLE', cls: 'border-brand-500/50 bg-brand-500/15 text-brand-400' },
  used: { label: 'USADO', cls: 'border-sky-500/50 bg-sky-500/15 text-sky-300' },
  revoked: { label: 'REVOCADO', cls: 'border-red-500/40 bg-red-500/15 text-red-400' },
};

export const AdminInviteRow: React.FC<Props> = ({ invite, onRevoke }) => {
  const [copied, setCopied] = useState(false);
  const badge = STATUS_STYLE[invite.status];

  const handleCopy = async () => {
    const url = `${window.location.origin}/signup?invite=${encodeURIComponent(invite.code)}`;
    try { await navigator.clipboard?.writeText(url); } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs font-mono">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <code className="text-white font-bold tracking-wider">{invite.code}</code>
          <span className={`px-1.5 py-0.5 text-[9px] border font-bold ${badge.cls}`}>{badge.label}</span>
          {invite.status === 'available' && (
            <button type="button" onClick={handleCopy} className="text-dark-muted hover:text-brand-400 inline-flex items-center gap-1 text-[10px]" title="Copiar enlace de invitación">
              {copied ? <Check className="w-3 h-3 text-brand-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copiado' : 'Copiar link'}</span>
            </button>
          )}
        </div>
        <p className="text-[10px] text-dark-muted mt-1 flex flex-wrap gap-2">
          <span>Creado por @{invite.created_by_username || 'admin'}</span>
          {invite.used_by_username && (
            <span className="text-sky-300">• Usado por @{invite.used_by_username}</span>
          )}
          {invite.used_at && <span>({new Date(invite.used_at).toLocaleDateString()})</span>}
        </p>
      </div>
      {invite.status === 'available' && (
        <button
          type="button"
          onClick={() => onRevoke(invite)}
          className="px-2.5 py-1 border border-red-500/50 text-red-400 hover:bg-red-500 hover:text-black text-[11px] font-bold flex items-center gap-1 self-start sm:self-center"
        >
          <Trash2 className="w-3 h-3" /><span>Revocar</span>
        </button>
      )}
    </div>
  );
};
