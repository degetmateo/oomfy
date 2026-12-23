import { useEffect, useLayoutEffect, useRef } from 'react';

export function useNativeModalDialog(isOpen: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;

    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      if (!dialog.querySelector('[autofocus]') && dialog.tabIndex < 0 && typeof dialog.focus === 'function') {
        dialog.focus({ preventScroll: true });
      }
    }

    return () => {
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
    };
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };
    const handleClose = () => {
      if ('returnValue' in dialog) dialog.returnValue = '';
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);

    const hasNativeShowModal =
      typeof HTMLDialogElement !== 'undefined' &&
      typeof HTMLDialogElement.prototype.showModal === 'function';

    const handleKeyDownFallback = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onCloseRef.current();
      }
    };

    if (!hasNativeShowModal) {
      window.addEventListener('keydown', handleKeyDownFallback);
    }

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
      if (!hasNativeShowModal) {
        window.removeEventListener('keydown', handleKeyDownFallback);
      }
    };
  }, [isOpen]);

  return dialogRef;
}
