import { Publication } from '@oomfy/shared';
import { MongoPollVoteRepository } from './MongoPollVoteRepository.js';
import { PollMapper } from './PollMapper.js';

export class PollDecoratorHelper {
  private static collectPollPublications(posts: Publication[]): Publication[] {
    const out: Publication[] = [];
    for (const post of posts) {
      if (post?.poll) out.push(post);
      if (post?.target_publication?.poll) out.push(post.target_publication);
      for (const preview of [...(post?.author_thread_preview || []), ...(post?.subthread_preview || [])]) {
        if (preview?.poll) out.push(preview);
      }
    }
    return out;
  }

  public static async decoratePolls(posts: Publication[], userId?: string): Promise<void> {
    if (!posts || posts.length === 0) return;
    const withPolls = this.collectPollPublications(posts);
    if (withPolls.length === 0) return;

    const pubIds = Array.from(new Set(withPolls.map((p) => p.id).filter(Boolean)));
    const voteMap = userId
      ? await MongoPollVoteRepository.findUserVotesForPublications(userId, pubIds)
      : new Map<string, string>();

    const nowMs = Date.now();
    for (const pub of withPolls) {
      if (!pub.poll) continue;
      const votedOption = voteMap.get(pub.id.toLowerCase()) ?? null;
      pub.poll = PollMapper.projectForViewer(pub.poll, votedOption, nowMs);
    }
  }
}
