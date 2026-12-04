import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SITE_URL } from '@oomfy/shared';
import { SeoHead } from '../common/SeoHead.js';
import { SigninFormCard } from './SigninFormCard.js';
import { SignupFormCard } from './SignupFormCard.js';

export const GuestHomeAuthView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('invite') || searchParams.get('mode') === 'signup' ? 'signup' : 'signin';
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);

  return (
    <main className="flex flex-col items-center justify-center min-h-[85vh] px-4 py-6 font-mono">
      <SeoHead
        title="oomfy — Para la oomfiada"
        description="Inicia sesión o regístrate en oomfy para explorar las timelines, responder y conectar con la comunidad."
        canonicalPath="/"
        jsonLd={{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'oomfy', url: SITE_URL }}
      />
      <div role="tablist" aria-label="Acceso a oomfy" className="w-full max-w-md flex border-2 border-b-0 border-dark-border bg-dark-card">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signin'}
          onClick={() => setMode('signin')}
          className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
            mode === 'signin' ? 'bg-brand-500 text-black' : 'text-dark-muted hover:text-white'
          }`}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          onClick={() => setMode('signup')}
          className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
            mode === 'signup' ? 'bg-brand-500 text-black' : 'text-dark-muted hover:text-white'
          }`}
        >
          Registrarse
        </button>
      </div>
      {mode === 'signin' ? (
        <SigninFormCard onSwitchToSignup={() => setMode('signup')} />
      ) : (
        <SignupFormCard onSwitchToSignin={() => setMode('signin')} />
      )}
    </main>
  );
};
