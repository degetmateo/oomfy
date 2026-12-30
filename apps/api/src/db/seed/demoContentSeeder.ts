import { Publication } from '@oomfy/shared';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { BookmarkService } from '../../services/bookmarks/BookmarkService.js';
import { ShareService } from '../../services/interactions/ShareService.js';
import { UpvoteService } from '../../services/interactions/UpvoteService.js';
import { CreatePublicationService } from '../../services/publications/CreatePublicationService.js';
import { CreateThreadService } from '../../services/publications/CreateThreadService.js';
import { PollVoteService } from '../../services/publications/PollVoteService.js';
import { PublicationPinService } from '../../services/publications/PublicationPinService.js';
import { DEMO_POLLS, DEMO_POSTS, DEMO_QUOTES, DEMO_REPLIES, DEMO_THREADS } from './demoPostsData.js';
import { SeededUser } from './demoUsersData.js';

function hoursAgoDate(hoursAgo: number, offsetMinutes = 0): Date {
  return new Date(Date.now() - hoursAgo * 3_600_000 + offsetMinutes * 60_000);
}

async function setCreatedAt(pubId: string, date: Date): Promise<void> {
  await MongoDatabase.getDb().collection('publications').updateOne(MongoIdHelper.idFilter(pubId), { $set: { created_at: date } });
}

export async function seedDemoContent(admin: SeededUser, usersByUsername: Map<string, SeededUser>, allUsers: SeededUser[]) {
  const pubsByKey = new Map<string, Publication>();
  const createdDates: Array<{ id: string; date: Date }> = [];
  const getAuthor = (username: string): SeededUser => usersByUsername.get(username) ?? admin;

  for (const post of DEMO_POSTS) {
    const pub = await CreatePublicationService.execute(
      { content: post.content, type: 'default', image_warnings: [], tenor: [], excluded_reply_mentions: [] },
      getAuthor(post.author)
    );
    pubsByKey.set(post.key, pub);
    createdDates.push({ id: pub.id, date: hoursAgoDate(post.hoursAgo) });
  }

  for (const poll of DEMO_POLLS) {
    const pub = await CreatePublicationService.execute(
      { content: poll.content, type: 'default', image_warnings: [], tenor: [], excluded_reply_mentions: [], poll: { options: poll.options, duration_minutes: 1440 } },
      getAuthor(poll.author)
    );
    pubsByKey.set(poll.key, pub);
    createdDates.push({ id: pub.id, date: hoursAgoDate(poll.hoursAgo) });
  }

  for (const thread of DEMO_THREADS) {
    const res = await CreateThreadService.execute(
      { type: 'default', excluded_reply_mentions: [], posts: thread.posts.map((content) => ({ content, image_warnings: [], tenor: [] })) },
      getAuthor(thread.author)
    );
    res.publications.forEach((p, idx) => createdDates.push({ id: p.id, date: hoursAgoDate(thread.hoursAgo, idx * 2) }));
    if (res.publications[0]) pubsByKey.set(thread.key, res.publications[0]);
  }

  for (const reply of DEMO_REPLIES) {
    const parent = pubsByKey.get(reply.parentKey);
    if (!parent) continue;
    const pub = await CreatePublicationService.execute(
      { content: reply.content, type: 'reply', target_id: parent.id, image_warnings: [], tenor: [], excluded_reply_mentions: [] },
      getAuthor(reply.author)
    );
    if (reply.key) pubsByKey.set(reply.key, pub);
    createdDates.push({ id: pub.id, date: hoursAgoDate(reply.hoursAgo) });
  }

  for (const quote of DEMO_QUOTES) {
    const target = pubsByKey.get(quote.targetKey);
    if (!target) continue;
    const pub = await CreatePublicationService.execute(
      { content: quote.content, type: 'quote', target_id: target.id, image_warnings: [], tenor: [], excluded_reply_mentions: [] },
      getAuthor(quote.author)
    );
    createdDates.push({ id: pub.id, date: hoursAgoDate(quote.hoursAgo) });
  }

  for (const entry of createdDates) await setCreatedAt(entry.id, entry.date);

  const pinTargets: Array<[string, string]> = [['oomfy_admin', 'admin_welcome'], ['luna_dev', 'thread_dev'], ['pixel_kuro', 'kuro_sprite']];
  for (const [uname, pkey] of pinTargets) {
    const u = usersByUsername.get(uname), p = pubsByKey.get(pkey);
    if (u && p) await PublicationPinService.pinPublication(u.id, p.id);
  }

  let pollVotesCount = 0;
  const nonAdmin = allUsers.filter((u) => u.id !== admin.id);
  for (let pIdx = 0; pIdx < DEMO_POLLS.length; pIdx++) {
    const pub = pubsByKey.get(DEMO_POLLS[pIdx].key);
    if (!pub?.poll?.options.length) continue;
    const voters = pIdx === 0 ? [admin, ...nonAdmin.slice(0, 7)] : nonAdmin.slice(0, 6 + (pIdx % 4));
    for (let vIdx = 0; vIdx < voters.length; vIdx++) {
      const opt = pub.poll.options[(vIdx + pIdx) % pub.poll.options.length];
      await PollVoteService.vote(pub.id, voters[vIdx].id, opt.id);
      pollVotesCount++;
    }
  }

  let upvotesCount = 0;
  let sharesCount = 0;
  const rootPubs = Array.from(pubsByKey.entries()).filter(([k]) => !k.startsWith('rep_'));
  for (let i = 0; i < rootPubs.length; i++) {
    const [, pub] = rootPubs[i];
    const likeTarget = i < 5 ? 10 : i < 16 ? 5 : i % 3 === 0 ? 2 : 1;
    const likers = allUsers.filter((u) => u.id !== pub.author.id).slice(0, likeTarget);
    for (const u of likers) {
      await UpvoteService.upvote(pub.id, u);
      upvotesCount++;
    }
    if (i < 8) {
      const sharers = allUsers.filter((u) => u.id !== pub.author.id).slice(0, i < 3 ? 2 : 1);
      for (const u of sharers) {
        await ShareService.share(pub.id, u);
        sharesCount++;
      }
    }
  }

  const inspo = await BookmarkService.createFolder(admin.id, 'Inspiración');
  const readLater = await BookmarkService.createFolder(admin.id, 'Para leer luego');
  for (const [pkey, folderId] of [['kuro_sprite', inspo.id], ['sofia_fanart', inspo.id], ['thread_dev', readLater.id], ['thread_astro', readLater.id]] as const) {
    const p = pubsByKey.get(pkey);
    if (p) await BookmarkService.saveBookmark(admin.id, p.id, folderId);
  }

  return {
    totalPublications: createdDates.length,
    samplePubId: pubsByKey.get('kuro_sprite')?.id,
    reportPubId: pubsByKey.get('fede_shitpost')?.id,
    upvotesCount,
    sharesCount,
    pollVotesCount,
  };
}
