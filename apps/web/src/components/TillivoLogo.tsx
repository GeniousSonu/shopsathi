import { BRAND } from '@tillivo/shared';

interface TillivoLogoProps {
  size?: number;
  className?: string;
  decorative?: boolean;
}

export function TillivoLogo({
  size = 32,
  className = '',
  decorative = false,
}: TillivoLogoProps) {
  return (
    <img
      src="/icons/logo-transparent.png"
      alt={decorative ? '' : BRAND.name}
      aria-hidden={decorative || undefined}
      width={size}
      height={size}
      className={`shrink-0 object-contain select-none ${className}`}
      decoding="async"
    />
  );
}

