import { z } from 'zod';
import { LIMITS } from '../constants/limits.js';

export const PASSKEY_NAME_MAX_LENGTH = 64;

export const sanitizePasskeyName = (value: string): string => {
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned.slice(0, PASSKEY_NAME_MAX_LENGTH);
};

export const PasskeyRegisterOptionsSchema = z
  .object({
    promotion: z.boolean().optional(),
  })
  .optional()
  .default({});

export const PasskeyRegisterVerifySchema = z.object({
  challengeId: z.string().trim().min(8, { error: 'Desafío de registro inválido.' }).max(128),
  response: z.record(z.string(), z.unknown(), {
    error: 'La respuesta de registro de la Passkey es requerida.',
  }),
  name: z
    .string()
    .transform((v) => sanitizePasskeyName(v))
    .refine((v) => v.length <= PASSKEY_NAME_MAX_LENGTH, {
      error: `Máximo ${PASSKEY_NAME_MAX_LENGTH} caracteres.`,
    })
    .optional(),
});

export const PasskeyLoginOptionsSchema = z.object({}).optional().default({});

export const PasskeyLoginVerifySchema = z.object({
  challengeId: z.string().trim().min(8, { error: 'Desafío de autenticación inválido.' }).max(128),
  response: z.record(z.string(), z.unknown(), {
    error: 'La respuesta de autenticación es requerida.',
  }),
});

export const PasskeyRenameSchema = z.object({
  name: z
    .string({ error: 'El nombre es requerido.' })
    .transform((v) => sanitizePasskeyName(v))
    .refine((v) => v.length >= 1, { error: 'El nombre no puede estar vacío.' })
    .refine((v) => v.length <= PASSKEY_NAME_MAX_LENGTH, {
      error: `Máximo ${PASSKEY_NAME_MAX_LENGTH} caracteres.`,
    }),
});

export const PasswordReauthSchema = z.object({
  password: z
    .string({ error: 'La contraseña actual es requerida.' })
    .min(1, { error: 'La contraseña actual es requerida.' })
    .max(LIMITS.PASSWORD_MAX),
});

export const PasskeyReauthVerifySchema = z.object({
  challengeId: z.string().trim().min(8, { error: 'Desafío de reautenticación inválido.' }).max(128),
  response: z.record(z.string(), z.unknown(), {
    error: 'La respuesta de verificación es requerida.',
  }),
});

export const PasskeyIdParamSchema = z.object({
  id: z.string().uuid({ error: 'ID de Passkey inválido.' }),
});

export type PasskeyRegisterOptionsInput = z.infer<typeof PasskeyRegisterOptionsSchema>;
export type PasskeyRegisterVerifyInput = z.infer<typeof PasskeyRegisterVerifySchema>;
export type PasskeyLoginOptionsInput = z.infer<typeof PasskeyLoginOptionsSchema>;
export type PasskeyLoginVerifyInput = z.infer<typeof PasskeyLoginVerifySchema>;
export type PasskeyRenameInput = z.infer<typeof PasskeyRenameSchema>;
export type PasswordReauthInput = z.infer<typeof PasswordReauthSchema>;
export type PasskeyReauthVerifyInput = z.infer<typeof PasskeyReauthVerifySchema>;
export type PasskeyIdParamInput = z.infer<typeof PasskeyIdParamSchema>;
