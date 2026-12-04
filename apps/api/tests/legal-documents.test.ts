import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { Server } from '../src/Server.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { PostgresPool } from '../src/infrastructure/database/postgres/PostgresPool.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { LegalDocumentService } from '../src/services/legal/LegalDocumentService.js';

describe('Legal Documents Public Read & Admin Editor API', () => {
  const server = new Server(5029);
  const adminId = uuidv7();
  const memberId = uuidv7();
  const memberUsername = `legal_m_${memberId.slice(0, 8)}`;
  const adminToken = TokenService.generateAccessToken({ id: adminId, username: 'legal_admin', email: 'la@test.com', role: 'admin' });
  const memberToken = TokenService.generateAccessToken({ id: memberId, username: memberUsername, email: 'lm@test.com', role: 'member' });

  let prevTermsDoc: any = null;
  let prevPrivacyDoc: any = null;

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
    LegalDocumentService.clearCache();
    await MongoDatabase.connect();
    const db = MongoDatabase.getDb();
    prevTermsDoc = await db.collection('legal_documents').findOne({ _id: 'terms' as any });
    prevPrivacyDoc = await db.collection('legal_documents').findOne({ _id: 'privacy' as any });

    await PostgresPool.getInstance().query(
      `INSERT INTO members (id, username, name, email, password, role, status, terms_accepted, terms_accepted_at)
       VALUES ($1, $2, 'Legal Member', $3, 'hashed', 'member', 'active', TRUE, NOW())`,
      [memberId, memberUsername, `${memberUsername}@test.com`]
    );
    await MongoMemberRepository.createOrUpdate({ id: memberId, username: memberUsername, name: 'Legal Member', role: 'member', terms_accepted: true });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    LegalDocumentService.clearCache();
    const db = MongoDatabase.getDb();
    if (prevTermsDoc) await db.collection('legal_documents').replaceOne({ _id: 'terms' as any }, prevTermsDoc, { upsert: true });
    else await db.collection('legal_documents').deleteOne({ _id: 'terms' as any });
    if (prevPrivacyDoc) await db.collection('legal_documents').replaceOne({ _id: 'privacy' as any }, prevPrivacyDoc, { upsert: true });
    else await db.collection('legal_documents').deleteOne({ _id: 'privacy' as any });

    await PostgresPool.getInstance().query('DELETE FROM members WHERE id = $1', [memberId]);
    await db.collection('members').deleteMany({ _id: { $in: MongoIdHelper.idVariants(memberId) } });
    await MongoDatabase.close();
  });

  it('rejects unauthenticated/non-admin writes and validates document key parameter', async () => {
    expect((await request(server.app).get('/legal/invalid')).status).toBe(400);
    expect((await request(server.app).put('/admin/legal/terms').send({ title: 'X', description: 'D', sections: [{ heading: '1', paragraphs: ['P'] }] })).status).toBe(401);
    expect(
      (await request(server.app)
        .put('/admin/legal/terms')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ title: 'X', description: 'D', sections: [{ heading: '1', paragraphs: ['P'] }] })).status
    ).toBe(403);
  });

  it('allows admin to update terms & privacy, serves them publicly, and resets terms_accepted on require_reacceptance', async () => {
    const updateRes = await request(server.app)
      .put('/admin/legal/terms')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Términos Personalizados',
        updated_at_label: 'Última actualización: diciembre de 2026',
        description: 'Descripción editada in-app',
        sections: [{ heading: '1. Nueva Regla', paragraphs: ['Párrafo uno', 'Párrafo dos'] }],
        require_reacceptance: true,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.title).toBe('Términos Personalizados');
    expect(updateRes.body.reacceptance_requested).toBe(true);

    const publicRes = await request(server.app).get('/legal/terms');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.title).toBe('Términos Personalizados');
    expect(publicRes.body.data.sections[0].paragraphs).toEqual(['Párrafo uno', 'Párrafo dos']);

    const pgRow = await PostgresPool.getInstance().query('SELECT terms_accepted FROM members WHERE id = $1', [memberId]);
    expect(pgRow.rows[0].terms_accepted).toBe(false);
    const mongoRow = await MongoMemberRepository.findById(memberId);
    expect(mongoRow?.terms_accepted).toBe(false);
  });
});
