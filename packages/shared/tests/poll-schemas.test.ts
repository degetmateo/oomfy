import { describe, it, expect } from 'vitest';
import {
  CreatePollSchema,
  CreatePublicationFormSchema,
  LIMITS,
  VotePollSchema,
} from '../src/index.js';

describe('Poll Schemas & Limits', () => {
  it('validates 2 to 6 options and 10 to 1440 minute duration', () => {
    expect(
      CreatePollSchema.safeParse({ options: ['Sí', 'No'], duration_minutes: LIMITS.POLL_DURATION_MIN_MINUTES }).success
    ).toBe(true);
    expect(
      CreatePollSchema.safeParse({
        options: ['1', '2', '3', '4', '5', '6'],
        duration_minutes: LIMITS.POLL_DURATION_MAX_MINUTES,
      }).success
    ).toBe(true);
  });

  it('rejects <2 or >6 options, empty options, and >80 char options', () => {
    expect(CreatePollSchema.safeParse({ options: ['Solo una'], duration_minutes: 60 }).success).toBe(false);
    expect(
      CreatePollSchema.safeParse({ options: ['1', '2', '3', '4', '5', '6', '7'], duration_minutes: 60 }).success
    ).toBe(false);
    expect(CreatePollSchema.safeParse({ options: ['Válida', '   '], duration_minutes: 60 }).success).toBe(false);
    expect(
      CreatePollSchema.safeParse({
        options: ['A', 'x'.repeat(LIMITS.POLL_OPTION_TEXT_MAX + 1)],
        duration_minutes: 60,
      }).success
    ).toBe(false);
  });

  it('rejects duration < 10 minutes, > 1440 minutes, or non-integer', () => {
    expect(CreatePollSchema.safeParse({ options: ['A', 'B'], duration_minutes: 9 }).success).toBe(false);
    expect(CreatePollSchema.safeParse({ options: ['A', 'B'], duration_minutes: 1441 }).success).toBe(false);
    expect(CreatePollSchema.safeParse({ options: ['A', 'B'], duration_minutes: 15.5 }).success).toBe(false);
  });

  it('parses JSON-serialized poll in CreatePublicationFormSchema and rejects malformed JSON', () => {
    const ok = CreatePublicationFormSchema.safeParse({
      content: '',
      poll: JSON.stringify({ options: [' Café ', ' Té '], duration_minutes: '30' }),
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.poll).toEqual({ options: ['Café', 'Té'], duration_minutes: 30 });
    }

    const empty = CreatePublicationFormSchema.safeParse({ content: 'Hola', poll: '' });
    expect(empty.success).toBe(true);
    if (empty.success) expect(empty.data.poll).toBeNull();

    const badJson = CreatePublicationFormSchema.safeParse({ content: 'Hola', poll: '{bad-json' });
    expect(badJson.success).toBe(false);
  });

  it('validates VotePollSchema option_id boundaries', () => {
    expect(VotePollSchema.safeParse({ option_id: 'opt-0' }).success).toBe(true);
    expect(VotePollSchema.safeParse({ option_id: '' }).success).toBe(false);
    expect(VotePollSchema.safeParse({ option_id: 'opt$bad' }).success).toBe(false);
  });
});
