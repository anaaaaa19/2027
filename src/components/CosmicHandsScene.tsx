import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { ArrowLeft, ArrowRight, Minus, Plus } from 'lucide-react';
import {
  LOTUS_FRAGMENT_SHADER,
  LOTUS_STAR_FRAGMENT_SHADER,
  LOTUS_STAR_VERTEX_SHADER,
  LOTUS_VERTEX_SHADER,
} from '../webgl/cosmicLotusShaders';

const LOTUS_4K_SRC = '/assets/cosmic/cosmic-lotus-4k.webp';
const LOTUS_2K_SRC = '/assets/cosmic/cosmic-lotus-2k.webp';
const LOTUS_FALLBACK_SRC = '/assets/cosmic/cosmic-lotus.jpg';

const CHAMBER_ORBS = [1, 2, 3, 4, 5, 6, 7];

interface CosmicHandsSceneProps {
  selectedYear: number;
  reducedMotion: boolean;
  onSelectChambers: (count: number) => void;
  onBackToFire: () => void;
  /** Fired once the expanding cosmic lotus portal covers 100% of the screen so Fire scene can unmount seamlessly. */
  onPortalFullyOpen?: () => void;
}

/**
 * THE COSMIC LOTUS — Living celestial chamber-selection scene.
 *
 * Uses the exact uploaded cosmic lotus artwork (`cosmic-lotus-2k.webp` / `cosmic-lotus-4k.webp`) with:
 * - Independent petal flutter, breathing expansion/contraction & traveling neon energy veins.
 * - Upward-flowing diagonal rainbow flames & flickering tongues.
 * - Continuously undulating horizon rainbow waves & pulsing silhouette rim light.
 * - Dual WebGL particle system: drifting cosmic stars + glowing embers rising from the lotus core.
 * - Continuous flowing rainbow entry from the Fire Ritual AND expanding rainbow-wave exit into the Vault!
 * - Preserves full chamber selection (1–7 orbs + +/- up to 12) and Enter logic.
 */
export const CosmicHandsScene: React.FC<CosmicHandsSceneProps> = ({
  selectedYear,
  reducedMotion,
  onSelectChambers,
  onBackToFire,
  onPortalFullyOpen,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const headlineRef = useRef<HTMLHeadingElement | null>(null);
  const selectorRef = useRef<HTMLDivElement | null>(null);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [chamberCount, setChamberCount] = useState(3);
  const [confirming, setConfirming] = useState(false);

  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  const stateRef = useRef({
    reveal: reducedMotion ? 1 : 0,
    petalsBloom: reducedMotion ? 1 : 0,
    wavesReveal: reducedMotion ? 1 : 0,
    particleMorph: reducedMotion ? 1 : 0,
    energyBoost: 0,
    exitProgress: 0,
    bottomScrim: reducedMotion ? 0.9 : 0,
  });

  // ---------------- WebGL Living Cosmic Lotus + Dual Star/Ember Particles ----------------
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
      onPortalFullyOpen?.();
      return;
    }

    const isMobile = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.85 : 2.25);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Clear transparent so Fire vortex stays visible underneath while rainbow lotus emerges!
    renderer.setClearColor(0x000000, 0);

    const maxTexSize = renderer.capabilities.maxTextureSize || 4096;
    const maxAniso = Math.min(12, renderer.capabilities.getMaxAnisotropy());
    const preferredSrc = !isMobile && maxTexSize >= 3200 ? LOTUS_4K_SRC : LOTUS_2K_SRC;

    const bgScene = new THREE.Scene();
    const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const phData = new Uint8Array([8, 4, 22, 255]);
    const placeholderTex = new THREE.DataTexture(phData, 1, 1, THREE.RGBAFormat);
    placeholderTex.needsUpdate = true;

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quadMat = new THREE.ShaderMaterial({
      vertexShader: LOTUS_VERTEX_SHADER,
      fragmentShader: LOTUS_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: placeholderTex },
        uTexelSize: { value: new THREE.Vector2(1 / 1600, 1 / 2133) },
        uTime: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uTexAspect: { value: 736 / 981 },
        uReveal: { value: reducedRef.current ? 1 : 0 },
        uPetalsBloom: { value: reducedRef.current ? 1 : 0 },
        uWavesReveal: { value: reducedRef.current ? 1 : 0 },
        uEnergyBoost: { value: 0 },
        uExitProgress: { value: 0 },
        uBottomScrim: { value: reducedRef.current ? 0.9 : 0 },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    bgScene.add(new THREE.Mesh(quadGeo, quadMat));

    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();

    const applyHighQualityTexture = (tex: THREE.Texture) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      loadedTex = tex;
      quadMat.uniforms.uTexture.value = tex;
      const img = tex.image as HTMLImageElement | undefined;
      if (img && img.naturalWidth && img.naturalHeight) {
        quadMat.uniforms.uTexAspect.value = img.naturalWidth / img.naturalHeight;
        quadMat.uniforms.uTexelSize.value.set(1 / img.naturalWidth, 1 / img.naturalHeight);
      }
    };

    loader.load(preferredSrc, applyHighQualityTexture, undefined, () => {
      loader.load(LOTUS_FALLBACK_SRC, applyHighQualityTexture);
    });

    // Dual particle system: cosmic stars + glowing embers rising up-right with the rainbow flame stream!
    const starScene = new THREE.Scene();
    const starCam = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      60,
    );
    starCam.position.set(0, 0, 12);

    const STAR_COUNT = isMobile ? 160 : 280;
    const positions = new Float32Array(STAR_COUNT * 3);
    const driftsX = new Float32Array(STAR_COUNT);
    const driftsY = new Float32Array(STAR_COUNT);
    const kinds = new Float32Array(STAR_COUNT); // 0 = ambient star, 1 = lotus flame ember
    const sizes = new Float32Array(STAR_COUNT);
    const phases = new Float32Array(STAR_COUNT);
    const colors = new Float32Array(STAR_COUNT * 3);
    const fireColors = new Float32Array(STAR_COUNT * 3);

    const lotusPalette = [
      new THREE.Color('#2d7bff'), // electric blue
      new THREE.Color('#9a3dff'), // neon violet
      new THREE.Color('#ff49b6'), // iridescent pink
      new THREE.Color('#00f5ff'), // cyan
      new THREE.Color('#ffe047'), // solar yellow
      new THREE.Color('#ff6e26'), // fiery orange
      new THREE.Color('#ffffff'), // crisp starlight
    ];
    const firePalette = [
      new THREE.Color('#ff6a18'),
      new THREE.Color('#ffe578'),
      new THREE.Color('#ff3db8'),
      new THREE.Color('#3b7aff'),
    ];

    for (let i = 0; i < STAR_COUNT; i++) {
      const i3 = i * 3;
      const isEmber = i % 3 === 0 ? 1 : 0;
      kinds[i] = isEmber;

      if (isEmber) {
        // Spawn near the blooming lotus core and drift upward-right along the rainbow flames
        positions[i3] = (Math.random() - 0.45) * 4.5;
        positions[i3 + 1] = 0.2 + (Math.random() - 0.5) * 3.8;
        positions[i3 + 2] = -2 + Math.random() * 6;
        driftsX[i] = 0.45 + Math.random() * 0.65;
        driftsY[i] = 0.62 + Math.random() * 0.85;
        sizes[i] = 0.14 + Math.random() * 0.34;
      } else {
        positions[i3] = (Math.random() - 0.5) * 18;
        positions[i3 + 1] = (Math.random() - 0.5) * 14;
        positions[i3 + 2] = -12 + Math.random() * 17;
        driftsX[i] = (Math.random() - 0.5) * 0.1;
        driftsY[i] = 0.08 + Math.random() * 0.24;
        sizes[i] = 0.09 + Math.random() * 0.26;
      }

      phases[i] = Math.random();
      const c = lotusPalette[Math.floor(Math.random() * lotusPalette.length)];
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;

      const fc = firePalette[Math.floor(Math.random() * firePalette.length)];
      fireColors[i3] = fc.r;
      fireColors[i3 + 1] = fc.g;
      fireColors[i3 + 2] = fc.b;
    }

    const starGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    starGeo.setAttribute('position', posAttr);
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    starGeo.setAttribute('aFireColor', new THREE.BufferAttribute(fireColors, 3));
    starGeo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    const starMat = new THREE.ShaderMaterial({
      vertexShader: LOTUS_STAR_VERTEX_SHADER,
      fragmentShader: LOTUS_STAR_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uBoost: { value: 0 },
        uParticleMorph: { value: reducedRef.current ? 1 : 0 },
        uExitProgress: { value: 0 },
      },
    });
    starScene.add(new THREE.Points(starGeo, starMat));

    const mouse = { tx: 0.5, ty: 0.5, x: 0.5, y: 0.5 };
    const onPointerMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / Math.max(1, window.innerWidth);
      mouse.ty = 1 - e.clientY / Math.max(1, window.innerHeight);
    };
    const onResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      const ndpr = Math.min(window.devicePixelRatio || 1, nw < 768 ? 1.85 : 2.25);
      renderer.setPixelRatio(ndpr);
      renderer.setSize(nw, nh, false);
      quadMat.uniforms.uAspect.value = nw / Math.max(1, nh);
      starCam.aspect = nw / Math.max(1, nh);
      starCam.updateProjectionMatrix();
      starMat.uniforms.uPixelRatio.value = ndpr;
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

      if (!reduced) {
        const speedMult = 0.72 + st.energyBoost * 0.9 + st.exitProgress * 1.4;
        for (let i = 0; i < STAR_COUNT; i++) {
          const i3 = i * 3;
          positions[i3] += driftsX[i] * dt * speedMult + Math.sin(elapsed * 0.55 + phases[i] * 12) * 0.09 * dt;
          positions[i3 + 1] += driftsY[i] * dt * speedMult;

          if (kinds[i] > 0.5) {
            if (positions[i3 + 1] > 6.8 || positions[i3] > 9.5) {
              positions[i3] = (Math.random() - 0.5) * 3.0;
              positions[i3 + 1] = 0.4 + (Math.random() - 0.5) * 2.0;
            }
          } else if (positions[i3 + 1] > 7.5) {
            positions[i3 + 1] = -7.5;
            positions[i3] = (Math.random() - 0.5) * 18;
          }
        }
        posAttr.needsUpdate = true;
      }

      starCam.position.x = (mouse.x - 0.5) * 0.85 * (reduced ? 0 : 1);
      starCam.position.y = (mouse.y - 0.5) * 0.55 * (reduced ? 0 : 1);
      starCam.lookAt(0, 0, -4);

      const u = quadMat.uniforms;
      u.uTime.value = elapsed;
      u.uReveal.value = st.reveal;
      u.uPetalsBloom.value = st.petalsBloom;
      u.uWavesReveal.value = st.wavesReveal;
      u.uEnergyBoost.value = st.energyBoost;
      u.uExitProgress.value = st.exitProgress;
      u.uBottomScrim.value = st.bottomScrim;
      u.uReducedMotion.value = reduced ? 1 : 0;
      u.uMouse.value.set(mouse.x, mouse.y);

      starMat.uniforms.uTime.value = elapsed;
      starMat.uniforms.uBoost.value = st.energyBoost;
      starMat.uniforms.uParticleMorph.value = st.particleMorph;
      starMat.uniforms.uExitProgress.value = st.exitProgress;

      renderer.clear();
      renderer.render(bgScene, bgCam);
      renderer.clearDepth();
      renderer.render(starScene, starCam);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      loadedTex?.dispose();
      placeholderTex.dispose();
      quadGeo.dispose();
      quadMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------- Continuous Sequenced Entry Animation ----------------
  useEffect(() => {
    const bottom = bottomRef.current;
    const headline = headlineRef.current;
    const selector = selectorRef.current;

    if (reducedMotion) {
      stateRef.current = {
        reveal: 1,
        petalsBloom: 1,
        wavesReveal: 1,
        particleMorph: 1,
        energyBoost: 0,
        exitProgress: 0,
        bottomScrim: 0.9,
      };
      if (bottom) gsap.set(bottom, { opacity: 1, pointerEvents: 'auto' });
      if (headline) gsap.set(headline, { opacity: 1, y: 0, filter: 'none' });
      if (selector) gsap.set(selector, { opacity: 1, y: 0 });
      onPortalFullyOpen?.();
      return;
    }

    stateRef.current = {
      reveal: 0,
      petalsBloom: 0,
      wavesReveal: 0,
      particleMorph: 0,
      energyBoost: 0.45,
      exitProgress: 0,
      bottomScrim: 0,
    };
    if (bottom) gsap.set(bottom, { opacity: 0, pointerEvents: 'none' });
    if (headline) gsap.set(headline, { opacity: 0, y: 28, filter: 'blur(12px)' });
    if (selector) gsap.set(selector, { opacity: 0, y: 22 });

    const tl = gsap.timeline();

    // 1. Rainbow energy expands out of the Fire scene, unveiling the lotus silhouette continuously
    tl.to(stateRef.current, {
      reveal: 1,
      duration: 1.95,
      ease: 'power2.inOut',
    }, 0);

    // 2. Fire embers morph into cosmic blue, violet, pink, cyan & solar yellow starlight/embers
    tl.to(stateRef.current, {
      particleMorph: 1,
      duration: 2.1,
      ease: 'power2.inOut',
    }, 0.15);

    // Unmount active Fire scene cleanly right as the rainbow energy reaches full coverage
    tl.call(() => {
      onPortalFullyOpen?.();
    }, [], 2.05);

    // 3. Coordinated petal bloom, flame ignition & horizon rainbow waves
    tl.to(stateRef.current, {
      petalsBloom: 1,
      duration: 1.65,
      ease: 'power2.out',
    }, 0.55);

    tl.to(stateRef.current, {
      wavesReveal: 1,
      duration: 1.85,
      ease: 'power2.out',
    }, 0.95);

    tl.to(stateRef.current, {
      energyBoost: 0,
      duration: 2.0,
      ease: 'sine.out',
    }, 1.0);

    // 4. Subtle dark veil under prompt & smooth reveal of the question + chamber orbs
    tl.to(stateRef.current, {
      bottomScrim: 0.9,
      duration: 0.95,
      ease: 'power2.out',
    }, 2.1);

    if (bottom) {
      tl.to(bottom, { opacity: 1, pointerEvents: 'auto', duration: 0.2 }, 2.25);
    }
    if (headline) {
      tl.to(headline, {
        opacity: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 1.05,
        ease: 'power3.out',
        clearProps: 'filter',
      }, 2.25);
    }
    if (selector) {
      tl.to(selector, {
        opacity: 1,
        y: 0,
        duration: 0.9,
        ease: 'power3.out',
      }, 2.65);
    }

    return () => {
      tl.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  const pulseEnergy = (next: number) => {
    const clamped = Math.max(1, Math.min(12, next));
    setChamberCount(clamped);
    if (!reducedMotion) {
      gsap.killTweensOf(stateRef.current, 'energyBoost');
      gsap.fromTo(
        stateRef.current,
        { energyBoost: 0.78 },
        { energyBoost: 0, duration: 0.95, ease: 'power3.out' },
      );
    }
  };

  // ---------------- Continuous Expanding Rainbow Exit Wave into Vault ----------------
  const handleConfirm = () => {
    if (confirming) return;
    setConfirming(true);
    if (reducedMotion) {
      onSelectChambers(chamberCount);
      return;
    }

    const bottom = bottomRef.current;
    if (bottom) {
      gsap.to(bottom, { opacity: 0, y: 18, filter: 'blur(8px)', duration: 0.45, ease: 'power2.in' });
    }

    const exitTl = gsap.timeline();
    exitTl.to(stateRef.current, {
      energyBoost: 1,
      duration: 0.35,
      ease: 'power2.out',
    }, 0);
    // Start the expanding rainbow wave & outward particle blast from the lotus core
    exitTl.to(stateRef.current, {
      exitProgress: 0.72,
      duration: 0.85,
      ease: 'power2.in',
      onComplete: () => {
        // Mount Vault underneath the peak rainbow energy wave so both scenes flow as one!
        onSelectChambers(chamberCount);
      },
    }, 0.12);
    // Keep expanding smoothly while Vault's melting face portal opens on top
    exitTl.to(stateRef.current, {
      exitProgress: 1.0,
      duration: 0.7,
      ease: 'power2.out',
    }, 0.97);
  };

  return (
    <div className="cosmic-shell" aria-label={`Cosmic lotus chambers for ${selectedYear}`}>
      {fallbackMode ? (
        <div className="cosmic-fallback-bg" aria-hidden="true">
          <img
            src={LOTUS_FALLBACK_SRC}
            srcSet={`${LOTUS_2K_SRC} 1600w, ${LOTUS_4K_SRC} 2400w`}
            sizes="100vw"
            alt=""
            className="cosmic-fallback-img"
            style={{ imageRendering: 'auto' }}
          />
        </div>
      ) : (
        <canvas ref={canvasRef} className="cosmic-webgl-canvas" aria-hidden="true" />
      )}

      <header className="cosmic-hud">
        <button type="button" className="cosmic-ghost-btn" onClick={onBackToFire}>
          <ArrowLeft size={13} strokeWidth={1.6} aria-hidden="true" />
          Back
        </button>
        <span className="cosmic-year-tag">{selectedYear}</span>
      </header>

      <div ref={bottomRef} className="cosmic-bottom-stage">
        <h2 ref={headlineRef} className="cosmic-question">
          How many chambers do you want to store your{' '}
          <span className="cosmic-word-wishes">
            WISH<span className="kern-he">E</span>S
          </span>{' '}
          in?
        </h2>

        <div ref={selectorRef} className="chamber-selector">
          <div className="chamber-meridian" aria-label="Number of chambers">
            <span className="chamber-beam" aria-hidden="true" />

            <button
              type="button"
              className="chamber-step-btn"
              onClick={() => pulseEnergy(chamberCount - 1)}
              disabled={chamberCount <= 1 || confirming}
              aria-label="Decrease chambers"
            >
              <Minus size={14} strokeWidth={1.8} />
            </button>

            <div className="chamber-orbs">
              {CHAMBER_ORBS.map((n) => {
                const isSelected = chamberCount === n;
                const isLit = n <= chamberCount;
                return (
                  <button
                    key={n}
                    type="button"
                    className={`chamber-orb ${isSelected ? 'is-selected' : ''} ${
                      isLit ? 'is-lit' : ''
                    }`}
                    onClick={() => pulseEnergy(n)}
                    aria-pressed={isSelected}
                    aria-label={`${n} ${n === 1 ? 'chamber' : 'chambers'}`}
                    disabled={confirming}
                  >
                    <span className="orb-core">{n}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="chamber-step-btn"
              onClick={() => pulseEnergy(chamberCount + 1)}
              disabled={chamberCount >= 12 || confirming}
              aria-label="Increase chambers"
            >
              <Plus size={14} strokeWidth={1.8} />
            </button>
          </div>

          <div className="chamber-confirm-row">
            <button
              type="button"
              className="chamber-enter-btn"
              onClick={handleConfirm}
              disabled={confirming}
            >
              <span className="chamber-enter-script">enter</span>
              <ArrowRight className="chamber-enter-arrow" size={20} strokeWidth={1.4} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
