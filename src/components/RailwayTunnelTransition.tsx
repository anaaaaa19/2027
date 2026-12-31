import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  TUNNEL_POST_FRAGMENT_SHADER,
  TUNNEL_POST_VERTEX_SHADER,
  TUNNEL_SHELL_FRAGMENT_SHADER,
  TUNNEL_SHELL_VERTEX_SHADER,
} from '../webgl/tunnelShaders';

export interface TunnelTimelineState {
  /** 0 -> 1 overall tunnel travel journey (0 = entry photo, 0.3..0.75 = curved 3D rush, 1 = blurred sign-in bg) */
  progress: number;
  /** 0 -> 1 smooth fade-in overlay alpha above the settled opening diary scene */
  revealAlpha: number;
}

interface RailwayTunnelTransitionProps {
  active: boolean;
  stateRef: React.MutableRefObject<TunnelTimelineState>;
  reducedMotion: boolean;
}

const RAILWAY_SRC = '/assets/tunnel/railway-tunnel.jpg';

/**
 * Three.js / WebGL POV Curved Neon Railway Tunnel Transition.
 *
 * Rides a perspective camera physically forward along a curved CatmullRomCurve3
 * lined with the user's exact uploaded neon pink / cyan / green underground railway
 * photograph, accelerating into radial motion blur + depth blur before settling
 * into the heavily blurred exact photograph behind the Sign-In glass card.
 */
export const RailwayTunnelTransition: React.FC<RailwayTunnelTransitionProps> = ({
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

    // Offscreen RenderTarget holding the real curved 3D TubeGeometry tunnel POV
    const tunnelRT = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(window.innerWidth * dpr)),
      Math.max(1, Math.floor(window.innerHeight * dpr)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      },
    );

    const tunnelScene = new THREE.Scene();
    tunnelScene.background = new THREE.Color('#040208');

    const camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.05,
      120,
    );

    // Curved underground spline echoing the photograph's leftward-sweeping London Tube arc
    const splinePoints = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-1.4, 0.15, -14),
      new THREE.Vector3(-5.2, 0.55, -30),
      new THREE.Vector3(-10.8, 0.9, -48),
      new THREE.Vector3(-14.6, 0.5, -66),
      new THREE.Vector3(-12.2, -0.25, -86),
      new THREE.Vector3(-5.5, -0.5, -106),
      new THREE.Vector3(0.8, 0.0, -124),
    ];
    const tunnelCurve = new THREE.CatmullRomCurve3(splinePoints, false, 'centripetal');
    const tunnelGeo = new THREE.TubeGeometry(tunnelCurve, 180, 4.4, 48, false);

    // Safe 1x1 placeholder texture before photo finishes decoding
    const phData = new Uint8Array([10, 6, 16, 255]);
    const placeholderTex = new THREE.DataTexture(phData, 1, 1, THREE.RGBAFormat);
    placeholderTex.needsUpdate = true;

    const tunnelMat = new THREE.ShaderMaterial({
      vertexShader: TUNNEL_SHELL_VERTEX_SHADER,
      fragmentShader: TUNNEL_SHELL_FRAGMENT_SHADER,
      side: THREE.BackSide, // render interior wall of the curved tunnel
      uniforms: {
        uTexture: { value: placeholderTex },
        uTime: { value: 0 },
        uSpeed: { value: 0 },
        uTravel: { value: 0 },
      },
    });
    const tunnelMesh = new THREE.Mesh(tunnelGeo, tunnelMat);
    tunnelScene.add(tunnelMesh);

    // PASS 2 — Fullscreen optical depth-warp, 3D composite, motion blur & blurred sign-in backdrop
    const postScene = new THREE.Scene();
    const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const postGeo = new THREE.PlaneGeometry(2, 2);
    const postMat = new THREE.ShaderMaterial({
      vertexShader: TUNNEL_POST_VERTEX_SHADER,
      fragmentShader: TUNNEL_POST_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPhoto: { value: placeholderTex },
        uTunnel3D: { value: tunnelRT.texture },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uTexAspect: { value: 736 / 1104 },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uSpeed: { value: 0 },
        uRevealAlpha: { value: 0 },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    const postMesh = new THREE.Mesh(postGeo, postMat);
    postScene.add(postMesh);

    // Load the user's exact uploaded railway photograph
    let loadedTex: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.load(RAILWAY_SRC, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      loadedTex = tex;

      tunnelMat.uniforms.uTexture.value = tex;
      postMat.uniforms.uPhoto.value = tex;
      const img = tex.image as HTMLImageElement | undefined;
      if (img && img.naturalWidth && img.naturalHeight) {
        postMat.uniforms.uTexAspect.value = img.naturalWidth / img.naturalHeight;
      }
    });

    // Subtle pointer look-around inside the tunnel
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
      tunnelRT.setSize(Math.max(1, Math.floor(nw * ndpr)), Math.max(1, Math.floor(nh * ndpr)));
      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      postMat.uniforms.uAspect.value = camera.aspect;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize);

    const tmpPos = new THREE.Vector3();
    const tmpLook = new THREE.Vector3();
    const tmpTangent = new THREE.Vector3();
    const clock = new THREE.Clock();
    let rafId = 0;
    let prevProgress = 0;
    let smoothSpeed = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const st = stateRef.current;
      const p = THREE.MathUtils.clamp(st.progress, 0, 1);

      if (st.revealAlpha <= 0.002) {
        renderer.clear();
        return;
      }

      mouse.x = THREE.MathUtils.lerp(mouse.x, mouse.tx, 0.08);
      mouse.y = THREE.MathUtils.lerp(mouse.y, mouse.ty, 0.08);

      // Smooth, unhurried velocity profile — calm hypnotic glide (never frantic zoom!)
      const deltaP = Math.abs(p - prevProgress) / Math.max(dt, 0.016);
      prevProgress = p;
      const envelopeSpeed = Math.sin(THREE.MathUtils.clamp((p - 0.04) / 0.88, 0, 1) * Math.PI);
      const targetSpeed = reducedRef.current
        ? 0
        : THREE.MathUtils.clamp(envelopeSpeed * 0.48 + deltaP * 0.22, 0, 0.65);
      smoothSpeed = THREE.MathUtils.lerp(smoothSpeed, targetSpeed, 0.08);

      // First-person camera gliding calmly down the curved underground spline
      const camT = THREE.MathUtils.clamp(0.02 + Math.pow(p, 1.12) * 0.68, 0.02, 0.72);
      const lookT = Math.min(0.94, camT + 0.095);

      tunnelCurve.getPointAt(camT, tmpPos);
      tunnelCurve.getPointAt(lookT, tmpLook);
      tunnelCurve.getTangentAt(camT, tmpTangent);

      const motion = reducedRef.current ? 0 : 1;
      // Subtle slow forward breathing drift + mouse look parallax
      const swayX = (Math.sin(elapsed * 1.05) * 0.055 * smoothSpeed + (mouse.x - 0.5) * 0.72) * motion;
      const swayY = (Math.cos(elapsed * 2.1) * 0.035 * smoothSpeed + (mouse.y - 0.5) * 0.42) * motion;

      camera.position.set(tmpPos.x + swayX, tmpPos.y - 0.55 + swayY, tmpPos.z);
      camera.lookAt(tmpLook.x + (mouse.x - 0.5) * 1.15 * motion, tmpLook.y - 0.35 + (mouse.y - 0.5) * 0.65 * motion, tmpLook.z);

      // Soft banking roll into the curved underground track
      camera.rotation.z += tmpTangent.x * -0.11 * motion;

      // Restrained FOV widen (50° -> 61°) keeping perspective lush & cinematic
      const targetFov = 50 + smoothSpeed * 17 * motion;
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.07);
      camera.updateProjectionMatrix();

      // Update tunnel interior uniforms
      tunnelMat.uniforms.uTime.value = elapsed * 0.68;
      tunnelMat.uniforms.uSpeed.value = smoothSpeed;
      tunnelMat.uniforms.uTravel.value = p * 3.4 + elapsed * 0.035 * smoothSpeed * motion;

      // PASS 1: render curved 3D tunnel into offscreen RenderTarget
      renderer.setRenderTarget(tunnelRT);
      renderer.clear();
      renderer.render(tunnelScene, camera);

      // PASS 2: composite exact photo entry -> 3D tunnel rush -> heavily blurred sign-in backdrop
      const pu = postMat.uniforms;
      pu.uTime.value = elapsed;
      pu.uProgress.value = p;
      pu.uSpeed.value = smoothSpeed;
      pu.uRevealAlpha.value = st.revealAlpha;
      pu.uReducedMotion.value = reducedRef.current ? 1 : 0;
      pu.uMouse.value.set(mouse.x, mouse.y);

      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(postScene, postCam);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      loadedTex?.dispose();
      placeholderTex.dispose();
      tunnelGeo.dispose();
      tunnelMat.dispose();
      postGeo.dispose();
      postMat.dispose();
      tunnelRT.dispose();
      renderer.dispose();
    };
  }, [active, stateRef]);

  if (!active) return null;

  if (fallbackMode) {
    return (
      <div className="tunnel-fallback-bg" aria-hidden="true">
        <img src={RAILWAY_SRC} alt="" className="tunnel-fallback-img" />
        <div className="tunnel-fallback-scrim" />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className="tunnel-webgl-canvas"
      aria-hidden="true"
    />
  );
};
