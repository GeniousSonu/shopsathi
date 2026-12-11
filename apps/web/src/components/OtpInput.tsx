import { useState } from 'react';

const LENGTH = 6;

/**
 * Six visual boxes backed by ONE real input, so paste, backspace and
 * one-time-code autofill all behave natively.
 */
export function OtpInput({
  id,
  label,
  value,
  onChange,
  onComplete,
  disabled = false,
  invalid = false,
  autoFocus = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, LENGTH - 1);

  return (
    <div className="relative">
      <div aria-hidden="true" className="grid grid-cols-6 gap-2">
        {Array.from({ length: LENGTH }, (_, i) => {
          const isActive = focused && i === active;
          return (
            <div
              key={i}
              className={`flex h-14 items-center justify-center rounded-md border bg-surface font-mono text-title text-ink transition-colors ${
                invalid
                  ? 'border-danger'
                  : isActive
                    ? 'border-accent ring-2 ring-accent/20'
                    : value[i]
                      ? 'border-border-strong'
                      : 'border-border'
              } ${disabled ? 'opacity-60' : ''}`}
            >
              {value[i] ?? ''}
            </div>
          );
        })}
      </div>
      <input
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={LENGTH}
        disabled={disabled}
        autoFocus={autoFocus}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, '').slice(0, LENGTH);
          onChange(next);
          if (next.length === LENGTH) onComplete?.(next);
        }}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
      />
    </div>
  );
}
