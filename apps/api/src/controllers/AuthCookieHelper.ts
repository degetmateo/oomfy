import { CookieOptions, Request, Response } from 'express';
import { AUTH_ERROR_CODES } from '@oomfy/shared';
import { Environment } from '../config/Environment.js';
import { isOriginAllowed } from '../config/CorsPolicy.js';
import { ForbiddenError } from '../errors/AppError.js';

const FOUR_HUNDRED_DAYS_MS = 400 * 24 * 60 * 60 * 1000;
type PartitionedCookieOptions = CookieOptions & { partitioned?: boolean };

function isOomfyHost(host: string): boolean {
  const clean = host.split(':')[0].trim().toLowerCase();
  return clean === 'oomfy.online' || clean.endsWith('.oomfy.online');
}

function parseCookieHeader(rawHeader: unknown, targetName: string): string[] {
  if (typeof rawHeader !== 'string' || !rawHeader) return [];
  const results: string[] = [];
  for (const part of rawHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1 || part.slice(0, eq).trim() !== targetName) continue;
    try {
      const val = decodeURIComponent(part.slice(eq + 1).trim());
      if (val && !results.includes(val)) results.push(val);
    } catch {}
  }
  return results;
}

export class AuthCookieHelper {
  public static getCookieName(): string {
    return Environment.isProduction() ? '__Secure-refresh_token' : 'refresh_token';
  }

  public static isSameSiteOomfy(req?: Request): boolean {
    const rawOrigin = req?.headers?.origin || req?.headers?.referer;
    if (typeof rawOrigin === 'string' && rawOrigin) {
      try {
        return isOomfyHost(new URL(rawOrigin).hostname);
      } catch {
        return false;
      }
    }
    const host = req?.headers?.host || req?.hostname || '';
    return typeof host === 'string' && host ? isOomfyHost(host) : true;
  }

  public static getOptions(req?: Request): PartitionedCookieOptions {
    if (!Environment.isProduction()) {
      return { httpOnly: true, secure: false, sameSite: 'lax', path: '/' };
    }
    if (this.isSameSiteOomfy(req)) {
      return { httpOnly: true, secure: true, sameSite: 'lax', path: '/', domain: '.oomfy.online' };
    }
    return { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: '/' };
  }

  public static setRefreshCookie(res: Response, token: string, req?: Request): void {
    const name = this.getCookieName();
    const opts = this.getOptions(req);
    res.cookie(name, token, { ...opts, maxAge: FOUR_HUNDRED_DAYS_MS });
    if (Environment.isProduction() && req?.cookies?.refresh_token) {
      res.clearCookie('refresh_token', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', domain: '.oomfy.online' });
      res.clearCookie('refresh_token', { httpOnly: true, secure: true, sameSite: 'none', path: '/' });
    }
  }

  public static clearRefreshCookie(res: Response, req?: Request): void {
    const name = this.getCookieName();
    res.clearCookie(name, this.getOptions(req));
    if (Environment.isProduction()) {
      res.clearCookie(name, { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path: '/' });
      res.clearCookie('refresh_token', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', domain: '.oomfy.online' });
      res.clearCookie('refresh_token', { httpOnly: true, secure: true, sameSite: 'none', path: '/' });
    }
  }

  public static extractRefreshCandidates(req: Request): string[] {
    const candidates: string[] = [];
    const add = (val?: unknown) => {
      if (typeof val === 'string' && val.trim() && !candidates.includes(val.trim())) candidates.push(val.trim());
    };
    add(req.cookies?.['__Secure-refresh_token']);
    add(req.cookies?.refresh_token);
    for (const val of parseCookieHeader(req.headers.cookie, '__Secure-refresh_token')) add(val);
    for (const val of parseCookieHeader(req.headers.cookie, 'refresh_token')) add(val);
    add(req.body?.refreshToken);
    return candidates;
  }

  public static assertAllowedCookieOrigin(req: Request): void {
    const origin = req.headers.origin;
    if (origin && !isOriginAllowed(origin)) {
      throw new ForbiddenError('Origen no autorizado para gestionar sesión.', AUTH_ERROR_CODES.ORIGIN_FORBIDDEN);
    }
    if (!origin && req.headers.referer) {
      try {
        const refOrigin = new URL(req.headers.referer).origin;
        if (!isOriginAllowed(refOrigin)) {
          throw new ForbiddenError('Origen no autorizado para gestionar sesión.', AUTH_ERROR_CODES.ORIGIN_FORBIDDEN);
        }
      } catch (err) {
        if (err instanceof ForbiddenError) throw err;
      }
    }
  }
}
