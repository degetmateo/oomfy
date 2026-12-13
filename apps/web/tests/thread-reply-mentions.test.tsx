import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Publication } from '@oomfy/shared';
import { PublicationReplyBanner } from '../src/components/publication/PublicationReplyBanner.js';
import { FormattedText } from '../src/components/common/FormattedText.js';
import { PublicationMenu } from '../src/components/publication/PublicationMenu.js';
import { ReplyComposer } from '../src/components/publication/ReplyComposer.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useDialogStore } from '../src/stores/dialogStore.js';
import { ApiClient } from '../src/services/api.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';

const mkUser = (id: string, username: string) => ({
  id, username, name: username, role: 'member' as const, icon_url: null, banner_url: null,
});

const mkReply = (id: string, rootId: string): Publication => ({
  id,
  author: mkUser('u-c', 'user_c'),
  type: 'reply',
  content: 'Hola @user_a y @user_b en este hilo',
  created_at: new Date().toISOString(),
  parent_publication_id: 'p-b',
  root_publication_id: rootId,
  reply_mentions: [
    { id: 'u-b', username: 'user_b' },
    { id: 'u-a', username: 'user_a' },
  ],
  images: [],
  embeds: [],
  upvotes_count: 0,
  shares_count: 0,
  quotes_count: 0,
  comments_count: 0,
});

describe('Thread Reply Mentions & Unmention UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    publicationIdentityMap.clear();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { ...mkUser('u-a', 'user_a'), email: 'a@test.com', follower_count: 0, followed_count: 0, publication_count: 0 } as any,
    });
  });

  it('renders 0, 1, 2, 3, and 4+ accumulated reply mentions with overflow popover', () => {
    const qc = new QueryClient();
    const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

    const { rerender } = wrap(<PublicationReplyBanner replyMentions={[]} parentPublicationId="root-1" />);
    expect(screen.getByText('En respuesta a')).toBeInTheDocument();
    expect(screen.getByText('una publicación')).toBeInTheDocument();

    rerender(<QueryClientProvider client={qc}><MemoryRouter><PublicationReplyBanner replyMentions={[{ id: '1', username: 'uno' }]} /></MemoryRouter></QueryClientProvider>);
    expect(screen.getByRole('link', { name: '@uno' })).toBeInTheDocument();

    rerender(<QueryClientProvider client={qc}><MemoryRouter><PublicationReplyBanner replyMentions={[{ id: '1', username: 'uno' }, { id: '2', username: 'dos' }]} /></MemoryRouter></QueryClientProvider>);
    expect(screen.getByRole('link', { name: '@uno' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '@dos' })).toBeInTheDocument();

    rerender(<QueryClientProvider client={qc}><MemoryRouter><PublicationReplyBanner replyMentions={[{ id: '1', username: 'uno' }, { id: '2', username: 'dos' }, { id: '3', username: 'tres' }, { id: '4', username: 'cuatro' }, { id: '5', username: 'cinco' }]} /></MemoryRouter></QueryClientProvider>);
    const moreBtn = screen.getByRole('button', { name: 'y 3 más' });
    fireEvent.click(moreBtn);
    expect(screen.getByRole('link', { name: '@cuatro' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '@cinco' })).toBeInTheDocument();
  });

  it('renders unmentioned @handles in FormattedText as muted non-link spans', () => {
    render(
      <MemoryRouter>
        <FormattedText text="Hola @user_a y @user_b" unmentionedUsernames={['user_a']} />
      </MemoryRouter>
    );
    expect(screen.queryByRole('link', { name: '@user_a' })).toBeNull();
    const mutedHandle = screen.getByText('@user_a');
    expect(mutedHandle.tagName).toBe('SPAN');
    expect(mutedHandle.className).toContain('text-dark-muted');
    expect(screen.getByRole('link', { name: '@user_b' })).toBeInTheDocument();
  });

  it('shows "Dejar de mencionarme" in PublicationMenu and updates cached thread replies on confirm', async () => {
    const qc = new QueryClient();
    const reply = mkReply('reply-c', 'root-a');
    publicationIdentityMap.seed([reply]);

    vi.spyOn(useDialogStore.getState(), 'confirm').mockResolvedValue(true);
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({
      success: true,
      data: { root_publication_id: 'root-a', unmentioned: true, already_unmentioned: false, updated_replies_count: 1 },
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <PublicationMenu postId={reply.id} authorId={reply.author.id} authorUsername={reply.author.username} post={reply} canDelete={false} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByTitle('Opciones de publicación'));
    const unmentionBtn = screen.getByRole('button', { name: /Dejar de mencionarme/i });
    fireEvent.click(unmentionBtn);

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/publications/reply-c/unmention', {}));
    const updated = publicationIdentityMap.get('reply-c');
    expect(updated?.reply_mentions?.map((m) => m.username)).toEqual(['user_b']);
    expect(updated?.unmentioned_usernames).toContain('user_a');
    expect(updated?.is_unmentioned_in_thread).toBe(true);
  });

  it('shows accumulated reply preview in ReplyComposer excluding viewer and unmentioned users', () => {
    const qc = new QueryClient();
    const parent: Publication = {
      ...mkReply('reply-c', 'root-a'),
      content: 'Mencionando a @user_d',
      unmentioned_usernames: ['user_b'],
    };

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ReplyComposer targetId="reply-c" parentPublication={parent} onSubmit={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Respondiendo a')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '@user_c' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '@user_d' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '@user_a' })).toBeNull();
    expect(screen.queryByRole('link', { name: '@user_b' })).toBeNull();
  });
});
