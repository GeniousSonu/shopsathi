/**
 * Install affordance state for the PWA.
 *
 * The goal is that Settings always shows a correct, honest install state — never a dead
 * button and never nothing at all. Browsers make that harder than it sounds:
 *
 * - `beforeinstallprompt` fires once, early, and often BEFORE React has mounted, so it is
 *   captured here from `main.tsx` and replayed to subscribers.
 * - iOS Safari and Firefox never fire it at all, yet the app IS installable by hand, so
 *   those get step-by-step instructions instead of a button that cannot work.
 * - After a successful install the event never fires again, and a browser tab still reports
 *   `display-mode: browser`, so "installed" has to be remembered. If the event later fires
 *   again the app was uninstalled, so the remembered flag is cleared — it self-corrects.
 */

const INSTALLED_KEY = 'tillivo.pwa.installedAt';

export type InstallState =
  /** Running as an installed app, or known to be installed. */
  | 'installed'
  /** The browser offered a prompt we can show on tap. */
  | 'available'
  /** Installable, but only through the browser's own menu — show steps. */
  | 'manual'
  /** No install path (in-app webview, or a browser without one). */
  | 'unsupported';

export type InstallPlatform = 'ios' | 'android' | 'desktop';

export interface InstallStatus {
  state: InstallState;
  platform: InstallPlatform;
  /** True while running in a standalone window right now. */
  standalone: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let started = false;
const listeners = new Set<(status: InstallStatus) => void>();

function hasWindow(): boolean {
  return typeof window !== 'undefined';
}

function matches(query: string): boolean {
  return hasWindow() && typeof window.matchMedia === 'function'
    ? window.matchMedia(query).matches
    : false;
}

export function isStandalone(): boolean {
  if (!hasWindow()) return false;
  // iOS Safari predates the display-mode media query and uses its own flag.
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone;
  return (
    iosStandalone === true ||
    matches('(display-mode: standalone)') ||
    matches('(display-mode: minimal-ui)') ||
    matches('(display-mode: fullscreen)') ||
    matches('(display-mode: window-controls-overlay)')
  );
}

export function detectPlatform(): InstallPlatform {
  if (!hasWindow()) return 'desktop';
  const ua = window.navigator.userAgent;
  // iPadOS 13+ reports itself as a Mac, so a touch-capable "Mac" is really an iPad.
  const iPadOS = /Macintosh/.test(ua) && (window.navigator.maxTouchPoints ?? 0) > 1;
  if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

/**
 * An in-app browser (WhatsApp, Instagram, Facebook) cannot install anything, so offering
 * instructions there would send the shopkeeper in circles.
 */
function isInAppBrowser(): boolean {
  if (!hasWindow()) return false;
  return /FBAN|FBAV|Instagram|Line\/|Twitter|WhatsApp|WebView|wv\)/i.test(
    window.navigator.userAgent,
  );
}

function rememberInstalled(): void {
  try {
    localStorage.setItem(INSTALLED_KEY, new Date().toISOString());
  } catch {
    // Private mode can refuse storage; the live display-mode check still works.
  }
}

function forgetInstalled(): void {
  try {
    localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // Ignore: nothing to clear.
  }
}

function wasInstalled(): boolean {
  try {
    return localStorage.getItem(INSTALLED_KEY) !== null;
  } catch {
    return false;
  }
}

export function getInstallStatus(): InstallStatus {
  const platform = detectPlatform();
  const standalone = isStandalone();

  if (standalone || wasInstalled()) {
    return { state: 'installed', platform, standalone };
  }
  if (deferredPrompt) {
    return { state: 'available', platform, standalone };
  }
  if (isInAppBrowser()) {
    return { state: 'unsupported', platform, standalone };
  }
  // No prompt event yet. On iOS that is permanent and manual install works; elsewhere the
  // event may simply not have fired yet, and the browser menu is still a valid route.
  return { state: 'manual', platform, standalone };
}

function emit(): void {
  const status = getInstallStatus();
  for (const listener of listeners) listener(status);
}

/** Call once, as early as possible, before React mounts. */
export function initPwaInstall(): void {
  if (!hasWindow() || started) return;
  started = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the event so the install button can show the real browser prompt on tap.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    // The browser only offers this when the app is NOT installed, so a remembered
    // "installed" flag is stale here (the shopkeeper uninstalled it).
    forgetInstalled();
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    rememberInstalled();
    emit();
  });

  if (typeof window.matchMedia === 'function') {
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const onChange = () => {
      if (standaloneQuery.matches) rememberInstalled();
      emit();
    };
    if (typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', onChange);
    }
  }

  if (isStandalone()) rememberInstalled();
}

export function subscribeToInstallStatus(listener: (status: InstallStatus) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type PromptOutcome = 'accepted' | 'dismissed' | 'unavailable';

/** Show the browser's install prompt. Returns what the person chose. */
export async function promptInstall(): Promise<PromptOutcome> {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') rememberInstalled();
    // The prompt cannot be reused, whatever the choice.
    deferredPrompt = null;
    emit();
    return outcome;
  } catch {
    deferredPrompt = null;
    emit();
    return 'unavailable';
  }
}

/** Test seam: reset module state between tests. */
export function resetPwaInstallForTests(): void {
  deferredPrompt = null;
  started = false;
  listeners.clear();
  forgetInstalled();
}
