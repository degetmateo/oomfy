import React from 'react';
import { Link } from 'react-router-dom';
import { ReplyMention } from '@oomfy/shared';
import { getEffectiveReplyMentions } from '../../utils/replyMentionHelpers.js';
import { ReplyMentionsOverflowPopover } from './ReplyMentionsOverflowPopover.js';

interface Props {
  replyMentions?: ReplyMention[];
  unmentionedUsernames?: string[];
  parentAuthorUsername?: string | null;
  parentPublicationId?: string | null;
  prefix?: string;
}

const MentionHandleLink: React.FC<{ username: string }> = ({ username }) => (
  <Link
    to={`/${username}`}
    data-no-card-nav="true"
    onClick={(e) => e.stopPropagation()}
    className="text-brand-400 font-bold hover:underline cursor-pointer"
  >
    @{username}
  </Link>
);

export const PublicationReplyBanner: React.FC<Props> = ({
  replyMentions,
  unmentionedUsernames,
  parentAuthorUsername,
  parentPublicationId,
  prefix = 'En respuesta a',
}) => {
  const mentions = getEffectiveReplyMentions({
    reply_mentions: replyMentions,
    unmentioned_usernames: unmentionedUsernames,
    target_publication: parentAuthorUsername ? ({ author: { username: parentAuthorUsername } } as any) : null,
  });

  return (
    <div className="text-[0.8125rem] leading-[1.4] text-dark-muted font-mono flex items-center gap-1.5 flex-wrap">
      <span>{prefix}</span>
      {mentions.length === 0 && (
        parentPublicationId ? (
          <Link
            to={`/publication/${parentPublicationId}`}
            data-no-card-nav="true"
            onClick={(e) => e.stopPropagation()}
            className="text-dark-muted hover:underline"
          >
            una publicación
          </Link>
        ) : (
          <span>una publicación</span>
        )
      )}
      {mentions.length === 1 && <MentionHandleLink username={mentions[0].username} />}
      {mentions.length === 2 && (
        <>
          <MentionHandleLink username={mentions[0].username} />
          <span>y</span>
          <MentionHandleLink username={mentions[1].username} />
        </>
      )}
      {mentions.length === 3 && (
        <>
          <MentionHandleLink username={mentions[0].username} />
          <span>,</span>
          <MentionHandleLink username={mentions[1].username} />
          <span>y</span>
          <MentionHandleLink username={mentions[2].username} />
        </>
      )}
      {mentions.length >= 4 && (
        <>
          <MentionHandleLink username={mentions[0].username} />
          <span>,</span>
          <MentionHandleLink username={mentions[1].username} />
          <ReplyMentionsOverflowPopover mentions={mentions} hiddenCount={mentions.length - 2} />
        </>
      )}
    </div>
  );
};
