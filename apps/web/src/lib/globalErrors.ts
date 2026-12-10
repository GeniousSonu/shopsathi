const GLOBAL_ERROR_EVENT = 'tillivo:global-error';
let installed = false;

export interface GlobalErrorPayload {
  code: string;
}

function sanitizeCode(err: unknown): string {
  if (err && typeof err === 'object') {
    const rec = err as { code?: unknown; name?: unknown };
    if (typeof rec.code === 'string' && /^[A-Za-z0-9_-]{2,32}$/.test(rec.code)) {
      return rec.code;
    }
    if (typeof rec.name === 'string' && /^[A-Za-z0-9_-]{2,32}$/.test(rec.name)) {
      return rec.name;
    }
  }
  return 'ERR_UNEXPECTED';
}

export function reportSafeError(err: unknown): void {
  const code = sanitizeCode(err);
  // Log only non-PII error code to Sentry if configured
  const win = window as unknown as {
    Sentry?: { captureMessage?: (msg: string, opts?: unknown) => void };
  };
  try {
    win.Sentry?.captureMessage?.('tillivo_unhandled_error', {
      level: 'error',
      tags: { code },
    });
  } catch {
    // ignore telemetry failures
  }
  window.dispatchEvent(
    new CustomEvent<GlobalErrorPayload>(GLOBAL_ERROR_EVENT, { detail: { code } }),
  );
}

export function installGlobalErrorHandlers(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('unhandledrejection', (event) => {
    reportSafeError(event.reason);
  });

  window.addEventListener('error', (event) => {
    reportSafeError(event.error ?? event.message);
  });
}

export function subscribeGlobalErrors(cb: (payload: GlobalErrorPayload) => void): () => void {
  const handler = (e: Event) => {
    const custom = e as CustomEvent<GlobalErrorPayload>;
    if (custom.detail) cb(custom.detail);
  };
  window.addEventListener(GLOBAL_ERROR_EVENT, handler);
  return () => window.removeEventListener(GLOBAL_ERROR_EVENT, handler);
}
