import { z } from 'zod';

export const LegalDocKeyParamSchema = z.object({
  key: z.enum(['terms', 'privacy']),
});

export const LegalSectionSchema = z.object({
  heading: z.string().trim().min(1, 'El título de sección es obligatorio.').max(200),
  paragraphs: z
    .array(z.string().trim().min(1, 'Los párrafos no pueden estar vacíos.').max(4000))
    .min(1, 'Cada sección requiere al menos un párrafo.')
    .max(30),
});

export const AdminUpdateLegalDocSchema = z.object({
  title: z.string().trim().min(1, 'El título es obligatorio.').max(120),
  updated_at_label: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().min(1, 'La descripción es obligatoria.').max(500),
  sections: z.array(LegalSectionSchema).min(1, 'Debe haber al menos una sección.').max(30),
  require_reacceptance: z.boolean().optional(),
});

export type AdminUpdateLegalDocInput = z.infer<typeof AdminUpdateLegalDocSchema>;
