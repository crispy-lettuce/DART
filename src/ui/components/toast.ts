import { useSyncExternalStore } from 'react';

/**
 * One short message at a time at the foot of the screen, with an optional action such as Undo
 * (Modernist's "do the reversible thing, then offer Undo" in place of "Are you sure?").
 * Kept outside React so a screen can show one and then navigate away.
 */
export type Toast = {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  /** How long it stays, in ms, while not hovered or focused. */
  ms: number;
};

let current: Toast | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Shows a message, replacing any other. With an action it stays about ten seconds. Returns its id. */
export function showToast(text: string, action?: Toast['action']): number {
  const id = nextId++;
  current = action ? { id, text, action, ms: 10_000 } : { id, text, ms: 4_000 };
  emit();
  return id;
}

/** Takes the message away; with an id, only if that message is still the one shown. */
export function dismissToast(id?: number): void {
  if (!current || (id !== undefined && current.id !== id)) return;
  current = null;
  emit();
}

export function useToast(): Toast | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
