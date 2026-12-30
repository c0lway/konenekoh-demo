import React from 'react';

interface KonenekohIsotipoProps {
  variant?: 'badge' | 'solo';
  className?: string;
  primaryColor?: string;
  title?: string;
}

const LEGACY_PLACEHOLDER_FRAGMENT = 'photo-1629909613654-28e377c37b09';

export function hasCustomClinicLogo(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes(LEGACY_PLACEHOLDER_FRAGMENT)) return false;
  return true;
}

export const KonenekohIsotipo: React.FC<KonenekohIsotipoProps> = ({
  variant = 'badge',
  className = 'w-10 h-10',
  primaryColor,
  title = 'Isotipo KoneneKoh',
}) => {
  const hasValidCustom = primaryColor && /^#[0-9a-f]{3,8}$/i.test(primaryColor);
  const accentColor = hasValidCustom ? primaryColor : '#14B8A6';

  // Monograma K unificado + Sonrisa Dental Ascendente + Nodo Digital (Finalista #02)
  const kPath =
    'M 15 14 L 23.5 14 L 23.5 29.5 L 39.5 14 L 49.5 14 L 29 34 L 23.5 39 L 23.5 50 L 15 50 Z';
  const smileBackPath =
    'M 23.5 36.2 C 28.5 48.8, 42.5 52.5, 51.5 40.8 C 43.8 46.8, 33 44.2, 28.5 33.8 Z';
  const smileFrontPath =
    'M 24.5 35.8 C 29.2 47.4, 42 50.6, 51.5 40.8 C 43.8 45.2, 33.8 42.8, 29.2 33.2 Z';

  if (variant === 'solo') {
    return (
      <svg viewBox="0 0 64 64" className={className} role="img" aria-label={title}>
        <path fill="#0F3D4C" d={kPath} />
        <path fill="#0D9488" d={smileFrontPath} />
        <rect x="41.5" y="26.5" width="6.2" height="6.2" rx="1.6" fill="#0D9488" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={title}>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill="#0F3D4C"
        stroke={hasValidCustom ? accentColor : 'none'}
        strokeOpacity={hasValidCustom ? 0.35 : 0}
        strokeWidth={hasValidCustom ? 1.5 : 0}
      />
      <path fill="#FFFFFF" d={kPath} />
      <path fill="#0D9488" d={smileBackPath} />
      <path fill="#14B8A6" d={smileFrontPath} />
      <rect x="41.5" y="26.5" width="6.2" height="6.2" rx="1.6" fill="#14B8A6" />
    </svg>
  );
};
