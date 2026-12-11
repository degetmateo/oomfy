import { z } from 'zod';

export const RADIO_REACTION_EMOJIS = ['🔥', '❤️', '🎵', '👏', '✨', '🕺'] as const;

export const RadioRoomIdParamSchema = z.object({
  roomId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/, 'Identificador de sala de radio inválido.'),
});

export const CreateRadioSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'El título debe tener al menos 2 caracteres.')
    .max(60, 'El título no puede superar los 60 caracteres.'),
  description: z
    .string()
    .trim()
    .max(160, 'La descripción no puede superar los 160 caracteres.')
    .optional()
    .default(''),
  coverUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https:\/\/.+/i.test(v), 'La portada debe usar HTTPS.')
    .optional(),
  initialTrackUrl: z.string().trim().max(300).optional(),
  initialTrackTitle: z.string().trim().max(160).optional(),
});

export const AddRadioTrackSchema = z.object({
  urlOrId: z
    .string()
    .trim()
    .min(1, 'Debes indicar una URL o ID de YouTube.')
    .max(300, 'URL demasiado larga.'),
  provider: z.enum(['youtube', 'soundcloud', 'spotify']).optional().default('youtube'),
  title: z.string().trim().max(160).optional(),
  durationMs: z.number().int().min(0).max(12 * 3600 * 1000).optional(),
});

export const RadioSeekSchema = z.object({
  positionMs: z.number().min(0).max(12 * 3600 * 1000),
});

export const RadioControlSchema = z.object({
  action: z.enum(['play', 'pause', 'skip', 'previous', 'seek', 'toggle_loop', 'track_ended']),
  positionMs: z.number().min(0).max(12 * 3600 * 1000).optional(),
  loopEnabled: z.boolean().optional(),
  trackId: z.string().trim().max(64).optional(),
});

export const RadioToggleLoopSchema = z.object({
  enabled: z.boolean().optional(),
});

export const RadioChatMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'El mensaje no puede estar vacío.')
    .max(240, 'El mensaje no puede superar los 240 caracteres.'),
});

export const RadioReactionSchema = z.object({
  emoji: z.enum(RADIO_REACTION_EMOJIS),
});

export const ListRadiosQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(30).optional().default(12),
  offset: z.coerce.number().int().min(0).max(1000).optional().default(0),
});
