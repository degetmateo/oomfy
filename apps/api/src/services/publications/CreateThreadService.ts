import crypto from 'crypto';
import { CreateThreadInput, CreateThreadResponse, Publication } from '@oomfy/shared';
import { ThreadPublicationBuilder } from '../../domain/ThreadPublicationBuilder.js';
import { AppError, BadRequestError, ConflictError, ForbiddenError } from '../../errors/AppError.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoIdempotencyRepository } from '../../infrastructure/repositories/mongo/MongoIdempotencyRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { MongoTopicRepository } from '../../infrastructure/repositories/mongo/MongoTopicRepository.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { AffinityUpdateService } from '../topics/AffinityUpdateService.js';
import { PublicationTopicClassifier } from '../topics/PublicationTopicClassifier.js';
import { AuthorProfileResolver } from './AuthorProfileResolver.js';
import { ResolvedThreadDraft, ThreadMediaEmbedBatcher } from './ThreadMediaEmbedBatcher.js';
import { ThreadMentionAccumulatorService } from './ThreadMentionAccumulatorService.js';
import { ThreadNotificationHelper } from './ThreadNotificationHelper.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { AccountAgeService } from '../security/AccountAgeService.js';
import { BehaviorDetectionService } from '../security/BehaviorDetectionService.js';

export class CreateThreadService {
  private static computeRequestHash(input: CreateThreadInput, filesByIndex: Map<number, Express.Multer.File[]>): string {
    const hash = crypto.createHash('sha256');
    hash.update(JSON.stringify({
      type: input.type || 'default',
      target_id: input.target_id || null,
      excluded_reply_mentions: input.excluded_reply_mentions || [],
      posts: input.posts,
    }));
    for (const idx of Array.from(filesByIndex.keys()).sort((a, b) => a - b)) {
      for (const f of filesByIndex.get(idx) || []) {
        hash.update(`|${idx}:${f.originalname}:${f.mimetype}:${f.size}:`);
        hash.update(crypto.createHash('sha256').update(f.buffer).digest('hex'));
      }
    }
    return hash.digest('hex');
  }

  public static async execute(
    input: CreateThreadInput,
    user: { id: string; username: string; name: string; role: any },
    filesByIndex: Map<number, Express.Multer.File[]> = new Map(),
    idempotencyKey?: string
  ): Promise<CreateThreadResponse> {
    const settings = await SystemSettingsService.getSettings();
    if (settings.disable_post_creation && user.role !== 'admin') throw new ForbiddenError('La creación de publicaciones está desactivada temporalmente por mantenimiento.');
    const drafts = ThreadMediaEmbedBatcher.validateDrafts(input, filesByIndex, user.role === 'admin');
    const combinedContent = drafts.map((d) => d.content).filter(Boolean).join('\n');
    await AccountAgeService.assertNoExternalUrlsIfNewAccount(user.id, user.role, combinedContent);
    let targetPublication: Publication | null = null;
    let rootType: 'default' | 'reply' | 'quote' = input.type || 'default';
    if (input.target_id) {
      targetPublication = await MongoPublicationRepository.findById(input.target_id);
      if (!targetPublication) throw new BadRequestError('Publicación destino no encontrada.');
      if (targetPublication.author?.id && targetPublication.author.id !== user.id && (await MongoBlockRepository.isBlockedEitherWay(user.id, targetPublication.author.id))) throw new ForbiddenError('No puedes interactuar con las publicaciones de este usuario.');
      if (rootType === 'default') rootType = 'reply';
    }

    if (idempotencyKey) {
      const claim = await MongoIdempotencyRepository.claim<CreateThreadResponse>({
        key: idempotencyKey, userId: user.id, requestHash: this.computeRequestHash(input, filesByIndex),
      });
      if (claim.status === 'replay') return claim.response;
      if (claim.status === 'in_progress') throw new ConflictError('Este hilo ya se está publicando.');
      if (claim.status === 'mismatch') throw new AppError('La clave de idempotencia ya fue usada con otro contenido.', 422);
    }

    let resolved: ResolvedThreadDraft[] = [];
    try {
      const [{ iconUrl, bannerUrl, badges }, catalog] = await Promise.all([
        AuthorProfileResolver.resolve(user),
        MongoTopicRepository.listActive().catch(() => []),
      ]);
      resolved = await ThreadMediaEmbedBatcher.resolveAll(drafts, filesByIndex, {
        userId: user.id,
        allowRootQuote: !input.target_id && !targetPublication && rootType === 'default',
      });
      if (resolved[0]?.quotedPublication) {
        targetPublication = resolved[0].quotedPublication;
        rootType = 'quote';
      }

      const publications = ThreadPublicationBuilder.buildChain({
        author: { id: user.id, username: user.username, name: user.name, role: user.role, icon_url: iconUrl, banner_url: bannerUrl, badges },
        rootType,
        targetPublication,
        items: drafts.map((d, idx) => ({
          content: d.content,
          images: resolved[idx].images,
          embeds: resolved[idx].embeds,
          poll: d.poll,
          topics: PublicationTopicClassifier.classify(d.content, resolved[idx].embeds, catalog),
        })),
      });

      const mentionCtx = await ThreadMentionAccumulatorService.resolveForThreadChain({
        publications,
        targetPublication,
        rootType,
        replierId: user.id,
        excludedIdentifiers: input.excluded_reply_mentions,
      });

      await MongoPublicationRepository.createMany(publications);
      await MongoMemberRepository.incrementCounters(user.id, { publication_count: publications.length });
      let didIncrementQuote = false;
      if (targetPublication && rootType === 'quote') {
        await MongoPublicationRepository.incrementCounters(targetPublication.id, { quotes_count: 1 });
        didIncrementQuote = true;
      } else if (targetPublication && rootType === 'reply') {
        await MongoPublicationRepository.incrementCounters(targetPublication.id, { comments_count: 1 });
      }

      ThreadMediaEmbedBatcher.enqueueMediaMigrations(publications);
      await ThreadNotificationHelper.notifyThreadCreated(publications, targetPublication, rootType, user, mentionCtx);
      if (targetPublication && (rootType === 'reply' || rootType === 'quote')) {
        AffinityUpdateService.dispatchInteraction(user.id, targetPublication, rootType === 'reply' ? 'comment' : 'quote');
      }
      if (user.role !== 'admin' && combinedContent) {
        BackgroundTaskDispatcher.dispatch(`dup-thread-${publications[0]?.id || user.id}`, async () => {
          await BehaviorDetectionService.checkRepetitiveContent(user.id, combinedContent);
        });
      }

      const response = ThreadPublicationBuilder.projectResponse(publications, targetPublication, didIncrementQuote);
      if (idempotencyKey) await MongoIdempotencyRepository.complete(idempotencyKey, user.id, response);
      return response;
    } catch (err) {
      if (idempotencyKey) await MongoIdempotencyRepository.release(idempotencyKey, user.id).catch(() => {});
      await ThreadMediaEmbedBatcher.cleanupUploadedMedia(resolved.flatMap((r) => r?.images || []));
      throw err;
    }
  }
}
