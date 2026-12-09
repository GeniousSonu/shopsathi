import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAction } from './useAction';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { exists: (key: string) => key.startsWith('returns.') },
  }),
}));

describe('useAction', () => {
  it('prevents double-tap concurrent calls and exposes pending/success state', async () => {
    let resolveFn!: (val: string) => void;
    const spy = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFn = resolve;
        }),
    );

    const { result } = renderHook(() =>
      useAction(spy, { successMessageKey: 'saved.ok' }),
    );

    let p1!: Promise<string | undefined>;
    let p2!: Promise<string | undefined>;
    act(() => {
      p1 = result.current.run();
      p2 = result.current.run();
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(true);

    await act(async () => {
      resolveFn('done');
      await Promise.all([p1, p2]);
    });

    expect(result.current.pending).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.successMessage).toBe('saved.ok');
  });

  it('never swallows errors and exposes plain-language message + code', async () => {
    const err = Object.assign(new Error('returns.errors.billNotFound'), {
      detailCode: 'E-RET-404',
    });
    const spy = vi.fn().mockRejectedValue(err);
    const { result } = renderHook(() => useAction(spy));

    await act(async () => {
      await result.current.run();
    });

    expect(result.current.pending).toBe(false);
    expect(result.current.error).toEqual({
      message: 'returns.errors.billNotFound',
      code: 'E-RET-404',
    });
  });
});
