import React, { useCallback, useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { OPENING_TEXT } from './data/memories';
import { LiquidPortalCanvas, type PortalTimelineState } from './components/LiquidPortalCanvas';
import { PortalPreloader } from './components/PortalPreloader';
import { GrainCursorOverlay } from './components/GrainCursorOverlay';
import {
  RailwayTunnelTransition,
  type TunnelTimelineState,
} from './components/RailwayTunnelTransition';
import { SignInOverlay, type AuthMode } from './components/SignInOverlay';
import { SurrealEyesCanvas, type EyesTimelineState } from './components/SurrealEyesCanvas';
import { YearSelectOverlay } from './components/YearSelectOverlay';
import { FireRitualScene } from './components/FireRitualScene';
import { CosmicHandsScene } from './components/CosmicHandsScene';
import { NeonMemoryVault } from './components/NeonMemoryVault';
import {
  EyePortalCanvas,
  type EyePortalTimelineState,
} from './components/EyePortalCanvas';
import { EyeCalendarDiary } from './components/EyeCalendarDiary';
import {
  CosmicBookPortal,
  type BookPortalUniformState,
} from './components/CosmicBookPortal';
import { CosmicDiaryBook } from './components/CosmicDiaryBook';
import { QuickEntryShortcut } from './components/QuickEntryShortcut';
import { AccountPrivacyModal } from './components/AccountPrivacyModal';
import { authApi, type AuthUser } from './lib/authApi';
import { useIsTouch, useReducedMotion } from './hooks/useMotionPreferences';

gsap.registerPlugin(ScrollTrigger);

type AppScene =
  | 'tunnel-auth'
  | 'eyes-year'
  | 'fire-ritual'
  | 'cosmic-hands'
  | 'vault'
  | 'eye-calendar'
  | 'liquid-intro';

/**
 * Exact 4-Scene Cinematic Diary Entry Experience:
 *
 * SCENE 1 — Slow, immersive curved neon underground railway POV tunnel (`railway-tunnel.jpg`).
 * SCENE 2 — Experimental, borderless neon Sign In / Create Account interface emerging
 *           NATURALLY during the final portion of the tunnel transition (backend-connected).
 * SCENE 3 — After authentication, organic molten transition into the entirely separate
 *           full-screen animated surreal three-eye WebGL scene (`surreal-eyes.jpg`).
 * SCENE 4 — "Which year are we opening?" oversized editorial Year Selection floating live
 *           over the continuously animating surreal eyes background.
 *
 * Preserves the original liquid-portal opening art cleanly under `liquid-intro` (`Opening Art`).
 */
export const App: React.FC = () => {
  const reducedMotion = useReducedMotion();
  const isTouch = useIsTouch();

  const [scene, setScene] = useState<AppScene>('liquid-intro');
  const [sessionChecked, setSessionChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [selectedChambers, setSelectedChambers] = useState<number>(3);
  // Keeps FireRitualScene alive underneath CosmicHandsScene while the ENTER portal expands cleanly
  const [bridgingFireToCosmic, setBridgingFireToCosmic] = useState(false);
  // Keeps CosmicHandsScene alive underneath NeonMemoryVault while the neon-face portal emerges cleanly
  const [bridgingCosmicToVault, setBridgingCosmicToVault] = useState(false);
  // Keeps NeonMemoryVault alive underneath EyePortalCanvas while the psychedelic eye emerges
  const [bridgingVaultToEye, setBridgingVaultToEye] = useState(false);
  const [eyeCalendarVisible, setEyeCalendarVisible] = useState(false);
  const [bookOverlayPhase, setBookOverlayPhase] = useState<'closed' | 'portal' | 'book'>('closed');
  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [diaryRefreshKey, setDiaryRefreshKey] = useState(0);
  const pendingQuickEntryRef = useRef(false);
  const bookTimelineRef = useRef<BookPortalUniformState>({
    enterFade: 0,
    doorReveal: 0,
    cameraGlide: 0,
    gather: 0,
    burst: 0,
    titleGlow: 0,
    tunnelBlend: 0,
    tunnelTravel: 0,
    tunnelWiden: 0,
    bookMode: 0,
    bookVisibility: 0,
    bookApproach: 0,
    coverOpen: 0,
    hudFade: 0,
  });
  const eyePortalStateRef = useRef<EyePortalTimelineState>({
    reveal: 0,
    dive: 0,
    calendarMode: 0,
    diaryFocus: 0,
    pulse: 0,
  });
  const eyePortalTlRef = useRef<gsap.core.Timeline | null>(null);

  // Scene 1 & 2 state
  const [authVisible, setAuthVisible] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [authNotice, setAuthNotice] = useState('');
  const tunnelStateRef = useRef<TunnelTimelineState>({ progress: 0, revealAlpha: 1 });
  const tunnelTlRef = useRef<gsap.core.Timeline | null>(null);

  // Scene 3 & 4 state
  const [yearSelectVisible, setYearSelectVisible] = useState(false);
  const eyesStateRef = useRef<EyesTimelineState>({ reveal: 0, dimForText: 0, pulseBoost: 0 });
  const eyesTlRef = useRef<gsap.core.Timeline | null>(null);

  // Preserved liquid-portal opening art state (accessible via "Opening Art")
  const [loadProgress, setLoadProgress] = useState(0);
  const [assetsReady, setAssetsReady] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollCueRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLElement | null>(null);
  const closingRef = useRef<HTMLDivElement | null>(null);
  const closingSentenceRef = useRef<HTMLParagraphElement | null>(null);
  const closingRuleRef = useRef<HTMLSpanElement | null>(null);
  const closingBtnRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const introTweenRef = useRef<gsap.core.Tween | null>(null);
  const scrollTlRef = useRef<gsap.core.Timeline | null>(null);
  const textTlRef = useRef<gsap.core.Timeline | null>(null);
  const textRevealedRef = useRef(false);
  const portalStateRef = useRef<PortalTimelineState>({
    introProgress: reducedMotion ? 1 : 0,
    expandProgress: 0,
    chamberProgress: 0,
    resolutionFade: 0,
  });

  const closingWords = OPENING_TEXT.split(' ');

  // ------------------------------------------------------------------
  // SCENE 1 -> SCENE 2: Slow curved railway tunnel; auth emerges naturally
  //                     during the final 34% of the tunnel glide.
  // ------------------------------------------------------------------
  const playTunnelToAuth = useCallback(
    (mode: AuthMode = 'signin', notice = '', skipTunnel = false) => {
      tunnelTlRef.current?.kill();
      eyesTlRef.current?.kill();
      setYearSelectVisible(false);
      setAuthMode(mode);
      setAuthNotice(notice);
      setScene('tunnel-auth');
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';

      if (skipTunnel || reducedMotion) {
        setAuthVisible(true);
        tunnelStateRef.current.revealAlpha = 1;
        tunnelStateRef.current.progress = 1;
        return;
      }

      setAuthVisible(false);
      tunnelStateRef.current.revealAlpha = 1;
      tunnelStateRef.current.progress = 0;

      const tl = gsap.timeline();
      tunnelTlRef.current = tl;

      // Slow, deliberate, hypnotic forward glide down the curved neon railway pathway
      tl.to(tunnelStateRef.current, {
        progress: 1,
        duration: 6.4,
        ease: 'power1.inOut',
      });

      // Auth interface emerges organically DURING the final part of the tunnel (t = 4.2s)
      tl.call(
        () => {
          setAuthVisible(true);
        },
        [],
        4.2,
      );
    },
    [reducedMotion],
  );

  // ------------------------------------------------------------------
  // SCENE 3 -> SCENE 4: Organic transition into the surreal 3-eye world;
  //                     eyes keep animating live behind year selection.
  // ------------------------------------------------------------------
  const playEyesToYearSelect = useCallback(
    (instant = false) => {
      tunnelTlRef.current?.kill();
      eyesTlRef.current?.kill();
      setAuthVisible(false);
      setYearSelectVisible(false);
      setScene('eyes-year');
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';

      if (instant || reducedMotion) {
        eyesStateRef.current.reveal = 1;
        eyesStateRef.current.dimForText = 0.72;
        eyesStateRef.current.pulseBoost = 0;
        setYearSelectVisible(true);
        return;
      }

      eyesStateRef.current.reveal = 0;
      eyesStateRef.current.dimForText = 0;
      eyesStateRef.current.pulseBoost = 0.25;

      const tl = gsap.timeline();
      eyesTlRef.current = tl;

      // Scene 3: Surreal three-eye world dissolves in organically and breathes alone
      tl.to(eyesStateRef.current, {
        reveal: 1,
        duration: 1.85,
        ease: 'power2.inOut',
      });
      tl.to(
        eyesStateRef.current,
        {
          pulseBoost: 0,
          duration: 1.6,
          ease: 'sine.out',
        },
        0.5,
      );

      // Pure hypnotic beat letting the animated eyes command the full viewport
      tl.to({}, { duration: 0.95 });

      // Scene 4: Softly dim eyes just enough for crisp editorial contrast & reveal prompt
      tl.to(eyesStateRef.current, {
        dimForText: 0.72,
        duration: 0.85,
        ease: 'power2.out',
      });
      tl.call(
        () => {
          setYearSelectVisible(true);
        },
        [],
        '-=0.55',
      );
    },
    [reducedMotion],
  );

  // Check real server session on mount & honor protected routes
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlYear = Number(params.get('year'));
    const urlChambers = Number(params.get('chambers'));
    const hasValidUrlYear = Number.isInteger(urlYear) && urlYear >= 1000 && urlYear <= 9999;
    const hasValidChambers = Number.isInteger(urlChambers) && urlChambers >= 1 && urlChambers <= 12;
    const path = window.location.pathname;
    const wantsDiary = path.startsWith('/diary');
    const wantsCalendar = path.startsWith('/calendar');
    const wantsSignIn = path.startsWith('/signin') || path.startsWith('/register');

    let active = true;
    authApi
      .me()
      .then(({ user }) => {
        if (!active) return;
        setCurrentUser(user);
        if (wantsCalendar && hasValidUrlYear) {
          setSelectedYear(urlYear);
          eyePortalStateRef.current = {
            reveal: 1,
            dive: 1,
            calendarMode: 1,
            diaryFocus: 0,
            pulse: 0,
          };
          setEyeCalendarVisible(true);
          setScene('eye-calendar');
          document.documentElement.style.overflow = 'hidden';
          document.body.style.overflow = 'hidden';
        } else if (wantsDiary && hasValidUrlYear) {
          setSelectedYear(urlYear);
          if (hasValidChambers) setSelectedChambers(urlChambers);
          setScene('vault');
          document.documentElement.style.overflow = 'hidden';
          document.body.style.overflow = 'hidden';
        } else {
          window.history.replaceState({}, '', '/year');
          playEyesToYearSelect(true);
        }
      })
      .catch(() => {
        if (!active) return;
        setCurrentUser(null);
        if (wantsDiary || wantsCalendar) {
          window.history.replaceState({}, '', '/signin');
          playTunnelToAuth('signin', 'Please sign in to access your diary.', true);
        } else if (wantsSignIn) {
          playTunnelToAuth(path.startsWith('/register') ? 'register' : 'signin', '', true);
        } else {
          // Restore the original liquid-portal opening art first; clicking Enter launches Scene 1 tunnel!
          document.documentElement.style.overflow = '';
          document.body.style.overflow = '';
          if ('scrollRestoration' in window.history) {
            window.history.scrollRestoration = 'manual';
          }
          window.scrollTo(0, 0);
          setScene('liquid-intro');
        }
      })
      .finally(() => {
        if (active) setSessionChecked(true);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAuthenticated = useCallback(
    (user: AuthUser) => {
      setCurrentUser(user);
      setAuthNotice('');
      if (pendingQuickEntryRef.current) {
        pendingQuickEntryRef.current = false;
        setQuickEntryOpen(true);
        window.history.replaceState({}, '', '/year');
        playEyesToYearSelect(true);
        return;
      }
      window.history.replaceState({}, '', '/year');
      playEyesToYearSelect(false);
    },
    [playEyesToYearSelect],
  );

  const handleStartWritingYear = useCallback(
    (year: number) => {
      setSelectedYear(year);
      if (!reducedMotion) {
        gsap.to(eyesStateRef.current, {
          pulseBoost: 0.75,
          duration: 0.45,
          ease: 'power2.out',
          onComplete: () => {
            setYearSelectVisible(false);
            setScene('fire-ritual');
            document.documentElement.style.overflow = 'hidden';
            document.body.style.overflow = 'hidden';
            window.history.replaceState({}, '', `/ritual?year=${year}`);
          },
        });
      } else {
        setYearSelectVisible(false);
        setScene('fire-ritual');
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        window.history.replaceState({}, '', `/ritual?year=${year}`);
      }
    },
    [reducedMotion],
  );

  const handleContinueFromFireToVault = useCallback(() => {
    setBridgingFireToCosmic(true);
    setScene('cosmic-hands');
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    window.history.replaceState({}, '', `/chambers?year=${selectedYear}`);
  }, [selectedYear]);

  const handleCosmicPortalFullyOpen = useCallback(() => {
    setBridgingFireToCosmic(false);
  }, []);

  const handleSelectChambers = useCallback(
    (count: number) => {
      setSelectedChambers(count);
      setBridgingFireToCosmic(false);
      setBridgingCosmicToVault(true);
      setScene('vault');
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      window.history.replaceState({}, '', `/diary?year=${selectedYear}&chambers=${count}`);
    },
    [selectedYear],
  );

  const handleVaultPortalFullyOpen = useCallback(() => {
    setBridgingCosmicToVault(false);
  }, []);

  // EXIT THE VAULT -> Eye artwork emerges -> medium-speed journey into pupil -> Calendar
  const handleExitVaultToEye = useCallback(() => {
    eyePortalTlRef.current?.kill();
    setBridgingCosmicToVault(false);
    setEyeCalendarVisible(false);
    setBridgingVaultToEye(true);
    setScene('eye-calendar');
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    window.history.replaceState({}, '', `/calendar?year=${selectedYear}`);

    const st = eyePortalStateRef.current;
    if (reducedMotion) {
      st.reveal = 1;
      st.dive = 1;
      st.calendarMode = 1;
      st.diaryFocus = 0;
      st.pulse = 0;
      setBridgingVaultToEye(false);
      setEyeCalendarVisible(true);
      return;
    }

    st.reveal = 0;
    st.dive = 0;
    st.calendarMode = 0;
    st.diaryFocus = 0;
    st.pulse = 0;

    const tl = gsap.timeline();
    eyePortalTlRef.current = tl;

    // 1. Eye artwork emerges organically out of the melting face vault
    tl.to(st, {
      reveal: 1,
      duration: 1.35,
      ease: 'power2.inOut',
      onComplete: () => setBridgingVaultToEye(false),
    });

    // Brief beat taking in the complete eye artwork before pulling forward
    tl.to({}, { duration: 0.65 });

    // 2. Medium, controlled cinematic dive straight through the recursive iris & pupil
    tl.to(st, {
      dive: 1,
      duration: 5.4,
      ease: 'power2.inOut',
    });

    // 3. Passing through the pupil smoothly unfolds the living eye backdrop & calendar
    tl.to(
      st,
      {
        calendarMode: 1,
        duration: 1.25,
        ease: 'power2.out',
      },
      '-=0.95',
    );
    tl.call(
      () => {
        setEyeCalendarVisible(true);
      },
      [],
      '-=0.85',
    );
  }, [reducedMotion, selectedYear]);

  const handleReturnToVaultFromEye = useCallback(() => {
    eyePortalTlRef.current?.kill();
    setEyeCalendarVisible(false);
    setBridgingVaultToEye(false);
    setScene('vault');
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    window.history.replaceState({}, '', `/diary?year=${selectedYear}&chambers=${selectedChambers}`);
  }, [selectedYear, selectedChambers]);

  const handlePulseEyePortal = useCallback(() => {
    if (reducedMotion) return;
    gsap.fromTo(
      eyePortalStateRef.current,
      { pulse: 0.65 },
      { pulse: 0, duration: 0.75, ease: 'power2.out', overwrite: 'auto' },
    );
  }, [reducedMotion]);

  const handleEyeDiaryFocusChange = useCallback(
    (focused: boolean) => {
      gsap.to(eyePortalStateRef.current, {
        diaryFocus: focused ? 1 : 0,
        duration: reducedMotion ? 0 : 0.65,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    },
    [reducedMotion],
  );

  const handleChangeChambersFromVault = useCallback(() => {
    setBridgingCosmicToVault(false);
    setScene('cosmic-hands');
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    window.history.replaceState({}, '', `/chambers?year=${selectedYear}`);
  }, [selectedYear]);

  const handleBackFromCosmicToFire = useCallback(() => {
    setBridgingFireToCosmic(false);
    setScene('fire-ritual');
    window.history.replaceState({}, '', `/ritual?year=${selectedYear}`);
  }, [selectedYear]);

  const handleOpenCosmicDiaryBook = useCallback(() => {
    if (!currentUser || bookOverlayPhase !== 'closed') return;
    setBookOverlayPhase('portal');
  }, [currentUser, bookOverlayPhase]);

  const handleBookPortalComplete = useCallback(() => {
    setBookOverlayPhase('book');
  }, []);

  const handleCloseCosmicDiaryBook = useCallback(() => {
    setBookOverlayPhase('closed');
  }, []);

  const handleJumpToCalendarWriterFromBook = useCallback(() => {
    setBookOverlayPhase('closed');
    eyePortalTlRef.current?.kill();
    setBridgingVaultToEye(false);
    eyePortalStateRef.current = {
      reveal: 1,
      dive: 1,
      calendarMode: 1,
      diaryFocus: 0,
      pulse: 0,
    };
    setEyeCalendarVisible(true);
    setScene('eye-calendar');
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    window.history.replaceState({}, '', `/calendar?year=${selectedYear}`);
  }, [selectedYear]);

  const handleChangeYear = useCallback(() => {
    setBookOverlayPhase('closed');
    eyePortalTlRef.current?.kill();
    setEyeCalendarVisible(false);
    setBridgingVaultToEye(false);
    window.history.replaceState({}, '', '/year');
    playEyesToYearSelect(true);
  }, [playEyesToYearSelect]);

  const handleOpenQuickEntry = useCallback(() => {
    if (!currentUser) {
      pendingQuickEntryRef.current = true;
      playTunnelToAuth('signin', 'Sign in to fill your entry of the day.', true);
      return;
    }
    setQuickEntryOpen(true);
  }, [currentUser, playTunnelToAuth]);

  const handleCloseQuickEntry = useCallback(() => {
    setQuickEntryOpen(false);
  }, []);

  const handleQuickEntrySaved = useCallback(() => {
    setDiaryRefreshKey((k) => k + 1);
  }, []);

  const handleLogout = useCallback(async () => {
    setQuickEntryOpen(false);
    setAccountModalOpen(false);
    pendingQuickEntryRef.current = false;
    setBookOverlayPhase('closed');
    eyePortalTlRef.current?.kill();
    setEyeCalendarVisible(false);
    setBridgingVaultToEye(false);
    try {
      await authApi.logout();
    } catch {
      // Clear local session regardless
    }
    setCurrentUser(null);
    window.history.replaceState({}, '', '/signin');
    playTunnelToAuth('signin', 'You have been signed out.', true);
  }, [playTunnelToAuth]);

  const handleOpenLiquidIntro = useCallback(() => {
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    window.scrollTo(0, 0);
    portalStateRef.current.expandProgress = 0;
    portalStateRef.current.chamberProgress = 0;
    portalStateRef.current.resolutionFade = 0;
    setScene('liquid-intro');
  }, []);

  const handleExitLiquidIntro = useCallback(() => {
    if (currentUser) {
      window.history.replaceState({}, '', '/year');
      playEyesToYearSelect(true);
    } else {
      window.history.replaceState({}, '', '/');
      playTunnelToAuth('signin', '', false);
    }
  }, [currentUser, playEyesToYearSelect, playTunnelToAuth]);

  // ------------------------------------------------------------------
  // Preserved Liquid-Portal Opening Art effects (only active in 'liquid-intro')
  // ------------------------------------------------------------------
  const resetClosingText = useCallback(() => {
    textTlRef.current?.kill();
    textTlRef.current = null;
    textRevealedRef.current = false;

    const closing = closingRef.current;
    const sentenceEl = closingSentenceRef.current;
    const ruleEl = closingRuleRef.current;
    const btnEl = closingBtnRef.current;

    if (closing) gsap.set(closing, { opacity: 0, pointerEvents: 'none' });
    if (sentenceEl) {
      gsap.set(sentenceEl, { letterSpacing: '0.05em', y: 20 });
      const wordEls = sentenceEl.querySelectorAll<HTMLElement>('[data-inside-word]');
      if (wordEls.length) {
        gsap.set(wordEls, {
          opacity: 0,
          y: '118%',
          filter: reducedMotion ? 'none' : 'blur(14px)',
          scale: 1.05,
        });
      }
    }
    if (ruleEl) gsap.set(ruleEl, { scaleX: 0, opacity: 0 });
    if (btnEl) gsap.set(btnEl, { opacity: 0, y: 16, filter: reducedMotion ? 'none' : 'blur(4px)' });
    if (hudRef.current) gsap.set(hudRef.current, { opacity: 1, pointerEvents: 'auto' });
  }, [reducedMotion]);

  const handleReplayLiquidIntro = useCallback(() => {
    introTweenRef.current?.kill();
    textTlRef.current?.kill();
    gsap.killTweensOf(portalStateRef.current);
    resetClosingText();

    const finish = () => {
      portalStateRef.current.introProgress = 0;
      portalStateRef.current.expandProgress = 0;
      portalStateRef.current.chamberProgress = 0;
      portalStateRef.current.resolutionFade = 0;
      if (scrollTlRef.current) scrollTlRef.current.progress(0);
      ScrollTrigger.refresh(true);
      if (scrollCueRef.current) gsap.set(scrollCueRef.current, { y: 0, opacity: 1 });
      if (reducedMotion) {
        portalStateRef.current.introProgress = 1;
        return;
      }
      introTweenRef.current = gsap.to(portalStateRef.current, {
        introProgress: 1,
        duration: 2.15,
        ease: 'power3.inOut',
        delay: 0.08,
      });
    };

    const y = window.scrollY || document.documentElement.scrollTop || 0;
    if (y > 12 && lenisRef.current && !reducedMotion) {
      lenisRef.current.scrollTo(0, {
        duration: Math.min(1.15, Math.max(0.55, y / 2800)),
        lock: true,
        onComplete: () => window.requestAnimationFrame(finish),
      });
    } else {
      window.scrollTo(0, 0);
      window.requestAnimationFrame(finish);
    }
  }, [reducedMotion, resetClosingText]);

  const playClosingText = useCallback(() => {
    if (textRevealedRef.current) return;
    textRevealedRef.current = true;
    textTlRef.current?.kill();

    const closing = closingRef.current;
    const sentenceEl = closingSentenceRef.current;
    const ruleEl = closingRuleRef.current;
    const btnEl = closingBtnRef.current;
    if (!closing || !sentenceEl) return;

    const wordEls = sentenceEl.querySelectorAll<HTMLElement>('[data-inside-word]');
    if (reducedMotion) {
      gsap.set(closing, { opacity: 1, pointerEvents: 'auto' });
      gsap.set(sentenceEl, { letterSpacing: '-0.042em', y: 0 });
      gsap.set(wordEls, { opacity: 1, y: '0%', filter: 'none', scale: 1 });
      if (ruleEl) gsap.set(ruleEl, { scaleX: 1, opacity: 0.6 });
      if (btnEl) gsap.set(btnEl, { opacity: 1, y: 0, filter: 'none' });
      return;
    }

    const tl = gsap.timeline();
    textTlRef.current = tl;
    tl.to({}, { duration: 0.48 });
    tl.to(closing, { opacity: 1, pointerEvents: 'auto', duration: 0.16, ease: 'power2.out' });
    tl.fromTo(
      sentenceEl,
      { letterSpacing: '0.045em', y: 20 },
      { letterSpacing: '-0.042em', y: 0, duration: 1.45, ease: 'power3.out' },
      '<',
    );
    tl.fromTo(
      wordEls,
      { opacity: 0, y: '118%', filter: 'blur(14px)', scale: 1.05 },
      {
        opacity: 1,
        y: '0%',
        filter: 'blur(0px)',
        scale: 1,
        duration: 0.96,
        ease: 'power4.out',
        stagger: 0.068,
        clearProps: 'filter',
      },
      '<',
    );
    if (ruleEl) {
      tl.fromTo(
        ruleEl,
        { scaleX: 0, opacity: 0 },
        { scaleX: 1, opacity: 0.6, duration: 0.72, ease: 'power3.out' },
        '-=0.35',
      );
    }
    if (btnEl) {
      tl.fromTo(
        btnEl,
        { opacity: 0, y: 16, filter: 'blur(4px)' },
        { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.64, ease: 'power3.out', clearProps: 'filter' },
        '-=0.45',
      );
    }
    if (hudRef.current) {
      tl.to(hudRef.current, { opacity: 0, pointerEvents: 'none', duration: 0.35 }, 0);
    }
  }, [reducedMotion]);

  useEffect(() => {
    if (scene !== 'liquid-intro' || !sessionChecked || reducedMotion) return;
    const lenis = new Lenis({
      duration: 1.3,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.4,
    });
    lenisRef.current = lenis;
    lenis.scrollTo(0, { immediate: true });
    lenis.on('scroll', () => ScrollTrigger.update());
    const onTick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);
    const rafRefresh = window.requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => {
      window.cancelAnimationFrame(rafRefresh);
      gsap.ticker.remove(onTick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [scene, sessionChecked, reducedMotion]);

  useEffect(() => {
    if (scene !== 'liquid-intro' || !sessionChecked) return;
    const track = trackRef.current;
    const scrollCue = scrollCueRef.current;
    if (!track) return;

    resetClosingText();
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: track,
          start: 'top top',
          end: 'bottom bottom',
          scrub: reducedMotion ? true : 0.72,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            if (self.progress >= 0.84 && !textRevealedRef.current) playClosingText();
            else if (self.progress < 0.77 && textRevealedRef.current) resetClosingText();
          },
        },
      });
      scrollTlRef.current = tl;
      tl.to(portalStateRef.current, { expandProgress: 1, ease: 'power2.inOut', duration: 0.3 }, 0);
      if (scrollCue) tl.to(scrollCue, { opacity: 0, y: 12, duration: 0.08 }, 0);
      tl.to(portalStateRef.current, { chamberProgress: 1, ease: 'power1.inOut', duration: 0.46 }, 0.22);
      tl.to(portalStateRef.current, { resolutionFade: 0.9, ease: 'power2.inOut', duration: 0.13 }, 0.64);
      tl.to({}, { duration: 0.23 }, 0.77);
    }, track);

    const rafId = window.requestAnimationFrame(() => ScrollTrigger.refresh(true));

    return () => {
      window.cancelAnimationFrame(rafId);
      scrollTlRef.current = null;
      textTlRef.current?.kill();
      ctx.revert();
    };
  }, [scene, sessionChecked, reducedMotion, playClosingText, resetClosingText]);

  const handleRevealStart = useCallback(() => {
    introTweenRef.current?.kill();
    if (reducedMotion) {
      portalStateRef.current.introProgress = 1;
      return;
    }
    portalStateRef.current.introProgress = 0;
    introTweenRef.current = gsap.to(portalStateRef.current, {
      introProgress: 1,
      duration: 2.15,
      ease: 'power3.inOut',
      delay: 0.08,
    });
  }, [reducedMotion]);

  useEffect(() => {
    return () => {
      tunnelTlRef.current?.kill();
      eyesTlRef.current?.kill();
      introTweenRef.current?.kill();
      textTlRef.current?.kill();
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, []);

  if (!sessionChecked) {
    return <div className="app-boot-black" aria-label="Loading" />;
  }

  return (
    <div className="portal-app">
      {/* Subtle cursor-reactive grain wake */}
      <GrainCursorOverlay disabled={reducedMotion || isTouch} />

      {/* ================================================================
          SCENE 1 & 2 — SLOW CURVED NEON RAILWAY TUNNEL -> EXPERIMENTAL AUTH
          ================================================================ */}
      {scene === 'tunnel-auth' && (
        <>
          <RailwayTunnelTransition
            active
            stateRef={tunnelStateRef}
            reducedMotion={reducedMotion}
          />
          <SignInOverlay
            visible={authVisible}
            initialMode={authMode}
            notice={authNotice}
            reducedMotion={reducedMotion}
            onAuthenticated={handleAuthenticated}
            onBackToDiary={handleOpenLiquidIntro}
            onReplayTunnel={() => playTunnelToAuth(authMode, '', false)}
          />
        </>
      )}

      {/* ================================================================
          SCENE 3 & 4 — SURREAL 3-EYE GLSL WORLD -> "WHICH YEAR ARE WE OPENING?"
          (The surreal eyes stay continuously animated behind Scene 4!)
          ================================================================ */}
      {scene === 'eyes-year' && currentUser && (
        <>
          <SurrealEyesCanvas
            active
            stateRef={eyesStateRef}
            reducedMotion={reducedMotion}
          />
          <YearSelectOverlay
            visible={yearSelectVisible}
            user={currentUser}
            reducedMotion={reducedMotion}
            onStartWriting={handleStartWritingYear}
            onLogout={handleLogout}
            onViewLiquidIntro={handleOpenLiquidIntro}
            onOpenAccount={() => setAccountModalOpen(true)}
          />
        </>
      )}

      {/* ================================================================
          SCENE 5 — THE FIRE RITUAL (stays alive underneath during ENTER portal bridge!)
          ================================================================ */}
      {(scene === 'fire-ritual' || (scene === 'cosmic-hands' && bridgingFireToCosmic)) &&
        currentUser && (
          <FireRitualScene
            selectedYear={selectedYear}
            reducedMotion={reducedMotion}
            onChangeYear={handleChangeYear}
            onContinueToVaultEndpoint={handleContinueFromFireToVault}
          />
        )}

      {/* ================================================================
          SCENE 6 — THE COSMIC HANDS (stays alive underneath during Vault bridge!)
          ================================================================ */}
      {(scene === 'cosmic-hands' || (scene === 'vault' && bridgingCosmicToVault)) &&
        currentUser && (
          <CosmicHandsScene
            selectedYear={selectedYear}
            reducedMotion={reducedMotion}
            onSelectChambers={handleSelectChambers}
            onBackToFire={handleBackFromCosmicToFire}
            onPortalFullyOpen={handleCosmicPortalFullyOpen}
          />
        )}

      {/* ================================================================
          SCENE 7 — THE NEON MEMORY VAULT (stays alive while Eye Portal emerges!)
          ================================================================ */}
      {(scene === 'vault' || (scene === 'eye-calendar' && bridgingVaultToEye)) && currentUser && (
        <NeonMemoryVault
          user={currentUser}
          selectedYear={selectedYear}
          chamberCount={selectedChambers}
          reducedMotion={reducedMotion}
          onPortalFullyOpen={handleVaultPortalFullyOpen}
          onExitVaultToEye={handleExitVaultToEye}
          onChangeChambers={handleChangeChambersFromVault}
          onChangeYear={handleChangeYear}
          onLogout={handleLogout}
        />
      )}

      {/* ================================================================
          SCENE 8 & 9 — RECURSIVE EYE PORTAL -> SELECTED YEAR CALENDAR -> DIARY
          ================================================================ */}
      {scene === 'eye-calendar' && currentUser && (
        <div className="ep-scene-host">
          <EyePortalCanvas stateRef={eyePortalStateRef} reducedMotion={reducedMotion} />
          <EyeCalendarDiary
            key={`cal-${diaryRefreshKey}`}
            visible={eyeCalendarVisible}
            user={currentUser}
            selectedYear={selectedYear}
            reducedMotion={reducedMotion}
            onPulseEye={handlePulseEyePortal}
            onDiaryFocusChange={handleEyeDiaryFocusChange}
            onReturnToVault={handleReturnToVaultFromEye}
            onChangeYear={handleChangeYear}
            onLogout={handleLogout}
          />
        </div>
      )}

      {/* ================================================================
          PRESERVED LIQUID-PORTAL OPENING ART (Accessible via "Opening Art")
          ================================================================ */}
      {scene === 'liquid-intro' && (
        <>
          <PortalPreloader
            progress={loadProgress}
            ready={assetsReady}
            onRevealStart={handleRevealStart}
          />
          <LiquidPortalCanvas
            stateRef={portalStateRef}
            reducedMotion={reducedMotion}
            onLoadProgress={setLoadProgress}
            onReady={() => setAssetsReady(true)}
          />
          <header ref={hudRef} className="portal-hud">
            <div className="hud-spacer" aria-hidden="true" />
            <button
              type="button"
              className="hud-replay-btn"
              onClick={handleReplayLiquidIntro}
              aria-label="Replay opening animation"
            >
              <span className="hud-corner tl" aria-hidden="true" />
              <span className="hud-corner tr" aria-hidden="true" />
              <span className="hud-corner bl" aria-hidden="true" />
              <span className="hud-corner br" aria-hidden="true" />
              Replay Opening
            </button>
          </header>
          <div ref={scrollCueRef} className="portal-scroll-cue" aria-hidden="true">
            <span className="scroll-cue-label">Scroll</span>
            <span className="scroll-cue-line" />
          </div>
          <div ref={closingRef} className="portal-closing-layer">
            <p
              ref={closingSentenceRef}
              className="portal-closing-sentence"
              aria-label={OPENING_TEXT}
            >
              {closingWords.map((word, idx) => (
                <span key={`${word}-${idx}`} className="inside-word-mask" aria-hidden="true">
                  <span data-inside-word className="inside-word">
                    {word}
                  </span>
                </span>
              ))}
            </p>
            <span ref={closingRuleRef} className="portal-closing-rule" aria-hidden="true" />
            <div ref={closingBtnRef} className="portal-closing-actions">
              <button
                type="button"
                className="portal-enter-btn"
                onClick={handleExitLiquidIntro}
              >
                {currentUser ? 'Choose Year' : 'Enter'}
              </button>
              <button
                type="button"
                className="portal-closing-btn"
                onClick={handleReplayLiquidIntro}
              >
                Replay Opening
              </button>
            </div>
          </div>
          <div ref={trackRef} className="portal-scroll-track" aria-hidden="true" />
        </>
      )}
      {/* ================================================================
          PERSISTENT "VIEW YOUR DIARY" TRIGGER (every major authenticated screen)
          ================================================================ */}
      {currentUser &&
        scene !== 'tunnel-auth' &&
        scene !== 'liquid-intro' &&
        bookOverlayPhase === 'closed' && (
          <button
            type="button"
            className="cb-persistent-trigger"
            onClick={handleOpenCosmicDiaryBook}
            aria-label="View your diary in the cosmic book"
          >
            <span className="cb-persistent-sweep" aria-hidden="true" />
            <span className="cb-persistent-label">View Your Diary</span>
          </button>
        )}

      {/* ================================================================
          COSMIC DOORWAY PORTAL -> INFINITE TUNNEL -> EMERGING 3D DIARY BOOK
          (Book mounts right at vanishing point and opens along ONE shared timeline!)
          ================================================================ */}
      {currentUser && bookOverlayPhase !== 'closed' && (
        <div className="cb-overlay-host">
          <CosmicBookPortal
            phase={bookOverlayPhase}
            reducedMotion={reducedMotion}
            timelineStateRef={bookTimelineRef}
            onPortalComplete={handleBookPortalComplete}
          />
          <CosmicDiaryBook
            user={currentUser}
            selectedYear={selectedYear}
            reducedMotion={reducedMotion}
            isInteractive={bookOverlayPhase === 'book'}
            timelineStateRef={bookTimelineRef}
            onReturn={handleCloseCosmicDiaryBook}
            onOpenCalendarWriter={handleJumpToCalendarWriterFromBook}
            onLogout={handleLogout}
          />
        </div>
      )}

      {/* ================================================================
          PERMANENT GLOBAL SHORTCUT: "FILL YOUR ENTRY OF THE DAY" (ALL pages!)
          ================================================================ */}
      {!quickEntryOpen && (
        <button
          type="button"
          className="qe-floating-trigger"
          onClick={handleOpenQuickEntry}
          aria-label="Fill your entry of the day"
        >
          <span className="qe-trigger-label">fill your entry of the day</span>
        </button>
      )}

      {quickEntryOpen && currentUser && (
        <QuickEntryShortcut
          user={currentUser}
          selectedYear={selectedYear}
          reducedMotion={reducedMotion}
          onClose={handleCloseQuickEntry}
          onEntrySaved={handleQuickEntrySaved}
          onUnauthorized={handleLogout}
        />
      )}

      {currentUser &&
        scene !== 'tunnel-auth' &&
        scene !== 'liquid-intro' &&
        scene !== 'eyes-year' &&
        bookOverlayPhase === 'closed' &&
        !quickEntryOpen &&
        !accountModalOpen && (
          <button
            type="button"
            className="acct-floating-trigger"
            onClick={() => setAccountModalOpen(true)}
            aria-label="Account and privacy settings"
          >
            account &amp; privacy
          </button>
        )}

      {accountModalOpen && currentUser && (
        <AccountPrivacyModal
          user={currentUser}
          onClose={() => setAccountModalOpen(false)}
          onYearDeleted={() => setDiaryRefreshKey((k) => k + 1)}
          onAccountDeleted={() => {
            setAccountModalOpen(false);
            setQuickEntryOpen(false);
            setBookOverlayPhase('closed');
            setCurrentUser(null);
            window.history.replaceState({}, '', '/signin');
            playTunnelToAuth('signin', 'Your account and diary data have been permanently deleted.', true);
          }}
        />
      )}
    </div>
  );
};

export default App;
