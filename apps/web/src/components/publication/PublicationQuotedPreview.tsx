import React from 'react';
import { X } from 'lucide-react';
import { Publication } from '@oomfy/shared';
import { formatRelativeTime, formatExactDateTime } from '../../utils/formatTime.js';
import { FormattedText } from '../common/FormattedText.js';
import { CachedMediaImage } from '../common/CachedMediaImage.js';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';
import { usePublicationModel } from '../../hooks/usePublicationModel.js';

interface Props {
  quotedPublication: Publication;
  onRemove?: () => void;
}

export const PublicationQuotedPreview: React.FC<Props> = ({ quotedPublication: rawQuoted, onRemove }) => {
  const quotedPublication = usePublicationModel(rawQuoted) || rawQuoted;

  return (
    <div className="relative mb-3 border border-dark-border p-2.5 bg-dark-card/50 text-xs font-mono">
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute top-2 right-2 text-dark-muted hover:text-white p-1"
          title="Quitar cita"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      <div className="flex items-center gap-2 mb-1">
        <span className="font-bold text-white">@{quotedPublication.author.username}</span>
        <span title={formatExactDateTime(quotedPublication.created_at)} className="text-dark-muted text-[10px]">
          • {formatRelativeTime(quotedPublication.created_at)}
        </span>
      </div>
      {quotedPublication.content && (
        <FormattedText text={quotedPublication.content} authorId={quotedPublication.author.id} className="text-dark-text whitespace-pre-line leading-relaxed font-sans block" />
      )}
      {quotedPublication.images && quotedPublication.images.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {quotedPublication.images.map((img: any, i: number) => {
            const safeSrc = resolveMediaUrl(img?.variants?.thumb || img?.variants?.feed || img?.url);
            return safeSrc ? (
              <CachedMediaImage
                key={`${safeSrc}-${i}`}
                src={safeSrc}
                alt="Adjunto de publicación citada"
                errorVariant="compact"
                errorLabel="Error"
                allowRetry={false}
                wrapperClassName="relative w-16 h-16 overflow-hidden border border-dark-border flex-shrink-0"
                className="w-full h-full object-cover"
              />
            ) : null;
          })}
        </div>
      )}
    </div>
  );
};
