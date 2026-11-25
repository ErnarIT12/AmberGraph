import './logo.css';
import { useSvgIds } from './useSvgIds';

interface LogoProps {
  /** Rendered width and height in px. Use 64 to 160 for the full logo. */
  size?: number;
  className?: string;
}

/**
 * The full animated Amber logo (assets/brand/amber-logo-animated.svg).
 * Home hero and splash only; use LogoMark at 32px and below.
 * Animations are scoped under .amber-logo and switched off by prefers-reduced-motion.
 */
export function Logo({ size = 112, className }: LogoProps) {
  const { id, url } = useSvgIds('amb');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Amber"
      className={className ? `amber-logo ${className}` : 'amber-logo'}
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
          <stop offset="0%" stopColor="#ff9e00" stopOpacity="0.65" />
          <stop offset="34%" stopColor="#525866" stopOpacity="0.35" />
          <stop offset="72%" stopColor="#181a20" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#272930" stopOpacity="0.7" />
        </linearGradient>
        <radialGradient id={id('Tile')} cx="46%" cy="32%" r="76%">
          <stop offset="0%" stopColor="#1c1d22" />
          <stop offset="55%" stopColor="#121317" />
          <stop offset="100%" stopColor="#090a0c" />
        </radialGradient>
        <radialGradient id={id('Subsurface')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd166" stopOpacity="1" />
          <stop offset="36%" stopColor="#ff7b00" stopOpacity="0.92" />
          <stop offset="72%" stopColor="#d00000" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#d00000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('Halo')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ff7b00" stopOpacity="0.3" />
          <stop offset="58%" stopColor="#d00000" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#090a0c" stopOpacity="0" />
        </radialGradient>
        <linearGradient
          id={id('Apex')}
          x1="82"
          y1="34"
          x2="146"
          y2="92"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ffd166" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#9ca3af" stopOpacity="0.86" />
          <stop offset="100%" stopColor="#4b5563" stopOpacity="0.72" />
        </linearGradient>
        <linearGradient
          id={id('RightTop')}
          x1="122"
          y1="34"
          x2="182"
          y2="118"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#9ca3af" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#272930" stopOpacity="0.82" />
        </linearGradient>
        <linearGradient
          id={id('LeftFlank')}
          x1="58"
          y1="62"
          x2="106"
          y2="144"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#9ca3af" stopOpacity="0.88" />
          <stop offset="55%" stopColor="#4b5563" stopOpacity="0.74" />
          <stop offset="100%" stopColor="#18191e" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient
          id={id('Heart')}
          x1="94"
          y1="74"
          x2="148"
          y2="158"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ffd166" stopOpacity="0.45" />
          <stop offset="48%" stopColor="#4b5563" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#18191e" stopOpacity="0.72" />
        </linearGradient>
        <linearGradient
          id={id('RightFlank')}
          x1="142"
          y1="92"
          x2="182"
          y2="176"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4b5563" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#0d0e11" stopOpacity="0.94" />
        </linearGradient>
        <linearGradient
          id={id('BotLeft')}
          x1="76"
          y1="138"
          x2="116"
          y2="204"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#272930" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#0d0e11" stopOpacity="0.96" />
        </linearGradient>
        <linearGradient
          id={id('BotRight')}
          x1="116"
          y1="146"
          x2="158"
          y2="204"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#18191e" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#0d0e11" stopOpacity="0.98" />
        </linearGradient>
        <linearGradient id={id('SweepGrad')} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="50%" stopColor="#ffd166" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={id('Squircle')}>
          <rect x="10" y="10" width="220" height="220" rx="48" />
        </clipPath>
        <clipPath id={id('GemClip')}>
          <polygon points="122,34 166,64 182,118 158,176 116,204 76,174 58,116 82,62" />
        </clipPath>
        <filter id={id('Shadow')} x="-25%" y="-20%" width="150%" height="155%">
          <feDropShadow dx="0" dy="12" stdDeviation="9" floodColor="#050507" floodOpacity="0.82" />
        </filter>
        <filter id={id('Blur')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="8.5" />
        </filter>
        <filter id={id('Glow')} x="-45%" y="-45%" width="190%" height="190%">
          <feGaussianBlur stdDeviation="2.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <rect
        x="5"
        y="5"
        width="230"
        height="230"
        rx="52"
        fill="#141519"
        stroke={url('Rim')}
        strokeWidth="2"
      />
      <g clipPath={url('Squircle')}>
        <rect x="10" y="10" width="220" height="220" fill={url('Tile')} />
        <circle cx="120" cy="122" r="96" fill={url('Halo')} />
        <g className="amb-astrolabe">
          <circle
            cx="120"
            cy="122"
            r="88"
            stroke="#ff9e00"
            strokeOpacity="0.16"
            strokeWidth="0.9"
            strokeDasharray="36 22 6 22"
          />
          <circle
            cx="120"
            cy="122"
            r="74"
            stroke="#4b5563"
            strokeOpacity="0.14"
            strokeWidth="0.8"
            strokeDasharray="14 28"
          />
          <circle cx="120" cy="34" r="2" fill="#ffd166" fillOpacity="0.8" />
          <circle cx="120" cy="210" r="1.6" fill="#9ca3af" fillOpacity="0.6" />
        </g>
        <g filter={url('Shadow')}>
          <polygon
            points="122,34 166,64 182,118 158,176 116,204 76,174 58,116 82,62"
            fill="#0d0e11"
            fillOpacity="0.92"
          />
          <circle
            className="amb-core-glow"
            cx="118"
            cy="122"
            r="44"
            fill={url('Subsurface')}
            filter={url('Blur')}
          />
          <ellipse
            className="amb-core-glow"
            cx="116"
            cy="116"
            rx="18"
            ry="22"
            fill="#ffd166"
            fillOpacity="0.72"
          />
          <g
            stroke="#ff9e00"
            strokeOpacity="0.3"
            strokeWidth="1.15"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          >
            <path d="M 116 168 L 116 134 L 98 114 L 104 82" />
            <path d="M 116 146 L 138 124 L 134 94" />
            <path d="M 98 114 L 82 122" />
            <path d="M 138 124 L 154 116" />
          </g>
          <g strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path className="amb-n1" d="M 116 168 L 116 134 L 98 114 L 104 82" />
            <path className="amb-n2" d="M 116 146 L 138 124 L 134 94" />
          </g>
          <circle className="amb-bubble amb-b1" cx="104" cy="81" r="2.2" />
          <circle className="amb-bubble amb-b2" cx="134" cy="93" r="1.9" />
          <circle className="amb-bubble amb-b3" cx="98" cy="114" r="2.1" />
          <circle className="amb-bubble amb-b4" cx="138" cy="124" r="1.8" />
          <circle className="amb-bubble amb-b2" cx="112" cy="148" r="1.3" />
          <g strokeLinejoin="round">
            <polygon
              points="122,34 142,76 106,86 82,62"
              fill={url('Apex')}
              stroke="#ffb703"
              strokeOpacity="0.55"
              strokeWidth="0.85"
            />
            <polygon
              points="122,34 166,64 182,118 148,106 142,76"
              fill={url('RightTop')}
              stroke="#9ca3af"
              strokeOpacity="0.4"
              strokeWidth="0.85"
            />
            <polygon
              points="82,62 106,86 92,136 76,174 58,116"
              fill={url('LeftFlank')}
              stroke="#ffb703"
              strokeOpacity="0.48"
              strokeWidth="0.85"
            />
            <polygon
              points="106,86 142,76 148,106 138,152 114,162 92,136"
              fill={url('Heart')}
              stroke="#ffb703"
              strokeOpacity="0.45"
              strokeWidth="0.9"
            />
            <polygon
              points="148,106 182,118 158,176 138,152"
              fill={url('RightFlank')}
              stroke="#4b5563"
              strokeOpacity="0.32"
              strokeWidth="0.85"
            />
            <polygon
              points="76,174 92,136 114,162 116,204"
              fill={url('BotLeft')}
              stroke="#9ca3af"
              strokeOpacity="0.34"
              strokeWidth="0.85"
            />
            <polygon
              points="114,162 138,152 158,176 116,204"
              fill={url('BotRight')}
              stroke="#4b5563"
              strokeOpacity="0.28"
              strokeWidth="0.85"
            />
          </g>
          <polygon
            className="amb-shimmer"
            points="122,34 142,76 106,86 82,62"
            fill="#ffd166"
            opacity="0.08"
          />
          <polygon
            className="amb-shimmer amb-s1"
            points="106,86 142,76 148,106 138,152 114,162 92,136"
            fill="#ffd166"
            opacity="0.08"
          />
          <polygon
            className="amb-shimmer amb-s2"
            points="148,106 182,118 158,176 138,152"
            fill="#9ca3af"
            opacity="0.08"
          />
          <g stroke="#ffb703" strokeLinecap="round">
            <line x1="122" y1="34" x2="106" y2="86" strokeWidth="1.35" strokeOpacity="0.85" />
            <line x1="122" y1="34" x2="142" y2="76" strokeWidth="1.15" strokeOpacity="0.7" />
            <line x1="82" y1="62" x2="106" y2="86" strokeWidth="1.2" strokeOpacity="0.78" />
            <line x1="106" y1="86" x2="92" y2="136" strokeWidth="1.05" strokeOpacity="0.65" />
            <line x1="142" y1="76" x2="148" y2="106" strokeWidth="0.95" strokeOpacity="0.55" />
          </g>
          <g clipPath={url('GemClip')}>
            <rect
              className="amb-sweep-beam"
              x="25"
              y="20"
              width="48"
              height="200"
              fill={url('SweepGrad')}
            />
          </g>
          <polygon
            points="122,34 166,64 182,118 158,176 116,204 76,174 58,116 82,62"
            fill="none"
            stroke="#ffb703"
            strokeOpacity="0.58"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <circle cx="122" cy="35" r="2.8" fill="#ffd166" filter={url('Glow')} />
        </g>
        <rect
          x="10.5"
          y="10.5"
          width="219"
          height="219"
          rx="47.5"
          stroke="#ffffff"
          strokeOpacity="0.11"
          strokeWidth="1"
        />
      </g>
    </svg>
  );
}
