import React, { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { WeeklyTopPublicationResult } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { publicationIdentityMap } from '../../models/PublicationIdentityMap.js';
import { WeeklyTopPublicationCard } from './WeeklyTopPublicationCard.js';

function isValidHighlightPayload(raw: unknown): raw is WeeklyTopPublicationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const candidate = raw as Partial<WeeklyTopPublicationResult>;
  return Boolean(candidate.publication?.id && candidate.publication?.author?.username);
}

const WeeklyTopPublicationBannerBase: React.FC = () => {
  const headingId = useId();
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const { data, isLoading, isError, refetch } = useQuery<WeeklyTopPublicationResult | null>({
    queryKey: ['weekly-top-publication'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: WeeklyTopPublicationResult | null }>('/publications/highlights/weekly');
      const raw = res?.data;
      if (!isValidHighlightPayload(raw)) return null;
      publicationIdentityMap.ingest([raw.publication], Date.now());
      return raw;
    },
    enabled: isDesktop && isAuthenticated,
    staleTime: 2 * 60 * 1000,
    refetchInterval: isDesktop && isAuthenticated ? 5 * 60 * 1000 : false,
  });

  if (!isDesktop || !isAuthenticated) return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col border border-dark-border bg-dark-card/40">
      <div className="px-3 py-2 border-b border-dark-border bg-dark-card/60">
        <h3 id={headingId} className="text-[11px] font-bold uppercase tracking-wider text-white truncate">
          Publicación semanal
        </h3>
      </div>

      {isLoading && !data ? (
        <div aria-busy="true" className="p-3 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-dark-border/60 animate-pulse" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-24 bg-dark-border/60 animate-pulse" />
              <div className="h-2.5 w-16 bg-dark-border/50 animate-pulse" />
            </div>
          </div>
          <div className="h-10 w-full bg-dark-border/50 animate-pulse" />
        </div>
      ) : isError && !data ? (
        <div className="px-3 py-2.5 flex items-center justify-between gap-2">
          <p className="text-[11px] text-dark-muted font-sans">No se pudo cargar la publicación semanal.</p>
          <button type="button" onClick={() => void refetch()} className="px-2 py-1 text-[10px] font-bold uppercase border border-dark-border text-white hover:border-brand-500 hover:text-brand-400 flex-shrink-0">
            Reintentar
          </button>
        </div>
      ) : !data ? (
        <p className="px-3 py-2.5 text-[11px] text-dark-muted font-sans leading-relaxed">
          Todavía no hay publicaciones destacadas esta semana.
        </p>
      ) : (
        <WeeklyTopPublicationCard publication={data.publication} />
      )}
    </section>
  );
};

export const WeeklyTopPublicationBanner = React.memo(WeeklyTopPublicationBannerBase);
