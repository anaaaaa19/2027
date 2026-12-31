import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import type { MemoryAsset } from '../data/memories';

interface ArchiveIndexProps {
  open: boolean;
  memories: MemoryAsset[];
  activeFrame: string;
  onSelect: (asset: MemoryAsset) => void;
  onClose: () => void;
}

/**
 * Dual-mode archive overlay inspired directly by Podium's Work Grid / List View:
 * - Grid View: clean staggered contact sheet of all 15 supplied frames.
 * - List View: indexed editorial rows (/001 - /015) with dashed viewfinder hairlines,
 *   4x4px corner anchors, and full-bleed background poster crossfade on hover.
 * - Close button: SVG dashed square whose 4 corner dots orbit clockwise on hover.
 */
export const ArchiveIndex: React.FC<ArchiveIndexProps> = ({
  open,
  memories,
  activeFrame,
  onSelect,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const closeSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleCloseHover = (enter: boolean) => {
    const svg = closeSvgRef.current;
    if (!svg) return;
    const tl = svg.querySelector('[data-corner="tl"]');
    const tr = svg.querySelector('[data-corner="tr"]');
    const br = svg.querySelector('[data-corner="br"]');
    const bl = svg.querySelector('[data-corner="bl"]');
    const cfg = { duration: 0.3, ease: 'power2.inOut' };
    if (enter) {
      gsap.to(tl, { x: 48, y: 0, ...cfg });
      gsap.to(tr, { x: 0, y: 48, ...cfg });
      gsap.to(br, { x: -48, y: 0, ...cfg });
      gsap.to(bl, { x: 0, y: -48, ...cfg });
    } else {
      gsap.to([tl, tr, br, bl], { x: 0, y: 0, ...cfg });
    }
  };

  if (!open) return null;

  return (
    <div
      id="archive-index-drawer"
      className="archive-index-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Frame index"
    >
      {/* Full-bleed crossfading background posters in List View (Podium hover signature) */}
      {viewMode === 'list' && (
        <div className="index-poster-backdrop" aria-hidden="true">
          {memories.map((item) => {
            const active = hoveredId === item.id;
            return (
              <img
                key={item.id}
                src={item.src}
                alt=""
                className={`index-poster-img ${active ? 'is-visible' : ''}`}
                style={{
                  objectPosition: item.focal
                    ? `${item.focal[0] * 100}% ${item.focal[1] * 100}%`
                    : 'center',
                }}
              />
            );
          })}
          <div className="index-poster-scrim" />
        </div>
      )}

      {/* Top overlay controls */}
      <div className="index-topbar">
        <div className="index-view-toggle" role="group" aria-label="View mode">
          <button
            type="button"
            className={`view-pill-btn ${viewMode === 'list' ? 'is-active' : ''}`}
            onClick={() => setViewMode('list')}
          >
            <span className="hud-corner tl" aria-hidden="true" />
            <span className="hud-corner tr" aria-hidden="true" />
            <span className="hud-corner bl" aria-hidden="true" />
            <span className="hud-corner br" aria-hidden="true" />
            List View
          </button>
          <button
            type="button"
            className={`view-pill-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
            onClick={() => setViewMode('grid')}
          >
            <span className="hud-corner tl" aria-hidden="true" />
            <span className="hud-corner tr" aria-hidden="true" />
            <span className="hud-corner bl" aria-hidden="true" />
            <span className="hud-corner br" aria-hidden="true" />
            Grid View
          </button>
        </div>

        <button
          type="button"
          className="index-close-btn"
          onClick={onClose}
          onMouseEnter={() => handleCloseHover(true)}
          onMouseLeave={() => handleCloseHover(false)}
          aria-label="Close index"
        >
          <span>Close</span>
          <svg
            ref={closeSvgRef}
            width="28"
            height="28"
            viewBox="0 0 56 56"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="4"
              y="4"
              width="48"
              height="48"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            <line x1="21" y1="21" x2="35" y2="35" stroke="currentColor" strokeWidth="1.8" />
            <line x1="35" y1="21" x2="21" y2="35" stroke="currentColor" strokeWidth="1.8" />
            <rect data-corner="tl" x="1" y="1" width="6" height="6" fill="currentColor" />
            <rect data-corner="tr" x="49" y="1" width="6" height="6" fill="currentColor" />
            <rect data-corner="br" x="49" y="49" width="6" height="6" fill="currentColor" />
            <rect data-corner="bl" x="1" y="49" width="6" height="6" fill="currentColor" />
          </svg>
        </button>
      </div>

      {/* LIST VIEW */}
      {viewMode === 'list' ? (
        <div
          className={`archive-list-wrap ${hoveredId ? 'has-hover' : ''}`}
          onMouseLeave={() => setHoveredId(null)}
        >
          {memories.map((item) => {
            const isHovered = hoveredId === item.id;
            const isCurrent = item.index === activeFrame;
            return (
              <button
                key={item.id}
                type="button"
                className={`archive-list-row ${isHovered ? 'is-hovered' : ''} ${
                  isCurrent ? 'is-current' : ''
                }`}
                onMouseEnter={() => setHoveredId(item.id)}
                onFocus={() => setHoveredId(item.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => {
                  onSelect(item);
                  onClose();
                }}
              >
                <span className="row-anchor left" aria-hidden="true" />
                <span className="row-anchor right" aria-hidden="true" />
                <span className="row-index">/0{item.index}</span>
                <span className="row-title">
                  {item.caption || `Frame ${item.index}`}
                </span>
                <span className="row-meta">
                  {item.date || `${item.width} × ${item.height}`}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        /* GRID VIEW */
        <div className="archive-index-grid">
          {memories.map((item) => {
            const isActive = item.index === activeFrame;
            const inset = item.uvInset;
            const imgStyle: React.CSSProperties = inset
              ? {
                  transform: `scale(${(1 / Math.max(0.5, 1 - inset[0] - inset[2])).toFixed(3)})`,
                }
              : {};

            return (
              <button
                key={item.id}
                type="button"
                className={`index-thumb-card ${isActive ? 'is-active' : ''}`}
                onClick={() => {
                  onSelect(item);
                  onClose();
                }}
              >
                <div className="index-thumb-frame">
                  <img
                    src={item.src}
                    width={item.width}
                    height={item.height}
                    loading="lazy"
                    decoding="async"
                    alt={item.caption || `Frame ${item.index}`}
                    style={imgStyle}
                  />
                </div>
                <div className="index-thumb-meta">
                  <span className="index-thumb-num">/0{item.index}</span>
                  {item.date && <span className="index-thumb-date">{item.date}</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
