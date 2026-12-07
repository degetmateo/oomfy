import crypto from 'crypto';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { CloudinaryStorageAdapter } from '../src/infrastructure/adapters/CloudinaryStorageAdapter.js';
import { ImgBBStorageAdapter, ImgBBUploadError } from '../src/infrastructure/adapters/ImgBBStorageAdapter.js';
import { MediaStorageService } from '../src/services/media/MediaStorageService.js';
import { MediaReferenceRewriter } from '../src/services/media/MediaReferenceRewriter.js';
import { MediaMigrationWorker } from '../src/services/media/MediaMigrationWorker.js';
import { MongoMediaMigrationRepository } from '../src/infrastructure/repositories/mongo/MongoMediaMigrationRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoPublicationRepository } from '../src/infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { CassandraDatabase } from '../src/infrastructure/database/cassandra/CassandraDatabase.js';
import { CassandraMigrationRunner } from '../src/infrastructure/database/cassandra/CassandraMigrationRunner.js';
import { CassandraMessageRepository } from '../src/infrastructure/repositories/cassandra/CassandraMessageRepository.js';
import { deleteMessageCascade } from './helpers/cassandraTestCleanup.js';
import { MongoEmoteRepository } from '../src/infrastructure/repositories/mongo/MongoEmoteRepository.js';
import { EmoteService } from '../src/services/emotes/EmoteService.js';
import { Environment } from '../src/config/Environment.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { Server } from '../src/Server.js';

describe('Hito 78: Hybrid Cloudinary -> ImgBB Storage, Rewriter, Worker & Admin API', () => {
  const origCloud = {
    name: Environment.CLOUDINARY_CLOUD_NAME,
    key: Environment.CLOUDINARY_API_KEY,
    secret: Environment.CLOUDINARY_API_SECRET,
    imgbb: Environment.IMGBB_KEY,
  };

  const createdJobPublicIds: string[] = [];
  const createdPubIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdMsgIds: string[] = [];
  const createdNotifIds: string[] = [];
  const createdEmoteIds: string[] = [];

  const setEnv = (opts: { cloud?: boolean; imgbb?: boolean }) => {
    (Environment as any).CLOUDINARY_CLOUD_NAME = opts.cloud ? 'oomfy-test-cloud' : '';
    (Environment as any).CLOUDINARY_API_KEY = opts.cloud ? 'test-api-key-999' : '';
    (Environment as any).CLOUDINARY_API_SECRET = opts.cloud ? 'test-api-secret-xyz' : '';
    (Environment as any).IMGBB_KEY = opts.imgbb ? 'test-imgbb-key-999' : '';
  };

  beforeAll(async () => {
    const [db] = await Promise.all([MongoDatabase.connect(), CassandraDatabase.connect()]);
    await CassandraMigrationRunner.ensureTables();
    await MongoMediaMigrationRepository.ensureIndexes(db, async (col, spec, opts) => {
      await col.createIndex(spec, opts).catch(() => {});
    });
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    MediaMigrationWorker.resetRuntimeStateForTest();
  });

  afterEach(() => {
    (Environment as any).CLOUDINARY_CLOUD_NAME = origCloud.name;
    (Environment as any).CLOUDINARY_API_KEY = origCloud.key;
    (Environment as any).CLOUDINARY_API_SECRET = origCloud.secret;
    (Environment as any).IMGBB_KEY = origCloud.imgbb;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    const db = MongoDatabase.getDb();
    await Promise.all([
      createdJobPublicIds.length ? db.collection('media_migration_jobs').deleteMany({ cloudinary_public_id: { $in: createdJobPublicIds } }) : null,
      createdPubIds.length ? db.collection('publications').deleteMany({ id: { $in: createdPubIds } }) : null,
      createdUserIds.length ? db.collection('members').deleteMany({ id: { $in: createdUserIds } }) : null,
      ...createdMsgIds.map((id) => deleteMessageCascade(id)),
      createdNotifIds.length ? db.collection('notifications').deleteMany({ id: { $in: createdNotifIds } }) : null,
      createdEmoteIds.length ? db.collection('emotes').deleteMany({ id: { $in: createdEmoteIds } }) : null,
    ]);
    await CassandraDatabase.close();
    await MongoDatabase.close();
  });

  it('signs Cloudinary params with SHA-1 and uploads/destroys via REST API without external SDK', async () => {
    setEnv({ cloud: true, imgbb: true });
    const sig = CloudinaryStorageAdapter.signParams({ timestamp: 1700000000, folder: 'oomfy/test' });
    const expected = crypto.createHash('sha1').update('folder=oomfy/test&timestamp=1700000000test-api-secret-xyz').digest('hex');
    expect(sig).toBe(expected);

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ secure_url: 'https://res.cloudinary.com/oomfy/image/upload/v1/abc.png', public_id: 'oomfy/test/abc', bytes: 2048 }), { status: 200 })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: 'ok' }), { status: 200 }));

    const up = await CloudinaryStorageAdapter.upload(Buffer.from('png-bytes'), 'oomfy/test');
    expect(up).toEqual({ url: 'https://res.cloudinary.com/oomfy/image/upload/v1/abc.png', public_id: 'oomfy/test/abc', bytes: 2048 });
    expect(await CloudinaryStorageAdapter.destroy('oomfy/test/abc')).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('uses Cloudinary primary with transparent ImgBB fallback in MediaStorageService', async () => {
    setEnv({ cloud: true, imgbb: true });
    vi.spyOn(CloudinaryStorageAdapter, 'upload').mockRejectedValueOnce(new Error('Cloudinary error'));
    vi.spyOn(ImgBBStorageAdapter, 'upload').mockResolvedValueOnce({
      url: 'https://i.ibb.co/fallback/1.png',
      delete_url: 'https://ibb.co/del/fallback1',
      imgbb_id: 'fb-1',
    });

    const res = await MediaStorageService.upload(Buffer.from('img'), 'oomfy/publications');
    expect(res.source).toBe('imgbb');
    expect(res.url).toBe('https://i.ibb.co/fallback/1.png');

    setEnv({ cloud: false, imgbb: true });
    vi.spyOn(ImgBBStorageAdapter, 'upload').mockResolvedValueOnce({
      url: 'https://i.ibb.co/direct/2.png',
      delete_url: 'https://ibb.co/del/direct2',
      imgbb_id: 'dr-2',
    });
    const direct = await MediaStorageService.upload(Buffer.from('img2'), 'oomfy/publications');
    expect(direct.source).toBe('imgbb');
    expect(direct.cloudinary_public_id).toBeNull();
  });

  it('rewrites MongoDB URLs across all 5 surfaces including denormalized refs without clobbering newer avatars', async () => {
    const db = MongoDatabase.getDb();
    const userId = uuidv7();
    const importerId = uuidv7();
    const pubId = uuidv7();
    const quotePubId = uuidv7();
    const msgId = uuidv7();
    const notifId = uuidv7();
    const chatMsgId = uuidv7();
    const emoteId = uuidv7();
    const importedEmoteId = uuidv7();

    createdUserIds.push(userId, importerId);
    createdPubIds.push(pubId, quotePubId);
    createdMsgIds.push(msgId, chatMsgId);
    createdNotifIds.push(notifId);
    createdEmoteIds.push(emoteId, importedEmoteId);

    const cldPub = `https://res.cloudinary.com/oomfy/image/upload/v1/${pubId}.png`;
    const cldIcon = `https://res.cloudinary.com/oomfy/image/upload/v1/${userId}_icon.png`;
    const cldChat = `https://res.cloudinary.com/oomfy/image/upload/v1/${chatMsgId}_chat.png`;
    const cldEmote = `https://res.cloudinary.com/oomfy/image/upload/v1/${emoteId}_emote.png`;

    await MongoMemberRepository.createOrUpdate({
      id: userId, username: `h78_${userId.slice(0, 6)}`, name: 'H78 User', role: 'member',
      icon_url: cldIcon, banner_url: 'https://i.ibb.co/newer-banner.png',
    });

    await MongoPublicationRepository.create({
      id: pubId,
      author: { id: userId, username: `h78_${userId.slice(0, 6)}`, name: 'H78 User', role: 'member', icon_url: cldIcon, banner_url: null },
      type: 'default', content: 'Post con imagen', created_at: new Date().toISOString(),
      parent_publication_id: null, root_publication_id: null,
      images: [{ url: cldPub, source: 'cloudinary', index: 0, cloudinary_public_id: `pub_${pubId}`, delete_url: null }],
      upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0,
    });
    const pubDoc = await db.collection('publications').findOne(MongoIdHelper.idFilter(pubId));
    await db.collection('publications').insertOne({
      _id: MongoIdHelper.toMongoId(quotePubId), id: quotePubId,
      author: { _id: MongoIdHelper.toMongoId(userId), id: userId, username: 'h78q', name: 'Q', role: 'member', icon_url: null, banner_url: null },
      type: 'quote', content: 'Quote', created_at: new Date(), target_publication: pubDoc,
    });
    await db.collection('notifications').insertOne({
      _id: MongoIdHelper.toMongoId(notifId), id: notifId, recipient_id: MongoIdHelper.toMongoId(userId),
      sender_id: MongoIdHelper.toMongoId(importerId), type: 'quote', status: 'unread', created_at: new Date(), target_publication: pubDoc,
    });
    await CassandraMessageRepository.insertMessage({
      id: msgId, chat_id: uuidv7(), sender_id: userId,
      sender: { id: userId, username: 'h78u', name: 'H78', icon_url: null },
      content: '', status: 'sent', created_at: new Date().toISOString(),
      quoted_publication: pubDoc as any,
    }, []);

    await CassandraMessageRepository.insertMessage({
      id: chatMsgId, chat_id: uuidv7(), sender_id: userId,
      sender: { id: userId, username: 'h78u', name: 'H78', icon_url: null },
      content: 'Chat img', media_urls: [cldChat],
      media_meta: [{ url: cldChat, source: 'cloudinary', cloudinary_public_id: `chat_${chatMsgId}`, bytes: 512 }],
    }, []);
    const publicChatMsg = await CassandraMessageRepository.findById(chatMsgId);
    expect(publicChatMsg).not.toHaveProperty('media_meta');

    await MongoEmoteRepository.create({
      id: emoteId, name: `e_${emoteId.slice(0, 6)}`, image_url: cldEmote, source: 'cloudinary',
      cloudinary_public_id: `emote_${emoteId}`, creator_id: userId, creator_username: 'h78u', created_at: new Date().toISOString(),
    });
    await MongoEmoteRepository.create({
      id: importedEmoteId, name: `e_${emoteId.slice(0, 6)}`, image_url: cldEmote, source: 'cloudinary',
      cloudinary_public_id: null, creator_id: importerId, creator_username: 'h78imp', created_at: new Date().toISOString(),
    });

    expect(
      await MediaReferenceRewriter.rewrite(
        { kind: 'publication_image', entity_id: pubId, cloudinary_url: cldPub },
        { url: 'https://i.ibb.co/migrated-pub.png', delete_url: 'https://ibb.co/del/pub', imgbb_id: 'mp1' }
      )
    ).toEqual({ stillReferenced: true });

    const [upPub, upQuote, upNotif, upMsg] = await Promise.all([
      db.collection('publications').findOne(MongoIdHelper.idFilter(pubId)),
      db.collection('publications').findOne(MongoIdHelper.idFilter(quotePubId)),
      db.collection('notifications').findOne(MongoIdHelper.idFilter(notifId)),
      CassandraMessageRepository.findById(msgId),
    ]);
    expect(upPub?.images?.[0]?.url).toBe('https://i.ibb.co/migrated-pub.png');
    expect(upQuote?.target_publication?.images?.[0]?.url).toBe('https://i.ibb.co/migrated-pub.png');
    expect(upNotif?.target_publication?.images?.[0]?.url).toBe('https://i.ibb.co/migrated-pub.png');
    expect(upMsg?.quoted_publication?.images?.[0]?.url).toBe('https://i.ibb.co/migrated-pub.png');

    expect(
      await MediaReferenceRewriter.rewrite(
        { kind: 'member_icon', entity_id: userId, cloudinary_url: cldIcon },
        { url: 'https://i.ibb.co/migrated-icon.png', delete_url: 'https://ibb.co/del/ic', imgbb_id: 'mi1' }
      )
    ).toEqual({ stillReferenced: true });
    expect((await MongoMemberRepository.findById(userId))?.icon_url).toBe('https://i.ibb.co/migrated-icon.png');

    // Banner ya fue reemplazado por uno más nuevo: no debe sobrescribir
    expect(
      await MediaReferenceRewriter.rewrite(
        { kind: 'member_banner', entity_id: userId, cloudinary_url: 'https://res.cloudinary.com/oomfy/old-banner.png' },
        { url: 'https://i.ibb.co/stale-banner.png', delete_url: 'https://ibb.co/del/bn', imgbb_id: 'mb1' }
      )
    ).toEqual({ stillReferenced: false });
    expect((await MongoMemberRepository.findById(userId))?.banner_url).toBe('https://i.ibb.co/newer-banner.png');

    expect(
      await MediaReferenceRewriter.rewrite(
        { kind: 'chat_media', entity_id: chatMsgId, cloudinary_url: cldChat },
        { url: 'https://i.ibb.co/migrated-chat.png', delete_url: 'https://ibb.co/del/ch', imgbb_id: 'mc1' }
      )
    ).toEqual({ stillReferenced: true });
    const rawChatMsg = await CassandraMessageRepository.findRawById(chatMsgId);
    expect(rawChatMsg?.media_urls).toEqual(['https://i.ibb.co/migrated-chat.png']);
    expect(rawChatMsg?.media_meta?.[0]?.delete_url).toBe('https://ibb.co/del/ch');

    expect(
      await MediaReferenceRewriter.rewrite(
        { kind: 'emote', entity_id: emoteId, cloudinary_url: cldEmote },
        { url: 'https://i.ibb.co/migrated-emote.png', delete_url: 'https://ibb.co/del/em', imgbb_id: 'me1' }
      )
    ).toEqual({ stillReferenced: true });
    expect((await MongoEmoteRepository.findById(importedEmoteId))?.image_url).toBe('https://i.ibb.co/migrated-emote.png');

    // Al borrar el emote original cuando sigue importado por otro usuario, no destruye el asset en ImgBB
    setEnv({ cloud: true, imgbb: true });
    const delSpy = vi.spyOn(MediaStorageService, 'delete').mockResolvedValue();
    await EmoteService.deleteEmote(emoteId, { id: userId });
    expect(delSpy).not.toHaveBeenCalled();
    expect(await MongoEmoteRepository.countByImageUrl('https://i.ibb.co/migrated-emote.png')).toBe(1);
  }, 15_000);

  it('runs 2-stage worker lifecycle (pending -> grace -> destroy -> completed), circuit breaker & cancellation, plus Admin endpoints', async () => {
    setEnv({ cloud: true, imgbb: true });
    const db = MongoDatabase.getDb();
    const col = db.collection('media_migration_jobs');

    const pubId = uuidv7();
    const publicId = `oomfy/test/worker_${uuidv7()}`;
    const cldUrl = `https://res.cloudinary.com/oomfy/image/upload/v1/${publicId}.png`;
    createdPubIds.push(pubId);
    createdJobPublicIds.push(publicId);

    await MongoPublicationRepository.create({
      id: pubId,
      author: { id: uuidv7(), username: 'worker_u', name: 'W', role: 'member', icon_url: null, banner_url: null },
      type: 'default', content: 'Worker pub', created_at: new Date().toISOString(),
      parent_publication_id: null, root_publication_id: null,
      images: [{ url: cldUrl, source: 'cloudinary', index: 0, cloudinary_public_id: publicId }],
      upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0,
    });

    const jobId = await MongoMediaMigrationRepository.enqueue({
      kind: 'publication_image', entityId: pubId, cloudinaryPublicId: publicId, cloudinaryUrl: cldUrl, sizeBytes: 4096,
    });

    // Simulate ImgBB 429 rate limit -> circuit breaker opens + increments attempts
    vi.spyOn(ImgBBStorageAdapter, 'uploadFromUrl').mockRejectedValueOnce(new ImgBBUploadError('Too Many Requests', { status: 429 }));
    const errCycle = await MediaMigrationWorker.runCycle({ ignoreMinAge: true });
    expect(errCycle.error).toContain('Too Many Requests');
    expect(errCycle.circuit_open_until).toBeTruthy();

    // Circuit breaker pauses next cycle until resetCircuit: true
    const pausedCycle = await MediaMigrationWorker.runCycle({ ignoreMinAge: true });
    expect(pausedCycle.skipped_reason).toBe('circuit_breaker_open');

    // Retry via successful uploadFromUrl -> enters migrated_grace
    vi.spyOn(ImgBBStorageAdapter, 'uploadFromUrl').mockResolvedValueOnce({
      url: 'https://i.ibb.co/worker/final.png',
      delete_url: 'https://ibb.co/del/worker-secret',
      imgbb_id: 'wrk-1',
    });
    const okCycle = await MediaMigrationWorker.runCycle({ ignoreMinAge: true, resetCircuit: true });
    expect(okCycle.migrated_job_id).toBe(jobId);

    let jobDoc = await col.findOne({ cloudinary_public_id: publicId });
    expect(jobDoc?.status).toBe('migrated_grace');
    expect(jobDoc?.cloudinary_delete_after).toBeInstanceOf(Date);

    // Simulate grace period elapsed -> destroy Cloudinary asset -> completed
    await col.updateOne({ cloudinary_public_id: publicId }, { $set: { cloudinary_delete_after: new Date(Date.now() - 1000) } });
    const destroySpy = vi.spyOn(CloudinaryStorageAdapter, 'destroy').mockResolvedValueOnce(true);
    const cleanupCycle = await MediaMigrationWorker.runCycle();
    expect(cleanupCycle.cleaned_job_id).toBe(jobId);
    expect(destroySpy).toHaveBeenCalledWith(publicId);

    jobDoc = await col.findOne({ cloudinary_public_id: publicId });
    expect(jobDoc?.status).toBe('completed');

    // Enqueue a second job to verify Admin API + secret redaction + retry + cancel on delete
    const publicId2 = `oomfy/test/admin_${uuidv7()}`;
    createdJobPublicIds.push(publicId2);
    const job2Id = await MongoMediaMigrationRepository.enqueue({
      kind: 'chat_media', entityId: uuidv7(), cloudinaryPublicId: publicId2,
      cloudinaryUrl: `https://res.cloudinary.com/oomfy/image/upload/v1/${publicId2}.png`, sizeBytes: 1024,
    });
    await col.updateOne({ cloudinary_public_id: publicId2 }, { $set: { status: 'failed', last_error: 'Timeout 429', attempts: 8 } });

    const adminId = uuidv7();
    const adminToken = TokenService.generateAccessToken({
      id: adminId, username: 'admin_h78', email: 'admin@oomfy.test', role: 'admin', sessionId: uuidv7(),
    });
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (payload) => payload);
    const app = new Server(0).app;

    const statsRes = await request(app).get('/admin/media-migration/stats').set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.providers.cloudinary_cloud_name).toBe('oomfy-test-cloud');
    expect(statsRes.body.data.storage.cloudinary_freed_bytes).toBeGreaterThanOrEqual(4096);
    expect(JSON.stringify(statsRes.body)).not.toContain('test-api-secret-xyz');
    expect(JSON.stringify(statsRes.body)).not.toContain('test-api-key-999');

    const jobsRes = await request(app).get('/admin/media-migration/jobs?status=failed').set('Authorization', `Bearer ${adminToken}`);
    expect(jobsRes.status).toBe(200);
    expect(jobsRes.body.data.items.some((j: any) => j.id === job2Id)).toBe(true);
    expect(JSON.stringify(jobsRes.body)).not.toContain('imgbb_delete_url');
    expect(JSON.stringify(jobsRes.body)).not.toContain('worker-secret');

    const retryRes = await request(app).post(`/admin/media-migration/jobs/${job2Id}/retry`).set('Authorization', `Bearer ${adminToken}`);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.status).toBe('pending_migration');

    await col.updateOne({ cloudinary_public_id: publicId2 }, { $set: { status: 'failed', last_error: 'Timeout 429', attempts: 8 } });
    const retryAllRes = await request(app).post('/admin/media-migration/retry-failed').set('Authorization', `Bearer ${adminToken}`);
    expect(retryAllRes.status).toBe(200);
    expect(retryAllRes.body.data.retried).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(retryAllRes.body)).not.toContain('test-api-secret-xyz');

    vi.spyOn(ImgBBStorageAdapter, 'uploadFromUrl').mockResolvedValueOnce({
      url: 'https://i.ibb.co/worker/run-now.png',
      delete_url: 'https://ibb.co/del/run-now-secret',
      imgbb_id: 'rn-1',
    });
    vi.spyOn(CloudinaryStorageAdapter, 'destroy').mockResolvedValueOnce(true);
    const runNowRes = await request(app).post('/admin/media-migration/run-now').set('Authorization', `Bearer ${adminToken}`);
    expect(runNowRes.status).toBe(200);
    expect(runNowRes.body.data).toHaveProperty('migrated_job_id');
    expect(JSON.stringify(runNowRes.body)).not.toContain('test-api-secret-xyz');
    expect(JSON.stringify(runNowRes.body)).not.toContain('run-now-secret');

    // Cancelling/deleting entity marks pending job cancelled
    const publicId3 = `oomfy/test/cancel_${uuidv7()}`;
    createdJobPublicIds.push(publicId3);
    await MongoMediaMigrationRepository.enqueue({
      kind: 'emote', entityId: uuidv7(), cloudinaryPublicId: publicId3,
      cloudinaryUrl: `https://res.cloudinary.com/oomfy/image/upload/v1/${publicId3}.png`, sizeBytes: 512,
    });
    vi.spyOn(CloudinaryStorageAdapter, 'destroy').mockResolvedValue(true);
    await MediaStorageService.delete({ cloudinary_public_id: publicId3 });
    const cancelledDoc = await col.findOne({ cloudinary_public_id: publicId3 });
    expect(cancelledDoc?.status).toBe('cancelled');
  }, 15_000);
});
