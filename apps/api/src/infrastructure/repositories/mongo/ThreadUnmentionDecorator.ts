import { Publication } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoThreadUnmentionRepository } from './MongoThreadUnmentionRepository.js';

function collectNodes(posts: Publication[], out: Publication[] = []): Publication[] {
  for (const post of posts) {
    if (!post) continue;
    out.push(post);
    if (post.target_publication) collectNodes([post.target_publication], out);
    if (post.author_thread_preview?.length) collectNodes(post.author_thread_preview, out);
    if (post.subthread_preview?.length) collectNodes(post.subthread_preview, out);
  }
  return out;
}

export class ThreadUnmentionDecorator {
  public static async decorate(posts: Publication[], userId?: string): Promise<Publication[]> {
    if (!posts || posts.length === 0 || !MongoDatabase.isConnected()) return posts;
    const nodes = collectNodes(posts);
    const rootIds = Array.from(
      new Set(
        nodes
          .filter((n) => n.type !== 'shared' && Boolean(n.root_publication_id || n.id))
          .map((n) => String(n.root_publication_id || n.id))
      )
    );
    if (rootIds.length === 0) return posts;

    const byRoot = await MongoThreadUnmentionRepository.findByRootIds(rootIds);
    if (byRoot.size === 0) return posts;

    const viewerLower = userId ? userId.toLowerCase() : null;
    for (const node of nodes) {
      if (node.type === 'shared') continue;
      const rootKey = String(node.root_publication_id || node.id || '').toLowerCase();
      const entries = byRoot.get(rootKey);
      if (!entries || entries.length === 0) continue;

      const usernames = Array.from(new Set(entries.map((e) => e.username.toLowerCase()).filter(Boolean)));
      if (usernames.length > 0) node.unmentioned_usernames = usernames;
      if (viewerLower && entries.some((e) => e.userId.toLowerCase() === viewerLower)) {
        node.is_unmentioned_in_thread = true;
      }
    }
    return posts;
  }
}
