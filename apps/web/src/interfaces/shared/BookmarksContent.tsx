import React from 'react';
import { Bookmark } from 'lucide-react';
import { BookmarkFolderSidebar } from '../../components/bookmarks/BookmarkFolderSidebar.js';
import { BookmarkSortableList } from '../../components/bookmarks/BookmarkSortableList.js';
import { useBookmarksViewModel } from '../../hooks/useBookmarksViewModel.js';

type BookmarksViewModel = ReturnType<typeof useBookmarksViewModel>;

export const BookmarksContent: React.FC<{ vm: BookmarksViewModel }> = ({ vm }) => (
  <>
    <BookmarkFolderSidebar
      folders={vm.folders}
      selectedFolder={vm.selectedFolder}
      onSelectFolder={vm.handleSelectFolder}
      onCreateFolder={vm.handleCreateFolder}
      onRenameFolder={vm.handleRenameFolder}
      onDeleteFolder={vm.handleDeleteFolder}
    />

    {vm.isError ? (
      <div className="p-8 text-center text-xs text-red-400">
        <p>No se pudieron cargar tus publicaciones guardadas.</p>
        <button
          type="button"
          onClick={() => void vm.refetchBookmarks()}
          className="mt-3 px-3 py-1 border border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black font-bold pixel-button"
        >
          Reintentar
        </button>
      </div>
    ) : vm.isLoading ? (
      <div className="p-8 text-center text-xs text-dark-muted">Cargando guardados...</div>
    ) : vm.items.length > 0 ? (
      <BookmarkSortableList
        items={vm.items}
        folders={vm.folders}
        canReorder={vm.canReorder}
        onMoveFolder={vm.handleMoveFolder}
        onRemoveBookmark={vm.handleRemoveBookmark}
        onReorder={vm.handleReorder}
      />
    ) : (
      <div role="status" className="p-10 text-center text-xs text-dark-muted flex flex-col items-center gap-2">
        <Bookmark className="w-8 h-8 text-dark-muted/70" aria-hidden="true" />
        <p className="font-bold text-white">No hay publicaciones guardadas aquí.</p>
        <p className="font-sans">Guarda publicaciones desde el feed o muévelas a tus carpetas.</p>
      </div>
    )}
  </>
);
