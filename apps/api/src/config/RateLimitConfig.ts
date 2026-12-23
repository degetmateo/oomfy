import { TRUST_CONFIG } from '@oomfy/shared';

export type RateLimitKeyBy = 'ip' | 'user' | 'both' | 'user-or-ip';

export interface RateLimitPolicy {
  windowMs: number;
  max: number;
  prefix: string;
  keyBy?: RateLimitKeyBy;
  applyNewAccountMultiplier?: boolean;
  enforceInTest?: boolean;
  message?: string;
}

function envPositiveInt(key: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[key] || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function envMultiplier(key: string, fallback: number): number {
  const parsed = Number.parseFloat(process.env[key] || '');
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 1 ? parsed : fallback;
}

export class RateLimitConfig {
  public static readonly NEW_ACCOUNT_HOURS = envPositiveInt('RL_NEW_ACCOUNT_HOURS', TRUST_CONFIG.NEW_ACCOUNT_HOURS);
  public static readonly NEW_ACCOUNT_MULTIPLIER = envMultiplier('RL_NEW_ACCOUNT_MULTIPLIER', TRUST_CONFIG.NEW_ACCOUNT_LIMIT_MULTIPLIER);

  public static isAntiAbuseEnforced(enforceInTest?: boolean): boolean {
    if (process.env.NODE_ENV === 'test' || process.env.VITEST === 'true') {
      return Boolean(enforceInTest || process.env.ANTI_ABUSE_ENFORCE_IN_TEST === 'true');
    }
    return true;
  }

  public static readonly POLICIES = {
    AUTH_CRITICAL: {
      windowMs: 15 * 60_000,
      max: envPositiveInt('RL_AUTH_CRITICAL_MAX', 5),
      prefix: 'auth-critical',
      keyBy: 'ip',
      message: 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.',
    } satisfies RateLimitPolicy,
    AUTH_RECOVERY: {
      windowMs: 15 * 60_000,
      max: envPositiveInt('RL_AUTH_RECOVERY_MAX', 5),
      prefix: 'auth-recovery',
      keyBy: 'ip',
      message: 'Demasiadas solicitudes de recuperación. Intenta más tarde.',
    } satisfies RateLimitPolicy,
    PASSKEY_LOGIN_OPTIONS: {
      windowMs: 15 * 60_000,
      max: envPositiveInt('RL_PASSKEY_OPTIONS_MAX', 20),
      prefix: 'auth-passkey-login-opts',
      keyBy: 'ip',
      message: 'Demasiadas solicitudes de inicio con Passkey. Espera unos minutos.',
    } satisfies RateLimitPolicy,
    PASSKEY_LOGIN_VERIFY: {
      windowMs: 15 * 60_000,
      max: envPositiveInt('RL_PASSKEY_VERIFY_MAX', 10),
      prefix: 'auth-passkey-login-verify',
      keyBy: 'ip',
      message: 'Demasiados intentos de verificación con Passkey. Espera unos minutos.',
    } satisfies RateLimitPolicy,
    PASSKEY_REGISTER: {
      windowMs: 15 * 60_000,
      max: envPositiveInt('RL_PASSKEY_REGISTER_MAX', 10),
      prefix: 'auth-passkey-register',
      keyBy: 'both',
      message: 'Demasiadas operaciones con Passkeys. Espera unos minutos.',
    } satisfies RateLimitPolicy,
    AUTH_REAUTH: {
      windowMs: 15 * 60_000,
      max: envPositiveInt('RL_AUTH_REAUTH_MAX', 5),
      prefix: 'auth-reauth',
      keyBy: 'both',
      message: 'Demasiados intentos de confirmación de identidad. Espera unos minutos.',
    } satisfies RateLimitPolicy,
    POST_CREATE: {
      windowMs: 3_600_000,
      max: envPositiveInt('RL_POST_HOUR_MAX', 5),
      prefix: 'pub-post',
      keyBy: 'both',
      applyNewAccountMultiplier: true,
      message: 'Alcanzaste el límite de publicaciones por hora.',
    } satisfies RateLimitPolicy,
    COMMENT_CREATE: {
      windowMs: 3_600_000,
      max: envPositiveInt('RL_COMMENT_HOUR_MAX', 20),
      prefix: 'pub-comment',
      keyBy: 'both',
      applyNewAccountMultiplier: true,
      message: 'Alcanzaste el límite de comentarios por hora.',
    } satisfies RateLimitPolicy,
    LIKE_WRITE: {
      windowMs: 60_000,
      max: envPositiveInt('RL_LIKE_MIN_MAX', 30),
      prefix: 'interaction-like',
      keyBy: 'both',
      applyNewAccountMultiplier: true,
      message: 'Demasiadas interacciones seguidas. Intenta en un minuto.',
    } satisfies RateLimitPolicy,
    FOLLOW_WRITE: {
      windowMs: 3_600_000,
      max: envPositiveInt('RL_FOLLOW_HOUR_MAX', 30),
      prefix: 'follow-write',
      keyBy: 'both',
      applyNewAccountMultiplier: true,
      message: 'Alcanzaste el límite de seguimientos por hora.',
    } satisfies RateLimitPolicy,
    READ_STANDARD: {
      windowMs: 60_000,
      max: envPositiveInt('RL_READ_MIN_MAX', 120),
      prefix: 'read-std',
      keyBy: 'user-or-ip',
      message: 'Demasiadas consultas en poco tiempo. Espera un momento.',
    } satisfies RateLimitPolicy,
  } as const;
}
