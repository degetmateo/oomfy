import { describe, it, expect } from 'vitest';
import { ClientInfoParser } from '../src/infrastructure/adapters/ClientInfoParser.js';

describe('ClientInfoParser Unit Tests', () => {
  it('ignores spoofable raw x-forwarded-for headers and uses Express trusted req.ip or socket', () => {
    const spoofedReq = {
      headers: { 'x-forwarded-for': '203.0.113.195, 70.41.3.18' },
      socket: { remoteAddress: '::ffff:198.51.100.44' },
    } as any;
    expect(ClientInfoParser.extractClientIp(spoofedReq)).toBe('198.51.100.44');

    const trustedProxyReq = {
      headers: {},
      ip: '203.0.113.195',
      socket: { remoteAddress: '10.0.0.2' },
    } as any;
    expect(ClientInfoParser.extractClientIp(trustedProxyReq)).toBe('203.0.113.195');
  });

  it('normalizes IPv6 loopback to 127.0.0.1', () => {
    const fakeReq = { headers: {}, socket: { remoteAddress: '::1' }, ip: '::1' } as any;
    expect(ClientInfoParser.extractClientIp(fakeReq)).toBe('127.0.0.1');
  });

  it('parses Android and Chrome user agents', () => {
    const ua = 'Mozilla/5.0 (Linux; Android 13; SM-S908B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Mobile Safari/537.36';
    expect(ClientInfoParser.parseDevicePlatform(ua)).toBe('Android • Chrome');
  });

  it('parses iOS and Safari user agents', () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1';
    expect(ClientInfoParser.parseDevicePlatform(ua)).toBe('iOS • Safari');
  });

  it('parses Windows and Edge user agents', () => {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0';
    expect(ClientInfoParser.parseDevicePlatform(ua)).toBe('Windows 10/11 • Edge');
  });

  it('detects Brave via Sec-CH-UA and appends (PWA) in standalone mode within 64 chars', () => {
    const ua = 'Mozilla/5.0 (Linux; Android 15; Redmi Note 11S) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    const secChUa = '"Brave";v="131", "Chromium";v="131", "Not_A Brand";v="24"';
    const label = ClientInfoParser.parseDevicePlatform(ua, 'standalone', secChUa);
    expect(label).toBe('Android • Brave (PWA)');
    expect(label.length).toBeLessThanOrEqual(64);
  });
});
