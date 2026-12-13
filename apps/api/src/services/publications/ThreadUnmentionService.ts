import { UnmentionThreadResponse } from '@oomfy/shared';
import { BadRequestError, NotFoundError } from '../../errors/AppError.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { MongoThreadUnmentionRepository } from '../../infrastructure/repositories/mongo/MongoThreadUnmentionRepository.js';

export class ThreadUnmentionService {
  public static async execute(
    publicationId: string,
    user: { id: string; username: string }
  ): Promise<UnmentionThreadResponse> {
    let target = await MongoPublicationRepository.findById(publicationId);
    if (!target) throw new NotFoundError('Publicación no encontrada.');

    if (target.type === 'shared') {
      if (!target.parent_publication_id) {
        throw new BadRequestError('No se puede dejar de mencionar en esta publicación.');
      }
      const original = await MongoPublicationRepository.findById(target.parent_publication_id);
      if (!original || original.type === 'shared') {
        throw new BadRequestError('No se puede dejar de mencionar en esta publicación.');
      }
      target = original;
    }

    const threadRootId = target.root_publication_id || target.id;
    const { alreadyUnmentioned } = await MongoThreadUnmentionRepository.unmention(
      threadRootId,
      user.id,
      user.username
    );

    const userVariants = MongoIdHelper.idVariants(user.id);
    const db = MongoDatabase.getDb();
    const res = await db.collection('publications').updateMany(
      {
        root_publication_id: { $in: MongoIdHelper.idVariants(threadRootId) },
        type: 'reply',
      },
      {
        $pull: {
          reply_mentions: {
            $or: [{ id: { $in: userVariants } }, { user_id: { $in: userVariants } }],
          },
        } as any,
      }
    );

    return {
      root_publication_id: threadRootId,
      unmentioned: true,
      already_unmentioned: alreadyUnmentioned,
      updated_replies_count: res.modifiedCount || 0,
    };
  }
}
