import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import type { MemoryAsset } from '../data/memories';

export interface AnimatedTypographyProps {
  text: string;
  as?: 'h1' | 'h2' | 'p' | 'span' | 'div';
  mode?: 'words' | 'chars';
  className?: string;
  delay?: number;
  stagger?: number;
  duration?: number;
  randomStagger?: boolean;
  play?: boolean;
  /** Increment to cleanly replay the entrance animation without remounting or leaving stale tweens. */
  replayToken?: number;
  reducedMotion?: boolean;
}

/**
 * Editorial masked typography entrance inspired by Podium's restrained
 * word/character staggers: subtle upward lift, opacity resolve, and soft blur clear.
 * Properly cancels prior tweens on replay so no duplicate timelines can accumulate.
 */
export const AnimatedTypography: React.FC<AnimatedTypographyProps> = ({
  text,
  as = 'p',
  mode = 'words',
  className = '',
  delay = 0,
  stagger = 0.06,
  duration = 1.05,
  randomStagger = false,
  play = true,
  replayToken = 0,
  reducedMotion = false,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const items = mode === 'chars' ? Array.from(text) : text.split(' ');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const targets = el.querySelectorAll<HTMLElement>('[data-anim-unit]');
    if (!targets.length) return;

    tweenRef.current?.kill();
    gsap.killTweensOf(targets);

    if (reducedMotion) {
      gsap.set(targets, { opacity: 1, y: '0%', filter: 'blur(0px)' });
      return;
    }

    if (!play) {
      gsap.set(targets, { opacity: 0, y: '108%', filter: 'blur(5px)' });
      return;
    }

    tweenRef.current = gsap.fromTo(
      targets,
      {
        opacity: 0,
        y: '108%',
        filter: 'blur(5px)',
      },
      {
        opacity: 1,
        y: '0%',
        filter: 'blur(0px)',
        duration,
        delay,
        ease: 'power3.out',
        stagger: randomStagger
          ? { amount: stagger * targets.length * 0.75, from: 'random' }
          : stagger,
        clearProps: 'filter',
      },
    );

    return () => {
      tweenRef.current?.kill();
      gsap.killTweensOf(targets);
    };
  }, [play, replayToken, delay, stagger, duration, randomStagger, reducedMotion, text]);

  const Tag = as;

  return (
    <Tag
      ref={containerRef as React.RefObject<never>}
      className={`animated-typography ${className}`}
      aria-label={text}
    >
      {items.map((unit, idx) => {
        const isSpace = mode === 'chars' && unit === ' ';
        return (
          <span
            key={`${unit}-${idx}`}
            className={`anim-mask ${mode === 'words' ? 'anim-word-mask' : 'anim-char-mask'}`}
            aria-hidden="true"
          >
            <span
              data-anim-unit
              className="anim-unit"
              style={reducedMotion ? { opacity: 1, transform: 'none' } : undefined}
            >
              {isSpace ? '\u00A0' : unit}
            </span>
          </span>
        );
      })}
    </Tag>
  );
};

export interface CaptionPlateProps {
  asset: MemoryAsset;
  className?: string;
}

/** Displays only the frame index and any user-supplied date/caption (never invented). */
export const CaptionPlate: React.FC<CaptionPlateProps> = ({ asset, className = '' }) => (
  <figcaption className={`memory-caption-plate ${className}`}>
    <span className="memory-num">{asset.index}</span>
    {(asset.date || asset.caption) && (
      <span className="memory-meta">
        {asset.date && <span className="memory-date">{asset.date}</span>}
        {asset.caption && <span className="memory-caption">{asset.caption}</span>}
      </span>
    )}
  </figcaption>
);
