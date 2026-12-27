/**
 * Centralized, Scoped Keyboard Shortcut Manager
 * Eliminates scattered window keydown listeners, guards editable inputs,
 * enforces priority scopes (modal/dropdown > editor > global), and prevents
 * default browser behavior only when a registered binding matches.
 */

export type ShortcutScope = 'global' | 'editor' | 'presets';

export interface ShortcutBinding {
  id: string;
  scope: ShortcutScope;
  /** Lowercase key name or physical digit/letter match (e.g. 'l', ']', 'ArrowUp', '1') */
  match: (e: KeyboardEvent) => boolean;
  /** Return false to allow event to fall through without preventDefault */
  run: (e: KeyboardEvent) => boolean | void;
  preventDefault?: boolean;
  /** Allow firing when focus is on non-text controls like range sliders / buttons */
  allowOnRange?: boolean;
  description: string;
}

export function isTextEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type.toLowerCase();
    // Only keep native undo/shortcuts on real text fields (not sliders, number steppers, colors, buttons)
    return type === 'text' || type === 'search' || type === 'email' || type === 'password' || type === 'url';
  }
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function matchDigit(e: KeyboardEvent, digit: number): boolean {
  return e.code === `Digit${digit}` || e.key === String(digit);
}

export function matchLetter(e: KeyboardEvent, letter: string): boolean {
  const lower = letter.toLowerCase();
  return e.code === `Key${letter.toUpperCase()}` || e.key.toLowerCase() === lower;
}

export function noMod(e: KeyboardEvent): boolean {
  return !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
}

export function altOnly(e: KeyboardEvent): boolean {
  return e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
}

export function altShiftOnly(e: KeyboardEvent): boolean {
  return e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey;
}

export function shiftOnly(e: KeyboardEvent): boolean {
  return e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
}

export function ctrlOrMeta(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey;
}

const SCOPE_PRIORITY: Record<ShortcutScope, number> = {
  presets: 3,
  editor: 2,
  global: 1,
};

export function attachShortcutManager(
  getActiveScopes: () => ShortcutScope[],
  getBindings: () => ShortcutBinding[]
): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    const isText = isTextEditableTarget(e.target);
    const isAnyInput = isEditableTarget(e.target);

    const active = new Set(getActiveScopes());
    const candidates = getBindings()
      .filter((b) => active.has(b.scope))
      .sort((a, b) => SCOPE_PRIORITY[b.scope] - SCOPE_PRIORITY[a.scope]);

    for (const binding of candidates) {
      if (isText) continue;
      if (isAnyInput && !binding.allowOnRange) continue;
      if (!binding.match(e)) continue;
      const handled = binding.run(e);
      if (handled === false) continue;
      if (binding.preventDefault !== false) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
  };

  // Capture phase ensures app shortcuts (like Ctrl+Z) fire reliably before native menu accelerators
  window.addEventListener('keydown', onKeyDown, true);
  return () => window.removeEventListener('keydown', onKeyDown, true);
}
