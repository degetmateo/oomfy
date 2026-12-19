import React from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../../stores/authStore.js';

export const MobileGuestBanner: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  if (isLoading || isAuthenticated) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 bg-dark-card/95 backdrop-blur border-t-2 border-brand-500 px-4 pt-2.5 safe-bottom-banner font-mono shadow-lg">
      <div className="flex flex-col items-center gap-2 text-xs text-center">
        <span className="font-bold text-brand-400">¡No te pierdas lo que pasa en Oomfy!</span>
        <div className="flex items-center gap-2 w-full">
          <Link
            to="/signin"
            className="flex-1 min-h-[44px] px-3 py-2 border border-dark-border bg-dark-card text-white hover:border-brand-400 font-bold uppercase transition-colors flex items-center justify-center"
          >
            Iniciar sesión
          </Link>
          <Link
            to="/signup"
            className="flex-1 min-h-[44px] px-3 py-2 bg-brand-500 hover:bg-brand-600 text-black font-bold uppercase pixel-button flex items-center justify-center"
          >
            Crear cuenta
          </Link>
        </div>
      </div>
    </div>
  );
};
