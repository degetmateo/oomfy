import { CreatePollInput, LIMITS, PublicationPoll } from '@oomfy/shared';

export class PollDomainHelper {
  public static isExpired(poll: PublicationPoll, nowMs = Date.now()): boolean {
    if (poll.is_expired) return true;
    const exp = new Date(poll.expires_at).getTime();
    return Number.isFinite(exp) ? nowMs >= exp : true;
  }

  public static canViewResults(poll: PublicationPoll, nowMs = Date.now()): boolean {
    return Boolean(poll.viewer_voted_option_id) || this.isExpired(poll, nowMs);
  }

  public static computePercentages(poll: PublicationPoll): Map<string, number> {
    const map = new Map<string, number>();
    const total = Math.max(0, poll.total_votes || 0);
    for (const opt of poll.options) {
      const pct = total > 0 ? Math.round((Math.max(0, opt.votes_count) / total) * 100) : 0;
      map.set(opt.id, pct);
    }
    return map;
  }

  public static getWinningOptionIds(poll: PublicationPoll): Set<string> {
    const maxVotes = Math.max(0, ...poll.options.map((o) => Math.max(0, o.votes_count)));
    if (maxVotes === 0) return new Set();
    return new Set(poll.options.filter((o) => o.votes_count === maxVotes).map((o) => o.id));
  }

  public static formatRemainingTime(expiresAt: string, nowMs = Date.now()): string {
    const diffMs = new Date(expiresAt).getTime() - nowMs;
    if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Encuesta finalizada';
    const diffMin = Math.ceil(diffMs / 60_000);
    if (diffMin <= 1) return 'Queda menos de 1 min';
    if (diffMin < 60) return `Quedan ${diffMin} min`;
    const hours = Math.floor(diffMin / 60);
    const remMin = diffMin % 60;
    return remMin > 0 ? `Quedan ${hours} h ${remMin} min` : `Quedan ${hours} h`;
  }

  public static buildOptimisticPoll(input: CreatePollInput, nowMs = Date.now()): PublicationPoll {
    const duration = Math.min(LIMITS.POLL_DURATION_MAX_MINUTES, Math.max(LIMITS.POLL_DURATION_MIN_MINUTES, input.duration_minutes));
    return {
      options: input.options.map((text, idx) => ({ id: `opt-${idx}`, text: text.trim(), votes_count: 0 })),
      expires_at: new Date(nowMs + duration * 60_000).toISOString(),
      duration_minutes: duration,
      total_votes: 0,
      is_expired: false,
      viewer_voted_option_id: null,
    };
  }

  public static applyOptimisticVote(poll: PublicationPoll, optionId: string): PublicationPoll {
    return {
      ...poll,
      viewer_voted_option_id: optionId,
      total_votes: Math.max(0, poll.total_votes) + 1,
      options: poll.options.map((opt) =>
        opt.id === optionId ? { ...opt, votes_count: Math.max(0, opt.votes_count) + 1 } : opt
      ),
    };
  }

  public static mergePollState(
    prev?: PublicationPoll | null,
    incoming?: PublicationPoll | null,
    keepLocal = false
  ): PublicationPoll | null | undefined {
    if (incoming === undefined) return prev;
    if (incoming === null) return null;
    if (!prev) return incoming;
    if (keepLocal && prev.viewer_voted_option_id) {
      return {
        ...incoming,
        viewer_voted_option_id: prev.viewer_voted_option_id,
        total_votes: Math.max(prev.total_votes, incoming.total_votes),
        options: incoming.options.map((opt, idx) => ({
          ...opt,
          votes_count: Math.max(opt.votes_count, prev.options[idx]?.votes_count ?? 0),
        })),
      };
    }
    const voted = incoming.viewer_voted_option_id ?? prev.viewer_voted_option_id ?? null;
    return { ...incoming, viewer_voted_option_id: voted };
  }

  public static mergeRealtimePoll(
    prev: PublicationPoll | null | undefined,
    incoming: PublicationPoll
  ): PublicationPoll | null | undefined {
    if (!prev) return incoming;
    const expired = this.isExpired(incoming);
    const reveal = Boolean(prev.viewer_voted_option_id) || expired;
    return {
      ...prev,
      expires_at: incoming.expires_at,
      duration_minutes: incoming.duration_minutes,
      is_expired: expired,
      total_votes: Math.max(prev.total_votes, incoming.total_votes),
      options: reveal ? incoming.options : prev.options,
    };
  }
}
