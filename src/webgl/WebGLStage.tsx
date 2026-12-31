import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { MemoryAsset } from '../data/memories';
import {
  HERO_FRAGMENT_SHADER,
  HERO_VERTEX_SHADER,
  MEMORY_FRAGMENT_SHADER,
  MEMORY_VERTEX_SHADER,
} from '../webgl/shaders';
import { TrailBuffer } from '../webgl/TrailBuffer';

export interface HeroRegistration {
  el: HTMLElement;
  asset: MemoryAsset;
  getState: () => {
    introProgress: number;
    expandProgress: number;
    fadeOut: number;
  };
}

export interface MemoryRegistration {
  id: string;
  el: HTMLElement;
  asset: MemoryAsset;
  nextAsset?: MemoryAsset;
  zOrder?: number;
  getState: () => {
    reveal: number;
    transition: number;
    zoom: number;
    parallaxY: number;
    opacity: number;
  };
}

interface WebGLStageContextValue {
  webglReady: boolean;
  setScrollVelocity: (v: number) => void;
  registerHero: (reg: HeroRegistration) => () => void;
  registerMemory: (reg: MemoryRegistration) => () => void;
  preloadAsset: (asset: MemoryAsset) => void;
}

const WebGLStageContext = createContext<WebGLStageContextValue>({
  webglReady: false,
  setScrollVelocity: () => {},
  registerHero: () => () => {},
  registerMemory: () => () => {},
  preloadAsset: () => {},
});

export const useWebGLStage = () => useContext(WebGLStageContext);

interface InternalMemoryEntry {
  reg: MemoryRegistration;
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  texLoaded: boolean;
  nextTexLoaded: boolean;
  hover: number;
  targetHover: number;
  localMouse: THREE.Vector2;
  targetLocalMouse: THREE.Vector2;
  localMouseVel: THREE.Vector2;
}

function createPlaceholderTexture(): THREE.DataTexture {
  const data = new Uint8Array([10, 10, 10, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

interface WebGLStageProviderProps {
  children: React.ReactNode;
  reducedMotion: boolean;
}

/**
 * Single unified full-viewport WebGL stage synchronized to DOM layout rects.
 *
 * Why ONE canvas instead of 15 separate canvases?
 * - Browsers strictly cap active WebGL contexts (~8-16); a single shared stage
 *   never drops contexts and maintains 60fps across desktop and mobile.
 * - Lazy-decodes textures on demand and properly disposes GPU memory on unmount.
 * - Falls back cleanly to standard <img> elements if WebGL is unavailable.
 */
export const WebGLStageProvider: React.FC<WebGLStageProviderProps> = ({
  children,
  reducedMotion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(false);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const loaderRef = useRef<THREE.TextureLoader | null>(null);
  const trailRef = useRef<TrailBuffer | null>(null);
  const placeholderTexRef = useRef<THREE.DataTexture | null>(null);
  const sharedPlaneGeoRef = useRef<THREE.PlaneGeometry | null>(null);
  const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map());
  const loadingSetRef = useRef<Set<string>>(new Set());

  const heroRef = useRef<{
    reg: HeroRegistration;
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    texLoaded: boolean;
  } | null>(null);
  const memoriesRef = useRef<Map<string, InternalMemoryEntry>>(new Map());

  const scrollVelocityRef = useRef(0);
  const smoothedVelocityRef = useRef(0);
  const mouseRef = useRef({
    targetX: 0.5,
    targetY: 0.5,
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    clientX: -9999,
    clientY: -9999,
    active: 0,
    targetActive: 0,
  });
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const ensureTexture = (
    asset: MemoryAsset,
    onLoad?: (tex: THREE.Texture) => void,
  ): THREE.Texture | null => {
    const cached = textureCacheRef.current.get(asset.src);
    if (cached) {
      onLoad?.(cached);
      return cached;
    }
    if (loadingSetRef.current.has(asset.src)) return null;
    const loader = loaderRef.current;
    if (!loader) return null;

    loadingSetRef.current.add(asset.src);
    loader.load(
      asset.src,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = false;
        textureCacheRef.current.set(asset.src, tex);
        loadingSetRef.current.delete(asset.src);

        // Bind to hero if matching
        if (heroRef.current && heroRef.current.reg.asset.src === asset.src) {
          heroRef.current.mesh.material.uniforms.uTexture.value = tex;
          heroRef.current.texLoaded = true;
          const img = tex.image as HTMLImageElement | undefined;
          if (img && img.naturalWidth && img.naturalHeight) {
            heroRef.current.mesh.material.uniforms.uTexAspect.value =
              img.naturalWidth / img.naturalHeight;
          }
        }

        // Bind to any memory planes using this asset
        memoriesRef.current.forEach((entry) => {
          const img = tex.image as HTMLImageElement | undefined;
          const aspect =
            img && img.naturalWidth && img.naturalHeight
              ? img.naturalWidth / img.naturalHeight
              : asset.aspect;
          if (entry.reg.asset.src === asset.src) {
            entry.mesh.material.uniforms.uTexture.value = tex;
            entry.mesh.material.uniforms.uTexAspect.value = aspect;
            entry.texLoaded = true;
          }
          if (entry.reg.nextAsset?.src === asset.src) {
            entry.mesh.material.uniforms.uNextTexture.value = tex;
            entry.mesh.material.uniforms.uNextTexAspect.value = aspect;
            entry.nextTexLoaded = true;
          }
        });

        onLoad?.(tex);
      },
      undefined,
      () => {
        loadingSetRef.current.delete(asset.src);
      },
    );
    return null;
  };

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
        premultipliedAlpha: false,
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const isMobile = window.innerWidth < 768;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const camera = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, -100, 100);
    camera.position.z = 10;

    const loader = new THREE.TextureLoader();
    const trail = new TrailBuffer(128);
    const placeholder = createPlaceholderTexture();
    const sharedGeo = new THREE.PlaneGeometry(1, 1, 16, 16);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    loaderRef.current = loader;
    trailRef.current = trail;
    placeholderTexRef.current = placeholder;
    sharedPlaneGeoRef.current = sharedGeo;
    setWebglReady(true);

    const handleResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      const mob = nw < 768;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mob ? 1.5 : 2));
      renderer.setSize(nw, nh, false);
      camera.left = -nw / 2;
      camera.right = nw / 2;
      camera.top = nh / 2;
      camera.bottom = -nh / 2;
      camera.updateProjectionMatrix();
    };

    const handlePointerMove = (e: PointerEvent) => {
      const m = mouseRef.current;
      const nx = e.clientX / Math.max(1, window.innerWidth);
      const ny = e.clientY / Math.max(1, window.innerHeight);
      const prevX = m.targetX;
      const prevY = m.targetY;
      m.targetX = nx;
      m.targetY = ny;
      m.clientX = e.clientX;
      m.clientY = e.clientY;
      m.targetActive = 1;

      const vx = nx - prevX;
      const vy = ny - prevY;
      if (!reducedMotionRef.current && Math.hypot(vx, vy) > 0.0008) {
        trail.addPoint(nx, ny, vx, vy);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (reducedMotionRef.current) return;
      const nx = e.clientX / Math.max(1, window.innerWidth);
      const ny = e.clientY / Math.max(1, window.innerHeight);
      mouseRef.current.targetX = nx;
      mouseRef.current.targetY = ny;
      mouseRef.current.clientX = e.clientX;
      mouseRef.current.clientY = e.clientY;
      mouseRef.current.targetActive = 1;
      trail.addPulse(nx, ny);
    };

    const handlePointerLeave = () => {
      mouseRef.current.targetActive = 0;
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    let rafId = 0;
    const clock = new THREE.Clock();

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const reduced = reducedMotionRef.current ? 1.0 : 0.0;

      // Smooth cursor state
      const m = mouseRef.current;
      const prevMx = m.x;
      const prevMy = m.y;
      const ease = 1 - Math.exp(-dt * 8.5);
      m.x += (m.targetX - m.x) * ease;
      m.y += (m.targetY - m.y) * ease;
      m.vx = THREE.MathUtils.lerp(m.vx, (m.x - prevMx) / Math.max(dt, 0.008) * 0.016, 0.25);
      m.vy = THREE.MathUtils.lerp(m.vy, (m.y - prevMy) / Math.max(dt, 0.008) * 0.016, 0.25);
      m.active += (m.targetActive - m.active) * (1 - Math.exp(-dt * 4.5));

      // Smooth scroll velocity
      smoothedVelocityRef.current = THREE.MathUtils.lerp(
        smoothedVelocityRef.current,
        scrollVelocityRef.current,
        0.14,
      );
      scrollVelocityRef.current *= 0.86;

      // Update trail buffer
      if (!reducedMotionRef.current) {
        trail.update();
      }

      // Sync Hero mesh
      if (heroRef.current) {
        const h = heroRef.current;
        const rect = h.reg.el.getBoundingClientRect();
        const state = h.reg.getState();
        const visible = h.texLoaded && state.fadeOut < 0.995 && rect.bottom > -40 && rect.top < vh + 40;
        h.mesh.visible = visible;

        if (visible) {
          h.mesh.scale.set(Math.max(1, rect.width), Math.max(1, rect.height), 1);
          h.mesh.position.set(
            rect.left + rect.width * 0.5 - vw * 0.5,
            -(rect.top + rect.height * 0.5 - vh * 0.5),
            20,
          );
          const u = h.mesh.material.uniforms;
          u.uTime.value = elapsed;
          u.uIntroProgress.value = state.introProgress;
          u.uExpandProgress.value = state.expandProgress;
          u.uFadeOut.value = state.fadeOut;
          u.uPlaneAspect.value = rect.width / Math.max(1, rect.height);
          u.uMouse.value.set(m.x, 1.0 - m.y);
          u.uMouseVel.value.set(m.vx, -m.vy);
          u.uMouseActive.value = m.active;
          u.uReducedMotion.value = reduced;
        }
      }

      // Sync Memory meshes
      memoriesRef.current.forEach((entry) => {
        const rect = entry.reg.el.getBoundingClientRect();
        const nearViewport = rect.bottom > -vh * 0.9 && rect.top < vh * 1.9;
        if (nearViewport && !entry.texLoaded) {
          ensureTexture(entry.reg.asset);
        }
        if (nearViewport && entry.reg.nextAsset && !entry.nextTexLoaded) {
          ensureTexture(entry.reg.nextAsset);
        }

        const state = entry.reg.getState();
        const onScreen =
          entry.texLoaded &&
          rect.bottom > -120 &&
          rect.top < vh + 120 &&
          state.reveal > 0.004 &&
          state.opacity > 0.004;

        entry.mesh.visible = onScreen;
        if (!onScreen) return;

        // Hover tracking in local plane coordinates
        const inside =
          m.clientX >= rect.left - 30 &&
          m.clientX <= rect.right + 30 &&
          m.clientY >= rect.top - 30 &&
          m.clientY <= rect.bottom + 30;
        entry.targetHover = inside && m.targetActive > 0.1 ? 1 : 0;
        if (inside) {
          entry.targetLocalMouse.set(
            THREE.MathUtils.clamp((m.clientX - rect.left) / Math.max(1, rect.width), 0, 1),
            THREE.MathUtils.clamp(1 - (m.clientY - rect.top) / Math.max(1, rect.height), 0, 1),
          );
        }
        const prevLx = entry.localMouse.x;
        const prevLy = entry.localMouse.y;
        entry.localMouse.lerp(entry.targetLocalMouse, 0.16);
        entry.localMouseVel.set(
          THREE.MathUtils.lerp(entry.localMouseVel.x, entry.localMouse.x - prevLx, 0.35),
          THREE.MathUtils.lerp(entry.localMouseVel.y, entry.localMouse.y - prevLy, 0.35),
        );
        entry.hover = THREE.MathUtils.lerp(entry.hover, entry.targetHover, 0.09);

        entry.mesh.scale.set(Math.max(1, rect.width), Math.max(1, rect.height), 1);
        entry.mesh.position.set(
          rect.left + rect.width * 0.5 - vw * 0.5,
          -(rect.top + rect.height * 0.5 - vh * 0.5),
          entry.reg.zOrder ?? 1,
        );

        const u = entry.mesh.material.uniforms;
        u.uTime.value = elapsed;
        u.uReveal.value = state.reveal;
        u.uTransition.value = state.transition;
        u.uPlaneAspect.value = rect.width / Math.max(1, rect.height);
        u.uMouse.value.copy(entry.localMouse);
        u.uMouseVel.value.copy(entry.localMouseVel);
        u.uHover.value = entry.hover;
        u.uVelocity.value = smoothedVelocityRef.current;
        u.uReducedMotion.value = reduced;
        u.uZoom.value = state.zoom;
        u.uParallaxY.value = state.parallaxY;
        u.uOpacity.value = state.opacity;
      });

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerleave', handlePointerLeave);

      if (heroRef.current) {
        scene.remove(heroRef.current.mesh);
        heroRef.current.mesh.material.dispose();
        heroRef.current = null;
      }
      memoriesRef.current.forEach((entry) => {
        scene.remove(entry.mesh);
        entry.mesh.material.dispose();
      });
      memoriesRef.current.clear();

      textureCacheRef.current.forEach((tex) => tex.dispose());
      textureCacheRef.current.clear();
      placeholder.dispose();
      trail.dispose();
      sharedGeo.dispose();
      renderer.dispose();

      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      loaderRef.current = null;
      trailRef.current = null;
      placeholderTexRef.current = null;
      sharedPlaneGeoRef.current = null;
    };
  }, []);

  const contextValue = React.useMemo<WebGLStageContextValue>(
    () => ({
      webglReady,
      setScrollVelocity: (v: number) => {
        scrollVelocityRef.current = v;
      },
      preloadAsset: (asset: MemoryAsset) => {
        ensureTexture(asset);
      },
      registerHero: (reg: HeroRegistration) => {
        const scene = sceneRef.current;
        const geo = sharedPlaneGeoRef.current;
        const placeholder = placeholderTexRef.current;
        const trail = trailRef.current;
        if (!scene || !geo || !placeholder || !trail) return () => {};

        const inset = reg.asset.uvInset ?? [0, 0, 0, 0];
        const focal = reg.asset.focal ?? [0.5, 0.5];

        const material = new THREE.ShaderMaterial({
          vertexShader: HERO_VERTEX_SHADER,
          fragmentShader: HERO_FRAGMENT_SHADER,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          uniforms: {
            uTexture: { value: placeholder },
            uTrail: { value: trail.texture },
            uTime: { value: 0 },
            uIntroProgress: { value: 0 },
            uExpandProgress: { value: 0 },
            uFadeOut: { value: 0 },
            uPlaneAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
            uTexAspect: { value: reg.asset.aspect },
            uFocal: { value: new THREE.Vector2(focal[0], focal[1]) },
            uInset: { value: new THREE.Vector4(inset[0], inset[1], inset[2], inset[3]) },
            uMouse: { value: new THREE.Vector2(0.5, 0.5) },
            uMouseVel: { value: new THREE.Vector2(0, 0) },
            uMouseActive: { value: 0 },
            uReducedMotion: { value: reducedMotionRef.current ? 1 : 0 },
            uSeed: { value: reg.asset.seed },
            uBgColor: { value: new THREE.Color('#FFFFFF') },
          },
        });

        const mesh = new THREE.Mesh(geo, material);
        mesh.renderOrder = 20;
        mesh.visible = false;
        scene.add(mesh);

        heroRef.current = { reg, mesh, texLoaded: false };
        ensureTexture(reg.asset);

        return () => {
          scene.remove(mesh);
          material.dispose();
          if (heroRef.current?.mesh === mesh) {
            heroRef.current = null;
          }
        };
      },
      registerMemory: (reg: MemoryRegistration) => {
        const scene = sceneRef.current;
        const geo = sharedPlaneGeoRef.current;
        const placeholder = placeholderTexRef.current;
        if (!scene || !geo || !placeholder) return () => {};

        const inset = reg.asset.uvInset ?? [0, 0, 0, 0];
        const focal = reg.asset.focal ?? [0.5, 0.5];
        const nextInset = reg.nextAsset?.uvInset ?? [0, 0, 0, 0];
        const nextFocal = reg.nextAsset?.focal ?? [0.5, 0.5];

        const material = new THREE.ShaderMaterial({
          vertexShader: MEMORY_VERTEX_SHADER,
          fragmentShader: MEMORY_FRAGMENT_SHADER,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          uniforms: {
            uTexture: { value: placeholder },
            uNextTexture: { value: placeholder },
            uHasNext: { value: reg.nextAsset ? 1 : 0 },
            uTime: { value: 0 },
            uReveal: { value: 0 },
            uTransition: { value: 0 },
            uPlaneAspect: { value: reg.asset.aspect },
            uTexAspect: { value: reg.asset.aspect },
            uNextTexAspect: { value: reg.nextAsset?.aspect ?? reg.asset.aspect },
            uFocal: { value: new THREE.Vector2(focal[0], focal[1]) },
            uNextFocal: { value: new THREE.Vector2(nextFocal[0], nextFocal[1]) },
            uInset: { value: new THREE.Vector4(inset[0], inset[1], inset[2], inset[3]) },
            uNextInset: {
              value: new THREE.Vector4(nextInset[0], nextInset[1], nextInset[2], nextInset[3]),
            },
            uMouse: { value: new THREE.Vector2(0.5, 0.5) },
            uMouseVel: { value: new THREE.Vector2(0, 0) },
            uHover: { value: 0 },
            uVelocity: { value: 0 },
            uSeed: { value: reg.asset.seed },
            uReducedMotion: { value: reducedMotionRef.current ? 1 : 0 },
            uZoom: { value: 1 },
            uParallaxY: { value: 0 },
            uOpacity: { value: 1 },
          },
        });

        const mesh = new THREE.Mesh(geo, material);
        mesh.renderOrder = reg.zOrder ?? 1;
        mesh.visible = false;
        scene.add(mesh);

        const entry: InternalMemoryEntry = {
          reg,
          mesh,
          texLoaded: false,
          nextTexLoaded: !reg.nextAsset,
          hover: 0,
          targetHover: 0,
          localMouse: new THREE.Vector2(0.5, 0.5),
          targetLocalMouse: new THREE.Vector2(0.5, 0.5),
          localMouseVel: new THREE.Vector2(0, 0),
        };

        memoriesRef.current.set(reg.id, entry);

        // Bind immediately if already cached
        const cached = textureCacheRef.current.get(reg.asset.src);
        if (cached) {
          material.uniforms.uTexture.value = cached;
          entry.texLoaded = true;
        }
        if (reg.nextAsset) {
          const nextCached = textureCacheRef.current.get(reg.nextAsset.src);
          if (nextCached) {
            material.uniforms.uNextTexture.value = nextCached;
            entry.nextTexLoaded = true;
          }
        }

        return () => {
          scene.remove(mesh);
          material.dispose();
          memoriesRef.current.delete(reg.id);
        };
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [webglReady],
  );

  return (
    <WebGLStageContext.Provider value={contextValue}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="webgl-stage-canvas"
      />
      {children}
    </WebGLStageContext.Provider>
  );
};
