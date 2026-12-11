import { RADIO_PLAYLIST_IMPORT_MAX } from '../../infrastructure/radio/RadioStatePort.js';
import { toSafeHttpsAssetUrl } from '../../utils/UrlSecurityHelper.js';

export interface ResolvedPlaylistVideo {
  trackId: string;
  title: string;
  authorName?: string;
  thumbnailUrl: string;
  durationMs: number;
}

const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{10,128}$/;
const IGNORED_PLAYLIST_IDS = new Set(['WL', 'LL', 'LM']);
const UNAVAILABLE_TITLE_RE = /^\[(private|deleted)\s+video\]$/i;

export function extractYouTubePlaylistId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    const isYouTubeHost =
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be' ||
      host === 'www.youtu.be';
    if (!isYouTubeHost) return null;

    const candidate = u.searchParams.get('list')?.trim() || '';
    if (!candidate) return null;
    const upper = candidate.toUpperCase();
    if (IGNORED_PLAYLIST_IDS.has(upper) || upper.startsWith('RD')) return null;
    return YOUTUBE_PLAYLIST_ID_RE.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export function parseDurationTextToMs(raw: string | undefined | null): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!/^\d+(?::\d{1,2}){1,2}$/.test(trimmed)) return 0;
  const parts = trimmed.split(':').map((part) => Number(part));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  let seconds = 0;
  for (const part of parts) {
    seconds = seconds * 60 + part;
  }
  return Math.max(0, Math.round(seconds * 1000));
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function isUnavailableTitle(title: string): boolean {
  const clean = title.trim();
  if (!clean) return true;
  if (UNAVAILABLE_TITLE_RE.test(clean)) return true;
  return clean === '[Video privado]' || clean === '[Video eliminado]';
}

function extractYtInitialData(html: string): unknown {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = '];
  for (const marker of markers) {
    const markerIdx = html.indexOf(marker);
    if (markerIdx === -1) continue;
    const startIdx = html.indexOf('{', markerIdx + marker.length);
    if (startIdx === -1) continue;

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = startIdx; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(startIdx, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

function readText(node: any): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (typeof node.content === 'string') return node.content;
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) {
    return node.runs.map((r: any) => (typeof r?.text === 'string' ? r.text : '')).join('');
  }
  return '';
}

function extractLockupVideo(lockup: any): ResolvedPlaylistVideo | null {
  if (!lockup || typeof lockup !== 'object') return null;
  if (lockup.contentType && lockup.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return null;
  const trackId = typeof lockup.contentId === 'string' ? lockup.contentId.trim() : '';
  if (!YOUTUBE_VIDEO_ID_RE.test(trackId)) return null;

  const meta = lockup.metadata?.lockupMetadataViewModel;
  const title = readText(meta?.title).trim();
  if (isUnavailableTitle(title)) return null;

  const authorName =
    readText(
      meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text
    ).trim() || undefined;

  let durationMs = 0;
  const overlays = lockup.contentImage?.thumbnailViewModel?.overlays;
  if (Array.isArray(overlays)) {
    for (const overlay of overlays) {
      const badges = overlay?.thumbnailBottomOverlayViewModel?.badges;
      if (Array.isArray(badges)) {
        for (const badge of badges) {
          const ms = parseDurationTextToMs(badge?.thumbnailBadgeViewModel?.text);
          if (ms > 0) {
            durationMs = ms;
            break;
          }
        }
      }
      if (durationMs > 0) break;
    }
  }

  const rawThumb = lockup.contentImage?.thumbnailViewModel?.image?.sources?.at?.(-1)?.url;
  const safeThumb = toSafeHttpsAssetUrl(rawThumb);

  return {
    trackId,
    title,
    authorName,
    thumbnailUrl: safeThumb || `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg`,
    durationMs,
  };
}

function extractClassicPlaylistVideo(renderer: any): ResolvedPlaylistVideo | null {
  if (!renderer || typeof renderer !== 'object') return null;
  if (renderer.isPlayable === false) return null;
  const trackId = typeof renderer.videoId === 'string' ? renderer.videoId.trim() : '';
  if (!YOUTUBE_VIDEO_ID_RE.test(trackId)) return null;

  const title = readText(renderer.title).trim();
  if (isUnavailableTitle(title)) return null;

  const authorName = readText(renderer.shortBylineText).trim() || undefined;
  const lenSec = Number(renderer.lengthSeconds);
  const durationMs =
    Number.isFinite(lenSec) && lenSec > 0
      ? Math.round(lenSec * 1000)
      : parseDurationTextToMs(readText(renderer.lengthText));

  const rawThumb = renderer.thumbnail?.thumbnails?.at?.(-1)?.url;
  const safeThumb = toSafeHttpsAssetUrl(rawThumb);

  return {
    trackId,
    title,
    authorName,
    thumbnailUrl: safeThumb || `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg`,
    durationMs,
  };
}

export function parseYouTubePlaylistHtml(html: string): ResolvedPlaylistVideo[] {
  const data = extractYtInitialData(html);
  if (!data || typeof data !== 'object') return [];

  const results: ResolvedPlaylistVideo[] = [];
  const seenIds = new Set<string>();
  const visited = new Set<object>();
  const stack: unknown[] = [data];

  const pushVideo = (video: ResolvedPlaylistVideo | null) => {
    if (!video || seenIds.has(video.trackId)) return;
    seenIds.add(video.trackId);
    results.push(video);
  };

  while (stack.length > 0 && results.length < RADIO_PLAYLIST_IMPORT_MAX) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (visited.has(current)) continue;
    visited.add(current);

    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i--) {
        stack.push(current[i]);
      }
      continue;
    }

    const record = current as Record<string, unknown>;
    if (record.lockupViewModel) {
      pushVideo(extractLockupVideo(record.lockupViewModel));
      continue;
    }
    if (record.playlistVideoRenderer) {
      pushVideo(extractClassicPlaylistVideo(record.playlistVideoRenderer));
      continue;
    }

    const values = Object.values(record);
    for (let i = values.length - 1; i >= 0; i--) {
      const val = values[i];
      if (val && typeof val === 'object') stack.push(val);
    }
  }

  return results;
}

export function parseYouTubePlaylistXml(xml: string): ResolvedPlaylistVideo[] {
  const results: ResolvedPlaylistVideo[] = [];
  const seenIds = new Set<string>();
  const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;

  for (const match of xml.matchAll(entryRe)) {
    if (results.length >= RADIO_PLAYLIST_IMPORT_MAX) break;
    const block = match[1];
    const videoId = block.match(/<yt:videoId>\s*([a-zA-Z0-9_-]{11})\s*<\/yt:videoId>/i)?.[1];
    if (!videoId || seenIds.has(videoId)) continue;

    const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '';
    const title = decodeXmlEntities(rawTitle).trim();
    if (isUnavailableTitle(title)) continue;

    const rawAuthor = block.match(/<author>\s*<name>([\s\S]*?)<\/name>/i)?.[1];
    const authorName = rawAuthor ? decodeXmlEntities(rawAuthor).trim() || undefined : undefined;
    const rawThumb = block.match(/<media:thumbnail[^>]*\burl="([^"]+)"/i)?.[1];
    const safeThumb = rawThumb ? toSafeHttpsAssetUrl(decodeXmlEntities(rawThumb)) : undefined;

    seenIds.add(videoId);
    results.push({
      trackId: videoId,
      title,
      authorName,
      thumbnailUrl: safeThumb || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationMs: 0,
    });
  }

  return results;
}

export class YouTubePlaylistResolver {
  public static async fetchPlaylistTracks(playlistId: string): Promise<ResolvedPlaylistVideo[]> {
    if (!YOUTUBE_PLAYLIST_ID_RE.test(playlistId)) return [];

    try {
      const res = await fetch(
        `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}&hl=en`,
        {
          signal: AbortSignal.timeout(6000),
          headers: {
            Cookie: 'SOCS=CAI',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        }
      );
      if (res.ok) {
        const html = await res.text();
        const videos = parseYouTubePlaylistHtml(html);
        if (videos.length > 0) return videos;
      }
    } catch {
      /* fallback to Atom XML feed */
    }

    try {
      const feedRes = await fetch(
        `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`,
        {
          signal: AbortSignal.timeout(5000),
          headers: { 'User-Agent': 'oomfy-bot/1.0' },
        }
      );
      if (feedRes.ok) {
        const xml = await feedRes.text();
        return parseYouTubePlaylistXml(xml);
      }
    } catch {
      /* return empty */
    }

    return [];
  }
}
