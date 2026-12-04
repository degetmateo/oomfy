import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { LIMITS, Publication, PublicUser } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { PublicationCard } from '../publication/PublicationCard.js';
import { GuestSignupPromptCard } from '../common/GuestSignupPromptCard.js';
import { publicationIdentityMap } from '../../models/PublicationIdentityMap.js';
import { userIdentityMap } from '../../models/UserIdentityMap.js';

interface Props {
  username: string;
  displayUsername: string;
}

export const GuestProfilePostsPreview: React.FC<Props> = ({ username, displayUsername }) => {
  const { data, isLoading } = useQuery<{ success: boolean; data: Publication[] }>({
    queryKey: ['guest-user-posts', username],
    queryFn: async () => {
      const url = `/publications?author_username=${encodeURIComponent(displayUsername)}&type=posts&limit=${LIMITS.GUEST_PROFILE_POSTS_LIMIT}`;
      const res = await ApiClient.get<{ success: boolean; data: Publication[] }>(url);
      const fetchedAt = Date.now();
      if (Array.isArray(res?.data) && res.data.length > 0) {
        publicationIdentityMap.ingest(res.data, fetchedAt);
        const authors = res.data.map((p) => p.author).filter(Boolean) as unknown as PublicUser[];
        if (authors.length > 0) userIdentityMap.ingest(authors, fetchedAt);
      }
      return res;
    },
    enabled: Boolean(username),
    staleTime: 60 * 1000,
  });

  const posts = (data?.data || []).slice(0, LIMITS.GUEST_PROFILE_POSTS_LIMIT);

  return (
    <div className="flex flex-col">
      <div className="px-4 py-2 border-b border-dark-border bg-dark-card/30 text-[11px] text-dark-muted uppercase tracking-wider font-mono">
        Últimas publicaciones de @{displayUsername}
      </div>
      {isLoading ? (
        <div className="p-8 text-center text-xs text-dark-muted">Cargando publicaciones...</div>
      ) : posts.length === 0 ? (
        <div className="p-8 text-center text-xs text-dark-muted">Sin publicaciones recientes visibles.</div>
      ) : (
        <div className="divide-y divide-dark-border">
          {posts.map((post, idx) => (
            <PublicationCard key={post.id} post={post} index={idx} />
          ))}
        </div>
      )}
      <GuestSignupPromptCard
        message={`¿Querés ver el perfil completo de @${displayUsername}? Registrate`}
        subtitle="Inicia sesión o crea una cuenta para ver respuestas, multimedia, me gusta y toda su actividad."
      />
    </div>
  );
};
