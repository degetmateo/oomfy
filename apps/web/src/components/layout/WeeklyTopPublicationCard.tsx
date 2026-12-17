import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Publication, computeInteractionScoreBreakdown } from '@oomfy/shared';
import { usePublicationModel } from '../../hooks/usePublicationModel.js';
import { PublicationCacheService } from '../../services/PublicationCacheService.js';
import { formatExactDateTime, formatRelativeTime } from '../../utils/formatTime.js';
import { FormattedText } from '../common/FormattedText.js';
import { PixelAvatar } from '../common/PixelAvatar.js';
import { PixelComment } from '../icons/PixelComment.js';
import { PixelPaw } from '../icons/PixelPaw.js';
import { PixelQuote } from '../icons/PixelQuote.js';
import { PixelShare } from '../icons/PixelShare.js';
import { UserBadges } from '../icons/UserBadges.js';
import { WeeklyTopMediaPreview } from './WeeklyTopMediaPreview.js';

interface Props {
  publication: Publication;
}

export const WeeklyTopPublicationCard: React.FC<Props> = ({ publication: initialPublication }) => {
  const pub = usePublicationModel(initialPublication) || initialPublication;
  const breakdown = computeInteractionScoreBreakdown(pub);

  return (
    <article className="oomfy-aside-card p-3 flex flex-col gap-2.5 transition-colors">
      <header className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Link to={`/${pub.author.username}`} className="flex items-center gap-2 min-w-0 group">
            <PixelAvatar src={pub.author.icon_url} username={pub.author.username} sizeClass="w-8 h-8" />
            <div className="min-w-0 text-xs">
              <p className="font-bold text-white group-hover:text-brand-400 truncate leading-tight">
                {pub.author.name}
              </p>
              <p className="text-[10px] text-dark-muted truncate leading-tight">@{pub.author.username}</p>
            </div>
          </Link>
          <UserBadges role={pub.author.role} badges={pub.author.badges} variant="inline" />
        </div>
        <time
          dateTime={pub.created_at}
          title={formatExactDateTime(pub.created_at)}
          className="text-[10px] text-dark-muted flex-shrink-0"
        >
          {formatRelativeTime(pub.created_at)}
        </time>
      </header>

      {pub.content && (
        <div className="font-content text-xs text-dark-text leading-relaxed line-clamp-4 break-words overflow-hidden">
          <FormattedText text={pub.content} authorId={pub.author.id} />
        </div>
      )}

      <WeeklyTopMediaPreview publication={pub} />

      <footer className="flex flex-col gap-2 pt-2 border-t border-dark-border/60">
        <ul
          role="list"
          aria-label="Interacciones de la publicación"
          className="flex items-center justify-between text-[11px] text-dark-muted"
        >
          <li className="inline-flex items-center gap-1">
            <PixelComment size={13} />
            <span>{breakdown.comments}</span>
            <span className="sr-only">comentarios</span>
          </li>
          <li className={`inline-flex items-center gap-1 ${pub.is_shared ? 'text-brand-400' : ''}`}>
            <PixelShare size={13} active={Boolean(pub.is_shared)} />
            <span>{breakdown.shares}</span>
            <span className="sr-only">compartidos</span>
          </li>
          <li className={`inline-flex items-center gap-1 ${pub.is_quoted ? 'text-brand-400' : ''}`}>
            <PixelQuote size={13} active={Boolean(pub.is_quoted)} />
            <span>{breakdown.quotes}</span>
            <span className="sr-only">citados</span>
          </li>
          <li className={`inline-flex items-center gap-1 ${pub.is_upvoted ? 'text-brand-400' : ''}`}>
            <PixelPaw size={13} active={Boolean(pub.is_upvoted)} />
            <span>{breakdown.likes}</span>
            <span className="sr-only">me gusta</span>
          </li>
        </ul>

        <Link
          to={`/publication/${pub.id}`}
          onClick={() => PublicationCacheService.primePublication(pub)}
          className="oomfy-card-link inline-flex items-center justify-between text-[11px] font-bold text-brand-400 hover:underline"
        >
          <span>
            Ver publicación
            <span className="sr-only"> destacada de @{pub.author.username}</span>
          </span>
          <ArrowUpRight className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
        </Link>
      </footer>
    </article>
  );
};
