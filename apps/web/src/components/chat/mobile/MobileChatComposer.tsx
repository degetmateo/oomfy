import React, { useState, useRef, useEffect, useId } from 'react';
import { Plus, Send, X } from 'lucide-react';
import { LIMITS } from '@oomfy/shared';
import { useAuthStore } from '../../../stores/authStore.js';
import { ComposerAutocompleteMenu } from '../../common/ComposerAutocompleteMenu.js';
import { ComposerAttachmentPreviews } from '../../common/ComposerAttachmentPreviews.js';
import { ComposerDropFeedback, ComposerDropOverlay } from '../../common/ComposerDropOverlay.js';
import { ImageCropperModal } from '../../common/ImageCropperModal.js';
import { ChatReplyBanner } from '../ChatReplyBanner.js';
import { ChatMobileAttachMenu } from '../ChatMobileAttachMenu.js';
import { OutgoingChatPayload } from '../ChatInputBar.js';
import { useComposerMedia } from '../../../hooks/useComposerMedia.js';
import { useChatImageCrop } from '../../../hooks/useChatImageCrop.js';
import { useComposerAutocomplete } from '../../../hooks/useComposerAutocomplete.js';
import { scheduleFileInputReset } from '../../../utils/localImageFileHelper.js';

interface Props {
  replyingTo: any | null;
  isKeyboardOpen: boolean;
  onCancelReply: () => void;
  onSendMessage: (payload: OutgoingChatPayload) => Promise<void> | void;
  onTyping: () => void;
  onInputFocus?: () => void;
}

export const MobileChatComposer: React.FC<Props> = ({
  replyingTo, isKeyboardOpen, onCancelReply, onSendMessage, onTyping, onInputFocus,
}) => {
  const [content, setContent] = useState('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const mobileMenuId = useId();
  const maxLen = useAuthStore((s) => s.user?.role === 'admin') ? undefined : LIMITS.MESSAGE_CONTENT_MAX;
  const media = useComposerMedia({ allowCrop: false, maxGifs: 1, maxTotal: 4, maxLength: maxLen });
  const chatCrop = useChatImageCrop(media.files, media.replaceFile);
  const ac = useComposerAutocomplete(content, setContent, media.textareaRef, media.textareaEl, maxLen);

  useEffect(() => {
    const el = media.textareaRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 112)}px`; }
  }, [content, media.textareaRef]);

  useEffect(() => {
    if (replyingTo) requestAnimationFrame(() => media.textareaRef.current?.focus({ preventScroll: true }));
  }, [replyingTo, media.textareaRef]);

  const hasPayload = Boolean(content.trim() || media.files.length > 0 || media.gifs.length > 0);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasPayload) return;
    const payload: OutgoingChatPayload = {
      content: content.trim(), files: [...media.files], gifUrl: media.gifs[0] || null,
      replyToId: replyingTo?.id || null, replyTo: replyingTo,
    };
    setContent('');
    chatCrop.closeCropper();
    media.clearMedia();
    setIsMobileMenuOpen(false);
    onCancelReply();
    if (media.textareaRef.current) {
      media.textareaRef.current.style.height = 'auto';
      media.textareaRef.current.focus({ preventScroll: true });
    }
    requestAnimationFrame(() => media.textareaRef.current?.focus({ preventScroll: true }));
    void onSendMessage(payload);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || (ac.isOpen && ac.items.length > 0)) return;
    if (e.key === 'Escape' && replyingTo && !isMobileMenuOpen && !chatCrop.isOpen) {
      e.preventDefault();
      onCancelReply();
      return;
    }
    const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    if (e.key === 'Enter' && !isTouch && !e.shiftKey) { e.preventDefault(); handleSubmit(); }
  };

  return (
    <div {...media.dragProps} className={`mobile-chat-composer border-t border-dark-border bg-dark-bg flex flex-col flex-shrink-0 font-mono relative ${isKeyboardOpen ? 'pb-0' : 'pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]'}`}>
      <ComposerDropOverlay isDragging={media.isDraggingMedia} remainingSlots={media.remainingSlots} maxTotal={media.maxTotal} compact />
      <ChatReplyBanner replyingTo={replyingTo} onCancel={onCancelReply} />
      <ComposerDropFeedback message={media.dropFeedback} compact />
      <ComposerAttachmentPreviews variant="compact" files={media.files} gifs={media.gifs} onRemoveFile={media.removeFile} onRemoveGif={media.removeGif} onEditFile={chatCrop.openCropper} />
      {isMobileMenuOpen && (
        <ChatMobileAttachMenu
          id={mobileMenuId} isOpen={isMobileMenuOpen} triggerRef={mobileMenuBtnRef}
          files={media.files} gifsCount={media.gifs.length} maxTotal={media.maxTotal} remainingSlots={media.remainingSlots}
          onClose={() => setIsMobileMenuOpen(false)}
          onSelectEmoji={(emoji) => media.insertEmoji(emoji, content, setContent)}
          onSelectGif={(url) => { media.attachGifUrl(url); setIsMobileMenuOpen(false); }}
          onPickImages={() => fileInputRef.current?.click()} onRemoveFile={media.removeFile}
          onPasteFromClipboard={async () => { const ok = await media.pasteFromClipboard(); if (ok) setIsMobileMenuOpen(false); }}
          onEditFile={(idx) => { setIsMobileMenuOpen(false); chatCrop.openCropper(idx); }}
        />
      )}
      <form onSubmit={handleSubmit} className="p-2 flex items-end gap-1.5 relative">
        <input ref={fileInputRef} type="file" accept="image/*" multiple aria-label="Adjuntar imagen" className="hidden"
          onClick={(e) => { e.currentTarget.value = ''; }}
          onChange={(e) => { media.attachFiles(Array.from(e.target.files || [])); scheduleFileInputReset(e.currentTarget); setIsMobileMenuOpen(false); }} />
        <button
          ref={mobileMenuBtnRef} type="button" onClick={() => setIsMobileMenuOpen((v) => !v)}
          aria-expanded={isMobileMenuOpen} aria-controls={mobileMenuId} aria-label="Adjuntar emotes, GIFs o imágenes"
          className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded transition-colors flex-shrink-0 ${isMobileMenuOpen ? 'text-brand-400 bg-dark-card' : 'text-dark-muted hover:text-brand-400 hover:bg-dark-card'}`}
        >
          {isMobileMenuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Plus className="w-5 h-5" aria-hidden="true" />}
        </button>
        <label htmlFor={inputId} className="sr-only">Escribe un mensaje</label>
        <textarea
          id={inputId} name="message" enterKeyHint="send" ref={media.attachTextareaRef} rows={1} maxLength={maxLen}
          value={content} onChange={(e) => { setContent(e.target.value); onTyping(); }} onKeyDown={handleKeyDown}
          onPaste={media.handlePaste} onFocus={() => { setIsMobileMenuOpen(false); onInputFocus?.(); }} placeholder="Escribe un mensaje..."
          className="flex-1 min-w-0 min-h-[44px] px-3 py-2.5 bg-dark-card border border-dark-border text-base text-white focus:outline-none focus:border-brand-500 font-sans resize-none max-h-28 overflow-y-auto leading-relaxed"
        />
        <button type="submit" disabled={!hasPayload} onPointerDown={(e) => { if (hasPayload) e.preventDefault(); }} aria-label="Enviar mensaje"
          className="min-w-[44px] min-h-[44px] px-3 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black font-bold text-xs pixel-button flex items-center justify-center font-mono flex-shrink-0">
          <Send className="w-5 h-5" aria-hidden="true" />
        </button>
      </form>
      <ImageCropperModal file={chatCrop.editingFile} isOpen={chatCrop.isOpen} aspectRatio="free" title="Recortar imagen" allowAspectChange onCrop={chatCrop.confirmCrop} onClose={chatCrop.closeCropper} />
      <ComposerAutocompleteMenu isOpen={ac.isOpen} mode={ac.mode} items={ac.items} activeIndex={ac.activeIndex} isSearching={ac.isSearching} anchorRef={media.textareaRef} preferredPosition="top" onSelect={ac.selectItem} onHoverIndex={ac.setActiveIndex} />
    </div>
  );
};
