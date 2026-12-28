import { useEffect, useLayoutEffect, useRef } from 'react';

export interface NativeModalDialogOptions {
  lightDismiss?: boolean;
}

function isPointerOutsideDialog(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

export function useNativeModalDialog(
  isOpen: boolean,
  onClose: () => void,
  options?: NativeModalDialogOptions
) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  const closingFromCleanupRef = useRef(false);
  const lightDismiss = Boolean(options?.lightDismiss);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;

    closingFromCleanupRef.current = false;
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      if (!dialog.querySelector('[autofocus]') && dialog.tabIndex < 0 && typeof dialog.focus === 'function') {
        dialog.focus({ preventScroll: true });
      }
    }

    return () => {
      closingFromCleanupRef.current = true;
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
      closingFromCleanupRef.current = false;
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
      if (closingFromCleanupRef.current || dialog.open) return;
      onCloseRef.current();
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);

    const hasNativeShowModal =
      typeof HTMLDialogElement !== 'undefined' &&
      typeof HTMLDialogElement.prototype.showModal === 'function';

    const handleKeyDownFallback = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const openDialogs = document.querySelectorAll('dialog[open]');
      if (openDialogs[openDialogs.length - 1] !== dialog) return;
      onCloseRef.current();
    };

    if (!hasNativeShowModal) window.addEventListener('keydown', handleKeyDownFallback);

    const needsLightDismissFallback =
      lightDismiss &&
      (typeof HTMLDialogElement === 'undefined' || !('closedBy' in HTMLDialogElement.prototype));

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => { pressedOutside = isPointerOutsideDialog(e, dialog); };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isPointerOutsideDialog(e, dialog)) {
        pressedOutside = false;
        onCloseRef.current();
        return;
      }
      pressedOutside = false;
    };

    if (needsLightDismissFallback) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
      if (!hasNativeShowModal) window.removeEventListener('keydown', handleKeyDownFallback);
      if (needsLightDismissFallback) {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      }
    };
  }, [isOpen, lightDismiss]);

  return dialogRef;
}
