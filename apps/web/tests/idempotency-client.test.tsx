import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  IDEMPOTENCY_HEADER,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_KEY_PATTERN,
} from '@oomfy/shared';
import { generateIdempotencyKey, withIdempotencyKey } from '../src/utils/idempotencyKey.js';
import { useIdempotencyKey } from '../src/hooks/useIdempotencyKey.js';
import { ApiClient } from '../src/services/api.js';
import { ChatController } from '../src/controllers/ChatController.js';
import { PollController } from '../src/controllers/PollController.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Client Idempotency Helpers & Auto-Retry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    publicationIdentityMap.clear();
    ApiClient.resetRefreshStatusForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('generates valid bounded keys and merges Idempotency-Key with existing headers', () => {
    const plain = generateIdempotencyKey();
    const prefixed = generateIdempotencyKey('report');
    expect(plain.length).toBeLessThanOrEqual(IDEMPOTENCY_KEY_MAX_LENGTH);
    expect(prefixed.length).toBeLessThanOrEqual(IDEMPOTENCY_KEY_MAX_LENGTH);
    expect(plain).toMatch(IDEMPOTENCY_KEY_PATTERN);
    expect(prefixed).toMatch(IDEMPOTENCY_KEY_PATTERN);
    expect(prefixed.startsWith('report-')).toBe(true);

    const opts = withIdempotencyKey('k-1', { headers: { 'X-Custom': 'yes' } });
    expect(opts.headers).toEqual({ 'X-Custom': 'yes', [IDEMPOTENCY_HEADER]: 'k-1' });
  });

  it('keeps the same key for identical signature, rotates on change and on rotate()', () => {
    const { result, rerender } = renderHook(
      ({ sig }: { sig: string }) => useIdempotencyKey('pub', sig),
      { initialProps: { sig: 'draft-1' } }
    );
    const initial = result.current.getKey();
    rerender({ sig: 'draft-1' });
    expect(result.current.getKey()).toBe(initial);

    rerender({ sig: 'draft-2' });
    const afterSigChange = result.current.getKey();
    expect(afterSigChange).not.toBe(initial);

    let rotated = '';
    act(() => {
      rotated = result.current.rotate();
    });
    expect(rotated).not.toBe(afterSigChange);
    expect(result.current.getKey()).toBe(rotated);
  });

  it('retries once on TypeError or 503 only when Idempotency-Key is present', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 'ok-1' } }, 201));
    vi.stubGlobal('fetch', fetchMock);

    const res = await ApiClient.post<{ success: boolean; data: { id: string } }>(
      '/reports',
      { reason: 'spam' },
      withIdempotencyKey('rep-retry-1')
    );
    expect(res.data.id).toBe('ok-1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({ [IDEMPOTENCY_HEADER]: 'rep-retry-1' });
    expect((fetchMock.mock.calls[1][1] as RequestInit).headers).toMatchObject({ [IDEMPOTENCY_HEADER]: 'rep-retry-1' });

    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ message: 'unavailable' }, 503))
      .mockResolvedValueOnce(jsonResponse({ success: true }, 200));
    await ApiClient.post('/reports', { reason: 'spam' }, withIdempotencyKey('rep-503'));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'bad' }, 422));
    await expect(ApiClient.post('/reports', {}, withIdempotencyKey('rep-422'))).rejects.toMatchObject({ status: 422 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(ApiClient.post('/reports', {})).rejects.toThrow('Failed to fetch');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reuses chat-msg:<tempId> across ChatController.sendMessage retries', async () => {
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: { id: 'm-1', chat_id: 'c-1' } });
    await ChatController.sendMessage('c-1', { chat_id: 'c-1', content: 'hola' }, 'temp-42');
    await ChatController.sendMessage('c-1', { chat_id: 'c-1', content: 'hola' }, 'temp-42');

    expect((postSpy.mock.calls[0][2]?.headers as Record<string, string>)[IDEMPOTENCY_HEADER]).toBe('chat-msg:temp-42');
    expect((postSpy.mock.calls[1][2]?.headers as Record<string, string>)[IDEMPOTENCY_HEADER]).toBe('chat-msg:temp-42');
  });

  it('sends deterministic poll-vote:<postId>:<optionId> key from PollController.vote', async () => {
    useAuthStore.setState({ isAuthenticated: true });
    publicationIdentityMap.ingest([
      {
        id: 'post-99',
        author: { id: 'u1', username: 'a', name: 'A', role: 'member', icon_url: null, banner_url: null },
        type: 'default',
        content: 'encuesta',
        created_at: new Date().toISOString(),
        parent_publication_id: null,
        root_publication_id: null,
        images: [],
        embeds: [],
        upvotes_count: 0,
        shares_count: 0,
        quotes_count: 0,
        comments_count: 0,
        poll: {
          question: '?',
          options: [{ id: 'opt-2', text: 'Sí', votes_count: 0 }],
          total_votes: 0,
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          viewer_voted_option_id: null,
        },
      } as any,
    ], Date.now());

    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({
      success: true,
      data: {
        question: '?',
        options: [{ id: 'opt-2', text: 'Sí', votes_count: 1 }],
        total_votes: 1,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        viewer_voted_option_id: 'opt-2',
      },
    });

    await PollController.vote('post-99', 'opt-2', null, () => {});
    expect((postSpy.mock.calls[0][2]?.headers as Record<string, string>)[IDEMPOTENCY_HEADER]).toBe('poll-vote:post-99:opt-2');
  });
});
