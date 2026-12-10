import { Environment } from './Environment.js';

function isValidIpv4Parts(parts: number[]): boolean {
  return parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
}

export function isPrivateLanHost(host: string): boolean {
  if (/^[a-z0-9-]+\.local$/i.test(host)) return true;
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  const parts = host.split('.').map(Number);
  if (!isValidIpv4Parts(parts)) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

export function isOriginAllowed(origin?: string): boolean {
  if (!origin) return true;
  if (Environment.ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const isProdOrigin = parsed.protocol === 'https:' && (host === 'oomfy.online' || host.endsWith('.oomfy.online'));
    if (isProdOrigin) return true;
    const isHttpOrHttps = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    if (!Environment.isProduction() && isHttpOrHttps && (host === 'localhost' || host === '127.0.0.1' || isPrivateLanHost(host))) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function corsOriginHandler(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void): void {
  callback(null, isOriginAllowed(origin));
}
