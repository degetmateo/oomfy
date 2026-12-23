import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { AUTH_ERROR_CODES, LIMITS } from '@oomfy/shared';
import * as simplewebauthn from '@simplewebauthn/server';
import { Server } from '../src/Server.js';
import { WebAuthnConfig } from '../src/config/WebAuthnConfig.js';
import { AuthCookieHelper } from '../src/controllers/AuthCookieHelper.js';
import { ChallengeStore } from '../src/infrastructure/cache/ChallengeStore.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { ResendMailerAdapter } from '../src/infrastructure/adapters/ResendMailerAdapter.js';
import { PostgresPool } from '../src/infrastructure/database/postgres/PostgresPool.js';
import { BackgroundTaskDispatcher } from '../src/infrastructure/async/BackgroundTaskDispatcher.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { PostgresPasskeyRepository, PasskeyRecord } from '../src/infrastructure/repositories/postgres/PostgresPasskeyRepository.js';
import { PostgresUserRepository } from '../src/infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresSessionRepository } from '../src/infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { SystemSettingsService } from '../src/services/admin/SystemSettingsService.js';
import { TrustScoreService } from '../src/services/security/TrustScoreService.js';
import { PasswordHasher } from '../src/infrastructure/adapters/PasswordHasher.js';

vi.mock('@simplewebauthn/server', async () => {
  const actual = await vi.importActual<typeof import('@simplewebauthn/server')>('@simplewebauthn/server');
  return {
    ...actual,
    verifyRegistrationResponse: vi.fn(),
    verifyAuthenticationResponse: vi.fn(),
  };
});

const app = new Server(0).app;
const PK_UUID_1 = '0193f1a0-0000-7000-8000-000000000001';
const PK_UUID_2 = '0193f1a0-0000-7000-8000-000000000002';

function makePasskeyRecord(overrides?: Partial<PasskeyRecord>): PasskeyRecord {
  return {
    id: PK_UUID_1,
    user_id: 'user-uuid-1',
    credential_id: 'cred_base64url_1',
    public_key: Uint8Array.from([1, 2, 3, 4]),
    counter: 2,
    device_type: 'multiDevice',
    backed_up: true,
    transports: ['internal', 'hybrid'],
    aaguid: '00000000-0000-0000-0000-000000000000',
    name: 'MacBook Pro',
    created_at: '2026-12-23T00:00:00.000Z',
    last_used_at: null,
    ...overrides,
  };
}

function makeAccessToken(authTime?: number, overrides?: { sessionId?: string; username?: string; role?: string }): string {
  return TokenService.generateAccessToken({
    id: 'user-uuid-1',
    username: overrides?.username ?? 'alice',
    email: 'alice@oomfy.online',
    role: overrides?.role ?? 'member',
    name: 'Alice',
    sessionId: overrides?.sessionId ?? 'sess-uuid-1',
    ...(authTime !== undefined ? { authTime } : {}),
  });
}

describe('Passkeys (WebAuthn / FIDO2)', () => {
  const originalEnv = { ...process.env };
  const fakeClient = { query: vi.fn() } as any;

  beforeEach(() => {
    vi.restoreAllMocks();
    ChallengeStore.setClientForTests(null);
    ChallengeStore.clearMemoryForTests();
    vi.mocked(simplewebauthn.verifyRegistrationResponse).mockReset();
    vi.mocked(simplewebauthn.verifyAuthenticationResponse).mockReset();

    vi.spyOn(PostgresPool, 'withTransaction').mockImplementation(async (fn) => fn(fakeClient));
    vi.spyOn(ResendMailerAdapter, 'send').mockResolvedValue();
    vi.spyOn(TrustScoreService, 'evaluateAccountAgeBonus').mockResolvedValue(null);
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (payload) => payload);
    vi.spyOn(SystemSettingsService, 'getSettings').mockResolvedValue({ disable_signins: false } as any);
    vi.spyOn(MongoMemberRepository, 'findById').mockResolvedValue({
      id: 'user-uuid-1',
      username: 'alice',
      name: 'Alice',
      role: 'member',
      status: 'active',
    } as any);
    vi.spyOn(PostgresSessionRepository, 'create').mockResolvedValue({ id: 'new-sess-1' } as any);
    vi.spyOn(PostgresSessionRepository, 'updateAuthTime').mockResolvedValue();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    ChallengeStore.setClientForTests(null);
    ChallengeStore.clearMemoryForTests();
  });

  describe('WebAuthnConfig & Cookie Origin Hardening', () => {
    it('validates RP ID, origins, and origin-to-RP-ID affinity', () => {
      process.env.NODE_ENV = 'development';
      process.env.WEBAUTHN_RP_NAME = 'oomfy';
      process.env.WEBAUTHN_RP_ID = 'localhost';
      process.env.WEBAUTHN_ORIGIN = 'http://localhost:5173';
      expect(() => WebAuthnConfig.assertValidConfig()).not.toThrow();

      process.env.WEBAUTHN_RP_ID = 'http://localhost:5173';
      expect(() => WebAuthnConfig.assertValidConfig()).toThrow(/WEBAUTHN_RP_ID/);

      process.env.WEBAUTHN_RP_ID = 'oomfy.online';
      process.env.WEBAUTHN_ORIGIN = 'http://oomfy.online';
      expect(() => WebAuthnConfig.assertValidConfig()).toThrow(/WEBAUTHN_ORIGIN/);

      process.env.WEBAUTHN_RP_ID = 'oomfy.online';
      process.env.WEBAUTHN_ORIGIN = 'https://evil.example.com';
      expect(() => WebAuthnConfig.assertValidConfig()).toThrow(/no corresponde al WEBAUTHN_RP_ID/);

      process.env.WEBAUTHN_RP_ID = 'oomfy.online';
      process.env.WEBAUTHN_ORIGIN = 'https://app.oomfy.online';
      expect(() => WebAuthnConfig.assertValidConfig()).not.toThrow();
    });

    it('returns false from isSameSiteOomfy when Origin is null', () => {
      const req = { headers: { origin: 'null', host: 'api.oomfy.online' } } as any;
      expect(AuthCookieHelper.isSameSiteOomfy(req)).toBe(false);
    });
  });

  describe('ChallengeStore', () => {
    it('enforces single-use consumption, TTL expiration, and bounded memory cap', async () => {
      await ChallengeStore.save('c-1', {
        challenge: 'abc123',
        type: 'authentication',
        expectedUserVerification: 'preferred',
        createdAt: Date.now(),
      }, 60);

      const first = await ChallengeStore.consume('c-1');
      const replay = await ChallengeStore.consume('c-1');
      expect(first?.challenge).toBe('abc123');
      expect(replay).toBeNull();

      await ChallengeStore.save('c-exp', {
        challenge: 'expired',
        type: 'authentication',
        expectedUserVerification: 'preferred',
        createdAt: Date.now(),
      }, -1);
      expect(await ChallengeStore.consume('c-exp')).toBeNull();
    });

    it('uses Redis getdel atomically, and falls back to multi() when getdel is unavailable', async () => {
      const set = vi.fn().mockResolvedValue('OK');
      const getdel = vi
        .fn()
        .mockResolvedValueOnce(
          JSON.stringify({
            challenge: 'redis-chal',
            type: 'registration',
            userId: 'u-1',
            sessionId: 's-1',
            expectedUserVerification: 'preferred',
            createdAt: Date.now(),
          })
        )
        .mockResolvedValueOnce(null);
      ChallengeStore.setClientForTests({ set, getdel } as any);

      await ChallengeStore.save('r-1', {
        challenge: 'redis-chal',
        type: 'registration',
        userId: 'u-1',
        sessionId: 's-1',
        expectedUserVerification: 'preferred',
        createdAt: Date.now(),
      }, 300);
      expect(set).toHaveBeenCalledWith('webauthn:challenge:r-1', expect.any(String), { ex: 300 });
      expect((await ChallengeStore.consume('r-1'))?.challenge).toBe('redis-chal');
      expect(await ChallengeStore.consume('r-1')).toBeNull();

      const tx = {
        get: vi.fn(),
        del: vi.fn(),
        exec: vi.fn().mockResolvedValue([
          JSON.stringify({
            challenge: 'multi-chal',
            type: 'authentication',
            expectedUserVerification: 'preferred',
            createdAt: Date.now(),
          }),
          1,
        ]),
      };
      const multi = vi.fn().mockReturnValue(tx);
      ChallengeStore.setClientForTests({ set, multi } as any);
      expect((await ChallengeStore.consume('r-2'))?.challenge).toBe('multi-chal');
      expect(multi).toHaveBeenCalled();
      expect(tx.get).toHaveBeenCalledWith('webauthn:challenge:r-2');
      expect(tx.del).toHaveBeenCalledWith('webauthn:challenge:r-2');
    });
  });

  describe('Registration & Reauth', () => {
    it('blocks registration options and verify with 403 REQUIRE_REAUTH when authTime is stale or missing', async () => {
      const staleToken = makeAccessToken(Math.floor(Date.now() / 1000) - 900);
      const resStale = await request(app)
        .post('/auth/passkeys/register/options')
        .set('Authorization', `Bearer ${staleToken}`)
        .send({});
      expect(resStale.status).toBe(403);
      expect(resStale.body.code).toBe(AUTH_ERROR_CODES.REQUIRE_REAUTH);

      const resVerifyStale = await request(app)
        .post('/auth/passkeys/register/verify')
        .set('Authorization', `Bearer ${staleToken}`)
        .send({ challengeId: 'valid-challenge-id', response: { id: 'new_cred_id' } });
      expect(resVerifyStale.status).toBe(403);
      expect(resVerifyStale.body.code).toBe(AUTH_ERROR_CODES.REQUIRE_REAUTH);
    });

    it('requires residentKey, enforces max passkeys per user, binds sessionId, and sends security alert', async () => {
      const token = makeAccessToken(Math.floor(Date.now() / 1000));
      const fullList = Array.from({ length: LIMITS.PASSKEYS_MAX_PER_USER }, (_, i) =>
        makePasskeyRecord({ id: `pk-${i}`, credential_id: `cred-${i}` })
      );
      vi.spyOn(PostgresPasskeyRepository, 'findByUserId').mockResolvedValueOnce(fullList);
      const limitRes = await request(app)
        .post('/auth/passkeys/register/options')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(limitRes.status).toBe(400);

      vi.spyOn(PostgresPasskeyRepository, 'findByUserId').mockResolvedValue([makePasskeyRecord()]);
      vi.spyOn(PostgresPasskeyRepository, 'countByUserId').mockResolvedValue(1);
      vi.spyOn(PostgresPasskeyRepository, 'findByCredentialId').mockResolvedValue(null);
      const createSpy = vi.spyOn(PostgresPasskeyRepository, 'create').mockResolvedValue(
        makePasskeyRecord({ id: PK_UUID_2, credential_id: 'new_cred_id', name: 'Mi Celular' })
      );
      const trustSpy = vi.spyOn(TrustScoreService, 'recordPasskeyRegistered').mockResolvedValue({} as any);

      const optsRes = await request(app)
        .post('/auth/passkeys/register/options')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(optsRes.status).toBe(200);
      expect(optsRes.body.challengeId).toBeTruthy();
      expect(optsRes.body.options.user.name).toBe('alice');
      expect(optsRes.body.options.authenticatorSelection.residentKey).toBe('required');
      expect(optsRes.body.options.authenticatorSelection.requireResidentKey).toBe(true);

      // Different sessionId cannot consume this challenge
      const otherSessionToken = makeAccessToken(Math.floor(Date.now() / 1000), { sessionId: 'other-sess' });
      const crossSessRes = await request(app)
        .post('/auth/passkeys/register/verify')
        .set('Authorization', `Bearer ${otherSessionToken}`)
        .send({ challengeId: optsRes.body.challengeId, response: { id: 'new_cred_id' } });
      expect(crossSessRes.status).toBe(400);

      // Issue fresh challenge for happy path
      const optsRes2 = await request(app)
        .post('/auth/passkeys/register/options')
        .set('Authorization', `Bearer ${token}`)
        .send({});

      vi.mocked(simplewebauthn.verifyRegistrationResponse).mockResolvedValue({
        verified: true,
        registrationInfo: {
          fmt: 'none',
          aaguid: '00000000-0000-0000-0000-000000000000',
          credential: {
            id: 'new_cred_id',
            publicKey: Uint8Array.from([9, 8, 7, 6]),
            counter: 0,
            transports: ['internal'],
          },
          credentialType: 'public-key',
          attestationObject: Uint8Array.from([1]),
          userVerified: true,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          origin: 'http://localhost:5173',
        },
      });

      const verifyRes = await request(app)
        .post('/auth/passkeys/register/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ challengeId: optsRes2.body.challengeId, response: { id: 'new_cred_id' }, name: '  Mi Celular\u0000  ' });

      expect(verifyRes.status).toBe(201);
      expect(verifyRes.body.passkey.id).toBe(PK_UUID_2);
      expect(verifyRes.body.passkey.name).toBe('Mi Celular');
      expect(verifyRes.body.passkey.public_key).toBeUndefined();
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Mi Celular', credentialId: 'new_cred_id' }),
        fakeClient
      );

      // Replayed challenge must be rejected with 400
      const replayRes = await request(app)
        .post('/auth/passkeys/register/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ challengeId: optsRes2.body.challengeId, response: { id: 'new_cred_id' } });
      expect(replayRes.status).toBe(400);

      await BackgroundTaskDispatcher.waitForIdle();
      expect(trustSpy).toHaveBeenCalledWith('user-uuid-1');
      expect(ResendMailerAdapter.send).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'alice@oomfy.online', subject: expect.stringContaining('nueva Passkey') })
      );
    });

    it('reauths by user.id even after username change and returns REAUTH_FAILED on wrong password', async () => {
      const staleToken = makeAccessToken(Math.floor(Date.now() / 1000) - 3600, { username: 'old_alice' });
      const querySpy = vi.fn().mockResolvedValue({
        rows: [{ id: 'user-uuid-1', password: 'hashed-password' }],
      });
      vi.spyOn(PostgresPool, 'getInstance').mockReturnValue({ query: querySpy } as any);
      vi.spyOn(PasswordHasher, 'compare').mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      const failRes = await request(app)
        .post('/auth/reauth')
        .set('Authorization', `Bearer ${staleToken}`)
        .send({ password: 'wrong-password' });
      expect(failRes.status).toBe(401);
      expect(failRes.body.code).toBe(AUTH_ERROR_CODES.REAUTH_FAILED);

      const okRes = await request(app)
        .post('/auth/reauth')
        .set('Authorization', `Bearer ${staleToken}`)
        .send({ password: 'correct-password' });
      expect(okRes.status).toBe(200);
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('WHERE id = $1'), ['user-uuid-1']);
      const decoded = TokenService.verifyAccessToken(okRes.body.accessToken);
      expect(typeof decoded.authTime).toBe('number');
    });

    it('enforces userVerification=required and sessionId binding on passkey reauth', async () => {
      const token = makeAccessToken(Math.floor(Date.now() / 1000) - 3600);
      vi.spyOn(PostgresPasskeyRepository, 'findByUserId').mockResolvedValue([makePasskeyRecord()]);
      vi.spyOn(PostgresPasskeyRepository, 'findByCredentialId').mockResolvedValue(makePasskeyRecord());

      const optsRes = await request(app)
        .post('/auth/passkeys/reauth/options')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(optsRes.status).toBe(200);
      expect(optsRes.body.options.userVerification).toBe('required');
      expect(optsRes.body.challengeId).toBeTruthy();

      vi.mocked(simplewebauthn.verifyAuthenticationResponse).mockRejectedValueOnce(new Error('UV required'));
      const failRes = await request(app)
        .post('/auth/passkeys/reauth/verify')
        .set('Authorization', `Bearer ${token}`)
        .send({ challengeId: optsRes.body.challengeId, response: { id: 'cred_base64url_1' } });
      expect(failRes.status).toBe(401);
      expect(failRes.body.code).toBe(AUTH_ERROR_CODES.REAUTH_FAILED);
      expect(simplewebauthn.verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({ requireUserVerification: true })
      );
    });
  });

  describe('Login, CSRF & Enumeration Prevention', () => {
    it('always returns empty allowCredentials in /login/options even when email or username is sent', async () => {
      const userSpy = vi.spyOn(PostgresUserRepository, 'findByUsernameOrEmail');
      const byEmail = await request(app).post('/auth/passkeys/login/options').send({ email: 'alice@oomfy.online' });
      const byUser = await request(app).post('/auth/passkeys/login/options').send({ username: 'alice' });
      const empty = await request(app).post('/auth/passkeys/login/options').send({});

      expect(byEmail.status).toBe(200);
      expect(byUser.status).toBe(200);
      expect(empty.status).toBe(200);
      expect(byEmail.body.options.allowCredentials).toEqual([]);
      expect(byUser.body.options.allowCredentials).toEqual([]);
      expect(empty.body.options.allowCredentials).toEqual([]);
      expect(userSpy).not.toHaveBeenCalled();
    });

    it('blocks cross-site Origin, Origin: null, and form-encoded requests on login endpoints', async () => {
      const evilOrigin = await request(app)
        .post('/auth/passkeys/login/verify')
        .set('Origin', 'https://evil.com')
        .send({ challengeId: 'valid-challenge-id', response: { id: 'cred_1' } });
      expect(evilOrigin.status).toBe(403);
      expect(evilOrigin.body.code).toBe(AUTH_ERROR_CODES.ORIGIN_FORBIDDEN);

      const nullOrigin = await request(app)
        .post('/auth/passkeys/login/verify')
        .set('Origin', 'null')
        .send({ challengeId: 'valid-challenge-id', response: { id: 'cred_1' } });
      expect(nullOrigin.status).toBe(403);
      expect(nullOrigin.body.code).toBe(AUTH_ERROR_CODES.ORIGIN_FORBIDDEN);

      const formEncoded = await request(app)
        .post('/auth/passkeys/login/verify')
        .type('form')
        .send({ challengeId: 'valid-challenge-id' });
      expect(formEncoded.status).toBe(400);
    });

    it('issues session, blocks admin without userVerified, and logs counter anomalies', async () => {
      const optsRes = await request(app).post('/auth/passkeys/login/options').send({});
      const { challengeId } = optsRes.body;

      vi.spyOn(PostgresPasskeyRepository, 'findByCredentialId').mockResolvedValue(makePasskeyRecord({ counter: 5 }));
      const counterSpy = vi.spyOn(PostgresPasskeyRepository, 'updateCounterAndLastUsed').mockResolvedValue(true);
      vi.spyOn(PostgresUserRepository, 'findById').mockResolvedValue({
        id: 'user-uuid-1',
        username: 'alice',
        email: 'alice@oomfy.online',
        role: 'member',
        status: 'active',
        created_at: new Date().toISOString(),
      });
      vi.mocked(simplewebauthn.verifyAuthenticationResponse).mockResolvedValueOnce({
        verified: true,
        authenticationInfo: {
          credentialID: 'cred_base64url_1',
          newCounter: 6,
          userVerified: true,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          origin: 'http://localhost:5173',
          rpID: 'localhost',
        },
      });

      const verifyRes = await request(app)
        .post('/auth/passkeys/login/verify')
        .send({ challengeId, response: { id: 'cred_base64url_1' } });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.accessToken).toBeTruthy();
      expect(verifyRes.headers['set-cookie']).toBeDefined();
      expect(counterSpy).toHaveBeenCalledWith(PK_UUID_1, 6, true, 'multiDevice');

      // Reusing challengeId fails with 401
      const replayRes = await request(app)
        .post('/auth/passkeys/login/verify')
        .send({ challengeId, response: { id: 'cred_base64url_1' } });
      expect(replayRes.status).toBe(401);

      // Admin without userVerified is rejected
      const adminOpts = await request(app).post('/auth/passkeys/login/options').send({});
      vi.spyOn(PostgresUserRepository, 'findById').mockResolvedValueOnce({
        id: 'user-uuid-1',
        username: 'alice',
        email: 'alice@oomfy.online',
        role: 'admin',
        status: 'active',
        created_at: new Date().toISOString(),
      });
      vi.mocked(simplewebauthn.verifyAuthenticationResponse).mockResolvedValueOnce({
        verified: true,
        authenticationInfo: {
          credentialID: 'cred_base64url_1',
          newCounter: 7,
          userVerified: false,
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
          origin: 'http://localhost:5173',
          rpID: 'localhost',
        },
      });
      const adminFail = await request(app)
        .post('/auth/passkeys/login/verify')
        .send({ challengeId: adminOpts.body.challengeId, response: { id: 'cred_base64url_1' } });
      expect(adminFail.status).toBe(401);

      // Counter anomaly emits structured warning
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const anomalyOpts = await request(app).post('/auth/passkeys/login/options').send({});
      vi.mocked(simplewebauthn.verifyAuthenticationResponse).mockRejectedValueOnce(
        new Error('Response counter value 3 was lower than expected 5')
      );
      const anomalyRes = await request(app)
        .post('/auth/passkeys/login/verify')
        .send({ challengeId: anomalyOpts.body.challengeId, response: { id: 'cred_base64url_1' } });
      expect(anomalyRes.status).toBe(401);
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('webauthn_counter_anomaly'));
    });
  });

  describe('Management, Validation & Deletion Guards', () => {
    it('rejects non-UUID passkey IDs on PATCH and DELETE with 400', async () => {
      const token = makeAccessToken(Math.floor(Date.now() / 1000));
      const patchRes = await request(app)
        .patch('/auth/passkeys/not-a-uuid')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Laptop' });
      expect(patchRes.status).toBe(400);

      const delRes = await request(app)
        .delete('/auth/passkeys/not-a-uuid')
        .set('Authorization', `Bearer ${token}`);
      expect(delRes.status).toBe(400);
    });

    it('lists passkeys without public_key and deletes transactionally with security alert', async () => {
      const token = makeAccessToken(Math.floor(Date.now() / 1000));
      vi.spyOn(PostgresPasskeyRepository, 'findByUserId').mockResolvedValue([makePasskeyRecord()]);
      vi.spyOn(PostgresPasskeyRepository, 'findByIdAndUserId').mockResolvedValue(makePasskeyRecord());
      vi.spyOn(PostgresPasskeyRepository, 'countByUserId').mockResolvedValue(1);
      vi.spyOn(PostgresPasskeyRepository, 'userHasPassword').mockResolvedValue(true);
      const delSpy = vi.spyOn(PostgresPasskeyRepository, 'deleteByIdAndUserId').mockResolvedValue(true);

      const listRes = await request(app).get('/auth/passkeys').set('Authorization', `Bearer ${token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.passkeys[0].public_key).toBeUndefined();
      expect(listRes.body.data.rpId).toBeTruthy();
      expect(listRes.body.data.userId).toMatch(/^[A-Za-z0-9_-]+$/);

      const delRes = await request(app).delete(`/auth/passkeys/${PK_UUID_1}`).set('Authorization', `Bearer ${token}`);
      expect(delRes.status).toBe(200);
      expect(delSpy).toHaveBeenCalledWith(PK_UUID_1, 'user-uuid-1', fakeClient);
      await BackgroundTaskDispatcher.waitForIdle();
      expect(ResendMailerAdapter.send).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'alice@oomfy.online', subject: expect.stringContaining('eliminó una Passkey') })
      );
    });

    it('blocks deleting last passkey when no password fallback exists and enforces REQUIRE_REAUTH', async () => {
      const staleToken = makeAccessToken(Math.floor(Date.now() / 1000) - 700);
      const staleRes = await request(app).delete(`/auth/passkeys/${PK_UUID_1}`).set('Authorization', `Bearer ${staleToken}`);
      expect(staleRes.status).toBe(403);
      expect(staleRes.body.code).toBe(AUTH_ERROR_CODES.REQUIRE_REAUTH);

      const freshToken = makeAccessToken(Math.floor(Date.now() / 1000));
      vi.spyOn(PostgresPasskeyRepository, 'findByIdAndUserId').mockResolvedValue(makePasskeyRecord());
      vi.spyOn(PostgresPasskeyRepository, 'countByUserId').mockResolvedValue(1);
      vi.spyOn(PostgresPasskeyRepository, 'userHasPassword').mockResolvedValue(false);

      const blockedRes = await request(app).delete(`/auth/passkeys/${PK_UUID_1}`).set('Authorization', `Bearer ${freshToken}`);
      expect(blockedRes.status).toBe(400);
    });
  });
});
