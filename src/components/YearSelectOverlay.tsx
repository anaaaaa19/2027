import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight, LogOut } from 'lucide-react';
import type { AuthUser } from '../lib/authApi';

interface YearSelectOverlayProps {
  visible: boolean;
  user: AuthUser;
  reducedMotion: boolean;
  onStartWriting: (year: number) => void;
  onLogout: () => void;
  onViewLiquidIntro: () => void;
  onOpenAccount: () => void;
}

const HEADLINE_WORDS = ['Which', 'year', 'are', 'we', 'opening?'];

/**
 * Scene 4 — Year Selection layered transparently over the continuously animating
 * surreal three-eye WebGL background. Zero dashboard boxes, zero predefined year limits.
 */
export const YearSelectOverlay: React.FC<YearSelectOverlayProps> = ({
  visible,
  user,
  reducedMotion,
  onStartWriting,
  onLogout,
  onViewLiquidIntro,
  onOpenAccount,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const headlineRef = useRef<HTMLHeadingElement | null>(null);
  const inputBlockRef = useRef<HTMLFormElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [yearValue, setYearValue] = useState(() => String(new Date().getFullYear()));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const headline = headlineRef.current;
    const inputBlock = inputBlockRef.current;
    if (!wrap || !headline || !inputBlock) return;

    const words = headline.querySelectorAll<HTMLElement>('[data-year-word]');
    gsap.killTweensOf([wrap, words, inputBlock]);

    if (!visible) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && wrap.contains(activeEl)) activeEl.blur();
      wrap.setAttribute('inert', '');
      gsap.set(wrap, { opacity: 0, pointerEvents: 'none' });
      setSubmitting(false);
      setError('');
      return;
    }

    wrap.removeAttribute('inert');

    if (reducedMotion) {
      gsap.set(wrap, { opacity: 1, pointerEvents: 'auto' });
      gsap.set(words, { opacity: 1, y: '0%', filter: 'none' });
      gsap.set(inputBlock, { opacity: 1, y: 0 });
      return;
    }

    const tl = gsap.timeline();
    tl.to(wrap, { opacity: 1, pointerEvents: 'auto', duration: 0.45, ease: 'power2.out' });
    tl.fromTo(
      words,
      { opacity: 0, y: '118%', filter: 'blur(14px)', scale: 1.05 },
      {
        opacity: 1,
        y: '0%',
        filter: 'blur(0px)',
        scale: 1,
        duration: 1.05,
        stagger: 0.095,
        ease: 'power4.out',
        clearProps: 'filter',
      },
      '+=0.1',
    );
    tl.fromTo(
      inputBlock,
      { opacity: 0, y: 28, filter: 'blur(8px)' },
      {
        opacity: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 0.9,
        ease: 'power3.out',
        clearProps: 'filter',
      },
      '-=0.45',
    );

    return () => {
      tl.kill();
    };
  }, [visible, reducedMotion]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = yearValue.trim();
    if (!/^\d{4}$/.test(cleaned)) {
      setError('Enter any valid 4-digit year (e.g. 2024, 2026, 2030).');
      inputRef.current?.focus();
      return;
    }
    const parsed = Number(cleaned);
    if (parsed < 1000 || parsed > 9999) {
      setError('Enter a year between 1000 and 9999.');
      return;
    }

    setError('');
    setSubmitting(true);

    const wrap = wrapRef.current;
    if (wrap && !reducedMotion) {
      gsap.to(wrap, {
        opacity: 0,
        scale: 1.04,
        filter: 'blur(8px)',
        duration: 0.65,
        ease: 'power2.inOut',
        onComplete: () => {
          onStartWriting(parsed);
        },
      });
    } else {
      onStartWriting(parsed);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
    setYearValue(digitsOnly);
    if (error) setError('');
  };

  return (
    <div
      ref={wrapRef}
      className="year-select-overlay"
      aria-label="Year selection"
      aria-hidden={!visible}
    >
      <header className="year-top-hud">
        <div className="year-user-pill">
          <span className="year-user-name">{user.fullName}</span>
          <span className="year-user-dot" aria-hidden="true" />
          <span className="year-user-handle">@{user.username}</span>
        </div>

        <div className="year-top-actions">
          <button type="button" className="year-ghost-btn" onClick={onOpenAccount}>
            account
          </button>
          <button type="button" className="year-ghost-btn" onClick={onViewLiquidIntro}>
            opening art
          </button>
          <button type="button" className="year-ghost-btn" onClick={onLogout}>
            <LogOut size={12} strokeWidth={1.6} aria-hidden="true" />
            sign out
          </button>
        </div>
      </header>

      <div className="year-center-stage">
        <h1
          ref={headlineRef}
          className="year-headline"
          aria-label="Which year are we opening?"
        >
          {HEADLINE_WORDS.map((word, idx) => (
            <span key={`${word}-${idx}`} className="year-word-mask" aria-hidden="true">
              <span data-year-word className="year-word">
                {word}
              </span>
            </span>
          ))}
        </h1>

        <form ref={inputBlockRef} className="year-form" onSubmit={handleSubmit} noValidate>
          <div className={`year-input-wrap ${error ? 'has-error' : ''}`}>
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={yearValue}
              onChange={handleChange}
              placeholder="2026"
              aria-label="Enter year"
              className="year-giant-input"
              disabled={submitting}
            />
            <span className="year-input-underline" aria-hidden="true" />
          </div>

          {error && (
            <p className="year-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="year-start-btn"
            disabled={submitting}
            aria-label="Start writing"
          >
            <span className="year-start-cursive">start</span>
            <ArrowRight className="year-start-arrow" size={24} strokeWidth={1.35} aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
};
