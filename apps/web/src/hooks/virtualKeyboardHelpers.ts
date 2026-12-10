const NON_KEYBOARD_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'color',
  'button',
  'submit',
  'reset',
  'file',
]);

export function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type?.toLowerCase() || 'text';
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return el.isContentEditable;
}

export function clearTimerList(list: Array<ReturnType<typeof setTimeout>>): void {
  while (list.length > 0) {
    const id = list.pop();
    if (id !== undefined) clearTimeout(id);
  }
}

export function resetWindowScrollTop(): void {
  if (typeof window === 'undefined' || (window.scrollY || 0) === 0 || typeof window.scrollTo !== 'function') return;
  try {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, 0);
  }
}

export function resetLockedChatScroll(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const chatRoom =
    document.querySelector<HTMLElement>('.mobile-chat-room') ||
    document.querySelector<HTMLElement>('.mobile-chat-container');
  const hasVisibleChat =
    Boolean(chatRoom) &&
    !chatRoom?.classList.contains('hidden') &&
    !chatRoom?.closest('.spa-view-inactive');
  if (hasVisibleChat) resetWindowScrollTop();
}
