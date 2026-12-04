import { z } from 'zod';
import { LIMITS } from '../constants/limits.js';
import { emptyToNull, safeEntityIdSchema } from './url.schemas.js';

export const InviteCodeStringSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(LIMITS.INVITE_CODE_MIN, { error: `Mínimo ${LIMITS.INVITE_CODE_MIN} caracteres.` })
  .max(LIMITS.INVITE_CODE_MAX, { error: `Máximo ${LIMITS.INVITE_CODE_MAX} caracteres.` })
  .regex(/^[A-Z0-9_-]+$/, {
    error: 'El código solo puede contener letras, números, guiones y guiones bajos.',
  });

export const AdminCreateInviteSchema = z.object({
  code: z.preprocess(emptyToNull, InviteCodeStringSchema.nullable().optional()),
  count: z.coerce.number().int().min(1).max(20).default(1),
});

export const AdminInviteQuerySchema = z.object({
  status: z.enum(['all', 'available', 'used', 'revoked']).default('all'),
  creator_username: z.preprocess(emptyToNull, z.string().trim().max(40).nullable().optional()),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const AdminResetCooldownSchema = z.object({
  user_id: z.preprocess(emptyToNull, safeEntityIdSchema.nullable().optional()),
});

export const GrantableBadgeIdSchema = z.enum(['beta_tester', 'early_adopter']);

export const AdminUpdateUserBadgesSchema = z.object({
  badges: z
    .array(GrantableBadgeIdSchema)
    .max(10)
    .transform((arr) => Array.from(new Set(arr))),
});

export type AdminCreateInviteInput = z.infer<typeof AdminCreateInviteSchema>;
export type AdminInviteQueryInput = z.infer<typeof AdminInviteQuerySchema>;
export type AdminResetCooldownInput = z.infer<typeof AdminResetCooldownSchema>;
export type AdminUpdateUserBadgesInput = z.infer<typeof AdminUpdateUserBadgesSchema>;
