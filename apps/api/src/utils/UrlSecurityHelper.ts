import dns from 'dns/promises';
import net from 'net';

export const SAFE_DIRECT_VIDEO_MIME_TYPES = new Map<string, string>([
  ['video/mp4', 'video/mp4'],
  ['video/webm', 'video/webm'],
  ['video/ogg', 'video/ogg'],
  ['video/quicktime', 'video/quicktime'],
  ['video/x-m4v', 'video/mp4'],
]);

export const MAX_DIRECT_VIDEO_BYTES = 500 * 1024 * 1024;

export type PublicPreviewResource =
  | { kind: 'html'; html: string; finalUrl: string }
  | { kind: 'video'; finalUrl: string; mimeType: string };

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean.startsWith('::ffff:')) {
    const v4 = clean.slice(7);
    if (net.isIPv4(v4)) return isPrivateIpv4(v4);
    const hexParts = v4.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        return isPrivateIpv4(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
      }
    }
    return true;
  }
  if (net.isIPv4(clean)) return isPrivateIpv4(clean);
  if (!net.isIPv6(clean)) return true;
  return clean === '::' || clean === '::1' || /^(0:|fc|fd|fe[89ab]|ff|2001:0?db8:)/.test(clean);
}

function parseNonLocalHttpUrl(rawUrl?: string | null, baseUrl?: string): { parsed: URL; host: string } | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim(), baseUrl);
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password) return null;
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    return net.isIP(host) && isPrivateOrReservedIp(host) ? null : { parsed, host };
  } catch { return null; }
}

export function isHttpUrl(rawUrl: string): boolean {
  try { const p = new URL(rawUrl); return p.protocol === 'https:' || p.protocol === 'http:'; } catch { return false; }
}

export function toSafeHttpsAssetUrl(rawUrl?: string | null, baseUrl?: string): string | null {
  const res = parseNonLocalHttpUrl(rawUrl, baseUrl);
  if (!res) return null;
  res.parsed.protocol = 'https:';
  return res.parsed.toString();
}

export function sanitizeDirectVideoHttpsUrl(rawUrl?: string | null): string | undefined {
  const res = parseNonLocalHttpUrl(rawUrl);
  if (!res || res.parsed.protocol !== 'https:') return undefined;
  return res.parsed.toString();
}

export function normalizeSafeVideoMimeType(rawContentType?: string | null): string | undefined {
  if (!rawContentType || typeof rawContentType !== 'string') return undefined;
  const mime = rawContentType.split(';')[0].trim().toLowerCase();
  return SAFE_DIRECT_VIDEO_MIME_TYPES.get(mime);
}

function isWithinVideoSizeLimit(res: Response): boolean {
  const rawLen = res.headers.get('content-length');
  if (!rawLen) return true;
  const len = Number(rawLen);
  return !Number.isFinite(len) || len <= MAX_DIRECT_VIDEO_BYTES;
}

export async function isSafePublicHttpUrl(rawUrl: string): Promise<URL | null> {
  const res = parseNonLocalHttpUrl(rawUrl);
  if (!res) return null;
  if (net.isIP(res.host)) return res.parsed;
  try {
    const records = await dns.lookup(res.host, { all: true });
    return records.length && !records.some((r) => isPrivateOrReservedIp(r.address)) ? res.parsed : null;
  } catch { return null; }
}

export async function safeProbeDirectVideo(rawUrl: string): Promise<{ finalUrl: string; mimeType: string } | null> {
  let current = rawUrl;
  for (let hop = 0; hop < 3; hop++) {
    const valid = await isSafePublicHttpUrl(current);
    if (!valid) return null;

    let res = await fetch(valid.toString(), {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(3500),
      headers: { 'User-Agent': 'oomfy-bot/1.0 (+https://oomfy.online)' },
    });

    if (res.status === 400 || res.status === 403 || res.status === 405 || res.status === 501) {
      await res.body?.cancel?.().catch(() => {});
      res = await fetch(valid.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(3500),
        headers: {
          'User-Agent': 'oomfy-bot/1.0 (+https://oomfy.online)',
          Range: 'bytes=0-0',
        },
      });
    }

    if (res.status >= 300 && res.status < 400) {
      const nextLoc = res.headers.get('location');
      await res.body?.cancel?.().catch(() => {});
      if (!nextLoc) return null;
      current = new URL(nextLoc, valid).toString();
      continue;
    }

    const mimeType = normalizeSafeVideoMimeType(res.headers.get('content-type'));
    const sizeOk = isWithinVideoSizeLimit(res);
    const ok = res.ok;
    await res.body?.cancel?.().catch(() => {});

    if (!ok || valid.protocol !== 'https:' || !mimeType || !sizeOk) return null;
    return { finalUrl: valid.toString(), mimeType };
  }
  return null;
}

export async function safeFetchPublicPreviewResource(rawUrl: string): Promise<PublicPreviewResource | null> {
  let current = rawUrl;
  for (let hop = 0; hop < 3; hop++) {
    const valid = await isSafePublicHttpUrl(current);
    if (!valid) return null;
    const res = await fetch(valid.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(3500),
      headers: { 'User-Agent': 'oomfy-bot/1.0 (+https://oomfy.online)' },
    });
    if (res.status >= 300 && res.status < 400) {
      const nextLoc = res.headers.get('location');
      await res.body?.cancel?.().catch(() => {});
      if (!nextLoc) return null;
      current = new URL(nextLoc, valid).toString();
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      return null;
    }
    const contentType = res.headers.get('content-type') || '';
    const videoMime = normalizeSafeVideoMimeType(contentType);
    if (videoMime) {
      const sizeOk = isWithinVideoSizeLimit(res);
      await res.body?.cancel?.().catch(() => {});
      if (valid.protocol !== 'https:' || !sizeOk) return null;
      return { kind: 'video', finalUrl: valid.toString(), mimeType: videoMime };
    }
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      await res.body?.cancel?.().catch(() => {});
      return null;
    }
    return { kind: 'html', html: (await res.text()).slice(0, 512 * 1024), finalUrl: valid.toString() };
  }
  return null;
}

export async function safeFetchPublicHtml(rawUrl: string): Promise<string | null> {
  const res = await safeFetchPublicPreviewResource(rawUrl);
  return res?.kind === 'html' ? res.html : null;
}
