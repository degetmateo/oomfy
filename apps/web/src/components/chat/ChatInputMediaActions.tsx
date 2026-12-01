import React from 'react';
import { Image, Film, Smile, Plus, X } from 'lucide-react';
import { EmojiPickerMenu } from '../common/EmojiPickerMenu.js';

interface Props {
  totalAttachments: number;
  gifsCount: number;
  isEmojiOpen: boolean;
  isMobileMenuOpen: boolean;
  mobileMenuId: string;
  emojiBtnRef: React.RefObject<HTMLButtonElement>;
  mobileMenuBtnRef: React.RefObject<HTMLButtonElement>;
  onPickImages: () => void;
  onOpenGifModal: () => void;
  onToggleEmoji: () => void;
  onCloseEmoji: () => void;
  onSelectEmoji: (emoji: string) => void;
  onToggleMobileMenu: () => void;
}

export const ChatInputMediaActions: React.FC<Props> = ({
  totalAttachments, gifsCount, isEmojiOpen, isMobileMenuOpen, mobileMenuId,
  emojiBtnRef, mobileMenuBtnRef, onPickImages, onOpenGifModal,
  onToggleEmoji, onCloseEmoji, onSelectEmoji, onToggleMobileMenu,
}) => (
  <div className="flex items-center flex-shrink-0">
    <div className="flex sm:hidden items-center">
      <button
        ref={mobileMenuBtnRef}
        type="button"
        onClick={onToggleMobileMenu}
        aria-expanded={isMobileMenuOpen}
        aria-controls={mobileMenuId}
        aria-label="Adjuntar emotes, GIFs o imágenes"
        title="Adjuntar"
        className={`p-2 rounded transition-colors ${
          isMobileMenuOpen ? 'text-brand-400 bg-dark-card' : 'text-dark-muted hover:text-brand-400 hover:bg-dark-card'
        }`}
      >
        {isMobileMenuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Plus className="w-5 h-5" aria-hidden="true" />}
      </button>
    </div>

    <div className="hidden sm:flex items-center gap-1">
      <button
        type="button"
        onClick={onPickImages}
        disabled={totalAttachments >= 4}
        className="p-2.5 text-dark-muted hover:text-brand-400 hover:bg-dark-card rounded transition-colors disabled:opacity-40"
        title="Adjuntar imagen"
        aria-label="Adjuntar imagen"
      >
        <Image className="w-5 h-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onOpenGifModal}
        disabled={gifsCount > 0}
        className="p-2.5 text-dark-muted hover:text-brand-400 hover:bg-dark-card rounded transition-colors disabled:opacity-40"
        title="Buscar GIF"
        aria-label="Buscar GIF"
      >
        <Film className="w-5 h-5" aria-hidden="true" />
      </button>
      <div className="relative flex items-center justify-center">
        <button
          ref={emojiBtnRef}
          type="button"
          onClick={onToggleEmoji}
          aria-expanded={isEmojiOpen}
          className={`p-2.5 rounded transition-colors ${
            isEmojiOpen ? 'text-brand-400 bg-dark-card' : 'text-dark-muted hover:text-brand-400 hover:bg-dark-card'
          }`}
          title="Emojis"
          aria-label="Emojis"
        >
          <Smile className="w-5 h-5" aria-hidden="true" />
        </button>
        {isEmojiOpen && (
          <EmojiPickerMenu
            isOpen={isEmojiOpen}
            anchorRef={emojiBtnRef}
            onClose={onCloseEmoji}
            onSelectEmoji={onSelectEmoji}
            position="top"
          />
        )}
      </div>
    </div>
  </div>
);
