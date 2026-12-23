import { isIP } from 'net';
import { Request } from 'express';
import { Environment } from '../../config/Environment.js';

export class ClientInfoParser {
  private static normalizeIp(rawIp: string): string {
    const trimmed = rawIp.trim();
    if (trimmed === '::1' || trimmed === '::ffff:127.0.0.1') {
      return '127.0.0.1';
    }
    if (trimmed.startsWith('::ffff:')) {
      return trimmed.substring(7);
    }
    return trimmed;
  }

  public static extractClientIp(req: Request): string {
    if (Environment.TRUST_CLOUDFLARE_IP) {
      const cfHeader = req.headers?.['cf-connecting-ip'];
      const cfIp = Array.isArray(cfHeader) ? cfHeader[0] : cfHeader;
      if (typeof cfIp === 'string') {
        const candidate = cfIp.trim();
        if (candidate && isIP(candidate) > 0) {
          return this.normalizeIp(candidate);
        }
      }
    }

    const rawIp = req.ip || req.socket?.remoteAddress || '127.0.0.1';
    return this.normalizeIp(rawIp);
  }

  public static parseDevicePlatform(userAgent?: string, displayMode?: string, secChUa?: string): string {
    if (!userAgent) return 'Web Desconocido';
    const ua = userAgent.toLowerCase();
    const ch = (secChUa || '').toLowerCase();
    let os = 'Dispositivo';
    let browser = 'Navegador Web';

    if (ua.includes('android')) os = 'Android';
    else if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) os = 'iOS';
    else if (ua.includes('windows nt 10.0')) os = 'Windows 10/11';
    else if (ua.includes('windows')) os = 'Windows';
    else if (ua.includes('macintosh') || ua.includes('mac os x')) os = 'macOS';
    else if (ua.includes('cros')) os = 'Chrome OS';
    else if (ua.includes('linux')) os = 'Linux';

    if (ch.includes('brave') || ua.includes('brave')) browser = 'Brave';
    else if (ua.includes('edg/') || ua.includes('edge/')) browser = 'Edge';
    else if (ua.includes('opr/') || ua.includes('opera/')) browser = 'Opera';
    else if (ua.includes('samsungbrowser/')) browser = 'Samsung Internet';
    else if (ua.includes('chrome/') || ua.includes('crios/')) browser = 'Chrome';
    else if (ua.includes('firefox/') || ua.includes('fxios/')) browser = 'Firefox';
    else if (ua.includes('safari/') && !ua.includes('chrome/')) browser = 'Safari';

    const suffix = displayMode?.toLowerCase() === 'standalone' ? ' (PWA)' : '';
    return `${os} • ${browser}${suffix}`.slice(0, 64);
  }
}
