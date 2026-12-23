import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { HoneypotField } from '../src/components/security/HoneypotField.js';
import { StepUpChallengeModal } from '../src/components/security/StepUpChallengeModal.js';
import { useStepUpStore } from '../src/stores/stepUpStore.js';
import { ApiClient } from '../src/services/api.js';
import { resetTurnstileScriptCacheForTests, setRuntimeTurnstileSiteKey } from '../src/config/turnstile.js';

describe('Turnstile, Honeypot & Step-Up Challenge UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetTurnstileScriptCacheForTests();
    useStepUpStore.getState().cancel();
  });

  it('renders HoneypotField visually hidden via CSS (not type="hidden") and excluded from a11y/tab order', () => {
    const onChange = vi.fn();
    render(<HoneypotField value="" onChange={onChange} />);

    const input = document.querySelector('input[name="website_url"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.type).toBe('text');
    expect(input.tabIndex).toBe(-1);
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.closest('div')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.change(input, { target: { value: 'http://bot.example' } });
    expect(onChange).toHaveBeenCalledWith('http://bot.example');
  });

  it('opens StepUpChallengeModal as a native <dialog> without redundant role="dialog"/aria-modal and resolves token', async () => {
    setRuntimeTurnstileSiteKey('1x00000000000000000000AA');
    window.turnstile = {
      render: vi.fn((_el, opts) => {
        setTimeout(() => opts.callback?.('mock-turnstile-token'), 0);
        return 'widget-1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };

    render(<StepUpChallengeModal />);
    const promise = useStepUpStore.getState().requestStepUp();

    const dialog = await screen.findByLabelText('Verificación de seguridad');
    expect(dialog.tagName).toBe('DIALOG');
    expect(dialog.getAttribute('role')).toBeNull();
    expect(dialog.getAttribute('aria-modal')).toBeNull();

    const token = await promise;
    expect(token).toBe('mock-turnstile-token');
  });

  it('ApiClient intercepts 403 REQUIRE_TURNSTILE, prompts step-up, and retries with X-Turnstile-Token header', async () => {
    const reqSpy = vi.spyOn(useStepUpStore.getState(), 'requestStepUp').mockResolvedValue('stepup-ok-token');
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE, message: 'Verificación requerida' }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ success: true, data: { id: 'post-1' } }),
      } as Response);

    const res = await ApiClient.post<{ success: boolean; data: { id: string } }>('/publications', { content: 'hola' });
    expect(res).toEqual({ success: true, data: { id: 'post-1' } });
    expect(reqSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const retryHeaders = (fetchSpy.mock.calls[1]?.[1]?.headers || {}) as Record<string, string>;
    expect(retryHeaders['X-Turnstile-Token']).toBe('stepup-ok-token');
  });
});
