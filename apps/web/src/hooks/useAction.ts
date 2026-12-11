import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface ActionError {
  message: string;
  code?: string;
}

export interface UseActionOptions<TResult> {
  successMessageKey?: string;
  fallbackErrorKey?: string;
  onSuccess?: (result: TResult) => void;
}

/**
 * Shared mutation hook for every Save/Create/Delete/Confirm action:
 * - Double-tap protection via ref lock
 * - Immediate pending state
 * - Plain-language i18n error message (never silent, optional support code)
 * - Optional success feedback
 */
export function useAction<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  options: UseActionOptions<TResult> = {},
) {
  const { t, i18n } = useTranslation();
  const inFlightRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ActionError | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const clear = useCallback(() => {
    setError(null);
    setSuccessMessage(null);
  }, []);

  const run = useCallback(
    async (...args: TArgs): Promise<TResult | undefined> => {
      if (inFlightRef.current) return undefined;
      inFlightRef.current = true;
      setPending(true);
      setError(null);
      setSuccessMessage(null);

      try {
        const res = await fn(...args);
        if (options.successMessageKey) {
          setSuccessMessage(t(options.successMessageKey));
        }
        options.onSuccess?.(res);
        return res;
      } catch (err) {
        const rawKey = err instanceof Error ? err.message : '';
        const fallbackKey = options.fallbackErrorKey ?? 'errors.actionFailed';
        const message = rawKey && i18n.exists(rawKey) ? t(rawKey) : t(fallbackKey);
        const detailCode =
          err && typeof err === 'object'
            ? ((err as { detailCode?: string; code?: string }).detailCode ??
              (err as { code?: string }).code)
            : undefined;
        setError({ message, code: detailCode });
        return undefined;
      } finally {
        inFlightRef.current = false;
        setPending(false);
      }
    },
    [fn, i18n, options, t],
  );

  const setErrorKey = useCallback(
    (key: string, code?: string) =>
      setError({
        message: i18n.exists(key) ? t(key) : t(options.fallbackErrorKey ?? 'errors.actionFailed'),
        code,
      }),
    [i18n, options.fallbackErrorKey, t],
  );

  return { run, pending, error, successMessage, clear, setError: setErrorKey };
}

/**
 * Scrolls the first invalid field inside a form into view so mobile users
 * never miss why a form did not submit.
 */
export function scrollFirstInvalidFieldIntoView(container: HTMLElement | null): void {
  if (!container) return;
  const invalid = container.querySelector<HTMLElement>(
    '[aria-invalid="true"], input:invalid, select:invalid, textarea:invalid',
  );
  if (invalid) {
    invalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    invalid.focus({ preventScroll: true });
  }
}
