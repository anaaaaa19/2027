import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MEMORIES, type MemoryAsset } from '../data/memories';
import {
  PORTAL_FRAGMENT_SHADER,
  PORTAL_VERTEX_SHADER,
  TILE_FRAGMENT_SHADER,
  TILE_VERTEX_SHADER,
} from '../webgl/portalShaders';
import { TrailBuffer } from '../webgl/TrailBuffer';

export interface PortalTimelineState {
  /** 0 -> 1 blooming organic liquid reveal on mount */
  introProgress: number;
  /** 0 -> 1 white foreground portal expanding edge-to-edge on scroll */
  expandProgress: number;
  /** 0 -> 1 3D chamber depth separation & camera glide */
  chamberProgress: number;
  /** 0 -> 1 gentle closing fade to pure #000000 */
  resolutionFade: number;
}

interface LiquidPortalCanvasProps {
  stateRef: React.MutableRefObject<PortalTimelineState>;
  reducedMotion: boolean;
  onLoadProgress: (progress: number) => void;
  onReady: () => void;
}

interface TileItem {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  asset: MemoryAsset;
  col: number;
  colSpeed: number;
  baseX: number;
  baseY: number;
  tileW: number;
  tileH: number;
  wrapSpan: number;
  /** 3D chamber target pose as user pushes past the portal */
  chamberX: number;
  chamberY: number;
  chamberZ: number;
  chamberRotX: number;
  chamberRotY: number;
  chamberRotZ: number;
  chamberScale: number;
  depthDim: number;
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Two-Pass WebGL Liquid Portal Engine:
 *
 * All 15 user-supplied photographs live directly inside the organic liquid
 * opening reveal as a living, multi-column drifting mosaic — then separate
 * smoothly in 3D perspective depth as the user pushes through the portal
 * into the pure #000000 chamber.
 */
export const LiquidPortalCanvas: React.FC<LiquidPortalCanvasProps> = ({
  stateRef,
  reducedMotion,
  onLoadProgress,
  onReady,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallbackMode, setFallbackMode] = useState(false);

  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackMode(true);
      onLoadProgress(1);
      onReady();
      return;
    }

    const isMobile = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 1);

    // Offscreen render target holding the live drifting mosaic of all 15 photos
    const rtWidth = Math.max(1, Math.floor(window.innerWidth * dpr));
    const rtHeight = Math.max(1, Math.floor(window.innerHeight * dpr));
    const mosaicTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
    });

    // PASS 1 — Perspective 3D mosaic & floating memory chamber
    const mosaicScene = new THREE.Scene();
    mosaicScene.background = new THREE.Color('#050505');

    const camera = new THREE.PerspectiveCamera(
      40,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      80,
    );
    const BASE_CAM_Z = 10.5;
    camera.position.set(0, 0, BASE_CAM_Z);

    // Calculate visible height/width at z = 0 plane
    const getFrustumAtZero = () => {
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const visH = 2 * Math.tan(vFov / 2) * BASE_CAM_Z;
      const visW = visH * camera.aspect;
      return { visW, visH };
    };

    const sharedTileGeo = new THREE.PlaneGeometry(1, 1, 12, 12);
    const placeholderData = new Uint8Array([14, 14, 14, 255]);
    const placeholderTex = new THREE.DataTexture(placeholderData, 1, 1, THREE.RGBAFormat);
    placeholderTex.needsUpdate = true;

    // Arrange ALL 15 supplied photographs into 5 vertical-drifting columns (3 unique photos each)
    const numCols = 5;
    const rowsPerCol = 3;
    const gapFrac = 0.03;

    const tiles: TileItem[] = [];
    const textures: THREE.Texture[] = [];
    const loader = new THREE.TextureLoader();

    const layoutTiles = () => {
      const { visW, visH } = getFrustumAtZero();
      // Span slightly wider than viewport so no black gap ever peeks inside wide portal lobes
      const totalMosaicW = visW * (isMobile ? 1.48 : 1.06);
      const colW = totalMosaicW / numCols;
      const tileW = colW * (1 - gapFrac);
      // Preserve natural portrait feel (~0.62 aspect ratio) matching all 15 supplied photos
      const tileH = tileW * 1.44;
      const gapY = tileW * gapFrac * 1.35;
      const rowStep = tileH + gapY;
      const wrapSpan = rowStep * rowsPerCol;

      tiles.forEach((tile, idx) => {
        const col = Math.floor(idx / rowsPerCol);
        const row = idx % rowsPerCol;
        const colOffset = (col % 2 === 0 ? 0.16 : -0.22) * rowStep;

        tile.tileW = tileW;
        tile.tileH = tileH;
        tile.wrapSpan = wrapSpan;
        tile.baseX = (col - (numCols - 1) / 2) * colW;
        tile.baseY = (row - 1) * rowStep + colOffset;
        tile.mesh.material.uniforms.uPlaneAspect.value = tileW / tileH;

        // Distinct 3D chamber arrangement fanned organically across depth & perspective
        const r1 = deterministicRand(idx * 3.1 + 1.0);
        const r2 = deterministicRand(idx * 7.3 + 2.0);
        const r3 = deterministicRand(idx * 11.7 + 3.0);

        const angle = (idx / MEMORIES.length) * Math.PI * 2 + r1 * 0.35;
        const ringSpreadX = (0.34 + r2 * 0.32) * visW;
        const ringSpreadY = (0.28 + r3 * 0.34) * visH;
        const zDepth = -3.8 + (idx % 5) * 1.35 + (r1 - 0.5) * 1.1;

        tile.chamberX = Math.cos(angle) * ringSpreadX * 0.88;
        tile.chamberY = Math.sin(angle) * ringSpreadY * 0.82;
        tile.chamberZ = zDepth;
        tile.chamberRotY = THREE.MathUtils.clamp(-tile.chamberX * 0.055, -0.34, 0.34);
        tile.chamberRotX = THREE.MathUtils.clamp(tile.chamberY * 0.045, -0.22, 0.22);
        tile.chamberRotZ = (r2 - 0.5) * 0.14;
        tile.chamberScale = 0.88 + r3 * 0.36;
        tile.depthDim = THREE.MathUtils.clamp((-zDepth + 0.5) / 5.5, 0, 0.55);
      });
    };

    // Instantiate all 15 tile meshes immediately
    MEMORIES.forEach((asset, idx) => {
      const col = Math.floor(idx / rowsPerCol);
      const colSpeed = (col % 2 === 0 ? 1 : -1) * (0.24 + (col === 2 ? 0.1 : col * 0.02));
      const focal = asset.focal ?? [0.5, 0.5];
      const inset = asset.uvInset ?? [0, 0, 0, 0];

      const mat = new THREE.ShaderMaterial({
        vertexShader: TILE_VERTEX_SHADER,
        fragmentShader: TILE_FRAGMENT_SHADER,
        transparent: true,
        depthTest: true,
        depthWrite: true,
        uniforms: {
          uTexture: { value: placeholderTex },
          uPlaneAspect: { value: 0.68 },
          uTexAspect: { value: asset.aspect },
          uFocal: { value: new THREE.Vector2(focal[0], focal[1]) },
          uInset: { value: new THREE.Vector4(inset[0], inset[1], inset[2], inset[3]) },
          uTime: { value: 0 },
          uOpacity: { value: 1 },
          uSeed: { value: asset.seed },
          uReducedMotion: { value: reducedRef.current ? 1 : 0 },
          uChamberProgress: { value: 0 },
          uDepthDim: { value: 0 },
        },
      });

      const mesh = new THREE.Mesh(sharedTileGeo, mat);
      mosaicScene.add(mesh);

      tiles.push({
        mesh,
        asset,
        col,
        colSpeed,
        baseX: 0,
        baseY: 0,
        tileW: 1,
        tileH: 1.44,
        wrapSpan: 5,
        chamberX: 0,
        chamberY: 0,
        chamberZ: 0,
        chamberRotX: 0,
        chamberRotY: 0,
        chamberRotZ: 0,
        chamberScale: 1,
        depthDim: 0,
      });
    });

    layoutTiles();

    // Load ALL 15 supplied photographs cleanly and report real progress to preloader
    let loadedCount = 0;
    const totalCount = MEMORIES.length;
    MEMORIES.forEach((asset, idx) => {
      loader.load(
        asset.src,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.generateMipmaps = false;
          textures.push(tex);

          const img = tex.image as HTMLImageElement | undefined;
          const tile = tiles[idx];
          if (tile) {
            tile.mesh.material.uniforms.uTexture.value = tex;
            if (img && img.naturalWidth && img.naturalHeight) {
              tile.mesh.material.uniforms.uTexAspect.value = img.naturalWidth / img.naturalHeight;
            }
          }

          loadedCount += 1;
          onLoadProgress(loadedCount / totalCount);
          if (loadedCount === totalCount) {
            onReady();
          }
        },
        undefined,
        () => {
          loadedCount += 1;
          onLoadProgress(loadedCount / totalCount);
          if (loadedCount === totalCount) {
            onReady();
          }
        },
      );
    });

    // PASS 2 — Fullscreen organic liquid portal mask scene
    const portalScene = new THREE.Scene();
    const portalCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const trail = new TrailBuffer(128);
    const portalGeo = new THREE.PlaneGeometry(2, 2);
    const portalMat = new THREE.ShaderMaterial({
      vertexShader: PORTAL_VERTEX_SHADER,
      fragmentShader: PORTAL_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uMosaic: { value: mosaicTarget.texture },
        uTrail: { value: trail.texture },
        uTime: { value: 0 },
        uIntroProgress: { value: 0 },
        uExpandProgress: { value: 0 },
        uResolutionFade: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
        uMouseVel: { value: new THREE.Vector2(0, 0) },
        uMouseActive: { value: 0 },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uPaperColor: { value: new THREE.Color('#FFFFFF') },
      },
    });
    const portalMesh = new THREE.Mesh(portalGeo, portalMat);
    portalScene.add(portalMesh);

    // Normalized pointer state (NDC + UV)
    const mouse = {
      targetX: 0.5,
      targetY: 0.5,
      x: 0.5,
      y: 0.5,
      vx: 0,
      vy: 0,
      active: 0,
      targetActive: 0,
    };

    const handleResize = () => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      const mob = nw < 768;
      const ndpr = Math.min(window.devicePixelRatio || 1, mob ? 1.5 : 2);
      renderer.setPixelRatio(ndpr);
      renderer.setSize(nw, nh, false);
      mosaicTarget.setSize(Math.max(1, Math.floor(nw * ndpr)), Math.max(1, Math.floor(nh * ndpr)));

      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      portalMat.uniforms.uAspect.value = camera.aspect;
      layoutTiles();
    };

    const handlePointerMove = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(1, window.innerWidth);
      const ny = e.clientY / Math.max(1, window.innerHeight);
      const vx = nx - mouse.targetX;
      const vy = ny - mouse.targetY;
      mouse.targetX = nx;
      mouse.targetY = ny;
      mouse.targetActive = 1;
      if (!reducedRef.current && Math.hypot(vx, vy) > 0.0008) {
        trail.addPoint(nx, ny, vx, vy);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (reducedRef.current) return;
      const nx = e.clientX / Math.max(1, window.innerWidth);
      const ny = e.clientY / Math.max(1, window.innerHeight);
      mouse.targetX = nx;
      mouse.targetY = ny;
      mouse.targetActive = 1;
      trail.addPulse(nx, ny);
    };

    const handlePointerLeave = () => {
      mouse.targetActive = 0;
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    let rafId = 0;
    const clock = new THREE.Clock();
    let tileTime = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const reduced = reducedRef.current ? 1 : 0;
      const st = stateRef.current;

      // Smooth cursor interpolation
      const prevMx = mouse.x;
      const prevMy = mouse.y;
      const ease = 1 - Math.exp(-dt * 7.5);
      mouse.x += (mouse.targetX - mouse.x) * ease;
      mouse.y += (mouse.targetY - mouse.y) * ease;
      mouse.vx = THREE.MathUtils.lerp(
        mouse.vx,
        ((mouse.x - prevMx) / Math.max(dt, 0.008)) * 0.016,
        0.22,
      );
      mouse.vy = THREE.MathUtils.lerp(
        mouse.vy,
        ((mouse.y - prevMy) / Math.max(dt, 0.008)) * 0.016,
        0.22,
      );
      mouse.active += (mouse.targetActive - mouse.active) * (1 - Math.exp(-dt * 4));

      if (!reducedRef.current) {
        trail.update();
      }

      const chamberEase = THREE.MathUtils.smoothstep(st.chamberProgress, 0, 1);
      // Smoothly bring ambient drift & camera sway to a complete stop (0.0) before the text pause
      const motionActive = 1 - THREE.MathUtils.smoothstep(st.resolutionFade, 0.28, 0.82);
      // Integrate tileTime monotonically so motion decelerates gracefully with zero backward snap
      tileTime += dt * motionActive;

      // Gentle camera parallax & forward glide through the 3D memory chamber
      const ndcX = (mouse.x - 0.5) * 2;
      const ndcY = (mouse.y - 0.5) * 2;
      const camParallax = reduced ? 0 : mouse.active * (0.35 + chamberEase * 0.72) * motionActive;
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, ndcX * camParallax, 0.06);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, -ndcY * camParallax * 0.72, 0.06);
      camera.position.z = BASE_CAM_Z - chamberEase * 2.15;
      camera.lookAt(0, 0, -chamberEase * 2.8);

      // Animate all 15 photographs inside the drifting mosaic -> separating in 3D depth -> complete stillness
      tiles.forEach((tile) => {
        const halfWrap = tile.wrapSpan * 0.5;
        const driftOffset = reduced ? 0 : elapsed * tile.colSpeed;
        let wrappedY = ((tile.baseY + driftOffset + halfWrap) % tile.wrapSpan);
        if (wrappedY < 0) wrappedY += tile.wrapSpan;
        wrappedY -= halfWrap;

        // Subtle vertical glide settles cleanly to 0 once final state arrives
        const chamberDriftY =
          tile.chamberY +
          Math.sin(elapsed * 0.3 + tile.asset.seed) * 0.14 * (1 - reduced) * motionActive -
          chamberEase * 0.35;

        tile.mesh.position.set(
          THREE.MathUtils.lerp(tile.baseX, tile.chamberX, chamberEase),
          THREE.MathUtils.lerp(wrappedY, chamberDriftY, chamberEase),
          THREE.MathUtils.lerp(0, tile.chamberZ, chamberEase),
        );
        tile.mesh.rotation.set(
          THREE.MathUtils.lerp(0, tile.chamberRotX, chamberEase),
          THREE.MathUtils.lerp(0, tile.chamberRotY, chamberEase),
          THREE.MathUtils.lerp(0, tile.chamberRotZ, chamberEase),
        );

        const s = THREE.MathUtils.lerp(1, tile.chamberScale, chamberEase);
        tile.mesh.scale.set(tile.tileW * s, tile.tileH * s, 1);

        const u = tile.mesh.material.uniforms;
        u.uTime.value = tileTime;
        u.uReducedMotion.value = reduced;
        u.uChamberProgress.value = chamberEase;
        u.uDepthDim.value = tile.depthDim * chamberEase;
      });

      // Render PASS 1: live mosaic / 3D chamber into offscreen RenderTarget
      renderer.setRenderTarget(mosaicTarget);
      renderer.clear();
      renderer.render(mosaicScene, camera);

      // Render PASS 2: organic liquid splash aperture + detached droplets onto screen
      const pu = portalMat.uniforms;
      pu.uTime.value = elapsed;
      pu.uIntroProgress.value = st.introProgress;
      pu.uExpandProgress.value = st.expandProgress;
      pu.uResolutionFade.value = st.resolutionFade;
      pu.uMouse.value.set(mouse.x, 1 - mouse.y);
      pu.uMouseVel.value.set(mouse.vx, -mouse.vy);
      pu.uMouseActive.value = mouse.active;
      pu.uReducedMotion.value = reduced;

      renderer.setRenderTarget(null);
      renderer.render(portalScene, portalCam);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerleave', handlePointerLeave);

      tiles.forEach((tile) => {
        mosaicScene.remove(tile.mesh);
        tile.mesh.material.dispose();
      });
      textures.forEach((t) => t.dispose());
      placeholderTex.dispose();
      sharedTileGeo.dispose();
      portalGeo.dispose();
      portalMat.dispose();
      trail.dispose();
      mosaicTarget.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (fallbackMode) {
    return (
      <div className="portal-fallback-stage" aria-hidden="true">
        <div className="portal-fallback-grid">
          {MEMORIES.slice(0, 9).map((m) => (
            <img key={m.id} src={m.src} alt="" className="portal-fallback-tile" />
          ))}
        </div>
      </div>
    );
  }

  return <canvas ref={canvasRef} className="portal-webgl-canvas" aria-hidden="true" />;
};
