import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  extractYouTubePlaylistId,
  parseDurationTextToMs,
  parseYouTubePlaylistHtml,
  parseYouTubePlaylistXml,
  YouTubePlaylistResolver,
} from '../src/services/radio/YouTubePlaylistResolver.js';
import { RadioTrackResolver } from '../src/services/radio/RadioTrackResolver.js';

describe('YouTubePlaylistResolver', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts valid YouTube playlist IDs and ignores mixes/private lists/foreign hosts', () => {
    expect(extractYouTubePlaylistId('https://www.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj')).toBe(
      'PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj'
    );
    expect(extractYouTubePlaylistId('https://music.youtube.com/playlist?list=OLAK5uy_nTestPlaylist12345')).toBe(
      'OLAK5uy_nTestPlaylist12345'
    );
    expect(
      extractYouTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj')
    ).toBe('PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj');

    // Mixes and private personal lists must be ignored
    expect(extractYouTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubePlaylistId('https://www.youtube.com/playlist?list=WL')).toBeNull();
    expect(extractYouTubePlaylistId('https://www.youtube.com/playlist?list=LL')).toBeNull();
    expect(extractYouTubePlaylistId('https://www.youtube.com/playlist?list=LM')).toBeNull();
    expect(extractYouTubePlaylistId('https://evil.example.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj')).toBeNull();
    expect(extractYouTubePlaylistId('https://www.youtube.com/playlist?list=abc')).toBeNull();
  });

  it('parses duration strings into milliseconds', () => {
    expect(parseDurationTextToMs('4:13')).toBe(253_000);
    expect(parseDurationTextToMs('1:02:30')).toBe(3_750_000);
    expect(parseDurationTextToMs('LIVE')).toBe(0);
    expect(parseDurationTextToMs('')).toBe(0);
  });

  it('parses modern lockupViewModel HTML playlists and skips private/deleted/duplicate items', () => {
    const mockInitialData = {
      contents: {
        twoColumnBrowseResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        lockupViewModel: {
                          contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
                          contentId: 'dQw4w9WgXcQ',
                          metadata: {
                            lockupMetadataViewModel: {
                              title: { content: 'First Song' },
                              metadata: {
                                contentMetadataViewModel: {
                                  metadataRows: [{ metadataParts: [{ text: { content: 'Artist A' } }] }],
                                },
                              },
                            },
                          },
                          contentImage: {
                            thumbnailViewModel: {
                              overlays: [
                                {
                                  thumbnailBottomOverlayViewModel: {
                                    badges: [{ thumbnailBadgeViewModel: { text: '3:32' } }],
                                  },
                                },
                              ],
                              image: { sources: [{ url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' }] },
                            },
                          },
                        },
                      },
                      {
                        lockupViewModel: {
                          contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
                          contentId: 'priv1234567',
                          metadata: {
                            lockupMetadataViewModel: { title: { content: '[Private video]' } },
                          },
                        },
                      },
                      {
                        lockupViewModel: {
                          contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
                          contentId: 'LXb3EKWsInQ',
                          metadata: {
                            lockupMetadataViewModel: { title: { content: 'Second Song' } },
                          },
                        },
                      },
                      {
                        lockupViewModel: {
                          contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
                          contentId: 'dQw4w9WgXcQ',
                          metadata: {
                            lockupMetadataViewModel: { title: { content: 'Duplicate First Song' } },
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    };

    const html = `<html><script>var ytInitialData = ${JSON.stringify(mockInitialData)};</script></html>`;
    const parsed = parseYouTubePlaylistHtml(html);

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      trackId: 'dQw4w9WgXcQ',
      title: 'First Song',
      authorName: 'Artist A',
      durationMs: 212_000,
    });
    expect(parsed[1]).toMatchObject({
      trackId: 'LXb3EKWsInQ',
      title: 'Second Song',
      durationMs: 0,
    });
  });

  it('parses classic playlistVideoRenderer HTML and skips unplayable entries', () => {
    const classicData = {
      contents: [
        {
          playlistVideoRenderer: {
            videoId: 'jfKfPfy7dkc',
            title: { runs: [{ text: 'Lofi Radio Stream' }] },
            shortBylineText: { runs: [{ text: 'Lofi Girl' }] },
            lengthSeconds: '185',
            isPlayable: true,
          },
        },
        {
          playlistVideoRenderer: {
            videoId: 'blocked1234',
            title: { simpleText: 'Blocked Track' },
            isPlayable: false,
          },
        },
      ],
    };

    const html = `<html><script>window["ytInitialData"] = ${JSON.stringify(classicData)};</script></html>`;
    const parsed = parseYouTubePlaylistHtml(html);

    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      trackId: 'jfKfPfy7dkc',
      title: 'Lofi Radio Stream',
      authorName: 'Lofi Girl',
      durationMs: 185_000,
    });
  });

  it('parses Atom XML playlist fallback and decodes XML entities', () => {
    const xml = `
      <feed>
        <entry>
          <yt:videoId>dQw4w9WgXcQ</yt:videoId>
          <title>Rock &amp; Roll Classics</title>
          <author><name>Channel One</name></author>
          <media:group><media:thumbnail url="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" /></media:group>
        </entry>
        <entry>
          <yt:videoId>del12345678</yt:videoId>
          <title>[Deleted video]</title>
        </entry>
      </feed>
    `;
    const parsed = parseYouTubePlaylistXml(xml);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      trackId: 'dQw4w9WgXcQ',
      title: 'Rock & Roll Classics',
      authorName: 'Channel One',
    });
  });

  it('RadioTrackResolver.resolveMany resolves playlists, falls back to watch video if list is empty, and errors on empty pure playlist', async () => {
    vi.spyOn(YouTubePlaylistResolver, 'fetchPlaylistTracks').mockResolvedValueOnce([
      {
        trackId: 'dQw4w9WgXcQ',
        title: 'Track 1',
        thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        durationMs: 180_000,
      },
      {
        trackId: 'LXb3EKWsInQ',
        title: 'Track 2',
        thumbnailUrl: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg',
        durationMs: 240_000,
      },
    ]);

    const tracks = await RadioTrackResolver.resolveMany({
      urlOrId: 'https://www.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj',
      addedBy: 'host-1',
      addedByUsername: 'dj_host',
    });
    expect(tracks).toHaveLength(2);
    expect(tracks.map((t) => t.trackId)).toEqual(['dQw4w9WgXcQ', 'LXb3EKWsInQ']);

    // Empty/private playlist with watch video ID falls back gracefully to single track
    vi.spyOn(YouTubePlaylistResolver, 'fetchPlaylistTracks').mockResolvedValueOnce([]);
    const fallback = await RadioTrackResolver.resolveMany({
      urlOrId: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLPrivateOrEmpty12345',
      addedBy: 'host-1',
      addedByUsername: 'dj_host',
    });
    expect(fallback).toHaveLength(1);
    expect(fallback[0].trackId).toBe('dQw4w9WgXcQ');

    // Empty pure playlist without video ID rejects cleanly
    vi.spyOn(YouTubePlaylistResolver, 'fetchPlaylistTracks').mockResolvedValueOnce([]);
    await expect(
      RadioTrackResolver.resolveMany({
        urlOrId: 'https://www.youtube.com/playlist?list=PLPrivateOrEmpty12345',
        addedBy: 'host-1',
        addedByUsername: 'dj_host',
      })
    ).rejects.toThrow();
  });
});
