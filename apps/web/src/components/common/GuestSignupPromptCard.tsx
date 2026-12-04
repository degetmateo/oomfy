import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';

interface Props {
  message: string;
  subtitle?: string;
}

export const GuestSignupPromptCard: React.FC<Props> = ({ message, subtitle }) => (
  <section aria-label="Acceso limitado para invitados" className="m-4 p-5 border-2 border-brand-500/60 bg-dark-card/70 shadow-pixel font-mono text-center flex flex-col items-center gap-3">
    <div className="w-9 h-9 border border-brand-500/50 bg-brand-500/10 text-brand-400 flex items-center justify-center">
      <Lock className="w-4 h-4" aria-hidden="true" />
    </div>
    <p className="text-sm font-bold text-white leading-snug">{message}</p>
    {subtitle && <p className="text-xs text-dark-muted font-sans max-w-md">{subtitle}</p>}
    <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
      <Link to="/signup" className="px-4 py-2 bg-brand-500 hover:bg-brand-400 text-black text-xs font-bold uppercase tracking-wider pixel-button">
        Registrate
      </Link>
      <Link to="/signin" className="px-4 py-2 border border-dark-border bg-dark-bg hover:border-brand-400 text-white text-xs font-bold uppercase tracking-wider">
        Iniciar sesión
      </Link>
    </div>
  </section>
);
