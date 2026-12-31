import React from 'react';
import { OPENING_YEAR } from '../data/memories';

interface HeaderHUDProps {
  isDark: boolean;
  activeFrame: string;
  totalFrames: number;
  indexOpen: boolean;
  onToggleIndex: () => void;
  onReturnTop: () => void;
}

/**
 * Minimal corner editorial HUD using difference luminance inversion so
 * letterforms transition seamlessly from #000000 on white -> dark rim -> #FFFFFF on black,
 * echoing Podium.global's signature portal chrome.
 */
export const HeaderHUD: React.FC<HeaderHUDProps> = ({
  activeFrame,
  totalFrames,
  indexOpen,
  onToggleIndex,
  onReturnTop,
}) => (
  <header className="header-hud">
    <button
      type="button"
      className="hud-brand"
      onClick={onReturnTop}
      aria-label="Return to opening"
    >
      {OPENING_YEAR}
    </button>

    <div className="hud-right">
      <span className="hud-counter" aria-live="polite">
        {activeFrame} / {String(totalFrames).padStart(2, '0')}
      </span>
      <button
        type="button"
        className="hud-index-btn"
        onClick={onToggleIndex}
        aria-expanded={indexOpen}
        aria-controls="archive-index-drawer"
      >
        <span className="hud-corner tl" aria-hidden="true" />
        <span className="hud-corner tr" aria-hidden="true" />
        <span className="hud-corner bl" aria-hidden="true" />
        <span className="hud-corner br" aria-hidden="true" />
        {indexOpen ? 'Close' : 'Index'}
      </button>
    </div>
  </header>
);
