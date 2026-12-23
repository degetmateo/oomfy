import { z } from 'zod';
import { PaginationQuerySchema } from './common.schemas.js';

export const NotificationTabSchema = z.enum(['all', 'quotes', 'mentions']);

export const NotificationListQuerySchema = PaginationQuerySchema.extend({
  filter: NotificationTabSchema.optional().default('all'),
});

export type NotificationListQueryInput = z.infer<typeof NotificationListQuerySchema>;
