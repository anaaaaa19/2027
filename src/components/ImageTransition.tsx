import React, { useEffect, useRef } from 'react';
import type { MemoryAsset } from '../data/memories';
import { useWebGLStage } from '../webgl/WebGLStage';

export interface ImageTransitionProps {
  id: string;
  fromAsset: MemoryAsset;
  toAsset: MemoryAsset;
  stateRef: React.MutableRefObject<{
    reveal: number;
    transition: number;
    zoom: number;
    parallaxY: number;
    opacity: number;
  }>;
  className?: string;
  aspectRatio?: string;
  zOrder?: number;
}

/**
 * Cross-image organic liquid morph transition powered by the shared WebGL shader stage.
 * Smoothly blends `fromAsset` into `toAsset` across a domain-warped Simplex noise front
 * with subtle displacement and edge dispersion driven by scroll progress.
 */
export const ImageTransition: React.FC<ImageTransitionProps> = ({
  id,
  fromAsset,
  toAsset,
  stateRef,
  className = '',
  aspectRatio,
  zOrder = 2,
}) => {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const { webglReady, registerMemory } = useWebGLStage();

  useEffect(() => {
    const el = slotRef.current;
    if (!el || !webglReady) return;

    const unregister = registerMemory({
      id,
      el,
      asset: fromAsset,
      nextAsset: toAsset,
      zOrder,
      getState: () => stateRef.current,
    });

    return unregister;
  }, [id, fromAsset, toAsset, stateRef, zOrder, webglReady, registerMemory]);

  const fallbackImgStyle = (inset?: [number, number, number, number]): React.CSSProperties =>
    inset
      ? { transform: `scale(${(1 / Math.max(0.5, 1 - inset[0] - inset[2])).toFixed(3)})` }
      : {};

  return (
    <div
      ref={slotRef}
      className={`organic-image-slot image-transition-slot ${webglReady ? 'is-webgl' : 'is-fallback'} ${className}`}
      style={{
        aspectRatio: aspectRatio ?? `${fromAsset.width} / ${fromAsset.height}`,
      }}
      data-memory-id={fromAsset.id}
    >
      <img
        src={fromAsset.src}
        width={fromAsset.width}
        height={fromAsset.height}
        loading="lazy"
        decoding="async"
        alt={fromAsset.caption || `Year diary frame ${fromAsset.index}`}
        className="organic-fallback-img"
        style={fallbackImgStyle(fromAsset.uvInset)}
      />
      {!webglReady && (
        <img
          src={toAsset.src}
          width={toAsset.width}
          height={toAsset.height}
          loading="lazy"
          decoding="async"
          alt={toAsset.caption || `Year diary frame ${toAsset.index}`}
          className="organic-fallback-img transition-fallback-next"
          style={{
            ...fallbackImgStyle(toAsset.uvInset),
            opacity: stateRef.current.transition,
          }}
        />
      )}
    </div>
  );
};
