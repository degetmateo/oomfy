import { useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkEntry, BookmarkFolder } from '@oomfy/shared';
import { BookmarkApiService } from '../services/BookmarkApiService.js';
import { generateIdempotencyKey } from '../utils/idempotencyKey.js';
import { PublicationCacheService } from '../services/PublicationCacheService.js';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { useAuthStore } from '../stores/authStore.js';
import { useDialogStore } from '../stores/dialogStore.js';
import { useToastStore } from '../stores/toastStore.js';
import { useRevalidateOnViewResume } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from './useViewSearchParams.js';

export function useBookmarksViewModel() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const dialog = useDialogStore();
  const showToast = useToastStore((s) => s.showToast);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useViewSearchParams();
  const selectedFolder = searchParams.get('folder') || 'all';
  const pendingFolderKeysRef = useRef(new Map<string, string>());

  const handleSelectFolder = (folderId: string) => {
    setSearchParams(folderId === 'all' ? {} : { folder: folderId }, { replace: true });
  };

  const foldersQuery = useQuery<BookmarkFolder[]>({
    queryKey: ['bookmark-folders'],
    queryFn: () => BookmarkApiService.listFolders(),
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
  });

  const bookmarksQuery = useQuery<{ items: BookmarkEntry[]; hasMore: boolean }>({
    queryKey: ['bookmarks', selectedFolder],
    queryFn: async () => {
      const data = await BookmarkApiService.listBookmarks(selectedFolder, 50, 0);
      const pubs = data.items.map((i) => i.publication).filter(Boolean);
      if (pubs.length > 0) publicationIdentityMap.ingest(pubs, Date.now());
      return data;
    },
    enabled: isAuthenticated,
    staleTime: 30 * 1000,
  });

  const handleRefresh = () => Promise.all([foldersQuery.refetch(), bookmarksQuery.refetch()]);
  useRevalidateOnViewResume(handleRefresh, 60_000);

  const folders = foldersQuery.data || [];
  const items = bookmarksQuery.data?.items || [];
  const canReorder = selectedFolder !== 'all' && items.length > 1;

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
    queryClient.invalidateQueries({ queryKey: ['bookmark-folders'] });
  };

  const handleCreateFolder = async (name: string) => {
    const normalized = name.trim().toLowerCase();
    const key = pendingFolderKeysRef.current.get(normalized) || generateIdempotencyKey('bm-folder');
    pendingFolderKeysRef.current.set(normalized, key);
    try {
      const created = await BookmarkApiService.createFolder(name, key);
      pendingFolderKeysRef.current.delete(normalized);
      invalidateAll();
      if (created?.id) handleSelectFolder(created.id);
      showToast('Carpeta creada', 'success');
    } catch (err: unknown) {
      dialog.alert((err as Error)?.message || 'No se pudo crear la carpeta.', 'Error');
    }
  };

  const handleRenameFolder = async (folderId: string, name: string) => {
    try {
      await BookmarkApiService.renameFolder(folderId, name);
      invalidateAll();
      showToast('Carpeta renombrada', 'success');
    } catch (err: unknown) {
      dialog.alert((err as Error)?.message || 'No se pudo renombrar la carpeta.', 'Error');
    }
  };

  const handleDeleteFolder = async (folder: BookmarkFolder) => {
    const ok = await dialog.confirm({
      title: 'Eliminar carpeta',
      message: `¿Eliminar la carpeta "${folder.name}"? Sus publicaciones permanecerán guardadas en "Sin carpeta".`,
      isDanger: true,
      confirmText: 'Eliminar',
    });
    if (!ok) return;
    try {
      await BookmarkApiService.deleteFolder(folder.id);
      if (selectedFolder === folder.id) handleSelectFolder('all');
      invalidateAll();
      showToast('Carpeta eliminada', 'success');
    } catch (err: unknown) {
      dialog.alert((err as Error)?.message || 'No se pudo eliminar la carpeta.', 'Error');
    }
  };

  const handleMoveFolder = async (publicationId: string, folderId: string | null) => {
    try {
      await BookmarkApiService.moveBookmark(publicationId, folderId);
      invalidateAll();
      showToast('Publicación movida de carpeta', 'success');
    } catch (err: unknown) {
      dialog.alert((err as Error)?.message || 'No se pudo mover la publicación.', 'Error');
    }
  };

  const handleRemoveBookmark = async (publicationId: string) => {
    try {
      await BookmarkApiService.removeBookmark(publicationId);
      PublicationCacheService.applyPatch(queryClient, publicationId, (p) => ({ ...p, is_bookmarked: false }));
      invalidateAll();
      showToast('Publicación quitada de guardados', 'success');
    } catch (err: unknown) {
      dialog.alert((err as Error)?.message || 'No se pudo quitar de guardados.', 'Error');
    }
  };

  const handleReorder = async (orderedPublicationIds: string[]) => {
    const folderId = selectedFolder === 'unfiled' || selectedFolder === 'all' ? null : selectedFolder;
    const prev = queryClient.getQueryData<{ items: BookmarkEntry[]; hasMore: boolean }>(['bookmarks', selectedFolder]);
    if (prev?.items) {
      const byPubId = new Map(prev.items.map((item) => [item.publication_id, item]));
      const reordered = orderedPublicationIds.map((id) => byPubId.get(id)).filter(Boolean) as BookmarkEntry[];
      queryClient.setQueryData(['bookmarks', selectedFolder], { ...prev, items: reordered });
    }
    try {
      await BookmarkApiService.reorderBookmarks(folderId, orderedPublicationIds);
    } catch (err: unknown) {
      if (prev) queryClient.setQueryData(['bookmarks', selectedFolder], prev);
      dialog.alert((err as Error)?.message || 'No se pudo guardar el orden.', 'Error');
    }
  };

  return {
    isAuthenticated,
    folders,
    items,
    selectedFolder,
    canReorder,
    isLoading: bookmarksQuery.isLoading,
    isError: bookmarksQuery.isError,
    isRefreshing: bookmarksQuery.isFetching || foldersQuery.isFetching,
    refetchBookmarks: bookmarksQuery.refetch,
    handleRefresh,
    handleSelectFolder,
    handleCreateFolder,
    handleRenameFolder,
    handleDeleteFolder,
    handleMoveFolder,
    handleRemoveBookmark,
    handleReorder,
  };
}
