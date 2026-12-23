import React, { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { OnlineFollowedUser } from '@oomfy/shared';
import { PixelAvatar } from '../common/PixelAvatar.js';
import { useDarkOverlayChrome } from '../../hooks/useDarkOverlayChrome.js';

interface OnlineFollowingModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: OnlineFollowedUser[];
  isLoading: boolean;
  isLoaded: boolean;
  isError: boolean;
  onRetry: () => void;
}

export const OnlineFollowingModal: React.FC<OnlineFollowingModalProps> = ({
  isOpen, onClose, users, isLoading, isLoaded, isError, onRetry,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  useDarkOverlayChrome(isOpen, { mode: 'scrim', opacity: 0.8 });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!isOpen && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [isOpen]);

  // Fallback obligatorio de light-dismiss para navegadores sin HTMLDialogElement.closedBy (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => { pressedOutside = isOutside(e); };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        pressedOutside = false;
        if (typeof dialog.close === 'function') dialog.close();
        else onClose();
      }
    };
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  return (
    <dialog ref={dialogRef} {...({ closedby: 'any' } as Record<string, string>)} aria-labelledby={titleId} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }} className="oomfy-online-dialog m-auto w-[calc(100%-1.5rem)] max-w-md p-0 bg-dark-bg text-dark-text border-2 border-dark-border shadow-pixel font-mono backdrop:bg-black/80">
      {isOpen && (
        <>
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-dark-border bg-dark-card/60">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 bg-brand-400 inline-block flex-shrink-0" aria-hidden="true" />
              <h1 id={titleId} className="text-xs font-bold uppercase tracking-wider text-white truncate">Conectados</h1>
              <span className="text-[10px] font-bold text-brand-400 px-1.5 py-0.5 border border-brand-500/40 bg-brand-500/10 tabular-nums">{users.length}</span>
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar lista de conectados" className="min-w-[40px] min-h-[40px] -mr-2 flex items-center justify-center text-dark-muted hover:text-white active:bg-dark-card/80 transition-colors touch-manipulation">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="max-h-[65dvh] overflow-y-auto overscroll-contain">
            {isLoading && !isLoaded && users.length === 0 ? (
              <p role="status" className="px-4 py-6 text-center text-xs text-dark-muted font-sans">Buscando oomfies conectados...</p>
            ) : isError && users.length === 0 ? (
              <div className="px-4 py-6 text-center flex flex-col items-center gap-3">
                <p className="text-xs text-red-400 font-sans">No se pudo cargar la lista de conectados.</p>
                <button type="button" onClick={onRetry} className="px-3 py-1.5 text-xs font-bold border border-dark-border hover:border-brand-500 text-white uppercase pixel-button">Reintentar</button>
              </div>
            ) : users.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-dark-muted font-sans leading-relaxed">Ningún oomfie de los que sigues está conectado ahora.</p>
            ) : (
              <ul role="list" className="divide-y divide-dark-border/60">
                {users.map((u) => (
                  <li key={u.id}>
                    <Link to={`/${u.username}`} onClick={onClose} className="flex items-center gap-3 px-4 py-2.5 min-h-[52px] hover:bg-dark-card active:bg-dark-card transition-colors min-w-0 touch-manipulation">
                      <div className="relative flex-shrink-0">
                        <PixelAvatar src={u.icon_url} username={u.username} sizeClass="w-9 h-9" />
                        <span aria-hidden="true" className="w-2.5 h-2.5 bg-brand-400 border border-dark-bg absolute -bottom-0.5 -right-0.5" />
                      </div>
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="font-bold text-white truncate leading-tight">{u.name}</p>
                        <p className="text-[11px] text-dark-muted truncate leading-tight">@{u.username}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </dialog>
  );
};
