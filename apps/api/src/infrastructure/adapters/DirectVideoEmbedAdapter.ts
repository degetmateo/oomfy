import { VideoEmbed } from '@oomfy/shared';
import { safeProbeDirectVideo } from '../../utils/UrlSecurityHelper.js';
import { clampText } from './OpenGraphParser.js';

const DIRECT_VIDEO_EXT_RE = /\.(mp4|webm|ogv|ogg|mov|m4v)$/i;

function extractVideoFilename(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const segment = parsed.pathname.split('/').filter(Boolean).pop() || '';
    const decoded = decodeURIComponent(segment).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return clampText(decoded || 'Video directo', 120) || 'Video directo';
  } catch {
    return 'Video directo';
  }
}

export class DirectVideoEmbedAdapter {
  public static hasDirectVideoExtension(parsed: URL): boolean {
    return DIRECT_VIDEO_EXT_RE.test(parsed.pathname);
  }

  public static buildVideoEmbed(originalUrl: string, finalUrl: string, mimeType: string): VideoEmbed {
    let siteName = 'Video';
    try {
      siteName = new URL(finalUrl).hostname.toLowerCase();
    } catch {
      siteName = 'Video';
    }
    return {
      type: 'video',
      url: originalUrl,
      media_url: finalUrl,
      mime_type: mimeType,
      title: extractVideoFilename(finalUrl),
      site_name: clampText(siteName, 80) || 'Video',
    };
  }

  public static async fetchVideo(url: string): Promise<VideoEmbed | null> {
    const probed = await safeProbeDirectVideo(url);
    if (!probed) return null;
    return this.buildVideoEmbed(url, probed.finalUrl, probed.mimeType);
  }
}
