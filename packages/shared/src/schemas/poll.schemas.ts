import { z } from 'zod';
import { LIMITS } from '../constants/limits.js';

export const PollOptionTextSchema = z
  .string()
  .trim()
  .min(1, { error: 'Cada opción debe tener al menos 1 carácter.' })
  .max(LIMITS.POLL_OPTION_TEXT_MAX, {
    error: `Cada opción puede tener máximo ${LIMITS.POLL_OPTION_TEXT_MAX} caracteres.`,
  });

export const CreatePollSchema = z.object({
  options: z
    .array(PollOptionTextSchema)
    .min(LIMITS.POLL_OPTIONS_MIN, {
      error: `La encuesta debe tener al menos ${LIMITS.POLL_OPTIONS_MIN} opciones.`,
    })
    .max(LIMITS.POLL_OPTIONS_MAX, {
      error: `La encuesta puede tener máximo ${LIMITS.POLL_OPTIONS_MAX} opciones.`,
    }),
  duration_minutes: z.coerce
    .number()
    .int({ error: 'La duración debe ser un número entero de minutos.' })
    .min(LIMITS.POLL_DURATION_MIN_MINUTES, {
      error: `La duración mínima es de ${LIMITS.POLL_DURATION_MIN_MINUTES} minutos.`,
    })
    .max(LIMITS.POLL_DURATION_MAX_MINUTES, {
      error: 'La duración máxima es de 1 día (1440 minutos).',
    }),
});

export const VotePollSchema = z.object({
  option_id: z
    .string()
    .trim()
    .min(1, { error: 'Selecciona una opción.' })
    .max(32, { error: 'Opción inválida.' })
    .regex(/^[a-zA-Z0-9_-]+$/, { error: 'Opción inválida.' }),
});

export type CreatePollSchemaInput = z.infer<typeof CreatePollSchema>;
export type VotePollSchemaInput = z.infer<typeof VotePollSchema>;
