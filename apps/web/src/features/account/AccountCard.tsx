import type { ReactNode } from 'react';
/** Card wrapper shared by the account sections. */
export function AccountCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface">
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5 md:px-5">
        <div className="min-w-0">
          <h2 className="text-heading text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-caption text-ink-2">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="space-y-4 px-4 py-4 md:px-5">{children}</div>
    </div>
  );
}
