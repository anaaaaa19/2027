import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

interface PortalPreloaderProps {
  /** Real asset loading progress in 0..1 */
  progress: number;
  /** True once all 15 images are decoded into GPU textures */
  ready: boolean;
  /** Called right after fade-out completes so hero reveal begins cleanly */
  onRevealStart: () => void;
}

/**
 * Minimal preloader mirroring Podium.global's exact opening discipline:
 * - Pure #FFFFFF full-screen surface
 * - One solid black circle dead-center (2.38vh)
 * - Bold uppercase numeric counter top-right (0% -> 100%)
 * - Smooth GSAP fade-out (0.4s, power2.out) the moment assets are ready
 */
export const PortalPreloader: React.FC<PortalPreloaderProps> = ({
  progress,
  ready,
  onRevealStart,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [displayPct, setDisplayPct] = useState(0);
  const [mounted, setMounted] = useState(true);

  const currentRef = useRef(0);
  const progressRef = useRef(progress);
  const readyRef = useRef(ready);
  const dismissedRef = useRef(false);

  progressRef.current = progress;
  readyRef.current = ready;

  useEffect(() => {
    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      const realProgress = progressRef.current;
      // Blend smoothly up to 0.90 while assets load, then lock straight to 1.0 when ready
      const target = readyRef.current
        ? 1
        : Math.max(realProgress * 0.95, Math.min(0.84, elapsed * 0.22));

      currentRef.current += (target - currentRef.current) * (readyRef.current ? 0.14 : 0.08);
      const rounded = Math.min(100, Math.round(currentRef.current * 100));
      setDisplayPct(rounded);

      if (readyRef.current && currentRef.current > 0.985 && !dismissedRef.current) {
        dismissedRef.current = true;
        setDisplayPct(100);
        // Trigger hero liquid bloom slightly before preloader finishes fading
        onRevealStart();
        if (overlayRef.current) {
          gsap.to(overlayRef.current, {
            opacity: 0,
            duration: 0.42,
            ease: 'power2.out',
            onComplete: () => setMounted(false),
          });
        } else {
          setMounted(false);
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onRevealStart]);

  if (!mounted) return null;

  return (
    <div
      ref={overlayRef}
      className="portal-preloader"
      aria-label={`Loading ${displayPct} percent`}
      role="status"
    >
      <div className="preloader-center-dot" aria-hidden="true" />
      <div className="preloader-counter">{displayPct}%</div>
    </div>
  );
};
