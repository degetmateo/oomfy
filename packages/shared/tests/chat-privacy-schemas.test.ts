import { describe, it, expect } from 'vitest';
import { CHAT_PRIVACY_VALUES, ChatPrivacySchema, UpdateChatPrivacySchema } from '../src/index.js';

describe('Chat Privacy Schemas', () => {
  it('accepts everyone, following, and none', () => {
    expect(CHAT_PRIVACY_VALUES).toEqual(['everyone', 'following', 'none']);
    for (const val of CHAT_PRIVACY_VALUES) {
      expect(ChatPrivacySchema.safeParse(val).success).toBe(true);
      expect(UpdateChatPrivacySchema.safeParse({ chat_privacy: val }).success).toBe(true);
    }
  });

  it('rejects unsupported chat_privacy values', () => {
    expect(ChatPrivacySchema.safeParse('friends_only').success).toBe(false);
    expect(UpdateChatPrivacySchema.safeParse({ chat_privacy: '' }).success).toBe(false);
    expect(UpdateChatPrivacySchema.safeParse({}).success).toBe(false);
  });
});
