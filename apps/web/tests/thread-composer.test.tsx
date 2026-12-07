import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PublicationCreator } from '../src/components/publication/PublicationCreator.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { ApiClient } from '../src/services/api.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';

describe('PublicationCreator Thread Mode', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    publicationIdentityMap.clear();
    queryClient = new QueryClient();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'threader', name: 'Threader', role: 'member', icon_url: null, banner_url: null } as any,
    });
  });

  const renderCreator = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <PublicationCreator />
      </QueryClientProvider>
    );

  it('adds connected thread drafts on + click, manages focus, and moves poll off secondary posts', async () => {
    renderCreator();
    expect(screen.getByRole('button', { name: 'Encuesta' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Añadir publicación al hilo' }));
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publicar hilo' })).toBeInTheDocument();

    const secondTextarea = screen.getByLabelText('Publicación 2 de 2') as HTMLTextAreaElement;
    await waitFor(() => expect(document.activeElement).toBe(secondTextarea));
    expect(screen.queryByRole('button', { name: 'Encuesta' })).not.toBeInTheDocument();

    fireEvent.focus(screen.getByLabelText('Publicación 1 de 2'));
    expect(screen.getByRole('button', { name: 'Encuesta' })).toBeInTheDocument();
  });

  it('adds a 3rd post, removes middle post, and preserves remaining drafts', async () => {
    renderCreator();
    fireEvent.change(screen.getByPlaceholderText('¿Qué estás pensando?'), { target: { value: 'Primero' } });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir publicación al hilo' }));
    fireEvent.change(screen.getByLabelText('Publicación 2 de 2'), { target: { value: 'Segundo borrable' } });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir otra publicación al hilo' }));
    fireEvent.change(screen.getByLabelText('Publicación 3 de 3'), { target: { value: 'Tercero' } });

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar publicación 2 del hilo' }));

    expect(screen.getByText('Hilo · 2/25')).toBeInTheDocument();
    expect((screen.getByLabelText('Publicación 1 de 2') as HTMLTextAreaElement).value).toBe('Primero');
    expect((screen.getByLabelText('Publicación 2 de 2') as HTMLTextAreaElement).value).toBe('Tercero');
  });

  it('submits the entire thread in one POST /publications/threads call with Idempotency-Key and resets on success', async () => {
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({
      success: true,
      data: {
        root: {
          id: 'p-root',
          author: { id: 'u1', username: 'threader', name: 'Threader', role: 'member', icon_url: null, banner_url: null },
          type: 'default', content: 'Hilo 1', created_at: new Date().toISOString(),
          parent_publication_id: null, root_publication_id: null, images: [], embeds: [],
          upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 1,
          author_thread_preview: [], author_thread_remaining_count: 0,
        },
        publications: [
          { id: 'p-root', author: { id: 'u1', username: 'threader', name: 'Threader', role: 'member', icon_url: null, banner_url: null }, type: 'default', content: 'Hilo 1', created_at: new Date().toISOString(), parent_publication_id: null, root_publication_id: null, upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 1 },
          { id: 'p-2', author: { id: 'u1', username: 'threader', name: 'Threader', role: 'member', icon_url: null, banner_url: null }, type: 'reply', content: 'Hilo 2', created_at: new Date().toISOString(), parent_publication_id: 'p-root', root_publication_id: 'p-root', upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0 },
        ],
      },
    });

    const { container } = renderCreator();
    fireEvent.change(screen.getByPlaceholderText('¿Qué estás pensando?'), { target: { value: 'Hilo 1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir publicación al hilo' }));
    fireEvent.change(screen.getByLabelText('Publicación 2 de 2'), { target: { value: 'Hilo 2' } });

    const gifFile = new File(['gif'], 'clip.gif', { type: 'image/gif' });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [gifFile] } });

    fireEvent.click(screen.getByRole('button', { name: 'Publicar hilo' }));

    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
    expect(postSpy.mock.calls[0][0]).toBe('/publications/threads');
    const fd = postSpy.mock.calls[0][1] as FormData;
    expect(JSON.parse(fd.get('posts') as string)).toEqual([{ content: 'Hilo 1' }, { content: 'Hilo 2' }]);
    expect(fd.getAll('images_1')).toHaveLength(1);
    const headers = (postSpy.mock.calls[0][2] as any)?.headers;
    expect(headers?.['Idempotency-Key']).toBeTruthy();

    await waitFor(() => expect(screen.queryByText('Hilo · 2/25')).not.toBeInTheDocument());
    expect(publicationIdentityMap.get('p-root')).toBeDefined();
    expect(publicationIdentityMap.get('p-2')).toBeDefined();
  });

  it('preserves drafted thread content on failure so user can retry safely', async () => {
    const postSpy = vi.spyOn(ApiClient, 'post').mockRejectedValueOnce(new Error('Fallo de red'));
    renderCreator();

    fireEvent.change(screen.getByPlaceholderText('¿Qué estás pensando?'), { target: { value: 'Borrador 1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir publicación al hilo' }));
    fireEvent.change(screen.getByLabelText('Publicación 2 de 2'), { target: { value: 'Borrador 2' } });

    fireEvent.click(screen.getByRole('button', { name: 'Publicar hilo' }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));

    expect(screen.getByText('Hilo · 2/25')).toBeInTheDocument();
    expect((screen.getByLabelText('Publicación 1 de 2') as HTMLTextAreaElement).value).toBe('Borrador 1');
    expect((screen.getByLabelText('Publicación 2 de 2') as HTMLTextAreaElement).value).toBe('Borrador 2');
  });
});
