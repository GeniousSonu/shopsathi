import { initialsOf } from '@tillivo/shared';

const SIZES = {
  sm: 'h-8 w-8 text-caption',
  md: 'h-10 w-10 text-label',
  lg: 'h-14 w-14 text-heading',
  xl: 'h-20 w-20 text-title',
} as const;

export function Avatar({
  name,
  src,
  size = 'md',
  className = '',
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const base = `${SIZES[size]} shrink-0 rounded-full overflow-hidden ${className}`;
  if (src) {
    return <img src={src} alt="" className={`${base} object-cover bg-surface-2`} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`${base} inline-flex items-center justify-center bg-accent-soft font-semibold text-accent select-none`}
    >
      {initialsOf(name)}
    </span>
  );
}
