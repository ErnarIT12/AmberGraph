import { useSvgIds } from './useSvgIds';

interface LogoMarkProps {
  /** Rendered width and height in px. Designed for 16 to 32. */
  size?: number;
  className?: string;
  /** Hide from assistive tech when the name "Amber" is already next to it. */
  decorative?: boolean;
}

const GEM = '122,34 166,64 182,118 158,176 116,204 76,174 58,116 82,62';

/**
 * Simplified static Amber mark for 32px and below (sidebar, favicon, tray).
 * Keeps the squircle tile, gem silhouette, facets and amber core; drops the
 * astrolabe rings, bubbles, neural lines and sweep, and uses heavier strokes.
 */
export function LogoMark({ size = 24, className, decorative = false }: LogoMarkProps) {
  const { id, url } = useSvgIds('ambm');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'Amber' })}
      className={className}
    >
      <defs>
        <linearGradient
          id={id('Rim')}
          x1="18"
          y1="10"
          x2="222"
          y2="230"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ff9e00" stopOpacity="0.8" />
          <stop offset="40%" stopColor="#525866" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#272930" stopOpacity="0.9" />
        </linearGradient>
        <radialGradient id={id('Tile')} cx="46%" cy="32%" r="76%">
          <stop offset="0%" stopColor="#1c1d22" />
          <stop offset="100%" stopColor="#0b0c0f" />
        </radialGradient>
        <radialGradient id={id('Core')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd166" stopOpacity="1" />
          <stop offset="45%" stopColor="#ff9e00" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#d00000" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id={id('Light')}
          x1="70"
          y1="34"
          x2="150"
          y2="130"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ffd166" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#9ca3af" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient
          id={id('Shade')}
          x1="150"
          y1="90"
          x2="150"
          y2="200"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4b5563" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#15161a" stopOpacity="0.95" />
        </linearGradient>
        <clipPath id={id('Gem')}>
          <polygon points={GEM} />
        </clipPath>
      </defs>

      <rect
        x="6"
        y="6"
        width="228"
        height="228"
        rx="56"
        fill={url('Tile')}
        stroke={url('Rim')}
        strokeWidth="6"
      />
      <polygon points={GEM} fill="#0d0e11" />
      <g clipPath={url('Gem')}>
        <polygon points="122,34 142,76 106,86 82,62" fill={url('Light')} />
        <polygon points="82,62 106,86 92,136 76,174 58,116" fill="#9ca3af" fillOpacity="0.34" />
        <polygon points="122,34 166,64 182,118 148,106 142,76" fill="#9ca3af" fillOpacity="0.3" />
        <polygon points="148,106 182,118 158,176 138,152" fill={url('Shade')} />
        <polygon points="76,174 92,136 114,162 116,204" fill="#272930" fillOpacity="0.9" />
        <circle cx="118" cy="122" r="52" fill={url('Core')} />
        <ellipse cx="116" cy="118" rx="17" ry="21" fill="#ffd166" />
      </g>
      <g stroke="#ffb703" strokeWidth="5" strokeLinecap="round" strokeOpacity="0.85">
        <line x1="122" y1="34" x2="106" y2="86" />
        <line x1="82" y1="62" x2="106" y2="86" />
        <line x1="106" y1="86" x2="92" y2="136" />
        <line x1="142" y1="76" x2="148" y2="106" />
      </g>
      <polygon
        points={GEM}
        stroke="#ffb703"
        strokeWidth="8"
        strokeLinejoin="round"
        strokeOpacity="0.9"
      />
    </svg>
  );
}
