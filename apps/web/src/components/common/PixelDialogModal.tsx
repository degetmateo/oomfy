import React from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, Info } from 'lucide-react';
import { useDialogStore } from '../../stores/dialogStore.js';
import { useDarkOverlayChrome } from '../../hooks/useDarkOverlayChrome.js';
import { useNativeModalDialog } from '../../interfaces/shared/useNativeModalDialog.js';

export const PixelDialogModal: React.FC = () => {
  const {
    isOpen,
    title,
    message,
    type,
    confirmText,
    cancelText,
    handleConfirm,
    handleCancel,
  } = useDialogStore();
  const dialogRef = useNativeModalDialog(isOpen, handleCancel, { lightDismiss: true });
  useDarkOverlayChrome(isOpen, { mode: 'scrim', opacity: 0.8 });

  if (!isOpen) return null;

  const modal = (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      role={type === 'alert' || type === 'danger' ? 'alertdialog' : undefined}
      aria-labelledby="pixel-dialog-title"
      aria-describedby="pixel-dialog-message"
      data-no-card-nav="true"
      data-no-swipe="true"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          handleConfirm();
        }
      }}
      className="oomfy-pixel-dialog m-auto w-[calc(100%-2rem)] max-w-sm p-0 bg-dark-bg text-dark-text border-2 border-dark-border shadow-pixel overflow-hidden font-mono"
    >
      <div className="flex items-center justify-between p-3 border-b border-dark-border bg-dark-card/60">
        <div className="flex items-center gap-2 min-w-0">
          {type === 'danger' ? (
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" aria-hidden="true" />
          ) : (
            <Info className="w-4 h-4 text-brand-400 flex-shrink-0" aria-hidden="true" />
          )}
          <h1 id="pixel-dialog-title" className="font-bold text-xs text-white uppercase tracking-wider truncate">{title}</h1>
        </div>
        <button type="button" onClick={handleCancel} aria-label="Cerrar" className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center hover:bg-dark-border text-dark-muted hover:text-white transition-colors">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div id="pixel-dialog-message" className="p-4 text-xs text-dark-text whitespace-pre-line leading-relaxed font-sans max-h-[60dvh] overflow-y-auto overscroll-contain">
        {message}
      </div>

      <div className="flex items-center justify-end gap-2 p-3 border-t border-dark-border bg-dark-card/30">
        {type !== 'alert' && (
          <button
            type="button"
            autoFocus={type === 'danger'}
            onClick={handleCancel}
            className="min-h-[44px] px-3 py-1.5 text-xs font-bold text-dark-text hover:text-white bg-dark-card border border-dark-border hover:border-dark-muted transition-colors pixel-button"
          >
            {cancelText}
          </button>
        )}
        <button
          type="button"
          autoFocus={type !== 'danger'}
          onClick={handleConfirm}
          className={`min-h-[44px] px-4 py-1.5 text-xs font-bold transition-colors pixel-button ${
            type === 'danger'
              ? 'bg-red-500 text-white hover:bg-red-600 border border-red-400'
              : 'bg-brand-500 text-black hover:bg-brand-400 border border-brand-400'
          }`}
        >
          {confirmText}
        </button>
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

