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
  X,
} from 'lucide-react';
import { ApiError, authApi, type AuthUser, type DiaryEntry } from '../lib/authApi';
import { buildSpotifyEmbedUrl, type DiarySoundtrack } from '../lib/spotify';
import { TurntableModal } from './TurntableModal';

const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['s', 'm', 't', 'w', 't', 'f', 's'];
const WEEKDAY_LONG = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getDaysInMonth(year: number, monthIndex: number): number {
  const d = new Date(Date.UTC(2000, monthIndex + 1, 0));
  d.setUTCFullYear(year, monthIndex + 1, 0);
  return d.getUTCDate();
}

function getFirstWeekday(year: number, monthIndex: number): number {
  const d = new Date(Date.UTC(2000, monthIndex, 1));
  d.setUTCFullYear(year, monthIndex, 1);
  return d.getUTCDay();
}

function formatDateKey(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function formatHumanDate(dateKey: string): { display: string; weekday: string } {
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

interface QuickEntryShortcutProps {
  user: AuthUser;
  selectedYear: number;
  reducedMotion: boolean;
  onClose: () => void;
  onEntrySaved: () => void;
  onUnauthorized: () => void;
}

/**
 * Global shortcut overlay:
 *   1. Shows the full calendar for `selectedYear` (leap-year safe, lowercase editorial look).
 *   2. Clicking a date opens the diary writer for that exact date.
 *   3. If an entry ALREADY exists for that date, loads it directly for EDITING (no duplicate!).
 *   4. Uses the exact existing `/api/diary` SQLite backend storage.
 *   5. Returning/closing restores the exact previous scene underneath untouched.
 */
export const QuickEntryShortcut: React.FC<QuickEntryShortcutProps> = ({
  user,
  selectedYear,
  reducedMotion,
  onClose,
  onEntrySaved,
  onUnauthorized,
}) => {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(
    () => formatDateKey(today.getFullYear(), today.getMonth(), today.getDate()),
    [today],
  );
  const isCurrentYear = today.getFullYear() === selectedYear;

  const [month, setMonth] = useState(() => (isCurrentYear ? today.getMonth() : 0));
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Selected date writer state
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFlash, setSaveFlash] = useState('');
  const [soundtracks, setSoundtracks] = useState<Record<string, DiarySoundtrack>>({});
  const [turntableOpen, setTurntableOpen] = useState(false);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const bd = backdropRef.current;
    const panel = panelRef.current;
    if (!bd || !panel || reducedMotion) return;
    gsap.fromTo(bd, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power2.out' });
    gsap.fromTo(
      panel,
      { opacity: 0, scale: 0.94, y: 18, filter: 'blur(10px)' },
      {
        opacity: 1,
        scale: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 0.48,
        ease: 'power3.out',
        clearProps: 'filter',
      },
    );
  }, [reducedMotion]);

  // Escape closes overlay cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedDateKey) setSelectedDateKey(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedDateKey, onClose]);

  // Load existing entries for selectedYear from SQLite
  useEffect(() => {
    let active = true;
    setLoading(true);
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
          onUnauthorized();
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load diary entries.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedYear, onUnauthorized]);

  // Index existing entries by YYYY-MM-DD
  const entriesByDate = useMemo(() => {
    const map: Record<string, DiaryEntry[]> = {};
    for (const e of entries) {
      if (!map[e.entryDate]) map[e.entryDate] = [];
      map[e.entryDate].push(e);
    }
    return map;
  }, [entries]);

  const monthCounts = useMemo(() => {
    const counts = new Array<number>(12).fill(0);
    for (const e of entries) {
      const m = Number(e.entryDate.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) counts[m] += 1;
    }
    return counts;
  }, [entries]);

  const openDate = (dateKey: string) => {
    setError('');
    setSaveFlash('');
    setSelectedDateKey(dateKey);
    const existing = entriesByDate[dateKey]?.[0]; // Open existing entry directly for EDITING (no duplicate!)
    if (existing) {
      setEditingId(existing.id);
      setDraftTitle(existing.title);
      setDraftBody(existing.body);
    } else {
      setEditingId(null);
      setDraftTitle('');
      setDraftBody('');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDateKey) return;
    setError('');
    setSaveFlash('');

    const title = draftTitle.trim();
    const body = draftBody.trim();
    if (!title) {
      setError('Give your entry a title.');
      return;
    }
    if (!body) {
      setError('Write your entry before saving.');
      return;
    }

    setSaving(true);
    try {
      if (editingId !== null) {
        const { entry } = await authApi.updateEntry(editingId, { title, body });
        setEntries((prev) => prev.map((it) => (it.id === entry.id ? entry : it)));
        setSaveFlash('entry updated');
      } else {
        const { entry } = await authApi.createEntry({
          entryDate: selectedDateKey,
          title,
          body,
        });
        setEntries((prev) => [entry, ...prev]);
        setEditingId(entry.id);
        setSaveFlash('entry saved');
      }
      onEntrySaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to save entry.');
    } finally {
      setSaving(false);
    }
  };

  const daysInMonth = getDaysInMonth(selectedYear, month);
  const firstDay = getFirstWeekday(selectedYear, month);
  const cells: Array<number | null> = [
    ...Array.from({ length: firstDay }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const humanSelected = selectedDateKey ? formatHumanDate(selectedDateKey) : null;

  return (
    <div
      ref={backdropRef}
      className="qe-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Fill your entry of the day for ${selectedYear}`}
      onClick={() => (selectedDateKey ? setSelectedDateKey(null) : onClose())}
    >
      <div
        ref={panelRef}
        className="qe-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="qe-head">
          {selectedDateKey ? (
            <button
              type="button"
              className="qe-link-btn"
              onClick={() => {
                setSelectedDateKey(null);
                setError('');
                setSaveFlash('');
              }}
            >
              <ArrowLeft size={13} strokeWidth={1.6} />
              back to {MONTH_NAMES[month]}
            </button>
          ) : (
            <span className="qe-eyebrow">
              {selectedYear} · @{user.username}
            </span>
          )}

          <button
            type="button"
            className="qe-close-btn"
            onClick={onClose}
            aria-label="Return to previous page"
            title="Return"
          >
            <span className="qe-close-text">return</span>
            <X size={14} strokeWidth={1.6} />
          </button>
        </div>

        {/* STEP 1: Calendar for currently selected year */}
        {!selectedDateKey && (
          <div className="qe-cal-body">
            <div className="qe-cal-title-row">
              <button
                type="button"
                className="qe-arrow-btn"
                onClick={() => setMonth((m) => Math.max(0, m - 1))}
                disabled={month === 0}
                aria-label="Previous month"
              >
                <ChevronLeft size={18} />
              </button>
              <div className="qe-title-stack">
                <span className="qe-cal-year">{selectedYear}</span>
                <span className="qe-cal-month">{MONTH_NAMES[month]}</span>
              </div>
              <button
                type="button"
                className="qe-arrow-btn"
                onClick={() => setMonth((m) => Math.min(11, m + 1))}
                disabled={month === 11}
                aria-label="Next month"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="qe-months-strip">
              {MONTH_SHORT.map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  className={`qe-month-chip ${idx === month ? 'is-active' : ''}`}
                  onClick={() => setMonth(idx)}
                >
                  {label}
                  {monthCounts[idx] > 0 && <span className="qe-chip-dot" />}
                </button>
              ))}
            </div>

            {error && (
              <p className="qe-error" role="alert">
                {error}
              </p>
            )}

            <div className="qe-weekdays">
              {WEEKDAYS.map((w, i) => (
                <span key={i}>{w}</span>
              ))}
            </div>

            <div className="qe-grid">
              {cells.map((day, idx) => {
                if (day === null) return <span key={`e-${idx}`} />;
                const key = formatDateKey(selectedYear, month, day);
                const hasEntry = Boolean(entriesByDate[key]?.length);
                const isToday = isCurrentYear && key === todayKey;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`qe-day ${hasEntry ? 'has-entry' : ''} ${isToday ? 'is-today' : ''}`}
                    onClick={() => openDate(key)}
                    title={hasEntry ? 'Edit existing entry' : 'Write new entry'}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {loading && <p className="qe-loading">loading…</p>}
          </div>
        )}

        {/* STEP 2: Write or Edit Selected Date Entry (never creates duplicates!) */}
        {selectedDateKey && humanSelected && (
          <form className="qe-writer" onSubmit={handleSave}>
            <div className="qe-date-head">
              <span className="qe-date-weekday">{humanSelected.weekday}</span>
              <h2 className="qe-date-display">{humanSelected.display}</h2>
              {editingId !== null && (
                <span className="qe-edit-note">editing existing entry</span>
              )}
            </div>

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
                      aria-label="Open on Spotify"
                    >
                      <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      className="tt-choose-inline-btn"
                      onClick={() => setTurntableOpen(true)}
                    >
                      <Disc3 size={13} />
                      <span>change</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="tt-choose-prominent-btn"
                  onClick={() => setTurntableOpen(true)}
                >
                  <Disc3 size={14} strokeWidth={1.7} />
                  <span>CHOOSE YOUR SOUNDTRACK</span>
                </button>
              )}

              {soundtracks[selectedDateKey] && (
                <iframe
                  title={`Spotify soundtrack for ${humanSelected.display}`}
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
              <p className="qe-error" role="alert">
                {error}
              </p>
            )}

            {saveFlash && (
              <p className="qe-saved" aria-live="polite">
                <Check size={13} strokeWidth={2.2} />
                <span>{saveFlash}</span>
              </p>
            )}

            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="title this moment…"
              maxLength={140}
              className="qe-title-input"
              aria-label="Entry title"
              autoFocus
            />

            <textarea
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              placeholder={`write your entry for ${humanSelected.display}…`}
              rows={7}
              maxLength={10000}
              className="qe-body-input"
              aria-label="Diary entry"
            />

            <div className="qe-writer-foot">
              <button
                type="button"
                className="qe-cancel-btn"
                onClick={() => {
                  setSelectedDateKey(null);
                  setError('');
                  setSaveFlash('');
                }}
              >
                cancel
              </button>
              <button type="submit" className="qe-save-btn" disabled={saving}>
                {saving ? (
                  <span className="btn-loading">
                    <Loader2 size={14} className="spin" />
                    saving…
                  </span>
                ) : editingId !== null ? (
                  'update entry'
                ) : (
                  'save entry'
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      {turntableOpen && selectedDateKey && (
        <TurntableModal
          entryDate={selectedDateKey}
          initialSoundtrack={soundtracks[selectedDateKey] ?? null}
          onSaveSoundtrack={async (track) => {
            const { soundtrack } = await authApi.saveSoundtrack(selectedDateKey, {
              ...track,
              diaryEntryId: editingId,
            });
            setSoundtracks((prev) => ({ ...prev, [selectedDateKey]: soundtrack }));
            onEntrySaved();
          }}
          onRemoveSoundtrack={async () => {
            await authApi.deleteSoundtrack(selectedDateKey);
            setSoundtracks((prev) => {
              const next = { ...prev };
              delete next[selectedDateKey];
              return next;
            });
            onEntrySaved();
          }}
          onClose={() => setTurntableOpen(false)}
        />
      )}
    </div>
  );
};
