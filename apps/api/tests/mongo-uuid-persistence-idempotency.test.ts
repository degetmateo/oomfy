import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoMigrationRunner } from '../src/infrastructure/database/mongo/MongoMigrationRunner.js';
import { UuidFieldConverter } from '../src/infrastructure/database/mongo/UuidFieldConverter.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoPublicationRepository } from '../src/infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { MongoFollowRepository } from '../src/infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoChatRepository } from '../src/infrastructure/repositories/mongo/MongoChatRepository.js';
import { MongoMessageRepository } from '../src/infrastructure/repositories/mongo/MongoMessageRepository.js';
import { MongoNotificationRepository } from '../src/infrastructure/repositories/mongo/MongoNotificationRepository.js';
import { MongoReportRepository } from '../src/infrastructure/repositories/mongo/MongoReportRepository.js';
import { PushSubscriptionRepository } from '../src/infrastructure/repositories/mongo/PushSubscriptionRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoEmoteRepository } from '../src/infrastructure/repositories/mongo/MongoEmoteRepository.js';
import { MongoBookmarkRepository } from '../src/infrastructure/repositories/mongo/MongoBookmarkRepository.js';
import { MongoPollVoteRepository } from '../src/infrastructure/repositories/mongo/MongoPollVoteRepository.js';
import { MongoInviteCodeRepository } from '../src/infrastructure/repositories/mongo/MongoInviteCodeRepository.js';
import { MongoAffinityRepository } from '../src/infrastructure/repositories/mongo/MongoAffinityRepository.js';

function assertDocNeedsZeroUuidMigration(colName: string, rawDoc: any): void {
  expect(rawDoc, `${colName} doc should exist`).toBeTruthy();
  expect(UuidFieldConverter.isBsonUuid(rawDoc._id), `${colName}._id must be BSON UUID`).toBe(true);
  const converted = UuidFieldConverter.convertDeep(rawDoc);
  const diffs: string[] = [];
  for (const [k, v] of Object.entries(converted)) {
    if (k !== '_id' && UuidFieldConverter.hasChanged(v, rawDoc[k])) {
      diffs.push(k);
    }
  }
  expect(diffs, `${colName} doc produced unexpected migration diffs: ${diffs.join(', ')}`).toEqual([]);
}

describe('MongoDB Canonical UUID Persistence & Migration Idempotency', () => {
  const userA = uuidv7();
  const userB = uuidv7();
  const rootPubId = uuidv7();
  const quotePubId = uuidv7();
  const topicId = uuidv7();
  const chatId = uuidv7();
  const msgId = uuidv7();
  const notifId = uuidv7();
  const groupedNotifId = uuidv7();
  const reportId = uuidv7();
  const emoteId = uuidv7();
  const inviteId = uuidv7();
  const endpoint = `https://push.example.test/${uuidv7()}`;

  beforeAll(async () => {
    await MongoDatabase.connect();
    await MongoMigrationRunner.ensureIndexes();
  });

  afterAll(async () => {
    const db = MongoDatabase.getDb();
    const uVars = [...MongoIdHelper.idVariants(userA), ...MongoIdHelper.idVariants(userB)];
    const pVars = [...MongoIdHelper.idVariants(rootPubId), ...MongoIdHelper.idVariants(quotePubId)];
    await Promise.all([
      db.collection('members').deleteMany({ _id: { $in: uVars } }),
      db.collection('publications').deleteMany({ _id: { $in: pVars } }),
      db.collection('follows').deleteMany({ follower_id: { $in: uVars } }),
      db.collection('chats').deleteMany({ _id: { $in: MongoIdHelper.idVariants(chatId) } }),
      db.collection('messages').deleteMany({ _id: { $in: MongoIdHelper.idVariants(msgId) } }),
      db.collection('notifications').deleteMany({ _id: { $in: [...MongoIdHelper.idVariants(notifId), ...MongoIdHelper.idVariants(groupedNotifId)] } }),
      db.collection('reports').deleteMany({ _id: { $in: MongoIdHelper.idVariants(reportId) } }),
      db.collection('push_subscriptions').deleteMany({ endpoint }),
      db.collection('blocks').deleteMany({ blocker_id: { $in: uVars } }),
      db.collection('emotes').deleteMany({ _id: { $in: MongoIdHelper.idVariants(emoteId) } }),
      db.collection('bookmark_folders').deleteMany({ user_id: { $in: uVars } }),
      db.collection('bookmarks').deleteMany({ user_id: { $in: uVars } }),
      db.collection('poll_votes').deleteMany({ publication_id: { $in: pVars } }),
      db.collection('invite_codes').deleteMany({ _id: { $in: MongoIdHelper.idVariants(inviteId) } }),
      db.collection('user_topic_affinity').deleteMany({ user_id: { $in: uVars } }),
      db.collection('user_author_affinity').deleteMany({ user_id: { $in: uVars } }),
    ]);
    await MongoDatabase.close();
  });

  it('writes canonical BSON UUIDs and strings on every repository so re-running migration finds zero diffs', async () => {
    const db = MongoDatabase.getDb();
    await MongoMemberRepository.createOrUpdate({ id: userA, username: 'uuid_a', name: 'A', role: 'member' });
    await MongoMemberRepository.setPinnedPublication(userA, rootPubId);
    assertDocNeedsZeroUuidMigration('members', await db.collection('members').findOne(MongoIdHelper.idFilter(userA)));

    const rootPub: any = {
      id: rootPubId,
      author: { id: userA, username: 'uuid_a', name: 'A', role: 'member', icon_url: null, banner_url: null, badges: [] },
      type: 'default', content: 'Root with poll and topic', created_at: new Date().toISOString(),
      parent_publication_id: null, root_publication_id: null, thread_ids: [], images: [], embeds: [],
      poll: { options: [{ id: 'opt-0', text: 'Si', votes_count: 0 }, { id: 'opt-1', text: 'No', votes_count: 0 }], expires_at: new Date(Date.now() + 60_000).toISOString(), duration_minutes: 60, total_votes: 0 },
      topics: [{ topic_id: topicId, slug: 'gaming', confidence: 0.9 }], views_count: 0,
      upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0, target_publication: null,
    };
    await MongoPublicationRepository.create(rootPub);
    const quotePub: any = { ...rootPub, id: quotePubId, type: 'quote', content: 'Quoting root', parent_publication_id: rootPubId, thread_ids: [rootPubId], target_publication: rootPub };
    await MongoPublicationRepository.create(quotePub);

    const rawQuote = await db.collection('publications').findOne(MongoIdHelper.idFilter(quotePubId));
    assertDocNeedsZeroUuidMigration('publications', rawQuote);
    expect(rawQuote?.target_publication?.created_at instanceof Date).toBe(true);

    await MongoFollowRepository.follow({
      id: uuidv7(), follower_id: userA, followed_id: userB, created_at: new Date().toISOString(),
      follower: { id: userA, username: 'uuid_a', name: 'A', role: 'member', icon_url: null, banner_url: null },
      followed: { id: userB, username: 'uuid_b', name: 'B', role: 'member', icon_url: null, banner_url: null },
    });
    assertDocNeedsZeroUuidMigration('follows', await db.collection('follows').findOne({ follower_id: MongoIdHelper.toMongoId(userA) }));

    await MongoChatRepository.createPrivateChat(
      chatId,
      { id: userA, user_id: userA, username: 'uuid_a', name: 'A', icon_url: null },
      { id: userB, user_id: userB, username: 'uuid_b', name: 'B', icon_url: null }
    );
    await MongoChatRepository.updateLastMessage(chatId, { id: msgId, content: 'hi', sender_id: userA, created_at: new Date().toISOString() });
    assertDocNeedsZeroUuidMigration('chats', await db.collection('chats').findOne(MongoIdHelper.idFilter(chatId)));

    await MongoMessageRepository.insertMessage({
      id: msgId, chat_id: chatId, sender_id: userA,
      sender: { id: userA, username: 'uuid_a', name: 'A', icon_url: null },
      content: 'hi', reply_to: { id: uuidv7(), content: 'prev', sender_username: 'uuid_b' }, reply_to_id: uuidv7(), quoted_publication: rootPub,
    });
    assertDocNeedsZeroUuidMigration('messages', await db.collection('messages').findOne(MongoIdHelper.idFilter(msgId)));

    await MongoNotificationRepository.create({
      id: notifId, recipient_id: userB, sender: { id: userA, username: 'uuid_a', name: 'A', role: 'member', icon_url: null, banner_url: null },
      type: 'mention', target_publication_id: rootPubId, status: 'pending', created_at: new Date().toISOString(),
    });
    await MongoNotificationRepository.upsertGroupedInteraction({
      id: groupedNotifId, recipient_id: userB, sender: { id: userA, username: 'uuid_a', name: 'A', role: 'member', icon_url: null, banner_url: null },
      type: 'upvote', target_publication_id: rootPubId, status: 'pending', created_at: new Date().toISOString(),
    });
    assertDocNeedsZeroUuidMigration('notifications(single)', await db.collection('notifications').findOne(MongoIdHelper.idFilter(notifId)));
    assertDocNeedsZeroUuidMigration('notifications(grouped)', await db.collection('notifications').findOne(MongoIdHelper.idFilter(groupedNotifId)));

    await MongoReportRepository.create({
      id: reportId, reporter_id: userA, reporter_username: 'uuid_a', target_type: 'publication', target_id: rootPubId,
      target_username: 'uuid_a', target_content: 'Root', reason: 'spam', details: null, status: 'pending', created_at: new Date().toISOString(),
    });
    assertDocNeedsZeroUuidMigration('reports', await db.collection('reports').findOne(MongoIdHelper.idFilter(reportId)));

    await PushSubscriptionRepository.upsertSubscription(userA, { endpoint, keys: { p256dh: 'k1', auth: 'k2' } });
    assertDocNeedsZeroUuidMigration('push_subscriptions', await db.collection('push_subscriptions').findOne({ endpoint }));

    await MongoBlockRepository.block(userA, userB);
    assertDocNeedsZeroUuidMigration('blocks', await db.collection('blocks').findOne({ blocker_id: MongoIdHelper.toMongoId(userA) }));

    await MongoEmoteRepository.create({ id: emoteId, name: 'uuid_emote_1', image_url: 'https://cdn.example/e.png', creator_id: userA, creator_username: 'uuid_a', created_at: new Date().toISOString() });
    assertDocNeedsZeroUuidMigration('emotes', await db.collection('emotes').findOne(MongoIdHelper.idFilter(emoteId)));

    const folder = await MongoBookmarkRepository.createFolder(userA, 'Favs');
    await MongoBookmarkRepository.upsertBookmark(userA, rootPubId, folder.id);
    assertDocNeedsZeroUuidMigration('bookmark_folders', await db.collection('bookmark_folders').findOne(MongoIdHelper.idFilter(folder.id)));
    assertDocNeedsZeroUuidMigration('bookmarks', await db.collection('bookmarks').findOne({ user_id: MongoIdHelper.toMongoId(userA) }));

    await MongoPollVoteRepository.insertVote(rootPubId, userB, 'opt-0');
    assertDocNeedsZeroUuidMigration('poll_votes', await db.collection('poll_votes').findOne({ publication_id: MongoIdHelper.toMongoId(rootPubId) }));

    await MongoInviteCodeRepository.createMany([{ id: inviteId, code: `UUIDTEST-${inviteId.slice(0, 8)}`, created_by_id: userA, created_by_username: 'uuid_a', created_by_role: 'member', is_admin_created: false, created_at: new Date() }]);
    assertDocNeedsZeroUuidMigration('invite_codes', await db.collection('invite_codes').findOne(MongoIdHelper.idFilter(inviteId)));

    await MongoAffinityRepository.incrementTopicAffinity(userA, topicId, 'gaming', 1);
    await MongoAffinityRepository.incrementAuthorAffinity(userA, userB, 1.5);
    assertDocNeedsZeroUuidMigration('user_topic_affinity', await db.collection('user_topic_affinity').findOne({ user_id: MongoIdHelper.toMongoId(userA) }));
    assertDocNeedsZeroUuidMigration('user_author_affinity', await db.collection('user_author_affinity').findOne({ user_id: MongoIdHelper.toMongoId(userA) }));
  });
});
