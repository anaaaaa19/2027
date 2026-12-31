import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Pause, Play, RefreshCw, Trash2, X } from 'lucide-react';
import { ApiError, authApi } from '../lib/authApi';
import {
  buildSpotifyEmbedUrl,
  buildSpotifyTrackUrl,
  extractSpotifyTrackId,
  type DiarySoundtrack,
} from '../lib/spotify';
import { VinylRecord } from './VinylRecord';

interface SpotifyIframeController {
  loadUri: (uri: string) => void;
  togglePlay?: () => void;
  play?: () => void;
  pause?: () => void;
  addListener: (event: string, cb: (e: { data?: { isPaused?: boolean; position?: number } }) => void) => void;
  destroy?: () => void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (IFrameAPI: {
      createController: (
        el: HTMLElement,
        opts: { uri: string; width: string | number; height: string | number; theme?: number },
        cb: (controller: SpotifyIframeController) => void,
      ) => void;
    }) => void;
    __spotifyIframeApi?: {
      createController: (
        el: HTMLElement,
        opts: { uri: string; width: string | number; height: string | number; theme?: number },
        cb: (controller: SpotifyIframeController) => void,
      ) => void;
    };
  }
}

interface TurntableModalProps {
  entryDate: string;
  initialSoundtrack?: DiarySoundtrack | null;
  onSaveSoundtrack: (track: DiarySoundtrack) => Promise<void>;
  onRemoveSoundtrack: () => Promise<void>;
  onClose: () => void;
}

const SPEED_OPTIONS: Array<33 | 45 | 78 | 16> = [33, 45, 78, 16];
const TURNTABLE_BASE_WEBP = '/assets/turntable/turntable-base-2k.webp';
const TURNTABLE_BASE_JPG = '/assets/turntable/turntable-base.jpg';
const TONEARM_EXACT_WEBP = '/assets/turntable/tonearm-exact.webp';
const TONEARM_EXACT_PNG = '/assets/turntable/tonearm-exact.png';

/**
 * Interactive Vintage Wooden Turntable & Spotify Integration
 *
 * Closely recreates Reference Image 1:
 *   - Rectangular walnut-wood plinth with silver top chassis plate & metal hinges.
 *   - Left-mounted circular platter with glowing red power indicator & "33 studio" plate.
 *   - Right-mounted matte-black tonearm bay, metallic pivot/counterweight, cue lift lever,
 *     and cream rotary 16 / 33 / 45 / 78 speed dial.
 *   - Pivoting brushed-steel tonearm + headshell that swings & lowers smoothly onto grooves!
 *
 * Central Interaction:
 *   - Paste a Spotify track URL -> loads track title, artist & album artwork via public oEmbed.
 *   - Personalized Reference-2 vinyl floats outside the turntable (burgundy center label +
 *     two red glitter stars with silver glitter outlines + blended album artwork!).
 *   - Drag (or tap on mobile) the vinyl onto the turntable platter -> snaps cleanly around spindle!
 *   - Official Spotify embed / IFrame API handles real playback & drives vinyl/tonearm state!
 */
export const TurntableModal: React.FC<TurntableModalProps> = ({
  entryDate,
  initialSoundtrack,
  onSaveSoundtrack,
  onRemoveSoundtrack,
  onClose,
}) => {
  const [urlInput, setUrlInput] = useState(initialSoundtrack?.spotifyUrl ?? '');
  const [track, setTrack] = useState<Omit<DiarySoundtrack, 'entryDate' | 'updatedAt'> | null>(
    initialSoundtrack
      ? {
          spotifyTrackId: initialSoundtrack.spotifyTrackId,
          spotifyUrl: initialSoundtrack.spotifyUrl,
          title: initialSoundtrack.title,
          artist: initialSoundtrack.artist,
          albumName: initialSoundtrack.albumName ?? null,
          artworkUrl: initialSoundtrack.artworkUrl ?? null,
        }
      : null,
  );
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Physical turntable state
  const [placed, setPlaced] = useState(Boolean(initialSoundtrack));
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [overPlatter, setOverPlatter] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedRpm, setSpeedRpm] = useState<33 | 45 | 78 | 16>(33);
  const [useFallbackIframe, setUseFallbackIframe] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const platterRef = useRef<HTMLDivElement | null>(null);
  const embedHostRef = useRef<HTMLDivElement | null>(null);
  const spotifyCtrlRef = useRef<SpotifyIframeController | null>(null);

  // Close cleanly on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Load official Spotify IFrame API to sync playback_update events with vinyl & tonearm!
  useEffect(() => {
    if (!track || !placed) {
      setIsPlaying(false);
      return;
    }

    let cancelled = false;
    setUseFallbackIframe(false);
    const uri = `spotify:track:${track.spotifyTrackId}`;

    const mountController = (IFrameAPI: NonNullable<Window['__spotifyIframeApi']>) => {
      if (cancelled || !embedHostRef.current) return;
      embedHostRef.current.innerHTML = '';
      try {
        IFrameAPI.createController(
          embedHostRef.current,
          { uri, width: '100%', height: 152, theme: 0 },
          (controller) => {
            if (cancelled) {
              controller.destroy?.();
              return;
            }
            spotifyCtrlRef.current = controller;
            controller.addListener('playback_update', (event) => {
              const paused = event?.data?.isPaused;
              if (typeof paused === 'boolean') {
                setIsPlaying(!paused);
              }
            });
          },
        );
      } catch {
        setUseFallbackIframe(true);
      }
    };

    if (window.__spotifyIframeApi) {
      mountController(window.__spotifyIframeApi);
    } else {
      const existing = document.querySelector('script[data-spotify-iframe-api]');
      const prevReady = window.onSpotifyIframeApiReady;
      window.onSpotifyIframeApiReady = (api) => {
        window.__spotifyIframeApi = api;
        prevReady?.(api);
        mountController(api);
      };
      if (!existing) {
        const s = document.createElement('script');
        s.src = 'https://open.spotify.com/embed/iframe-api/v1';
        s.async = true;
        s.dataset.spotifyIframeApi = 'true';
        s.onerror = () => {
          if (!cancelled) setUseFallbackIframe(true);
        };
        document.body.appendChild(s);
      }
      // Graceful fallback if script blocked by adblocker/offline
      const fallbackTimer = window.setTimeout(() => {
        if (!cancelled && !spotifyCtrlRef.current) {
          setUseFallbackIframe(true);
        }
      }, 3200);
      return () => {
        cancelled = true;
        window.clearTimeout(fallbackTimer);
        spotifyCtrlRef.current = null;
      };
    }

    return () => {
      cancelled = true;
      spotifyCtrlRef.current = null;
    };
  }, [track, placed]);

  // Fetch track info via backend oEmbed endpoint
  const handleLoadTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const id = extractSpotifyTrackId(urlInput);
    if (!id) {
      setError('Paste a valid Spotify track link (e.g. https://open.spotify.com/track/...).');
      return;
    }

    setLoadingTrack(true);
    try {
      const res = await authApi.lookupSpotifyTrack(urlInput);
      setTrack(res.track);
      setPlaced(false);
      setIsPlaying(false);
    } catch (err) {
      // Keep canonical embed playable even if metadata lookup hits rate limits
      if (err instanceof ApiError && err.status === 404) {
        setError(err.message);
      } else {
        setTrack({
          spotifyTrackId: id,
          spotifyUrl: buildSpotifyTrackUrl(id),
          title: 'Selected Spotify Track',
          artist: 'Open in Spotify below to play',
          albumName: null,
          artworkUrl: null,
        });
        setPlaced(false);
        setIsPlaying(false);
      }
    } finally {
      setLoadingTrack(false);
    }
  };

  // Drag-and-drop floating vinyl onto the wooden turntable platter!
  const handleVinylPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!track || placed) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setIsDragging(true);
  };

  const handleVinylPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    setDragOffset({ x: dx, y: dy });

    const platter = platterRef.current;
    if (platter) {
      const r = platter.getBoundingClientRect();
      const inside =
        e.clientX >= r.left - 36 &&
        e.clientX <= r.right + 36 &&
        e.clientY >= r.top - 36 &&
        e.clientY <= r.bottom + 36;
      setOverPlatter(inside);
    }
  };

  const handleVinylPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffset({ x: 0, y: 0 });

    if (overPlatter || dist < 10) {
      // Drop onto platter OR tap-to-place on mobile/desktop!
      setPlaced(true);
      setOverPlatter(false);
    }
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(speedRpm);
    setSpeedRpm(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  };

  const handleSave = async () => {
    if (!track) return;
    setSaving(true);
    setError('');
    try {
      await onSaveSoundtrack({
        entryDate,
        ...track,
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save soundtrack.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    setError('');
    try {
      await onRemoveSoundtrack();
      setTrack(null);
      setUrlInput('');
      setPlaced(false);
      setIsPlaying(false);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove soundtrack.');
    } finally {
      setSaving(false);
    }
  };

  const toggleManualVisualSpin = () => {
    if (spotifyCtrlRef.current?.togglePlay) {
      spotifyCtrlRef.current.togglePlay();
    } else {
      setIsPlaying((p) => !p);
    }
  };

  return (
    <div
      className="tt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Choose your soundtrack"
      onClick={onClose}
    >
      <div className="tt-modal" onClick={(e) => e.stopPropagation()}>
        <header className="tt-header">
          <div>
            <span className="tt-eyebrow">{entryDate}</span>
            <h2 className="tt-title">Choose Your Soundtrack</h2>
          </div>
          <button type="button" className="tt-close-btn" onClick={onClose} aria-label="Close turntable">
            <X size={18} strokeWidth={1.6} />
          </button>
        </header>

        {/* Step 1: Spotify track URL input & preview */}
        <form className="tt-url-form" onSubmit={handleLoadTrack}>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste a Spotify track URL (https://open.spotify.com/track/…)"
            className="tt-url-input"
            aria-label="Spotify track URL"
          />
          <button type="submit" className="tt-load-btn" disabled={loadingTrack}>
            {loadingTrack ? <Loader2 size={14} className="spin" /> : 'load vinyl'}
          </button>
        </form>

        {error && (
          <p className="tt-error" role="alert">
            {error}
          </p>
        )}

        {/* Selected track preview pill */}
        {track && (
          <div className="tt-track-bar">
            {track.artworkUrl && (
              <img src={track.artworkUrl} alt="" className="tt-track-art" />
            )}
            <div className="tt-track-info">
              <strong className="tt-track-name">{track.title}</strong>
              <span className="tt-track-artist">{track.artist}</span>
            </div>
            <div className="tt-track-actions">
              <a
                href={track.spotifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tt-spotify-link"
                title="Open in Spotify"
              >
                <ExternalLink size={13} />
                <span>Spotify</span>
              </a>
              <button
                type="button"
                className="tt-mini-btn"
                onClick={() => {
                  setPlaced(false);
                  setIsPlaying(false);
                }}
                title="Remove vinyl from platter"
              >
                <RefreshCw size={12} />
                <span>replace</span>
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Interactive Vintage Wooden Turntable (Reference 1) + Draggable Glitter-Star Vinyl (Reference 2) */}
        <div className="tt-stage">
          {/* Draggable / Tap-to-Place Floating Vinyl outside turntable */}
          {track && !placed && (
            <div className="tt-vinyl-dock">
              <div
                className={`tt-draggable-vinyl ${isDragging ? 'is-dragging' : ''}`}
                style={{ transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)` }}
                onPointerDown={handleVinylPointerDown}
                onPointerMove={handleVinylPointerMove}
                onPointerUp={handleVinylPointerUp}
                onPointerCancel={handleVinylPointerUp}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPlaced(true);
                  }
                }}
                aria-label="Drag or tap to place vinyl on the turntable"
              >
                <VinylRecord
                  artworkUrl={track.artworkUrl}
                  title={track.title}
                  size={188}
                  isFloating={!isDragging}
                  isSpinning={false}
                  speedRpm={speedRpm}
                />
              </div>
              <span className="tt-drag-hint">drag vinyl onto platter or tap to place</span>
            </div>
          )}

          {/* EXACT Photographed Vintage Wooden Turntable (Reference Image 1!) */}
          <div className="tt-photo-unit">
            <img
              src={TURNTABLE_BASE_WEBP}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = TURNTABLE_BASE_JPG;
              }}
              alt="Vintage wooden 33 studio turntable"
              draggable={false}
              className="tt-photo-base"
            />

            {/* Exact measured platter drop target (left 5.92%, top 2.61%, width 74.01%, height 94.77%) */}
            <div
              ref={platterRef}
              className={`tt-photo-platter ${overPlatter ? 'is-drop-ready' : ''} ${
                placed ? 'has-vinyl' : ''
              }`}
              onClick={() => {
                if (track && !placed) setPlaced(true);
              }}
            >
              {track && placed && (
                <div className="tt-placed-vinyl tt-photo-vinyl-fit">
                  <VinylRecord
                    artworkUrl={track.artworkUrl}
                    title={track.title}
                    size="100%"
                    isSpinning={isPlaying}
                    speedRpm={speedRpm}
                  />
                </div>
              )}

              {!placed && (
                <span className="tt-photo-drop-hint">
                  {track ? 'drop vinyl on platter' : 'load a track'}
                </span>
              )}
            </div>

            {/* Interactive hotspot directly over the real photographed red power switch */}
            <button
              type="button"
              className={`tt-photo-power-spot ${isPlaying ? 'is-on' : ''}`}
              onClick={toggleManualVisualSpin}
              disabled={!placed}
              title={isPlaying ? 'Pause vinyl' : 'Play / spin vinyl'}
              aria-label="Toggle turntable playback"
            />

            {/* Interactive hotspot directly over the real photographed 16/33/45/78 rotary speed dial */}
            <button
              type="button"
              className="tt-photo-dial-spot"
              onClick={handleCycleSpeed}
              title={`Speed: ${speedRpm} RPM (click to change)`}
              aria-label={`Turntable speed ${speedRpm} RPM`}
            >
              <span className="tt-photo-rpm-tag">{speedRpm}</span>
            </button>

            {/* EXACT Photographed Metallic Tonearm rotating around measured pivot (84.90%, 17.77%)! */}
            <img
              src={TONEARM_EXACT_WEBP}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = TONEARM_EXACT_PNG;
              }}
              alt=""
              draggable={false}
              aria-hidden="true"
              className={`tt-photo-tonearm ${
                placed && isPlaying ? 'is-playing' : placed ? 'is-cued' : 'is-resting'
              }`}
            />
          </div>
        </div>

        {/* Step 3: Official Spotify Embedded Playback (accessible controls synced to vinyl!) */}
        {track && placed && (
          <div className="tt-spotify-box">
            <div className="tt-sync-bar">
              <button
                type="button"
                className="tt-spin-btn"
                onClick={toggleManualVisualSpin}
              >
                {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                <span>{isPlaying ? 'pause vinyl' : 'spin vinyl'}</span>
              </button>
              <span className="tt-sync-note">
                press play on Spotify below to listen while writing
              </span>
            </div>

            {useFallbackIframe ? (
              <iframe
                title={`Spotify player for ${track.title}`}
                src={buildSpotifyEmbedUrl(track.spotifyTrackId)}
                width="100%"
                height="152"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
                className="tt-spotify-iframe"
              />
            ) : (
              <div ref={embedHostRef} className="tt-spotify-iframe-host" />
            )}
          </div>
        )}

        <footer className="tt-footer">
          {initialSoundtrack && (
            <button
              type="button"
              className="tt-remove-btn"
              onClick={handleRemove}
              disabled={saving}
            >
              <Trash2 size={13} />
              <span>remove soundtrack</span>
            </button>
          )}
          <div className="tt-footer-right">
            <button type="button" className="tt-cancel-btn" onClick={onClose}>
              cancel
            </button>
            <button
              type="button"
              className="tt-save-btn"
              onClick={handleSave}
              disabled={!track || saving}
            >
              {saving ? 'saving…' : 'attach to date'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
