import React from 'react';
import symbolWebp from './assets/nexvrapay-symbol.webp';
import wordmarkLightWebp from './assets/nexvrapay-wordmark-light.webp';
import wordmarkDarkWebp from './assets/nexvrapay-wordmark-dark.webp';

export const BRAND_PALETTE = {
  primaryBlue: '#0052FF',
  cyanAccent: '#00C8FF',
  indigoPurple: '#5B46F6',
  navyText: '#0A1628',
  darkSurfaceText: '#F8FAFC',
} as const;

export type BrandLogoVariant = 'symbol' | 'wordmark' | 'combined';
export type BrandLogoTheme = 'light' | 'dark';
export type BrandLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;

export interface BrandLogoProps {
  /** Logo layout variant */
  variant?: BrandLogoVariant;
  /** Surface theme: 'light' uses dark navy wordmark, 'dark' uses light white wordmark */
  theme?: BrandLogoTheme;
  /** Preset size token or explicit height in pixels */
  size?: BrandLogoSize;
  /** Optional CSS class name on root container */
  className?: string;
  /** Optional inline styles on root container */
  style?: React.CSSProperties;
  /** Accessible alternative text (defaults to 'NexvraPay') */
  alt?: string;
  /** Optional decorative mode when paired with adjacent heading text */
  decorative?: boolean;
}

const SIZE_HEIGHT_MAP: Record<Exclude<BrandLogoSize, number>, number> = {
  xs: 20,
  sm: 24,
  md: 32,
  lg: 40,
  xl: 52,
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'combined',
  theme = 'light',
  size = 'md',
  className = '',
  style,
  alt = 'NexvraPay',
  decorative = false,
}) => {
  const heightPx = typeof size === 'number' ? size : SIZE_HEIGHT_MAP[size];
  const wordmarkSrc = theme === 'dark' ? wordmarkDarkWebp : wordmarkLightWebp;
  const wordmarkHeightPx = Math.round(heightPx * 0.68);
  const gapPx = Math.max(6, Math.round(heightPx * 0.25));

  if (variant === 'symbol') {
    return (
      <img
        src={symbolWebp}
        alt={decorative ? '' : alt}
        aria-hidden={decorative || undefined}
        height={heightPx}
        className={className}
        style={{
          height: `${heightPx}px`,
          width: 'auto',
          display: 'block',
          objectFit: 'contain',
          flexShrink: 0,
          ...style,
        }}
        decoding="async"
      />
    );
  }

  if (variant === 'wordmark') {
    return (
      <img
        src={wordmarkSrc}
        alt={decorative ? '' : alt}
        aria-hidden={decorative || undefined}
        height={wordmarkHeightPx}
        className={className}
        style={{
          height: `${wordmarkHeightPx}px`,
          width: 'auto',
          display: 'block',
          objectFit: 'contain',
          flexShrink: 0,
          ...style,
        }}
        decoding="async"
      />
    );
  }

  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: `${gapPx}px`,
        flexShrink: 0,
        lineHeight: 1,
        ...style,
      }}
    >
      <img
        src={symbolWebp}
        alt={decorative ? '' : `${alt} symbol`}
        aria-hidden={decorative || undefined}
        height={heightPx}
        style={{
          height: `${heightPx}px`,
          width: 'auto',
          display: 'block',
          objectFit: 'contain',
          flexShrink: 0,
        }}
        decoding="async"
      />
      <img
        src={wordmarkSrc}
        alt={decorative ? '' : alt}
        aria-hidden={decorative || undefined}
        height={wordmarkHeightPx}
        style={{
          height: `${wordmarkHeightPx}px`,
          width: 'auto',
          display: 'block',
          objectFit: 'contain',
          flexShrink: 0,
        }}
        decoding="async"
      />
    </span>
  );
};
