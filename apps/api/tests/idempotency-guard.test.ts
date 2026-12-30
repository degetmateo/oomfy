import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import type { Request, Response, NextFunction } from 'express';
import { UUID } from 'mongodb';
import {
  IDEMPOTENCY_ERROR_CODES,
  IDEMPOTENCY_HEADER,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_REPLAYED_HEADER,
} from '@oomfy/shared';
import { IdempotencyGuard } from '../src/middlewares/IdempotencyGuard.js';
import { IdempotencyHashHelper } from '../src/utils/IdempotencyHashHelper.js';
import { MongoIdempotencyRepository } from '../src/infrastructure/repositories/mongo/MongoIdempotencyRepository.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { AppError } from '../src/errors/AppError.js';

const USER_ID = '019e6d84-f119-7088-8e10-5d287b499001';

function createMockReq(overrides: {
  key?: string;
  userId?: string;
  params?: Record<string, string>;
  body?: Record<string, unknown>;
  files?: Express.Multer.File[];
} = {}): Request {
  const headerMap = new Map<string, string>();
  if (overrides.key !== undefined) {
    headerMap.set(IDEMPOTENCY_HEADER.toLowerCase(), overrides.key);
  }
  return {
    header: (name: string) => headerMap.get(name.toLowerCase()),
    user: overrides.userId === '' ? undefined : { id: overrides.userId ?? USER_ID },
    params: overrides.params ?? {},
    body: overrides.body ?? {},
    files: overrides.files,
  } as unknown as Request;
}

function createMockRes() {
  const emitter = new EventEmitter();
  const headers = new Map<string, string>();
  const jsonSpy = vi.fn();
  const res = Object.assign(emitter, {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader: vi.fn((k: string, v: string) => {
      headers.set(k.toLowerCase(), v);
    }),
    getHeader: (k: string) => headers.get(k.toLowerCase()),
    status: vi.fn(function (this: Response, code: number) {
      res.statusCode = code;
      return this;
    }),
    json: jsonSpy,
  }) as unknown as Response & { getHeader: (k: string) => string | undefined };
  return { res, jsonSpy, headers };
}

describe('IdempotencyGuard & IdempotencyHashHelper', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('passes through when Idempotency-Key header is omitted', () => {
    const middleware = IdempotencyGuard.protect({ scope: 'test:create' });
    const req = createMockReq();
    const { res } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;
    const claimSpy = vi.spyOn(MongoIdempotencyRepository, 'claim');

    middleware(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(claimSpy).not.toHaveBeenCalled();
  });

  it('rejects invalid charset or oversized Idempotency-Key with 400 INVALID_IDEMPOTENCY_KEY', () => {
    const middleware = IdempotencyGuard.protect({ scope: 'test:create' });
    for (const badKey of ['bad key with spaces', 'bad;key', 'a'.repeat(IDEMPOTENCY_KEY_MAX_LENGTH + 1)]) {
      const req = createMockReq({ key: badKey });
      const { res } = createMockRes();
      const next = vi.fn() as unknown as NextFunction;
      middleware(req, res, next);
      expect(next).toHaveBeenCalledWith(expect.any(AppError));
      const err = (next as ReturnType<typeof vi.fn>).mock.calls[0][0] as AppError;
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe(IDEMPOTENCY_ERROR_CODES.INVALID_IDEMPOTENCY_KEY);
    }
  });

  it('claims key, persists 2xx response before sending json, and sets Idempotency-Key header', async () => {
    const claimSpy = vi.spyOn(MongoIdempotencyRepository, 'claim').mockResolvedValue({ status: 'claimed' });
    const completeSpy = vi.spyOn(MongoIdempotencyRepository, 'complete').mockResolvedValue();
    const middleware = IdempotencyGuard.protect({ scope: 'publications:create' });
    const req = createMockReq({ key: 'pub-123', body: { content: 'hola' } });
    const { res, jsonSpy, headers } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);
    await vi.waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    expect(claimSpy).toHaveBeenCalledTimes(1);

    const payload = { success: true, data: { id: 'p1' } };
    res.status(201).json(payload);
    await vi.waitFor(() => expect(jsonSpy).toHaveBeenCalledWith(payload));
    expect(completeSpy).toHaveBeenCalledWith('pub-123', USER_ID, 201, payload);
    expect(headers.get(IDEMPOTENCY_HEADER.toLowerCase())).toBe('pub-123');
  });

  it('replays cached response with Idempotency-Replayed header without calling next()', async () => {
    const cached = { success: true, data: { id: 'p-cached' } };
    vi.spyOn(MongoIdempotencyRepository, 'claim').mockResolvedValue({
      status: 'replay',
      statusCode: 201,
      response: cached,
    });
    const middleware = IdempotencyGuard.protect({ scope: 'publications:create' });
    const req = createMockReq({ key: 'pub-replay', body: { content: 'hola' } });
    const { res, jsonSpy, headers } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);
    await vi.waitFor(() => expect(jsonSpy).toHaveBeenCalledWith(cached));
    expect(res.statusCode).toBe(201);
    expect(headers.get(IDEMPOTENCY_HEADER.toLowerCase())).toBe('pub-replay');
    expect(headers.get(IDEMPOTENCY_REPLAYED_HEADER.toLowerCase())).toBe('true');
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 409 IDEMPOTENCY_CONFLICT with Retry-After when request is in_progress', async () => {
    vi.spyOn(MongoIdempotencyRepository, 'claim').mockResolvedValue({ status: 'in_progress' });
    const middleware = IdempotencyGuard.protect({ scope: 'publications:create' });
    const req = createMockReq({ key: 'pub-flight' });
    const { res, headers } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);
    await vi.waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    const err = (next as ReturnType<typeof vi.fn>).mock.calls[0][0] as AppError;
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe(IDEMPOTENCY_ERROR_CODES.IDEMPOTENCY_CONFLICT);
    expect(headers.get('retry-after')).toBe('2');
    expect(headers.get(IDEMPOTENCY_HEADER.toLowerCase())).toBe('pub-flight');
  });

  it('returns 422 IDEMPOTENCY_KEY_REUSED on payload or scope mismatch', async () => {
    vi.spyOn(MongoIdempotencyRepository, 'claim').mockResolvedValue({ status: 'mismatch' });
    const middleware = IdempotencyGuard.protect({ scope: 'publications:create' });
    const req = createMockReq({ key: 'pub-reused' });
    const { res } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);
    await vi.waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    const err = (next as ReturnType<typeof vi.fn>).mock.calls[0][0] as AppError;
    expect(err.statusCode).toBe(422);
    expect(err.code).toBe(IDEMPOTENCY_ERROR_CODES.IDEMPOTENCY_KEY_REUSED);
  });

  it('releases claimed lock when handler returns 4xx or 5xx', async () => {
    vi.spyOn(MongoIdempotencyRepository, 'claim').mockResolvedValue({ status: 'claimed' });
    const completeSpy = vi.spyOn(MongoIdempotencyRepository, 'complete').mockResolvedValue();
    const releaseSpy = vi.spyOn(MongoIdempotencyRepository, 'release').mockResolvedValue();
    const middleware = IdempotencyGuard.protect({ scope: 'reports:create' });
    const req = createMockReq({ key: 'rep-err' });
    const { res, jsonSpy } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);
    await vi.waitFor(() => expect(next).toHaveBeenCalledTimes(1));

    res.status(500).json({ success: false, message: 'boom' });
    await vi.waitFor(() => expect(jsonSpy).toHaveBeenCalledTimes(1));
    expect(releaseSpy).toHaveBeenCalledWith('rep-err', USER_ID);
    expect(completeSpy).not.toHaveBeenCalled();
  });

  it('hashes requests deterministically while ignoring volatile anti-bot fields and differentiating scope/files', () => {
    const reqA = createMockReq({
      body: { b: 2, a: 1, 'cf-turnstile-response': 'tok-1', turnstile_token: 'legacy-1' },
    });
    const reqB = createMockReq({
      body: { a: 1, b: 2, 'cf-turnstile-response': 'tok-2' },
    });
    const hashA = IdempotencyHashHelper.computeRequestHash('publications:create', reqA);
    const hashB = IdempotencyHashHelper.computeRequestHash('publications:create', reqB);
    const hashOtherScope = IdempotencyHashHelper.computeRequestHash('reports:create', reqA);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashOtherScope);

    const fileA = { fieldname: 'images', originalname: 'a.png', mimetype: 'image/png', size: 1, buffer: Buffer.from([1]) } as Express.Multer.File;
    const fileB = { fieldname: 'images', originalname: 'a.png', mimetype: 'image/png', size: 1, buffer: Buffer.from([2]) } as Express.Multer.File;
    expect(IdempotencyHashHelper.computeRequestHash('publications:create', createMockReq({ files: [fileA] }))).not.toBe(
      IdempotencyHashHelper.computeRequestHash('publications:create', createMockReq({ files: [fileB] }))
    );
  });

  it('stores and queries user_id as BSON UUID subtype 4 in MongoIdempotencyRepository', async () => {
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true });
    const updateOne = vi.fn().mockResolvedValue({ acknowledged: true });
    const deleteOne = vi.fn().mockResolvedValue({ acknowledged: true });
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({
      collection: () => ({ insertOne, updateOne, deleteOne, findOne: vi.fn() }),
    } as unknown as ReturnType<typeof MongoDatabase.getDb>);

    await MongoIdempotencyRepository.claim({
      key: 'k-uuid',
      userId: USER_ID,
      scope: 'test:uuid',
      requestHash: 'hash',
    });
    await MongoIdempotencyRepository.complete('k-uuid', USER_ID, 201, { ok: true });
    await MongoIdempotencyRepository.release('k-uuid', USER_ID);

    expect(insertOne.mock.calls[0][0].user_id).toBeInstanceOf(UUID);
    expect(updateOne.mock.calls[0][0].user_id).toBeInstanceOf(UUID);
    expect(deleteOne.mock.calls[0][0].user_id).toBeInstanceOf(UUID);
  });
});
