import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { RotateCcw, ArrowLeft } from 'lucide-react';
import {
  EMBER_FRAGMENT_SHADER,
  EMBER_VERTEX_SHADER,
  FIRE_HAND_FRAGMENT_SHADER,
  FIRE_HAND_VERTEX_SHADER,
} from '../webgl/fireRitualShaders';

export const RITUAL_TEXT =
  'Before you begin, write your secret wishes and expectations for this year and put them in the vault.';

const ENTER_LETTERS = ['E', 'N', 'T', 'E', 'R'];

const FLAMING_HAND_SRC = '/assets/ritual/flaming-hand.jpg';

interface FireRitualSceneProps {
  selectedYear: number;
  reducedMotion: boolean;
  /** Reusable endpoint callback invoked once extending flames peak toward the upcoming vault. */
  onVaultTransitionReady?: () => void;
  /** Returns to Year Selection (live surreal eyes). */
  onChangeYear: () => void;
  /** Temporary manual link allowing users to reach their existing year diary before vault design is provided. */
  onContinueToVaultEndpoint: () => void;
}

interface RitualUniformState {
  reveal: number;
  handOpen: number;
  fireIntensity: number;
  fireExtend: number;
  forwardSurge: number;
  vortex: number;
  colorMorph: number;
  textDim: number;
}

/**
 * THE FIRE RITUAL — Standalone WebGL Scene (after Year Selection, before Vault).
 *
 * Exact sequence:
 * 1. Flaming hand emerges from deep indigo-violet darkness.
 * 2. Hand gradually opens its fingers (articulated GLSL knuckle-pivot warps).
 * 3. Electric blue, violet, orange, and yellow flames flow & intensify + 280 embers rise.
 * 4. Exact secret-wishes sentence reveals progressively word-by-word with burning edges.
 * 5. Fire extends across the entire viewport and rushes forward toward the vault endpoint.
 *
 * Does NOT invent the upcoming vault — exposes a clean, reusable transition endpoint.
 */
export const FireRitualScene: React.FC<FireRitualSceneProps> = ({
  selectedYear,
  reducedMotion,
  onVaultTransitionReady,
  onChangeYear,
  onContinueToVaultEndpoint,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textWrapRef = useRef<HTMLDivElement | null>(null);
  const endpointCtaRef = useRef<HTMLDivElement | null>(null);
  const enterWordRef = useRef<HTMLButtonElement | null>(null);
  const heatDispRef = useRef<SVGFEDisplacementMapElement | null>(null);
  const heatTurbRef = useRef<SVGFETurbulenceElement | null>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const transitionTlRef = useRef<gsap.core.Timeline | null>(null);
  const exitingRef = useRef(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [endpointReady, setEndpointReady] = useState(false);
  const [runCount, setRunCount] = useState(0);

  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  const stateRef = useRef<RitualUniformState>({
    reveal: reducedMotion ? 1 : 0,
    handOpen: reducedMotion ? 1 : 0,
    fireIntensity: reducedMotion ? 0.55 : 0.15,
    fireExtend: 0,
    forwardSurge: 0,
    vortex: 0,
    colorMorph: 0,
    textDim: reducedMotion ? 0.85 : 0,
  });

  const words = RITUAL_TEXT.split(' ');

  // ---------------- WebGL Hand + Volumetric Fire + 280-Ember Particle System ----------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackMode(true);
      return;
    }

    const isMobile = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x0a0718, 1);

    // Layer 1: Fullscreen GLSL flaming-hand opening & extending fire shader
    const bgScene = new THREE.Scene();
    const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const phData = new Uint8Array([14, 10, 32, 255]);
    const placeholderTex = new THREE.DataTexture(phData, 1, 1, THREE.RGBAFormat);
    placeholderTex.needsUpdate = true;

    const handGeo = new THREE.PlaneGeometry(2, 2);
    const handMat = new THREE.ShaderMaterial({
      vertexShader: FIRE_HAND_VERTEX_SHADER,
      fragmentShader: FIRE_HAND_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: placeholderTex },
        uTime: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uTexAspect: { value: 736 / 920 },
        uReveal: { value: 0 },
        uHandOpen: { value: 0 },
        uFireIntensity: { value: 0.15 },
        uFireExtend: { value: 0 },
        uForwardSurge: { value: 0 },
        uVortex: { value: 0 },
        uColorMorph: { value: 0 },
        uTextDim: { value: 0 },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    bgScene.add(new THREE.Mesh(handGeo, handMat));

    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.load(FLAMING_HAND_SRC, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      loadedTex = tex;
      handMat.uniforms.uTexture.value = tex;
      const img = tex.image as HTMLImageElement | undefined;
      if (img && img.naturalWidth && img.naturalHeight) {
        handMat.uniforms.uTexAspect.value = img.naturalWidth / img.naturalHeight;
      }
    });

    // Layer 2: 3D Ember & Spark Particle System (exact blue, violet, orange, yellow palette)
    const emberScene = new THREE.Scene();
    const emberCam = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      60,
    );
    emberCam.position.set(0, 0, 12);

    const EMBER_COUNT = isMobile ? 160 : 280;
    const positions = new Float32Array(EMBER_COUNT * 3);
    const velocities = new Float32Array(EMBER_COUNT * 3);
    const sizes = new Float32Array(EMBER_COUNT);
    const phases = new Float32Array(EMBER_COUNT);
    const colors = new Float32Array(EMBER_COUNT * 3);

    const palette = [
      new THREE.Color('#2d6bff'), // electric blue
      new THREE.Color('#8e3dff'), // violet
      new THREE.Color('#ff6a18'), // molten orange
      new THREE.Color('#ffe578'), // incandescent yellow
    ];

    for (let i = 0; i < EMBER_COUNT; i++) {
      const i3 = i * 3;
      positions[i3] = (Math.random() - 0.5) * 9.5;
      positions[i3 + 1] = (Math.random() - 0.5) * 11 - 1.5;
      positions[i3 + 2] = (Math.random() - 0.5) * 12;

      velocities[i3] = (Math.random() - 0.5) * 0.45;
      velocities[i3 + 1] = 0.8 + Math.random() * 1.9;
      velocities[i3 + 2] = 0.4 + Math.random() * 1.2;

      sizes[i] = 0.14 + Math.random() * 0.36;
      phases[i] = Math.random();

      const c = palette[Math.floor(Math.random() * palette.length)];
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;
    }

    const emberGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    emberGeo.setAttribute('position', posAttr);
    emberGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    emberGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    emberGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const emberMat = new THREE.ShaderMaterial({
      vertexShader: EMBER_VERTEX_SHADER,
      fragmentShader: EMBER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uSurge: { value: 0 },
        uIntensity: { value: 0.15 },
      },
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    emberScene.add(embers);

    const mouse = { tx: 0.5, ty: 0.5, x: 0.5, y: 0.5 };
    const onPointerMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / Math.max(1, window.innerWidth);
      mouse.ty = 1 - e.clientY / Math.max(1, window.innerHeight);
    };
    const onResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      const ndpr = Math.min(window.devicePixelRatio || 1, nw < 768 ? 1.5 : 2);
      renderer.setPixelRatio(ndpr);
      renderer.setSize(nw, nh, false);
      handMat.uniforms.uAspect.value = nw / Math.max(1, nh);
      emberCam.aspect = nw / Math.max(1, nh);
      emberCam.updateProjectionMatrix();
      emberMat.uniforms.uPixelRatio.value = ndpr;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize);

    renderer.autoClear = false;
    const clock = new THREE.Clock();
    let rafId = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const st = stateRef.current;
      const reduced = reducedRef.current;

      mouse.x = THREE.MathUtils.lerp(mouse.x, mouse.tx, 0.055);
      mouse.y = THREE.MathUtils.lerp(mouse.y, mouse.ty, 0.055);

      // Update ember particle drift -> inward spiral vortex pulling fire toward center ENTER
      if (!reduced) {
        const speedBoost = 1 + st.fireIntensity * 0.9 + st.fireExtend * 1.4;
        const vPull = st.vortex;
        for (let i = 0; i < EMBER_COUNT; i++) {
          const i3 = i * 3;
          if (vPull > 0.02) {
            const px = positions[i3];
            const py = positions[i3 + 1];
            // Tangential spin + radial pull straight into the glowing ENTER vortex
            positions[i3] += (-py * 2.2 - px * 1.65) * vPull * dt;
            positions[i3 + 1] += (px * 2.2 - py * 1.65) * vPull * dt;
            positions[i3 + 2] += (3.8 * vPull) * dt;
          } else {
            const swirl = Math.sin(elapsed * 1.6 + phases[i] * 18) * 0.55;
            positions[i3] += (velocities[i3] + swirl) * dt * speedBoost;
            positions[i3 + 1] += velocities[i3 + 1] * dt * speedBoost;
            positions[i3 + 2] += (velocities[i3 + 2] * (0.25 + st.forwardSurge * 4.2)) * dt;
          }

          if (positions[i3 + 1] > 7.5 || positions[i3 + 2] > 12.2) {
            positions[i3] = (Math.random() - 0.5) * (4.8 + st.fireExtend * 6.5);
            positions[i3 + 1] = -5.5 - Math.random() * 2.5;
            positions[i3 + 2] = -6.0 + Math.random() * 8.0;
          }
        }
        posAttr.needsUpdate = true;
      }

      // Subtle camera parallax depth
      emberCam.position.x = (mouse.x - 0.5) * 0.9 * (reduced ? 0 : 1);
      emberCam.position.y = (mouse.y - 0.5) * 0.65 * (reduced ? 0 : 1);
      emberCam.lookAt(0, 0, -4);

      const hu = handMat.uniforms;
      hu.uTime.value = elapsed;
      hu.uReveal.value = st.reveal;
      hu.uHandOpen.value = st.handOpen;
      hu.uFireIntensity.value = st.fireIntensity;
      hu.uFireExtend.value = st.fireExtend;
      hu.uForwardSurge.value = st.forwardSurge;
      hu.uVortex.value = st.vortex;
      hu.uColorMorph.value = st.colorMorph;
      hu.uTextDim.value = st.textDim;
      hu.uReducedMotion.value = reduced ? 1 : 0;
      hu.uMouse.value.set(mouse.x, mouse.y);

      emberMat.uniforms.uTime.value = elapsed;
      emberMat.uniforms.uSurge.value = st.forwardSurge;
      emberMat.uniforms.uIntensity.value = Math.max(st.fireIntensity, st.fireExtend);

      renderer.clear();
      renderer.render(bgScene, bgCam);
      renderer.clearDepth();
      renderer.render(emberScene, emberCam);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      loadedTex?.dispose();
      placeholderTex.dispose();
      handGeo.dispose();
      handMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
      renderer.dispose();
    };
  }, []);

  // ---------------- Coordinated GSAP Ritual Sequence ----------------
  useEffect(() => {
    timelineRef.current?.kill();
    setEndpointReady(false);

    const wordEls = textWrapRef.current?.querySelectorAll<HTMLElement>('[data-ritual-word]');
    const ctaEl = endpointCtaRef.current;
    const enterBtn = enterWordRef.current;
    const enterLetters = enterBtn?.querySelectorAll<HTMLElement>('[data-enter-letter]');
    const heatDisp = heatDispRef.current;
    const heatTurb = heatTurbRef.current;

    if (reducedMotion) {
      stateRef.current = {
        reveal: 1,
        handOpen: 1,
        fireIntensity: 0.6,
        fireExtend: 0.25,
        forwardSurge: 0,
        vortex: 0,
        colorMorph: 0,
        textDim: 0.85,
      };
      if (wordEls) gsap.set(wordEls, { opacity: 0, pointerEvents: 'none' });
      if (ctaEl) gsap.set(ctaEl, { opacity: 1, pointerEvents: 'auto' });
      if (enterBtn) gsap.set(enterBtn, { letterSpacing: '0.18em' });
      if (enterLetters) {
        gsap.set(enterLetters, {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: 'none',
          color: '#fff6de',
        });
      }
      if (heatDisp) heatDisp.setAttribute('scale', '0');
      setEndpointReady(true);
      onVaultTransitionReady?.();
      return;
    }

    // Reset state strictly at the beginning of the ritual
    exitingRef.current = false;
    stateRef.current.reveal = 0;
    stateRef.current.handOpen = 0;
    stateRef.current.fireIntensity = 0.12;
    stateRef.current.fireExtend = 0;
    stateRef.current.forwardSurge = 0;
    stateRef.current.vortex = 0;
    stateRef.current.colorMorph = 0;
    stateRef.current.textDim = 0;

    if (wordEls) {
      gsap.set(wordEls, {
        opacity: 0,
        y: 26,
        filter: 'blur(12px)',
        color: '#ff9b3d',
        textShadow: '0 0 28px rgba(255, 118, 28, 0.95), 0 0 54px rgba(138, 56, 245, 0.7)',
      });
    }
    if (ctaEl) {
      gsap.set(ctaEl, { opacity: 0, pointerEvents: 'none' });
    }
    if (enterBtn) {
      gsap.set(enterBtn, { letterSpacing: '0.46em' });
    }
    if (enterLetters) {
      gsap.set(enterLetters, {
        opacity: 0,
        scale: 1.38,
        y: 34,
        filter: 'blur(22px)',
        color: '#ff8a1f',
        textShadow:
          '0 0 38px rgba(255, 120, 20, 0.98), 0 0 80px rgba(142, 61, 255, 0.85), 0 0 110px rgba(45, 107, 255, 0.6)',
      });
    }
    const heatProxy = { scale: 34, freq: 0.022 };
    if (heatDisp) heatDisp.setAttribute('scale', String(heatProxy.scale));
    if (heatTurb) heatTurb.setAttribute('baseFrequency', `0.014 ${heatProxy.freq}`);

    const tl = gsap.timeline();
    timelineRef.current = tl;

    // 1. Flaming hand emerges from deep indigo-violet darkness
    tl.to(stateRef.current, {
      reveal: 1,
      duration: 1.55,
      ease: 'power2.inOut',
    }, 0);

    // 2. Hand gradually opens its curled fingers
    tl.to(stateRef.current, {
      handOpen: 1,
      duration: 2.8,
      ease: 'power2.inOut',
    }, 0.85);

    // 3. Fire flows, flickers & intensifies around wrist and fingers
    tl.to(stateRef.current, {
      fireIntensity: 1,
      duration: 3.4,
      ease: 'power2.inOut',
    }, 1.25);

    // Subtle localized scrim lifts smoothly right before text ignites
    tl.to(stateRef.current, {
      textDim: 0.9,
      duration: 1.1,
      ease: 'power2.out',
    }, 2.85);

    // 4. Exact secret-wishes sentence reveals progressively as flames travel
    if (wordEls && wordEls.length > 0) {
      tl.to(wordEls, {
        opacity: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 0.85,
        stagger: 0.145,
        ease: 'power3.out',
      }, 3.25);

      // Burning edge cools gracefully from incandescent orange into luminous warm ivory
      tl.to(wordEls, {
        color: '#fff7ea',
        textShadow: '0 4px 28px rgba(0, 0, 0, 0.88), 0 0 18px rgba(255, 130, 38, 0.36)',
        duration: 0.95,
        stagger: 0.145,
        ease: 'power2.out',
      }, 3.65);
    }

    // Hold complete sentence cleanly so viewer can absorb the ritual message
    // 5. Flames intensify, extend across the entire screen, and travel forward
    tl.to(stateRef.current, {
      fireExtend: 1,
      duration: 2.9,
      ease: 'power2.inOut',
    }, 7.6);

    tl.to(stateRef.current, {
      forwardSurge: 0.9,
      textDim: 0.42,
      duration: 2.4,
      ease: 'power2.inOut',
    }, 8.9);

    // Gracefully dissolve previous sentence into the spreading blaze to clear center stage
    if (wordEls && wordEls.length > 0) {
      tl.to(wordEls, {
        opacity: 0,
        y: -26,
        filter: 'blur(12px)',
        duration: 0.85,
        stagger: { amount: 0.25, from: 'edges' },
        ease: 'power2.in',
      }, 8.75);
    }

    // 6. Monumental occult-futuristic ENTER emerges symmetrically from the center of the flames
    if (ctaEl) {
      tl.to(ctaEl, {
        opacity: 1,
        duration: 0.2,
        ease: 'power2.out',
      }, 9.5);
    }

    // Heat distortion coalesces from turbulent flame warp down to razor clarity
    tl.to(heatProxy, {
      scale: 0,
      freq: 0.012,
      duration: 1.9,
      ease: 'power3.out',
      onUpdate: () => {
        if (heatDisp) heatDisp.setAttribute('scale', heatProxy.scale.toFixed(2));
        if (heatTurb) heatTurb.setAttribute('baseFrequency', `0.014 ${heatProxy.freq.toFixed(4)}`);
      },
    }, 9.5);

    if (enterBtn) {
      tl.to(enterBtn, {
        letterSpacing: '0.18em',
        duration: 1.85,
        ease: 'power3.out',
      }, 9.55);
    }

    if (enterLetters && enterLetters.length > 0) {
      // Stagger symmetrically from center ('T' ignites first, then 'N'+'E', then 'E'+'R')
      tl.to(enterLetters, {
        opacity: 1,
        scale: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 1.25,
        stagger: { amount: 0.44, from: 'center' },
        ease: 'power4.out',
      }, 9.55);

      // Fiery molten edges cool slightly into a commanding incandescent presence
      tl.to(enterLetters, {
        color: '#fff6de',
        textShadow:
          '0 0 26px rgba(255, 132, 24, 0.72), 0 0 64px rgba(142, 61, 255, 0.48), 0 8px 40px rgba(0, 0, 0, 0.85)',
        duration: 1.15,
        stagger: { amount: 0.36, from: 'center' },
        ease: 'power2.out',
      }, 10.15);
    }

    // Hold composition to build anticipation before marking endpoint interactive & ready
    tl.to({}, { duration: 0.6 }, 11.1);

    tl.call(() => {
      if (ctaEl) gsap.set(ctaEl, { pointerEvents: 'auto' });
      setEndpointReady(true);
      onVaultTransitionReady?.();
    }, [], 11.65);

    return () => {
      tl.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runCount, reducedMotion]);

  const handleReplay = () => {
    transitionTlRef.current?.kill();
    exitingRef.current = false;
    setRunCount((c) => c + 1);
  };

  /**
   * Seamless ENTER Portal Ignition:
   * 1) Brief intense fiery flare on ENTER lettering.
   * 2) Swirling fire & embers imploding into the center vortex.
   * 3) Color morph from molten orange/yellow -> electric violet, magenta, cyan & neon green.
   * 4) Triggers CosmicHandsScene to expand transparently directly out of the center portal!
   */
  const handleEnterClick = () => {
    if (!endpointReady || exitingRef.current) return;
    exitingRef.current = true;

    if (reducedMotion) {
      onContinueToVaultEndpoint();
      return;
    }

    const enterBtn = enterWordRef.current;
    const enterLetters = enterBtn?.querySelectorAll<HTMLElement>('[data-enter-letter]');
    const heatDisp = heatDispRef.current;
    const heatProxy = { scale: 0 };

    transitionTlRef.current?.kill();
    const tl = gsap.timeline();
    transitionTlRef.current = tl;

    // 1. Brief blazing ignition flare on ENTER
    if (enterLetters) {
      tl.to(enterLetters, {
        color: '#ffffff',
        scale: 1.09,
        textShadow:
          '0 0 42px rgba(255, 224, 128, 1), 0 0 96px rgba(255, 98, 16, 0.95), 0 0 150px rgba(176, 48, 255, 0.85)',
        duration: 0.42,
        ease: 'power2.out',
      }, 0);
    }

    // 2. Flames & 280 embers spiral inward toward ENTER forming the glowing dimensional vortex
    tl.to(stateRef.current, {
      vortex: 1,
      fireExtend: 1,
      forwardSurge: 1,
      duration: 1.35,
      ease: 'power2.inOut',
    }, 0.12);

    // 3. Fire hues morph fluidly into cosmic electric violet, magenta, cyan & neon green
    tl.to(stateRef.current, {
      colorMorph: 1,
      duration: 1.4,
      ease: 'power2.inOut',
    }, 0.42);

    // 4. Right as the swirling violet-magenta vortex peaks, expand Cosmic Hands directly through ENTER!
    tl.call(() => {
      onContinueToVaultEndpoint();
    }, [], 0.86);

    // ENTER itself rushes forward through the lens with soft heat warp & dissolves
    tl.to(heatProxy, {
      scale: 28,
      duration: 0.9,
      ease: 'power2.in',
      onUpdate: () => {
        if (heatDisp) heatDisp.setAttribute('scale', heatProxy.scale.toFixed(1));
      },
    }, 0.42);

    if (enterBtn) {
      tl.to(enterBtn, {
        scale: 1.9,
        opacity: 0,
        filter: 'blur(12px)',
        duration: 0.85,
        ease: 'power2.in',
      }, 0.48);
    }
  };

  useEffect(() => {
    return () => {
      transitionTlRef.current?.kill();
    };
  }, []);

  return (
    <div className="ritual-shell" aria-label={`Fire ritual for ${selectedYear}`}>
      {fallbackMode ? (
        <div className="ritual-fallback-bg" aria-hidden="true">
          <img src={FLAMING_HAND_SRC} alt="" className="ritual-fallback-img" />
        </div>
      ) : (
        <canvas ref={canvasRef} className="ritual-webgl-canvas" aria-hidden="true" />
      )}

      {/* Minimal top bar preserving immersion */}
      <header className="ritual-hud">
        <button type="button" className="ritual-ghost-btn" onClick={onChangeYear}>
          <ArrowLeft size={13} strokeWidth={1.6} aria-hidden="true" />
          {selectedYear}
        </button>

        <button type="button" className="ritual-ghost-btn" onClick={handleReplay}>
          <RotateCcw size={13} strokeWidth={1.6} aria-hidden="true" />
          Replay
        </button>
      </header>

      {/* Progressive Flame-Revealed Editorial Text */}
      <div className="ritual-text-stage">
        <p
          ref={textWrapRef}
          className="ritual-statement"
          aria-label={RITUAL_TEXT}
        >
          {words.map((word, idx) => (
            <span
              key={`${word}-${idx}`}
              data-ritual-word
              className="ritual-word"
              aria-hidden="true"
            >
              {word}
            </span>
          ))}
        </p>
      </div>

      {/* Inline SVG heat-distortion turbulence filter for ENTER emerging from flames */}
      <svg className="ritual-svg-defs" width="0" height="0" aria-hidden="true">
        <defs>
          <filter id="fire-heat-warp" x="-25%" y="-25%" width="150%" height="150%">
            <feTurbulence
              ref={heatTurbRef}
              type="fractalNoise"
              baseFrequency="0.014 0.022"
              numOctaves="2"
              seed="7"
              result="noise"
            />
            <feDisplacementMap
              ref={heatDispRef}
              in="SourceGraphic"
              in2="noise"
              scale="34"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      {/* Monumental Centerpiece "ENTER" emerging from inside the raging flames */}
      <div
        ref={endpointCtaRef}
        className={`ritual-enter-center ${endpointReady ? 'is-ready' : ''}`}
      >
        <button
          ref={enterWordRef}
          type="button"
          className="ritual-enter-monument"
          onClick={handleEnterClick}
          aria-label="Enter"
        >
          {ENTER_LETTERS.map((ch, i) => (
            <span
              key={`${ch}-${i}`}
              data-enter-letter
              className="ritual-enter-letter"
              aria-hidden="true"
            >
              {ch}
            </span>
          ))}
        </button>
      </div>
    </div>
  );
};
