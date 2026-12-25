import React, { useMemo } from 'react';
import { getRestaurantLogoSpec, type LogoIconKind, type LogoShape } from '../lib/restaurantLogos';

interface RestaurantLogoProps {
  id: string;
  name: string;
  cuisine: string;
  size?: number;
  className?: string;
}

function renderShapeClip(shape: LogoShape, clipId: string) {
  switch (shape) {
    case 'circle':
      return <circle cx="32" cy="32" r="30" id={clipId} />;
    case 'hexagon':
      return <polygon id={clipId} points="32,2 58,17 58,47 32,62 6,47 6,17" />;
    case 'ticket':
      return (
        <path
          id={clipId}
          d="M12 4 H52 Q60 4 60 12 V24 A8 8 0 0 0 60 40 V52 Q60 60 52 60 H12 Q4 60 4 52 V40 A8 8 0 0 0 4 24 V12 Q4 4 12 4 Z"
        />
      );
    case 'arch':
      return <path id={clipId} d="M6 34 C6 15 17 4 32 4 C47 4 58 15 58 34 V52 Q58 60 50 60 H14 Q6 60 6 52 Z" />;
    case 'diamond-cut':
      return <polygon id={clipId} points="18,4 46,4 60,18 60,46 46,60 18,60 4,46 4,18" />;
    case 'squircle':
    default:
      return <rect id={clipId} x="3" y="3" width="58" height="58" rx="16" ry="16" />;
  }
}

function renderIconGlyph(kind: LogoIconKind, color: string) {
  switch (kind) {
    case 'pot':
      return (
        <g stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 20 H45 C45 28 40 31 32 31 C24 31 19 28 19 20 Z" />
          <path d="M26 16 C26 14 28 13 28 11" />
          <path d="M32 16 C32 14 34 13 34 11" />
          <path d="M38 16 C38 14 40 13 40 11" />
          <line x1="16" y1="20" x2="48" y2="20" />
        </g>
      );
    case 'flame':
      return (
        <path
          d="M32 10 C36 16 41 19 41 25 C41 29.5 37 32 32 32 C27 32 23 29.5 23 25 C23 21.5 25.5 18 27 16.5 C27 19 28.8 20.5 30 20.5 C29.5 17 30.5 13 32 10 Z"
          fill={color}
        />
      );
    case 'leaf':
      return (
        <g stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 29 C22 18 32 11 43 11 C43 22 36 31 25 31 C23 31 22 30 22 29 Z" />
          <path d="M22 31 L36 17" />
        </g>
      );
    case 'fish':
      return (
        <g stroke={color} strokeWidth="2.1" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 22 C24 14 36 14 42 22 C36 30 24 30 18 22 Z" />
          <path d="M42 22 L48 16 V28 L42 22 Z" />
          <circle cx="25" cy="21" r="1.4" fill={color} stroke="none" />
        </g>
      );
    case 'crown':
      return (
        <path
          d="M19 28 L17 16 L25.5 22 L32 12 L38.5 22 L47 16 L45 28 Z"
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      );
    case 'sun':
      return (
        <g stroke={color} strokeWidth="2.1" fill="none" strokeLinecap="round">
          <circle cx="32" cy="21" r="5.5" />
          <line x1="32" y1="10" x2="32" y2="12.5" />
          <line x1="32" y1="29.5" x2="32" y2="32" />
          <line x1="21" y1="21" x2="23.5" y2="21" />
          <line x1="40.5" y1="21" x2="43" y2="21" />
          <line x1="24.2" y1="13.2" x2="26" y2="15" />
          <line x1="38" y1="27" x2="39.8" y2="28.8" />
          <line x1="39.8" y1="13.2" x2="38" y2="15" />
          <line x1="26" y1="27" x2="24.2" y2="28.8" />
        </g>
      );
    case 'chili':
      return (
        <g stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M39 14 C39 22 33 30 22 30 C26 25 29 19 32 14 C34.5 14 37 14 39 14 Z" />
          <path d="M36 14 L38 10" />
        </g>
      );
    case 'chef':
      return (
        <g stroke={color} strokeWidth="2.1" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M23 26 H41 V30 H23 Z" />
          <path d="M23 26 C18 25 18 17 24 16 C25.5 11.5 31 10.5 32 13 C33 10.5 38.5 11.5 40 16 C46 17 46 25 41 26" />
        </g>
      );
    case 'bowl':
      return (
        <g stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 21 H46 C46 28.5 39.5 31.5 32 31.5 C24.5 31.5 18 28.5 18 21 Z" />
          <path d="M25 16 L31 20" />
          <path d="M39 14 L33 20" />
        </g>
      );
    case 'utensils':
      return (
        <g stroke={color} strokeWidth="2.1" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1="25" y1="12" x2="25" y2="30" />
          <path d="M22 12 V18 C22 20 28 20 28 18 V12" />
          <path d="M39 12 C42 15 42 20 39 22 V30" />
          <line x1="39" y1="12" x2="39" y2="22" />
        </g>
      );
    case 'star':
      return (
        <polygon
          points="32,11 35.1,18.2 43,18.9 37,24.1 38.8,31.8 32,27.7 25.2,31.8 27,24.1 21,18.9 28.9,18.2"
          fill={color}
        />
      );
    case 'sparkles':
    default:
      return (
        <g fill={color}>
          <path d="M32 10 L34.6 18.4 L43 21 L34.6 23.6 L32 32 L29.4 23.6 L21 21 L29.4 18.4 Z" />
          <circle cx="43" cy="13" r="1.8" />
          <circle cx="21" cy="28" r="1.5" />
        </g>
      );
  }
}

export const RestaurantLogo: React.FC<RestaurantLogoProps> = ({
  id,
  name,
  cuisine,
  size = 44,
  className = '',
}) => {
  const spec = useMemo(() => getRestaurantLogoSpec(id, name, cuisine), [id, name, cuisine]);
  const safeId = useMemo(
    () => `rlogo-${id.replace(/[^a-zA-Z0-9_-]/g, '')}-${size}`,
    [id, size]
  );

  return (
    <div
      className={`shrink-0 inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      title={`${name} · ${cuisine}`}
      data-logo-key={spec.key}
      aria-label={`${name} logo`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-sm"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={`${safeId}-clip`}>{renderShapeClip(spec.shape, `${safeId}-shape`)}</clipPath>
          <linearGradient
            id={`${safeId}-grad`}
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
          >
            <stop offset="0%" stopColor={spec.palette.bg} />
            <stop offset="100%" stopColor="#111827" stopOpacity="0.92" />
          </linearGradient>
        </defs>

        <g clipPath={`url(#${safeId}-clip)`}>
          <rect x="0" y="0" width="64" height="64" fill={`url(#${safeId}-grad)`} />
          <rect x="0" y="0" width="64" height="64" fill={spec.palette.bg} fillOpacity="0.65" />

          {/* Subtle rotated geometric corner accent unique per restaurant */}
          <g transform={`rotate(${spec.motifAngle} 32 32)`} opacity="0.2">
            <circle cx="54" cy="14" r="18" fill={spec.palette.accent} />
            <circle cx="10" cy="54" r="12" fill={spec.palette.ring} />
          </g>

          {/* Dot accent strip */}
          {spec.dotPattern % 2 === 0 ? (
            <g fill={spec.palette.ring} opacity="0.5">
              <circle cx="14" cy="14" r="1.6" />
              <circle cx="50" cy="14" r="1.6" />
            </g>
          ) : (
            <g stroke={spec.palette.ring} strokeWidth="1.2" opacity="0.45">
              <line x1="15" y1="36" x2="49" y2="36" />
            </g>
          )}

          {/* Crisp culinary emblem */}
          {renderIconGlyph(spec.icon, spec.palette.accent)}

          {/* Restaurant monogram */}
          <text
            x="32"
            y="50.5"
            textAnchor="middle"
            fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
            fontSize="16.5"
            fontWeight="800"
            letterSpacing="0.06em"
            fill={spec.palette.fg}
          >
            {spec.monogram}
          </text>
        </g>

        {/* Crisp outer rim stroke */}
        <use
          href={`#${safeId}-shape`}
          fill="none"
          stroke={spec.palette.ring}
          strokeWidth="2.2"
          strokeOpacity="0.72"
        />
      </svg>
    </div>
  );
};
