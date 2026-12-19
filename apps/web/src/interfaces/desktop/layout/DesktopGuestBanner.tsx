import React from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../../stores/authStore.js';

export const DesktopGuestBanner: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  if (isLoading || isAuthenticated) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 bg-dark-card/95 backdrop-blur border-t-2 border-brand-500 px-6 py-2.5 font-mono shadow-lg">
      <div className="max-w-5xl mx-auto flex items-center justify-between gap-4 text-xs">
        <div className="min-w-0">
          <span className="font-bold text-brand-400 mr-2">¡No te pierdas lo que pasa en Oomfy!</span>
          <span className="text-dark-muted">
            Únete a la comunidad para publicar, responder y chatear en tiempo real.
          </span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Link
            to="/signin"
            className="px-3 py-1.5 min-h-[28px] border border-dark-border bg-dark-card text-white hover:border-brand-400 font-bold uppercase transition-colors flex items-center"
          >
            Iniciar sesión
          </Link>
          <Link
            to="/signup"
            className="px-3 py-1.5 min-h-[28px] bg-brand-500 hover:bg-brand-600 text-black font-bold uppercase pixel-button flex items-center"
          >
            Crear cuenta
          </Link>
        </div>
      </div>
    </div>
  );
};
