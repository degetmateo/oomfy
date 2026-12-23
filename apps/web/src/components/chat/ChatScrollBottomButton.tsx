import React, { useEffect, useRef } from 'react';
import { ArrowDown } from 'lucide-react';

interface Props {
  visible: boolean;
  onClick: () => void;
}

export const ChatScrollBottomButton: React.FC<Props> = ({ visible, onClick }) => {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const lastScrollerRef = useRef<HTMLElement | null>(null);
  const hadFocusRef = useRef(false);
  const prevVisibleRef = useRef(visible);

  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (visible && buttonRef.current) {
      lastScrollerRef.current = buttonRef.current.closest('.relative')?.querySelector<HTMLElement>('.chat-scroll-container') ?? null;
    } else if (wasVisible && !visible) {
      const focusedNow = typeof document !== 'undefined' ? document.activeElement : null;
      if (hadFocusRef.current && (!focusedNow || focusedNow === document.body)) {
        const scroller = lastScrollerRef.current;
        if (scroller) {
          if (!scroller.hasAttribute('tabindex')) scroller.setAttribute('tabindex', '-1');
          scroller.focus({ preventScroll: true });
        }
      }
      hadFocusRef.current = false;
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="absolute bottom-3 right-4 z-20 pointer-events-auto animate-in fade-in zoom-in-95 duration-150">
      <button
        ref={buttonRef}
        type="button"
        onFocus={() => { hadFocusRef.current = true; }}
        onBlur={() => { hadFocusRef.current = false; }}
        onClick={onClick}
        className="p-2.5 rounded-full bg-dark-card/90 border border-dark-border text-brand-400 hover:text-white hover:border-brand-500 shadow-xl backdrop-blur-sm transition-all flex items-center justify-center pixel-button group"
        title="Volver a los mensajes recientes"
        aria-label="Volver a los mensajes recientes"
      >
        <ArrowDown className="w-4 h-4 transition-transform group-hover:translate-y-0.5" aria-hidden="true" />
      </button>
    </div>
  );
};
