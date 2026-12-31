import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MEMORIES, OPENING_TEXT, OPENING_YEAR } from '../data/memories';
import { IntroSequence } from './IntroSequence';
import { MemoryScene } from './MemoryScene';
import { OrganicImageReveal } from './OrganicImageReveal';
import { ImageTransition } from './ImageTransition';
import { LiquidDistortion } from './LiquidDistortion';
import { CaptionPlate } from './AnimatedTypography';
import { useWebGLStage } from '../webgl/WebGLStage';

gsap.registerPlugin(ScrollTrigger);

interface ScrollStoryProps {
  reducedMotion: boolean;
  onPhaseChange: (isDark: boolean) => void;
  onActiveFrameChange: (index: string) => void;
  onScrollToId: (id: string) => void;
}

/**
 * Continuous cinematic scroll journey adapting Podium's director's-edit-suite pacing
 * to all 15 user-supplied frames. No invented memories, captions, or stock images.
 */
export const ScrollStory: React.FC<ScrollStoryProps> = ({
  reducedMotion,
  onPhaseChange,
  onActiveFrameChange,
  onScrollToId,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const { preloadAsset } = useWebGLStage();

  // Pinned Sequence 01: Organic liquid cross-morph between frames 02 and 03
  const morphPinRef = useRef<HTMLElement | null>(null);
  const morphStateRef = useRef({
    reveal: reducedMotion ? 1 : 0.15,
    transition: 0,
    zoom: 1.06,
    parallaxY: 0,
    opacity: 1,
  });
  const morphCounter02Ref = useRef<HTMLSpanElement | null>(null);
  const morphCounter03Ref = useRef<HTMLSpanElement | null>(null);

  // Pinned Sequence 02: Three-frame overlapping darkroom edit suite (08 -> 09 -> 10)
  const suitePinRef = useRef<HTMLElement | null>(null);
  const plate08Ref = useRef({
    reveal: reducedMotion ? 1 : 0,
    transition: 0,
    zoom: 1.05,
    parallaxY: 0,
    opacity: 1,
  });
  const plate09Ref = useRef({
    reveal: reducedMotion ? 1 : 0,
    transition: 0,
    zoom: 1.08,
    parallaxY: 0,
    opacity: 1,
  });
  const plate10Ref = useRef({
    reveal: reducedMotion ? 1 : 0,
    transition: 0,
    zoom: 1.08,
    parallaxY: 0,
    opacity: 1,
  });
  const suiteNumRef = useRef<HTMLSpanElement | null>(null);

  // Scroll-scrubbed architectural blueprint interlude (#000000 -> #FFFFFF -> #000000)
  const blueprintRef = useRef<HTMLElement | null>(null);
  const blueprintWordsRef = useRef<HTMLParagraphElement | null>(null);

  // Track active frame numeral smoothly as user scrolls
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    // Preload opening & early frames gently
    preloadAsset(MEMORIES[0]);
    preloadAsset(MEMORIES[1]);

    const ctx = gsap.context(() => {
      const frameEls = root.querySelectorAll<HTMLElement>('[data-memory-id]');
      frameEls.forEach((el) => {
        const id = el.dataset.memoryId;
        const found = MEMORIES.find((m) => m.id === id);
        if (!found) return;
        ScrollTrigger.create({
          trigger: el,
          start: 'top 62%',
          end: 'bottom 38%',
          onEnter: () => onActiveFrameChange(found.index),
          onEnterBack: () => onActiveFrameChange(found.index),
        });
      });

      // Selective subtle vertical parallax layers for non-pinned editorial frames
      if (!reducedMotion) {
        root.querySelectorAll<HTMLElement>('[data-parallax-speed]').forEach((el) => {
          const speed = Number(el.dataset.parallaxSpeed ?? '0');
          if (!speed) return;
          gsap.fromTo(
            el,
            { y: speed * 48 },
            {
              y: -speed * 48,
              ease: 'none',
              scrollTrigger: {
                trigger: el,
                start: 'top bottom',
                end: 'bottom top',
                scrub: true,
              },
            },
          );
        });
      }
    }, root);

    return () => ctx.revert();
  }, [preloadAsset, onActiveFrameChange, reducedMotion]);

  // Pinned Sequence 01: 02 -> 03 organic liquid cross-transition
  useEffect(() => {
    const section = morphPinRef.current;
    if (!section) return;

    const ctx = gsap.context(() => {
      if (reducedMotion) {
        morphStateRef.current.reveal = 1;
        morphStateRef.current.transition = 0;
        morphStateRef.current.zoom = 1;
        return;
      }

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: section,
          start: 'top top',
          end: '+=155%',
          pin: true,
          scrub: 0.7,
          anticipatePin: 1,
          onUpdate: (self) => {
            onActiveFrameChange(self.progress > 0.52 ? '03' : '02');
          },
        },
      });

      // Reveal frame 02
      tl.to(
        morphStateRef.current,
        {
          reveal: 1,
          zoom: 1.0,
          duration: 0.24,
          ease: 'power2.out',
        },
        0,
      );

      // Hold gently, then morph organically into frame 03
      tl.to(
        morphStateRef.current,
        {
          transition: 1,
          parallaxY: 0.03,
          duration: 0.52,
          ease: 'power2.inOut',
        },
        0.32,
      );

      if (morphCounter02Ref.current) {
        tl.to(
          morphCounter02Ref.current,
          { opacity: 0.14, y: -18, duration: 0.3, ease: 'power2.inOut' },
          0.38,
        );
      }
      if (morphCounter03Ref.current) {
        tl.fromTo(
          morphCounter03Ref.current,
          { opacity: 0.14, y: 18 },
          { opacity: 1, y: 0, duration: 0.3, ease: 'power2.inOut' },
          0.42,
        );
      }
    }, section);

    return () => ctx.revert();
  }, [reducedMotion, onActiveFrameChange]);

  // Pinned Sequence 02: 08 -> 09 -> 10 overlapping translucent edit-suite plates
  useEffect(() => {
    const section = suitePinRef.current;
    if (!section) return;

    const ctx = gsap.context(() => {
      if (reducedMotion) {
        plate08Ref.current = { reveal: 1, transition: 0, zoom: 1, parallaxY: 0, opacity: 1 };
        plate09Ref.current = { reveal: 1, transition: 0, zoom: 1, parallaxY: 0, opacity: 1 };
        plate10Ref.current = { reveal: 1, transition: 0, zoom: 1, parallaxY: 0, opacity: 1 };
        return;
      }

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: section,
          start: 'top top',
          end: '+=220%',
          pin: true,
          scrub: 0.72,
          anticipatePin: 1,
          onUpdate: (self) => {
            const p = self.progress;
            const idx = p < 0.33 ? '08' : p < 0.67 ? '09' : '10';
            onActiveFrameChange(idx);
            if (suiteNumRef.current) {
              suiteNumRef.current.textContent = idx;
            }
          },
        },
      });

      // Plate 08 enters left-center first
      tl.to(
        plate08Ref.current,
        { reveal: 1, zoom: 1.0, parallaxY: -0.02, duration: 0.25, ease: 'power3.out' },
        0,
      );

      // Plate 09 emerges organically overlapping right-center
      tl.to(
        plate09Ref.current,
        { reveal: 1, zoom: 1.0, parallaxY: 0.02, duration: 0.32, ease: 'power2.inOut' },
        0.28,
      );
      tl.to(
        plate08Ref.current,
        { opacity: 0.38, zoom: 1.08, parallaxY: 0.04, duration: 0.3, ease: 'power2.inOut' },
        0.34,
      );

      // Plate 10 unfolds at lower-center as 09 recedes gently
      tl.to(
        plate10Ref.current,
        { reveal: 1, zoom: 1.0, parallaxY: -0.015, duration: 0.34, ease: 'power2.inOut' },
        0.58,
      );
      tl.to(
        plate09Ref.current,
        { opacity: 0.34, zoom: 1.07, parallaxY: 0.045, duration: 0.32, ease: 'power2.inOut' },
        0.64,
      );
      tl.to(
        plate08Ref.current,
        { opacity: 0.14, duration: 0.26, ease: 'power2.inOut' },
        0.66,
      );
    }, section);

    return () => ctx.revert();
  }, [reducedMotion, onActiveFrameChange]);

  // Blueprint statement interlude: smooth #000000 -> #FFFFFF -> #000000 color shift
  // with scroll-linked word-by-word reveal of the exact opening sentence
  useEffect(() => {
    const section = blueprintRef.current;
    const wordsWrap = blueprintWordsRef.current;
    if (!section || !wordsWrap) return;

    const words = wordsWrap.querySelectorAll<HTMLElement>('[data-bp-word]');

    const ctx = gsap.context(() => {
      if (reducedMotion) {
        gsap.set(section, { backgroundColor: '#FFFFFF', color: '#000000' });
        gsap.set(words, { opacity: 1 });
        return;
      }

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: section,
          start: 'top 80%',
          end: 'bottom 20%',
          scrub: 0.65,
        },
      });

      // Shift pure black -> mid-grey -> pure white
      tl.fromTo(
        section,
        { backgroundColor: '#000000', color: '#FFFFFF' },
        { backgroundColor: '#FFFFFF', color: '#000000', duration: 0.24, ease: 'power1.inOut' },
        0,
      );

      // Reveal words sequentially across the white breathing room
      tl.fromTo(
        words,
        { opacity: 0.14 },
        {
          opacity: 1,
          stagger: { amount: 0.36, from: 'start' },
          duration: 0.16,
          ease: 'power2.out',
        },
        0.16,
      );

      // Return full-circle to pure black before closing horizon (14 & 15)
      tl.to(
        section,
        { backgroundColor: '#000000', color: '#FFFFFF', duration: 0.24, ease: 'power1.inOut' },
        0.76,
      );
    }, section);

    return () => ctx.revert();
  }, [reducedMotion]);

  const [
    m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11, m12, m13, m14, m15,
  ] = MEMORIES;

  return (
    <div ref={rootRef} className="story-root">
      {/* ACT I & II — Stark alabaster opening + pinned liquid expansion into pitch black */}
      <IntroSequence
        asset={m01}
        reducedMotion={reducedMotion}
        onPhaseChange={onPhaseChange}
      />

      {/* ACT III — Pitch-black director's edit suite */}
      <main className="archive-canvas" aria-label="Year diary frames">
        {/* Quiet editorial lead spacer letting the black settle */}
        <div className="archive-breath" aria-hidden="true" />

        {/* SCENE 01 — Pinned Organic Cross-Morph (02 → 03) */}
        <section
          ref={morphPinRef}
          id="scene-morph"
          className="memory-scene scene-pinned-morph"
          aria-label="Frames 02 and 03"
        >
          <div className="morph-stage-inner">
            <div className="morph-side-index" aria-hidden="true">
              <span ref={morphCounter02Ref} className="morph-num is-primary">
                02
              </span>
              <span className="morph-divider" />
              <span ref={morphCounter03Ref} className="morph-num is-secondary">
                03
              </span>
            </div>

            <div className="morph-frame-wrap">
              <LiquidDistortion intensity={8} disabled={reducedMotion}>
                <ImageTransition
                  id="morph-02-03"
                  fromAsset={m02}
                  toAsset={m03}
                  stateRef={morphStateRef}
                  aspectRatio="3 / 4"
                  zOrder={3}
                />
              </LiquidDistortion>
              <div id="memory-02" className="anchor-pin" />
              <div id="memory-03" className="anchor-pin anchor-pin-mid" />
            </div>

            <div className="morph-ghost-year" aria-hidden="true">
              {OPENING_YEAR}
            </div>
          </div>
        </section>

        {/* SCENE 02 — Asymmetrical Diptych with Overlapping Parallax (04 & 05) */}
        <MemoryScene
          id="scene-diptych"
          className="scene-diptych"
          label="Frames 04 and 05"
        >
          <figure
            id="memory-04"
            className="figure-slot diptych-left"
            data-parallax-speed="0.55"
          >
            <LiquidDistortion intensity={10} disabled={reducedMotion}>
              <OrganicImageReveal
                asset={m04}
                zOrder={2}
                tiltDeg={-0.8}
                parallaxAmount={0.05}
                reducedMotion={reducedMotion}
              />
            </LiquidDistortion>
            <CaptionPlate asset={m04} />
          </figure>

          <figure
            id="memory-05"
            className="figure-slot diptych-right"
            data-parallax-speed="1.15"
          >
            <LiquidDistortion intensity={12} disabled={reducedMotion}>
              <OrganicImageReveal
                asset={m05}
                zOrder={4}
                tiltDeg={1.1}
                parallaxAmount={0.065}
                reducedMotion={reducedMotion}
              />
            </LiquidDistortion>
            <CaptionPlate asset={m05} />
          </figure>
        </MemoryScene>

        {/* SCENE 03 — Offset Breathing Pair (06 & 07) */}
        <MemoryScene
          id="scene-offset"
          className="scene-offset"
          label="Frames 06 and 07"
        >
          <div className="offset-row offset-row-right">
            <span className="scene-ghost-numeral" aria-hidden="true">
              06
            </span>
            <figure
              id="memory-06"
              className="figure-slot offset-card-06"
              data-parallax-speed="0.7"
            >
              <LiquidDistortion intensity={9} disabled={reducedMotion}>
                <OrganicImageReveal
                  asset={m06}
                  zOrder={3}
                  parallaxAmount={0.055}
                  reducedMotion={reducedMotion}
                />
              </LiquidDistortion>
              <CaptionPlate asset={m06} />
            </figure>
          </div>

          <div className="offset-row offset-row-left">
            <figure
              id="memory-07"
              className="figure-slot offset-card-07"
              data-parallax-speed="0.9"
            >
              <LiquidDistortion intensity={10} disabled={reducedMotion}>
                <OrganicImageReveal
                  asset={m07}
                  zOrder={4}
                  tiltDeg={-0.6}
                  parallaxAmount={0.06}
                  reducedMotion={reducedMotion}
                />
              </LiquidDistortion>
              <CaptionPlate asset={m07} />
            </figure>
            <span className="scene-ghost-numeral" aria-hidden="true">
              07
            </span>
          </div>
        </MemoryScene>

        {/* SCENE 04 — Pinned Three-Plate Edit Suite (08 → 09 → 10) */}
        <section
          ref={suitePinRef}
          id="scene-suite"
          className="memory-scene scene-pinned-suite"
          aria-label="Frames 08, 09 and 10"
        >
          <div className="suite-stage-inner">
            <div className="suite-live-index" aria-hidden="true">
              <span ref={suiteNumRef}>08</span>
              <span className="suite-index-sep">/</span>
              <span className="suite-index-total">15</span>
            </div>

            <div id="memory-08" className="suite-plate suite-plate-08">
              <OrganicImageReveal
                asset={m08}
                stateRef={plate08Ref}
                zOrder={2}
                tiltDeg={-1.6}
                reducedMotion={reducedMotion}
              />
            </div>

            <div id="memory-09" className="suite-plate suite-plate-09">
              <OrganicImageReveal
                asset={m09}
                stateRef={plate09Ref}
                zOrder={4}
                tiltDeg={1.4}
                reducedMotion={reducedMotion}
              />
            </div>

            <div id="memory-10" className="suite-plate suite-plate-10">
              <OrganicImageReveal
                asset={m10}
                stateRef={plate10Ref}
                zOrder={6}
                tiltDeg={-0.5}
                reducedMotion={reducedMotion}
              />
            </div>
          </div>
        </section>

        {/* SCENE 05 — Asymmetric Triptych Drift (11, 12, 13) */}
        <MemoryScene
          id="scene-drift"
          className="scene-drift"
          label="Frames 11, 12 and 13"
        >
          <div className="drift-cluster">
            <figure
              id="memory-11"
              className="figure-slot drift-card-11"
              data-parallax-speed="0.5"
            >
              <LiquidDistortion intensity={9} disabled={reducedMotion}>
                <OrganicImageReveal
                  asset={m11}
                  zOrder={2}
                  tiltDeg={-1.3}
                  parallaxAmount={0.05}
                  reducedMotion={reducedMotion}
                />
              </LiquidDistortion>
              <CaptionPlate asset={m11} />
            </figure>

            <figure
              id="memory-12"
              className="figure-slot drift-card-12"
              data-parallax-speed="1.15"
            >
              <LiquidDistortion intensity={11} disabled={reducedMotion}>
                <OrganicImageReveal
                  asset={m12}
                  aspectRatio="4 / 5"
                  zOrder={5}
                  tiltDeg={1.2}
                  parallaxAmount={0.06}
                  reducedMotion={reducedMotion}
                />
              </LiquidDistortion>
              <CaptionPlate asset={m12} />
            </figure>
          </div>

          <div className="drift-single-wrap">
            <figure
              id="memory-13"
              className="figure-slot drift-card-13"
              data-parallax-speed="0.7"
            >
              <LiquidDistortion intensity={10} disabled={reducedMotion}>
                <OrganicImageReveal
                  asset={m13}
                  zOrder={3}
                  tiltDeg={-0.5}
                  parallaxAmount={0.05}
                  reducedMotion={reducedMotion}
                />
              </LiquidDistortion>
              <CaptionPlate asset={m13} />
            </figure>
          </div>
        </MemoryScene>

        {/* ARCHITECTURAL BLUEPRINT INTERLUDE — #000000 → #FFFFFF → #000000 */}
        <section
          ref={blueprintRef}
          id="scene-blueprint"
          className="blueprint-interlude"
          aria-label="Opening note reprise"
        >
          {/* Subtle 5-column dashed drafting grid + organic concentric contour rings */}
          <div className="blueprint-grid-overlay" aria-hidden="true">
            <span className="bp-col" />
            <span className="bp-col" />
            <span className="bp-col" />
            <span className="bp-col" />
            <span className="bp-col" />
          </div>

          <svg
            className="blueprint-contours"
            viewBox="0 0 1200 720"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M360,210 C480,90 710,105 815,235 C925,370 845,535 680,585 C510,635 315,540 275,400 C245,305 280,285 360,210 Z"
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeDasharray="5 6"
            />
            <path
              d="M415,250 C505,155 675,165 755,265 C835,365 785,485 655,525 C525,565 385,495 350,390 C325,315 355,305 415,250 Z"
              stroke="currentColor"
              strokeOpacity="0.11"
              strokeDasharray="4 6"
            />
            <circle
              cx="940"
              cy="195"
              r="34"
              stroke="currentColor"
              strokeOpacity="0.14"
              strokeDasharray="4 5"
            />
            <circle
              cx="225"
              cy="525"
              r="22"
              stroke="currentColor"
              strokeOpacity="0.12"
              strokeDasharray="3 5"
            />
          </svg>

          <div className="blueprint-content">
            <span className="blueprint-eyebrow">{OPENING_YEAR}</span>
            <p ref={blueprintWordsRef} className="blueprint-statement">
              {OPENING_TEXT.split(' ').map((word, idx) => (
                <span key={`${word}-${idx}`} data-bp-word className="bp-word">
                  {word}{' '}
                </span>
              ))}
            </p>
          </div>
        </section>

        {/* SCENE 06 — Closing Horizon (14 & 15) */}
        <MemoryScene
          id="scene-horizon"
          className="scene-horizon"
          label="Frames 14 and 15"
        >
          <figure
            id="memory-14"
            className="figure-slot horizon-card-14"
            data-parallax-speed="0.8"
          >
            <LiquidDistortion intensity={9} disabled={reducedMotion}>
              <OrganicImageReveal
                asset={m14}
                zOrder={3}
                parallaxAmount={0.055}
                reducedMotion={reducedMotion}
              />
            </LiquidDistortion>
            <CaptionPlate asset={m14} />
          </figure>

          <figure
            id="memory-15"
            className="figure-slot horizon-card-15"
            data-parallax-speed="0.45"
          >
            <LiquidDistortion intensity={10} disabled={reducedMotion}>
              <OrganicImageReveal
                asset={m15}
                zOrder={4}
                parallaxAmount={0.045}
                reducedMotion={reducedMotion}
              />
            </LiquidDistortion>
            <CaptionPlate asset={m15} />
          </figure>
        </MemoryScene>

        {/* Quiet Editorial Colophon */}
        <footer className="closing-footer" aria-label="End of year diary">
          <div className="closing-year">{OPENING_YEAR}</div>
          <button
            type="button"
            className="closing-return-btn"
            onClick={() => onScrollToId('opening')}
          >
            Return to opening
          </button>
        </footer>
      </main>
    </div>
  );
};
