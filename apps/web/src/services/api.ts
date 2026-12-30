import { AUTH_ERROR_CODES, SECURITY_ERROR_CODES } from '@oomfy/shared';
import { resolveApiBaseUrl } from '../utils/apiBase.js';
import { useStepUpStore } from '../stores/stepUpStore.js';
import { getAccessToken, setAccessToken } from './sessionTokenMemory.js';
import { performResilientRefresh, RefreshStatus } from './refreshFetchHelper.js';
import { detectClientDisplayMode, withCrossTabRefreshLock } from './sessionSync.js';
import { fetchWithIdempotentRetry } from './idempotentFetchHelper.js';

const PUBLIC_AUTH_PREFIXES = [
  '/auth/signin',
  '/auth/signup',
  '/auth/verify',
  '/auth/refresh',
  '/auth/refresh-token',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/forgot-username',
  '/auth/passkeys/login/',
];

function isPublicAuthEndpoint(endpoint: string): boolean {
  return PUBLIC_AUTH_PREFIXES.some((prefix) => endpoint.startsWith(prefix));
}

export class ApiClient {
  private static readonly BASE_URL = resolveApiBaseUrl(false);
  private static refreshPromise: Promise<string | null> | null = null;
  private static lastRefreshStatus: RefreshStatus = 'guest';

  private static createHttpError(message: string, status: number, code?: string): Error {
    return Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
  }

  public static getLastRefreshStatus(): RefreshStatus {
    return this.lastRefreshStatus;
  }

  public static resetRefreshStatusForTests(): void {
    this.lastRefreshStatus = 'guest';
    this.refreshPromise = null;
  }

  public static async refreshAccessToken(): Promise<string | null> {
    if (this.refreshPromise) return this.refreshPromise;
    const prevAccess = getAccessToken();
    this.refreshPromise = withCrossTabRefreshLock(async () => {
      const result = await performResilientRefresh(this.BASE_URL, prevAccess);
      this.lastRefreshStatus = result.status;
      return result.accessToken;
    }).finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  private static isHtmlResponse(res: Response): boolean {
    return Boolean(res.headers?.get?.('content-type')?.toLowerCase().includes('text/html'));
  }

  public static async request<T>(endpoint: string, options: RequestInit = {}, stepUpRetried = false): Promise<T> {
    const token = getAccessToken();
    const isFormData = options.body instanceof FormData;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(endpoint.startsWith('/auth/') ? { 'X-Oomfy-Client-Mode': detectClientDisplayMode() } : {}),
      ...(options.headers as Record<string, string>),
    };

    const res = await fetchWithIdempotentRetry(`${this.BASE_URL}${endpoint}`, { ...options, credentials: 'include' }, headers);

    if (res.status === 401 && !isPublicAuthEndpoint(endpoint)) {
      const peek = await res.clone().json().catch(() => ({}));
      if (peek?.code !== AUTH_ERROR_CODES.REAUTH_FAILED) {
        const current = getAccessToken();
        const newToken = current && current !== token ? current : await this.refreshAccessToken();
        if (newToken) {
          headers.Authorization = `Bearer ${newToken}`;
          const retryRes = await fetchWithIdempotentRetry(`${this.BASE_URL}${endpoint}`, { ...options, credentials: 'include' }, headers);
          if (this.isHtmlResponse(retryRes)) {
            throw this.createHttpError('El servidor devolvió una respuesta inválida.', retryRes.status || 502);
          }
          const retryData = await retryRes.json().catch(() => ({}));
          if (!retryRes.ok) throw this.createHttpError(retryData.message || 'Error en la petición.', retryRes.status, retryData.code);
          return retryData as T;
        }
        if (this.lastRefreshStatus === 'revoked') {
          setAccessToken(null);
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        }
      }
    }

    if (this.isHtmlResponse(res)) {
      throw this.createHttpError('El servidor devolvió una respuesta inválida.', res.status || 502);
    }
    const data = await res.json().catch(() => ({}));

    if (
      !res.ok &&
      res.status === 403 &&
      data?.code === SECURITY_ERROR_CODES.REQUIRE_TURNSTILE &&
      !endpoint.startsWith('/auth/') &&
      !stepUpRetried
    ) {
      const turnstileToken = await useStepUpStore.getState().requestStepUp();
      if (turnstileToken) {
        return this.request<T>(
          endpoint,
          {
            ...options,
            headers: {
              ...(options.headers as Record<string, string>),
              'X-Turnstile-Token': turnstileToken,
            },
          },
          true
        );
      }
    }

    if (!res.ok) throw this.createHttpError(data.message || `Error ${res.status}: ${res.statusText}`, res.status, data.code);
    return data as T;
  }

  private static sendWithBody<T>(method: string, endpoint: string, body?: any, options?: RequestInit): Promise<T> {
    const serialized = body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined;
    return this.request<T>(endpoint, { ...options, method, body: serialized });
  }

  public static get = <T>(ep: string, opts?: RequestInit) => this.request<T>(ep, { ...opts, method: 'GET' });
  public static post = <T>(ep: string, body?: any, opts?: RequestInit) => this.sendWithBody<T>('POST', ep, body, opts);
  public static put = <T>(ep: string, body?: any, opts?: RequestInit) => this.sendWithBody<T>('PUT', ep, body, opts);
  public static patch = <T>(ep: string, body?: any, opts?: RequestInit) => this.sendWithBody<T>('PATCH', ep, body, opts);
  public static delete = <T>(ep: string, body?: any, opts?: RequestInit) => this.sendWithBody<T>('DELETE', ep, body, opts);
}
