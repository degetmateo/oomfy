import { z } from 'zod';
import { LIMITS } from '../constants/limits.js';
import { emptyToNull, safeEntityIdSchema } from './url.schemas.js';

export const TopicSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'Slug de tema inválido.' })
  .min(2)
  .max(40);

export const TimelineQuerySchema = z.object({
  cursor: z.preprocess(emptyToNull, z.string().trim().max(LIMITS.TIMELINE_CURSOR_MAX).nullable().optional()),
  older_id: z.preprocess(emptyToNull, safeEntityIdSchema.nullable().optional()),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIMITS.PAGINATION_LIMIT_MAX)
    .default(LIMITS.PAGINATION_LIMIT_DEFAULT),
});

export const UpdateTopicInterestsSchema = z.union([
  z.object({
    skip: z.literal(true),
  }),
  z.object({
    skip: z.literal(false).optional(),
    topic_slugs: z
      .array(TopicSlugSchema)
      .min(LIMITS.TOPIC_ONBOARDING_MIN, {
        error: `Debes elegir al menos ${LIMITS.TOPIC_ONBOARDING_MIN} temas.`,
      })
      .max(LIMITS.TOPIC_ONBOARDING_MAX, {
        error: `Puedes elegir como máximo ${LIMITS.TOPIC_ONBOARDING_MAX} temas.`,
      })
      .refine((arr) => new Set(arr).size === arr.length, {
        error: 'Los temas seleccionados no pueden repetirse.',
      }),
  }),
]);

export const RecordTimelineViewsSchema = z.object({
  items: z
    .array(
      z.object({
        publication_id: safeEntityIdSchema,
        dwell_ms: z.number().int().min(0).max(300_000),
      })
    )
    .min(1)
    .max(LIMITS.TIMELINE_VIEWS_BATCH_MAX),
});

export type TimelineQueryInput = z.infer<typeof TimelineQuerySchema>;
export type UpdateTopicInterestsInput = z.infer<typeof UpdateTopicInterestsSchema>;
export type RecordTimelineViewsInput = z.infer<typeof RecordTimelineViewsSchema>;
