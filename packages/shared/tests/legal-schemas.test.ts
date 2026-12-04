import { describe, it, expect } from 'vitest';
import { LegalDocKeyParamSchema, AdminUpdateLegalDocSchema } from '../src/schemas/legal.schemas.js';

describe('Legal Document Schemas', () => {
  it('validates legal doc keys terms and privacy and rejects others', () => {
    expect(LegalDocKeyParamSchema.safeParse({ key: 'terms' }).success).toBe(true);
    expect(LegalDocKeyParamSchema.safeParse({ key: 'privacy' }).success).toBe(true);
    expect(LegalDocKeyParamSchema.safeParse({ key: 'other' }).success).toBe(false);
  });

  it('validates AdminUpdateLegalDocSchema and rejects empty sections or blank paragraphs', () => {
    const valid = AdminUpdateLegalDocSchema.safeParse({
      title: 'Términos y Condiciones',
      description: 'Normas de la comunidad',
      sections: [{ heading: '1. Aceptación', paragraphs: ['Texto válido'] }],
      require_reacceptance: true,
    });
    expect(valid.success).toBe(true);

    expect(
      AdminUpdateLegalDocSchema.safeParse({ title: 'Términos', description: 'Desc', sections: [] }).success
    ).toBe(false);
    expect(
      AdminUpdateLegalDocSchema.safeParse({
        title: 'Términos',
        description: 'Desc',
        sections: [{ heading: '1. Aceptación', paragraphs: ['   '] }],
      }).success
    ).toBe(false);
  });
});
