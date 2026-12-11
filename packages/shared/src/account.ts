// Account helpers shared by the app (and mirrored in supabase/functions/_shared/email.ts).

export const EMAIL_CODE_LENGTH = 6;
export const EMAIL_CODE_RESEND_SECONDS = 60;
export const PASSWORD_MIN_LENGTH = 6;

export function normalizeEmail(input: string): string {
  return String(input ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
}

export function isValidEmail(input: string): boolean {
  const email = normalizeEmail(input);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

/** 0 (weak) .. 4 (strong). Cheap heuristic for the strength meter, not a security control. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (password.length < PASSWORD_MIN_LENGTH) return 0;
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  if (/^(.)\1+$/.test(password) || /^(?:123456|password|qwerty)/i.test(password)) score = 0;
  return Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
}

export type DeviceKind = 'phone' | 'tablet' | 'desktop';

export interface DeviceInfo {
  browser: string;
  os: string;
  kind: DeviceKind;
  /** e.g. "Chrome on Android" */
  label: string;
}

export function describeDevice(userAgent: string): DeviceInfo {
  const ua = userAgent || '';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPad/i.test(ua)
      ? 'iPadOS'
      : /iPhone|iPod/i.test(ua)
        ? 'iOS'
        : /CrOS/i.test(ua)
          ? 'ChromeOS'
          : /Windows/i.test(ua)
            ? 'Windows'
            : /Mac OS X|Macintosh/i.test(ua)
              ? 'macOS'
              : /Linux/i.test(ua)
                ? 'Linux'
                : 'Unknown OS';
  const browser = /SamsungBrowser/i.test(ua)
    ? 'Samsung Internet'
    : /Edg\//i.test(ua)
      ? 'Edge'
      : /OPR\/|Opera/i.test(ua)
        ? 'Opera'
        : /Firefox|FxiOS/i.test(ua)
          ? 'Firefox'
          : /Chrome|CriOS/i.test(ua)
            ? 'Chrome'
            : /Safari/i.test(ua)
              ? 'Safari'
              : 'Browser';
  const kind: DeviceKind =
    os === 'iPadOS' || (/Android/i.test(ua) && !/Mobile/i.test(ua))
      ? 'tablet'
      : os === 'Android' || os === 'iOS' || /Mobile/i.test(ua)
        ? 'phone'
        : 'desktop';
  return { browser, os, kind, label: `${browser} on ${os}` };
}

/** Guesses the device kind from a stored label like "Chrome on Android". */
export function deviceKindFromLabel(label: string): DeviceKind {
  if (/iPad|tablet/i.test(label)) return 'tablet';
  if (/Android|iOS|iPhone|Phone|Mobile/i.test(label)) return 'phone';
  return 'desktop';
}

export function initialsOf(name: string): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  const first = Array.from(parts[0]!)[0] ?? '';
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1]!)[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Largest whole unit for "x ago" labels; feed into Intl.RelativeTimeFormat. */
export function relativeTimeParts(
  fromMs: number,
  nowMs = Date.now(),
): { value: number; unit: 'second' | 'minute' | 'hour' | 'day' | 'month' | 'year' } {
  const sec = Math.round((fromMs - nowMs) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return { value: sec, unit: 'second' };
  if (abs < 3600) return { value: Math.round(sec / 60), unit: 'minute' };
  if (abs < 86400) return { value: Math.round(sec / 3600), unit: 'hour' };
  if (abs < 86400 * 30) return { value: Math.round(sec / 86400), unit: 'day' };
  if (abs < 86400 * 365) return { value: Math.round(sec / (86400 * 30)), unit: 'month' };
  return { value: Math.round(sec / (86400 * 365)), unit: 'year' };
}
