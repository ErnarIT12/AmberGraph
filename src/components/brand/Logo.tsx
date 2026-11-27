import './logo.css';
import { useSvgIds } from './useSvgIds';
import { useThemeStore } from '../../store/theme';

export type LogoVariant = 'mark' | 'icon';

interface LogoProps {
  /** Rendered width and height in px. Mark: 20 to 32 (default 24). Icon: 64 to 160 (default 112). */
  size?: number;
  /** "mark" is the minimal outline for headers; "icon" is the full app icon. */
  variant?: LogoVariant;
  className?: string;
}

/** Gradient stops per face of the icon: [top-left, mid-left, top-middle, right-top, bottom-right, front]. */
const FACES = [
  { name: 'tl', points: '84,60 126,48 98,76 62,82', box: [62, 50, 126, 82] },
  { name: 'ml', points: '62,82 98,76 101,108 50,114', box: [50, 80, 104, 114] },
  { name: 'tm', points: '126,48 176,72 175,110 149,129 101,108 98,76', box: [100, 50, 176, 128] },
  { name: 'rt', points: '176,72 194,146 175,110', box: [175, 72, 194, 146] },
  { name: 'br', points: '175,110 194,146 166,178 149,129', box: [149, 112, 190, 178] },
  { name: 'fr', points: '50,114 101,108 149,129 166,178 108,192 64,162', box: [60, 110, 160, 192] },
] as const;

type Stops = readonly (readonly [number, string])[];

const LIGHT_STOPS: Record<string, Stops> = {
  tl: [
    [0, '#FEF9C3'],
    [100, '#FDE68A'],
  ],
  ml: [
    [0, '#FDE68A'],
    [100, '#FCD34D'],
  ],
  tm: [
    [0, '#FEF3C7'],
    [55, '#FDE047'],
    [100, '#FBBF24'],
  ],
  rt: [
    [0, '#F59E0B'],
    [100, '#D97706'],
  ],
  br: [
    [0, '#FBBF24'],
    [100, '#EAB308'],
  ],
  fr: [
    [0, '#FCD34D'],
    [55, '#F59E0B'],
    [100, '#D97706'],
  ],
};

const DARK_STOPS: Record<string, Stops> = {
  tl: [
    [0, '#FEF3C7'],
    [100, '#FCD34D'],
  ],
  ml: [
    [0, '#FDE68A'],
    [100, '#F59E0B'],
  ],
  tm: [
    [0, '#FEF08A'],
    [100, '#F59E0B'],
  ],
  rt: [
    [0, '#D97706'],
    [100, '#92400E'],
  ],
  br: [
    [0, '#F59E0B'],
    [100, '#B45309'],
  ],
  fr: [
    [0, '#FBBF24'],
    [100, '#B45309'],
  ],
};

/** Edges inside the polyhedron, shared by mark and icon. */
const INNER_EDGES: readonly (readonly [number, number, number, number])[] = [
  [126, 48, 98, 76],
  [62, 82, 98, 76],
  [98, 76, 101, 108],
  [50, 114, 101, 108],
  [101, 108, 149, 129],
  [176, 72, 175, 110],
  [175, 110, 149, 129],
  [175, 110, 194, 146],
  [149, 129, 166, 178],
];

const ICON_OUTLINE = '126,48 176,72 194,146 166,178 108,192 64,162 50,114 62,82 84,60';

function Mark({ size, className }: { size: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Amber"
      className={className ? `amber-mark ${className}` : 'amber-mark'}
    >
      <polygon className="amber-mark-face" points="126,40 182,68 180,112 152,132 98,108 94,72" />
      <polygon className="amber-mark-face-soft" points="80,54 126,40 94,72 56,78" />
      <g className="amber-mark-ink" strokeWidth={size < 48 ? 7 : 5.5} strokeLinecap="round">
        <line x1="126" y1="40" x2="94" y2="72" />
        <line x1="56" y1="78" x2="94" y2="72" />
        <line x1="94" y1="72" x2="98" y2="108" />
        <line x1="42" y1="116" x2="98" y2="108" />
        <line x1="98" y1="108" x2="152" y2="132" />
        <line x1="182" y1="68" x2="180" y2="112" />
        <line x1="180" y1="112" x2="152" y2="132" />
        <line x1="180" y1="112" x2="202" y2="152" />
        <line x1="152" y1="132" x2="170" y2="188" />
      </g>
      <polygon
        className="amber-mark-outline"
        points="126,40 182,68 202,152 170,188 106,204 58,170 42,116 56,78 80,54"
        strokeWidth={size < 48 ? 10 : 8.5}
        strokeLinejoin="round"
      />
      <circle className="amber-mark-node" cx="98" cy="108" r={size < 48 ? 9 : 7.5} />
      <circle className="amber-mark-node" cx="152" cy="132" r={size < 48 ? 9 : 7.5} />
    </svg>
  );
}

function Icon({ size, className, dark }: { size: number; className?: string; dark: boolean }) {
  const { id, url } = useSvgIds('amb');
  const stops = dark ? DARK_STOPS : LIGHT_STOPS;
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
          id={id('bg')}
          x1="20"
          y1="12"
          x2="220"
          y2="228"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={dark ? '#1E2026' : '#FFFFFF'} />
          <stop offset="100%" stopColor={dark ? '#131418' : '#F6F2E7'} />
        </linearGradient>
        {FACES.map(({ name, box }) => (
          <linearGradient
            key={name}
            id={id(name)}
            x1={box[0]}
            y1={box[1]}
            x2={box[2]}
            y2={box[3]}
            gradientUnits="userSpaceOnUse"
          >
            {stops[name].map(([offset, color]) => (
              <stop key={offset} offset={`${offset}%`} stopColor={color} />
            ))}
          </linearGradient>
        ))}
      </defs>
      <rect
        x="8"
        y="8"
        width="224"
        height="224"
        rx="52"
        fill={url('bg')}
        stroke={dark ? '#343842' : '#E7E5DC'}
        strokeWidth="2"
      />
      <g className="amber-logo-float">
        {FACES.map(({ name, points }) => (
          <polygon key={name} points={points} fill={url(name)} />
        ))}
        {!dark && (
          <polygon
            className="amber-logo-sheen"
            points="126,48 176,72 175,110 149,129 101,108 98,76"
            fill="#FFFFFF"
          />
        )}
        <g
          stroke={dark ? '#FEF3C7' : '#B45309'}
          strokeOpacity={dark ? 0.45 : 0.35}
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          {INNER_EDGES.map(([x1, y1, x2, y2]) => (
            <line key={`${x1}-${y1}-${x2}-${y2}`} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </g>
        <polygon
          points={ICON_OUTLINE}
          fill="none"
          stroke={dark ? '#FEF08A' : '#92400E'}
          strokeOpacity={dark ? 0.55 : 0.48}
          strokeWidth={dark ? 2 : 2.4}
          strokeLinejoin="round"
        />
        {[
          [101, 108],
          [149, 129],
        ].map(([cx, cy]) => (
          <circle
            key={cx}
            className="amber-logo-node"
            cx={cx}
            cy={cy}
            r="3.4"
            fill={dark ? '#FFFBEB' : '#FFFFFF'}
            stroke={dark ? 'none' : '#D97706'}
            strokeWidth="1.4"
          />
        ))}
      </g>
    </svg>
  );
}

/**
 * The Amber logo. "mark" (default) is the minimal outline for headers, drawn with theme tokens;
 * "icon" is the full app icon, light or dark by the current theme, with a gentle breathing
 * animation that prefers-reduced-motion turns off (see logo.css).
 */
export function Logo({ size, variant = 'mark', className }: LogoProps) {
  const dark = useThemeStore((s) => s.resolved) === 'dark';
  if (variant === 'icon') return <Icon size={size ?? 112} className={className} dark={dark} />;
  return <Mark size={size ?? 24} className={className} />;
}
