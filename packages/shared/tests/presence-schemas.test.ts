import { describe, it, expect } from 'vitest';
import { UpdatePresenceSettingsSchema } from '../src/index.js';

describe('Presence Settings Schema', () => {
  it('accepts boolean notify_followers_on_connect values', () => {
    expect(UpdatePresenceSettingsSchema.safeParse({ notify_followers_on_connect: true }).success).toBe(true);
    expect(UpdatePresenceSettingsSchema.safeParse({ notify_followers_on_connect: false }).success).toBe(true);
  });

  it('rejects missing or non-boolean notify_followers_on_connect', () => {
    expect(UpdatePresenceSettingsSchema.safeParse({}).success).toBe(false);
    expect(UpdatePresenceSettingsSchema.safeParse({ notify_followers_on_connect: 'true' }).success).toBe(false);
  });
});
