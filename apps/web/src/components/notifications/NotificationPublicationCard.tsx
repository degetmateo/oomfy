import React, { useContext } from 'react';
import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { Notification, Publication } from '@oomfy/shared';
import { PublicationCard } from '../publication/PublicationCard.js';
import { ApiClient } from '../../services/api.js';
import { publicationIdentityMap } from '../../models/PublicationIdentityMap.js';
import { usePublicationModel } from '../../hooks/usePublicationModel.js';
import { useAuthStore } from '../../stores/authStore.js';
import { formatNotificationTime, formatExactDateTime } from '../../utils/formatTime.js';

const NotificationPublicationFetcher: React.FC<{
  targetId: string;
  notif: Notification;
  isUnread: boolean;
}> = ({ targetId, notif, isUnread }) => {
  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['notification-pub', targetId],
    queryFn: async () => {
      const res = await ApiClient.get<any>(`/publications/${targetId}`);
      const pub: Publication | undefined = res?.data?.publication;
      if (pub) publicationIdentityMap.ingest([pub], Date.now());
      return pub || null;
    },
    staleTime: 2 * 60 * 1000,
    retry: 2,
  });

  const status = (error as { status?: number } | null)?.status;
  const isUnavailable = (!isLoading && !isFetching && !isError && data === null) || status === 404;
  const wrapperClass = `p-4 text-xs font-mono ${isUnread ? 'bg-brand-500/15 border-l-4 border-l-brand-400' : ''}`;

  if (isLoading || (isFetching && !isError && data === undefined)) {
    return (
      <div role="status" aria-busy="true" className={`${wrapperClass} flex gap-3 items-start motion-safe:animate-pulse`}>
        <div className="w-9 h-9 bg-dark-card border border-dark-border flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-1/2 bg-dark-card border border-dark-border" />
          <div className="h-3 w-3/4 bg-dark-card border border-dark-border" />
        </div>
      </div>
    );
  }

  if (isUnavailable) {
    return (
      <div className={`${wrapperClass} text-dark-muted flex items-center justify-between gap-2`}>
        <span>Esta publicación ya no está disponible.</span>
        <time dateTime={notif.created_at} title={formatExactDateTime(notif.created_at)} className="text-[10px] flex-shrink-0">
          {formatNotificationTime(notif.created_at)}
        </time>
      </div>
    );
  }

  if (isError) {
    return (
      <div className={`${wrapperClass} text-red-400 flex items-center justify-between gap-3`}>
        <span>No se pudo cargar la publicación.</span>
        <button
          type="button"
          onClick={() => void refetch()}
          className="px-2.5 py-1 border border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black font-bold text-[10px] pixel-button flex-shrink-0"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return null;
};

function buildFallbackPublication(notif: Notification): Publication {
  return {
    id: notif.target_publication_id || notif.id,
    author: notif.sender,
    type: notif.type === 'comment' ? 'reply' : notif.type === 'quote' ? 'quote' : 'default',
    content: null,
    created_at: notif.created_at,
    parent_publication_id: null,
    root_publication_id: null,
    images: [],
    embeds: [],
    upvotes_count: 0,
    shares_count: 0,
    quotes_count: 0,
    comments_count: 0,
  };
}

interface Props {
  notif: Notification;
  isUnread: boolean;
}

const NotificationPublicationCardBase: React.FC<Props> = ({ notif, isUnread }) => {
  const queryClient = useContext(QueryClientContext);
  const currentUser = useAuthStore((s) => s.user);
  const targetId = notif.target_publication_id;
  const livePub = usePublicationModel(notif.target_publication || targetId) || notif.target_publication;

  if (!livePub && queryClient && targetId) {
    return (
      <div data-scroll-anchor={`notif-${notif.id}`} className="relative">
        <NotificationPublicationFetcher targetId={targetId} notif={notif} isUnread={isUnread} />
      </div>
    );
  }

  const basePost = livePub || buildFallbackPublication(notif);
  const postToRender: Publication =
    basePost.type === 'reply' && !basePost.target_publication && !Array.isArray(basePost.reply_mentions) && currentUser
      ? {
          ...basePost,
          target_publication: {
            ...basePost,
            id: basePost.parent_publication_id || basePost.id,
            author: {
              id: currentUser.id,
              username: currentUser.username,
              name: currentUser.name,
              role: currentUser.role,
              icon_url: currentUser.icon_url,
              banner_url: currentUser.banner_url,
            },
          },
        }
      : basePost;

  return (
    <div
      data-scroll-anchor={`notif-${notif.id}`}
      className={isUnread ? 'bg-brand-500/15 border-l-4 border-l-brand-400 relative' : 'relative'}
    >
      <PublicationCard post={postToRender} hideBottomBorder hideThreadPreview />
    </div>
  );
};

export const NotificationPublicationCard = React.memo(NotificationPublicationCardBase);
