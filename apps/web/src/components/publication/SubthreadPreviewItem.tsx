import React, { useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Publication } from '@oomfy/shared';
import { PublicationHeader } from './PublicationHeader.js';
import { PublicationMenu } from './PublicationMenu.js';
import { PublicationReplyBanner } from './PublicationReplyBanner.js';
import { PublicationRowShell } from './PublicationRowShell.js';
import { PublicationContentBlocks } from './PublicationContentBlocks.js';
import { usePublicationModel } from '../../hooks/usePublicationModel.js';
import { useCardClickGuard } from '../../hooks/useCardClickGuard.js';
import { PublicationCacheService } from '../../services/PublicationCacheService.js';
import { PublicationController } from '../../controllers/PublicationController.js';
import { useStableNavigate } from '../../hooks/useStableNavigate.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { getEffectiveReplyMentions } from '../../utils/replyMentionHelpers.js';

interface Props {
  item: Publication;
  connectTop?: boolean;
  connectBottom?: boolean;
  isRootAuthor?: boolean;
  avatarSizeClass?: string;
}

export const SubthreadPreviewItem: React.FC<Props> = ({
  item: rawItem, connectTop = true, connectBottom = false, isRootAuthor = false, avatarSizeClass = 'w-9 h-9',
}) => {
  const item = usePublicationModel(rawItem) || rawItem;
  const navigate = useStableNavigate();
  const queryClient = useContext(QueryClientContext);
  const userId = useAuthStore((s) => s.user?.id);
  const userRole = useAuthStore((s) => s.user?.role);
  const canDelete = Boolean(userId && (userId === item.author.id || (userRole && ['admin', 'mod'].includes(userRole))));

  const handleDelete = async () => {
    const dialog = useDialogStore.getState();
    if (!(await dialog.confirm({ title: 'Eliminar publicación', message: '¿Estás seguro de que deseas eliminar esta publicación? Esta acción no se puede deshacer.', isDanger: true }))) return;
    try { await PublicationController.deletePublication(item.id, queryClient); } catch (err: any) { dialog.alert(err.message, 'Error al eliminar'); }
  };

  const cardHandlers = useCardClickGuard(() => {
    PublicationCacheService.primePublication(item);
    navigate(`/publication/${item.id}`);
  });

  const authorBadge = isRootAuthor ? (
    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-brand-500/15 text-brand-400 border border-brand-500/40 uppercase tracking-wide">
      Autor
    </span>
  ) : undefined;
  const effectiveMentions = item.type === 'reply' ? getEffectiveReplyMentions(item) : [];

  return (
    <PublicationRowShell
      as="div"
      post={item}
      cardHandlers={cardHandlers}
      className="px-3.5 sm:px-4 py-3 hover:bg-dark-card/30 transition-colors flex gap-3 cursor-pointer font-mono relative"
      avatarSizeClass={avatarSizeClass}
      connectTop={connectTop ? 'subthread' : false}
      connectBottom={connectBottom ? 'subthread' : false}
      noCardNavOnRoot
      replyBanner={effectiveMentions.length > 1 ? (
        <PublicationReplyBanner
          replyMentions={item.reply_mentions}
          unmentionedUsernames={item.unmentioned_usernames}
          parentAuthorUsername={item.target_publication?.author?.username}
          parentPublicationId={item.parent_publication_id}
        />
      ) : undefined}
      header={
        <PublicationHeader
          name={item.author.name}
          username={item.author.username}
          role={item.author.role}
          badges={item.author.badges}
          createdAt={item.created_at}
          compact
          badgeSlot={authorBadge}
          rightSlot={<PublicationMenu postId={item.id} authorId={item.author.id} authorUsername={item.author.username} content={item.content} post={item} canDelete={canDelete} onDelete={handleDelete} />}
        />
      }
    >
      <PublicationContentBlocks post={item} variant="thread" />
    </PublicationRowShell>
  );
};
