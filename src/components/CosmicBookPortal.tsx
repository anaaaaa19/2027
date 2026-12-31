import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import {
  PORTAL_DOOR_FRAGMENT_SHADER,
  PORTAL_DOOR_VERTEX_SHADER,
  PORTAL_DUST_FRAGMENT_SHADER,
  PORTAL_DUST_VERTEX_SHADER,
} from '../webgl/cosmicBookPortalShaders';

export interface BookPortalUniformState {
  enterFade: number;
  doorReveal: number;
  cameraGlide: number;
  gather: number;
  burst: number;
  titleGlow: number;
  tunnelBlend: number;
  tunnelTravel: number;
  tunnelWiden: number;
  bookMode: number;
  // Synchronized physical diary emergence driven by the EXACT SAME timeline!
  bookVisibility: number; // 0 -> 1 fades tiny distant book into vanishing point
  bookApproach: number;   // 0 -> 1 moves closed book from deep vanishing point to viewer
  coverOpen: number;      // 0 -> 1 swings front hardcover open smoothly into two pages
  hudFade: number;        // 0 -> 1 gently reveals borderless lowercase controls once open
}

interface CosmicBookPortalProps {
  phase: 'portal' | 'book';
  reducedMotion: boolean;
  timelineStateRef: React.MutableRefObject<BookPortalUniformState>;
  onPortalComplete: () => void;
}

const PORTAL_TITLE = 'VIEW YOUR DIARY';
const PORTAL_WEBP = '/assets/cosmic-book/cosmic-portal-2k.webp';
const PORTAL_JPG = '/assets/cosmic-book/cosmic-portal.jpg';

/**
 * Unified WebGL Cosmic Portal + Infinite Tunnel + Single Continuous Timeline
 * driving BOTH the WebGL tunnel AND the 3D emerging/opening physical diary book!
 */
export const CosmicBookPortal: React.FC<CosmicBookPortalProps> = ({
  phase,
  reducedMotion,
  timelineStateRef,
  onPortalComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const titleHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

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
      if (phase === 'portal') onPortalComplete();
      return;
    }

    const isMobile = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 2 : 2.25);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const phData = new Uint8Array([16, 9, 31, 255]);
    const phTex = new THREE.DataTexture(phData, 1, 1, THREE.RGBAFormat);
    phTex.needsUpdate = true;

    const st0 = timelineStateRef.current;
    const doorGeo = new THREE.PlaneGeometry(2, 2);
    const doorMat = new THREE.ShaderMaterial({
      vertexShader: PORTAL_DOOR_VERTEX_SHADER,
      fragmentShader: PORTAL_DOOR_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: phTex },
        uTexelSize: { value: new THREE.Vector2(1 / 1600, 1 / 2000) },
        uTime: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uTexAspect: { value: 736 / 920 },
        uEnterFade: { value: st0.enterFade },
        uDoorReveal: { value: st0.doorReveal },
        uCameraGlide: { value: st0.cameraGlide },
        uGather: { value: st0.gather },
        uBurst: { value: st0.burst },
        uTitleGlow: { value: st0.titleGlow },
        uTunnelBlend: { value: st0.tunnelBlend },
        uTunnelTravel: { value: st0.tunnelTravel },
        uTunnelWiden: { value: st0.tunnelWiden },
        uBookMode: { value: st0.bookMode },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    scene.add(new THREE.Mesh(doorGeo, doorMat));

    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    const maxAniso = Math.min(12, renderer.capabilities.getMaxAnisotropy());
    const applyTex = (tex: THREE.Texture) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.generateMipmaps = true;
      loadedTex = tex;
      doorMat.uniforms.uTexture.value = tex;
      const img = tex.image as HTMLImageElement | undefined;
      if (img && img.naturalWidth && img.naturalHeight) {
        doorMat.uniforms.uTexAspect.value = img.naturalWidth / img.naturalHeight;
        doorMat.uniforms.uTexelSize.value.set(1 / img.naturalWidth, 1 / img.naturalHeight);
      }
    };
    loader.load(PORTAL_WEBP, applyTex, undefined, () => {
      loader.load(PORTAL_JPG, applyTex);
    });

    // Dual GPU particle system: orbiting dust + title burst sparks
    const count = isMobile ? 150 : 300;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);
    const kinds = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#C8A9FF'),
      new THREE.Color('#762CFF'),
      new THREE.Color('#F02BD8'),
      new THREE.Color('#54E8FF'),
      new THREE.Color('#F2E9DD'),
    ];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const isBurst = i % 3 === 0 ? 1 : 0;
      kinds[i] = isBurst;
      const rad = isBurst ? 0.05 + Math.random() * 0.2 : 0.1 + Math.random() * 1.05;
      positions[i * 3] = Math.cos(ang) * rad;
      positions[i * 3 + 1] = Math.sin(ang) * rad;
      positions[i * 3 + 2] = Math.random();
      scales[i] = isBurst ? 3.0 + Math.random() * 6.0 : 2.2 + Math.random() * 5.0;
      phases[i] = Math.random();
      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ptGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    ptGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    ptGeo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    ptGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const ptMat = new THREE.ShaderMaterial({
      vertexShader: PORTAL_DUST_VERTEX_SHADER,
      fragmentShader: PORTAL_DUST_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uBurst: { value: st0.burst },
        uTunnelBlend: { value: st0.tunnelBlend },
        uBookMode: { value: st0.bookMode },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
      },
    });
    scene.add(new THREE.Points(ptGeo, ptMat));

    const mouse = { tx: 0.5, ty: 0.5, x: 0.5, y: 0.5 };
    const onPointerMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / Math.max(1, window.innerWidth);
      mouse.ty = 1 - e.clientY / Math.max(1, window.innerHeight);
    };
    const onResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      const ndpr = Math.min(window.devicePixelRatio || 1, nw < 768 ? 2 : 2.25);
      renderer.setPixelRatio(ndpr);
      renderer.setSize(nw, nh, false);
      doorMat.uniforms.uAspect.value = nw / Math.max(1, nh);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let rafId = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      clock.getDelta();
      const elapsed = clock.elapsedTime;
      const st = timelineStateRef.current;

      mouse.x = THREE.MathUtils.lerp(mouse.x, mouse.tx, 0.055);
      mouse.y = THREE.MathUtils.lerp(mouse.y, mouse.ty, 0.055);

      const u = doorMat.uniforms;
      u.uTime.value = elapsed;
      u.uEnterFade.value = st.enterFade;
      u.uDoorReveal.value = st.doorReveal;
      u.uCameraGlide.value = st.cameraGlide;
      u.uGather.value = st.gather;
      u.uBurst.value = st.burst;
      u.uTitleGlow.value = st.titleGlow;
      u.uTunnelBlend.value = st.tunnelBlend;
      u.uTunnelTravel.value = st.tunnelTravel;
      u.uTunnelWiden.value = st.tunnelWiden;
      u.uBookMode.value = st.bookMode;
      u.uReducedMotion.value = reducedRef.current ? 1 : 0;
      u.uMouse.value.set(mouse.x, mouse.y);

      ptMat.uniforms.uTime.value = elapsed;
      ptMat.uniforms.uBurst.value = st.burst;
      ptMat.uniforms.uTunnelBlend.value = st.tunnelBlend;
      ptMat.uniforms.uBookMode.value = st.bookMode;
      ptMat.uniforms.uReducedMotion.value = reducedRef.current ? 1 : 0;

      renderer.clear();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      loadedTex?.dispose();
      phTex.dispose();
      doorGeo.dispose();
      doorMat.dispose();
      ptGeo.dispose();
      ptMat.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ONE continuous synchronized timeline:
  // Portal -> Title Burst -> Infinite Tunnel (with tiny closed diary visible at vanishing point!)
  // -> Diary glides forward in 3D perspective -> Physical front cover swings open -> Controls appear!
  useEffect(() => {
    const st = timelineStateRef.current;

    if (phase !== 'portal') {
      st.enterFade = 1;
      st.doorReveal = 1;
      st.cameraGlide = 1;
      st.gather = 0;
      st.burst = 0;
      st.titleGlow = 0;
      st.tunnelBlend = 1;
      st.tunnelWiden = 1;
      st.bookMode = 1;
      st.bookVisibility = 1;
      st.bookApproach = 1;
      st.coverOpen = 1;
      st.hudFade = 1;
      return;
    }

    const titleWrap = titleWrapRef.current;
    const heading = titleHeadingRef.current;

    if (reducedMotion) {
      st.enterFade = 1;
      st.doorReveal = 1;
      st.cameraGlide = 0;
      st.tunnelBlend = 1;
      st.tunnelWiden = 1;
      st.bookMode = 1;
      st.bookVisibility = 1;
      st.bookApproach = 1;
      st.coverOpen = 1;
      st.hudFade = 1;
      const t = window.setTimeout(() => onPortalComplete(), 200);
      return () => window.clearTimeout(t);
    }

    st.enterFade = 0;
    st.doorReveal = 0;
    st.cameraGlide = 0;
    st.gather = 0;
    st.burst = 0;
    st.titleGlow = 0;
    st.tunnelBlend = 0;
    st.tunnelTravel = 0;
    st.tunnelWiden = 0;
    st.bookMode = 0;
    st.bookVisibility = 0;
    st.bookApproach = 0;
    st.coverOpen = 0;
    st.hudFade = 0;

    const tl = gsap.timeline();

    // 1. Sharp exact portal doorway illuminates (subtle 1.06x presence drift)
    tl.to(st, { enterFade: 1, duration: 0.72, ease: 'power2.inOut' }, 0);
    tl.to(st, { doorReveal: 1, duration: 1.05, ease: 'power2.out' }, 0.15);
    tl.to(st, { cameraGlide: 1, duration: 5.0, ease: 'sine.inOut' }, 0.2);

    // 2. Energy gathers inward toward center
    tl.to(st, { gather: 1, duration: 0.92, ease: 'power2.in' }, 0.95);

    // 3. Radial burst erupts behind VIEW YOUR DIARY
    tl.to(st, { burst: 1, duration: 1.1, ease: 'power3.out' }, 1.82);
    tl.to(st, { titleGlow: 1, duration: 0.65, ease: 'power2.out' }, 1.85);

    // 4. Explosive staggered Cinzel title reveal, RGB split & sweep
    if (titleWrap && heading) {
      const chars = titleWrap.querySelectorAll<HTMLSpanElement>('[data-portal-char]');
      gsap.set(titleWrap, { opacity: 1 });
      gsap.set(heading, { '--ca': '0px', '--sweep': '-130%' });
      gsap.set(chars, {
        opacity: 0,
        scale: 1.5,
        y: (i: number) => (i % 2 === 0 ? -22 : 22),
        filter: 'blur(14px)',
      });
      tl.to(
        chars,
        {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: 'blur(0px)',
          duration: 0.74,
          stagger: { amount: 0.42, from: 'center' },
          ease: 'expo.out',
          clearProps: 'filter',
        },
        1.88,
      );
      tl.fromTo(heading, { '--ca': '7px' }, { '--ca': '0px', duration: 0.7, ease: 'power3.out' }, 2.12);
      tl.fromTo(titleWrap, { x: -4 }, { x: 0, duration: 0.34, ease: 'elastic.out(1.4, 0.25)' }, 2.12);
      tl.fromTo(titleWrap, { '--sweep': '-130%' }, { '--sweep': '140%', duration: 1.2, ease: 'power2.inOut' }, 2.95);
      tl.to(
        titleWrap,
        { opacity: 0, scale: 1.06, filter: 'blur(12px)', duration: 1.25, ease: 'sine.inOut' },
        4.55,
      );
    }

    // 5. Infinite cosmic tunnel unfolds smoothly around the vanishing point
    tl.to(st, { gather: 0, burst: 0.2, titleGlow: 0, duration: 1.0, ease: 'sine.out' }, 4.5);
    tl.to(st, { tunnelBlend: 1, duration: 2.15, ease: 'sine.inOut' }, 4.6);

    // 6. TINY CLOSED DIARY appears right inside the tunnel's infinite vanishing point!
    tl.to(st, { bookVisibility: 1, duration: 1.1, ease: 'sine.out' }, 5.1);

    // 7. Continuous slow decelerating camera journey along the infinite tunnel
    tl.to(st, { tunnelTravel: 3.4, duration: 6.4, ease: 'sine.out' }, 4.6);

    // 8. Diary physically glides forward from tiny vanishing point -> full viewing scale!
    tl.to(st, { bookApproach: 1, duration: 4.55, ease: 'power2.inOut' }, 5.25);

    // 9. Tunnel's glowing rings widen around the approaching diary into the surrounding cosmos
    tl.to(st, { tunnelWiden: 1, duration: 3.4, ease: 'sine.inOut' }, 7.0);
    tl.to(st, { bookMode: 1, duration: 2.6, ease: 'sine.inOut' }, 8.6);

    // 10. CLOSED BOOK physically swings its front cover open, revealing both pages!
    tl.to(st, { coverOpen: 1, duration: 1.75, ease: 'power3.inOut' }, 9.2);

    // 11. Subtle borderless lowercase controls fade gently into place & hand off interactively
    tl.to(st, { hudFade: 1, duration: 0.85, ease: 'sine.out' }, 10.45);
    tl.call(
      () => {
        onPortalComplete();
      },
      [],
      11.0,
    );

    return () => {
      tl.kill();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, reducedMotion]);

  return (
    <>
      <canvas ref={canvasRef} className="cb-portal-canvas" aria-hidden="true" />
      {phase === 'portal' && (
        <div className="cb-portal-title-layer" aria-live="polite">
          <div ref={titleWrapRef} className="cb-portal-title-wrap">
            <h1
              ref={titleHeadingRef}
              className="cb-portal-title"
              data-text={PORTAL_TITLE}
              aria-label={PORTAL_TITLE}
            >
              {PORTAL_TITLE.split('').map((ch, idx) => (
                <span
                  key={`${ch}-${idx}`}
                  data-portal-char
                  className={ch === ' ' ? 'cb-portal-space' : 'cb-portal-char'}
                  aria-hidden="true"
                >
                  {ch === ' ' ? '\u00A0' : ch}
                </span>
              ))}
            </h1>
          </div>
        </div>
      )}
    </>
  );
};
