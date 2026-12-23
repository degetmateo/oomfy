import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { SECURITY_HEADER_VALUES } from '@oomfy/shared';
import { Server } from '../src/Server.js';
import { toSafeHttpsAssetUrl } from '../src/utils/UrlSecurityHelper.js';

describe('Helmet Security Headers Middleware', () => {
  const server = new Server(5009);

  it('sets all mandatory security headers via helmet and Permissions-Policy on HTTP responses', async () => {
    const res = await request(server.app).get('/health');
    expect(res.status).toBe(200);

    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains; preload');
    expect(res.headers['content-security-policy']).toBe(SECURITY_HEADER_VALUES['Content-Security-Policy']);
    expect(res.headers['content-security-policy']).toContain('upgrade-insecure-requests');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toBe('geolocation=(), microphone=(), camera=(), publickey-credentials-get=(self), publickey-credentials-create=(self)');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
  });

  it('upgrades external http asset URLs to https and rejects unsafe or local URLs', () => {
    expect(toSafeHttpsAssetUrl('http://cdn.example.com/img.png')).toBe('https://cdn.example.com/img.png');
    expect(toSafeHttpsAssetUrl('/img/og.png', 'https://example.com/post/1')).toBe('https://example.com/img/og.png');
    expect(toSafeHttpsAssetUrl('http://localhost:8080/a.png')).toBeNull();
    expect(toSafeHttpsAssetUrl('javascript:alert(1)')).toBeNull();
  });

  it('removes fingerprinting headers and omits obsolete X-XSS-Protection', async () => {
    const res = await request(server.app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['server']).toBeUndefined();
    expect(res.headers['x-xss-protection']).toBeUndefined();
  });

  it('keeps apps/web/public/_headers synchronized with shared security policy', () => {
    const headersPath = path.resolve(process.cwd(), '..', 'web', 'public', '_headers');
    const content = fs.readFileSync(headersPath, 'utf-8');
    for (const [key, value] of Object.entries(SECURITY_HEADER_VALUES)) {
      expect(content).toContain(`${key}: ${value}`);
    }
  });

  it('sets Secure, HttpOnly, and SameSite=None on cookies in production and blocks untrusted origins', async () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = await request(server.app).post('/auth/logout').set('Host', 'api.oomfy.online').set('Origin', 'https://oomfy.online');
      const setCookie = res.headers['set-cookie'];
      const cookieStr = Array.isArray(setCookie) ? setCookie.join(';') : String(setCookie || '');
      expect(cookieStr).toContain('HttpOnly');
      expect(cookieStr).toContain('SameSite=None');
      expect(cookieStr).toContain('Secure');

      const csrfRes = await request(server.app).post('/auth/refresh').set('Origin', 'https://evil.com');
      expect(csrfRes.status).toBe(403);
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });
});
