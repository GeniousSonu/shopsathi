import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkForUpdates,
  getUpdateState,
  initAppUpdates,
  resetAppUpdatesForTests,
} from './appUpdate';
import { resetBusyForTests, setBusy } from './appBusy';

/** Minimal stand-in for the bits of the SW registration this module touches. */
function makeRegistration(options: { waiting?: boolean } = {}) {
  const listeners = new Map<string, EventListener>();
  const waiting = options.waiting
    ? ({ postMessage: vi.fn() } as unknown as ServiceWorker & {
        postMessage: ReturnType<typeof vi.fn>;
      })
    : null;
  const registration = {
    waiting,
    installing: null,
    update: vi.fn(() => Promise.resolve()),
    addEventListener: (type: string, listener: EventListener) => listeners.set(type, listener),
  };
  return { registration: registration as unknown as ServiceWorkerRegistration, listeners, waiting };
}

function stubServiceWorker(controller: object | null = {}) {
  const swListeners = new Map<string, EventListener>();
  Object.defineProperty(window.navigator, 'serviceWorker', {
    configurable: true,
    value: {
      controller,
      ready: Promise.resolve(undefined),
      addEventListener: (type: string, listener: EventListener) => swListeners.set(type, listener),
    },
  });
  return swListeners;
}

const reload = vi.fn();

describe('appUpdate', () => {
  beforeEach(() => {
    resetAppUpdatesForTests();
    resetBusyForTests();
    localStorage.clear();
    reload.mockClear();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });

  afterEach(() => {
    resetAppUpdatesForTests();
    resetBusyForTests();
    vi.restoreAllMocks();
  });

  it('reports unsupported when the browser has no service worker', () => {
    const original = Object.getOwnPropertyDescriptor(window.navigator, 'serviceWorker');
    // @ts-expect-error -- deliberately removing the API to simulate an old browser
    delete window.navigator.serviceWorker;
    initAppUpdates();
    expect(getUpdateState().status).toBe('unsupported');
    if (original) Object.defineProperty(window.navigator, 'serviceWorker', original);
  });

  it('applies a waiting update immediately when nothing would be lost', async () => {
    stubServiceWorker();
    const { registration, waiting } = makeRegistration({ waiting: true });
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(getUpdateState().status).toBe('applying'));
    // skipWaiting is what lets the new version take over.
    expect(waiting?.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(getUpdateState().heldForBusy).toBe(false);
  });

  it('holds an update while a bill is in progress, and never reloads under it', async () => {
    stubServiceWorker();
    setBusy('bill', true);
    const { registration, waiting } = makeRegistration({ waiting: true });
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(getUpdateState().status).toBe('ready'));
    expect(getUpdateState().heldForBusy).toBe(true);
    expect(waiting?.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('applies the held update as soon as the sale finishes, with no tap needed', async () => {
    stubServiceWorker();
    setBusy('bill', true);
    const { registration, waiting } = makeRegistration({ waiting: true });
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(getUpdateState().heldForBusy).toBe(true));

    setBusy('bill', false);
    await vi.waitFor(() => expect(getUpdateState().status).toBe('applying'));
    expect(waiting?.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  it('reloads only once the new worker has taken control', async () => {
    const swListeners = stubServiceWorker();
    const { registration } = makeRegistration({ waiting: true });
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(getUpdateState().status).toBe('applying'));
    expect(reload).not.toHaveBeenCalled();

    swListeners.get('controllerchange')?.(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);

    // A second controllerchange must not reload again mid-boot.
    swListeners.get('controllerchange')?.(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not treat a first install as an update', async () => {
    // No controller => this is the very first service worker, not a new version.
    stubServiceWorker(null);
    const { registration } = makeRegistration({ waiting: true });
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalled());
    expect(getUpdateState().status).not.toBe('applying');
    expect(reload).not.toHaveBeenCalled();
  });

  it('records when it last checked, so Settings can show it', async () => {
    stubServiceWorker();
    const { registration } = makeRegistration();
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(getUpdateState().lastCheckedAt).not.toBeNull());
    expect(getUpdateState().status).toBe('idle');
  });

  it('skips checking while offline instead of showing a failure', async () => {
    stubServiceWorker();
    const { registration } = makeRegistration();
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(1));

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await checkForUpdates(true);
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it('survives a failed check without getting stuck on "checking"', async () => {
    stubServiceWorker();
    const { registration } = makeRegistration();
    (registration.update as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('network'),
    );
    initAppUpdates(() => Promise.resolve(registration));
    await vi.waitFor(() => expect(getUpdateState().status).toBe('idle'));
  });
});
