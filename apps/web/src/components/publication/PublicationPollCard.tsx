import React, { useContext, useEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { BarChart2 } from 'lucide-react';
import { PublicationPoll } from '@oomfy/shared';
import { PollDomainHelper } from '../../models/PollDomainHelper.js';
import { PollController } from '../../controllers/PollController.js';
import { PollResultsList } from './PollResultsList.js';
import { PollVoteForm } from './PollVoteForm.js';
import { useStableNavigate } from '../../hooks/useStableNavigate.js';

interface Props {
  postId: string;
  poll: PublicationPoll;
  compact?: boolean;
}

export const PublicationPollCard: React.FC<Props> = ({ postId, poll, compact = false }) => {
  const queryClient = useContext(QueryClientContext);
  const navigate = useStableNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isExpired = PollDomainHelper.isExpired(poll, nowMs);
  const showResults = PollDomainHelper.canViewResults(poll, nowMs);
  const isOptimistic = postId.startsWith('temp-pub-');

  useEffect(() => {
    if (isExpired) return;
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [isExpired]);

  const handleVote = async (optionId: string) => {
    setIsSubmitting(true);
    try {
      await PollController.vote(postId, optionId, queryClient, () => navigate('/signin'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const totalLabel = `${poll.total_votes} ${poll.total_votes === 1 ? 'voto' : 'votos'}`;
  const remainingLabel = PollDomainHelper.formatRemainingTime(poll.expires_at, nowMs);

  return (
    <div
      data-no-card-nav="true"
      onClick={(e) => e.stopPropagation()}
      className={`border border-dark-border bg-dark-card/50 font-mono flex flex-col gap-2.5 ${compact ? 'p-2.5' : 'p-3'}`}
    >
      {showResults ? (
        <PollResultsList poll={poll} isExpired={isExpired} compact={compact} />
      ) : (
        <PollVoteForm
          options={poll.options}
          isOptimistic={isOptimistic}
          isSubmitting={isSubmitting}
          onVote={handleVote}
        />
      )}

      <div role="status" className="flex items-center justify-between gap-2 text-[11px] text-dark-muted pt-1 border-t border-dark-border/50">
        <span className="inline-flex items-center gap-1">
          <BarChart2 className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          <span>{totalLabel}</span>
        </span>
        <span>{remainingLabel}</span>
      </div>
    </div>
  );
};
