import React from 'react';
import { Laptop, Trash2 } from 'lucide-react';
import { Session } from '@oomfy/shared';

interface Props {
  session: Session;
  onRevoke: (session: Session) => void;
}

export const SessionListItem: React.FC<Props> = ({ session, onRevoke }) => (
  <div className="p-3.5 flex items-center justify-between gap-3">
    <div className="flex items-center gap-3 min-w-0">
      <div className="p-2 bg-dark-bg border border-dark-border text-brand-400 flex-shrink-0">
        <Laptop className="w-4 h-4" />
      </div>
      <div className="min-w-0 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="font-bold text-white truncate">{session.platform || 'Navegador Web'}</p>
          {session.is_current && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-brand-500/20 text-brand-400 border border-brand-500/40">
              Sesión actual
            </span>
          )}
        </div>
        <p className="text-[11px] text-dark-muted truncate">
          IP: {session.ip} · Inicio: {new Date(session.created_at).toLocaleString()}
        </p>
        {session.last_active_at && (
          <p className="text-[10px] text-dark-muted/80 truncate">
            Última actividad: {new Date(session.last_active_at).toLocaleString()}
          </p>
        )}
      </div>
    </div>

    <button
      type="button"
      onClick={() => onRevoke(session)}
      className="p-1.5 text-dark-muted hover:text-red-400 hover:bg-red-950/20 transition-colors flex-shrink-0"
      title="Cerrar sesión"
      aria-label="Cerrar sesión"
    >
      <Trash2 className="w-4 h-4" />
    </button>
  </div>
);
