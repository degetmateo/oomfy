import { v7 as uuidv7 } from 'uuid';
import { PublicationPoll } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';
import { PollMapper } from './PollMapper.js';

function toIdString(val: any): string {
  if (val && typeof val === 'object' && typeof val.toUUID === 'function') {
    try {
      return val.toUUID().toString();
    } catch { /* fallback */ }
  }
  return String(val ?? '');
}

export class MongoPollVoteRepository {
  private static votesCol() {
    return MongoDatabase.getDb().collection<any>('poll_votes');
  }

  private static publicationsCol() {
    return MongoDatabase.getDb().collection<any>('publications');
  }

  public static async findUserVotesForPublications(
    userId: string,
    pubIds: string[]
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (!userId || pubIds.length === 0) return result;
    const pubVariants = Array.from(new Set(pubIds.flatMap((id) => MongoIdHelper.idVariants(id))));
    const docs = await this.votesCol()
      .find({
        user_id: { $in: MongoIdHelper.idVariants(userId) },
        publication_id: { $in: pubVariants },
      })
      .toArray();
    for (const doc of docs) {
      const pubKey = toIdString(doc.publication_id).toLowerCase();
      if (pubKey && typeof doc.option_id === 'string') result.set(pubKey, doc.option_id);
    }
    return result;
  }

  public static async findUserVote(pubId: string, userId: string): Promise<string | null> {
    if (!pubId || !userId) return null;
    const doc = await this.votesCol().findOne({
      publication_id: { $in: MongoIdHelper.idVariants(pubId) },
      user_id: { $in: MongoIdHelper.idVariants(userId) },
    });
    return typeof doc?.option_id === 'string' ? doc.option_id : null;
  }

  public static async insertVote(
    pubId: string,
    userId: string,
    optionId: string
  ): Promise<'inserted' | 'duplicate'> {
    const rawId = uuidv7();
    const id = MongoIdHelper.toMongoId(rawId);
    try {
      await this.votesCol().insertOne({
        _id: id,
        id: rawId,
        publication_id: MongoIdHelper.toMongoId(pubId),
        user_id: MongoIdHelper.toMongoId(userId),
        option_id: optionId,
        created_at: new Date(),
      });
      return 'inserted';
    } catch (err: any) {
      if (err?.code === 11000) return 'duplicate';
      throw err;
    }
  }

  public static async incrementOptionVote(
    pubId: string,
    optionId: string
  ): Promise<PublicationPoll | null> {
    const doc = await this.publicationsCol().findOneAndUpdate(
      { $and: [MongoIdHelper.idFilter(pubId), { 'poll.options.id': optionId }] },
      { $inc: { 'poll.options.$.votes_count': 1, 'poll.total_votes': 1 } },
      { returnDocument: 'after' }
    );
    const updated = doc?.value !== undefined ? doc.value : doc;
    return PollMapper.toDomain(updated?.poll);
  }

  public static async deleteByPublicationId(pubId: string): Promise<void> {
    await this.votesCol().deleteMany({ publication_id: { $in: MongoIdHelper.idVariants(pubId) } });
  }
}
