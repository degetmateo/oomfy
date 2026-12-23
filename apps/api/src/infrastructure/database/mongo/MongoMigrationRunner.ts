import { Db, Collection, IndexSpecification, CreateIndexesOptions } from 'mongodb';
import { MongoDatabase } from './MongoDatabase.js';
import { UuidMigrationService } from './UuidMigrationService.js';
import { ForYouMigrationService } from './ForYouMigrationService.js';
import { PlatformMigrationService } from './PlatformMigrationService.js';
import { MongoMediaMigrationRepository } from '../../repositories/mongo/MongoMediaMigrationRepository.js';
import { MongoIdempotencyRepository } from '../../repositories/mongo/MongoIdempotencyRepository.js';

export class MongoMigrationRunner {
  private static async safeCreateIndex(col: Collection, spec: IndexSpecification, options?: CreateIndexesOptions): Promise<void> {
    try {
      await col.createIndex(spec, options);
    } catch (err: any) {
      if (err.code !== 85 && err.code !== 86 && err.code !== 11000) throw err;
    }
  }

  public static async ensureIndexes(): Promise<void> {
    const db: Db = await MongoDatabase.connect();

    const publications = db.collection('publications');
    await this.safeCreateIndex(publications, { created_at: -1 });
    await this.safeCreateIndex(publications, { type: 1, created_at: -1 });
    await this.safeCreateIndex(publications, { 'author.username': 1, created_at: -1 });
    await this.safeCreateIndex(publications, { 'author.id': 1, type: 1 });
    await this.safeCreateIndex(publications, { parent_publication_id: 1 });
    await this.safeCreateIndex(publications, { root_publication_id: 1 });
    await this.safeCreateIndex(publications, { root_publication_id: 1, type: 1 });

    const members = db.collection('members');
    await this.safeCreateIndex(members, { id: 1 });
    await this.safeCreateIndex(members, { username: 1 });
    await this.safeCreateIndex(members, { status: 1, follower_count: -1, publication_count: -1 });
    await this.safeCreateIndex(members, { created_at: -1 });
    await this.safeCreateIndex(members, { is_shadowbanned: 1 });

    const follows = db.collection('follows');
    await this.safeCreateIndex(follows, { follower_id: 1, followed_id: 1 }, { unique: true });
    await this.safeCreateIndex(follows, { followed_id: 1 });
    await this.safeCreateIndex(follows, { 'follower.username': 1 });
    await this.safeCreateIndex(follows, { 'followed.username': 1 });

    const upvotes = db.collection('upvotes');
    await this.safeCreateIndex(upvotes, { user_id: 1, publication_id: 1 }, { unique: true });
    await this.safeCreateIndex(upvotes, { publication_id: 1 });

    const notifications = db.collection('notifications');
    await this.safeCreateIndex(notifications, { recipient_id: 1, created_at: -1 });
    await this.safeCreateIndex(notifications, { recipient_id: 1, status: 1 });
    await this.safeCreateIndex(notifications, { recipient_id: 1, type: 1, target_publication_id: 1 });
    await this.safeCreateIndex(notifications, { recipient_id: 1, type: 1, created_at: -1 });

    const blocks = db.collection('blocks');
    await this.safeCreateIndex(blocks, { blocker_id: 1, blocked_id: 1 }, { unique: true });
    await this.safeCreateIndex(blocks, { blocked_id: 1 });

    const emotes = db.collection('emotes');
    const emoteIndexes = await emotes.listIndexes().toArray().catch(() => []);
    if (emoteIndexes.some((idx: any) => idx.name === 'name_lower_1' && idx.unique)) {
      await emotes.dropIndex('name_lower_1').catch(() => {});
    }
    await this.safeCreateIndex(emotes, { creator_id: 1, name_lower: 1 }, { unique: true });
    await this.safeCreateIndex(emotes, { name_lower: 1 });
    await this.safeCreateIndex(emotes, { creator_id: 1 });
    await this.safeCreateIndex(emotes, { created_at: -1 });

    const pushSubs = db.collection('push_subscriptions');
    await this.safeCreateIndex(pushSubs, { endpoint: 1 }, { unique: true });
    await this.safeCreateIndex(pushSubs, { user_id: 1, is_active: 1 });

    const bookmarkFolders = db.collection('bookmark_folders');
    await this.safeCreateIndex(bookmarkFolders, { user_id: 1, position: 1 });
    await this.safeCreateIndex(bookmarkFolders, { user_id: 1, name_lower: 1 }, { unique: true });

    const bookmarks = db.collection('bookmarks');
    await this.safeCreateIndex(bookmarks, { user_id: 1, publication_id: 1 }, { unique: true });
    await this.safeCreateIndex(bookmarks, { user_id: 1, folder_id: 1, position: 1 });
    await this.safeCreateIndex(bookmarks, { user_id: 1, created_at: -1 });
    await this.safeCreateIndex(bookmarks, { publication_id: 1 });

    const pollVotes = db.collection('poll_votes');
    await this.safeCreateIndex(pollVotes, { publication_id: 1, user_id: 1 }, { unique: true });
    await this.safeCreateIndex(pollVotes, { publication_id: 1 });

    const threadUnmentions = db.collection('thread_unmentions');
    await this.safeCreateIndex(threadUnmentions, { root_publication_id: 1, user_id: 1 }, { unique: true });
    await this.safeCreateIndex(threadUnmentions, { user_id: 1 });

    await ForYouMigrationService.ensureIndexes(db, this.safeCreateIndex.bind(this));
    await PlatformMigrationService.ensureIndexes(db, this.safeCreateIndex.bind(this));
    await MongoMediaMigrationRepository.ensureIndexes(db, this.safeCreateIndex.bind(this));
    await MongoIdempotencyRepository.ensureIndexes(db, this.safeCreateIndex.bind(this));
  }

  public static async run(): Promise<void> {
    const db: Db = await MongoDatabase.connect();
    await this.ensureIndexes();
    await ForYouMigrationService.ensureDefaultTopics(db);

    const members = db.collection('members');
    await members.updateMany({ terms_accepted: { $exists: false } }, { $set: { terms_accepted: false } });
    await members.updateMany(
      { $or: [{ follower_count: { $lt: 0 } }, { followed_count: { $lt: 0 } }, { publication_count: { $lt: 0 } }] },
      { $max: { follower_count: 0, followed_count: 0, publication_count: 0 } }
    );

    const publications = db.collection('publications');
    await publications.updateMany(
      { $or: [{ shares_count: { $lt: 0 } }, { share_count: { $lt: 0 } }, { upvotes_count: { $lt: 0 } }, { upvote_count: { $lt: 0 } }, { quotes_count: { $lt: 0 } }, { quote_count: { $lt: 0 } }, { comments_count: { $lt: 0 } }, { comment_count: { $lt: 0 } }] },
      { $max: { shares_count: 0, share_count: 0, upvotes_count: 0, upvote_count: 0, quotes_count: 0, quote_count: 0, comments_count: 0, comment_count: 0 } }
    );
    const stringDocs = await publications.find({ created_at: { $type: 'string' } }).toArray();
    for (const doc of stringDocs) {
      const d = new Date(doc.created_at);
      if (!isNaN(d.getTime())) await publications.updateOne({ _id: doc._id }, { $set: { created_at: d } });
    }

    await UuidMigrationService.migrateAll();
    await ForYouMigrationService.runVersionedBackfill(db);
    await PlatformMigrationService.runVersionedBackfill(db);
  }
}
