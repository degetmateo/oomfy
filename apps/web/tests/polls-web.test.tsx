import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Publication } from '@oomfy/shared';
import { PublicationCreator } from '../src/components/publication/PublicationCreator.js';
import { PublicationPollCard } from '../src/components/publication/PublicationPollCard.js';
import { usePublicationModel } from '../src/hooks/usePublicationModel.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useToastStore } from '../src/stores/toastStore.js';
import { ApiClient } from '../src/services/api.js';

const basePost = (overrides: Partial<Publication> = {}): Publication => ({
  id: 'pub-poll-1',
  author: { id: 'u1', username: 'alice', name: 'Alice', role: 'member', icon_url: null, banner_url: null },
  type: 'default',
  content: '¿Qué prefieres?',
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
    options: [
      { id: 'opt-0', text: 'Café', votes_count: 0 },
      { id: 'opt-1', text: 'Té', votes_count: 0 },
    ],
    expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    duration_minutes: 60,
    total_votes: 0,
    is_expired: false,
    viewer_voted_option_id: null,
  },
  ...overrides,
});

const PollModelHarness: React.FC<{ initialPost: Publication }> = ({ initialPost }) => {
  const pub = usePublicationModel(initialPost) || initialPost;
  return pub.poll ? <PublicationPollCard postId={pub.id} poll={pub.poll} /> : null;
};

describe('Publication Polls Frontend (MVC & Composer)', () => {
  const makeQc = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

  beforeEach(() => {
    vi.restoreAllMocks();
    publicationIdentityMap.clear();
    useToastStore.setState({ toast: null });
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member' } as any,
    });
  });

  it('allows creating a poll with 2 to 6 options, validates min 10m / max 24h duration, and sends poll in FormData', async () => {
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: null });
    render(
      <MemoryRouter>
        <QueryClientProvider client={makeQc()}>
          <PublicationCreator />
        </QueryClientProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /^Encuesta$/i }));
    expect(screen.getByPlaceholderText('Opción 1')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Opción 2')).toBeInTheDocument();

    const addBtn = screen.getByRole('button', { name: /Añadir opción/i });
    for (let i = 0; i < 4; i++) fireEvent.click(addBtn);
    expect(screen.getByPlaceholderText('Opción 6')).toBeInTheDocument();
    expect(addBtn).toBeDisabled();

    for (let i = 6; i >= 3; i--) {
      fireEvent.click(screen.getByRole('button', { name: `Eliminar opción ${i}` }));
    }
    expect(screen.queryByPlaceholderText('Opción 3')).toBeNull();
    expect(screen.queryByRole('button', { name: /Eliminar opción 1/i })).toBeNull();

    // Invalid duration (< 10 min) blocks submit and shows alert
    fireEvent.change(screen.getByPlaceholderText('Opción 1'), { target: { value: 'Opción A' } });
    fireEvent.change(screen.getByPlaceholderText('Opción 2'), { target: { value: 'Opción B' } });
    fireEvent.change(screen.getByLabelText(/Horas \(0–24\)/i), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(/Minutos \(0–59\)/i), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    expect(postSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/10 minutos/i);

    // Valid preset 24 h submits poll JSON
    fireEvent.click(screen.getByRole('button', { name: '24 h' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
    expect(postSpy).toHaveBeenCalledTimes(1);
    const fd = postSpy.mock.calls[0][1] as FormData;
    expect(JSON.parse(String(fd.get('poll')))).toEqual({
      options: ['Opción A', 'Opción B'],
      duration_minutes: 1440,
    });
  });

  it('votes via PollController, displays counts & percentages, and syncs across mounted views', async () => {
    const post = basePost();
    const serverPoll = {
      options: [
        { id: 'opt-0', text: 'Café', votes_count: 3 },
        { id: 'opt-1', text: 'Té', votes_count: 1 },
      ],
      expires_at: post.poll!.expires_at,
      duration_minutes: 60,
      total_votes: 4,
      is_expired: false,
      viewer_voted_option_id: 'opt-0',
    };
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: serverPoll });

    render(
      <MemoryRouter>
        <QueryClientProvider client={makeQc()}>
          <PollModelHarness initialPost={post} />
          <PollModelHarness initialPost={post} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const radios = screen.getAllByRole('radio', { name: 'Café' });
    fireEvent.click(radios[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Votar' })[0]);

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/publications/pub-poll-1/poll/vote', { option_id: 'opt-0' }));

    await waitFor(() => {
      expect(screen.getAllByText('75%')).toHaveLength(2);
      expect(screen.getAllByText('25%')).toHaveLength(2);
      expect(screen.getAllByText('3 votos')).toHaveLength(2);
      expect(screen.getAllByText('1 voto')).toHaveLength(2);
      expect(screen.getAllByText('Tu voto')).toHaveLength(2);
    });
  });

  it('rolls back optimistic vote and shows error toast on API failure', async () => {
    const post = basePost({ id: 'pub-poll-err' });
    vi.spyOn(ApiClient, 'post').mockRejectedValue(new Error('Ya has votado en esta encuesta.'));

    render(
      <MemoryRouter>
        <QueryClientProvider client={makeQc()}>
          <PollModelHarness initialPost={post} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Té' }));
    fireEvent.click(screen.getByRole('button', { name: 'Votar' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Votar' })).toBeInTheDocument();
      expect(useToastStore.getState().toast?.message).toContain('Ya has votado');
    });
  });

  it('renders results immediately without voting form when poll has expired', () => {
    const expiredPost = basePost({
      id: 'pub-poll-exp',
      poll: {
        options: [
          { id: 'opt-0', text: 'Café', votes_count: 6 },
          { id: 'opt-1', text: 'Té', votes_count: 4 },
        ],
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        duration_minutes: 30,
        total_votes: 10,
        is_expired: true,
        viewer_voted_option_id: null,
      },
    });

    render(
      <MemoryRouter>
        <QueryClientProvider client={makeQc()}>
          <PollModelHarness initialPost={expiredPost} />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: 'Votar' })).toBeNull();
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByText(/Encuesta finalizada/i)).toBeInTheDocument();
  });
});
