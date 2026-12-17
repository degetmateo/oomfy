import { describe, it, expect } from 'vitest';
import {
  AdminCreateInviteSchema,
  AdminUpdateUserBadgesSchema,
  BADGE_CATALOG,
  InviteCodeStringSchema,
  resolveUserBadges,
  SignupSchema,
  SystemSettingsUpdateSchema,
} from '../src/index.js';

describe('Badges & Invite Schemas', () => {
  it('resolves primary role badge and deduplicated grantable badges', () => {
    expect(resolveUserBadges('admin', []).map((b) => b.id)).toEqual(['admin']);
    expect(resolveUserBadges('mod', ['early_adopter', 'early_adopter']).map((b) => b.id)).toEqual([
      'mod',
      'early_adopter',
    ]);
    expect(resolveUserBadges('member', []).map((b) => b.id)).toEqual([]);
    expect(resolveUserBadges(undefined, []).map((b) => b.id)).toEqual([]);
    expect(resolveUserBadges('member', ['beta_tester', 'unknown_badge' as any]).map((b) => b.id)).toEqual([
      'beta_tester',
    ]);
    expect(resolveUserBadges('tester', []).map((b) => b.id)).toEqual(['beta_tester']);
    expect('member' in BADGE_CATALOG).toBe(false);
    expect(BADGE_CATALOG.beta_tester.label).toBe('BETA TESTER');
    expect(BADGE_CATALOG.early_adopter.label).toBe('DE LOS PRIMEROS');
  });

  it('normalizes invite codes and validates signup/admin schemas', () => {
    const parsedCode = InviteCodeStringSchema.safeParse('  oomfy-ab12 ');
    expect(parsedCode.success).toBe(true);
    if (parsedCode.success) expect(parsedCode.data).toBe('OOMFY-AB12');

    expect(InviteCodeStringSchema.safeParse('ab').success).toBe(false);
    expect(InviteCodeStringSchema.safeParse('bad code!').success).toBe(false);

    const signupOk = SignupSchema.safeParse({
      email: 'a@b.com',
      username: 'alice_1',
      name: 'Alice',
      password: 'Password123',
      accepted_terms: true,
      invite_code: 'vip-2026',
    });
    expect(signupOk.success).toBe(true);
    if (signupOk.success) expect(signupOk.data.invite_code).toBe('VIP-2026');

    expect(AdminCreateInviteSchema.safeParse({ code: '  custom_1 ', count: 1 }).success).toBe(true);
    expect(AdminCreateInviteSchema.safeParse({ count: 25 }).success).toBe(false);
    expect(SystemSettingsUpdateSchema.safeParse({ invite_only_signups: true, member_invite_cooldown_hours: 168 }).success).toBe(true);
    expect(SystemSettingsUpdateSchema.safeParse({ member_invite_cooldown_hours: 0 }).success).toBe(false);

    const badgesOk = AdminUpdateUserBadgesSchema.safeParse({ badges: ['beta_tester', 'beta_tester', 'early_adopter'] });
    expect(badgesOk.success).toBe(true);
    if (badgesOk.success) expect(badgesOk.data.badges).toEqual(['beta_tester', 'early_adopter']);
  });
});
