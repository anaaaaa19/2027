import React, { useMemo, useRef, useState } from 'react';
import { Pencil, Check, X } from 'lucide-react';

interface CosmicPalette {
  accent: string;
  accent2: string;
  planetA: string;
  planetB: string;
  ringHueShift: number;
  nebula: string;
}

const COSMIC_PALETTES: CosmicPalette[] = [
  {
    accent: '#ff38c8',
    accent2: '#00f5ff',
    planetA: '#d9d2f5',
    planetB: '#4f3a88',
    ringHueShift: 0,
    nebula: 'rgba(132, 46, 255, 0.34)',
  },
  {
    accent: '#00f5ff',
    accent2: '#ff42b3',
    planetA: '#c4f2ff',
    planetB: '#2a4d8f',
    ringHueShift: 36,
    nebula: 'rgba(0, 178, 255, 0.32)',
  },
  {
    accent: '#ff7b3b',
    accent2: '#ff2fd0',
    planetA: '#ffe0c2',
    planetB: '#7a2f6e',
    ringHueShift: -28,
    nebula: 'rgba(255, 72, 128, 0.3)',
  },
  {
    accent: '#b45cff',
    accent2: '#7dffb2',
    planetA: '#ead6ff',
    planetB: '#3b2478',
    ringHueShift: 72,
    nebula: 'rgba(155, 72, 255, 0.34)',
  },
  {
    accent: '#ff4d8d',
    accent2: '#ffe14f',
    planetA: '#ffd4e4',
    planetB: '#6a2672',
    ringHueShift: -16,
    nebula: 'rgba(255, 64, 152, 0.3)',
  },
  {
    accent: '#42ff9e',
    accent2: '#00e1ff',
    planetA: '#d2ffe9',
    planetB: '#1f5a6f',
    ringHueShift: 112,
    nebula: 'rgba(42, 224, 180, 0.28)',
  },
];

function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export interface CosmicCassetteCardProps {
  chamberNumber: number;
  savedTitle?: string;
  hasContent: boolean;
  isActive: boolean;
  isDragging: boolean;
  isOpening: boolean;
  style: React.CSSProperties;
  tabIndex: number;
  reducedMotion: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onQuickRename: (chamberNumber: number, nextTitle: string) => Promise<void>;
}

/**
 * Collectible Cosmic Cassette Chamber Card inspired directly by the supplied
 * retro UCX-90 space-archive reference:
 * - Rotating cratered moon/planet with revolving multi-band rainbow Saturn rings
 * - Deep-space starfield, twinkling sparkles, floating cosmic dust & grainy texture
 * - Detailed angled dark-blue/violet cassette tape with twin spinning toothed reels
 * - Bold retro gold label dynamically showing `CHAMBER 01` or the user's saved name
 * - Interactive 3D tilt following cursor + inline quick-rename + neon edge laser pulse
 */
export const CosmicCassetteCard: React.FC<CosmicCassetteCardProps> = ({
  chamberNumber,
  savedTitle,
  hasContent,
  isActive,
  isDragging,
  isOpening,
  style,
  tabIndex,
  reducedMotion,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onKeyDown,
  onQuickRename,
}) => {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false });
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [renaming, setRenaming] = useState(false);

  const palette = COSMIC_PALETTES[(chamberNumber - 1) % COSMIC_PALETTES.length];
  const paddedNum = String(chamberNumber).padStart(2, '0');
  const displayLabel = savedTitle?.trim()
    ? savedTitle.trim().toUpperCase()
    : `CHAMBER ${paddedNum}`;

  // Adjust cassette label font size smoothly so short & longer custom names always fit cleanly
  const labelFontSize =
    displayLabel.length <= 10
      ? 15.5
      : displayLabel.length <= 15
        ? 12.2
        : displayLabel.length <= 22
          ? 9.8
          : 8.2;

  const shortLabel =
    displayLabel.length > 26 ? `${displayLabel.slice(0, 25)}…` : displayLabel;

  // Deterministic twinkling stars & cosmic dust per chamber
  const stars = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        x: seeded(chamberNumber * 31 + i * 3) * 100,
        y: seeded(chamberNumber * 31 + i * 3 + 1) * 100,
        size: 1.2 + seeded(chamberNumber * 31 + i * 3 + 2) * 2.4,
        delay: (seeded(chamberNumber * 17 + i) * 4).toFixed(2),
        dur: (2.2 + seeded(chamberNumber * 19 + i) * 2.8).toFixed(2),
        sparkle: i % 6 === 0,
      })),
    [chamberNumber],
  );

  const dust = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => ({
        x: 8 + seeded(chamberNumber * 53 + i * 2) * 84,
        y: 8 + seeded(chamberNumber * 53 + i * 2 + 1) * 84,
        r: 2 + seeded(chamberNumber * 41 + i) * 3.5,
        delay: (seeded(chamberNumber * 29 + i) * 5).toFixed(2),
        dur: (6 + seeded(chamberNumber * 23 + i) * 4).toFixed(2),
      })),
    [chamberNumber],
  );

  const handleCardHoverMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || isDragging || editingName) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    setTilt({
      rx: (0.5 - ny) * 16,
      ry: (nx - 0.5) * 18,
      gx: nx * 100,
      gy: ny * 100,
      hover: true,
    });
  };

  const handleCardHoverLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false });
  };

  const openInlineRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setNameDraft(savedTitle ?? '');
    setEditingName(true);
  };

  const cancelInlineRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setEditingName(false);
  };

  const submitInlineRename = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setRenaming(true);
    try {
      await onQuickRename(chamberNumber, nameDraft.trim());
      setEditingName(false);
    } finally {
      setRenaming(false);
    }
  };

  const innerStyle = {
    '--cc-accent': palette.accent,
    '--cc-accent2': palette.accent2,
    '--cc-nebula': palette.nebula,
    '--cc-rx': `${tilt.rx.toFixed(2)}deg`,
    '--cc-ry': `${tilt.ry.toFixed(2)}deg`,
    '--cc-gx': `${tilt.gx.toFixed(1)}%`,
    '--cc-gy': `${tilt.gy.toFixed(1)}%`,
    '--cc-hue': `${palette.ringHueShift}deg`,
  } as React.CSSProperties;

  const uid = `cc-${chamberNumber}`;

  return (
    <div
      role="button"
      tabIndex={tabIndex}
      aria-label={`${displayLabel}${hasContent ? ' (recorded)' : ' (unopened)'}`}
      className={`cc-slot ${isActive ? 'is-active' : ''} ${isDragging ? 'is-dragging' : ''} ${
        isOpening ? 'is-opening' : ''
      } ${hasContent ? 'is-recorded' : 'is-unopened'}`}
      style={style}
      onPointerDown={(e) => {
        if (editingName) return;
        onPointerDown(e);
      }}
      onPointerMove={(e) => {
        handleCardHoverMove(e);
        onPointerMove(e);
      }}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={handleCardHoverLeave}
      onKeyDown={(e) => {
        if (editingName) return;
        onKeyDown(e);
      }}
    >
      {/* Glowing comet trail active while dragging */}
      <span className="cc-drag-trail" aria-hidden="true" />

      <div
        ref={innerRef}
        className={`cc-card ${tilt.hover ? 'is-hovered' : ''}`}
        style={innerStyle}
      >
        {/* Vintage grainy cosmic backdrop & nebula aurora */}
        <div className="cc-cosmos-bg" aria-hidden="true">
          <img
            src="/assets/vault/cosmic-cassette-ref.jpg"
            alt=""
            className="cc-ref-backdrop"
            style={{
              filter: `hue-rotate(${palette.ringHueShift}deg) saturate(1.15) contrast(1.06)`,
            }}
          />
          <div className="cc-aurora-wave" />
          <div className="cc-grain-layer" />
          <div className="cc-vignette" />
        </div>

        {/* Twinkling deep-space stars & floating cosmic dust */}
        <div className="cc-stars-layer" aria-hidden="true">
          {stars.map((s, idx) => (
            <span
              key={idx}
              className={`cc-star ${s.sparkle ? 'is-sparkle' : ''}`}
              style={{
                left: `${s.x}%`,
                top: `${s.y}%`,
                width: `${s.size}px`,
                height: `${s.size}px`,
                animationDelay: `${s.delay}s`,
                animationDuration: `${s.dur}s`,
              }}
            />
          ))}
          {dust.map((d, idx) => (
            <span
              key={`d-${idx}`}
              className="cc-dust"
              style={{
                left: `${d.x}%`,
                top: `${d.y}%`,
                width: `${d.r}px`,
                height: `${d.r}px`,
                animationDelay: `${d.delay}s`,
                animationDuration: `${d.dur}s`,
              }}
            />
          ))}
        </div>

        {/* Travelling rainbow/neon laser perimeter */}
        <span className="cc-laser-border" aria-hidden="true" />

        {/* Dynamic holographic specular sheen tracking cursor */}
        <span className="cc-holo-glint" aria-hidden="true" />

        {/* Top collectible archive metadata bar */}
        <div className="cc-meta-top">
          <span className="cc-index-chip">NO. {paddedNum}</span>
          <span className={`cc-status-pill ${hasContent ? 'is-recorded' : ''}`}>
            <span className="cc-status-dot" aria-hidden="true" />
            {hasContent ? 'RECORDED' : 'SEALED'}
          </span>
        </div>

        {/* Orbiting Cratered Planet + Revolving Multi-Band Rainbow Rings */}
        <div className="cc-planet-stage" aria-hidden="true">
          <svg className="cc-planet-svg" viewBox="0 0 240 160" fill="none">
            <defs>
              <radialGradient id={`${uid}-moon`} cx="35%" cy="30%" r="72%">
                <stop offset="0%" stopColor={palette.planetA} />
                <stop offset="52%" stopColor={palette.planetB} />
                <stop offset="100%" stopColor="#090418" />
              </radialGradient>
              <linearGradient id={`${uid}-rainbow`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#ff2e63" />
                <stop offset="18%" stopColor="#ff8c24" />
                <stop offset="36%" stopColor="#ffe74c" />
                <stop offset="54%" stopColor="#3dff8f" />
                <stop offset="72%" stopColor="#00e5ff" />
                <stop offset="88%" stopColor="#4f6dff" />
                <stop offset="100%" stopColor="#d14bff" />
              </linearGradient>
              <clipPath id={`${uid}-back-clip`}>
                <rect x="0" y="0" width="240" height="80" />
              </clipPath>
              <clipPath id={`${uid}-front-clip`}>
                <rect x="0" y="80" width="240" height="80" />
              </clipPath>
            </defs>

            {/* Back arc of revolving rainbow rings */}
            <g className="cc-ring-group" transform="rotate(-19 120 80)">
              <g clipPath={`url(#${uid}-back-clip)`}>
                <ellipse
                  cx="120"
                  cy="80"
                  rx="102"
                  ry="25"
                  stroke={`url(#${uid}-rainbow)`}
                  strokeWidth="12"
                  strokeOpacity="0.9"
                />
                <ellipse
                  cx="120"
                  cy="80"
                  rx="84"
                  ry="19"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                  strokeOpacity="0.55"
                />
              </g>
            </g>

            {/* Cratered glowing planet body */}
            <g className="cc-planet-body">
              <circle cx="120" cy="80" r="46" fill={`url(#${uid}-moon)`} />
              <circle cx="102" cy="66" r="8" fill="#170c32" fillOpacity="0.42" />
              <circle cx="134" cy="96" r="10.5" fill="#120829" fillOpacity="0.38" />
              <circle cx="114" cy="98" r="5.5" fill="#1b1038" fillOpacity="0.34" />
              <circle cx="140" cy="64" r="4.5" fill="#ffffff" fillOpacity="0.16" />
              <circle
                cx="120"
                cy="80"
                r="46"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="0.9"
              />
            </g>

            {/* Front arc of revolving rainbow rings */}
            <g className="cc-ring-group" transform="rotate(-19 120 80)">
              <g clipPath={`url(#${uid}-front-clip)`}>
                <ellipse
                  cx="120"
                  cy="80"
                  rx="102"
                  ry="25"
                  stroke={`url(#${uid}-rainbow)`}
                  strokeWidth="12"
                  strokeOpacity="0.96"
                />
                <ellipse
                  cx="120"
                  cy="80"
                  rx="111"
                  ry="29"
                  stroke={`url(#${uid}-rainbow)`}
                  strokeWidth="1.6"
                  strokeOpacity="0.58"
                />
                <ellipse
                  cx="120"
                  cy="80"
                  rx="84"
                  ry="19"
                  stroke="#ffffff"
                  strokeWidth="1.4"
                  strokeOpacity="0.65"
                />
              </g>
            </g>
          </svg>
        </div>

        {/* Centerpiece Retro-Futuristic UCX-90 Cosmic Cassette Tape */}
        <div className="cc-cassette-wrap">
          <svg
            className="cc-cassette-svg"
            viewBox="0 0 260 164"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`${uid}-shell`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#1e3c72" />
                <stop offset="48%" stopColor="#12143a" />
                <stop offset="100%" stopColor="#260c42" />
              </linearGradient>
              <linearGradient id={`${uid}-edge`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={palette.accent2} />
                <stop offset="50%" stopColor="#ffe74c" />
                <stop offset="100%" stopColor={palette.accent} />
              </linearGradient>
              <linearGradient id={`${uid}-win`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#091632" />
                <stop offset="55%" stopColor="#2b0d4c" />
                <stop offset="100%" stopColor="#0c081c" />
              </linearGradient>
            </defs>

            {/* Outer translucent dark-blue/violet cassette shell */}
            <rect
              x="4"
              y="4"
              width="252"
              height="156"
              rx="10"
              fill={`url(#${uid}-shell)`}
              stroke={`url(#${uid}-edge)`}
              strokeWidth="2.2"
            />
            <rect
              x="12"
              y="12"
              width="236"
              height="112"
              rx="6"
              fill="rgba(8, 6, 26, 0.78)"
              stroke="rgba(255, 255, 255, 0.2)"
              strokeWidth="1"
            />

            {/* Retro corner screw dots */}
            <circle cx="14" cy="14" r="3" fill="#465f96" />
            <circle cx="246" cy="14" r="3" fill="#465f96" />
            <circle cx="14" cy="150" r="3" fill="#465f96" />
            <circle cx="246" cy="150" r="3" fill="#465f96" />

            {/* Top tape classification markings */}
            <text
              x="22"
              y="28"
              fill="#7eeeff"
              fontSize="7.5"
              fontFamily="Space Mono, monospace"
              letterSpacing="0.8"
            >
              UCX 90
            </text>
            <text
              x="238"
              y="28"
              fill="#ff9ee5"
              fontSize="7.5"
              fontFamily="Space Mono, monospace"
              textAnchor="end"
              letterSpacing="1"
            >
              {hasContent ? 'SIDE B' : 'SIDE A'}
            </text>

            {/* Dynamic Golden Retro Cassette Label (replaces STARBOY!) */}
            <text
              x="130"
              y="55"
              textAnchor="middle"
              fill="#ffd93d"
              fontSize={labelFontSize}
              fontFamily="Archivo Black, Inter Tight, sans-serif"
              letterSpacing="1.1"
              className="cc-tape-label"
            >
              {shortLabel}
            </text>

            {/* Subtle accent rule under label */}
            <line
              x1="28"
              y1="64"
              x2="232"
              y2="64"
              stroke={`url(#${uid}-edge)`}
              strokeWidth="1.2"
              strokeOpacity="0.6"
            />

            {/* Translucent magnetic reel window */}
            <rect
              x="36"
              y="72"
              width="188"
              height="44"
              rx="22"
              fill={`url(#${uid}-win)`}
              stroke="rgba(126, 238, 255, 0.35)"
              strokeWidth="1.2"
            />

            {/* Coiled dark magnetic tape spools */}
            <circle cx="80" cy="94" r="21" fill="#0d0720" stroke={palette.accent} strokeWidth="0.9" strokeOpacity="0.5" />
            <circle cx="180" cy="94" r="19" fill="#0d0720" stroke={palette.accent2} strokeWidth="0.9" strokeOpacity="0.5" />

            {/* Left spinning toothed reel */}
            <g className="cc-reel cc-reel-left" transform="translate(80 94)">
              <circle r="15" fill="none" stroke="#6ceaff" strokeWidth="2.4" />
              <circle r="7.5" fill="#06081a" stroke="#ff7ce6" strokeWidth="1.6" />
              {[0, 60, 120, 180, 240, 300].map((ang) => (
                <rect
                  key={ang}
                  x="-2"
                  y="-14.5"
                  width="4"
                  height="6"
                  rx="1"
                  fill="#9df4ff"
                  transform={`rotate(${ang})`}
                />
              ))}
            </g>

            {/* Right spinning toothed reel */}
            <g className="cc-reel cc-reel-right" transform="translate(180 94)">
              <circle r="15" fill="none" stroke="#6ceaff" strokeWidth="2.4" />
              <circle r="7.5" fill="#06081a" stroke="#ffd93d" strokeWidth="1.6" />
              {[0, 60, 120, 180, 240, 300].map((ang) => (
                <rect
                  key={ang}
                  x="-2"
                  y="-14.5"
                  width="4"
                  height="6"
                  rx="1"
                  fill="#9df4ff"
                  transform={`rotate(${ang})`}
                />
              ))}
            </g>

            {/* Bottom trapezoidal capstan hub */}
            <polygon
              points="46,160 62,130 198,130 214,160"
              fill="rgba(5, 4, 16, 0.85)"
              stroke="rgba(255, 255, 255, 0.22)"
              strokeWidth="1"
            />
            <circle cx="82" cy="147" r="4.5" fill="#05020f" stroke="#6ceaff" strokeWidth="1" />
            <circle cx="178" cy="147" r="4.5" fill="#05020f" stroke="#ff7ce6" strokeWidth="1" />
            <rect x="114" y="142" width="32" height="8" rx="3" fill="#05020f" stroke="#ffd93d" strokeWidth="0.9" />
          </svg>
        </div>

        {/* Footer: Editable label control (saved permanently to SQLite) */}
        <div className="cc-card-foot">
          {editingName ? (
            <form
              className="cc-rename-form"
              onSubmit={submitInlineRename}
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder={`CHAMBER ${paddedNum}`}
                maxLength={140}
                autoFocus
                className="cc-rename-input"
                aria-label={`Rename Chamber ${paddedNum}`}
                disabled={renaming}
              />
              <button
                type="submit"
                className="cc-rename-action is-save"
                aria-label="Save chamber name"
                disabled={renaming}
              >
                <Check size={13} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                className="cc-rename-action"
                aria-label="Cancel rename"
                onClick={cancelInlineRename}
              >
                <X size={13} strokeWidth={2.2} />
              </button>
            </form>
          ) : (
            <div className="cc-foot-row">
              <span className="cc-foot-caption">{shortLabel}</span>
              <button
                type="button"
                className="cc-edit-name-btn"
                onClick={openInlineRename}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={`Rename ${displayLabel}`}
                title="Rename cassette"
              >
                <Pencil size={12} strokeWidth={1.8} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
