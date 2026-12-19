import React, { useEffect, useId, useState } from 'react';
import { CanonicalThemeId, normalizeThemeId } from '../themes/themeConfig';

function readThemeFromDocument(): CanonicalThemeId {
  if (typeof document === 'undefined') return 'preto';
  const classes = Array.from(document.documentElement.classList);
  const found = classes.find((c) => c.startsWith('theme-'));
  if (found) {
    return normalizeThemeId(found.replace('theme-', ''));
  }
  try {
    const saved = window.localStorage?.getItem('story_codex_theme');
    if (saved) return normalizeThemeId(saved);
  } catch (_) {}
  return 'preto';
}

/**
 * Observes the root HTML theme class so shared decorative components react
 * automatically to theme switches without prop drilling across screens.
 */
export function useDocumentTheme(explicitTheme?: string): CanonicalThemeId {
  const [docTheme, setDocTheme] = useState<CanonicalThemeId>(() =>
    explicitTheme ? normalizeThemeId(explicitTheme) : readThemeFromDocument()
  );

  useEffect(() => {
    if (explicitTheme) {
      setDocTheme(normalizeThemeId(explicitTheme));
      return;
    }

    setDocTheme(readThemeFromDocument());

    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      setDocTheme(readThemeFromDocument());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, [explicitTheme]);

  return explicitTheme ? normalizeThemeId(explicitTheme) : docTheme;
}

/**
 * Generates an accurate mechanical spur gear SVG path with tapered flanks and flat tips.
 */
function buildGearPath(
  cx: number,
  cy: number,
  outerR: number,
  rootR: number,
  teeth: number
): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const base = i * step;
    const a0 = base - step * 0.32;
    const a1 = base - step * 0.19;
    const a2 = base + step * 0.19;
    const a3 = base + step * 0.32;

    const p0x = (cx + rootR * Math.cos(a0)).toFixed(2);
    const p0y = (cy + rootR * Math.sin(a0)).toFixed(2);
    const p1x = (cx + outerR * Math.cos(a1)).toFixed(2);
    const p1y = (cy + outerR * Math.sin(a1)).toFixed(2);
    const p2x = (cx + outerR * Math.cos(a2)).toFixed(2);
    const p2y = (cy + outerR * Math.sin(a2)).toFixed(2);
    const p3x = (cx + rootR * Math.cos(a3)).toFixed(2);
    const p3y = (cy + rootR * Math.sin(a3)).toFixed(2);

    pts.push(i === 0 ? `M${p0x} ${p0y}` : `L${p0x} ${p0y}`);
    pts.push(`L${p1x} ${p1y}`);
    pts.push(`L${p2x} ${p2y}`);
    pts.push(`L${p3x} ${p3y}`);
  }
  pts.push('Z');
  return pts.join(' ');
}

/**
 * Generates annular wedge paths for stained-glass rose window petals or pierced gear cutouts.
 */
function buildSectorPath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number
): string {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const a1 = toRad(startDeg);
  const a2 = toRad(endDeg);
  const x1i = (cx + rInner * Math.cos(a1)).toFixed(2);
  const y1i = (cy + rInner * Math.sin(a1)).toFixed(2);
  const x1o = (cx + rOuter * Math.cos(a1)).toFixed(2);
  const y1o = (cy + rOuter * Math.sin(a1)).toFixed(2);
  const x2o = (cx + rOuter * Math.cos(a2)).toFixed(2);
  const y2o = (cy + rOuter * Math.sin(a2)).toFixed(2);
  const x2i = (cx + rInner * Math.cos(a2)).toFixed(2);
  const y2i = (cy + rInner * Math.sin(a2)).toFixed(2);
  const large = endDeg - startDeg > 180 ? 1 : 0;

  return `M${x1i} ${y1i} L${x1o} ${y1o} A${rOuter} ${rOuter} 0 ${large} 1 ${x2o} ${y2o} L${x2i} ${y2i} A${rInner} ${rInner} 0 ${large} 0 ${x1i} ${y1i} Z`;
}

const MINI_GEAR_8 = buildGearPath(12, 12, 10.2, 7.8, 8);
const STEAMPUNK_MAIN_GEAR = buildGearPath(160, 160, 146, 122, 18);
const STEAMPUNK_COPPER_GEAR = buildGearPath(100, 100, 88, 70, 12);
const STEAMPUNK_PINION_GEAR = buildGearPath(70, 70, 60, 46, 10);

/**
 * Illustrated 3D-shaded clockwork gear with beveled metallic rings, spokes, and rivets.
 */
const IllustratedGear: React.FC<{
  teeth: number;
  cx: number;
  cy: number;
  outerR: number;
  rootR: number;
  rimInnerR: number;
  hubR: number;
  spokes: number;
  tone: 'brass' | 'copper' | 'bronze';
  gearPath: string;
  viewBox: string;
  className?: string;
}> = ({
  teeth,
  cx,
  cy,
  outerR,
  rootR,
  rimInnerR,
  hubR,
  spokes,
  tone,
  gearPath,
  viewBox,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const palette =
    tone === 'copper'
      ? { hi: '#f2b885', mid: '#c86e32', dark: '#59290d', stroke: '#361706' }
      : tone === 'bronze'
      ? { hi: '#e8c486', mid: '#a87032', dark: '#4a2e11', stroke: '#2c1a08' }
      : { hi: '#fbe094', mid: '#d98a2b', dark: '#6d3e0f', stroke: '#3a1f05' };

  const spokeStep = 360 / spokes;
  const rivetCount = Math.min(spokes, 6);

  return (
    <svg viewBox={viewBox} fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={`gear-grad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={palette.hi} />
          <stop offset="48%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.dark} />
        </linearGradient>
        <radialGradient id={`gear-hub-${uid}`} cx="38%" cy="35%" r="65%">
          <stop offset="0%" stopColor={palette.hi} />
          <stop offset="55%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.dark} />
        </radialGradient>
      </defs>

      {/* Outer shadow depth ring */}
      <path d={gearPath} fill={palette.stroke} transform="translate(2.5 3.5)" opacity="0.55" />

      {/* Main gear body with toothed rim */}
      <path
        d={gearPath}
        fill={`url(#gear-grad-${uid})`}
        stroke={palette.hi}
        strokeWidth="1.2"
        strokeOpacity="0.65"
      />

      {/* Inner recessed gear track */}
      <circle
        cx={cx}
        cy={cy}
        r={rootR - 6}
        fill={palette.stroke}
        fillOpacity="0.48"
        stroke={palette.hi}
        strokeWidth="1"
        strokeOpacity="0.45"
      />

      {/* Cutout spoke apertures */}
      {Array.from({ length: spokes }).map((_, idx) => {
        const start = idx * spokeStep + 9;
        const end = (idx + 1) * spokeStep - 9;
        return (
          <path
            key={`sp-${idx}`}
            d={buildSectorPath(cx, cy, hubR + 6, rimInnerR, start, end)}
            fill="#0e0a07"
            fillOpacity="0.78"
            stroke={palette.hi}
            strokeWidth="0.9"
            strokeOpacity="0.35"
          />
        );
      })}

      {/* Beveled outer rim ring */}
      <circle
        cx={cx}
        cy={cy}
        r={(rootR + rimInnerR) / 2}
        stroke={palette.hi}
        strokeWidth="1.2"
        strokeOpacity="0.3"
        strokeDasharray={`${Math.max(4, Math.round(outerR / teeth))} 5`}
      />

      {/* Hub plate */}
      <circle
        cx={cx}
        cy={cy}
        r={hubR}
        fill={`url(#gear-hub-${uid})`}
        stroke={palette.hi}
        strokeWidth="1.4"
        strokeOpacity="0.7"
      />

      {/* Hub bolts */}
      {Array.from({ length: rivetCount }).map((_, idx) => {
        const ang = (idx * Math.PI * 2) / rivetCount;
        const rx = cx + (hubR * 0.64) * Math.cos(ang);
        const ry = cy + (hubR * 0.64) * Math.sin(ang);
        return (
          <g key={`rv-${idx}`}>
            <circle cx={rx} cy={ry} r="2.8" fill={palette.stroke} />
            <circle cx={rx} cy={ry} r="2.1" fill={palette.hi} fillOpacity="0.85" />
          </g>
        );
      })}

      {/* Center axle pin & keyway */}
      <circle cx={cx} cy={cy} r={hubR * 0.34} fill="#140e09" stroke={palette.hi} strokeWidth="1.4" />
      <circle cx={cx} cy={cy} r={hubR * 0.14} fill={palette.hi} fillOpacity="0.85" />
    </svg>
  );
};

/**
 * Miniature SVG motif representing each theme's aesthetic identity
 * (used inside the theme selector, header emblem, and subtle section accents).
 */
export const ThemeEmblem: React.FC<{
  themeId: CanonicalThemeId;
  size?: number;
  className?: string;
}> = ({ themeId, size = 16, className = '' }) => {
  switch (themeId) {
    case 'preto':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 12h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'branco':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 9h8M8 13h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'steampunk':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path d={MINI_GEAR_8} stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
        </svg>
      );

    case 'neon':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M4 20V11h3V6h3V3l2-1.5L14 3v4h3v4h3v9"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M2 20h20M12 7v3M9.5 14h1.5M13 11h1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="square" />
        </svg>
      );

    case 'vintage':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M6 3.5h9l3.5 3.5V20.5H6z"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
          <path d="M15 3.5V7h3.5M9 10h6M9 13h4.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
          <circle cx="15" cy="16.5" r="2.2" fill="currentColor" fillOpacity="0.85" />
        </svg>
      );

    case 'vitoriano':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M6 21V11.5C6 7 12 3 12 3s6 4 6 8.5V21"
            stroke="currentColor"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="10.2" r="2.6" stroke="currentColor" strokeWidth="1.2" />
          <path d="M12 6.2v12.5M9.2 14.5L12 12l2.8 2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );

    case 'cosmico':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <circle cx="12" cy="10.2" r="5.6" stroke="currentColor" strokeWidth="1.4" />
          <path d="M9.8 8.2a3.2 3.2 0 0 1 2.5-1.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M7.5 19.5c1.5-2 7.5-2 9 0M6.5 20.5h11" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          <circle cx="18.8" cy="5.2" r="1" fill="currentColor" />
          <circle cx="5.2" cy="6.2" r="0.9" fill="currentColor" />
        </svg>
      );
  }
};

/**
 * Ambient viewport background ornament layer.
 * Strictly pointer-events-none, aria-hidden, and clipped inside parent bounds
 * so it never blocks interactions or introduces horizontal scrollbars.
 */
export const ThemeCanvasBackdrop: React.FC<{ theme?: string }> = ({ theme }) => {
  const activeTheme = useDocumentTheme(theme);
  const uid = useId().replace(/:/g, '');

  if (activeTheme === 'preto' || activeTheme === 'branco') {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none z-0"
    >
      {/* =====================================================================
          1. STEAMPUNK: Interlocking 3D Clockwork Gears & Chronometer Gauge
          ===================================================================== */}
      {activeTheme === 'steampunk' && (
        <>
          {/* Top-right interlocking clockwork assembly */}
          <div className="absolute -top-16 -right-16 sm:-top-20 sm:-right-20 w-56 h-56 sm:w-72 sm:h-72 lg:w-88 lg:h-88 opacity-[0.22]">
            <IllustratedGear
              teeth={18}
              cx={160}
              cy={160}
              outerR={146}
              rootR={122}
              rimInnerR={106}
              hubR={40}
              spokes={6}
              tone="brass"
              gearPath={STEAMPUNK_MAIN_GEAR}
              viewBox="0 0 320 320"
              className="codex-gear-slow w-full h-full"
            />
          </div>

          <div className="absolute top-20 right-16 sm:top-28 sm:right-28 w-32 h-32 sm:w-44 sm:h-44 opacity-[0.19]">
            <IllustratedGear
              teeth={12}
              cx={100}
              cy={100}
              outerR={88}
              rootR={70}
              rimInnerR={58}
              hubR={24}
              spokes={5}
              tone="copper"
              gearPath={STEAMPUNK_COPPER_GEAR}
              viewBox="0 0 200 200"
              className="codex-gear-reverse w-full h-full"
            />
          </div>

          {/* Bottom-left meshed gears */}
          <div className="absolute -bottom-16 -left-16 sm:-bottom-20 sm:-left-16 w-48 h-48 sm:w-64 sm:h-64 opacity-[0.20]">
            <IllustratedGear
              teeth={12}
              cx={100}
              cy={100}
              outerR={88}
              rootR={70}
              rimInnerR={58}
              hubR={24}
              spokes={6}
              tone="bronze"
              gearPath={STEAMPUNK_COPPER_GEAR}
              viewBox="0 0 200 200"
              className="codex-gear-reverse w-full h-full"
            />
          </div>

          <div className="hidden sm:block absolute bottom-14 left-24 sm:bottom-20 sm:left-32 w-28 h-28 sm:w-36 sm:h-36 opacity-[0.17]">
            <IllustratedGear
              teeth={10}
              cx={70}
              cy={70}
              outerR={60}
              rootR={46}
              rimInnerR={36}
              hubR={16}
              spokes={4}
              tone="brass"
              gearPath={STEAMPUNK_PINION_GEAR}
              viewBox="0 0 140 140"
              className="codex-gear-slow w-full h-full"
            />
          </div>

          {/* Bottom-right Victorian pressure/chronometer gauge dial */}
          <svg
            viewBox="0 0 160 160"
            fill="none"
            className="hidden md:block absolute bottom-4 right-5 w-28 h-28 lg:w-36 lg:h-36 opacity-[0.22]"
          >
            <defs>
              <linearGradient id={`st-bezel-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f8d284" />
                <stop offset="50%" stopColor="#b56c23" />
                <stop offset="100%" stopColor="#4c290b" />
              </linearGradient>
              <radialGradient id={`st-dial-${uid}`} cx="50%" cy="45%" r="55%">
                <stop offset="0%" stopColor="#2e2318" />
                <stop offset="100%" stopColor="#140e09" />
              </radialGradient>
            </defs>
            <circle cx="80" cy="80" r="68" fill={`url(#st-dial-${uid})`} stroke={`url(#st-bezel-${uid})`} strokeWidth="7" />
            <circle cx="80" cy="80" r="59" stroke="#e0912d" strokeWidth="1" strokeOpacity="0.5" />
            <circle cx="80" cy="80" r="46" stroke="#c87b29" strokeWidth="0.9" strokeDasharray="3 5" strokeOpacity="0.55" />
            {/* Dial graduations */}
            {Array.from({ length: 16 }).map((_, i) => {
              const a = ((-210 + i * 16) * Math.PI) / 180;
              const x1 = 80 + 50 * Math.cos(a);
              const y1 = 80 + 50 * Math.sin(a);
              const x2 = 80 + (i % 3 === 0 ? 41 : 45) * Math.cos(a);
              const y2 = 80 + (i % 3 === 0 ? 41 : 45) * Math.sin(a);
              return (
                <line
                  key={`tk-${i}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#f7d38c"
                  strokeWidth={i % 3 === 0 ? '1.8' : '1'}
                  strokeOpacity="0.8"
                />
              );
            })}
            {/* Bezel rivets */}
            {Array.from({ length: 8 }).map((_, i) => {
              const a = (i * Math.PI) / 4;
              return <circle key={`br-${i}`} cx={80 + 68 * Math.cos(a)} cy={80 + 68 * Math.sin(a)} r="2.2" fill="#f8d284" />;
            })}
            {/* Indicator hand */}
            <path d="M74 88 L80 34 L86 88 L80 96 Z" fill="#e0912d" fillOpacity="0.9" />
            <circle cx="80" cy="80" r="6" fill="#f8d284" stroke="#3b1f07" strokeWidth="1.5" />
            {/* Glass specular curve */}
            <path d="M40 52 A46 46 0 0 1 110 42" stroke="#ffffff" strokeWidth="2" strokeOpacity="0.16" strokeLinecap="round" />
          </svg>
        </>
      )}

      {/* =====================================================================
          2. GÓTICO VITORIANO: Stained-Glass Rose Window, Pointed Arches & Arabesques
          ===================================================================== */}
      {activeTheme === 'vitoriano' && (
        <>
          {/* Cathedral Stained-Glass Rose Window (Top-Right) */}
          <svg
            viewBox="0 0 320 320"
            fill="none"
            className="absolute -top-12 -right-12 sm:-top-16 sm:-right-16 w-60 h-60 sm:w-80 sm:h-80 lg:w-96 lg:h-96 opacity-[0.26]"
          >
            <defs>
              <radialGradient id={`vt-glow-${uid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#d4af37" stopOpacity="0.35" />
                <stop offset="60%" stopColor="#9f1239" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#0d0508" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="160" cy="160" r="150" fill={`url(#vt-glow-${uid})`} />
            {/* Outer lead & gold stone tracery */}
            <circle cx="160" cy="160" r="142" stroke="#d4af37" strokeWidth="2.5" strokeOpacity="0.65" />
            <circle cx="160" cy="160" r="134" stroke="#0d0508" strokeWidth="3.5" />
            <circle cx="160" cy="160" r="132" stroke="#d4af37" strokeWidth="1.2" strokeOpacity="0.5" />

            {/* 12 Stained-Glass Rose Petals */}
            {Array.from({ length: 12 }).map((_, idx) => {
              const start = idx * 30 + 2;
              const end = (idx + 1) * 30 - 2;
              const jewelColors = ['#9f1239', '#6b21a8', '#1e3a8a', '#b45309'];
              const fill = jewelColors[idx % jewelColors.length];
              return (
                <g key={`rose-${idx}`}>
                  <path
                    d={buildSectorPath(160, 160, 56, 128, start, end)}
                    fill={fill}
                    fillOpacity="0.46"
                    stroke="#0d0508"
                    strokeWidth="2.4"
                  />
                  <path
                    d={buildSectorPath(160, 160, 58, 124, start + 3, end - 3)}
                    stroke="#d4af37"
                    strokeWidth="0.9"
                    strokeOpacity="0.55"
                  />
                </g>
              );
            })}

            {/* Inner Quatrefoil Ring */}
            {Array.from({ length: 6 }).map((_, idx) => {
              const start = idx * 60 + 4;
              const end = (idx + 1) * 60 - 4;
              return (
                <path
                  key={`inner-rose-${idx}`}
                  d={buildSectorPath(160, 160, 22, 52, start, end)}
                  fill={idx % 2 === 0 ? '#d4af37' : '#9f1239'}
                  fillOpacity="0.42"
                  stroke="#0d0508"
                  strokeWidth="2"
                />
              );
            })}

            {/* Center Gothic Star Oculus */}
            <circle cx="160" cy="160" r="22" fill="#17080e" stroke="#d4af37" strokeWidth="2" />
            <polygon
              points="160,141 165,155 179,160 165,165 160,179 155,165 141,160 155,155"
              fill="#d4af37"
              fillOpacity="0.85"
            />
          </svg>

          {/* Pointed Ogival Cathedral Arch + Lancet Stained Glass (Bottom-Left) */}
          <svg
            viewBox="0 0 240 300"
            fill="none"
            className="absolute -bottom-4 -left-4 w-48 h-60 sm:w-64 sm:h-80 opacity-[0.23]"
          >
            {/* Pointed outer arch */}
            <path
              d="M22 296 V134 C22 72 120 14 120 14 C120 14 218 72 218 134 V296"
              fill="#1b0910"
              fillOpacity="0.55"
              stroke="#d4af37"
              strokeWidth="2.4"
            />
            <path
              d="M34 296 V138 C34 84 120 32 120 32 C120 32 206 84 206 138 V296"
              stroke="#d4af37"
              strokeWidth="1.1"
              strokeOpacity="0.7"
            />
            {/* Twin pointed sub-lancets with ruby/amethyst glass */}
            <path
              d="M44 296 V164 C44 134 80 108 80 108 C80 108 116 134 116 164 V296 Z"
              fill="#9f1239"
              fillOpacity="0.32"
              stroke="#d4af37"
              strokeWidth="1.5"
            />
            <path
              d="M124 296 V164 C124 134 160 108 160 108 C160 108 196 134 196 164 V296 Z"
              fill="#581c87"
              fillOpacity="0.30"
              stroke="#d4af37"
              strokeWidth="1.5"
            />
            {/* Diamond stained-glass lead lattice inside lancets */}
            <path
              d="M44 185 L80 150 L116 185 L80 220 Z M44 235 L80 200 L116 235 L80 270 Z M124 185 L160 150 L196 185 L160 220 Z M124 235 L160 200 L196 235 L160 270 Z"
              stroke="#0d0508"
              strokeWidth="1.6"
            />
            {/* Top oculus rosette inside arch */}
            <circle cx="120" cy="76" r="22" fill="#d4af37" fillOpacity="0.22" stroke="#d4af37" strokeWidth="1.6" />
            <path d="M120 56 v40 M100 76 h40 M106 62 l28 28 M134 62 l-28 28" stroke="#d4af37" strokeWidth="1" />
            {/* Wrought-iron fleur-de-lis & arabesque scrollwork */}
            <path
              d="M120 14 C105 32 95 40 82 36 C96 46 106 42 120 26 C134 42 144 46 158 36 C145 40 135 32 120 14 Z"
              fill="#d4af37"
              fillOpacity="0.7"
            />
          </svg>

          {/* Top-left wrought-iron spiral arabesque */}
          <svg
            viewBox="0 0 160 160"
            fill="none"
            className="hidden sm:block absolute top-3 left-3 w-28 h-28 text-[#d4af37] opacity-[0.18]"
          >
            <path
              d="M12 110 V14 H110 M12 42 C34 42 42 34 42 14 M18 76 C50 76 76 50 76 18 M28 32 C34 22 46 26 42 36 C38 44 26 40 30 30"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path d="M14 14 L26 26" stroke="currentColor" strokeWidth="2" />
          </svg>
        </>
      )}

      {/* =====================================================================
          3. NEON CYBERPUNK: Futuristic Megacity Skyline & Electronic PCB Circuits
          ===================================================================== */}
      {activeTheme === 'neon' && (
        <>
          {/* Futuristic Megacity Urban Horizon Skyline (Bottom Edge) */}
          <svg
            viewBox="0 0 1440 280"
            preserveAspectRatio="xMidYMax slice"
            fill="none"
            className="absolute inset-x-0 bottom-0 w-full h-40 sm:h-52 lg:h-64 opacity-[0.34]"
          >
            <defs>
              <linearGradient id={`cb-beam-c-${uid}`} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#00e5ff" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`cb-beam-m-${uid}`} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#ec4899" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#ec4899" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`cb-sky-${uid}`} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.16" />
                <stop offset="50%" stopColor="#ec4899" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#05060e" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Atmospheric city horizon haze */}
            <rect x="0" y="90" width="1440" height="190" fill={`url(#cb-sky-${uid})`} />

            {/* Vertical megacity searchlights / sky beams */}
            <polygon points="240,280 264,280 282,20 222,20" fill={`url(#cb-beam-c-${uid})`} />
            <polygon points="1090,280 1118,280 1142,10 1072,10" fill={`url(#cb-beam-m-${uid})`} />

            {/* Background distant megastructures */}
            <path
              d="M0 280 V185 H42 V135 H86 V170 H130 V95 H176 V150 H220 V68 H274 V140 H322 V110 H366 V165 H430 V82 H488 V142 H542 V118 H598 V176 H660 V90 H716 V135 H778 V60 H838 V148 H900 V105 H954 V162 H1020 V74 H1084 V145 H1148 V96 H1206 V158 H1270 V88 H1328 V142 H1388 V115 H1440 V280 Z"
              fill="#0b1028"
              stroke="#24306e"
              strokeWidth="1"
            />

            {/* Foreground hero skyscrapers with spires, setbacks & illuminated edge trims */}
            <g fill="#060814">
              {/* Left cluster */}
              <rect x="28" y="152" width="54" height="128" stroke="#00e5ff" strokeOpacity="0.45" strokeWidth="1" />
              <rect x="96" y="108" width="68" height="172" stroke="#ec4899" strokeOpacity="0.42" strokeWidth="1" />
              <line x1="130" y1="74" x2="130" y2="108" stroke="#ec4899" strokeWidth="1.5" strokeOpacity="0.7" />
              <rect x="186" y="138" width="76" height="142" stroke="#00e5ff" strokeOpacity="0.35" strokeWidth="1" />

              {/* Left-center arcology tower */}
              <polygon points="320,280 338,116 396,116 414,280" stroke="#00e5ff" strokeOpacity="0.55" strokeWidth="1.2" />
              <line x1="367" y1="86" x2="367" y2="116" stroke="#00e5ff" strokeWidth="1.6" />

              {/* Center-right twin megatowers + skybridge */}
              <rect x="758" y="96" width="64" height="184" stroke="#00e5ff" strokeOpacity="0.55" strokeWidth="1.2" />
              <rect x="844" y="122" width="58" height="158" stroke="#ec4899" strokeOpacity="0.5" strokeWidth="1.2" />
              <rect x="822" y="168" width="22" height="8" fill="#00e5ff" fillOpacity="0.45" />
              <line x1="790" y1="54" x2="790" y2="96" stroke="#00e5ff" strokeWidth="1.6" />

              {/* Right megalith */}
              <rect x="1038" y="102" width="78" height="178" stroke="#ec4899" strokeOpacity="0.5" strokeWidth="1.2" />
              <rect x="1054" y="82" width="46" height="20" stroke="#00e5ff" strokeOpacity="0.5" strokeWidth="1" />
              <line x1="1077" y1="44" x2="1077" y2="82" stroke="#ec4899" strokeWidth="1.5" />

              <rect x="1156" y="148" width="66" height="132" stroke="#00e5ff" strokeOpacity="0.4" strokeWidth="1" />
              <rect x="1256" y="114" width="74" height="166" stroke="#00e5ff" strokeOpacity="0.55" strokeWidth="1.2" />
              <rect x="1352" y="158" width="62" height="122" stroke="#ec4899" strokeOpacity="0.4" strokeWidth="1" />
            </g>

            {/* Illuminated cyan & magenta skyscraper windows */}
            <g>
              {/* Tower 108 */}
              <rect x="108" y="124" width="44" height="2.5" fill="#ec4899" fillOpacity="0.7" />
              <rect x="108" y="138" width="28" height="2.5" fill="#00e5ff" fillOpacity="0.65" />
              <rect x="108" y="152" width="44" height="2.5" fill="#ec4899" fillOpacity="0.5" />
              <rect x="108" y="170" width="20" height="2.5" fill="#00e5ff" fillOpacity="0.7" />
              <rect x="108" y="186" width="44" height="2.5" fill="#00e5ff" fillOpacity="0.45" />

              {/* Arcology */}
              <rect x="348" y="132" width="38" height="2.5" fill="#00e5ff" fillOpacity="0.8" />
              <rect x="345" y="148" width="44" height="2.5" fill="#00e5ff" fillOpacity="0.55" />
              <rect x="342" y="164" width="50" height="2.5" fill="#ec4899" fillOpacity="0.65" />
              <rect x="339" y="180" width="56" height="2.5" fill="#00e5ff" fillOpacity="0.55" />

              {/* Twin towers */}
              <rect x="770" y="112" width="40" height="2.5" fill="#00e5ff" fillOpacity="0.8" />
              <rect x="770" y="126" width="24" height="2.5" fill="#00e5ff" fillOpacity="0.55" />
              <rect x="770" y="140" width="40" height="2.5" fill="#ec4899" fillOpacity="0.65" />
              <rect x="770" y="156" width="40" height="2.5" fill="#00e5ff" fillOpacity="0.5" />
              <rect x="856" y="138" width="34" height="2.5" fill="#ec4899" fillOpacity="0.75" />
              <rect x="856" y="154" width="20" height="2.5" fill="#00e5ff" fillOpacity="0.6" />
              <rect x="856" y="188" width="34" height="2.5" fill="#ec4899" fillOpacity="0.55" />

              {/* Right megalith */}
              <rect x="1050" y="120" width="54" height="2.5" fill="#ec4899" fillOpacity="0.8" />
              <rect x="1050" y="136" width="32" height="2.5" fill="#00e5ff" fillOpacity="0.75" />
              <rect x="1050" y="152" width="54" height="2.5" fill="#00e5ff" fillOpacity="0.5" />
              <rect x="1050" y="168" width="42" height="2.5" fill="#ec4899" fillOpacity="0.65" />
              <rect x="1268" y="130" width="50" height="2.5" fill="#00e5ff" fillOpacity="0.8" />
              <rect x="1268" y="146" width="28" height="2.5" fill="#ec4899" fillOpacity="0.65" />
              <rect x="1268" y="162" width="50" height="2.5" fill="#00e5ff" fillOpacity="0.55" />
            </g>

            {/* Neon horizon ground line */}
            <line x1="0" y1="278" x2="1440" y2="278" stroke="#00e5ff" strokeWidth="1.5" strokeOpacity="0.6" />
          </svg>

          {/* Top-Right Electronic PCB Circuit Traces & HUD Brackets */}
          <svg
            viewBox="0 0 240 160"
            fill="none"
            className="absolute top-3 right-3 w-44 h-28 sm:w-56 sm:h-36 opacity-[0.30]"
          >
            {/* Outer chamfered HUD bracket */}
            <path d="M88 10 H228 V114" stroke="#00e5ff" strokeWidth="1.6" />
            <path d="M128 18 H220 V78" stroke="#ec4899" strokeWidth="1.1" />
            {/* PCB Circuit bus traces */}
            <path d="M220 34 H172 L152 54 H102" stroke="#00e5ff" strokeWidth="1.2" />
            <path d="M220 46 H182 L162 66 H124" stroke="#ec4899" strokeWidth="1.1" />
            <path d="M204 18 V58 L184 78 H148" stroke="#00e5ff" strokeWidth="1" strokeOpacity="0.7" />
            {/* Circuit solder nodes */}
            <circle cx="102" cy="54" r="3" fill="#05060e" stroke="#00e5ff" strokeWidth="1.5" />
            <circle cx="124" cy="66" r="2.6" fill="#05060e" stroke="#ec4899" strokeWidth="1.4" />
            <circle cx="148" cy="78" r="2.6" fill="#00e5ff" />
            <rect x="214" y="30" width="6" height="6" fill="#00e5ff" />
          </svg>

          {/* Top-Left Balancing Circuit Traces */}
          <svg
            viewBox="0 0 180 120"
            fill="none"
            className="hidden sm:block absolute top-3 left-3 w-36 h-24 opacity-[0.22]"
          >
            <path d="M12 86 V12 H112" stroke="#00e5ff" strokeWidth="1.4" />
            <path d="M22 62 V22 H78 L94 38 H134" stroke="#ec4899" strokeWidth="1.1" />
            <circle cx="134" cy="38" r="2.6" fill="#05060e" stroke="#ec4899" strokeWidth="1.4" />
            <circle cx="112" cy="12" r="2.2" fill="#00e5ff" />
          </svg>
        </>
      )}

      {/* =====================================================================
          4. CÓSMICO ARCANO: 3D Crystal Ball, Ritual Circle, Constellations & Cosmic Entity
          ===================================================================== */}
      {activeTheme === 'cosmico' && (
        <>
          {/* Top-Right Astrolabe, Arcane Ritual Seal & Abstract Cosmic Entity Silhouette */}
          <svg
            viewBox="0 0 340 340"
            fill="none"
            className="absolute -top-12 -right-12 sm:-top-14 sm:-right-14 w-64 h-64 sm:w-80 sm:h-80 lg:w-96 lg:h-96 opacity-[0.26]"
          >
            <defs>
              <radialGradient id={`cm-aura-${uid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.34" />
                <stop offset="55%" stopColor="#67e8f9" stopOpacity="0.12" />
                <stop offset="100%" stopColor="#060714" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle cx="170" cy="170" r="158" fill={`url(#cm-aura-${uid})`} />

            {/* Rotating Outer Astrolabe & Arcane Seal Rings */}
            <g className="codex-orbit-slow" style={{ transformOrigin: '170px 170px' }}>
              <circle cx="170" cy="170" r="142" stroke="#a855f7" strokeWidth="1.4" strokeDasharray="5 7" />
              <circle cx="170" cy="170" r="126" stroke="#67e8f9" strokeWidth="1" strokeOpacity="0.7" />
              {/* Ritual geometric ticks & triangles */}
              <polygon
                points="170,44 279,233 61,233"
                stroke="#a855f7"
                strokeWidth="1.1"
                strokeOpacity="0.55"
              />
              <polygon
                points="170,296 279,107 61,107"
                stroke="#67e8f9"
                strokeWidth="1"
                strokeOpacity="0.5"
              />
              {/* Orbital crescent moon & ringed planet */}
              <path
                d="M276 92 A12 12 0 1 0 292 108 A9 9 0 1 1 276 92 Z"
                fill="#67e8f9"
                fillOpacity="0.75"
              />
              <circle cx="72" cy="236" r="8" fill="#a855f7" fillOpacity="0.55" stroke="#67e8f9" strokeWidth="1" />
              <ellipse cx="72" cy="236" rx="16" ry="5" transform="rotate(-24 72 236)" stroke="#67e8f9" strokeWidth="1" />
            </g>

            {/* Abstract Luminous Cosmic Entity Halo & Symbolic Astral Eye at Center */}
            <path
              d="M110 176 C126 142 148 126 170 126 C192 126 214 142 230 176 C208 164 190 158 170 158 C150 158 132 164 110 176 Z"
              fill="#a855f7"
              fillOpacity="0.22"
              stroke="#c084fc"
              strokeWidth="1.2"
            />
            <path
              d="M128 170 Q170 134 212 170 Q170 206 128 170 Z"
              fill="#0c0e24"
              fillOpacity="0.75"
              stroke="#67e8f9"
              strokeWidth="1.5"
            />
            <circle cx="170" cy="170" r="14" stroke="#a855f7" strokeWidth="1.5" fill="#67e8f9" fillOpacity="0.28" />
            <circle cx="170" cy="170" r="5" fill="#f1ecff" />
            <path d="M170 112 v18 M170 210 v18 M112 170 h14 M214 170 h14" stroke="#67e8f9" strokeWidth="1.1" strokeOpacity="0.7" />
          </svg>

          {/* Bottom-Right Focal Relic: 3D-Shaded Crystal Ball on Astral Crescent Stand */}
          <svg
            viewBox="0 0 240 260"
            fill="none"
            className="absolute bottom-2 right-2 sm:bottom-4 sm:right-6 w-40 h-44 sm:w-56 sm:h-60 lg:w-64 lg:h-68 opacity-[0.34]"
          >
            <defs>
              <radialGradient id={`orb-sphere-${uid}`} cx="36%" cy="32%" r="68%">
                <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.95" />
                <stop offset="20%" stopColor="#67e8f9" stopOpacity="0.65" />
                <stop offset="52%" stopColor="#a855f7" stopOpacity="0.55" />
                <stop offset="85%" stopColor="#1e1b4b" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#090a1f" stopOpacity="0.95" />
              </radialGradient>
              <radialGradient id={`orb-halo-${uid}`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.45" />
                <stop offset="65%" stopColor="#67e8f9" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#060714" stopOpacity="0" />
              </radialGradient>
              <linearGradient id={`orb-stand-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#c4b5fd" />
                <stop offset="50%" stopColor="#7c3aed" />
                <stop offset="100%" stopColor="#311b63" />
              </linearGradient>
            </defs>

            {/* Ambient magic halo behind orb */}
            <circle cx="120" cy="112" r="96" fill={`url(#orb-halo-${uid})`} />

            {/* Orbiting crystal shards */}
            <polygon points="34,96 42,80 48,98 40,108" fill="#67e8f9" fillOpacity="0.65" stroke="#e0f2fe" strokeWidth="0.8" />
            <polygon points="196,68 206,52 210,72 200,82" fill="#c084fc" fillOpacity="0.7" stroke="#f3e8ff" strokeWidth="0.8" />
            <polygon points="188,162 196,152 200,166 192,174" fill="#67e8f9" fillOpacity="0.6" />

            {/* Crystal sphere */}
            <circle cx="120" cy="112" r="64" fill={`url(#orb-sphere-${uid})`} stroke="#67e8f9" strokeWidth="1.6" strokeOpacity="0.75" />

            {/* Internal swirling nebula wisps & trapped starlight */}
            <path
              d="M78 122 C96 92 134 140 162 104"
              stroke="#67e8f9"
              strokeWidth="2.5"
              strokeOpacity="0.55"
              strokeLinecap="round"
            />
            <path
              d="M84 96 C112 78 136 118 158 126"
              stroke="#f0abfc"
              strokeWidth="2"
              strokeOpacity="0.45"
              strokeLinecap="round"
            />
            <circle cx="102" cy="100" r="2.2" fill="#ffffff" fillOpacity="0.9" />
            <circle cx="136" cy="124" r="1.8" fill="#67e8f9" fillOpacity="0.9" />
            <path d="M126 86 l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#ffffff" fillOpacity="0.8" />

            {/* 3D Glass specular reflection crescent */}
            <path
              d="M84 82 A46 46 0 0 1 130 58"
              stroke="#ffffff"
              strokeWidth="4.5"
              strokeOpacity="0.55"
              strokeLinecap="round"
            />
            <circle cx="77" cy="94" r="3" fill="#ffffff" fillOpacity="0.6" />

            {/* Ornate Astral Crescent & Pedestal Stand */}
            <path
              d="M66 154 C84 186 156 186 174 154 C156 176 84 176 66 154 Z"
              fill={`url(#orb-stand-${uid})`}
              stroke="#c4b5fd"
              strokeWidth="1.2"
            />
            <path
              d="M96 178 L86 218 H154 L144 178 Z"
              fill={`url(#orb-stand-${uid})`}
              stroke="#a855f7"
              strokeWidth="1.2"
            />
            <rect x="74" y="218" width="92" height="10" rx="4" fill="#3b1f75" stroke="#c4b5fd" strokeWidth="1.2" />
            <circle cx="120" cy="198" r="5" fill="#67e8f9" fillOpacity="0.85" />
          </svg>

          {/* Bottom-Left Constellation Chart & Faceted Crystal Cluster */}
          <svg
            viewBox="0 0 220 180"
            fill="none"
            className="hidden sm:block absolute bottom-3 left-3 w-44 h-36 opacity-[0.24]"
          >
            {/* Constellation lines */}
            <path
              d="M28 134 L62 96 L108 106 L146 62 L188 76 M62 96 L48 52 L92 34"
              stroke="#67e8f9"
              strokeWidth="1"
              strokeDasharray="3 3"
              strokeOpacity="0.7"
            />
            {/* Glowing star nodes */}
            {[
              [28, 134],
              [62, 96],
              [108, 106],
              [146, 62],
              [188, 76],
              [48, 52],
              [92, 34],
            ].map(([sx, sy], i) => (
              <g key={`star-${i}`}>
                <circle cx={sx} cy={sy} r="4.5" fill={i % 2 === 0 ? '#a855f7' : '#67e8f9'} fillOpacity="0.28" />
                <circle cx={sx} cy={sy} r="2" fill="#f1ecff" />
              </g>
            ))}
            {/* Faceted magic crystal prism */}
            <polygon points="36,162 46,126 58,134 54,162" fill="#a855f7" fillOpacity="0.4" stroke="#c4b5fd" strokeWidth="1" />
            <polygon points="54,162 62,138 72,146 66,162" fill="#67e8f9" fillOpacity="0.38" stroke="#bae6fd" strokeWidth="1" />
          </svg>
        </>
      )}

      {/* =====================================================================
          5. PERGAMINHO / VINTAGE: Wax Seal, Botanical & Architectural Sketches, Antique Map
          ===================================================================== */}
      {activeTheme === 'vintage' && (
        <>
          {/* Historical Ledger Double-Ruled Margin Frame */}
          <div className="hidden md:block absolute inset-3 border border-[var(--border-strong)]/25 rounded-xs" />
          <div className="hidden md:block absolute inset-4 border border-[var(--border-strong)]/15 rounded-xs" />

          {/* Top-Right Botanical Ink Sketch & Antique Cartographic Compass Rose */}
          <svg
            viewBox="0 0 240 240"
            fill="none"
            className="absolute top-3 right-3 w-48 h-48 sm:w-64 sm:h-64 opacity-[0.23] text-[#4a3421]"
          >
            {/* Antique map rhumb lines & compass rose */}
            <circle cx="176" cy="64" r="38" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 3" />
            <circle cx="176" cy="64" r="24" stroke="currentColor" strokeWidth="0.75" />
            <path
              d="M176 16 V112 M128 64 H224 M144 32 L208 96 M208 32 L144 96"
              stroke="currentColor"
              strokeWidth="0.7"
              strokeOpacity="0.65"
            />
            <polygon
              points="176,28 182,58 212,64 182,70 176,100 170,70 140,64 170,58"
              fill="currentColor"
              fillOpacity="0.22"
              stroke="currentColor"
              strokeWidth="1"
            />
            {/* Hand-drawn botanical herbarium sprig */}
            <path
              d="M108 188 C118 150 138 124 166 98"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            <path
              d="M124 152 C102 146 92 132 98 118 C112 122 122 134 124 152 Z"
              fill="currentColor"
              fillOpacity="0.12"
              stroke="currentColor"
              strokeWidth="1"
            />
            <path
              d="M136 136 C158 138 172 128 174 114 C156 112 144 122 136 136 Z"
              fill="currentColor"
              fillOpacity="0.12"
              stroke="currentColor"
              strokeWidth="1"
            />
            <path
              d="M148 118 C132 106 128 92 136 80 C148 88 152 102 148 118 Z"
              fill="currentColor"
              fillOpacity="0.12"
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>

          {/* Bottom-Left Architectural Sketch & Library Archival Stamp */}
          <svg
            viewBox="0 0 220 200"
            fill="none"
            className="hidden sm:block absolute bottom-3 left-3 w-48 h-44 opacity-[0.20] text-[#4a3421]"
          >
            {/* Classical architectural arch elevation drawing */}
            <path d="M24 176 H148 M34 176 V92 C34 54 86 30 86 30 C86 30 138 54 138 92 V176" stroke="currentColor" strokeWidth="1.2" />
            <path d="M48 176 V96 C48 66 86 46 86 46 C86 46 124 66 124 96 V176" stroke="currentColor" strokeWidth="0.85" />
            <line x1="86" y1="20" x2="86" y2="176" stroke="currentColor" strokeWidth="0.6" strokeDasharray="4 4" />
            <line x1="22" y1="94" x2="150" y2="94" stroke="currentColor" strokeWidth="0.6" strokeDasharray="4 4" />
            {/* Archival circular stamp seal */}
            <circle cx="164" cy="144" r="34" stroke="#7c3518" strokeWidth="1.4" strokeDasharray="4 2" />
            <circle cx="164" cy="144" r="27" stroke="#7c3518" strokeWidth="0.9" />
            <path d="M164 124 V164 M144 144 H184 M152 132 L176 156 M176 132 L152 156" stroke="#7c3518" strokeWidth="0.85" />
          </svg>

          {/* Bottom-Right 3D Crimson-Umber Wax Seal (Selo de Cera) */}
          <svg
            viewBox="0 0 180 180"
            fill="none"
            className="absolute bottom-3 right-4 w-28 h-28 sm:w-36 sm:h-36 opacity-[0.38]"
          >
            <defs>
              <radialGradient id={`vx-wax-${uid}`} cx="38%" cy="34%" r="68%">
                <stop offset="0%" stopColor="#a64324" />
                <stop offset="55%" stopColor="#722410" />
                <stop offset="100%" stopColor="#3c1005" />
              </radialGradient>
            </defs>
            {/* Aged parchment ribbon tails behind seal */}
            <path d="M68 112 L52 164 L72 154 L86 168 L94 118 Z" fill="#5e452d" fillOpacity="0.65" />
            <path d="M102 114 L112 166 L124 152 L142 162 L120 110 Z" fill="#4b3520" fillOpacity="0.65" />

            {/* Soft drop shadow */}
            <circle cx="94" cy="94" r="50" fill="#2b1709" fillOpacity="0.35" />

            {/* Organic melted wax seal outer blob */}
            <path
              d="M90 38 C104 37 116 42 126 50 C137 58 144 72 142 86 C144 100 138 114 128 124 C118 135 104 142 88 140 C72 142 58 135 48 125 C39 114 36 98 40 84 C38 70 46 56 56 48 C66 40 78 38 90 38 Z"
              fill={`url(#vx-wax-${uid})`}
              stroke="#3b1006"
              strokeWidth="1.6"
            />

            {/* Embossed inner seal ring */}
            <circle cx="90" cy="90" r="34" fill="#631e0c" fillOpacity="0.55" stroke="#c88a68" strokeWidth="1.4" strokeOpacity="0.55" />
            <circle cx="90" cy="90" r="29" stroke="#2c0b03" strokeWidth="1" strokeDasharray="3 2" />

            {/* Embossed quill & crest inside wax */}
            <path
              d="M90 68 L96 84 L112 90 L96 96 L90 112 L84 96 L68 90 L84 84 Z"
              fill="#b87654"
              fillOpacity="0.65"
              stroke="#2c0b03"
              strokeWidth="1"
            />
            <circle cx="90" cy="90" r="5" fill="#421206" stroke="#c88a68" strokeWidth="0.9" strokeOpacity="0.6" />
          </svg>
        </>
      )}
    </div>
  );
};

/**
 * Subtle decorative edge accent mounted at the base of primary headers.
 */
export const ThemeHeaderOrnament: React.FC<{ theme?: string }> = ({ theme }) => {
  const activeTheme = useDocumentTheme(theme);

  if (activeTheme === 'preto' || activeTheme === 'branco') {
    return null;
  }

  if (activeTheme === 'steampunk') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[5px] flex items-center justify-between px-4 overflow-hidden"
      >
        <div className="flex items-center gap-6 flex-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#f5c77e]/65 border border-[#3a1f05]" />
          <div className="h-[1.5px] flex-1 bg-gradient-to-r from-[#8c5a28]/40 via-[#e0912d]/75 to-[#e0912d]/35" />
        </div>
        <div className="mx-3 flex items-center gap-2 text-[#e0912d]">
          <span className="w-2 h-[1px] bg-[#e0912d]/60" />
          <ThemeEmblem themeId="steampunk" size={12} />
          <span className="w-2 h-[1px] bg-[#e0912d]/60" />
        </div>
        <div className="flex items-center gap-6 flex-1">
          <div className="h-[1.5px] flex-1 bg-gradient-to-l from-[#8c5a28]/40 via-[#e0912d]/75 to-[#e0912d]/35" />
          <span className="w-1.5 h-1.5 rounded-full bg-[#f5c77e]/65 border border-[#3a1f05]" />
        </div>
      </div>
    );
  }

  if (activeTheme === 'neon') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] flex items-center"
      >
        <div className="h-[1.5px] flex-1 bg-gradient-to-r from-transparent via-[#00e5ff] to-[#ec4899] opacity-80" />
        <div className="w-2 h-2 rotate-45 bg-[#00e5ff] mx-2 shadow-[0_0_8px_#00e5ff]" />
        <div className="h-[1.5px] flex-1 bg-gradient-to-l from-transparent via-[#ec4899] to-[#00e5ff] opacity-80" />
      </div>
    );
  }

  if (activeTheme === 'vintage') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-[2px] h-[4px] flex items-center justify-center px-6"
      >
        <div className="h-[2px] flex-1 border-t border-b border-[var(--border-strong)]/40" />
        <span className="mx-2.5 text-[var(--accent)] font-serif text-[10px] leading-none opacity-80">❦</span>
        <div className="h-[2px] flex-1 border-t border-b border-[var(--border-strong)]/40" />
      </div>
    );
  }

  if (activeTheme === 'vitoriano') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[4px] flex items-center justify-center px-6"
      >
        <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#d4af37]/55 to-[#d4af37]/85" />
        <span className="mx-2.5 flex items-center gap-1.5 text-[#d4af37] text-[10px] leading-none">
          <span>❧</span>
          <span className="w-1.5 h-1.5 rotate-45 bg-[#9f1239] border border-[#d4af37] inline-block" />
          <span>☙</span>
        </span>
        <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#d4af37]/55 to-[#d4af37]/85" />
      </div>
    );
  }

  // cosmico
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] flex items-center justify-center px-6"
    >
      <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#a855f7]/70 to-[#67e8f9]/80" />
      <span className="mx-2.5 flex items-center gap-1.5 text-[#67e8f9] text-[9px] leading-none">
        <span>·</span>
        <span>✦</span>
        <span>·</span>
      </span>
      <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#67e8f9]/80 to-[#a855f7]/70" />
    </div>
  );
};

/**
 * Ornamental section divider adapting gracefully to every theme.
 */
export const ThemeDivider: React.FC<{
  label?: string;
  className?: string;
  theme?: string;
}> = ({ label, className = '', theme }) => {
  const activeTheme = useDocumentTheme(theme);

  const glyph =
    activeTheme === 'steampunk' ? (
      <ThemeEmblem themeId="steampunk" size={14} className="text-[var(--accent)]" />
    ) : activeTheme === 'neon' ? (
      <span className="w-2.5 h-2.5 rotate-45 border border-[var(--accent)] bg-[var(--theme-accent-secondary)]/35 shadow-[0_0_8px_rgba(0,229,255,0.45)] inline-block" />
    ) : activeTheme === 'vintage' ? (
      <span className="text-[var(--accent)] font-serif text-xs leading-none">❦</span>
    ) : activeTheme === 'vitoriano' ? (
      <span className="text-[var(--accent)] text-[11px] leading-none flex items-center gap-1">
        <span className="opacity-70">❧</span>
        <span>❖</span>
        <span className="opacity-70">☙</span>
      </span>
    ) : activeTheme === 'cosmico' ? (
      <span className="text-[var(--theme-accent-secondary)] text-[11px] leading-none flex items-center gap-1">
        <span className="text-[var(--accent)]">☾</span>
        <span>✦</span>
        <span className="text-[var(--accent)]">☽</span>
      </span>
    ) : null;

  return (
    <div
      aria-hidden={!label}
      className={`codex-divider flex items-center gap-3 my-2 select-none ${className}`}
    >
      <div className="codex-divider-line flex-1" />
      {(glyph || label) && (
        <div className="flex items-center gap-2 shrink-0">
          {glyph}
          {label && (
            <span className="text-[11px] font-mono uppercase tracking-widest text-[var(--text-muted)]">
              {label}
            </span>
          )}
          {glyph && label && glyph}
        </div>
      )}
      <div className="codex-divider-line flex-1" />
    </div>
  );
};
