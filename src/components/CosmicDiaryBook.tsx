import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Disc3,
  ExternalLink,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ApiError, authApi, type AuthUser, type DiaryEntry } from '../lib/authApi';
import type { DiarySoundtrack } from '../lib/spotify';
import type { BookPortalUniformState } from './CosmicBookPortal';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['s', 'm', 't', 'w', 't', 'f', 's'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface BookPage {
  key: string;
  entryId: number | null;
  entryDate: string | null; // YYYY-MM-DD
  dateDisplay: string;
  weekday: string;
  title: string;
  text: string;
  continued: boolean;
  pageNumber: number;
  isIntro?: boolean;
  soundtrack?: DiarySoundtrack | null;
}

interface FlipState {
  dir: 'next' | 'prev';
  fromSpread: number;
  toSpread: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateLong(dateKey: string): { display: string; weekday: string } {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = Number(dStr);
  const dt = new Date(Date.UTC(2000, m, d));
  dt.setUTCFullYear(y, m, d);
  return {
    display: `${MONTH_NAMES[m]} ${d}, ${y}`,
    weekday: WEEKDAY_LONG[dt.getUTCDay()],
  };
}

function getDaysInMonth(year: number, monthIdx: number): number {
  const d = new Date(Date.UTC(2000, monthIdx + 1, 0));
  d.setUTCFullYear(year, monthIdx + 1, 0);
  return d.getUTCDate();
}

function getFirstWeekday(year: number, monthIdx: number): number {
  const d = new Date(Date.UTC(2000, monthIdx, 1));
  d.setUTCFullYear(year, monthIdx, 1);
  return d.getUTCDay();
}

/** Splits long saved diary entries naturally along paragraph/sentence boundaries across book pages */
function paginateEntryText(body: string, maxChars = 640): string[] {
  const cleaned = body.trim();
  if (!cleaned) return [''];
  if (cleaned.length <= maxChars) return [cleaned];

  const paragraphs = cleaned.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).trim().length <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
      continue;
    }
    flush();
    if (para.length <= maxChars) {
      current = para;
      continue;
    }
    // Split oversized paragraph gently by word boundaries
    const words = para.split(/\s+/);
    for (const word of words) {
      if ((current + ' ' + word).trim().length <= maxChars) {
        current = current ? `${current} ${word}` : word;
      } else {
        flush();
        current = word;
      }
    }
  }
  flush();
  return chunks.length ? chunks : [cleaned];
}

/** Subtle Web Audio API paper-rustle sound effect (zero external asset needed!) */
function playPaperFlipSound(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const duration = 0.24;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * env * 0.22;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2400, ctx.currentTime + duration * 0.55);
    filter.frequency.exponentialRampToValueAtTime(750, ctx.currentTime + duration);
    filter.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  } catch {
    // Audio silently skipped when browser blocks autoplay
  }
}

interface CosmicDiaryBookProps {
  user: AuthUser;
  selectedYear: number;
  reducedMotion: boolean;
  isInteractive: boolean;
  timelineStateRef: React.MutableRefObject<BookPortalUniformState>;
  onReturn: () => void;
  onOpenCalendarWriter: () => void;
  onLogout: () => void;
}

export const CosmicDiaryBook: React.FC<CosmicDiaryBookProps> = ({
  user,
  selectedYear,
  reducedMotion,
  isInteractive,
  timelineStateRef,
  onReturn,
  onOpenCalendarWriter,
  onLogout,
}) => {
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [yearScope, setYearScope] = useState<'selected' | 'all'>('all');

  const [spreadIndex, setSpreadIndex] = useState(0);
  const [flip, setFlip] = useState<FlipState | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showFullArtSpread, setShowFullArtSpread] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [calYear, setCalYear] = useState(selectedYear);
  const [calMonth, setCalMonth] = useState(() =>
    new Date().getFullYear() === selectedYear ? new Date().getMonth() : 0,
  );

  const bookWrapRef = useRef<HTMLDivElement | null>(null);
  const bookObjRef = useRef<HTMLDivElement | null>(null);
  const frontCoverRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);
  const leftPageWrapRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const swipeStartRef = useRef<number | null>(null);
  const tiltRef = useRef({ rx: 0, ry: 0, sheenX: 50, sheenY: 50 });

  // Load real persisted SQLite diary entries for the signed-in user
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    authApi
      .listDiary()
      .then((res) => {
        if (!active) return;
        // Sort chronologically (oldest -> newest) so reading flows like a real physical book!
        const sorted = [...res.entries].sort((a, b) =>
          a.entryDate === b.entryDate ? a.id - b.id : a.entryDate.localeCompare(b.entryDate),
        );
        setEntries(sorted);
        // If user has entries in selectedYear, default to showing selectedYear cleanly
        const hasInSelected = sorted.some((e) => e.entryDate.startsWith(`${selectedYear}-`));
        setYearScope(hasInSelected ? 'selected' : 'all');
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load your diary.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, onLogout]);

  // Synchronized 60fps physical emergence from tunnel vanishing point -> 3D cover opening!
  useEffect(() => {
    let rafId = 0;

    const update = () => {
      const st = timelineStateRef.current;
      const wrap = bookWrapRef.current;
      const obj = bookObjRef.current;
      const frontCover = frontCoverRef.current;
      const leftWrap = leftPageWrapRef.current;
      const hud = hudRef.current;
      const foot = footerRef.current;

      const vis = st.bookVisibility;
      const app = st.bookApproach;
      const cov = st.coverOpen;
      const hudA = st.hudFade;

      if (wrap) {
        wrap.style.opacity = String(vis);
        // Tiny closed book starts deep inside the infinite vanishing point & travels toward viewer!
        const scale = 0.055 + app * 0.945;
        const shiftX = (1 - cov) * -24.5; // Centers closed right-hand cover on exact vanishing point!
        const shiftY = (1 - app) * 4;
        const rotX = (1 - app) * 20;
        const rotY = (1 - app) * -14;
        const depthZ = (1 - app) * -680;
        const blurPx = (1 - Math.min(1, app * 2.2)) * 4.5;
        wrap.style.transform = `translate3d(${shiftX}%, ${shiftY}%, ${depthZ}px) scale(${scale})`;
        wrap.style.filter = blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : 'none';

        if (obj) {
          const t = tiltRef.current;
          const activeRx = isInteractive ? t.rx : 0;
          const activeRy = isInteractive ? t.ry : 0;
          obj.style.transform = `rotateX(${(rotX + activeRx).toFixed(2)}deg) rotateY(${(rotY + activeRy).toFixed(2)}deg)`;
          obj.style.setProperty('--sheen-x', `${t.sheenX}%`);
          obj.style.setProperty('--sheen-y', `${t.sheenY}%`);
        }
      }

      // Hide left side of hardcover & page stack while closed so it reads as ONE solid closed book!
      if (obj) {
        const leftClip = (1 - cov) * 50;
        const backCover = obj.querySelector<HTMLElement>('.cb-book-cover');
        const leftStack = obj.querySelector<HTMLElement>('.cb-page-stack.is-left');
        if (backCover) backCover.style.clipPath = leftClip > 0.2 ? `inset(0 0 0 ${leftClip.toFixed(1)}%)` : 'none';
        if (leftStack) leftStack.style.opacity = cov > 0.45 ? String(Math.min(1, (cov - 0.45) / 0.3)) : '0';
      }

      // Physical front cover swings open smoothly along the central spine (0deg -> -180deg)
      if (frontCover) {
        const angle = -cov * 180;
        frontCover.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
        frontCover.style.opacity = cov >= 0.985 ? '0' : '1';
        frontCover.style.pointerEvents = 'none';
      }

      // Keep left page tucked cleanly until front cover begins swinging past spine
      if (leftWrap) {
        const leftVis = Math.max(0, Math.min(1, (cov - 0.36) / 0.25));
        leftWrap.style.opacity = String(leftVis);
      }

      if (hud) hud.style.opacity = String(hudA);
      if (foot) foot.style.opacity = String(hudA);

      rafId = requestAnimationFrame(update);
    };

    rafId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafId);
  }, [timelineStateRef, isInteractive]);

  const visibleEntries = useMemo(() => {
    if (yearScope === 'selected') {
      return entries.filter((e) => e.entryDate.startsWith(`${String(selectedYear).padStart(4, '0')}-`));
    }
    return entries;
  }, [entries, yearScope, selectedYear]);

  // Build ordered physical book pages from REAL saved entries (never inventing memories!)
  const pages = useMemo<BookPage[]>(() => {
    if (visibleEntries.length === 0) {
      return [
        {
          key: 'intro-empty',
          entryId: null,
          entryDate: null,
          dateDisplay: `${selectedYear}`,
          weekday: 'Your Year Archive',
          title: 'The pages await your memories',
          text: `No diary entries have been saved yet${
            yearScope === 'selected' ? ` for ${selectedYear}` : ''
          }.\n\nOpen the calendar to choose a date and write your first memory — every entry you save will appear here inside this book.`,
          continued: false,
          pageNumber: 1,
          isIntro: true,
        },
      ];
    }

    const out: BookPage[] = [];
    let pnum = 1;
    for (const entry of visibleEntries) {
      const { display, weekday } = formatDateLong(entry.entryDate);
      const chunks = paginateEntryText(entry.body, 640);
      chunks.forEach((chunk, idx) => {
        out.push({
          key: `${entry.id}-${idx}`,
          entryId: entry.id,
          entryDate: entry.entryDate,
          dateDisplay: display,
          weekday,
          title: entry.title,
          text: chunk,
          continued: idx > 0,
          pageNumber: pnum++,
          soundtrack: idx === 0 ? entry.soundtrack ?? null : null,
        });
      });
    }
    return out;
  }, [visibleEntries, selectedYear, yearScope]);

  const totalSpreads = Math.max(1, Math.ceil(pages.length / 2));

  useEffect(() => {
    if (spreadIndex >= totalSpreads) {
      setSpreadIndex(Math.max(0, totalSpreads - 1));
    }
  }, [spreadIndex, totalSpreads]);

  // Distinct sorted entry dates for Previous / Next Day navigation
  const distinctDates = useMemo(() => {
    const set = new Set<string>();
    for (const e of visibleEntries) set.add(e.entryDate);
    return Array.from(set).sort();
  }, [visibleEntries]);

  const allEntryDateCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of entries) {
      map[e.entryDate] = (map[e.entryDate] ?? 0) + 1;
    }
    return map;
  }, [entries]);

  const goToSpread = useCallback(
    (target: number) => {
      if (flip || target < 0 || target >= totalSpreads || target === spreadIndex) return;
      const dir: 'next' | 'prev' = target > spreadIndex ? 'next' : 'prev';
      if (soundEnabled) playPaperFlipSound(audioCtxRef);

      if (reducedMotion) {
        setSpreadIndex(target);
        return;
      }

      setFlip({ dir, fromSpread: spreadIndex, toSpread: target });
      window.setTimeout(() => {
        setSpreadIndex(target);
        setFlip(null);
      }, 680);
    },
    [flip, totalSpreads, spreadIndex, soundEnabled, reducedMotion],
  );

  // Jump directly to a particular saved date
  const jumpToDate = (dateKey: string) => {
    // Switch scope to 'all' if user clicks an entry outside selectedYear
    if (yearScope === 'selected' && !dateKey.startsWith(`${String(selectedYear).padStart(4, '0')}-`)) {
      setYearScope('all');
      setCalOpen(false);
      return;
    }
    const pageIdx = pages.findIndex((p) => p.entryDate === dateKey);
    if (pageIdx >= 0) {
      const targetSpread = Math.floor(pageIdx / 2);
      setCalOpen(false);
      if (targetSpread !== spreadIndex) {
        goToSpread(targetSpread);
      }
    }
  };

  // Current spread left/right page content
  const activeLeft = pages[spreadIndex * 2] ?? null;
  const activeRight = pages[spreadIndex * 2 + 1] ?? null;
  const currentDateKey = activeLeft?.entryDate ?? activeRight?.entryDate ?? null;
  const curDateIdx = currentDateKey ? distinctDates.indexOf(currentDateKey) : -1;

  const stepDay = (delta: number) => {
    if (distinctDates.length === 0) return;
    const nextIdx =
      curDateIdx < 0
        ? 0
        : Math.max(0, Math.min(distinctDates.length - 1, curDateIdx + delta));
    jumpToDate(distinctDates[nextIdx]);
  };

  // Keyboard navigation (Left / Right arrows, Escape closes calendar or returns)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goToSpread(spreadIndex + 1);
      else if (e.key === 'ArrowLeft') goToSpread(spreadIndex - 1);
      else if (e.key === 'Escape') {
        if (calOpen) setCalOpen(false);
        else onReturn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToSpread, spreadIndex, calOpen, onReturn]);

  // Subtle holographic cover tilt responding to pointer parallax
  const handleBookPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || calOpen || !isInteractive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    tiltRef.current = {
      rx: (0.5 - py) * 5.2,
      ry: (px - 0.5) * 6.4,
      sheenX: px * 100,
      sheenY: py * 100,
    };
  };

  const handleBookPointerLeave = () => {
    tiltRef.current = { rx: 0, ry: 0, sheenX: 50, sheenY: 50 };
  };

  const handleTouchSwipeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeStartRef.current = e.clientX;
  };
  const handleTouchSwipeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeStartRef.current === null) return;
    const dx = e.clientX - swipeStartRef.current;
    swipeStartRef.current = null;
    if (dx < -48) goToSpread(spreadIndex + 1);
    else if (dx > 48) goToSpread(spreadIndex - 1);
  };

  // Compute pages shown on static base vs rotating 3D leaf during page flip
  const baseLeft = flip
    ? flip.dir === 'prev'
      ? pages[flip.toSpread * 2] ?? null
      : pages[flip.fromSpread * 2] ?? null
    : activeLeft;
  const baseRight = flip
    ? flip.dir === 'next'
      ? pages[flip.toSpread * 2 + 1] ?? null
      : pages[flip.fromSpread * 2 + 1] ?? null
    : activeRight;
  const leafFront = flip
    ? flip.dir === 'next'
      ? pages[flip.fromSpread * 2 + 1] ?? null
      : pages[flip.fromSpread * 2] ?? null
    : null;
  const leafBack = flip
    ? flip.dir === 'next'
      ? pages[flip.toSpread * 2] ?? null
      : pages[flip.toSpread * 2 + 1] ?? null
    : null;

  const renderPageContent = (page: BookPage | null, side: 'left' | 'right') => {
    if (!page) {
      return <div className={`cb-page-inner is-blank is-${side}`} />;
    }
    return (
      <div className={`cb-page-inner is-${side}`}>
        <div className="cb-page-date-block">
          <span className="cb-page-weekday">{page.weekday}</span>
          <h2 className="cb-page-date">{page.dateDisplay}</h2>
        </div>

        <article className="cb-page-article">
          {page.title && !page.continued && (
            <h3 className="cb-page-entry-title">{page.title}</h3>
          )}
          {page.continued && (
            <span className="cb-page-cont-note">continued — {page.title}</span>
          )}
          <div className="cb-page-body">
            {page.text.split(/\n{2,}/).map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>
          {page.isIntro && (
            <button
              type="button"
              className="cb-empty-cta"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCalendarWriter();
              }}
            >
              Open Calendar to Write
            </button>
          )}
        </article>

        {page.soundtrack && (
          <div className="cb-soundtrack-note">
            {page.soundtrack.artworkUrl ? (
              <img src={page.soundtrack.artworkUrl} alt="" className="cb-st-art" />
            ) : (
              <span className="cb-st-vinyl-badge" aria-hidden="true">
                <Disc3 size={16} />
              </span>
            )}
            <div className="cb-st-meta">
              <span className="cb-st-title">{page.soundtrack.title}</span>
              <span className="cb-st-artist">{page.soundtrack.artist}</span>
            </div>
            <a
              href={page.soundtrack.spotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="cb-st-link"
              onClick={(e) => e.stopPropagation()}
              aria-label={`Open ${page.soundtrack.title} on Spotify`}
              title="Listen on Spotify"
            >
              <Disc3 size={13} className="cb-st-spin-icon" />
              <ExternalLink size={11} />
            </a>
          </div>
        )}

        <footer className="cb-page-footer">
          <span className="cb-page-num">{page.pageNumber}</span>
        </footer>
      </div>
    );
  };

  // Discreet calendar jump grid
  const calDaysInMonth = getDaysInMonth(calYear, calMonth);
  const calFirstDay = getFirstWeekday(calYear, calMonth);
  const calCells: Array<number | null> = [
    ...Array.from({ length: calFirstDay }, () => null),
    ...Array.from({ length: calDaysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div
      className="cb-book-shell"
      aria-label="Cosmic Diary open book"
      onPointerMove={handleBookPointerMove}
      onPointerLeave={handleBookPointerLeave}
    >
      {/* Top discreet navigation HUD */}
      <header ref={hudRef} className="cb-book-hud" style={{ pointerEvents: isInteractive ? 'auto' : 'none' }}>
        <div className="cb-hud-group">
          <button type="button" className="cb-hud-btn" onClick={onReturn}>
            <ArrowLeft size={13} strokeWidth={1.6} />
            return
          </button>
          <span className="cb-hud-user">@{user.username}</span>
        </div>

        <div className="cb-hud-center-meta">
          {currentDateKey ? (
            <span className="cb-current-indicator">
              {formatDateLong(currentDateKey).display}
            </span>
          ) : (
            <span className="cb-current-indicator">{selectedYear} Diary</span>
          )}
        </div>

          <div className="cb-hud-group">
          <button
            type="button"
            className={`cb-hud-btn ${showFullArtSpread ? 'is-active' : ''}`}
            onClick={() => setShowFullArtSpread((v) => !v)}
            title="Toggle full recoloured artwork spread vs reading pages"
          >
            {showFullArtSpread ? 'read pages' : 'artwork'}
          </button>
          <button
            type="button"
            className="cb-hud-btn"
            onClick={() => setYearScope((s) => (s === 'selected' ? 'all' : 'selected'))}
            title="Toggle between selected year and all saved years"
          >
            {yearScope === 'selected' ? `${selectedYear}` : 'all years'}
          </button>
          <button
            type="button"
            className={`cb-hud-btn ${calOpen ? 'is-active' : ''}`}
            onClick={() => setCalOpen((v) => !v)}
            aria-expanded={calOpen}
          >
            <Calendar size={13} strokeWidth={1.6} />
            index
          </button>
          <button
            type="button"
            className="cb-hud-icon-btn"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Mute page turn sound' : 'Unmute page turn sound'}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
        </div>
      </header>

      {/* Main 3D Open Cosmic Diary Book */}
      <main className="cb-book-stage">
        {loading ? (
          <p className="cb-loading-note">Opening your pages…</p>
        ) : error ? (
          <p className="cb-error-note" role="alert">
            {error}
          </p>
        ) : (
          <div
            ref={bookWrapRef}
            className="cb-book-perspective"
            style={{ opacity: isInteractive ? 1 : 0 }}
            onPointerDown={handleTouchSwipeStart}
            onPointerUp={handleTouchSwipeEnd}
          >
            <div ref={bookObjRef} className="cb-book-object">
              {/* Midnight-violet holographic hardcover with embossed celestial filigree */}
              <div className="cb-book-cover" aria-hidden="true">
                <span className="cb-cover-sheen" />
                <span className="cb-corner tl" />
                <span className="cb-corner tr" />
                <span className="cb-corner bl" />
                <span className="cb-corner br" />
              </div>

              {/* Layered page-edge thickness stacks */}
              <div className="cb-page-stack is-left" aria-hidden="true" />
              <div className="cb-page-stack is-right" aria-hidden="true" />

              {/* Open dual-page spread (EXACT reference woodcut artwork recoloured in cosmic violet/magenta/blue!) */}
              <div className={`cb-spread ${showFullArtSpread ? 'is-full-art' : ''}`}>
                {/* Left static base page (tucked underneath while front cover is closed) */}
                <div
                  ref={leftPageWrapRef}
                  className={`cb-page cb-page-left ${spreadIndex > 0 ? 'is-flippable' : ''}`}
                  onClick={() => isInteractive && spreadIndex > 0 && goToSpread(spreadIndex - 1)}
                  role={spreadIndex > 0 ? 'button' : undefined}
                  aria-label={spreadIndex > 0 ? 'Turn to previous page' : undefined}
                >
                  {renderPageContent(baseLeft, 'left')}
                  {spreadIndex > 0 && <span className="cb-page-corner-cue is-left" aria-hidden="true" />}
                </div>

                {/* Central physical spine shadow & crease */}
                <div className="cb-spine" aria-hidden="true" />

                {/* Right static base page */}
                <div
                  className={`cb-page cb-page-right ${spreadIndex < totalSpreads - 1 ? 'is-flippable' : ''}`}
                  onClick={() => isInteractive && spreadIndex < totalSpreads - 1 && goToSpread(spreadIndex + 1)}
                  role={spreadIndex < totalSpreads - 1 ? 'button' : undefined}
                  aria-label={spreadIndex < totalSpreads - 1 ? 'Turn to next page' : undefined}
                >
                  {renderPageContent(baseRight, 'right')}
                  {spreadIndex < totalSpreads - 1 && (
                    <span className="cb-page-corner-cue is-right" aria-hidden="true" />
                  )}
                </div>

                {/* PHYSICAL 3D OPENING FRONT COVER (starts closed at vanishing point, swings open along spine!) */}
                <div ref={frontCoverRef} className="cb-opening-cover" aria-hidden="true">
                  <div className="cb-opening-cover-face is-outer">
                    <span className="cb-cover-sheen" />
                    <span className="cb-corner tl" />
                    <span className="cb-corner tr" />
                    <span className="cb-corner bl" />
                    <span className="cb-corner br" />
                    <div className="cb-front-emblem">
                      <span className="cb-front-year">{selectedYear}</span>
                      <span className="cb-front-sub">Year Diary</span>
                    </div>
                  </div>
                  <div className="cb-opening-cover-face is-inner" />
                </div>

                {/* Physically rotating 3D page-turn leaf */}
                {flip && (
                  <div
                    className={`cb-turn-leaf ${flip.dir === 'next' ? 'is-flip-next' : 'is-flip-prev'}`}
                    aria-hidden="true"
                  >
                    <div className="cb-leaf-face is-front">
                      {renderPageContent(leafFront, flip.dir === 'next' ? 'right' : 'left')}
                      <span className="cb-leaf-shadow" />
                    </div>
                    <div className="cb-leaf-face is-back">
                      {renderPageContent(leafBack, flip.dir === 'next' ? 'left' : 'right')}
                      <span className="cb-leaf-shadow" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom discreet navigation controls */}
      <footer ref={footerRef} className="cb-book-footer" style={{ pointerEvents: isInteractive ? 'auto' : 'none' }}>
        <div className="cb-nav-cluster">
          <button
            type="button"
            className="cb-foot-btn"
            onClick={() => stepDay(-1)}
            disabled={distinctDates.length === 0 || curDateIdx <= 0}
          >
            prev day
          </button>

          <button
            type="button"
            className="cb-page-arrow"
            onClick={() => goToSpread(spreadIndex - 1)}
            disabled={spreadIndex <= 0 || Boolean(flip)}
            aria-label="Previous spread"
          >
            <ChevronLeft size={16} />
          </button>

          <span className="cb-spread-indicator">
            spread {spreadIndex + 1} / {totalSpreads}
          </span>

          <button
            type="button"
            className="cb-page-arrow"
            onClick={() => goToSpread(spreadIndex + 1)}
            disabled={spreadIndex >= totalSpreads - 1 || Boolean(flip)}
            aria-label="Next spread"
          >
            <ChevronRight size={16} />
          </button>

          <button
            type="button"
            className="cb-foot-btn"
            onClick={() => stepDay(1)}
            disabled={distinctDates.length === 0 || curDateIdx >= distinctDates.length - 1}
          >
            next day
          </button>
        </div>
      </footer>

      {/* Discreet Calendar Jump Drawer */}
      {calOpen && (
        <div
          className="cb-cal-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Jump to date"
          onClick={() => setCalOpen(false)}
        >
          <div className="cb-cal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="cb-cal-head">
              <div className="cb-cal-year-nav">
                <button
                  type="button"
                  className="cb-cal-mini-btn"
                  onClick={() => setCalYear((y) => y - 1)}
                  aria-label="Previous year"
                >
                  <ChevronLeft size={15} />
                </button>
                <span className="cb-cal-year">{calYear}</span>
                <button
                  type="button"
                  className="cb-cal-mini-btn"
                  onClick={() => setCalYear((y) => y + 1)}
                  aria-label="Next year"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
              <button
                type="button"
                className="cb-cal-mini-btn"
                onClick={() => setCalOpen(false)}
                aria-label="Close calendar index"
              >
                <X size={15} />
              </button>
            </div>

            <div className="cb-cal-months">
              {MONTH_SHORT.map((m, idx) => (
                <button
                  key={m}
                  type="button"
                  className={`cb-cal-mchip ${calMonth === idx ? 'is-active' : ''}`}
                  onClick={() => setCalMonth(idx)}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="cb-cal-weekdays">
              {WEEKDAYS.map((w, i) => (
                <span key={i}>{w}</span>
              ))}
            </div>

            <div className="cb-cal-grid">
              {calCells.map((day, idx) => {
                if (day === null) return <span key={`e-${idx}`} />;
                const key = `${String(calYear).padStart(4, '0')}-${pad2(calMonth + 1)}-${pad2(day)}`;
                const count = allEntryDateCounts[key] ?? 0;
                const isActive = key === currentDateKey;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={count === 0}
                    className={`cb-cal-day ${count > 0 ? 'has-entry' : 'is-empty'} ${
                      isActive ? 'is-current' : ''
                    }`}
                    onClick={() => jumpToDate(key)}
                    title={count > 0 ? `${count} saved ${count === 1 ? 'entry' : 'entries'}` : 'No entries'}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="cb-cal-foot">
              <button type="button" className="cb-cal-write-link" onClick={onOpenCalendarWriter}>
                open full calendar & write new entries
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
