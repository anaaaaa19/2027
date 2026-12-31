import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { OPENING_TEXT, OPENING_YEAR, type MemoryAsset } from '../data/memories';
import { useWebGLStage } from '../webgl/WebGLStage';
import { AnimatedTypography } from './AnimatedTypography';

gsap.registerPlugin(ScrollTrigger);

interface IntroSequenceProps {
  asset: MemoryAsset;
  reducedMotion: boolean;
  onPhaseChange: (isDark: boolean) => void;
}

/**
 * Opening sequence inspired by Podium.global:
 * 1. Stark warm alabaster canvas (#F3F0EA) with generous negative space.
 * 2. Irregular, asymmetrical liquid silhouette expands organically via WebGL shader
 *    to reveal the opening supplied image (memory-01.jpg).
 * 3. Coordinated masked typography introduces 2026 and the exact opening text verbatim.
 * 4. Scrolling pins the hero while the liquid mask engulfs the viewport and transitions
 *    seamlessly into the pitch-black director's edit suite (#060606).
 */
export const IntroSequence: React.FC<IntroSequenceProps> = ({
  asset,
  reducedMotion,
  onPhaseChange,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const scrollCueRef = useRef<HTMLDivElement | null>(null);
  const darkVeilRef = useRef<HTMLDivElement | null>(null);
  const [textReady, setTextReady] = useState(reducedMotion);

  const heroStateRef = useRef({
    introProgress: reducedMotion ? 1 : 0,
    expandProgress: 0,
    fadeOut: 0,
  });

  const { webglReady, registerHero } = useWebGLStage();

  useEffect(() => {
    const box = canvasBoxRef.current;
    if (!box || !webglReady) return;
    return registerHero({
      el: box,
      asset,
      getState: () => heroStateRef.current,
    });
  }, [asset, webglReady, registerHero]);

  // Choreographed opening reveal on mount
  useEffect(() => {
    if (reducedMotion) {
      heroStateRef.current.introProgress = 1;
      setTextReady(true);
      return;
    }

    const tl = gsap.timeline();
    tl.to(heroStateRef.current, {
      introProgress: 1,
      duration: 2.35,
      ease: 'power3.inOut',
      delay: 0.16,
    });
    tl.call(() => setTextReady(true), [], 0.58);

    return () => {
      tl.kill();
    };
  }, [reducedMotion]);

  // Pinned scroll expansion + white-to-pitch-black threshold
  useEffect(() => {
    const section = sectionRef.current;
    const textLayer = textLayerRef.current;
    const scrollCue = scrollCueRef.current;
    const darkVeil = darkVeilRef.current;
    if (!section) return;

    let lastDark = false;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: section,
          start: 'top top',
          end: reducedMotion ? '+=35%' : '+=185%',
          pin: true,
          scrub: reducedMotion ? true : 0.72,
          anticipatePin: 1,
          onUpdate: (self) => {
            const nowDark = self.progress > 0.54;
            if (nowDark !== lastDark) {
              lastDark = nowDark;
              onPhaseChange(nowDark);
            }
          },
          onLeave: () => {
            if (textLayer) gsap.set(textLayer, { opacity: 0, visibility: 'hidden' });
            if (scrollCue) gsap.set(scrollCue, { opacity: 0, visibility: 'hidden' });
          },
          onEnterBack: () => {
            if (textLayer) gsap.set(textLayer, { visibility: 'visible' });
            if (scrollCue) gsap.set(scrollCue, { visibility: 'visible' });
          },
        },
      });

      // Phase A: Expand organic liquid silhouette smoothly across full viewport
      tl.to(
        heroStateRef.current,
        {
          expandProgress: 1,
          ease: 'power2.inOut',
          duration: 0.7,
        },
        0,
      );

      // Opening typography lifts gently away as liquid overtakes the screen
      if (textLayer) {
        tl.to(
          textLayer,
          {
            y: -68,
            opacity: 0,
            filter: reducedMotion ? 'none' : 'blur(8px)',
            ease: 'power2.in',
            duration: 0.36,
          },
          0.05,
        );
      }

      if (scrollCue) {
        tl.to(
          scrollCue,
          {
            opacity: 0,
            y: 14,
            duration: 0.14,
            ease: 'power2.out',
          },
          0,
        );
      }

      // Phase B: Floor underneath canvas shifts from warm alabaster to pitch black
      if (darkVeil) {
        tl.fromTo(
          darkVeil,
          { opacity: 0 },
          { opacity: 1, ease: 'power1.inOut', duration: 0.2 },
          0.5,
        );
      }

      // Full-bleed hero image dissolves cleanly into pitch-black archive
      tl.to(
        heroStateRef.current,
        {
          fadeOut: 1,
          ease: 'power2.inOut',
          duration: 0.32,
        },
        0.68,
      );
    }, section);

    return () => ctx.revert();
  }, [reducedMotion, onPhaseChange]);

  return (
    <>
      <section
        ref={sectionRef}
        id="opening"
        className="intro-section"
        aria-label="Opening"
      >
        {/* Full-viewport shader target box */}
        <div
          ref={canvasBoxRef}
          className={`intro-canvas-box ${webglReady ? 'is-webgl' : 'is-fallback'}`}
        >
          {!webglReady && (
            <div className="intro-fallback-mask">
              <img
                src={asset.src}
                width={asset.width}
                height={asset.height}
                alt={`Year diary opening frame ${asset.index}`}
                className="intro-fallback-img"
              />
            </div>
          )}
        </div>

        {/* Floor transition curtain sitting strictly underneath the WebGL canvas */}
        <div ref={darkVeilRef} className="intro-dark-veil" aria-hidden="true" />
      </section>

      {/* Fixed typography layer above the WebGL canvas, scrubbed by the hero timeline */}
      <div ref={textLayerRef} className="intro-typography-fixed">
        <div className="intro-year-wrap">
          <AnimatedTypography
            as="span"
            text={OPENING_YEAR}
            mode="chars"
            className="intro-year-display"
            play={textReady}
            delay={0}
            stagger={0.06}
            duration={1.05}
            reducedMotion={reducedMotion}
          />
        </div>

        <div className="intro-statement-wrap">
          <AnimatedTypography
            as="h1"
            text={OPENING_TEXT}
            mode="words"
            className="intro-statement"
            play={textReady}
            delay={0.18}
            stagger={0.055}
            duration={1.0}
            reducedMotion={reducedMotion}
          />
        </div>
      </div>

      <div ref={scrollCueRef} className="intro-scroll-cue-fixed" aria-hidden="true">
        <span className="scroll-cue-label">Scroll</span>
        <span className="scroll-cue-line" />
      </div>
    </>
  );
};
