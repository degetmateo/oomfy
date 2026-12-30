import type { Request, Response, NextFunction, RequestHandler } from 'express';
import {
  IDEMPOTENCY_ERROR_CODES,
  IDEMPOTENCY_HEADER,
  IDEMPOTENCY_REPLAYED_HEADER,
} from '@oomfy/shared';
import { AppError } from '../errors/AppError.js';
import { MongoIdempotencyRepository } from '../infrastructure/repositories/mongo/MongoIdempotencyRepository.js';
import { IdempotencyHashHelper } from '../utils/IdempotencyHashHelper.js';

const MAX_CACHED_RESPONSE_BYTES = 512 * 1024;

export interface IdempotencyProtectOptions {
  scope: string;
  ttlMs?: number;
}

function serializedByteLength(body: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(body), 'utf8');
  } catch {
    return MAX_CACHED_RESPONSE_BYTES + 1;
  }
}

export class IdempotencyGuard {
  public static protect(options: IdempotencyProtectOptions): RequestHandler {
    return (req: Request, res: Response, next: NextFunction): void => {
      let key: string | null;
      try {
        key = IdempotencyHashHelper.extractAndValidateKey(req.header(IDEMPOTENCY_HEADER));
      } catch (err) {
        next(err);
        return;
      }

      const userId = req.user?.id;
      if (!key || !userId) {
        next();
        return;
      }

      const requestHash = IdempotencyHashHelper.computeRequestHash(options.scope, req);

      void MongoIdempotencyRepository.claim<unknown>({
        key,
        userId,
        scope: options.scope,
        requestHash,
        ttlMs: options.ttlMs,
      })
        .then((claim) => {
          if (claim.status === 'replay') {
            res.setHeader(IDEMPOTENCY_HEADER, key);
            res.setHeader(IDEMPOTENCY_REPLAYED_HEADER, 'true');
            res.status(claim.statusCode).json(claim.response);
            return;
          }
          if (claim.status === 'in_progress') {
            res.setHeader('Retry-After', '2');
            res.setHeader(IDEMPOTENCY_HEADER, key);
            next(
              new AppError(
                'Esta solicitud ya se está procesando. Intenta nuevamente en unos segundos.',
                409,
                IDEMPOTENCY_ERROR_CODES.IDEMPOTENCY_CONFLICT
              )
            );
            return;
          }
          if (claim.status === 'mismatch') {
            next(
              new AppError(
                'La clave de idempotencia ya fue usada con otro contenido.',
                422,
                IDEMPOTENCY_ERROR_CODES.IDEMPOTENCY_KEY_REUSED
              )
            );
            return;
          }

          let settled = false;
          const originalJson = res.json.bind(res);

          res.json = ((body: unknown): Response => {
            if (settled) {
              return originalJson(body);
            }
            settled = true;
            const statusCode = res.statusCode || 200;

            const finalize =
              statusCode >= 200 && statusCode < 300
                ? serializedByteLength(body) <= MAX_CACHED_RESPONSE_BYTES
                  ? MongoIdempotencyRepository.complete(key, userId, statusCode, body)
                  : MongoIdempotencyRepository.release(key, userId)
                : statusCode >= 400
                  ? MongoIdempotencyRepository.release(key, userId)
                  : Promise.resolve();

            void finalize
              .catch(() => {})
              .finally(() => {
                if (statusCode >= 200 && statusCode < 300 && !res.headersSent) {
                  res.setHeader(IDEMPOTENCY_HEADER, key);
                }
                originalJson(body);
              });

            return res;
          }) as Response['json'];

          res.once('close', () => {
            if (!settled && !res.writableEnded) {
              void MongoIdempotencyRepository.release(key, userId).catch(() => {});
            }
          });

          next();
        })
        .catch((err) => {
          next(err);
        });
    };
  }
}
