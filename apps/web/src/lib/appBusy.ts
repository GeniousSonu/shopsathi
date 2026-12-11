/**
 * Tracks whether the app is in the middle of something the shopkeeper would lose if the
 * page reloaded — above all a bill with items in the cart, which lives in React state only.
 *
 * The update manager reads this before applying a new version: updates install on their own,
 * but never on top of a sale in progress.
 */

const reasons = new Set<string>();
const listeners = new Set<(busy: boolean) => void>();

function emit(): void {
  const busy = reasons.size > 0;
  for (const listener of listeners) listener(busy);
}

/** Mark the app busy for `reason`. Returns a function that clears it. */
export function markBusy(reason: string): () => void {
  reasons.add(reason);
  emit();
  return () => {
    if (reasons.delete(reason)) emit();
  };
}

export function setBusy(reason: string, busy: boolean): void {
  const had = reasons.has(reason);
  if (busy) {
    reasons.add(reason);
  } else {
    reasons.delete(reason);
  }
  if (had !== busy) emit();
}

export function isAppBusy(): boolean {
  return reasons.size > 0;
}

export function busyReasons(): string[] {
  return [...reasons];
}

export function subscribeToBusy(listener: (busy: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test seam. */
export function resetBusyForTests(): void {
  reasons.clear();
  listeners.clear();
}
