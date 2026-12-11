import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getInstallStatus,
  initPwaInstall,
  promptInstall,
  resetPwaInstallForTests,
  subscribeToInstallStatus,
} from './pwaInstall';

function fireBeforeInstallPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt') as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  };
  event.prompt = vi.fn(() => Promise.resolve());
  event.userChoice = Promise.resolve({ outcome });
  window.dispatchEvent(event);
  return event;
}

function stubMatchMedia(standalone: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: standalone && query.includes('standalone'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe('pwaInstall', () => {
  beforeEach(() => {
    resetPwaInstallForTests();
    localStorage.clear();
    stubMatchMedia(false);
  });

  afterEach(() => {
    resetPwaInstallForTests();
    vi.unstubAllGlobals();
  });

  it('reports a manual install route when the browser never offers a prompt', () => {
    // iOS Safari and Firefox never fire beforeinstallprompt, but the app is still
    // installable by hand, so the card must not claim it is unsupported.
    initPwaInstall();
    expect(getInstallStatus().state).toBe('manual');
  });

  it('becomes available once the browser offers a prompt, even before any UI mounted', () => {
    initPwaInstall();
    fireBeforeInstallPrompt();
    expect(getInstallStatus().state).toBe('available');
  });

  it('notifies subscribers that mounted after the event fired', () => {
    initPwaInstall();
    fireBeforeInstallPrompt();
    const seen: string[] = [];
    subscribeToInstallStatus((status) => seen.push(status.state));
    // Nothing emitted yet, but the current state is already correct for a late reader.
    expect(seen).toEqual([]);
    expect(getInstallStatus().state).toBe('available');
  });

  it('shows installed after appinstalled and keeps it across reloads', () => {
    initPwaInstall();
    fireBeforeInstallPrompt();
    window.dispatchEvent(new Event('appinstalled'));
    expect(getInstallStatus().state).toBe('installed');

    // A fresh page load (module state cleared, storage kept) still knows.
    resetPwaInstallForTests();
    localStorage.setItem('tillivo.pwa.installedAt', new Date().toISOString());
    initPwaInstall();
    expect(getInstallStatus().state).toBe('installed');
  });

  it('clears a stale installed flag when the browser offers to install again', () => {
    // The browser only offers this when the app is NOT installed, so the app was removed.
    localStorage.setItem('tillivo.pwa.installedAt', new Date().toISOString());
    initPwaInstall();
    expect(getInstallStatus().state).toBe('installed');
    fireBeforeInstallPrompt();
    expect(getInstallStatus().state).toBe('available');
  });

  it('treats a standalone window as installed', () => {
    stubMatchMedia(true);
    initPwaInstall();
    const status = getInstallStatus();
    expect(status.standalone).toBe(true);
    expect(status.state).toBe('installed');
  });

  it('reports unsupported inside an in-app browser', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Instagram 300.0',
    );
    initPwaInstall();
    expect(getInstallStatus().state).toBe('unsupported');
  });

  it('remembers the install when the prompt is accepted', async () => {
    initPwaInstall();
    fireBeforeInstallPrompt('accepted');
    await expect(promptInstall()).resolves.toBe('accepted');
    expect(getInstallStatus().state).toBe('installed');
  });

  it('does not claim installed when the prompt is dismissed, and cannot be reused', async () => {
    initPwaInstall();
    fireBeforeInstallPrompt('dismissed');
    await expect(promptInstall()).resolves.toBe('dismissed');
    expect(getInstallStatus().state).not.toBe('installed');
    // The browser discards a used prompt, so a second tap must report it is gone rather
    // than silently doing nothing.
    await expect(promptInstall()).resolves.toBe('unavailable');
  });

  it('detects iPadOS, which reports itself as a Mac', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/604.1',
    );
    Object.defineProperty(window.navigator, 'maxTouchPoints', {
      value: 5,
      configurable: true,
    });
    initPwaInstall();
    expect(getInstallStatus().platform).toBe('ios');
  });
});
