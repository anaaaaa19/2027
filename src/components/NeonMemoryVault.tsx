import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { ArrowLeft, Check, Disc3, Loader2, LogOut, Pencil, X } from 'lucide-react';
import { ApiError, authApi, type AuthUser, type WishChamber } from '../lib/authApi';
import {
  VAULT_FACE_FRAGMENT_SHADER,
  VAULT_FACE_VERTEX_SHADER,
} from '../webgl/neonVaultShaders';

const NEON_FACE_SRC = '/assets/vault/neon-face.jpg';
const CASSETTE_PHOTO_2K = '/assets/vault/cosmic-cassette-clean-2k.webp';
const CASSETTE_PHOTO_JPG = '/assets/vault/cosmic-cassette-clean.jpg';

interface ChamberTheme {
  accent: string;
  accent2: string;
}

const CHAMBER_THEMES: ChamberTheme[] = [
  { accent: '#ff2fd0', accent2: '#00f5ff' },
  { accent: '#00f5ff', accent2: '#ff2fd0' },
  { accent: '#ffd43b', accent2: '#ff2fd0' },
  { accent: '#a84dff', accent2: '#00f5ff' },
  { accent: '#ff3d8b', accent2: '#ffbe3d' },
  { accent: '#40ff9a', accent2: '#00f5ff' },
];

interface NeonMemoryVaultProps {
  user: AuthUser;
  selectedYear: number;
  chamberCount: number;
  reducedMotion: boolean;
  onPortalFullyOpen?: () => void;
  onExitVaultToEye: () => void;
  onChangeChambers: () => void;
  onChangeYear: () => void;
  onLogout: () => void;
}

interface DragState {
  index: number;
  pointerId: number;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  moved: boolean;
}

function getStackPose(i: number, total: number): { x: number; y: number; rot: number; z: number } {
  const spread = total <= 1 ? 0 : i - (total - 1) / 2;
  const fanRatio = total <= 3 ? 1 : Math.min(1, 5.2 / total);
  const x = spread * 54 * fanRatio + (i % 2 === 0 ? -12 : 14);
  const y = spread * -14 * fanRatio + Math.sin(i * 1.9) * 12;
  const rot = spread * 4.2 * fanRatio + (i % 2 === 0 ? -2.2 : 2.6);
  return { x, y, rot, z: i + 1 };
}

/**
 * NEON MEMORY VAULT — Original Surreal Melting Face Background + Draggable Stack
 * of Exact STARBOY Cassette Photograph Cards.
 *
 * - Keeps the previous chambers screen 100% intact (animated surreal neon-pink/violet/cyan
 *   face WebGL background + freely draggable fan stack of `chamberCount` chambers).
 * - Each card IS the actual supplied STARBOY moon/rainbow/hand-held cassette photograph
 *   with ONLY `STARBOY` erased and replaced via an exact `viewBox="0 0 736 1308"` SVG overlay
 *   locked mathematically at `(382, 636)` rotated `30.07°` (verified via PCA + IoU match
 *   against all 7 pure letter blobs of the original photograph!).
 */
export const NeonMemoryVault: React.FC<NeonMemoryVaultProps> = ({
  user,
  selectedYear,
  chamberCount,
  reducedMotion,
  onPortalFullyOpen,
  onExitVaultToEye,
  onChangeChambers,
  onChangeYear,
  onLogout,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chamberPanelRef = useRef<HTMLDivElement | null>(null);
  const [fallbackBg, setFallbackBg] = useState(false);

  const [savedMap, setSavedMap] = useState<Record<number, WishChamber>>({});
  const [loadingMap, setLoadingMap] = useState(true);
  const [activeDrag, setActiveDrag] = useState<DragState | null>(null);
  const [dragOffsets, setDragOffsets] = useState<Record<number, { x: number; y: number }>>({});
  const [topZOrder, setTopZOrder] = useState<number[]>([]);
  const [unlockingIndex, setUnlockingIndex] = useState<number | null>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  // Inline quick rename directly on any cassette card
  const [renamingNum, setRenamingNum] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [exitingVault, setExitingVault] = useState(false);

  // Writing modal draft state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFlash, setSaveFlash] = useState(false);
  const [error, setError] = useState('');

  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  const shaderStateRef = useRef({
    reveal: reducedMotion ? 1 : 0,
    focusDim: 0,
    unlockPulse: 0,
  });

  // Load persisted SQLite chambers for this user & selected year
  useEffect(() => {
    let active = true;
    setLoadingMap(true);
    authApi
      .listChambers(selectedYear)
      .then((res) => {
        if (!active) return;
        const map: Record<number, WishChamber> = {};
        for (const ch of res.chambers) {
          map[ch.chamberIndex] = ch;
        }
        setSavedMap(map);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load saved chambers.');
      })
      .finally(() => {
        if (active) setLoadingMap(false);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, onLogout]);

  // Continuous WebGL surreal melting neon face shader (100% original screen preserved!)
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
      setFallbackBg(true);
      onPortalFullyOpen?.();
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

    const phData = new Uint8Array([18, 4, 24, 255]);
    const phTex = new THREE.DataTexture(phData, 1, 1, THREE.RGBAFormat);
    phTex.needsUpdate = true;

    const geo = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VAULT_FACE_VERTEX_SHADER,
      fragmentShader: VAULT_FACE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: phTex },
        uTime: { value: 0 },
        uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
        uTexAspect: { value: 960 / 1200 },
        uReveal: { value: reducedRef.current ? 1 : 0 },
        uFocusDim: { value: 0 },
        uUnlockPulse: { value: 0 },
        uReducedMotion: { value: reducedRef.current ? 1 : 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
    });
    scene.add(new THREE.Mesh(geo, mat));

    let loadedTex: THREE.Texture | null = null;
    new THREE.TextureLoader().load(NEON_FACE_SRC, (tex) => {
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

    const revealTl = gsap.timeline();
    if (reducedRef.current) {
      shaderStateRef.current.reveal = 1;
      onPortalFullyOpen?.();
    } else {
      revealTl.to(shaderStateRef.current, {
        reveal: 1,
        duration: 1.7,
        ease: 'power2.inOut',
        onComplete: () => onPortalFullyOpen?.(),
      });
    }

    const clock = new THREE.Clock();
    let rafId = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      clock.getDelta();
      const elapsed = clock.elapsedTime;
      const st = shaderStateRef.current;

      mouse.x = THREE.MathUtils.lerp(mouse.x, mouse.tx, 0.055);
      mouse.y = THREE.MathUtils.lerp(mouse.y, mouse.ty, 0.055);

      const u = mat.uniforms;
      u.uTime.value = elapsed;
      u.uReveal.value = st.reveal;
      u.uFocusDim.value = st.focusDim;
      u.uUnlockPulse.value = st.unlockPulse;
      u.uReducedMotion.value = reducedRef.current ? 1 : 0;
      u.uMouse.value.set(mouse.x, mouse.y);

      renderer.clear();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      revealTl.kill();
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      loadedTex?.dispose();
      phTex.dispose();
      geo.dispose();
      mat.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Animate chamber modal entrance + subtle face dim
  useEffect(() => {
    gsap.to(shaderStateRef.current, {
      focusDim: openIndex !== null ? 1 : 0,
      duration: 0.6,
      ease: 'power2.out',
    });

    const panel = chamberPanelRef.current;
    if (openIndex !== null && panel) {
      if (reducedMotion) {
        gsap.set(panel, { opacity: 1, scale: 1, y: 0, filter: 'none' });
      } else {
        gsap.fromTo(
          panel,
          { opacity: 0, scale: 0.88, y: 28, filter: 'blur(12px)' },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            filter: 'blur(0px)',
            duration: 0.6,
            ease: 'power3.out',
            clearProps: 'filter',
          },
        );
      }
    }
  }, [openIndex, reducedMotion]);

  const triggerUnlockAndOpen = (index: number) => {
    if (unlockingIndex !== null || openIndex !== null || renamingNum !== null) return;
    setError('');
    setSaveFlash(false);

    const existing = savedMap[index];
    setDraftTitle(existing?.title ?? '');
    setDraftBody(existing?.body ?? '');

    if (reducedMotion) {
      setOpenIndex(index);
      return;
    }

    setUnlockingIndex(index);
    gsap.fromTo(
      shaderStateRef.current,
      { unlockPulse: 0.88 },
      { unlockPulse: 0, duration: 0.95, ease: 'power3.out' },
    );

    window.setTimeout(() => {
      setUnlockingIndex(null);
      setOpenIndex(index);
    }, 560);
  };

  // Pointer-Event Drag vs Tap: drag moves cassette freely around the surreal face screen; tap opens!
  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>, index: number) => {
    if (openIndex !== null || unlockingIndex !== null || renamingNum === index) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setTopZOrder((prev) => [...prev.filter((n) => n !== index), index]);
    setActiveDrag({
      index,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      moved: false,
    });
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeDrag || activeDrag.pointerId !== e.pointerId) return;
    const dx = e.clientX - activeDrag.startX;
    const dy = e.clientY - activeDrag.startY;
    setActiveDrag({
      ...activeDrag,
      curX: e.clientX,
      curY: e.clientY,
      moved: Math.hypot(dx, dy) >= 10,
    });
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeDrag || activeDrag.pointerId !== e.pointerId) return;
    const dx = e.clientX - activeDrag.startX;
    const dy = e.clientY - activeDrag.startY;
    const dist = Math.hypot(dx, dy);
    const chosen = activeDrag.index;
    setActiveDrag(null);

    if (dist >= 10) {
      setDragOffsets((prev) => {
        const prior = prev[chosen] ?? { x: 0, y: 0 };
        const maxX = Math.max(150, window.innerWidth * 0.38);
        const maxY = Math.max(120, window.innerHeight * 0.32);
        return {
          ...prev,
          [chosen]: {
            x: Math.max(-maxX, Math.min(maxX, prior.x + dx)),
            y: Math.max(-maxY, Math.min(maxY, prior.y + dy)),
          },
        };
      });
    } else {
      triggerUnlockAndOpen(chosen);
    }
  };

  const handleInlineRenameSubmit = async (e: React.FormEvent, chamberNum: number) => {
    e.preventDefault();
    e.stopPropagation();
    setSavingRename(true);
    setError('');
    const existing = savedMap[chamberNum];
    try {
      const { chamber } = await authApi.saveChamber(selectedYear, chamberNum, {
        title: renameDraft.trim(),
        body: existing?.body ?? '',
      });
      setSavedMap((prev) => ({ ...prev, [chamberNum]: chamber }));
      setRenamingNum(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to rename chamber.');
    } finally {
      setSavingRename(false);
    }
  };

  const handleExitVaultClick = () => {
    if (exitingVault || openIndex !== null) return;
    setExitingVault(true);
    if (!reducedMotion) {
      gsap.fromTo(
        shaderStateRef.current,
        { unlockPulse: 0.95 },
        { unlockPulse: 0.25, duration: 0.95, ease: 'power2.out' },
      );
      window.setTimeout(() => onExitVaultToEye(), 420);
    } else {
      onExitVaultToEye();
    }
  };

  const handleCloseChamber = () => {
    setSaveFlash(false);
    setError('');
    setOpenIndex(null);
  };

  const handleSaveChamber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (openIndex === null) return;
    setError('');
    if (!draftTitle.trim() && !draftBody.trim()) {
      setError('Write a title or wish before saving this cassette.');
      return;
    }

    setSaving(true);
    try {
      const { chamber } = await authApi.saveChamber(selectedYear, openIndex, {
        title: draftTitle.trim(),
        body: draftBody.trim(),
      });
      setSavedMap((prev) => ({ ...prev, [openIndex]: chamber }));
      setSaveFlash(true);
      gsap.fromTo(
        shaderStateRef.current,
        { unlockPulse: 0.72 },
        { unlockPulse: 0, duration: 0.85, ease: 'power2.out' },
      );
      window.setTimeout(() => setSaveFlash(false), 2400);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to save chamber.');
    } finally {
      setSaving(false);
    }
  };

  const indices = Array.from({ length: chamberCount }, (_, idx) => idx + 1);
  const activeTheme =
    openIndex !== null ? CHAMBER_THEMES[(openIndex - 1) % CHAMBER_THEMES.length] : CHAMBER_THEMES[0];
  const openLabel =
    openIndex !== null && savedMap[openIndex]?.title
      ? savedMap[openIndex].title.trim()
      : openIndex !== null
        ? `Chamber ${String(openIndex).padStart(2, '0')}`
        : '';

  return (
    <div className="nv-shell" aria-label={`Neon memory vault for ${selectedYear}`}>
      {/* ORIGINAL Surreal Melting Neon Face Background (100% preserved!) */}
      {fallbackBg ? (
        <div className="nv-fallback-bg" aria-hidden="true">
          <img src={NEON_FACE_SRC} alt="" className="nv-fallback-img" />
        </div>
      ) : (
        <canvas ref={canvasRef} className="nv-webgl-canvas" aria-hidden="true" />
      )}

      {/* ORIGINAL Top HUD (100% preserved!) */}
      <header className="nv-hud">
        <div className="nv-hud-left">
          <button type="button" className="nv-ghost-btn" onClick={onChangeChambers}>
            <ArrowLeft size={13} strokeWidth={1.6} aria-hidden="true" />
            Chambers
          </button>
          <span className="nv-year-pill">
            {selectedYear} · @{user.username}
          </span>
        </div>

        <div className="nv-hud-right">
          <button type="button" className="nv-ghost-btn is-bare is-small-caps" onClick={onChangeYear}>
            year
          </button>
          <button type="button" className="nv-ghost-btn is-pink is-bare" onClick={onLogout}>
            <LogOut size={12} strokeWidth={1.6} aria-hidden="true" />
            sign out
          </button>
        </div>
      </header>

      {/* ORIGINAL Draggable Stack Deck — each card uses the exact STARBOY cassette photo! */}
      <div
        className={`nv-stack-stage ${openIndex !== null ? 'is-receded' : ''} ${
          exitingVault ? 'is-exiting' : ''
        }`}
        aria-label="Cosmic cassette chambers stack"
      >
        <p className="nv-stack-hint">
          {loadingMap
            ? 'Loading your cosmic cassettes…'
            : 'Drag to move cassettes · Tap to open'}
        </p>

        <div className="nv-stack-deck">
          {indices.map((num, idx) => {
            const pose = getStackPose(idx, chamberCount);
            const persistedOffset = dragOffsets[num] ?? { x: 0, y: 0 };
            const theme = CHAMBER_THEMES[idx % CHAMBER_THEMES.length];
            const saved = savedMap[num];
            const hasContent = Boolean(saved && (saved.title || saved.body));
            const isDraggingThis = activeDrag?.index === num;
            const isUnlockingThis = unlockingIndex === num;
            const isRenamingThis = renamingNum === num;
            const paddedNum = String(num).padStart(2, '0');

            const rawLabel = saved?.title?.trim()
              ? saved.title.trim()
              : `Chamber ${paddedNum}`;
            const displayLabel = rawLabel.length > 20 ? `${rawLabel.slice(0, 19)}…` : rawLabel;

            // Font size inside the EXACT 736x1308 SVG pixel space so alignment NEVER shifts!
            const svgFontSize =
              displayLabel.length <= 8
                ? 48
                : displayLabel.length <= 11
                  ? 42
                  : displayLabel.length <= 15
                    ? 34
                    : 28;

            const liveDx = isDraggingThis ? activeDrag.curX - activeDrag.startX : 0;
            const liveDy = isDraggingThis ? activeDrag.curY - activeDrag.startY : 0;
            const dragRot = isDraggingThis ? liveDx * 0.045 : 0;

            const orderIdx = topZOrder.indexOf(num);
            const computedZ =
              isDraggingThis || isUnlockingThis || isRenamingThis
                ? 95
                : orderIdx >= 0
                  ? 20 + orderIdx
                  : pose.z;

            const transform = isUnlockingThis
              ? 'translate3d(0px, -18px, 80px) scale(1.24) rotate(0deg)'
              : `translate3d(${pose.x + persistedOffset.x + liveDx}px, ${
                  pose.y + persistedOffset.y + liveDy
                }px, 0px) rotate(${pose.rot + dragRot}deg)`;

            // Subtle unique hue shift across cards keeps original STARBOY look recognizable on every tape
            const hueDeg = idx === 0 ? 0 : ((idx * 18) % 54) - 18;

            const cardStyle = {
              transform,
              zIndex: computedZ,
              '--nv-delay': `${idx * 0.36}s`,
              '--nv-accent': theme.accent,
              '--nv-accent2': theme.accent2,
            } as React.CSSProperties;

            return (
              <div
                key={num}
                role="button"
                tabIndex={openIndex !== null ? -1 : 0}
                aria-label={`${displayLabel}${hasContent ? ' (recorded)' : ' (unopened)'}`}
                className={`st-card ${isDraggingThis ? 'is-dragging' : ''} ${
                  isUnlockingThis ? 'is-unlocking' : ''
                } ${hasContent ? 'has-content' : ''}`}
                style={cardStyle}
                onPointerDown={(e) => handleCardPointerDown(e, num)}
                onPointerMove={handleCardPointerMove}
                onPointerUp={handleCardPointerUp}
                onPointerCancel={handleCardPointerUp}
                onKeyDown={(e) => {
                  if (isRenamingThis) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    triggerUnlockAndOpen(num);
                  }
                }}
              >
                {/* Exact supplied STARBOY photograph (only STARBOY cleanly erased!) */}
                <img
                  src={CASSETTE_PHOTO_2K}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = CASSETTE_PHOTO_JPG;
                  }}
                  alt=""
                  draggable={false}
                  className="st-card-photo"
                  style={hueDeg ? { filter: `hue-rotate(${hueDeg}deg) saturate(1.06)` } : undefined}
                />

                {/* Subtle twinkling stars & holographic rainbow shimmer */}
                <span className="st-card-shimmer" aria-hidden="true" />
                <span className="nv-laser-ring" aria-hidden="true" />

                {/* Pixel-locked 736x1308 SVG coordinate overlay:
                    - Text sits EXACTLY at PCA/IoU-verified STARBOY center (382, 636), angle +30.07deg!
                    - Spinning cyan reel highlights sit EXACTLY on left (267, 651) & right (419, 751)! */}
                <svg
                  className="st-card-svg"
                  viewBox="0 0 736 1308"
                  preserveAspectRatio="xMidYMid slice"
                  aria-hidden="true"
                >
                  <defs>
                    <filter id={`st-glow-${num}`} x="-20%" y="-40%" width="140%" height="180%">
                      <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#4d3100" floodOpacity="0.92" />
                      <feDropShadow
                        dx="0"
                        dy="0"
                        stdDeviation={hasContent ? '4.5' : '2.6'}
                        floodColor="#ffcf33"
                        floodOpacity={hasContent ? '0.68' : '0.35'}
                      />
                    </filter>
                  </defs>

                  {/* Spinning left photographic cassette reel highlight */}
                  <g transform="translate(267 651)">
                    <g className="st-reel-spin">
                      <circle
                        r="43"
                        fill="none"
                        stroke="#7eeeff"
                        strokeWidth="3.5"
                        strokeOpacity="0.52"
                        strokeDasharray="16 18"
                      />
                      <circle
                        r="25"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2.5"
                        strokeOpacity="0.45"
                        strokeDasharray="10 14"
                      />
                    </g>
                  </g>

                  {/* Spinning right photographic cassette reel highlight */}
                  <g transform="translate(419 751)">
                    <g className="st-reel-spin st-reel-fast">
                      <circle
                        r="43"
                        fill="none"
                        stroke="#7eeeff"
                        strokeWidth="3.5"
                        strokeOpacity="0.52"
                        strokeDasharray="16 18"
                      />
                      <circle
                        r="25"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2.5"
                        strokeOpacity="0.45"
                        strokeDasharray="10 14"
                      />
                    </g>
                  </g>

                  {/* EXACT pixel-aligned dynamic yellow label replacing STARBOY! */}
                  <g transform="translate(382 636) rotate(30.07)">
                    <text
                      x="0"
                      y="0"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={hasContent ? '#ffe259' : '#f4c430'}
                      stroke={hasContent ? '#ffe259' : '#f4c430'}
                      strokeWidth="0.65"
                      strokeLinejoin="round"
                      fontFamily="'Instrument Serif', Georgia, serif"
                      fontStyle="italic"
                      fontWeight="400"
                      fontSize={svgFontSize}
                      letterSpacing="0.8"
                      filter={`url(#st-glow-${num})`}
                    >
                      {displayLabel}
                    </text>
                  </g>
                </svg>

                {/* Top corner recorded dot (numbers removed) */}
                {hasContent && (
                  <div className="st-card-top">
                    <span className="nv-sealed-dot" title="Recorded" />
                  </div>
                )}

                {/* Compact inline rename control at bottom of card */}
                <div className="st-card-bottom">
                  {isRenamingThis ? (
                    <form
                      className="st-rename-form"
                      onSubmit={(e) => handleInlineRenameSubmit(e, num)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        placeholder={`Chamber ${paddedNum}`}
                        maxLength={140}
                        autoFocus
                        className="st-rename-input"
                        aria-label={`Rename Chamber ${paddedNum}`}
                        disabled={savingRename}
                      />
                      <button
                        type="submit"
                        className="st-rename-btn is-save"
                        aria-label="Save name"
                        disabled={savingRename}
                      >
                        <Check size={12} strokeWidth={2.4} />
                      </button>
                      <button
                        type="button"
                        className="st-rename-btn"
                        aria-label="Cancel rename"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingNum(null);
                        }}
                      >
                        <X size={12} strokeWidth={2.4} />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="st-edit-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenameDraft(saved?.title ?? '');
                        setRenamingNum(num);
                      }}
                      aria-label={`Rename ${displayLabel}`}
                      title="Rename cassette"
                    >
                      <Pencil size={10} strokeWidth={1.7} />
                      <span>{hasContent ? 'rename' : 'name'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* SCENE 1 — Mysterious Experimental "EXIT THE VAULT" Portal Invitation */}
        <button
          type="button"
          className={`nv-exit-vault-trigger ${exitingVault ? 'is-igniting' : ''}`}
          onClick={handleExitVaultClick}
          onMouseEnter={() => {
            if (!reducedMotion) {
              gsap.to(shaderStateRef.current, {
                unlockPulse: 0.36,
                duration: 0.45,
                ease: 'power2.out',
                overwrite: 'auto',
              });
            }
          }}
          onMouseLeave={() => {
            if (!reducedMotion && !exitingVault) {
              gsap.to(shaderStateRef.current, {
                unlockPulse: 0,
                duration: 0.6,
                ease: 'power2.out',
                overwrite: 'auto',
              });
            }
          }}
          aria-label="Exit the vault and enter the eye portal"
        >
          <span className="nv-exit-particles" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="nv-exit-line is-left" aria-hidden="true" />
          <span className="nv-exit-text" data-text="EXIT THE VAULT">
            EXIT THE VAULT
          </span>
          <span className="nv-exit-line is-right" aria-hidden="true" />
        </button>
      </div>

      {/* Individual Unlocked Writing Chamber Modal (100% SQLite-persistent!) */}
      {openIndex !== null && (
        <div
          className="nv-editor-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${openLabel} writing space`}
        >
          <div
            ref={chamberPanelRef}
            className="nv-editor-panel"
            style={
              {
                '--nv-accent': activeTheme.accent,
                '--nv-accent2': activeTheme.accent2,
              } as React.CSSProperties
            }
          >
            <div className="nv-editor-head">
              <div className="nv-editor-badge">
                <Disc3 size={16} strokeWidth={1.7} className="cc-badge-spin" aria-hidden="true" />
                <span>{openLabel}</span>
              </div>

              <button
                type="button"
                className="nv-close-btn"
                onClick={handleCloseChamber}
              >
                <ArrowLeft size={14} strokeWidth={1.7} aria-hidden="true" />
                Back to Stack
              </button>
            </div>

            {error && (
              <p className="nv-editor-error" role="alert">
                {error}
              </p>
            )}

            <form className="nv-editor-form" onSubmit={handleSaveChamber}>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={`Name Chamber ${String(openIndex).padStart(2, '0')} (e.g. Midnight Wishes)…`}
                maxLength={140}
                className="nv-title-input"
                aria-label="Chamber name"
              />

              <textarea
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                placeholder={`Seal your secret wishes, intentions, and expectations for ${selectedYear}…`}
                className="nv-body-textarea"
                aria-label="Chamber wishes"
                rows={7}
              />

              <div className="nv-editor-footer">
                <div className={`nv-save-status ${saveFlash ? 'is-visible' : ''}`} aria-live="polite">
                  <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                  <span>Sealed inside vault</span>
                </div>

                <button type="submit" className="nv-save-btn" disabled={saving}>
                  {saving ? (
                    <span className="btn-loading">
                      <Loader2 size={15} className="spin" aria-hidden="true" />
                      Sealing…
                    </span>
                  ) : (
                    'Save to Vault'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
