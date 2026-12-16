import { useId } from 'react';

/**
 * Official Pullman Zamzam Makkah Brand Identity Tokens
 * Matched to Reference Images 1 & 2 (Uniforms & Grooming Guidelines 2025 + Official HSE Cards)
 */
export const PULLMAN_BRAND = {
  oliveDark: '#3B443B',
  oliveDeep: '#2E362E',
  oliveMuted: '#4A554B',
  mintAccent: '#4ADE80',
  mintHover: '#5CE68C',
  mintDarkInk: '#1F261F',
  mintSurface: '#EEFBF2',
  mintBorder: '#B7E8C7',
  surfaceWhite: '#FFFFFF',
  surfaceCanvas: '#F4F6F4',
  surfaceStrip: '#E6ECE7',
  borderNeutral: '#D5DDD6',
  textPrimary: '#1F261F',
  textSecondary: '#5A665C',
} as const;

interface PullmanBrandMarkProps {
  size?: number;
  color?: string;
  className?: string;
  rounded?: string;
}

/**
 * Official Pullman split-offset 45° diagonal-striped circular emblem
 */
export function PullmanBrandMark({
  size = 40,
  color = PULLMAN_BRAND.mintAccent,
  className = '',
  rounded = '',
}: PullmanBrandMarkProps) {
  const uid = useId().replace(/:/g, '');
  const clipTop = `pm-brand-top-${uid}`;
  const clipBot = `pm-brand-bot-${uid}`;
  const stripes = [-44, -34, -24, -14, -4, 6, 16, 26, 36, 46];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${rounded} ${className}`.trim()}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipTop}>
          <path d="M 12.2 12.2 A 28 28 0 0 1 51.8 51.8 Z" />
        </clipPath>
        <clipPath id={clipBot}>
          <path d="M 12.2 12.2 A 28 28 0 0 0 51.8 51.8 Z" />
        </clipPath>
      </defs>

      {/* Upper-right hemisphere stripes */}
      <g clipPath={`url(#${clipTop})`}>
        <g transform="translate(32 32) rotate(-45)">
          {stripes.map((y) => (
            <rect
              key={`t-${y}`}
              x={-48}
              y={y}
              width={96}
              height={4.8}
              fill={color}
            />
          ))}
        </g>
      </g>

      {/* Lower-left hemisphere stripes (offset phase for signature Pullman split) */}
      <g clipPath={`url(#${clipBot})`}>
        <g transform="translate(32 32) rotate(-45)">
          {stripes.map((y) => (
            <rect
              key={`b-${y}`}
              x={-48}
              y={y + 4.9}
              width={96}
              height={4.8}
              fill={color}
            />
          ))}
        </g>
      </g>
    </svg>
  );
}

interface PullmanWordmarkProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Crisp geometric lowercase "pullman" wordmark
 */
export function PullmanWordmark({
  variant = 'dark',
  size = 'md',
  className = '',
}: PullmanWordmarkProps) {
  const isDark = variant === 'dark';
  const sizeClass =
    size === 'lg'
      ? 'text-[34px] leading-none tracking-[0.06em]'
      : size === 'sm'
        ? 'text-[22px] leading-none tracking-[0.05em]'
        : 'text-[27px] leading-none tracking-[0.055em]';

  return (
    <span
      dir="ltr"
      className={`font-normal lowercase select-none font-['Plus_Jakarta_Sans','Cairo',sans-serif] ${sizeClass} ${
        isDark ? 'text-white' : 'text-[#3B443B]'
      } ${className}`}
    >
      pullman
    </span>
  );
}

interface PullmanBrandLockupProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  layout?: 'horizontal' | 'stacked';
  showDepartment?: boolean;
  className?: string;
}

/**
 * Complete Pullman Zamzam Makkah HSE brand lockup (wordmark + emblem + bilingual subtitle)
 */
export function PullmanBrandLockup({
  variant = 'dark',
  size = 'md',
  layout = 'horizontal',
  showDepartment = false,
  className = '',
}: PullmanBrandLockupProps) {
  const isDark = variant === 'dark';
  const isStacked = layout === 'stacked';
  const markSize = size === 'lg' ? 46 : size === 'sm' ? 32 : 38;
  const subClass =
    size === 'lg'
      ? 'text-[11px] tracking-[0.14em]'
      : size === 'sm'
        ? 'text-[9px] tracking-[0.09em]'
        : 'text-[10px] tracking-[0.12em]';

  return (
    <div
      className={`inline-flex ${
        isStacked ? 'flex-col items-center text-center' : 'items-center'
      } gap-2.5 min-w-0 ${className}`}
    >
      <div
        className={`rounded-xl flex items-center justify-center shrink-0 p-1.5 ${
          isDark
            ? 'bg-white/6 border border-white/12'
            : 'bg-[#3B443B] border border-[#2E362E] shadow-xs'
        }`}
      >
        <PullmanBrandMark size={markSize} color="#4ADE80" />
      </div>

      <div
        className={`min-w-0 flex flex-col justify-center ${
          isStacked ? 'items-center' : ''
        }`}
      >
        <PullmanWordmark variant={variant} size={size} />
        <div
          dir="ltr"
          className={`mt-1 flex flex-row items-center gap-1 font-bold ${subClass} ${
            isDark ? 'text-[#E6ECE7]' : 'text-[#3B443B]/85'
          }`}
        >
          <span className="uppercase truncate">ZAMZAM MAKKAH</span>
          <span aria-hidden="true" className="text-[#4ADE80] font-normal">
            |
          </span>
          <span dir="rtl" className="tracking-normal shrink-0">
            زمزم مكة
          </span>
        </div>
        {showDepartment && (
          <p
            className={`text-[10.5px] font-bold truncate mt-0.5 ${
              isDark ? 'text-[#4ADE80]' : 'text-[#3B443B]'
            }`}
          >
            إدارة السلامة والصحة المهنية (HSE)
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Pure SVG markup string for standalone HTML / printable export headers
 */
export function getPullmanBrandSvgMarkup(size = 44): string {
  const stripes = [-44, -34, -24, -14, -4, 6, 16, 26, 36, 46];
  const topRects = stripes
    .map(
      (y) =>
        `<rect x="-48" y="${y}" width="96" height="4.8" fill="${PULLMAN_BRAND.mintAccent}" />`
    )
    .join('');
  const botRects = stripes
    .map(
      (y) =>
        `<rect x="-48" y="${y + 4.9}" width="96" height="4.8" fill="${PULLMAN_BRAND.mintAccent}" />`
    )
    .join('');

  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <clipPath id="pm-exp-top"><path d="M 12.2 12.2 A 28 28 0 0 1 51.8 51.8 Z" /></clipPath>
      <clipPath id="pm-exp-bot"><path d="M 12.2 12.2 A 28 28 0 0 0 51.8 51.8 Z" /></clipPath>
    </defs>
    <g clip-path="url(#pm-exp-top)"><g transform="translate(32 32) rotate(-45)">${topRects}</g></g>
    <g clip-path="url(#pm-exp-bot)"><g transform="translate(32 32) rotate(-45)">${botRects}</g></g>
  </svg>`;
}
