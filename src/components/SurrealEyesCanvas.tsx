import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EYES_FRAGMENT_SHADER, EYES_VERTEX_SHADER } from '../webgl/eyeShaders';

export interface EyesTimelineState {
  /** 0 -> 1 organic molten dissolve reveal transitioning from Scene 2 into Scene 3 */
  reveal: number;
  /** 0 -> 1 gentle atmospheric darkening behind Scene 4 year-selection typography */
  dimForText: number;
  /** 0 -> 1 momentary hypnotic pulse burst when user confirms a year */
  pulseBoost: number;
}

interface SurrealEyesCanvasProps {
  active: boolean;
  stateRef: React.MutableRefObject<EyesTimelineState>;
  reducedMotion: boolean;
}

const EYES_SRC = '/assets/eyes/surreal-eyes.jpg';

/**
 * Dedicated full-screen WebGL stage for Scene 3 & Scene 4 using the user's
 * exact uploaded surreal three-eye photograph (`surreal-eyes.jpg`).
 *
 * Runs continuously in the background throughout the entire Year Selection scene
 * with independent eye rolling, dripping liquid curtains, fluid ripples, and
 * pulsating amber/crimson highlights.
 */
export const SurrealEyesCanvas: React.FC<SurrealEyesCanvasProps> = ({
  active,
  stateRef,
  reducedMotion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallbackMode, setFallbackMode] = useState(false);

  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  useEffect(() => {
    if (!active) return;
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
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const phData = new Uint8Array([42, 6, 4, 255]);
    const placeholderTex = new THREE.DataTexture(phData, 1, 1, THREE.RGBAFormat);
    placeholderTex.needsUpdate = true;

    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: EYES_VERTEX_SHADER,
      fragmentShader: EYES_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: placeholderTex },
        uTime: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uTexAspect: { value: 563 / 1047 },
        uReveal: { value: 0 },
        uPulseBoost: { value: 0 },
        uDimForText: { value: 0 },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);

    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.load(EYES_SRC, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      loadedTex = tex;
      mat.uniforms.uTexture.value = tex;

      const img = tex.image as HTMLImageElement | undefined;
      if (img && img.naturalWidth && img.naturalHeight) {
        mat.uniforms.uTexAspect.value = img.naturalWidth / img.naturalHeight;
      }
    });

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
      mat.uniforms.uAspect.value = nw / Math.max(1, nh);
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

      const u = mat.uniforms;
      u.uTime.value = elapsed;
      u.uReveal.value = st.reveal;
      u.uDimForText.value = st.dimForText;
      u.uPulseBoost.value = st.pulseBoost;
      u.uReducedMotion.value = reducedRef.current ? 1 : 0;
      u.uMouse.value.set(mouse.x, mouse.y);

      renderer.clear();
      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      loadedTex?.dispose();
      placeholderTex.dispose();
      geo.dispose();
      mat.dispose();
      renderer.dispose();
    };
  }, [active, stateRef]);

  if (!active) return null;

  if (fallbackMode) {
    return (
      <div className="eyes-fallback-bg" aria-hidden="true">
        <img src={EYES_SRC} alt="" className="eyes-fallback-img" />
      </div>
    );
  }

  return <canvas ref={canvasRef} className="eyes-webgl-canvas" aria-hidden="true" />;
};
