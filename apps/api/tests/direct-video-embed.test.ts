import { describe, it, expect, vi, beforeEach } from 'vitest';
import dns from 'dns/promises';
import { UrlPreviewAdapter } from '../src/infrastructure/adapters/UrlPreviewAdapter.js';
import { PublicationMapper } from '../src/infrastructure/repositories/mongo/PublicationMapper.js';
import { MAX_DIRECT_VIDEO_BYTES } from '../src/utils/UrlSecurityHelper.js';

describe('Direct Video Embed Security & Resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
  });

  it('resolves direct HTTPS .mp4 link via HEAD without downloading video payload', async () => {
    const cancelSpy = vi.fn().mockResolvedValue(undefined);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'video/mp4; charset=binary', 'content-length': '1048576' }),
      body: { cancel: cancelSpy },
    } as any);

    const preview = await UrlPreviewAdapter.getPreview('https://cdn.example.com/clips/trailer%20hd.mp4');
    expect(preview).toEqual({
      type: 'video',
      url: 'https://cdn.example.com/clips/trailer%20hd.mp4',
      media_url: 'https://cdn.example.com/clips/trailer%20hd.mp4',
      mime_type: 'video/mp4',
      title: 'trailer hd.mp4',
      site_name: 'cdn.example.com',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://cdn.example.com/clips/trailer%20hd.mp4',
      expect.objectContaining({ method: 'HEAD', redirect: 'manual' })
    );
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('falls back to ranged GET (bytes=0-0) when HEAD returns 405 and cancels body stream', async () => {
    const cancelHead = vi.fn().mockResolvedValue(undefined);
    const cancelGet = vi.fn().mockResolvedValue(undefined);
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 405,
        headers: new Headers(),
        body: { cancel: cancelHead },
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 206,
        headers: new Headers({ 'content-type': 'video/webm', 'content-length': '2048' }),
        body: { cancel: cancelGet },
      } as any);

    const preview = await UrlPreviewAdapter.getPreview('https://cdn.example.com/sample.webm');
    expect(preview).toMatchObject({
      type: 'video',
      media_url: 'https://cdn.example.com/sample.webm',
      mime_type: 'video/webm',
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      'https://cdn.example.com/sample.webm',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Range: 'bytes=0-0' }),
      })
    );
    expect(cancelHead).toHaveBeenCalled();
    expect(cancelGet).toHaveBeenCalled();
  });

  it('falls back to ranged GET when HEAD returns 403 and supports .ogg video URLs', async () => {
    const cancelHead = vi.fn().mockResolvedValue(undefined);
    const cancelGet = vi.fn().mockResolvedValue(undefined);
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        headers: new Headers(),
        body: { cancel: cancelHead },
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 206,
        headers: new Headers({ 'content-type': 'video/ogg', 'content-length': '4096' }),
        body: { cancel: cancelGet },
      } as any);

    const preview = await UrlPreviewAdapter.getPreview('https://cdn.example.com/clip.ogg');
    expect(preview).toMatchObject({
      type: 'video',
      media_url: 'https://cdn.example.com/clip.ogg',
      mime_type: 'video/ogg',
      title: 'clip.ogg',
    });
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      'https://cdn.example.com/clip.ogg',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Range: 'bytes=0-0' }),
      })
    );
    expect(cancelHead).toHaveBeenCalled();
    expect(cancelGet).toHaveBeenCalled();
  });

  it('detects extensionless direct video URLs via Content-Type allowlist without buffering stream', async () => {
    const cancelSpy = vi.fn().mockResolvedValue(undefined);
    const textSpy = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'video/mp4' }),
      body: { cancel: cancelSpy },
      text: textSpy,
    } as any);

    const preview = await UrlPreviewAdapter.getPreview('https://media.example.com/stream/12345');
    expect(preview).toMatchObject({
      type: 'video',
      media_url: 'https://media.example.com/stream/12345',
      mime_type: 'video/mp4',
    });
    expect(textSpy).not.toHaveBeenCalled();
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('blocks SSRF targets, private IP redirects, cleartext HTTP videos, oversized files, and MIME spoofing', async () => {
    // 1. Private IP literal / metadata endpoint
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await UrlPreviewAdapter.getPreview('https://169.254.169.254/latest.mp4')).toBeNull();
    expect(await UrlPreviewAdapter.getPreview('https://127.0.0.1/local.mp4')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // 2. Redirect to private IP
    vi.spyOn(dns, 'lookup').mockImplementation(async (host: any) => {
      if (host === 'evil.internal-redirect.test') return [{ address: '10.0.0.5', family: 4 }] as any;
      return [{ address: '93.184.216.34', family: 4 }] as any;
    });
    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 302,
      headers: new Headers({ location: 'https://evil.internal-redirect.test/secret.mp4' }),
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
    } as any);
    expect(await UrlPreviewAdapter.getPreview('https://public.example.com/redir.mp4')).toBeNull();

    // 3. Cleartext http:// final URL is rejected for direct video embeds
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'video/mp4' }),
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
      text: vi.fn().mockResolvedValue(''),
    } as any);
    expect(await UrlPreviewAdapter.getPreview('http://insecure.example.com/clip.mp4')).toBeNull();

    // 4. Oversized video (> MAX_DIRECT_VIDEO_BYTES)
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-type': 'video/mp4',
        'content-length': String(MAX_DIRECT_VIDEO_BYTES + 1),
      }),
      body: { cancel: vi.fn().mockResolvedValue(undefined) },
      text: vi.fn().mockResolvedValue(''),
    } as any);
    expect(await UrlPreviewAdapter.getPreview('https://cdn.example.com/huge.mp4')).toBeNull();

    // 5. Spoofed .mp4 serving text/html falls back to HTML OpenGraph, NOT video embed
    fetchSpy
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
        body: { cancel: vi.fn().mockResolvedValue(undefined) },
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
        text: vi.fn().mockResolvedValue('<title>Not a video</title>'),
      } as any);
    const spoofed = await UrlPreviewAdapter.getPreview('https://cdn.example.com/fake.mp4');
    expect(spoofed?.type).toBe('link');
  });

  it('sanitizes video embeds in PublicationMapper by rejecting http, localhost, credentials, and invalid MIME', () => {
    const sanitized = PublicationMapper.sanitizeEmbeds([
      {
        type: 'video',
        url: 'https://cdn.example.com/ok.mp4',
        media_url: 'https://cdn.example.com/ok.mp4',
        mime_type: 'video/mp4',
        title: 'OK Video',
      },
      {
        type: 'video',
        url: 'http://cdn.example.com/insecure.mp4',
        media_url: 'http://cdn.example.com/insecure.mp4',
        mime_type: 'video/mp4',
      },
      {
        type: 'video',
        url: 'https://user:pass@cdn.example.com/auth.mp4',
        media_url: 'https://user:pass@cdn.example.com/auth.mp4',
      },
      {
        type: 'video',
        url: 'https://localhost/local.mp4',
        media_url: 'https://localhost/local.mp4',
      },
      {
        type: 'video',
        url: 'https://cdn.example.com/badmime.mp4',
        media_url: 'https://cdn.example.com/badmime.mp4',
        mime_type: 'text/html',
      },
    ]);

    expect(sanitized).toHaveLength(2);
    expect(sanitized[0]).toMatchObject({ type: 'video', media_url: 'https://cdn.example.com/ok.mp4', mime_type: 'video/mp4' });
    expect(sanitized[1]).toMatchObject({ type: 'video', media_url: 'https://cdn.example.com/badmime.mp4' });
    expect(sanitized[1].mime_type).toBeUndefined();
  });
});
