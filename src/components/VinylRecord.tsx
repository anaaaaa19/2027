import React from 'react';

const VINYL_EXACT_WEBP = '/assets/turntable/vinyl-exact.webp';
const VINYL_EXACT_PNG = '/assets/turntable/vinyl-exact.png';

interface VinylRecordProps {
  artworkUrl?: string | null;
  title?: string;
  size?: number | string;
  isSpinning?: boolean;
  isFloating?: boolean;
  className?: string;
  speedRpm?: 33 | 45 | 78 | 16;
}

/**
 * Exact Photographed Glitter-Star Vinyl Record (Reference Image 2!).
 *
 * Uses the pixel-exact alpha-cut uploaded photograph (`vinyl-exact.webp`):
 *   - Real glossy black concentric vinyl grooves.
 *   - Real burgundy center label with authentic spindle hole.
 *   - Real TWO RED GLITTER STARS with SILVER GLITTER OUTLINES on the left side.
 *   - Optional Spotify album artwork blended softly inside the circular center label.
 */
export const VinylRecord: React.FC<VinylRecordProps> = ({
  artworkUrl,
  title,
  size = 240,
  isSpinning = false,
  isFloating = false,
  className = '',
  speedRpm = 33,
}) => {
  const spinDuration =
    speedRpm === 78 ? '1.35s' : speedRpm === 45 ? '1.95s' : speedRpm === 16 ? '4.8s' : '2.8s';

  const sizeStyle =
    typeof size === 'number' ? { width: size, height: size } : { width: size, height: size };

  return (
    <div
      className={`vn-disc-wrap vn-photo-wrap ${isFloating ? 'is-floating' : ''} ${className}`}
      style={sizeStyle}
      aria-label={title ? `Vinyl record for ${title}` : 'Vinyl record'}
    >
      <div
        className={`vn-disc-rotor ${isSpinning ? 'is-spinning' : ''}`}
        style={{ animationDuration: spinDuration }}
      >
        <img
          src={VINYL_EXACT_WEBP}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = VINYL_EXACT_PNG;
          }}
          alt=""
          draggable={false}
          className="vn-exact-img"
        />

        {/* Selected song artwork blended softly inside the exact burgundy center label */}
        {artworkUrl && (
          <div className="vn-label-art-wrap" aria-hidden="true">
            <img src={artworkUrl} alt="" draggable={false} className="vn-label-art-img" />
            <span className="vn-label-spindle-hole" />
          </div>
        )}
      </div>

      {/* Stationary ambient gloss reflection sweeping as the real vinyl rotates underneath */}
      <span className="vn-static-gloss" aria-hidden="true" />
    </div>
  );
};
