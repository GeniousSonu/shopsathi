/**
 * Keeps an installed Tillivo up to date without ever interrupting a sale.
 *
 * Why this is hand-rolled rather than left to `registerType: 'autoUpdate'`:
 * an auto-updating service worker calls `skipWaiting()` and takes control of the page that
 * is already running, and Workbox then deletes the previous precached assets. The old page
 * keeps executing old JavaScript whose lazily-loaded chunks have just been removed, so a
 * route the shopkeeper had not opened yet can fail — offline, mid-bill, with no way back.
 * So the new worker is left waiting, and this module decides when to let it through:
 *
 * - checks on launch, when the window regains focus, when the network returns, and on a
 *   timer, because an installed app can stay open for days and would otherwise never ask;
 * - applies the update immediately if nothing would be lost;
 * - if a bill is in progress, holds it and lets the UI offer it, then applies it as soon as
 *   the sale is finished.
 *
 * Reloading is what actually swaps the running code, so it happens only once the new worker
 * has taken control (`controllerchange`).
 */

import { isAppBusy, subscribeToBusy } from './appBusy';

export type UpdateStatus =
  /** No update known. */
  | 'idle'
  /** A check is in flight. */
  | 'checking'
  /** A new version is downloaded and waiting to be applied. */
  | 'ready'
  /** Applying: the new worker is taking over and the page is about to reload. */
  | 'applying'
  /** This browser has no service worker (or it is not registered yet). */
  | 'unsupported';

export interface UpdateState {
  status: UpdateStatus;
  /** When the last successful check finished. */
  lastCheckedAt: string | null;
  /** True when an update is held back because a sale is in progress. */
  heldForBusy: boolean;
}

/** How often to look for a new version while the app stays open. */
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** Ignore focus/online churn: do not check more than once a minute. */
const MIN_CHECK_GAP_MS = 60 * 1000;
const LAST_CHECKED_KEY = 'tillivo.pwa.lastUpdateCheck';

let registration: ServiceWorkerRegistration | null = null;
let state: UpdateState = {
  status: 'idle',
  lastCheckedAt: readLastChecked(),
  heldForBusy: false,
};
let started = false;
let lastCheckAttemptAt = 0;
let reloading = false;
let timer: ReturnType<typeof setInterval> | null = null;

const listeners = new Set<(next: UpdateState) => void>();

function readLastChecked(): string | null {
  try {
    return localStorage.getItem(LAST_CHECKED_KEY);
  } catch {
    return null;
  }
}

function writeLastChecked(iso: string): void {
  try {
    localStorage.setItem(LAST_CHECKED_KEY, iso);
  } catch {
    // Storage can be refused; the in-memory value still drives the UI this session.
  }
}

function setState(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener(state);
}

export function getUpdateState(): UpdateState {
  return state;
}

export function subscribeToUpdates(listener: (next: UpdateState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function supported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

/** A waiting worker is a downloaded update that has not been allowed to take over yet. */
function waitingWorker(): ServiceWorker | null {
  return registration?.waiting ?? null;
}

/**
 * True only for a genuine update. A worker also sits in `waiting` during the very first
 * install, when there is no controller yet; letting that through would reload the page on
 * the shopkeeper's first ever visit for no reason.
 */
function hasPendingUpdate(): boolean {
  return Boolean(waitingWorker() && navigator.serviceWorker.controller);
}

function onUpdateFound(): void {
  const installing = registration?.installing;
  if (!installing) return;
  installing.addEventListener('statechange', () => {
    if (installing.state === 'installed' && navigator.serviceWorker.controller) {
      // Installed while a controller already exists => this is an update, not a first install.
      noteUpdateReady();
    }
  });
}

function noteUpdateReady(): void {
  if (isAppBusy()) {
    setState({ status: 'ready', heldForBusy: true });
    return;
  }
  setState({ status: 'ready', heldForBusy: false });
  void applyUpdate();
}

/**
 * Let the waiting worker take over, then reload once it has. Safe to call repeatedly.
 */
export async function applyUpdate(): Promise<void> {
  const waiting = waitingWorker();
  if (!waiting) {
    // Nothing waiting: a plain reload is the best we can do and is still correct.
    if (state.status === 'ready') reloadOnce();
    return;
  }
  setState({ status: 'applying', heldForBusy: false });
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

function reloadOnce(): void {
  if (reloading) return;
  reloading = true;
  window.location.reload();
}

/** Ask the browser whether a new version exists. */
export async function checkForUpdates(force = false): Promise<void> {
  if (!supported() || !registration) return;
  const now = Date.now();
  if (!force && now - lastCheckAttemptAt < MIN_CHECK_GAP_MS) return;
  lastCheckAttemptAt = now;

  // An offline check always fails; skip it rather than show a scary state.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const previous = state.status;
  if (previous !== 'ready' && previous !== 'applying') setState({ status: 'checking' });
  try {
    await registration.update();
    const iso = new Date().toISOString();
    writeLastChecked(iso);
    // `update()` resolving does not mean a new version exists; `updatefound` says that.
    if (hasPendingUpdate()) {
      setState({ lastCheckedAt: iso });
      noteUpdateReady();
    } else if (state.status === 'checking') {
      setState({ status: 'idle', lastCheckedAt: iso });
    } else {
      setState({ lastCheckedAt: iso });
    }
  } catch {
    // A failed check is not worth telling the shopkeeper about; it retries on its own.
    if (state.status === 'checking') setState({ status: 'idle' });
  }
}

/**
 * Start watching for updates. Call once after the app mounts.
 * `getRegistration` is injectable so this can be unit-tested without a real worker.
 */
export function initAppUpdates(
  getRegistration: () => Promise<ServiceWorkerRegistration | null | undefined> = () =>
    navigator.serviceWorker.ready,
): void {
  if (started) return;
  if (!supported()) {
    setState({ status: 'unsupported' });
    return;
  }
  started = true;

  // When the new worker takes control the page must reload to run its code.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (state.status === 'applying') reloadOnce();
  });

  // If a sale ends while an update is held, apply it then — no tap needed.
  subscribeToBusy((busy) => {
    if (!busy && state.status === 'ready' && state.heldForBusy) {
      void applyUpdate();
    }
  });

  void getRegistration()
    .then((reg) => {
      if (!reg) {
        setState({ status: 'unsupported' });
        return;
      }
      registration = reg;

      // A worker may already be waiting from a previous visit.
      if (hasPendingUpdate()) noteUpdateReady();

      reg.addEventListener('updatefound', onUpdateFound);

      // An installed app can stay open for days, so poll as well as react to events.
      timer = setInterval(() => void checkForUpdates(), CHECK_INTERVAL_MS);
      window.addEventListener('focus', () => void checkForUpdates());
      window.addEventListener('online', () => void checkForUpdates());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void checkForUpdates();
      });

      void checkForUpdates(true);
    })
    .catch(() => {
      setState({ status: 'unsupported' });
    });
}

/** Test seam: reset module state between tests. */
export function resetAppUpdatesForTests(): void {
  if (timer) clearInterval(timer);
  timer = null;
  registration = null;
  started = false;
  reloading = false;
  lastCheckAttemptAt = 0;
  listeners.clear();
  state = { status: 'idle', lastCheckedAt: null, heldForBusy: false };
}
