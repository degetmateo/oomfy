import path from 'path';
import { pathToFileURL } from 'url';
import { Environment } from '../config/Environment.js';
import { BackgroundTaskDispatcher } from '../infrastructure/async/BackgroundTaskDispatcher.js';
import { ForYouCacheRegistry } from '../infrastructure/cache/ForYouCacheRegistry.js';
import { CassandraDatabase } from '../infrastructure/database/cassandra/CassandraDatabase.js';
import { CassandraMigrationRunner } from '../infrastructure/database/cassandra/CassandraMigrationRunner.js';
import { ForYouMigrationService } from '../infrastructure/database/mongo/ForYouMigrationService.js';
import { MongoDatabase } from '../infrastructure/database/mongo/MongoDatabase.js';
import { MongoMigrationRunner } from '../infrastructure/database/mongo/MongoMigrationRunner.js';
import { PostgresPool } from '../infrastructure/database/postgres/PostgresPool.js';
import { MongoIdHelper } from '../infrastructure/repositories/mongo/MongoIdHelper.js';
import { seedAdmin } from './seed-admin.js';
import { seedDemoContent } from './seed/demoContentSeeder.js';
import { seedDemoChatsAndReports } from './seed/demoMessagingSeeder.js';
import { seedDemoUsersAndGraph } from './seed/demoSocialSeeder.js';
import { DEMO_EMAIL_DOMAIN, DEMO_PASSWORD, SeededUser } from './seed/demoUsersData.js';

async function findExistingDemoIds(): Promise<string[]> {
  const { rows } = await PostgresPool.getInstance().query<{ id: string }>(
    `SELECT id FROM members WHERE email LIKE $1`,
    [`%@${DEMO_EMAIL_DOMAIN}`]
  );
  return rows.map((r) => r.id);
}

async function cleanupDemoData(demoIds: string[], adminId: string): Promise<void> {
  if (demoIds.length === 0) return;
  const db = MongoDatabase.getDb();
  const variants = demoIds.flatMap((id) => MongoIdHelper.idVariants(id));
  await Promise.all([
    db.collection('members').deleteMany({ $or: [{ _id: { $in: variants } }, { id: { $in: demoIds } }] }),
    db.collection('publications').deleteMany({ $or: [{ 'author._id': { $in: variants } }, { 'author.id': { $in: demoIds } }] }),
    db.collection('follows').deleteMany({ $or: [{ follower_id: { $in: variants } }, { followed_id: { $in: variants } }] }),
    db.collection('upvotes').deleteMany({ user_id: { $in: variants } }),
    db.collection('notifications').deleteMany({ $or: [{ recipient_id: { $in: variants } }, { 'sender.id': { $in: demoIds } }] }),
    db.collection('poll_votes').deleteMany({ user_id: { $in: variants } }),
    db.collection('reports').deleteMany({ reporter_id: { $in: variants } }),
    db.collection('user_topic_affinity').deleteMany({ user_id: { $in: variants } }),
    db.collection('user_author_affinity').deleteMany({ $or: [{ user_id: { $in: variants } }, { author_id: { $in: variants } }] }),
    db.collection('bookmarks').deleteMany({ user_id: { $in: MongoIdHelper.idVariants(adminId) } }),
    db.collection('bookmark_folders').deleteMany({ user_id: { $in: MongoIdHelper.idVariants(adminId) } }),
    PostgresPool.getInstance().query(`DELETE FROM members WHERE id = ANY($1::uuid[])`, [demoIds]),
  ]);
}

export async function seedDemo(options: { reset?: boolean; force?: boolean } = {}): Promise<void> {
  if (Environment.isProduction() && !options.force) {
    throw new Error('Refusing to seed demo data in production without --force.');
  }

  await MongoDatabase.connect();
  await MongoMigrationRunner.ensureIndexes();
  await ForYouMigrationService.ensureDefaultTopics(MongoDatabase.getDb());
  await PostgresPool.getInstance().query('SELECT 1');
  await CassandraDatabase.connect();
  await CassandraMigrationRunner.ensureTables();

  const adminRes = await seedAdmin();
  const admin: SeededUser = {
    id: adminRes.id, username: adminRes.username, name: 'Admin', email: adminRes.email,
    role: 'admin', topics: ['desarrollo-web', 'pixel-art', 'gaming', 'retro'],
  };

  const existingIds = await findExistingDemoIds();
  if (existingIds.length > 0 && !options.reset) {
    console.log(`ℹ️ Demo data already seeded (${existingIds.length} users). Pass --reset to recreate.`);
    return;
  }
  if (existingIds.length > 0 && options.reset) {
    console.log(`🧹 Resetting ${existingIds.length} existing demo users and related Mongo data...`);
    await cleanupDemoData(existingIds, admin.id);
  }

  console.log('🌱 Seeding users, topics, and follow graph...');
  const { usersByUsername, allUsers, followsCreated } = await seedDemoUsersAndGraph(admin);
  console.log('📝 Seeding posts, polls, threads, replies, quotes, engagement, and bookmarks...');
  const content = await seedDemoContent(admin, usersByUsername, allUsers);
  console.log('💬 Seeding Cassandra chats, DMs, and moderation reports...');
  const messaging = await seedDemoChatsAndReports(admin, usersByUsername, content.samplePubId, content.reportPubId);

  await BackgroundTaskDispatcher.waitForIdle();
  const allIds = allUsers.map((u) => u.id);
  await MongoDatabase.getDb().collection('members').updateMany(
    { $or: [{ _id: { $in: allIds.flatMap((id) => MongoIdHelper.idVariants(id)) } }, { id: { $in: allIds } }] },
    { $set: { is_shadowbanned: false } }
  );
  await PostgresPool.getInstance().query(
    `UPDATE user_trust_profiles SET trust_score = 85 WHERE user_id = ANY($1::uuid[])`, [allIds]
  ).catch(() => {});
  await ForYouCacheRegistry.get().invalidateFeed(admin.id);

  console.log('✅ Demo seed complete:', {
    users: allUsers.length, follows: followsCreated, publications: content.totalPublications,
    upvotes: content.upvotesCount, shares: content.sharesCount, pollVotes: content.pollVotesCount,
    chats: messaging.chatsCount, messages: messaging.messagesCount, reports: messaging.reportsCount,
    demoPassword: DEMO_PASSWORD, adminUsername: admin.username,
  });
}

const isDirectRun = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectRun) {
  const args = process.argv.slice(2);
  seedDemo({ reset: args.includes('--reset'), force: args.includes('--force') })
    .catch((err: unknown) => {
      console.error('❌ Error seeding demo data:', err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await Promise.allSettled([PostgresPool.close(), MongoDatabase.close(), CassandraDatabase.close()]);
    });
}
