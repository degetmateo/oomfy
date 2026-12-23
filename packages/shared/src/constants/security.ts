export const SECURITY_ERROR_CODES = {
  REQUIRE_TURNSTILE: 'REQUIRE_TURNSTILE',
  TURNSTILE_FAILED: 'TURNSTILE_FAILED',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  DISPOSABLE_EMAIL_BLOCKED: 'DISPOSABLE_EMAIL_BLOCKED',
  NEW_ACCOUNT_EXTERNAL_LINKS_BLOCKED: 'NEW_ACCOUNT_EXTERNAL_LINKS_BLOCKED',
} as const;

export type SecurityErrorCode = (typeof SECURITY_ERROR_CODES)[keyof typeof SECURITY_ERROR_CODES];

export const TRUST_CONFIG = {
  DEFAULT_SCORE: 50,
  MIN_SCORE: 0,
  MAX_SCORE: 100,
  STEP_UP_THRESHOLD: 35,
  SHADOWBAN_THRESHOLD: 15,
  NEW_ACCOUNT_HOURS: 48,
  NEW_ACCOUNT_LIMIT_MULTIPLIER: 0.3,
  DELTAS: {
    EMAIL_VERIFIED: 15,
    PASSKEY_REGISTERED: 15,
    ACCOUNT_AGE_WEEKLY: 5,
    ACCOUNT_AGE_MAX: 25,
    STEP_UP_PASSED: 10,
    VELOCITY_VIOLATION: -20,
    REPETITIVE_CONTENT: -25,
    RATE_LIMIT_REPEATED: -10,
  },
} as const;

export const CSP_DIRECTIVES: Record<string, string[]> = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", "'wasm-unsafe-eval'", 'https://static.cloudflareinsights.com', 'https://www.youtube.com', 'https://challenges.cloudflare.com'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  mediaSrc: ["'self'", 'blob:', 'https:'],
  connectSrc: [
    "'self'",
    'blob:',
    'data:',
    'https://oomfy.online',
    'https://api.oomfy.online',
    'wss://api.oomfy.online',
    'https://*.oomfy.online',
    'wss://*.oomfy.online',
    'https://oomfy.onrender.com',
    'https://*.onrender.com',
    'https://cloudflareinsights.com',
    'https://*.cloudflareinsights.com',
    'https://challenges.cloudflare.com',
  ],
  frameSrc: ["'self'", 'https://open.spotify.com', 'https://www.youtube.com', 'https://youtube.com', 'https://www.youtube-nocookie.com', 'https://www.tiktok.com', 'https://challenges.cloudflare.com'],
  workerSrc: ["'self'", 'blob:'],
  manifestSrc: ["'self'"],
  frameAncestors: ["'self'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  upgradeInsecureRequests: [],
};

const toKebabCase = (key: string) => key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

export function buildCspHeader(directives: Record<string, string[]> = CSP_DIRECTIVES): string {
  return Object.entries(directives)
    .map(([k, vals]) => (vals.length > 0 ? `${toKebabCase(k)} ${vals.join(' ')}` : toKebabCase(k)))
    .join(';');
}

export function buildDevCspHeader(): string {
  const devDirectives: Record<string, string[]> = {
    ...CSP_DIRECTIVES,
    scriptSrc: ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'https://www.youtube.com', 'https://challenges.cloudflare.com'],
    connectSrc: ["'self'", 'blob:', 'data:', 'https:', 'http:', 'ws:', 'wss:'],
  };
  delete devDirectives.upgradeInsecureRequests;
  return buildCspHeader(devDirectives);
}

export const SECURITY_HEADER_VALUES: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Content-Security-Policy': buildCspHeader(CSP_DIRECTIVES),
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), publickey-credentials-get=(self), publickey-credentials-create=(self)',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};
