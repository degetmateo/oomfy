import { CreatePollInput, LIMITS, PollOption, PublicationPoll } from '@oomfy/shared';

export class PollMapper {
  public static buildNewPoll(input: CreatePollInput, now = new Date()): PublicationPoll {
    const durationMinutes = Math.min(
      LIMITS.POLL_DURATION_MAX_MINUTES,
      Math.max(LIMITS.POLL_DURATION_MIN_MINUTES, Math.round(input.duration_minutes))
    );
    const expiresAt = new Date(now.getTime() + durationMinutes * 60_000).toISOString();
    const options: PollOption[] = input.options.slice(0, LIMITS.POLL_OPTIONS_MAX).map((raw, idx) => ({
      id: `opt-${idx}`,
      text: raw.trim().slice(0, LIMITS.POLL_OPTION_TEXT_MAX),
      votes_count: 0,
    }));

    return {
      options,
      expires_at: expiresAt,
      duration_minutes: durationMinutes,
      total_votes: 0,
      is_expired: false,
      viewer_voted_option_id: null,
    };
  }

  public static toDomain(raw: any): PublicationPoll | null {
    if (!raw || !Array.isArray(raw.options) || raw.options.length < LIMITS.POLL_OPTIONS_MIN) return null;
    const options: PollOption[] = raw.options
      .slice(0, LIMITS.POLL_OPTIONS_MAX)
      .map((opt: any, idx: number) => ({
        id: typeof opt?.id === 'string' && opt.id.trim() ? opt.id.trim() : `opt-${idx}`,
        text: typeof opt?.text === 'string' ? opt.text.trim().slice(0, LIMITS.POLL_OPTION_TEXT_MAX) : '',
        votes_count: Math.max(0, Number(opt?.votes_count) || 0),
      }))
      .filter((opt: PollOption) => opt.text.length > 0);
    if (options.length < LIMITS.POLL_OPTIONS_MIN) return null;

    const expiresDate = raw.expires_at ? new Date(raw.expires_at) : null;
    if (!expiresDate || Number.isNaN(expiresDate.getTime())) return null;
    const totalVotes = Math.max(
      0,
      Number.isFinite(Number(raw.total_votes)) ? Number(raw.total_votes) : 0,
      options.reduce((sum, o) => sum + o.votes_count, 0)
    );
    const duration = Math.min(
      LIMITS.POLL_DURATION_MAX_MINUTES,
      Math.max(LIMITS.POLL_DURATION_MIN_MINUTES, Number(raw.duration_minutes) || LIMITS.POLL_DURATION_DEFAULT_MINUTES)
    );

    return {
      options,
      expires_at: expiresDate.toISOString(),
      duration_minutes: duration,
      total_votes: totalVotes,
      is_expired: Date.now() >= expiresDate.getTime(),
      ...(typeof raw.viewer_voted_option_id === 'string' || raw.viewer_voted_option_id === null
        ? { viewer_voted_option_id: raw.viewer_voted_option_id }
        : {}),
    };
  }

  public static toPersistence(poll?: PublicationPoll | null): Record<string, any> | null {
    const clean = this.toDomain(poll);
    if (!clean) return null;
    return {
      options: clean.options.map((o) => ({ id: o.id, text: o.text, votes_count: Math.max(0, o.votes_count) })),
      expires_at: clean.expires_at,
      duration_minutes: clean.duration_minutes,
      total_votes: Math.max(0, clean.total_votes),
    };
  }

  public static stripViewerFlags(poll?: PublicationPoll | null): PublicationPoll | null {
    const clean = this.toDomain(poll);
    if (!clean) return null;
    const copy = { ...clean };
    delete copy.viewer_voted_option_id;
    return copy;
  }

  public static projectForViewer(
    poll: PublicationPoll,
    viewerVotedOptionId: string | null,
    nowMs = Date.now()
  ): PublicationPoll {
    const expiresMs = new Date(poll.expires_at).getTime();
    const isExpired = Number.isFinite(expiresMs) ? nowMs >= expiresMs : true;
    const canSeeCounts = Boolean(viewerVotedOptionId) || isExpired;

    return {
      options: poll.options.map((o) => ({
        id: o.id,
        text: o.text,
        votes_count: canSeeCounts ? Math.max(0, o.votes_count) : 0,
      })),
      expires_at: poll.expires_at,
      duration_minutes: poll.duration_minutes,
      total_votes: Math.max(0, poll.total_votes),
      is_expired: isExpired,
      viewer_voted_option_id: viewerVotedOptionId,
    };
  }
}
