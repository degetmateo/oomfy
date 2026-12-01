import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PollMapper } from '../src/infrastructure/repositories/mongo/PollMapper.js';
import { PublicationMapper } from '../src/infrastructure/repositories/mongo/PublicationMapper.js';
import { PublicationInteractionDecorator } from '../src/infrastructure/repositories/mongo/PublicationInteractionDecorator.js';
import { MongoPollVoteRepository } from '../src/infrastructure/repositories/mongo/MongoPollVoteRepository.js';
import { MongoPublicationRepository } from '../src/infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { SystemSettingsService } from '../src/services/admin/SystemSettingsService.js';
import { CreatePublicationService } from '../src/services/publications/CreatePublicationService.js';
import { PollVoteService } from '../src/services/publications/PollVoteService.js';
import { DeletePublicationService } from '../src/services/publications/DeletePublicationService.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';
import { BadRequestError, ConflictError, ForbiddenError } from '../src/errors/AppError.js';

describe('Publication Polls Backend', () => {
  const author = { id: '019e6d84-f119-7088-8e10-5d287b359111', username: 'alice', name: 'Alice', role: 'member' };
  const voterId = '019e6d84-f119-7088-8e10-5d287b359222';
  const pubId = '019e6d84-f119-7088-8e10-5d287b359333';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds a poll with 2-6 options and 10-1440m expiration, and masks counts before voting', () => {
    const now = new Date('2026-12-01T12:00:00.000Z');
    const created = PollMapper.buildNewPoll({ options: ['Café', 'Té', 'Mate'], duration_minutes: 90 }, now);
    expect(created.options).toEqual([
      { id: 'opt-0', text: 'Café', votes_count: 0 },
      { id: 'opt-1', text: 'Té', votes_count: 0 },
      { id: 'opt-2', text: 'Mate', votes_count: 0 },
    ]);
    expect(created.expires_at).toBe('2026-12-01T13:30:00.000Z');

    const stored = {
      ...created,
      options: [
        { id: 'opt-0', text: 'Café', votes_count: 5 },
        { id: 'opt-1', text: 'Té', votes_count: 2 },
        { id: 'opt-2', text: 'Mate', votes_count: 3 },
      ],
      total_votes: 10,
    };

    const unvotedActive = PollMapper.projectForViewer(stored, null, now.getTime() + 60_000);
    expect(unvotedActive.is_expired).toBe(false);
    expect(unvotedActive.total_votes).toBe(10);
    expect(unvotedActive.options.every((o) => o.votes_count === 0)).toBe(true);

    const votedActive = PollMapper.projectForViewer(stored, 'opt-2', now.getTime() + 60_000);
    expect(votedActive.viewer_voted_option_id).toBe('opt-2');
    expect(votedActive.options.map((o) => o.votes_count)).toEqual([5, 2, 3]);

    const expiredUnvoted = PollMapper.projectForViewer(stored, null, new Date(created.expires_at).getTime() + 1000);
    expect(expiredUnvoted.is_expired).toBe(true);
    expect(expiredUnvoted.options.map((o) => o.votes_count)).toEqual([5, 2, 3]);
  });

  it('strips viewer_voted_option_id in PublicationMapper.stripViewerFlags and decorates guest polls', async () => {
    const future = new Date(Date.now() + 60 * 60_000).toISOString();
    const stripped = PublicationMapper.stripViewerFlags({
      id: pubId,
      author: { ...author, role: 'member', icon_url: null, banner_url: null },
      type: 'default',
      content: 'Encuesta',
      created_at: new Date().toISOString(),
      parent_publication_id: null,
      root_publication_id: null,
      upvotes_count: 0,
      shares_count: 0,
      quotes_count: 0,
      comments_count: 0,
      poll: {
        options: [
          { id: 'opt-0', text: 'A', votes_count: 4 },
          { id: 'opt-1', text: 'B', votes_count: 1 },
        ],
        expires_at: future,
        duration_minutes: 60,
        total_votes: 5,
        viewer_voted_option_id: 'opt-0',
      },
    });
    expect(stripped.poll?.viewer_voted_option_id).toBeUndefined();

    const guestPosts = [stripped];
    await PublicationInteractionDecorator.decorate(guestPosts, undefined);
    expect(guestPosts[0].poll?.viewer_voted_option_id).toBeNull();
    expect(guestPosts[0].poll?.options.map((o) => o.votes_count)).toEqual([0, 0]);
    expect(guestPosts[0].poll?.total_votes).toBe(5);
  });

  it('creates a poll publication even without text/media and rejects polls on replies', async () => {
    vi.spyOn(SystemSettingsService, 'getSettings').mockResolvedValue({ disable_post_creation: false } as any);
    vi.spyOn(MongoMemberRepository, 'findById').mockResolvedValue({ ...author, icon_url: null, banner_url: null } as any);
    vi.spyOn(MongoMemberRepository, 'incrementCounters').mockResolvedValue(undefined);
    vi.spyOn(MongoPublicationRepository, 'create').mockImplementation(async (p) => p);

    const created = await CreatePublicationService.execute(
      { type: 'default', tenor: [], image_warnings: [], poll: { options: ['Uno', 'Dos'], duration_minutes: 15 } },
      author
    );
    expect(created.poll?.options).toHaveLength(2);
    expect(created.poll?.duration_minutes).toBe(15);

    await expect(
      CreatePublicationService.execute(
        { type: 'reply', target_id: pubId, tenor: [], image_warnings: [], poll: { options: ['Uno', 'Dos'], duration_minutes: 15 } },
        author
      )
    ).rejects.toThrow(BadRequestError);
  });

  it('records atomic vote, broadcasts update, and rejects duplicate, expired, invalid-option, and blocked votes', async () => {
    const activePub: any = {
      id: pubId,
      author,
      poll: {
        options: [
          { id: 'opt-0', text: 'Rojo', votes_count: 0 },
          { id: 'opt-1', text: 'Azul', votes_count: 0 },
        ],
        expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
        duration_minutes: 30,
        total_votes: 0,
      },
    };
    vi.spyOn(MongoPublicationRepository, 'findById').mockResolvedValue(activePub);
    vi.spyOn(MongoBlockRepository, 'isBlockedEitherWay').mockResolvedValue(false);
    vi.spyOn(MongoPollVoteRepository, 'insertVote').mockResolvedValueOnce('inserted').mockResolvedValueOnce('duplicate');
    const incSpy = vi.spyOn(MongoPollVoteRepository, 'incrementOptionVote').mockResolvedValue({
      ...activePub.poll,
      options: [
        { id: 'opt-0', text: 'Rojo', votes_count: 1 },
        { id: 'opt-1', text: 'Azul', votes_count: 0 },
      ],
      total_votes: 1,
    });
    const broadcastSpy = vi.spyOn(SocketGateway, 'broadcastPollUpdated').mockImplementation(() => {});

    const res = await PollVoteService.vote(pubId, voterId, 'opt-0');
    expect(res.viewer_voted_option_id).toBe('opt-0');
    expect(res.total_votes).toBe(1);
    expect(res.options[0].votes_count).toBe(1);
    expect(broadcastSpy).toHaveBeenCalledWith(pubId, expect.not.objectContaining({ viewer_voted_option_id: expect.anything() }));

    await expect(PollVoteService.vote(pubId, voterId, 'opt-1')).rejects.toThrow(ConflictError);
    expect(incSpy).toHaveBeenCalledTimes(1);

    await expect(PollVoteService.vote(pubId, voterId, 'opt-99')).rejects.toThrow(BadRequestError);

    vi.spyOn(MongoBlockRepository, 'isBlockedEitherWay').mockResolvedValueOnce(true);
    await expect(PollVoteService.vote(pubId, voterId, 'opt-0')).rejects.toThrow(ForbiddenError);

    vi.spyOn(MongoPublicationRepository, 'findById').mockResolvedValueOnce({
      ...activePub,
      poll: { ...activePub.poll, expires_at: new Date(Date.now() - 1000).toISOString() },
    });
    await expect(PollVoteService.vote(pubId, voterId, 'opt-0')).rejects.toThrow(BadRequestError);
  });

  it('cleans up poll_votes when deleting a publication', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ deletedCount: 1 });
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({
      collection: (name: string) => ({
        findOne: async () => (name === 'publications' ? { _id: pubId, author: { id: author.id }, type: 'default' } : null),
        deleteMany,
      }),
    } as any);
    vi.spyOn(MongoPublicationRepository, 'deleteById').mockResolvedValue(true);
    vi.spyOn(MongoMemberRepository, 'incrementCounters').mockResolvedValue(undefined);
    const delVotesSpy = vi.spyOn(MongoPollVoteRepository, 'deleteByPublicationId').mockResolvedValue(undefined);

    await DeletePublicationService.execute(pubId, { id: author.id, role: 'member' });
    expect(delVotesSpy).toHaveBeenCalledWith(pubId);
  });
});
