import crypto from 'crypto';
import type { Request } from 'express';
import {
  IDEMPOTENCY_ERROR_CODES,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_KEY_PATTERN,
} from '@oomfy/shared';
import { BadRequestError } from '../errors/AppError.js';

const STRIPPED_KEYS = new Set(['cf-turnstile-response', 'turnstile_token']);

interface IndexedFile {
  field: string;
  file: Express.Multer.File;
}

export class IdempotencyHashHelper {
  public static extractAndValidateKey(rawHeader: string | undefined): string | null {
    if (!rawHeader) return null;
    const trimmed = rawHeader.trim();
    if (!trimmed) return null;
    if (trimmed.length > IDEMPOTENCY_KEY_MAX_LENGTH || !IDEMPOTENCY_KEY_PATTERN.test(trimmed)) {
      throw new BadRequestError(
        'Header Idempotency-Key inválido.',
        IDEMPOTENCY_ERROR_CODES.INVALID_IDEMPOTENCY_KEY
      );
    }
    return trimmed;
  }

  public static canonicalize(value: unknown): unknown {
    if (value === null || typeof value !== 'object') return value;
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map((item) => this.canonicalize(item));
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (STRIPPED_KEYS.has(key)) continue;
      const entry = record[key];
      if (entry === undefined) continue;
      sorted[key] = this.canonicalize(entry);
    }
    return sorted;
  }

  public static collectFiles(req: Request): IndexedFile[] {
    const collected: IndexedFile[] = [];
    if (req.file) {
      collected.push({ field: req.file.fieldname || 'file', file: req.file });
    }
    const rawFiles = req.files;
    if (Array.isArray(rawFiles)) {
      for (const file of rawFiles) {
        collected.push({ field: file.fieldname || 'files', file });
      }
    } else if (rawFiles && typeof rawFiles === 'object') {
      const fields = Object.keys(rawFiles).sort();
      for (const field of fields) {
        const list = rawFiles[field];
        if (!Array.isArray(list)) continue;
        for (const file of list) {
          collected.push({ field, file });
        }
      }
    }
    return collected.sort((a, b) => a.field.localeCompare(b.field));
  }

  public static computeRequestHash(scope: string, req: Request): string {
    const hash = crypto.createHash('sha256');
    const payload = this.canonicalize({
      scope,
      params: req.params ?? {},
      body: req.body ?? {},
    });
    hash.update(JSON.stringify(payload));
    for (const { field, file } of this.collectFiles(req)) {
      const bufferDigest = file.buffer
        ? crypto.createHash('sha256').update(file.buffer).digest('hex')
        : '';
      hash.update(`|${field}:${file.originalname}:${file.mimetype}:${file.size}:${bufferDigest}`);
    }
    return hash.digest('hex');
  }
}
