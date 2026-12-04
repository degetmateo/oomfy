import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { Server } from '../src/Server.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MongoMemberMapper } from '../src/infrastructure/repositories/mongo/MongoMemberMapper.js';

describe('Online Members Feature Removal Regression', () => {
  const server = new Server(5020);
  const viewerId = '019e6d84-f119-7088-8e10-5d287b357001';
  const tokenA = TokenService.generateAccessToken({
    id: viewerId,
    username: 'online_vis_a',
    email: 'ova@test.com',
    role: 'member',
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 404 for removed /aux/online-members and /settings/online-status endpoints', async () => {
    const auxRes = await request(server.app).get('/aux/online-members?limit=6').set('Authorization', `Bearer ${tokenA}`);
    expect(auxRes.status).toBe(404);

    const putRes = await request(server.app)
      .put('/settings/online-status')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ show_online_status: false });
    expect(putRes.status).toBe(404);

    const patchRes = await request(server.app)
      .patch('/settings/online-status')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ show_online_status: true });
    expect(patchRes.status).toBe(404);
  });

  it('does not expose show_online_status in MongoMemberMapper.toDomain or buildUpsertOps', () => {
    const domain = MongoMemberMapper.toDomain({
      _id: viewerId,
      username: 'online_vis_a',
      show_online_status: false,
    });
    expect(domain).not.toHaveProperty('show_online_status');

    const ops = MongoMemberMapper.buildUpsertOps({ id: viewerId, username: 'online_vis_a' });
    expect(ops.$set).not.toHaveProperty('show_online_status');
    expect(ops.$setOnInsert).not.toHaveProperty('show_online_status');
  });
});
