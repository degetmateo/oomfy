import { useSoundStore } from '../stores/soundStore.js';
import { SoundEngine } from './soundEngine.js';

const INTERACTIVE_SELECTOR =
  'button:not(:disabled), a[href], [role="button"]:not([aria-disabled="true"]), [role="menuitem"], [role="tab"], [role="option"], summary, select, input[type="radio"], input[type="checkbox"]';

const IGNORED_KEYS = new Set([
  'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
]);

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'password', 'url', 'tel', 'number', '']);

let attached = false;
let lastHoveredEl: Element | null = null;
let onPointerOverRef: ((e: PointerEvent) => void) | null = null;
let onPointerDownRef: ((e: PointerEvent) => void) | null = null;
let onKeyDownRef: ((e: KeyboardEvent) => void) | null = null;

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA') return !(target as HTMLTextAreaElement).disabled && !(target as HTMLTextAreaElement).readOnly;
  if (target.tagName === 'INPUT') {
    const input = target as HTMLInputElement;
    if (input.disabled || input.readOnly) return false;
    return TEXT_INPUT_TYPES.has((input.type || 'text').toLowerCase());
  }
  return false;
}

export function attachUiSoundFeedback(): void {
  if (typeof document === 'undefined' || attached) return;
  attached = true;

  onPointerOverRef = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const target = (e.target as Element | null)?.closest(INTERACTIVE_SELECTOR) ?? null;
    if (!target) {
      lastHoveredEl = null;
      return;
    }
    if (target === lastHoveredEl || target.closest('[data-no-ui-sound="true"]')) return;
    lastHoveredEl = target;
    const sound = useSoundStore.getState();
    if (sound.enabled && sound.uiHoverSound) {
      SoundEngine.playUiHover(sound.volume);
    }
  };

  onPointerDownRef = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = (e.target as Element | null)?.closest(INTERACTIVE_SELECTOR) ?? null;
    if (!target || target.closest('[data-no-ui-sound="true"]')) return;
    const sound = useSoundStore.getState();
    if (sound.enabled && sound.uiSelectSound) {
      SoundEngine.playUiSelect(sound.volume);
    }
  };

  onKeyDownRef = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || IGNORED_KEYS.has(e.key)) return;
    if (e.repeat && e.key !== 'Backspace') return;
    if (!isTextEntryTarget(e.target)) return;
    const sound = useSoundStore.getState();
    if (sound.enabled && sound.typingSound) {
      SoundEngine.playKeyTick(sound.volume);
    }
  };

  document.addEventListener('pointerover', onPointerOverRef, { passive: true });
  document.addEventListener('pointerdown', onPointerDownRef, { passive: true });
  document.addEventListener('keydown', onKeyDownRef, { passive: true });
}

export function detachUiSoundFeedbackForTests(): void {
  if (typeof document === 'undefined' || !attached) return;
  if (onPointerOverRef) document.removeEventListener('pointerover', onPointerOverRef);
  if (onPointerDownRef) document.removeEventListener('pointerdown', onPointerDownRef);
  if (onKeyDownRef) document.removeEventListener('keydown', onKeyDownRef);
  attached = false;
  lastHoveredEl = null;
  onPointerOverRef = null;
  onPointerDownRef = null;
  onKeyDownRef = null;
}
