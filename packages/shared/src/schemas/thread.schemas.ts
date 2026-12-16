import { z } from 'zod';
import { LIMITS } from '../constants/limits.js';
import { emptyToNull, httpUrlSchema, safeEntityIdSchema } from './url.schemas.js';
import { CreatePollSchema } from './poll.schemas.js';
import { MediaWarningSchema } from './publication.schemas.js';

const ThreadTenorItemSchema = z.object({
  src: httpUrlSchema('URL de GIF inválida.'),
  index: z.number().int().min(0).max(LIMITS.POST_IMAGES_MAX - 1),
  warning: MediaWarningSchema.nullable().optional(),
});

export const ThreadPostItemSchema = z.object({
  content: z
    .string()
    .max(LIMITS.POST_CONTENT_MAX, { error: `Máximo ${LIMITS.POST_CONTENT_MAX} caracteres.` })
    .nullable()
    .optional(),
  image_warnings: z.array(MediaWarningSchema.nullable()).max(LIMITS.POST_IMAGES_MAX).optional().default([]),
  tenor: z.array(ThreadTenorItemSchema).max(LIMITS.POST_IMAGES_MAX).optional().default([]),
  poll: CreatePollSchema.nullable().optional(),
});

export const ThreadPostItemAdminSchema = ThreadPostItemSchema.extend({
  content: z.string().nullable().optional(),
});

function parseJsonPosts(val: unknown): unknown {
  if (typeof val === 'string') {
    if (!val.trim()) return [];
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}

function buildPostsArraySchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z
    .array(itemSchema, { error: 'Formato de publicaciones del hilo inválido.' })
    .min(LIMITS.THREAD_POSTS_MIN, { error: `Un hilo requiere al menos ${LIMITS.THREAD_POSTS_MIN} publicaciones.` })
    .max(LIMITS.THREAD_POSTS_MAX, { error: `Un hilo admite como máximo ${LIMITS.THREAD_POSTS_MAX} publicaciones.` });
}

export const CreateThreadSchema = z.object({
  type: z.enum(['default', 'reply', 'quote']).default('default'),
  target_id: z.preprocess(emptyToNull, safeEntityIdSchema.nullable().optional()),
  posts: buildPostsArraySchema(ThreadPostItemSchema),
  excluded_reply_mentions: z
    .array(z.string().trim().min(1).max(64))
    .max(LIMITS.REPLY_MENTIONS_MAX)
    .optional()
    .default([]),
});

export const CreateThreadFormSchema = CreateThreadSchema.extend({
  posts: z.preprocess(parseJsonPosts, buildPostsArraySchema(ThreadPostItemSchema)),
  excluded_reply_mentions: z.preprocess(parseJsonPosts, CreateThreadSchema.shape.excluded_reply_mentions),
});

export const CreateThreadAdminFormSchema = CreateThreadSchema.extend({
  posts: z.preprocess(parseJsonPosts, buildPostsArraySchema(ThreadPostItemAdminSchema)),
  excluded_reply_mentions: z.preprocess(parseJsonPosts, CreateThreadSchema.shape.excluded_reply_mentions),
});

export type ThreadPostItemInput = z.infer<typeof ThreadPostItemSchema>;
export type CreateThreadInput = z.infer<typeof CreateThreadSchema>;
