import React, { useEffect, useId, useRef, useState } from 'react';
import { Film, Image, Smile, X } from 'lucide-react';
import { ChatAttachEmojiTab } from './ChatAttachEmojiTab.js';
import { ChatAttachGifTab } from './ChatAttachGifTab.js';
import { ChatAttachImageTab } from './ChatAttachImageTab.js';

export type MobileAttachTab = 'emojis' | 'gifs' | 'images';

interface Props {
  id: string;
  isOpen: boolean;
  triggerRef: React.RefObject<HTMLButtonElement>;
  files: File[];
  gifsCount: number;
  maxTotal: number;
  remainingSlots: number;
  onClose: () => void;
  onSelectEmoji: (emoji: string) => void;
  onSelectGif: (url: string) => void;
  onPickImages: () => void;
  onRemoveFile: (index: number) => void;
  onPasteFromClipboard?: () => void;
  onEditFile?: (index: number) => void;
}

const TABS: Array<{ id: MobileAttachTab; label: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'emojis', label: 'Emotes/Emojis', Icon: Smile },
  { id: 'gifs', label: 'GIFs', Icon: Film },
  { id: 'images', label: 'Imágenes', Icon: Image },
];

export const ChatMobileAttachMenu: React.FC<Props> = ({
  id, isOpen, triggerRef, files, gifsCount, maxTotal, remainingSlots,
  onClose, onSelectEmoji, onSelectGif, onPickImages, onRemoveFile, onPasteFromClipboard, onEditFile,
}) => {
  const [activeTab, setActiveTab] = useState<MobileAttachTab>('emojis');
  const containerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!containerRef.current?.contains(target) && !triggerRef.current?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose, triggerRef]);

  if (!isOpen) return null;

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const move = (nextIdx: number) => {
      e.preventDefault();
      tabRefs.current[nextIdx]?.focus();
    };
    if (e.key === 'ArrowRight') move((idx + 1) % TABS.length);
    else if (e.key === 'ArrowLeft') move((idx - 1 + TABS.length) % TABS.length);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(TABS.length - 1);
  };

  return (
    <div id={id} ref={containerRef} className="md:hidden border-b border-dark-border bg-dark-card font-mono">
      <div className="flex items-center justify-between border-b border-dark-border bg-dark-bg/70 px-1.5">
        <div role="tablist" aria-label="Adjuntar en chat" {...({ focusgroup: 'tablist nomemory' } as any)} className="flex items-center overflow-x-auto">
          {TABS.map(({ id: tabId, label, Icon }, idx) => {
            const selected = activeTab === tabId;
            return (
              <button
                key={tabId}
                ref={(el) => { tabRefs.current[idx] = el; }}
                id={`${baseId}-${tabId}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                {...(selected ? { focusgroupstart: '' } : {})}
                onClick={() => setActiveTab(tabId)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="chat-attach-tab inline-flex items-center gap-1.5 px-2.5 py-2.5 text-[11px] font-bold text-dark-muted hover:text-white whitespace-nowrap"
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar menú de adjuntos" className="p-2 text-dark-muted hover:text-white flex-shrink-0">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div role="tabpanel" aria-labelledby={`${baseId}-emojis`} hidden={activeTab !== 'emojis'}>
        <div className="p-2.5"><ChatAttachEmojiTab onSelectEmoji={onSelectEmoji} /></div>
      </div>
      <div role="tabpanel" aria-labelledby={`${baseId}-gifs`} hidden={activeTab !== 'gifs'}>
        <div className="p-2.5"><ChatAttachGifTab isActive={isOpen && activeTab === 'gifs'} gifsCount={gifsCount} remainingSlots={remainingSlots} onSelectGif={onSelectGif} /></div>
      </div>
      <div role="tabpanel" aria-labelledby={`${baseId}-images`} hidden={activeTab !== 'images'}>
        <div className="p-2.5"><ChatAttachImageTab files={files} gifsCount={gifsCount} maxTotal={maxTotal} remainingSlots={remainingSlots} onPickImages={onPickImages} onRemoveFile={onRemoveFile} onPasteFromClipboard={onPasteFromClipboard} onEditFile={onEditFile} /></div>
      </div>
    </div>
  );
};
