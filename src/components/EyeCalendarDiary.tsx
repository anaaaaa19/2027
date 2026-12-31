import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  ExternalLink,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApiError, authApi, type AuthUser, type DiaryEntry } from '../lib/authApi';
import { buildSpotifyEmbedUrl, type DiarySoundtrack } from '../lib/spotify';
import { TurntableModal } from './TurntableModal';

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
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Exact leap-year-safe day count for any Gregorian 4-digit year */
function getDaysInMonth(year: number, monthIndex: number): number {
  const d = new Date(Date.UTC(2000, monthIndex + 1, 0));
  d.setUTCFullYear(year, monthIndex + 1, 0);
  return d.getUTCDate();
}

/** Exact UTC weekday (0 = Sunday .. 6 = Saturday) without Date(0..99) quirk */
function getFirstWeekday(year: number, monthIndex: number): number {
  const d = new Date(Date.UTC(2000, monthIndex, 1));
  d.setUTCFullYear(year, monthIndex, 1);
  return d.getUTCDay();
}

function getWeekdayLong(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(2000, monthIndex, day));
  d.setUTCFullYear(year, monthIndex, day);
  return WEEKDAY_LONG[d.getUTCDay()];
}

function formatDateKey(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function formatHumanDate(dateKey: string): { display: string; weekday: string } {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = Number(dStr);
  return {
    display: `${MONTH_NAMES[m]} ${d}, ${y}`,
    weekday: getWeekdayLong(y, m, d),
  };
}

function isValidDateInYear(year: number, monthIndex: number, day: number): boolean {
  if (monthIndex < 0 || monthIndex > 11) return false;
  const maxDay = getDaysInMonth(year, monthIndex);
  return day >= 1 && day <= maxDay;
}

interface EyeCalendarDiaryProps {
  visible: boolean;
  user: AuthUser;
  selectedYear: number;
  reducedMotion: boolean;
  onPulseEye: () => void;
  onDiaryFocusChange: (focused: boolean) => void;
  onReturnToVault: () => void;
  onChangeYear: () => void;
  onLogout: () => void;
}

export const EyeCalendarDiary: React.FC<EyeCalendarDiaryProps> = ({
  visible,
  user,
  selectedYear,
  reducedMotion,
  onPulseEye,
  onDiaryFocusChange,
  onReturnToVault,
  onChangeYear,
  onLogout,
}) => {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(
    () => formatDateKey(today.getFullYear(), today.getMonth(), today.getDate()),
    [today],
  );
  const isCurrentYear = today.getFullYear() === selectedYear;

  const [month, setMonth] = useState<number>(() => (isCurrentYear ? today.getMonth() : 0));
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [error, setError] = useState('');

  // Selected date & shared-anchor transition state
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [anchorDateKey, setAnchorDateKey] = useState<string | null>(null);
  const [diaryOpen, setDiaryOpen] = useState(false);

  // Writer / editor state (supports multiple entries per day without overwriting!)
  const [editingId, setEditingId] = useState<number | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFlash, setSaveFlash] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [soundtracks, setSoundtracks] = useState<Record<string, DiarySoundtrack>>({});
  const [turntableOpen, setTurntableOpen] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const diaryRef = useRef<HTMLDivElement | null>(null);

  // Reset month cleanly whenever selectedYear changes
  useEffect(() => {
    setMonth(today.getFullYear() === selectedYear ? today.getMonth() : 0);
    setSelectedDateKey(null);
    setAnchorDateKey(null);
    setDiaryOpen(false);
    setEditingId(null);
    setComposerOpen(false);
    onDiaryFocusChange(false);
  }, [selectedYear, today, onDiaryFocusChange]);

  // Load all persisted diary entries for this user & selected year
  useEffect(() => {
    let active = true;
    setError('');
    Promise.all([
      authApi.listDiary({ year: selectedYear }),
      authApi.listSoundtracks(selectedYear),
    ])
      .then(([res, stRes]) => {
        if (!active) return;
        setEntries(res.entries);
        const map: Record<string, DiarySoundtrack> = {};
        for (const st of stRes.soundtracks) {
          map[st.entryDate] = st;
        }
        setSoundtracks(map);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load diary entries.');
      });
    return () => {
      active = false;
    };
  }, [selectedYear, onLogout]);

  // Group entries by YYYY-MM-DD and count per month
  const entriesByDate = useMemo(() => {
    const map: Record<string, DiaryEntry[]> = {};
    for (const entry of entries) {
      if (!entry.entryDate.startsWith(`${String(selectedYear).padStart(4, '0')}-`)) continue;
      if (!map[entry.entryDate]) map[entry.entryDate] = [];
      map[entry.entryDate].push(entry);
    }
    return map;
  }, [entries, selectedYear]);

  const monthCounts = useMemo(() => {
    const counts = new Array<number>(12).fill(0);
    for (const entry of entries) {
      const m = Number(entry.entryDate.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) counts[m] += 1;
    }
    return counts;
  }, [entries]);

  // Entrance animation when exiting the eye portal into the calendar
  useEffect(() => {
    const shell = shellRef.current;
    if (!visible || !shell) return;
    if (reducedMotion) {
      gsap.set(shell, { opacity: 1, y: 0, filter: 'none' });
      return;
    }
    gsap.fromTo(
      shell,
      { opacity: 0, y: 24, scale: 0.96, filter: 'blur(14px)' },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        filter: 'blur(0px)',
        duration: 1.05,
        ease: 'power3.out',
        clearProps: 'filter',
      },
    );
  }, [visible, reducedMotion]);

  // Smooth transition when changing months
  const switchMonth = (nextMonth: number) => {
    if (nextMonth < 0 || nextMonth > 11 || nextMonth === month) return;
    const dir = nextMonth > month ? 1 : -1;
    onPulseEye();
    setMonth(nextMonth);
    const grid = gridRef.current;
    if (grid && !reducedMotion) {
      gsap.fromTo(
        grid,
        { opacity: 0, x: dir * 28, filter: 'blur(6px)' },
        {
          opacity: 1,
          x: 0,
          filter: 'blur(0px)',
          duration: 0.48,
          ease: 'power3.out',
          clearProps: 'filter',
        },
      );
    }
  };

  // Cinematic shared-date anchor transition into Scene 4 (Diary Writer)
  const openDate = (dateKey: string) => {
    const [yStr, mStr, dStr] = dateKey.split('-');
    if (Number(yStr) !== selectedYear) return;
    if (!isValidDateInYear(selectedYear, Number(mStr) - 1, Number(dStr))) return;

    onPulseEye();
    setError('');
    setSaveFlash('');
    setSelectedDateKey(dateKey);
    setAnchorDateKey(dateKey);
    setMonth(Number(mStr) - 1);

    const dayEntries = entriesByDate[dateKey] ?? [];
    setEditingId(null);
    setDraftTitle('');
    setDraftBody('');
    // If empty date, open composer immediately; if existing entries exist, show them first without overwriting!
    setComposerOpen(dayEntries.length === 0);

    if (reducedMotion) {
      setAnchorDateKey(null);
      setDiaryOpen(true);
      onDiaryFocusChange(true);
      return;
    }

    onDiaryFocusChange(true);
    window.requestAnimationFrame(() => {
      const anchorEl = anchorRef.current;
      if (anchorEl) {
        gsap.fromTo(
          anchorEl,
          { opacity: 0, scale: 0.55, y: 26, filter: 'blur(14px)' },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            filter: 'blur(0px)',
            duration: 0.62,
            ease: 'power3.out',
          },
        );
      }
      window.setTimeout(() => {
        setAnchorDateKey(null);
        setDiaryOpen(true);
      }, 620);
    });
  };

  useEffect(() => {
    if (diaryOpen && diaryRef.current && !reducedMotion) {
      gsap.fromTo(
        diaryRef.current,
        { opacity: 0, y: 22, filter: 'blur(10px)' },
        {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          duration: 0.55,
          ease: 'power3.out',
          clearProps: 'filter',
        },
      );
    }
  }, [diaryOpen, reducedMotion]);

  const handleCloseDiary = () => {
    setDiaryOpen(false);
    setAnchorDateKey(null);
    setEditingId(null);
    setComposerOpen(false);
    setSaveFlash('');
    setError('');
    onDiaryFocusChange(false);
  };

  const stepSelectedDate = (deltaDays: number) => {
    if (!selectedDateKey) return;
    const [yStr, mStr, dStr] = selectedDateKey.split('-');
    const dt = new Date(Date.UTC(2000, Number(mStr) - 1, Number(dStr)));
    dt.setUTCFullYear(Number(yStr), Number(mStr) - 1, Number(dStr) + deltaDays);
    if (dt.getUTCFullYear() !== selectedYear) return; // Clamp strictly within selectedYear!
    const nextKey = formatDateKey(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
    setSelectedDateKey(nextKey);
    setMonth(dt.getUTCMonth());
    const dayEntries = entriesByDate[nextKey] ?? [];
    setEditingId(null);
    setDraftTitle('');
    setDraftBody('');
    setComposerOpen(dayEntries.length === 0);
    setSaveFlash('');
    setError('');
    onPulseEye();
  };

  const startNewEntry = () => {
    setEditingId(null);
    setDraftTitle('');
    setDraftBody('');
    setError('');
    setSaveFlash('');
    setComposerOpen(true);
  };

  const startEditEntry = (entry: DiaryEntry) => {
    setEditingId(entry.id);
    setDraftTitle(entry.title);
    setDraftBody(entry.body);
    setError('');
    setSaveFlash('');
    setComposerOpen(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDateKey) return;
    setError('');
    setSaveFlash('');

    const title = draftTitle.trim();
    const body = draftBody.trim();
    if (!title) {
      setError('Give this memory a short title.');
      return;
    }
    if (!body) {
      setError('Write something before saving.');
      return;
    }

    setSaving(true);
    try {
      if (editingId !== null) {
        const { entry } = await authApi.updateEntry(editingId, { title, body });
        setEntries((prev) => prev.map((item) => (item.id === entry.id ? entry : item)));
        setSaveFlash('Entry updated');
      } else {
        const { entry } = await authApi.createEntry({
          entryDate: selectedDateKey,
          title,
          body,
        });
        setEntries((prev) => [entry, ...prev]);
        setSaveFlash('Saved to your year');
      }
      setEditingId(null);
      setDraftTitle('');
      setDraftBody('');
      setComposerOpen(false);
      onPulseEye();
      window.setTimeout(() => setSaveFlash(''), 2800);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to save diary entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id: number) => {
    setDeletingId(id);
    setError('');
    try {
      await authApi.deleteEntry(id);
      setEntries((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) {
        setEditingId(null);
        setDraftTitle('');
        setDraftBody('');
        setComposerOpen(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to delete entry.');
    } finally {
      setDeletingId(null);
    }
  };

  // Build calendar cells for current month
  const daysInMonth = getDaysInMonth(selectedYear, month);
  const firstWeekday = getFirstWeekday(selectedYear, month);
  const calendarCells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const activeDateEntries = selectedDateKey ? (entriesByDate[selectedDateKey] ?? []) : [];
  const humanActiveDate = selectedDateKey ? formatHumanDate(selectedDateKey) : null;
  const anchorHuman = anchorDateKey ? formatHumanDate(anchorDateKey) : null;
  const isJan1 = selectedDateKey === formatDateKey(selectedYear, 0, 1);
  const isDec31 = selectedDateKey === formatDateKey(selectedYear, 11, 31);

  if (!visible) return null;

  return (
    <div ref={shellRef} className="ep-ui-shell" aria-label={`Calendar and diary for ${selectedYear}`}>
      {/* Top minimal navigation */}
      <header className="ep-hud">
        <div className="ep-hud-left">
          <button type="button" className="ep-ghost-btn is-bare is-small-caps" onClick={onReturnToVault}>
            <ArrowLeft size={12} strokeWidth={1.6} aria-hidden="true" />
            vault
          </button>
          <span className="ep-user-pill">@{user.username}</span>
        </div>

        <div className="ep-hud-right">
          <button type="button" className="ep-ghost-btn is-bare is-small-caps" onClick={onChangeYear}>
            year
          </button>
          <button type="button" className="ep-ghost-btn is-pink is-bare" onClick={onLogout}>
            <LogOut size={12} strokeWidth={1.6} aria-hidden="true" />
            sign out
          </button>
        </div>
      </header>

      {/* SCENE 3: EDITORIAL CALENDAR */}
      {!diaryOpen && !anchorDateKey && (
        <main className="ep-cal-stage">
          <div className="ep-cal-hero">
            <span className="ep-year-eyebrow">Your portal through</span>
            <div className="ep-year-row">
              <button
                type="button"
                className="ep-month-arrow"
                onClick={() => switchMonth(month - 1)}
                disabled={month === 0}
                aria-label="Previous month"
              >
                <ChevronLeft size={22} strokeWidth={1.6} />
              </button>

              <div className="ep-title-stack">
                <h1 className="ep-year-title">{selectedYear}</h1>
                <h2 className="ep-month-title">{MONTH_NAMES[month]}</h2>
              </div>

              <button
                type="button"
                className="ep-month-arrow"
                onClick={() => switchMonth(month + 1)}
                disabled={month === 11}
                aria-label="Next month"
              >
                <ChevronRight size={22} strokeWidth={1.6} />
              </button>
            </div>
          </div>

          {/* 12-Month Navigation Strip */}
          <nav className="ep-month-strip" aria-label="Months of the year">
            {MONTH_SHORT.map((label, idx) => {
              const count = monthCounts[idx];
              const isActive = idx === month;
              return (
                <button
                  key={label}
                  type="button"
                  className={`ep-month-chip ${isActive ? 'is-active' : ''} ${
                    count > 0 ? 'has-entries' : ''
                  }`}
                  onClick={() => switchMonth(idx)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span>{label}</span>
                  {count > 0 && <span className="ep-chip-dot" aria-label={`${count} entries`} />}
                </button>
              );
            })}
          </nav>

          {error && (
            <p className="ep-error-banner" role="alert">
              {error}
            </p>
          )}

          {/* Editorial Open-Hairline Month Grid */}
          <div ref={gridRef} className="ep-cal-grid-wrap">
            <div className="ep-weekday-row" aria-hidden="true">
              {WEEKDAYS.map((day) => (
                <span key={day} className="ep-weekday-cell">
                  {day}
                </span>
              ))}
            </div>

            <div className="ep-days-grid" role="grid" aria-label={`${MONTH_NAMES[month]} ${selectedYear}`}>
              {calendarCells.map((day, i) => {
                if (day === null) {
                  return <span key={`empty-${i}`} className="ep-day-empty" aria-hidden="true" />;
                }
                const dateKey = formatDateKey(selectedYear, month, day);
                const dayEntries = entriesByDate[dateKey] ?? [];
                const isToday = isCurrentYear && dateKey === todayKey;
                const isSelected = dateKey === selectedDateKey;
                const hasEntries = dayEntries.length > 0;
                const aria = `${MONTH_NAMES[month]} ${day}, ${selectedYear}${isToday ? ' (Today)' : ''}${
                  hasEntries ? `, ${dayEntries.length} saved ${dayEntries.length === 1 ? 'entry' : 'entries'}` : ''
                }`;

                return (
                  <button
                    key={dateKey}
                    type="button"
                    className={`ep-day-cell ${isToday ? 'is-today' : ''} ${
                      isSelected ? 'is-selected' : ''
                    } ${hasEntries ? 'has-entries' : ''}`}
                    onClick={() => openDate(dateKey)}
                    aria-label={aria}
                    title={hasEntries ? `${dayEntries.length} ${dayEntries.length === 1 ? 'entry' : 'entries'}` : undefined}
                  >
                    <span className="ep-day-num">{day}</span>
                    {hasEntries && (
                      <span className="ep-entry-marker" aria-hidden="true">
                        {dayEntries.length > 1 ? dayEntries.length : ''}
                      </span>
                    )}
                    {isToday && <span className="ep-today-ring" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        </main>
      )}

      {/* SHARED-DATE CINEMATIC ANCHOR TRANSITION */}
      {anchorDateKey && anchorHuman && (
        <div className="ep-anchor-overlay" aria-live="polite">
          <div ref={anchorRef} className="ep-anchor-date-wrap">
            <span className="ep-anchor-weekday">{anchorHuman.weekday}</span>
            <h2 className="ep-anchor-date">{anchorHuman.display}</h2>
          </div>
        </div>
      )}

      {/* SCENE 4: DIARY ENTRY WRITER & ARCHIVE FOR SELECTED DATE */}
      {diaryOpen && selectedDateKey && humanActiveDate && (
        <section
          ref={diaryRef}
          className="ep-diary-stage"
          aria-label={`Diary entries for ${humanActiveDate.display}`}
        >
          <div className="ep-diary-panel">
            <div className="ep-diary-head">
              <button type="button" className="ep-back-cal-btn" onClick={handleCloseDiary}>
                <ArrowLeft size={14} strokeWidth={1.7} />
                back to {MONTH_NAMES[month].toLowerCase()}
              </button>

              <div className="ep-date-stepper">
                <button
                  type="button"
                  className="ep-step-btn"
                  onClick={() => stepSelectedDate(-1)}
                  disabled={isJan1}
                  aria-label="Previous date"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="ep-step-btn"
                  onClick={() => stepSelectedDate(1)}
                  disabled={isDec31}
                  aria-label="Next date"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="ep-diary-date-hero">
              <span className="ep-diary-weekday">{humanActiveDate.weekday}</span>
              <h1 className="ep-diary-date-title">{humanActiveDate.display}</h1>
            </div>

            {/* Interactive Soundtrack & Vintage Turntable Integration */}
            <div className="tt-inline-section">
              {soundtracks[selectedDateKey] ? (
                <div className="tt-attached-card">
                  {soundtracks[selectedDateKey].artworkUrl && (
                    <img
                      src={soundtracks[selectedDateKey].artworkUrl!}
                      alt=""
                      className="tt-attached-art"
                    />
                  )}
                  <div className="tt-attached-meta">
                    <span className="tt-attached-title">{soundtracks[selectedDateKey].title}</span>
                    <span className="tt-attached-artist">{soundtracks[selectedDateKey].artist}</span>
                  </div>
                  <div className="tt-attached-btns">
                    <a
                      href={soundtracks[selectedDateKey].spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tt-attached-link"
                      aria-label="Open soundtrack on Spotify"
                    >
                      <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      className="tt-choose-inline-btn"
                      onClick={() => setTurntableOpen(true)}
                    >
                      <Disc3 size={13} />
                      <span>change record</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="tt-choose-prominent-btn"
                  onClick={() => setTurntableOpen(true)}
                >
                  <Disc3 size={15} strokeWidth={1.7} />
                  <span>CHOOSE YOUR SOUNDTRACK</span>
                </button>
              )}

              {soundtracks[selectedDateKey] && (
                <iframe
                  title={`Spotify soundtrack for ${humanActiveDate.display}`}
                  src={buildSpotifyEmbedUrl(soundtracks[selectedDateKey].spotifyTrackId)}
                  width="100%"
                  height="80"
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  loading="lazy"
                  className="tt-mini-spotify-embed"
                />
              )}
            </div>

            {error && (
              <p className="ep-error-banner" role="alert">
                {error}
              </p>
            )}

            {saveFlash && (
              <p className="ep-save-banner" aria-live="polite">
                <Check size={14} strokeWidth={2.2} />
                <span>{saveFlash}</span>
              </p>
            )}

            {/* Existing saved entries list (never overwritten!) */}
            {activeDateEntries.length > 0 && !composerOpen && (
              <div className="ep-entries-list">
                <div className="ep-entries-bar">
                  <span className="ep-entries-count">
                    {activeDateEntries.length} saved{' '}
                    {activeDateEntries.length === 1 ? 'entry' : 'entries'}
                  </span>
                  <button type="button" className="ep-new-entry-btn" onClick={startNewEntry}>
                    <Plus size={14} strokeWidth={1.6} />
                    new entry
                  </button>
                </div>

                {activeDateEntries.map((entry) => (
                  <article key={entry.id} className="ep-entry-card">
                    <div className="ep-entry-card-head">
                      <h3 className="ep-entry-title">{entry.title}</h3>
                      <div className="ep-entry-actions">
                        <button
                          type="button"
                          className="ep-icon-action"
                          onClick={() => startEditEntry(entry)}
                          aria-label={`Edit ${entry.title}`}
                        >
                          <Pencil size={13} strokeWidth={1.8} />
                        </button>
                        <button
                          type="button"
                          className="ep-icon-action is-danger"
                          onClick={() => handleDeleteEntry(entry.id)}
                          disabled={deletingId === entry.id}
                          aria-label={`Delete ${entry.title}`}
                        >
                          {deletingId === entry.id ? (
                            <Loader2 size={13} className="spin" />
                          ) : (
                            <Trash2 size={13} strokeWidth={1.8} />
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="ep-entry-body">{entry.body}</p>
                  </article>
                ))}
              </div>
            )}

            {/* Entry Composer (Create or Edit) */}
            {(composerOpen || activeDateEntries.length === 0) && (
              <form className="ep-composer" onSubmit={handleSaveEntry}>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Title this moment…"
                  maxLength={140}
                  className="ep-composer-title"
                  aria-label="Entry title"
                  autoFocus
                />
                <textarea
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  placeholder={`Write freely about ${humanActiveDate.display}…`}
                  rows={8}
                  maxLength={10000}
                  className="ep-composer-body"
                  aria-label="Diary entry"
                />
                <div className="ep-composer-foot">
                  {activeDateEntries.length > 0 && (
                    <button
                      type="button"
                      className="ep-cancel-btn"
                      onClick={() => {
                        setEditingId(null);
                        setDraftTitle('');
                        setDraftBody('');
                        setComposerOpen(false);
                        setError('');
                      }}
                    >
                      Cancel
                    </button>
                  )}
                  <button type="submit" className="ep-submit-btn" disabled={saving}>
                    {saving ? (
                      <span className="btn-loading">
                        <Loader2 size={14} className="spin" />
                        Saving…
                      </span>
                    ) : editingId !== null ? (
                      'Save Changes'
                    ) : (
                      'Save Entry'
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      )}

      {turntableOpen && selectedDateKey && (
        <TurntableModal
          entryDate={selectedDateKey}
          initialSoundtrack={soundtracks[selectedDateKey] ?? null}
          onSaveSoundtrack={async (track) => {
            const { soundtrack } = await authApi.saveSoundtrack(selectedDateKey, {
              ...track,
              diaryEntryId: activeDateEntries[0]?.id ?? null,
            });
            setSoundtracks((prev) => ({ ...prev, [selectedDateKey]: soundtrack }));
          }}
          onRemoveSoundtrack={async () => {
            await authApi.deleteSoundtrack(selectedDateKey);
            setSoundtracks((prev) => {
              const next = { ...prev };
              delete next[selectedDateKey];
              return next;
            });
          }}
          onClose={() => setTurntableOpen(false)}
        />
      )}
    </div>
  );
};
