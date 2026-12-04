import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { Server } from '../src/Server.js';
import { BackgroundTaskDispatcher } from '../src/infrastructure/async/BackgroundTaskDispatcher.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { PlatformMigrationService } from '../src/infrastructure/database/mongo/PlatformMigrationService.js';
import { PostgresPool } from '../src/infrastructure/database/postgres/PostgresPool.js';
import { PostgresMigrationRunner } from '../src/infrastructure/database/postgres/PostgresMigrationRunner.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoSystemSettingsRepository } from '../src/infrastructure/repositories/mongo/MongoSystemSettingsRepository.js';
import { PostgresUserRepository } from '../src/infrastructure/repositories/postgres/PostgresUserRepository.js';
import { ResendMailerAdapter } from '../src/infrastructure/adapters/ResendMailerAdapter.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';

describe('Invite-Only Registration, Cooldowns & User Badges API', () => {
  const server = new Server(5025);
  const admin = { id: uuidv7(), username: `inv_admin_${Date.now()}`, email: `inva_${Date.now()}@test.com`, role: 'admin' as const };
  const member = { id: uuidv7(), username: `inv_mem_${Date.now()}`, email: `invm_${Date.now()}@test.com`, role: 'member' as const };
  const adminToken = TokenService.generateAccessToken(admin);
  const memberToken = TokenService.generateAccessToken(member);
  const createdUserIds: string[] = [admin.id, member.id];
  const createdCodes: string[] = [];
  let savedSettings: any = null;

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
    vi.spyOn(ResendMailerAdapter, 'send').mockResolvedValue(undefined as any);
    const db = await MongoDatabase.connect();
    await PostgresMigrationRunner.run();
    await PlatformMigrationService.ensureIndexes(db, async (col, spec, opts) => { await col.createIndex(spec, opts).catch(() => {}); });
    savedSettings = await MongoSystemSettingsRepository.getSettings();

    await PostgresUserRepository.create({ id: admin.id, username: admin.username, name: 'Admin Inv', email: admin.email, passwordHash: 'x', role: 'admin', status: 'active', acceptedTerms: true });
    await PostgresUserRepository.create({ id: member.id, username: member.username, name: 'Member Inv', email: member.email, passwordHash: 'x', role: 'member', status: 'active', acceptedTerms: true });
    await MongoMemberRepository.createOrUpdate({ id: admin.id, username: admin.username, name: 'Admin Inv', role: 'admin' });
    await MongoMemberRepository.createOrUpdate({ id: member.id, username: member.username, name: 'Member Inv', role: 'member' });
  });

  afterAll(async () => {
    await BackgroundTaskDispatcher.waitForIdle();
    vi.restoreAllMocks();
    if (savedSettings) await MongoSystemSettingsRepository.updateSettings(savedSettings);
    const db = MongoDatabase.getDb();
    const uVars = createdUserIds.flatMap((id) => MongoIdHelper.idVariants(id));
    await Promise.all([
      db.collection('invite_codes').deleteMany({ $or: [{ code: { $in: createdCodes } }, { created_by_id: { $in: uVars } }] }),
      db.collection('publications').deleteMany({ 'author.id': { $in: uVars } }),
      db.collection('members').deleteMany({ id: { $in: createdUserIds } }),
    ]);
    await PostgresPool.getInstance().query('DELETE FROM verification_token WHERE user_id = ANY($1::uuid[])', [createdUserIds]);
    await PostgresPool.getInstance().query('DELETE FROM members WHERE id = ANY($1::uuid[])', [createdUserIds]);
    await MongoDatabase.close();
  });

  it('enforces invite-only signup, tracks inviter/invitee, and prevents atomic code reuse', async () => {
    await request(server.app).put('/admin/settings').set('Authorization', `Bearer ${adminToken}`).send({
      invite_only_signups: true, allow_member_invites: true, member_invite_cooldown_hours: 168,
    });

    const cfgRes = await request(server.app).get('/auth/signup-config');
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.data.invite_only_signups).toBe(true);

    const noCodeRes = await request(server.app).post('/auth/signup').send({
      email: `nocode_${Date.now()}@test.com`, username: `nocode_${Date.now() % 100000}`, name: 'No Code', password: 'Password123!', accepted_terms: true,
    });
    expect(noCodeRes.status).toBe(400);

    const customCode = `CUSTOM_${Date.now() % 100000}`;
    createdCodes.push(customCode);
    const adminCreate = await request(server.app).post('/admin/invites').set('Authorization', `Bearer ${adminToken}`).send({ code: customCode });
    expect(adminCreate.status).toBe(201);
    expect(adminCreate.body.data[0].code).toBe(customCode);

    const invitedUsername = `invited_${Date.now() % 100000}`;
    const signupRes = await request(server.app).post('/auth/signup').send({
      email: `${invitedUsername}@test.com`, username: invitedUsername, name: 'Invited User', password: 'Password123!', accepted_terms: true, invite_code: customCode,
    });
    expect(signupRes.status).toBe(201);
    createdUserIds.push(signupRes.body.userId);

    const reuseRes = await request(server.app).post('/auth/signup').send({
      email: `reuse_${Date.now()}@test.com`, username: `reuse_${Date.now() % 100000}`, name: 'Reuse User', password: 'Password123!', accepted_terms: true, invite_code: customCode,
    });
    expect(reuseRes.status).toBe(400);

    const listRes = await request(server.app).get('/admin/invites?status=used').set('Authorization', `Bearer ${adminToken}`);
    const usedRecord = listRes.body.data.find((c: any) => c.code === customCode);
    expect(usedRecord?.created_by_username).toBe(admin.username);
    expect(usedRecord?.used_by_username).toBe(invitedUsername);
  });

  it('enforces member invite cooldown and allows admin per-user and global cooldown resets', async () => {
    const gen1 = await request(server.app).post('/invites/me').set('Authorization', `Bearer ${memberToken}`);
    expect(gen1.status).toBe(201);
    createdCodes.push(gen1.body.data.code);

    const gen2Blocked = await request(server.app).post('/invites/me').set('Authorization', `Bearer ${memberToken}`);
    expect(gen2Blocked.status).toBe(429);

    const resetRes = await request(server.app).post('/admin/invites/cooldown/reset').set('Authorization', `Bearer ${adminToken}`).send({ user_id: member.id });
    expect(resetRes.status).toBe(200);

    const genAfterReset = await request(server.app).post('/invites/me').set('Authorization', `Bearer ${memberToken}`);
    expect(genAfterReset.status).toBe(201);
    createdCodes.push(genAfterReset.body.data.code);
  });

  it('allows admin to assign BETA TESTER & DE LOS PRIMEROS badges and syncs to publications', async () => {
    const postRes = await request(server.app).post('/publications').set('Authorization', `Bearer ${memberToken}`).field('content', 'Post antes del badge');
    expect(postRes.status).toBe(201);

    const badgeRes = await request(server.app).put(`/admin/users/${member.id}/badges`).set('Authorization', `Bearer ${adminToken}`).send({
      badges: ['beta_tester', 'early_adopter'],
    });
    expect(badgeRes.status).toBe(200);
    expect(badgeRes.body.badges).toEqual(['beta_tester', 'early_adopter']);

    await BackgroundTaskDispatcher.waitForIdle();
    const pubRes = await request(server.app).get(`/publications/${postRes.body.data.id}`).set('Authorization', `Bearer ${memberToken}`);
    expect(pubRes.body.data.publication.author.badges).toEqual(['beta_tester', 'early_adopter']);
  });
});
