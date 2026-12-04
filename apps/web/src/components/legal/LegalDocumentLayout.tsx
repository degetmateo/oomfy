import React from 'react';
import { Link } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { LegalDocKey } from '@oomfy/shared';
import { Header } from '../layout/Header.js';
import { SeoHead } from '../common/SeoHead.js';
import { useAuthStore } from '../../stores/authStore.js';
import type { LegalSection } from '../../data/privacyContent.js';

interface Props {
  docKey?: LegalDocKey;
  title: string;
  updatedAt: string;
  description: string;
  canonicalPath: '/privacy' | '/terms';
  sections: LegalSection[];
  alternateLink: { to: string; label: string };
}

export const LegalDocumentLayout: React.FC<Props> = ({
  docKey, title, updatedAt, description, canonicalPath, sections, alternateLink,
}) => {
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  return (
    <div className="flex flex-col min-h-screen font-mono">
      <SeoHead title={`${title} | Oomfy`} description={description} canonicalPath={canonicalPath} />
      <Header title={title} showBack />

      <article className="p-4 sm:p-6 flex flex-col gap-5">
        <div className="border-b border-dark-border pb-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-brand-400">{updatedAt}</p>
            {isAdmin && docKey && (
              <Link to={`/admin?tab=legal&doc=${docKey}`} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-dark-border hover:border-brand-500 text-brand-400 font-bold">
                <Pencil className="w-3 h-3" /><span>Editar en Admin</span>
              </Link>
            )}
          </div>
          <p className="text-xs sm:text-sm text-dark-muted mt-1.5 font-sans leading-relaxed">{description}</p>
        </div>

      {sections.map((sec) => (
        <section key={sec.heading} className="flex flex-col gap-2">
          <h2 className="text-sm font-bold text-brand-400">{sec.heading}</h2>
          {sec.paragraphs.map((p, i) => (
            <p key={i} className="text-xs sm:text-sm text-dark-text/95 font-sans leading-relaxed">
              {p}
            </p>
          ))}
        </section>
      ))}

      <div className="pt-4 border-t border-dark-border flex flex-wrap items-center justify-between gap-3 text-xs">
        <Link to={alternateLink.to} className="text-brand-400 font-bold hover:underline">
          Ver {alternateLink.label} →
        </Link>
        <div className="flex items-center gap-3 text-dark-muted">
          <Link to="/" className="hover:text-white hover:underline">Inicio</Link>
          <Link to="/signup" className="hover:text-white hover:underline">Registro</Link>
          <Link to="/signin" className="hover:text-white hover:underline">Iniciar sesión</Link>
        </div>
      </div>
    </article>
  </div>
  );
};

