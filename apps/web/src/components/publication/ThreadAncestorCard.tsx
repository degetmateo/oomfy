import React, { useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Publication } from '@oomfy/shared';
import { PublicationHeader } from './PublicationHeader.js';
import { PublicationMenu } from './PublicationMenu.js';
import { PublicationReplyBanner } from './PublicationReplyBanner.js';
import { PublicationRowShell } from './PublicationRowShell.js';
import { PublicationContentBlocks } from './PublicationContentBlocks.js';
import { useCardClickGuard } from '../../hooks/useCardClickGuard.js';
import { usePublicationModel } from '../../hooks/usePublicationModel.js';
import { useStableNavigate } from '../../hooks/useStableNavigate.js';
import { PublicationController } from '../../controllers/PublicationController.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { getEffectiveReplyMentions } from '../../utils/replyMentionHelpers.js';

interface Props {
  post: Publication;
  showTopLine?: boolean;
  showBottomLine?: boolean;
}

export const ThreadAncestorCard: React.FC<Props> = ({ post: rawPost, showTopLine = false, showBottomLine = true }) => {
  const post = usePublicationModel(rawPost) || rawPost;
  const navigate = useStableNavigate();
  const queryClient = useContext(QueryClientContext);
  const userId = useAuthStore((s) => s.user?.id);
  const userRole = useAuthStore((s) => s.user?.role);
  const canDelete = Boolean(userId && (userId === post.author.id || (userRole && ['admin', 'mod'].includes(userRole))));

  const handleDelete = async () => {
    const dialog = useDialogStore.getState();
    if (!(await dialog.confirm({ title: 'Eliminar publicación', message: '¿Estás seguro de que deseas eliminar esta publicación? Esta acción no se puede deshacer.', isDanger: true }))) return;
    try { await PublicationController.deletePublication(post.id, queryClient); } catch (err: any) { dialog.alert(err.message, 'Error al eliminar'); }
  };

  const cardHandlers = useCardClickGuard(() => navigate(`/publication/${post.id}`));
  const effectiveMentions = post.type === 'reply' ? getEffectiveReplyMentions(post) : [];

  return (
    <PublicationRowShell
      as="article"
      post={post}
      cardHandlers={cardHandlers}
      className="p-3.5 sm:p-4 hover:bg-dark-card/30 transition-colors flex gap-3 cursor-pointer font-mono relative"
      avatarSizeClass="w-11 h-11"
      connectTop={showTopLine ? 'ancestor' : false}
      connectBottom={showBottomLine ? 'ancestor' : false}
      replyBanner={effectiveMentions.length > 1 ? (
        <PublicationReplyBanner
          replyMentions={post.reply_mentions}
          unmentionedUsernames={post.unmentioned_usernames}
          parentAuthorUsername={post.target_publication?.author?.username}
          parentPublicationId={post.parent_publication_id}
        />
      ) : undefined}
      header={
        <PublicationHeader
          name={post.author.name}
          username={post.author.username}
          role={post.author.role}
          badges={post.author.badges}
          createdAt={post.created_at}
          compact
          rightSlot={<PublicationMenu postId={post.id} authorId={post.author.id} authorUsername={post.author.username} content={post.content} post={post} canDelete={canDelete} onDelete={handleDelete} />}
        />
      }
    >
      <div className="pb-1">
        <PublicationContentBlocks
          post={post}
          variant="thread"
          quoteTarget={(post.type === 'quote' || post.type === 'shared') ? post.target_publication : undefined}
        />
      </div>
    </PublicationRowShell>
  );
};
