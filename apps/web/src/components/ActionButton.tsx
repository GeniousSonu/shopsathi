import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  pending?: boolean;
  disabledReason?: string | null;
  variant?: 'primary' | 'secondary' | 'danger';
  children: ReactNode;
}

export function ActionButton({
  pending = false,
  disabledReason,
  variant = 'primary',
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ActionButtonProps) {
  const isDisabled = Boolean(disabled || pending);
  const baseCls =
    variant === 'danger'
      ? 'bg-danger hover:bg-danger/90 text-on-accent'
      : variant === 'secondary'
        ? 'border border-border bg-surface-2 hover:bg-surface text-ink'
        : 'bg-accent hover:bg-accent-hover text-on-accent';

  return (
    <div className="space-y-1">
      <button
        type={type}
        disabled={isDisabled}
        aria-busy={pending || undefined}
        className={`inline-flex items-center justify-center gap-2 rounded-md min-h-touch px-4 text-label font-semibold transition-colors disabled:opacity-50 ${baseCls} ${className}`}
        {...rest}
      >
        {pending && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
        {children}
      </button>
      {isDisabled && !pending && disabledReason && (
        <p className="text-caption text-ink-2" role="status">
          {disabledReason}
        </p>
      )}
    </div>
  );
}

