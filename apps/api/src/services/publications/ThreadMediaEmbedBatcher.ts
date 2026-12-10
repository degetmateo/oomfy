import { CreateThreadInput, LIMITS, MediaItem, MediaWarning, Publication, PublicationEmbed, PublicationPoll } from '@oomfy/shared';
import { BadRequestError } from '../../errors/AppError.js';
import { PollMapper } from '../../infrastructure/repositories/mongo/PollMapper.js';
import { MongoMediaMigrationRepository } from '../../infrastructure/repositories/mongo/MongoMediaMigrationRepository.js';
import { MediaStorageService } from '../media/MediaStorageService.js';
import { ContentEmbedResolver } from './ContentEmbedResolver.js';
import { PublicationMediaHelper } from './PublicationMediaHelper.js';

export interface NormalizedThreadDraft {
  index: number; content: string;
  tenor: Array<{ src?: string; index?: number; warning?: MediaWarning | null }>;
  imageWarnings: Array<MediaWarning | null>; poll: PublicationPoll | null;
}

export interface ResolvedThreadDraft { embeds: PublicationEmbed[]; quotedPublication: Publication | null; images: MediaItem[]; }

export class ThreadMediaEmbedBatcher {
  public static validateDrafts(
    input: CreateThreadInput,
    filesByIndex: Map<number, Express.Multer.File[]>,
    isAdmin: boolean
  ): NormalizedThreadDraft[] {
    return input.posts.map((post, i) => {
      const content = post.content?.replace(/\r\n?/g, '\n').trim() || '';
      if (!isAdmin && content.length > LIMITS.POST_CONTENT_MAX) {
        throw new BadRequestError(`La publicación #${i + 1} supera los ${LIMITS.POST_CONTENT_MAX} caracteres.`);
      }
      const files = filesByIndex.get(i) || [];
      const tenor = PublicationMediaHelper.parseTenorList(post.tenor);
      const imageWarnings = PublicationMediaHelper.parseImageWarnings(post.image_warnings);
      const poll = post.poll ? PollMapper.buildNewPoll(post.poll) : null;

      if (poll && (i > 0 || input.type === 'reply' || (input.target_id && input.type !== 'quote'))) {
        throw new BadRequestError('Las encuestas solo están disponibles en la primera publicación del hilo.');
      }
      if (files.length + tenor.length > LIMITS.POST_IMAGES_MAX) {
        throw new BadRequestError(`Máximo ${LIMITS.POST_IMAGES_MAX} archivos adjuntos en la publicación #${i + 1}.`);
      }
      if (!content && files.length === 0 && tenor.length === 0 && !poll) {
        throw new BadRequestError(`La publicación #${i + 1} del hilo no puede estar vacía.`);
      }
      return { index: i, content, tenor, imageWarnings, poll };
    });
  }

  public static async resolveAll(
    drafts: NormalizedThreadDraft[],
    filesByIndex: Map<number, Express.Multer.File[]>,
    options: { userId: string; allowRootQuote: boolean }
  ): Promise<ResolvedThreadDraft[]> {
    const results: ResolvedThreadDraft[] = new Array(drafts.length);
    const uploadedPool: MediaItem[] = [];
    const batchSize = 4;

    try {
      for (let start = 0; start < drafts.length; start += batchSize) {
        const chunk = drafts.slice(start, start + batchSize);
        await Promise.all(
          chunk.map(async (draft) => {
            const files = filesByIndex.get(draft.index) || [];
            const [embedRes, images] = await Promise.all([
              ContentEmbedResolver.resolveForContent(draft.content, {
                userId: options.userId,
                allowQuotePromotion: draft.index === 0 && options.allowRootQuote,
                throwOnBlockedQuote: true,
                budgetMs: 4500,
              }),
              PublicationMediaHelper.buildMediaItems(files, draft.tenor, draft.imageWarnings),
            ]);
            uploadedPool.push(...images);
            results[draft.index] = {
              embeds: embedRes.embeds,
              quotedPublication: embedRes.quotedPublication,
              images,
            };
          })
        );
      }
      return results;
    } catch (err) {
      await this.cleanupUploadedMedia(uploadedPool);
      throw err;
    }
  }

  public static async cleanupUploadedMedia(items: MediaItem[]): Promise<void> {
    const deletable = items.filter(
      (img) =>
        img.cloudinary_public_id ||
        img.cloudinary_public_ids?.length ||
        img.delete_url ||
        img.delete_urls?.length
    );
    if (deletable.length === 0) return;
    await Promise.allSettled(deletable.map((img) => MediaStorageService.delete(img)));
  }

  public static enqueueMediaMigrations(publications: Publication[]): void {
    for (const pub of publications) {
      for (const img of pub.images || []) {
        if (img.type !== 'gif_video' && img.source === 'cloudinary' && img.cloudinary_public_id) {
          MongoMediaMigrationRepository.enqueue({
            kind: 'publication_image',
            entityId: pub.id,
            cloudinaryPublicId: img.cloudinary_public_id,
            cloudinaryUrl: img.url,
            sizeBytes: img.bytes || 0,
          }).catch(() => {});
        }
      }
    }
  }
}
