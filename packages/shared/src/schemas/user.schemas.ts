import { z } from 'zod';
import { LIMITS } from '../constants/limits.js';
import { emptyToNull, normalizeProfileLink } from './url.schemas.js';

export const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;

export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'admin', 'moderation', 'explore', 'notifications', 'chats', 'radio', 'radios',
  'bookmarks', 'invites', 'settings', 'publication', 'publications', 'external',
  'privacy', 'terms', 'signin', 'signup', 'verify', 'api', 'auth', 'members',
  'timeline', 'topics', 'interactions', 'follows', 'sessions', 'aux', 'reports',
  'staff', 'health',
]);

export const UsernameSchema = z
  .string({ error: 'El nombre de usuario es requerido.' })
  .trim()
  .min(LIMITS.USERNAME_MIN, { error: `Mínimo ${LIMITS.USERNAME_MIN} caracteres.` })
  .max(LIMITS.USERNAME_MAX, { error: `Máximo ${LIMITS.USERNAME_MAX} caracteres.` })
  .regex(USERNAME_REGEX, { error: 'Solo se permiten letras del alfabeto inglés, números y guiones bajos.' })
  .refine((val) => !RESERVED_USERNAMES.has(val.toLowerCase()), {
    error: 'Ese nombre de usuario está reservado por el sistema.',
  });

export const UpdateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(LIMITS.NAME_MIN, { error: `Mínimo ${LIMITS.NAME_MIN} caracter.` })
    .max(LIMITS.NAME_MAX, { error: `Máximo ${LIMITS.NAME_MAX} caracteres.` })
    .optional(),
  bio: z
    .string()
    .max(LIMITS.BIO_MAX, { error: `Máximo ${LIMITS.BIO_MAX} caracteres.` })
    .nullable()
    .optional(),
  pronouns: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .max(LIMITS.PRONOUNS_MAX, { error: `Máximo ${LIMITS.PRONOUNS_MAX} caracteres.` })
      .nullable()
      .optional()
  ),
  location: z
    .string()
    .max(LIMITS.LOCATION_MAX, { error: `Máximo ${LIMITS.LOCATION_MAX} caracteres.` })
    .nullable()
    .optional(),
  link: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .refine((val) => normalizeProfileLink(val) !== null, {
        error: 'Ingresa un enlace válido (ej. ejemplo.com o https://ejemplo.com).',
      })
      .transform((val) => normalizeProfileLink(val)!)
      .refine((val) => val.length <= LIMITS.LINK_MAX, {
        error: `Máximo ${LIMITS.LINK_MAX} caracteres.`,
      })
      .nullable()
      .optional()
  ),
  icon_action: z.enum(['none', 'update', 'delete']).default('none'),
  banner_action: z.enum(['none', 'update', 'delete']).default('none'),
});

export const UpdateUsernameSchema = z.object({
  username: UsernameSchema,
});

export const UpdatePasswordSchema = z.object({
  current_password: z.string().min(1, { error: 'Contraseña actual requerida.' }).max(LIMITS.PASSWORD_MAX),
  new_password: z
    .string()
    .min(LIMITS.PASSWORD_MIN, { error: `Mínimo ${LIMITS.PASSWORD_MIN} caracteres.` })
    .max(LIMITS.PASSWORD_MAX, { error: `Máximo ${LIMITS.PASSWORD_MAX} caracteres.` }),
});

export const RequestEmailChangeSchema = z.object({
  new_email: z.string().trim().email({ error: 'Formato de correo electrónico inválido.' }).max(LIMITS.EMAIL_MAX),
  current_password: z.string().min(1, { error: 'Debes ingresar tu contraseña actual.' }).max(LIMITS.PASSWORD_MAX),
});

export const ConfirmEmailChangeSchema = z.object({
  token: z.string().trim().min(1, { error: 'Token de verificación requerido.' }),
});

export const CHAT_PRIVACY_VALUES = ['everyone', 'following', 'none'] as const;

export const ChatPrivacySchema = z.enum(CHAT_PRIVACY_VALUES, {
  error: 'Opción de privacidad de chat inválida.',
});

export const UpdateChatPrivacySchema = z.object({
  chat_privacy: ChatPrivacySchema,
});

export const UpdatePresenceSettingsSchema = z.object({
  notify_followers_on_connect: z.boolean({ error: 'Valor inválido para notificación de conexión.' }),
});

export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
export type UpdateUsernameInput = z.infer<typeof UpdateUsernameSchema>;
export type UpdatePasswordInput = z.infer<typeof UpdatePasswordSchema>;
export type RequestEmailChangeInput = z.infer<typeof RequestEmailChangeSchema>;
export type ConfirmEmailChangeInput = z.infer<typeof ConfirmEmailChangeSchema>;
export type UpdateChatPrivacyInput = z.infer<typeof UpdateChatPrivacySchema>;
export type UpdatePresenceSettingsInput = z.infer<typeof UpdatePresenceSettingsSchema>;
