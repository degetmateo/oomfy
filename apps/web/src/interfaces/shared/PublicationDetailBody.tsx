import React from 'react';
import { RefreshCw } from 'lucide-react';
import { ReplyThreadGroup } from '../../components/publication/ReplyThreadGroup.js';
import { PublicationDetailSeo } from '../../components/publication/PublicationDetailSeo.js';
import { ThreadAncestorsList } from '../../components/publication/ThreadAncestorsList.js';
import { PublicationDetailArticle } from '../../components/publication/PublicationDetailArticle.js';
import { ReplyComposer } from '../../components/publication/ReplyComposer.js';
import { GuestSignupPromptCard } from '../../components/common/GuestSignupPromptCard.js';
import { usePublicationDetailViewModel } from '../../hooks/usePublicationDetailViewModel.js';

type DetailViewModel = ReturnType<typeof usePublicationDetailViewModel>;

interface PublicationDetailBodyProps {
  id: string;
  vm: DetailViewModel;
}

export const PublicationDetailBody: React.FC<PublicationDetailBodyProps> = ({ id, vm }) => {
  const {
    data,
    publication,
    ancestors,
    replies,
    isFetching,
    isAuthenticated,
    canDelete,
    targetArticleRef,
    handleDelete,
    handleSubmitReply,
    handleQuote,
  } = vm;

  if (!publication) return null;

  return (
    <>
      <PublicationDetailSeo publication={publication} repliesCount={isAuthenticated ? replies.length : 0} />
      {isAuthenticated && (
        <ThreadAncestorsList
          publicationId={publication.id}
          initialAncestors={ancestors}
          hasMoreInitial={Boolean(data?.has_more_ancestors)}
          totalAncestors={data?.total_ancestors || ancestors.length}
        />
      )}
      <PublicationDetailArticle
        publication={publication}
        repliesCount={isAuthenticated ? replies.length : 0}
        canDelete={canDelete}
        isAuthenticated={isAuthenticated}
        articleRef={targetArticleRef}
        onDelete={handleDelete}
        onQuote={handleQuote}
      />
      {isAuthenticated ? (
        <>
          <ReplyComposer targetId={id} parentPublication={publication} onSubmit={handleSubmitReply} />
          <div>
            {replies.length > 0 ? (
              replies.map((c) => (
                <ReplyThreadGroup
                  key={c.id}
                  reply={c}
                  rootAuthorId={publication.author.id}
                  rootAuthorUsername={publication.author.username}
                />
              ))
            ) : isFetching ? (
              <div className="p-8 text-center text-xs text-dark-muted flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-brand-400" />
                <span>Cargando respuestas...</span>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-dark-muted">
                No hay respuestas todavía. ¡Sé el primero en responder!
              </div>
            )}
            <div className="pb-12" />
          </div>
        </>
      ) : (
        <GuestSignupPromptCard
          message="¿Querés ver las respuestas y participar en esta conversación? Registrate"
          subtitle="Crea una cuenta o inicia sesión para leer el hilo completo y responder."
        />
      )}
    </>
  );
};
