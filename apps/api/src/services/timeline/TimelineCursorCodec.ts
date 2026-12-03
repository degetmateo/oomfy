import { BadRequestError } from '../../errors/AppError.js';

export type DecodedTimelineCursor =
  | { mode: 'cache'; offset: number }
  | { mode: 'mongo'; score: number; id: string; anchor_ts: number };

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const FIVE_MIN_MS = 5 * 60 * 1000;

export class TimelineCursorCodec {
  public static encodeCache(offset: number): string {
    return Buffer.from(JSON.stringify({ m: 'c', o: offset }), 'utf8').toString('base64url');
  }

  public static encodeMongo(score: number, id: string, anchorTs: number): string {
    return Buffer.from(JSON.stringify({ m: 'm', s: score, i: id, a: anchorTs }), 'utf8').toString('base64url');
  }

  public static decode(raw: string): DecodedTimelineCursor {
    let parsed: any;
    try {
      const json = Buffer.from(raw, 'base64url').toString('utf8');
      parsed = JSON.parse(json);
    } catch {
      throw new BadRequestError('Cursor de paginación inválido.');
    }

    if (parsed?.m === 'c') {
      if (typeof parsed.o !== 'number' || !Number.isInteger(parsed.o) || parsed.o < 0 || parsed.o > 500) {
        throw new BadRequestError('Cursor de paginación inválido.');
      }
      return { mode: 'cache', offset: parsed.o };
    }

    if (parsed?.m === 'm') {
      const now = Date.now();
      const validScore = typeof parsed.s === 'number' && Number.isFinite(parsed.s);
      const validId = typeof parsed.i === 'string' && parsed.i.length > 0 && parsed.i.length <= 64;
      const validAnchor =
        typeof parsed.a === 'number' &&
        Number.isFinite(parsed.a) &&
        parsed.a >= now - SEVEN_DAYS_MS &&
        parsed.a <= now + FIVE_MIN_MS;
      if (!validScore || !validId || !validAnchor) {
        throw new BadRequestError('Cursor de paginación inválido.');
      }
      return { mode: 'mongo', score: parsed.s, id: parsed.i, anchor_ts: parsed.a };
    }

    throw new BadRequestError('Cursor de paginación inválido.');
  }
}
