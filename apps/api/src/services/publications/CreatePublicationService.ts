import { v7 as uuidv7 } from 'uuid';
import { CreatePublicationInput, LIMITS, Publication, PublicationEmbed } from '@oomfy/shared';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { PublicationMapper } from '../../infrastructure/repositories/mongo/PublicationMapper.js';
import { ContentEmbedResolver } from './ContentEmbedResolver.js';
import { AuthorProfileResolver } from './AuthorProfileResolver.js';
import { PublicationMediaHelper } from './PublicationMediaHelper.js';
import { MentionNotificationHelper } from './MentionNotificationHelper.js';
import { ThreadMentionAccumulatorService } from './ThreadMentionAccumulatorService.js';
import { BadRequestError, ForbiddenError } from '../../errors/AppError.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoTopicRepository } from '../../infrastructure/repositories/mongo/MongoTopicRepository.js';
import { PollMapper } from '../../infrastructure/repositories/mongo/PollMapper.js';
import { PublicationTopicClassifier } from '../topics/PublicationTopicClassifier.js';
import { AffinityUpdateService } from '../topics/AffinityUpdateService.js';
import { MongoMediaMigrationRepository } from '../../infrastructure/repositories/mongo/MongoMediaMigrationRepository.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { AccountAgeService } from '../security/AccountAgeService.js';
import { BehaviorDetectionService } from '../security/BehaviorDetectionService.js';

export class CreatePublicationService {
  public static async execute(
    input: CreatePublicationInput,
    user: { id: string; username: string; name: string; role: any },
    imageFiles: Express.Multer.File[] = []
  ): Promise<Publication> {
    const settings = await SystemSettingsService.getSettings();
    if (settings.disable_post_creation && user.role !== 'admin') {
      throw new ForbiddenError('La creación de publicaciones está desactivada temporalmente por mantenimiento.');
    }

    const content = input.content?.replace(/\r\n?/g, '\n').trim() || '';
    if (user.role !== 'admin' && content.length > LIMITS.POST_CONTENT_MAX) {
      throw new BadRequestError(`El contenido no puede superar los ${LIMITS.POST_CONTENT_MAX} caracteres.`);
    }
    await AccountAgeService.assertNoExternalUrlsIfNewAccount(user.id, user.role, content);
    const tenorList = PublicationMediaHelper.parseTenorList(input.tenor);
    const imageWarnings = PublicationMediaHelper.parseImageWarnings(input.image_warnings);
    const poll = input.poll ? PollMapper.buildNewPoll(input.poll) : null;
    if (!content && imageFiles.length === 0 && tenorList.length === 0 && !poll) {
      throw new BadRequestError('La publicación no puede estar vacía.');
    }

    let targetPublication: Publication | null = null;
    let pubType = input.type || 'default';
    if (poll && (pubType === 'reply' || (input.target_id && pubType !== 'quote'))) {
      throw new BadRequestError('Las encuestas solo están disponibles en publicaciones.');
    }
    if (input.target_id) {
      targetPublication = await MongoPublicationRepository.findById(input.target_id);
      if (!targetPublication) throw new BadRequestError('Publicación destino no encontrada.');
      if (targetPublication.author?.id && targetPublication.author.id !== user.id && (await MongoBlockRepository.isBlockedEitherWay(user.id, targetPublication.author.id))) {
        throw new ForbiddenError('No puedes interactuar con las publicaciones de este usuario.');
      }
    }

    const { embeds, quotedPublication } = await ContentEmbedResolver.resolveForContent(content, {
      userId: user.id,
      allowQuotePromotion: !input.target_id && !targetPublication && pubType === 'default',
      throwOnBlockedQuote: true,
      budgetMs: 4500,
    });
    if (quotedPublication) {
      targetPublication = quotedPublication;
      pubType = 'quote';
    }

    const [limitedMedia, { iconUrl, bannerUrl, badges }, catalog] = await Promise.all([
      PublicationMediaHelper.buildMediaItems(imageFiles, tenorList, imageWarnings),
      AuthorProfileResolver.resolve(user),
      MongoTopicRepository.listActive().catch(() => []),
    ]);
    const topics = PublicationTopicClassifier.classify(content, embeds, catalog);

    let rootPublicationId: string | null = null;
    const threadIds: string[] = [];
    let didIncrementQuote = false;
    let replyMentionsCtx: { replyMentions: Publication['reply_mentions']; unmentionedIds: Set<string>; blockedIds: Set<string> } | null = null;
    if (targetPublication && pubType === 'quote') {
      await MongoPublicationRepository.incrementCounters(targetPublication.id, { quotes_count: 1 });
      didIncrementQuote = true;
    } else if (targetPublication && input.target_id) {
      pubType = 'reply';
      rootPublicationId = targetPublication.root_publication_id || targetPublication.id;
      if (targetPublication.thread_ids?.length) threadIds.push(...targetPublication.thread_ids);
      threadIds.push(targetPublication.id);
      replyMentionsCtx = await ThreadMentionAccumulatorService.resolveForReply({
        parentPublication: targetPublication,
        replierId: user.id,
        threadRootId: rootPublicationId,
        excludedIdentifiers: input.excluded_reply_mentions,
      });
      await MongoPublicationRepository.incrementCounters(targetPublication.id, { comments_count: 1 });
    }

    const newPublication: Publication = {
      id: uuidv7(),
      author: { id: user.id, username: user.username, name: user.name, role: user.role, icon_url: iconUrl, banner_url: bannerUrl, badges },
      type: pubType as any, content: content || null, created_at: new Date().toISOString(),
      parent_publication_id: targetPublication?.id || input.target_id || null,
      root_publication_id: rootPublicationId, thread_ids: threadIds,
      ...(replyMentionsCtx ? { reply_mentions: replyMentionsCtx.replyMentions } : {}),
      images: limitedMedia, embeds, poll, topics, views_count: 0,
      upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0, target_publication: targetPublication,
    };

    await MongoPublicationRepository.create(newPublication);
    for (const img of limitedMedia) {
      if (img.type !== 'gif_video' && img.source === 'cloudinary' && img.cloudinary_public_id) {
        MongoMediaMigrationRepository.enqueue({
          kind: 'publication_image',
          entityId: newPublication.id,
          cloudinaryPublicId: img.cloudinary_public_id,
          cloudinaryUrl: img.url,
          sizeBytes: img.bytes || 0,
        }).catch(() => {});
      }
    }
    await MongoMemberRepository.incrementCounters(user.id, { publication_count: 1 });
    await MentionNotificationHelper.notifyPublicationCreated(
      newPublication,
      targetPublication,
      pubType,
      user,
      replyMentionsCtx ? { unmentionedIds: replyMentionsCtx.unmentionedIds, blockedIds: replyMentionsCtx.blockedIds } : undefined
    );
    if (targetPublication && (pubType === 'reply' || pubType === 'quote')) {
      AffinityUpdateService.dispatchInteraction(user.id, targetPublication, pubType === 'reply' ? 'comment' : 'quote');
    }
    if (user.role !== 'admin' && content) {
      BackgroundTaskDispatcher.dispatch(`dup-pub-${newPublication.id}`, async () => {
        await BehaviorDetectionService.checkRepetitiveContent(user.id, content);
      });
    }
    return {
      ...newPublication,
      images: PublicationMapper.sanitizeImages(newPublication.images),
      ...(poll ? { poll: PollMapper.projectForViewer(poll, null) } : {}),
      target_publication: targetPublication ? {
        ...targetPublication,
        images: PublicationMapper.sanitizeImages(targetPublication.images),
        ...(didIncrementQuote ? { quotes_count: Math.max(0, targetPublication.quotes_count || 0) + 1, is_quoted: true } : {}),
      } : null,
    };
  }
}
