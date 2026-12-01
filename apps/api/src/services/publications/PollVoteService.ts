import { PublicationPoll } from '@oomfy/shared';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { MongoPollVoteRepository } from '../../infrastructure/repositories/mongo/MongoPollVoteRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { PollMapper } from '../../infrastructure/repositories/mongo/PollMapper.js';
import { SocketGateway } from '../../socket/SocketGateway.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../errors/AppError.js';

export class PollVoteService {
  public static async vote(
    publicationId: string,
    userId: string,
    optionId: string
  ): Promise<PublicationPoll> {
    const pub = await MongoPublicationRepository.findById(publicationId);
    if (!pub || !pub.poll) {
      throw new NotFoundError('Encuesta no encontrada.');
    }

    if (
      pub.author?.id &&
      pub.author.id !== userId &&
      (await MongoBlockRepository.isBlockedEitherWay(userId, pub.author.id))
    ) {
      throw new ForbiddenError('No puedes interactuar con las publicaciones de este usuario.');
    }

    const expiresMs = new Date(pub.poll.expires_at).getTime();
    if (!Number.isFinite(expiresMs) || Date.now() >= expiresMs) {
      throw new BadRequestError('Esta encuesta ya ha finalizado.');
    }

    if (!pub.poll.options.some((opt) => opt.id === optionId)) {
      throw new BadRequestError('La opción seleccionada no existe.');
    }

    const voteStatus = await MongoPollVoteRepository.insertVote(publicationId, userId, optionId);
    if (voteStatus === 'duplicate') {
      throw new ConflictError('Ya has votado en esta encuesta.');
    }

    const updated = await MongoPollVoteRepository.incrementOptionVote(publicationId, optionId);
    if (!updated) {
      throw new NotFoundError('Encuesta no encontrada.');
    }

    const publicPoll = PollMapper.stripViewerFlags(updated);
    if (publicPoll) {
      SocketGateway.broadcastPollUpdated(publicationId, publicPoll);
    }

    return PollMapper.projectForViewer(updated, optionId);
  }
}
