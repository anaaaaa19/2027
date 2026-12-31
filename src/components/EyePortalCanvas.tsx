import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  EYE_PARTICLES_FRAGMENT_SHADER,
  EYE_PARTICLES_VERTEX_SHADER,
  EYE_PORTAL_FRAGMENT_SHADER,
  EYE_PORTAL_VERTEX_SHADER,
} from '../webgl/eyePortalShaders';

const EYE_PORTAL_WEBP = '/assets/eye-portal/eye-portal-2k.webp';
const EYE_PORTAL_JPG = '/assets/eye-portal/eye-portal.jpg';

export interface EyePortalTimelineState {
  reveal: number;       // 0 -> 1 emergence from the vault
  dive: number;         // 0 -> 1 medium-speed portal journey straight into the pupil
  calendarMode: number; // 0 -> 1 serene living backdrop behind the calendar
  diaryFocus: number;   // 0 -> 1 extra calm contrast dim while reading/writing
  pulse: number;        // momentary glow pulse on month/date interaction
}

interface EyePortalCanvasProps {
  stateRef: React.MutableRefObject<EyePortalTimelineState>;
  reducedMotion: boolean;
}

export const EyePortalCanvas: React.FC<EyePortalCanvasProps> = ({ stateRef, reducedMotion }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);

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
      setFallback(true);
      return;
    }

    const isMobile = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    //Placeholder texture before image finishes decoding
    const phData = new Uint8Array([16, 20, 96, 255]);
    const phTex = new THREE.DataTexture(phData, 1, 1, THREE.RGBAFormat);
    phTex.needsUpdate = true;

    const planeGeo = new THREE.PlaneGeometry(2, 2);
    const eyeMat = new THREE.ShaderMaterial({
      vertexShader: EYE_PORTAL_VERTEX_SHADER,
      fragmentShader: EYE_PORTAL_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: phTex },
        uTime: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uTexAspect: { value: 1299 / 2097 },
        uReveal: { value: stateRef.current.reveal },
        uDive: { value: stateRef.current.dive },
        uCalendarMode: { value: stateRef.current.calendarMode },
        uDiaryFocus: { value: stateRef.current.diaryFocus },
        uPulse: { value: stateRef.current.pulse },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    scene.add(new THREE.Mesh(planeGeo, eyeMat));

    // Luminous floating psychedelic particles rushing past during the portal dive
    const count = isMobile ? 90 : 180;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#47a3ff'),
      new THREE.Color('#ff55b8'),
      new THREE.Color('#ffd93b'),
      new THREE.Color('#b66bff'),
      new THREE.Color('#66f7ff'),
    ];
    for (let i = 0; i < count; i++) {
      // Keep core clear around the exact pupil ring
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.08 + Math.random() * 0.92;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = Math.sin(angle) * radius;
      positions[i * 3 + 2] = Math.random();
      scales[i] = 2.8 + Math.random() * 6.5;
      phases[i] = Math.random() * Math.PI * 2;
      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ptGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    ptGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    ptGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const ptMat = new THREE.ShaderMaterial({
      vertexShader: EYE_PARTICLES_VERTEX_SHADER,
      fragmentShader: EYE_PARTICLES_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uDive: { value: stateRef.current.dive },
        uCalendarMode: { value: stateRef.current.calendarMode },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
      },
    });
    scene.add(new THREE.Points(ptGeo, ptMat));

    // Load exact uploaded eye artwork (WebP 2K first, crisp JPEG fallback)
    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const applyTexture = (tex: THREE.Texture) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(8, maxAniso);
      tex.generateMipmaps = true;
      loadedTex = tex;
      eyeMat.uniforms.uTexture.value = tex;
      const img = tex.image as HTMLImageElement | undefined;
      if (img && img.naturalWidth && img.naturalHeight) {
        eyeMat.uniforms.uTexAspect.value = img.naturalWidth / img.naturalHeight;
      }
    };

    loader.load(EYE_PORTAL_WEBP, applyTexture, undefined, () => {
      loader.load(EYE_PORTAL_JPG, applyTexture);
    });

    const mouse = { tx: 0.5, ty: 0.5, x: 0.5, y: 0.5 };
    const onPointerMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / Math.max(1, window.innerWidth);
      mouse.ty = 1 - e.clientY / Math.max(1, window.innerHeight);
    };
    const onResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      const ndpr = Math.min(window.devicePixelRatio || 1, nw < 768 ? 1.75 : 2);
      renderer.setPixelRatio(ndpr);
      renderer.setSize(nw, nh, false);
      eyeMat.uniforms.uAspect.value = nw / Math.max(1, nh);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let rafId = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      clock.getDelta();
      const elapsed = clock.elapsedTime;
      const st = stateRef.current;

      mouse.x = THREE.MathUtils.lerp(mouse.x, mouse.tx, 0.055);
      mouse.y = THREE.MathUtils.lerp(mouse.y, mouse.ty, 0.055);

      eyeMat.uniforms.uTime.value = elapsed;
      eyeMat.uniforms.uReveal.value = st.reveal;
      eyeMat.uniforms.uDive.value = st.dive;
      eyeMat.uniforms.uCalendarMode.value = st.calendarMode;
      eyeMat.uniforms.uDiaryFocus.value = st.diaryFocus;
      eyeMat.uniforms.uPulse.value = st.pulse;
      eyeMat.uniforms.uReducedMotion.value = reducedRef.current ? 1 : 0;
      eyeMat.uniforms.uMouse.value.set(mouse.x, mouse.y);

      ptMat.uniforms.uTime.value = elapsed;
      ptMat.uniforms.uDive.value = st.dive;
      ptMat.uniforms.uCalendarMode.value = st.calendarMode;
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
      planeGeo.dispose();
      eyeMat.dispose();
      ptGeo.dispose();
      ptMat.dispose();
      renderer.dispose();
    };
  }, [stateRef]);

  if (fallback) {
    return (
      <div className="ep-fallback-bg" aria-hidden="true">
        <img src={EYE_PORTAL_JPG} alt="" className="ep-fallback-img" />
      </div>
    );
  }

  return <canvas ref={canvasRef} className="ep-webgl-canvas" aria-hidden="true" />;
};
