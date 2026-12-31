import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { MemoryAsset } from '../data/memories';
import { useWebGLStage } from '../webgl/WebGLStage';

gsap.registerPlugin(ScrollTrigger);

export interface OrganicImageRevealProps {
  asset: MemoryAsset;
  className?: string;
  aspectRatio?: string;
  zOrder?: number;
  /** Controlled state ref for pinned GSAP timelines; overrides automatic scroll reveal when provided. */
  stateRef?: React.MutableRefObject<{
    reveal: number;
    transition: number;
    zoom: number;
    parallaxY: number;
    opacity: number;
  }>;
  /** Slight organic rotation for director's-edit-suite compositions. */
  tiltDeg?: number;
  /** Automatic scroll-driven reveal when stateRef is omitted. */
  parallaxAmount?: number;
  reducedMotion?: boolean;
  label?: string;
}

/**
 * Reusable organic shader-masked image component.
 * Renders via the unified DOM-synced WebGL stage with domain-warped Simplex noise masking,
 * hover ripple displacement, and lazy GPU texture decoding.
 * Falls back gracefully to a crisp aspect-preserving <img> if WebGL is unavailable.
 */
export const OrganicImageReveal: React.FC<OrganicImageRevealProps> = ({
  asset,
  className = '',
  aspectRatio,
  zOrder = 1,
  stateRef,
  tiltDeg = 0,
  parallaxAmount = 0.045,
  reducedMotion = false,
  label,
}) => {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const fallbackImgRef = useRef<HTMLImageElement | null>(null);
  const internalStateRef = useRef({
    reveal: reducedMotion ? 1 : 0,
    transition: 0,
    zoom: 1,
    parallaxY: 0,
    opacity: 1,
  });
  const activeStateRef = stateRef ?? internalStateRef;
  const { webglReady, registerMemory } = useWebGLStage();

  useEffect(() => {
    const el = slotRef.current;
    if (!el || !webglReady) return;

    const unregister = registerMemory({
      id: `${asset.id}-${Math.round(asset.seed * 100)}`,
      el,
      asset,
      zOrder,
      getState: () => activeStateRef.current,
    });

    return unregister;
  }, [asset, webglReady, registerMemory, zOrder, activeStateRef]);

  useEffect(() => {
    if (stateRef) return; // driven externally by pinned timeline
    const el = slotRef.current;
    if (!el) return;

    if (reducedMotion) {
      activeStateRef.current.reveal = 1;
      activeStateRef.current.zoom = 1;
      activeStateRef.current.parallaxY = 0;
      return;
    }

    const ctx = gsap.context(() => {
      // Smooth organic reveal tied to viewport entry
      gsap.to(activeStateRef.current, {
        reveal: 1,
        duration: 1.5,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: el,
          start: 'top 88%',
          end: 'top 38%',
          scrub: 0.75,
        },
      });

      // Continuous subtle zoom & internal parallax while traversing viewport
      gsap.fromTo(
        activeStateRef.current,
        { parallaxY: -parallaxAmount, zoom: 1.07 },
        {
          parallaxY: parallaxAmount,
          zoom: 1.0,
          ease: 'none',
          scrollTrigger: {
            trigger: el,
            start: 'top bottom',
            end: 'bottom top',
            scrub: true,
          },
        },
      );
    }, el);

    return () => ctx.revert();
  }, [stateRef, reducedMotion, parallaxAmount, activeStateRef]);

  const inset = asset.uvInset;
  const fallbackTransform = inset
    ? `scale(${(1 / Math.max(0.5, 1 - inset[0] - inset[2])).toFixed(3)})`
    : undefined;

  return (
    <div
      ref={slotRef}
      className={`organic-image-slot ${webglReady ? 'is-webgl' : 'is-fallback'} ${className}`}
      style={{
        aspectRatio: aspectRatio ?? `${asset.width} / ${asset.height}`,
        transform: tiltDeg ? `rotate(${tiltDeg}deg)` : undefined,
      }}
      data-memory-id={asset.id}
      aria-label={label ?? `Memory frame ${asset.index}`}
    >
      <img
        ref={fallbackImgRef}
        src={asset.src}
        width={asset.width}
        height={asset.height}
        loading="lazy"
        decoding="async"
        alt={asset.caption || `Year diary frame ${asset.index}`}
        className="organic-fallback-img"
        style={{
          objectPosition: asset.focal
            ? `${asset.focal[0] * 100}% ${asset.focal[1] * 100}%`
            : 'center',
          transform: fallbackTransform,
        }}
      />
    </div>
  );
};
