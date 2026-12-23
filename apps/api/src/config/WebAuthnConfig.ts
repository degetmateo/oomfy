import { Environment } from './Environment.js';

export interface WebAuthnRuntimeConfig {
  rpName: string;
  rpID: string;
  expectedOrigins: string[];
}

function isLocalhostHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]';
}

function isHostnameMatchingRpId(hostname: string, rpID: string): boolean {
  const host = hostname.toLowerCase();
  const rp = rpID.toLowerCase();
  return host === rp || host.endsWith(`.${rp}`);
}

function parseOrigins(raw?: string): string[] {
  const entries = (raw || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (entries.length > 0) {
    return Array.from(new Set(entries));
  }

  if (Environment.isProduction()) {
    return ['https://oomfy.online', 'https://www.oomfy.online'];
  }

  return Array.from(
    new Set([
      Environment.FRONTEND_URL.replace(/\/+$/, ''),
      'http://localhost:5173',
      'http://localhost:3000',
    ].filter(Boolean))
  );
}

export class WebAuthnConfig {
  public static getConfig(): WebAuthnRuntimeConfig {
    const rpName = (process.env.WEBAUTHN_RP_NAME || 'oomfy').trim();
    const defaultRpId = Environment.isProduction() ? 'oomfy.online' : 'localhost';
    const rpID = (process.env.WEBAUTHN_RP_ID || defaultRpId).trim();
    const expectedOrigins = parseOrigins(process.env.WEBAUTHN_ORIGIN);

    return { rpName, rpID, expectedOrigins };
  }

  public static assertValidConfig(): void {
    const { rpName, rpID, expectedOrigins } = this.getConfig();
    const isProd = Environment.isProduction();

    if (!rpName) {
      throw new Error('FATAL: WEBAUTHN_RP_NAME no puede estar vacío.');
    }

    if (!rpID || rpID.includes('://') || rpID.includes(':') || rpID.includes('/') || /\s/.test(rpID)) {
      throw new Error(
        `FATAL: WEBAUTHN_RP_ID inválido ("${rpID}"). Debe ser solo el dominio base sin protocolo, puerto ni ruta (ej. "localhost" o "oomfy.online").`
      );
    }

    if (expectedOrigins.length === 0) {
      throw new Error('FATAL: WEBAUTHN_ORIGIN debe definir al menos un origen válido.');
    }

    for (const origin of expectedOrigins) {
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        throw new Error(`FATAL: WEBAUTHN_ORIGIN contiene una URL inválida ("${origin}").`);
      }

      if (parsed.origin !== origin) {
        throw new Error(`FATAL: WEBAUTHN_ORIGIN debe contener solo orígenes sin ruta ("${origin}").`);
      }

      if (isProd && parsed.protocol !== 'https:') {
        throw new Error(`FATAL: WEBAUTHN_ORIGIN requiere https:// en producción ("${origin}").`);
      }

      if (!isProd && parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhostHost(parsed.hostname))) {
        throw new Error(`FATAL: WEBAUTHN_ORIGIN con http:// solo se permite para localhost/127.0.0.1 ("${origin}").`);
      }

      if (!isHostnameMatchingRpId(parsed.hostname, rpID)) {
        throw new Error(`FATAL: WEBAUTHN_ORIGIN ("${origin}") no corresponde al WEBAUTHN_RP_ID ("${rpID}").`);
      }
    }
  }
}
