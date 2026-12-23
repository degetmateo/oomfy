import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BookmarkEntry, Publication } from '@oomfy/shared';
import { BookmarkSortableList } from './BookmarkSortableList.js';

const NOW = new Date().toISOString();

function createPublication(overrides: Partial<Publication> = {}): Publication {
  return {
    id: '019e6d84-f0de-74f8-8517-book00000001',
    author: {
      id: 'author-1',
      username: 'logneko',
      name: 'logneko',
      role: 'member',
      icon_url: null,
      banner_url: null,
    },
    type: 'default',
    content: 'Publicación guardada de prueba',
    created_at: NOW,
    parent_publication_id: null,
    root_publication_id: null,
    upvotes_count: 1,
    shares_count: 0,
    quotes_count: 0,
    comments_count: 0,
    ...overrides,
  };
}

function createBookmark(publication: Publication): BookmarkEntry {
  return {
    id: `bm-${publication.id}`,
    user_id: 'user-1',
    publication_id: publication.id,
    folder_id: null,
    position: 0,
    created_at: NOW,
    updated_at: NOW,
    publication,
  };
}

function renderList(items: BookmarkEntry[]) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BookmarkSortableList
          items={items}
          folders={[]}
          canReorder={false}
          onMoveFolder={vi.fn()}
          onRemoveBookmark={vi.fn()}
          onReorder={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('BookmarkSortableList', () => {
  it('hides the thread connector line for saved replies', () => {
    const parent = createPublication({
      id: '019e6d84-f0de-74f8-8517-parent000001',
      author: {
        id: 'author-parent',
        username: 'buenardo_bro',
        name: 'Buenardo',
        role: 'member',
        icon_url: null,
        banner_url: null,
      },
    });
    const reply = createPublication({
      type: 'reply',
      content: 'ya esta en github',
      parent_publication_id: parent.id,
      root_publication_id: parent.id,
      target_publication: parent,
    });

    const { container } = renderList([createBookmark(reply)]);

    expect(screen.getByText('ya esta en github')).toBeInTheDocument();
    expect(screen.getByText('En respuesta a')).toBeInTheDocument();
    expect(screen.getByText('@buenardo_bro')).toBeInTheDocument();
    expect(container.querySelector('.w-0\\.5.flex-1.bg-dark-border')).toBeNull();
  });

  it('hides author thread preview and connector line for saved posts', () => {
    const previewItem = createPublication({
      id: '019e6d84-f0de-74f8-8517-preview00001',
      content: 'Continuación oculta del hilo',
    });
    const post = createPublication({
      id: '019e6d84-f0de-74f8-8517-book00000002',
      content: 'Post raíz guardado',
      author_thread_preview: [previewItem],
      author_thread_remaining_count: 1,
    });

    const { container } = renderList([createBookmark(post)]);

    expect(screen.getByText('Post raíz guardado')).toBeInTheDocument();
    expect(screen.queryByText('Continuación oculta del hilo')).not.toBeInTheDocument();
    expect(container.querySelector('.w-0\\.5.flex-1.bg-dark-border')).toBeNull();
  });
});
