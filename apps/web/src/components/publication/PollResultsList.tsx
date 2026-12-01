import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PublicationPoll } from '@oomfy/shared';
import { PollDomainHelper } from '../../models/PollDomainHelper.js';

interface Props {
  poll: PublicationPoll;
  isExpired: boolean;
  compact?: boolean;
}

export const PollResultsList: React.FC<Props> = ({ poll, isExpired, compact = false }) => {
  const percentages = PollDomainHelper.computePercentages(poll);
  const winners = isExpired ? PollDomainHelper.getWinningOptionIds(poll) : new Set<string>();

  return (
    <ul className="flex flex-col gap-2" aria-label="Resultados de la encuesta">
      {poll.options.map((opt) => {
        const pct = percentages.get(opt.id) ?? 0;
        const isVoted = poll.viewer_voted_option_id === opt.id;
        const isWinner = isExpired && winners.has(opt.id);
        const highlight = isVoted || isWinner;

        return (
          <li
            key={opt.id}
            className={`relative overflow-hidden border ${
              highlight ? 'border-brand-500/70 bg-dark-bg' : 'border-dark-border bg-dark-bg/70'
            }`}
          >
            <div
              aria-hidden="true"
              style={{ width: `${pct}%` }}
              className={`absolute inset-y-0 left-0 transition-[width] duration-300 ${
                highlight ? 'bg-brand-500/25' : 'bg-dark-border/50'
              }`}
            />
            <div className={`relative flex items-center justify-between gap-2 ${compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'}`}>
              <span className="inline-flex items-center gap-1.5 min-w-0 font-sans text-white">
                {isVoted && <CheckCircle2 className="w-4 h-4 text-brand-400 flex-shrink-0" aria-hidden="true" />}
                <span className={`break-words ${highlight ? 'font-bold' : ''}`}>{opt.text}</span>
                {isVoted && (
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 bg-brand-500/20 text-brand-400 border border-brand-500/40 flex-shrink-0">
                    Tu voto
                  </span>
                )}
              </span>
              <span className="flex items-center gap-2 font-mono text-xs flex-shrink-0 text-dark-text">
                <span className="text-dark-muted">
                  {opt.votes_count} {opt.votes_count === 1 ? 'voto' : 'votos'}
                </span>
                <span className="font-bold text-white min-w-[2.5rem] text-right">{pct}%</span>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
};
