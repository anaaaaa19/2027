import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Eye, EyeOff, ArrowLeft, Check, Loader2 } from 'lucide-react';
import { ApiError, authApi, type AuthUser } from '../lib/authApi';

export type AuthMode = 'signin' | 'register' | 'forgot' | 'reset';

interface SignInOverlayProps {
  visible: boolean;
  initialMode?: AuthMode;
  notice?: string;
  reducedMotion: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onBackToDiary: () => void;
  onReplayTunnel: () => void;
}

interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tone: string;
}

function evaluatePasswordStrength(pw: string): PasswordStrength {
  if (!pw) return { score: 0, label: '', tone: 'none' };
  let pts = 0;
  if (pw.length >= 8) pts += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) pts += 1;
  if (/\d/.test(pw)) pts += 1;
  if (/[^a-zA-Z0-9]/.test(pw) || pw.length >= 12) pts += 1;

  if (pts <= 1) return { score: 1, label: 'Weak', tone: 'weak' };
  if (pts === 2) return { score: 2, label: 'Fair', tone: 'fair' };
  if (pts === 3) return { score: 3, label: 'Good', tone: 'good' };
  return { score: 4, label: 'Strong', tone: 'strong' };
}

/**
 * Full backend-connected Authentication Overlay floating inside the heavily
 * blurred neon pink / cyan / green underground railway photograph.
 *
 * Modes: Sign In | Create Account | Forgot Password | Reset Password
 */
export const SignInOverlay: React.FC<SignInOverlayProps> = ({
  visible,
  initialMode = 'signin',
  notice = '',
  reducedMotion,
  onAuthenticated,
  onBackToDiary,
  onReplayTunnel,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [globalError, setGlobalError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState(notice);

  // Sign In fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Register fields
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [registeredUser, setRegisteredUser] = useState<AuthUser | null>(null);

  // Forgot / Reset fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [devResetHint, setDevResetHint] = useState('');

  const regStrength = useMemo(() => evaluatePasswordStrength(regPassword), [regPassword]);
  const resetStrength = useMemo(() => evaluatePasswordStrength(resetPassword), [resetPassword]);

  // Sync external notice when opening protected route while signed out
  useEffect(() => {
    if (visible && notice) {
      setSuccessMsg('');
      setGlobalError(notice);
    }
  }, [visible, notice]);

  useEffect(() => {
    if (visible) {
      setMode(initialMode);
    }
  }, [visible, initialMode]);

  // Mount / hide choreography with proper inert + focus cleanup
  useEffect(() => {
    const wrap = wrapRef.current;
    const card = cardRef.current;
    if (!wrap || !card) return;

    gsap.killTweensOf([wrap, card]);

    if (!visible) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && wrap.contains(activeEl)) {
        activeEl.blur();
      }
      wrap.setAttribute('inert', '');
      gsap.set(wrap, { opacity: 0, pointerEvents: 'none' });
      gsap.set(card, { y: 30, scale: 0.96, opacity: 0, filter: 'blur(8px)' });
      return;
    }

    wrap.removeAttribute('inert');

    if (reducedMotion) {
      gsap.set(wrap, { opacity: 1, pointerEvents: 'auto' });
      gsap.set(card, { y: 0, scale: 1, opacity: 1, filter: 'none' });
      return;
    }

    const tl = gsap.timeline();
    tl.to(wrap, { opacity: 1, pointerEvents: 'auto', duration: 0.35, ease: 'power2.out' });
    tl.fromTo(
      card,
      { y: 32, scale: 0.96, opacity: 0, filter: 'blur(12px)' },
      {
        y: 0,
        scale: 1,
        opacity: 1,
        filter: 'blur(0px)',
        duration: 0.78,
        ease: 'power3.out',
        clearProps: 'filter',
      },
      '<',
    );

    return () => {
      tl.kill();
    };
  }, [visible, reducedMotion]);

  // Smooth inner transition whenever switching between Sign In / Register / Forgot / Reset
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !visible) return;
    if (reducedMotion) {
      gsap.set(panel, { opacity: 1, y: 0 });
      return;
    }
    gsap.killTweensOf(panel);
    gsap.fromTo(
      panel,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.34, ease: 'power3.out' },
    );
  }, [mode, visible, reducedMotion]);

  const switchMode = (next: AuthMode, keepSuccess = false) => {
    setGlobalError('');
    setFieldErrors({});
    if (!keepSuccess) setSuccessMsg('');
    if (next !== 'register') setRegisteredUser(null);
    setMode(next);
  };

  // -------------------------
  // SUBMIT: SIGN IN
  // -------------------------
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    setSuccessMsg('');
    setFieldErrors({});

    const idTrimmed = identifier.trim();
    if (!idTrimmed) {
      setFieldErrors({ identifier: 'Enter your email or username.' });
      return;
    }
    if (!loginPassword) {
      setFieldErrors({ loginPassword: 'Enter your password.' });
      return;
    }

    setLoading(true);
    try {
      const { user } = await authApi.login({ identifier: idTrimmed, password: loginPassword });
      setLoginPassword('');
      onAuthenticated(user);
    } catch (err) {
      if (err instanceof ApiError) {
        setGlobalError(err.message);
      } else {
        setGlobalError('Could not reach the authentication server. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // -------------------------
  // SUBMIT: REGISTER
  // -------------------------
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    setSuccessMsg('');
    setFieldErrors({});

    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2) errs.fullName = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(regEmail.trim())) {
      errs.email = 'Enter a valid email address.';
    }
    if (!/^[a-zA-Z0-9._-]{3,24}$/.test(regUsername.trim())) {
      errs.username = '3–24 chars: letters, numbers, ., _, -.';
    }
    if (regPassword.length < 8 || !/[a-zA-Z]/.test(regPassword) || !/\d/.test(regPassword)) {
      errs.password = 'At least 8 characters with a letter and a number.';
    }
    if (regPassword !== regConfirm) {
      errs.confirmPassword = 'Passwords do not match.';
    }
    if (!acceptTerms) {
      errs.acceptTerms = 'Accept the Terms and Conditions to continue.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.register({
        fullName: fullName.trim(),
        email: regEmail.trim(),
        username: regUsername.trim(),
        password: regPassword,
        confirmPassword: regConfirm,
        acceptTerms,
      });
      setRegisteredUser(res.user);
      setIdentifier(res.user.email);
      setRegPassword('');
      setRegConfirm('');
      setSuccessMsg(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
        setGlobalError(err.message);
      } else {
        setGlobalError('Registration failed. Please ensure the server is running.');
      }
    } finally {
      setLoading(false);
    }
  };

  // -------------------------
  // SUBMIT: FORGOT PASSWORD
  // -------------------------
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    setSuccessMsg('');
    setFieldErrors({});
    setDevResetHint('');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(forgotEmail.trim())) {
      setFieldErrors({ forgotEmail: 'Enter a valid email address.' });
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.forgotPassword(forgotEmail.trim());
      setSuccessMsg(res.message);
      if (res.devResetToken) {
        setDevResetHint(res.devResetToken);
        setResetToken(res.devResetToken);
      }
      setMode('reset');
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Unable to request a reset code.');
    } finally {
      setLoading(false);
    }
  };

  // -------------------------
  // SUBMIT: RESET PASSWORD
  // -------------------------
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError('');
    setSuccessMsg('');
    setFieldErrors({});

    if (!resetToken.trim()) {
      setFieldErrors({ resetToken: 'Enter the reset code.' });
      return;
    }
    if (resetPassword.length < 8 || !/[a-zA-Z]/.test(resetPassword) || !/\d/.test(resetPassword)) {
      setFieldErrors({ resetPassword: 'At least 8 characters with a letter and a number.' });
      return;
    }
    if (resetPassword !== resetConfirm) {
      setFieldErrors({ resetConfirm: 'Passwords do not match.' });
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.resetPassword({
        token: resetToken.trim(),
        password: resetPassword,
        confirmPassword: resetConfirm,
      });
      setResetToken('');
      setResetPassword('');
      setResetConfirm('');
      setDevResetHint('');
      if (forgotEmail.trim()) setIdentifier(forgotEmail.trim());
      setSuccessMsg(res.message);
      switchMode('signin', true);
    } catch (err) {
      setGlobalError(err instanceof ApiError ? err.message : 'Could not reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      ref={wrapRef}
      className="signin-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'register' ? 'Create account' : 'Sign in'}
      aria-hidden={!visible}
    >
      <div className="signin-top-controls">
        <button type="button" className="signin-ghost-btn is-bare" onClick={onBackToDiary}>
          <ArrowLeft size={14} strokeWidth={1.6} aria-hidden="true" />
          back
        </button>

        <button type="button" className="signin-ghost-btn is-bare" onClick={onReplayTunnel}>
          replay tunnel
        </button>
      </div>

      <div ref={cardRef} className="signin-glass-card">
        {/* Seamless Sign In / Create Account switcher */}
        {(mode === 'signin' || mode === 'register') && !registeredUser && (
          <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className={`auth-tab ${mode === 'signin' ? 'is-active' : ''}`}
              onClick={() => switchMode('signin')}
            >
              sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'is-active' : ''}`}
              onClick={() => switchMode('register')}
            >
              create account
            </button>
            <span
              className={`auth-tab-indicator ${mode === 'register' ? 'is-right' : ''}`}
              aria-hidden="true"
            />
          </div>
        )}

        <div ref={panelRef} className="auth-panel">
          {globalError && (
            <p className="signin-banner is-error" role="alert">
              {globalError}
            </p>
          )}
          {successMsg && !registeredUser && (
            <p className="signin-banner is-success" role="status">
              {successMsg}
            </p>
          )}

          {/* -------------------- SIGN IN -------------------- */}
          {mode === 'signin' && (
            <>
              <div className="signin-header">
                <h2 className="signin-title">Sign in</h2>
                <p className="signin-subtitle">Step back into your diary.</p>
              </div>

              <form className="signin-form" onSubmit={handleSignInSubmit} noValidate>
                <div className="signin-field">
                  <label htmlFor="diary-identifier" className="signin-label">
                    Email or username
                  </label>
                  <input
                    id="diary-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com or username"
                    className={`signin-input ${fieldErrors.identifier ? 'has-error' : ''}`}
                    disabled={loading}
                  />
                  {fieldErrors.identifier && (
                    <span className="field-error">{fieldErrors.identifier}</span>
                  )}
                </div>

                <div className="signin-field">
                  <div className="signin-label-row">
                    <label htmlFor="diary-login-password" className="signin-label">
                      Password
                    </label>
                    <button
                      type="button"
                      className="auth-inline-link"
                      onClick={() => {
                        if (identifier.includes('@')) setForgotEmail(identifier);
                        switchMode('forgot');
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="signin-password-wrap">
                    <input
                      id="diary-login-password"
                      type={showLoginPw ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`signin-input signin-input-password ${
                        fieldErrors.loginPassword ? 'has-error' : ''
                      }`}
                      disabled={loading}
                    />
                    <button
                      type="button"
                      className="signin-eye-btn"
                      onClick={() => setShowLoginPw((v) => !v)}
                      aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPw ? (
                        <EyeOff size={16} strokeWidth={1.6} />
                      ) : (
                        <Eye size={16} strokeWidth={1.6} />
                      )}
                    </button>
                  </div>
                  {fieldErrors.loginPassword && (
                    <span className="field-error">{fieldErrors.loginPassword}</span>
                  )}
                </div>

                <button type="submit" className="signin-submit-btn is-bare" disabled={loading}>
                  {loading ? (
                    <span className="btn-loading">
                      <Loader2 size={16} className="spin" aria-hidden="true" />
                      signing in…
                    </span>
                  ) : (
                    'sign in'
                  )}
                </button>
              </form>
            </>
          )}

          {/* -------------------- REGISTER -------------------- */}
          {mode === 'register' && registeredUser && (
            <div className="signin-success">
              <div className="success-badge" aria-hidden="true">
                <Check size={22} strokeWidth={2.2} />
              </div>
              <h2 className="signin-title">Account created</h2>
              <p className="signin-subtitle">
                {successMsg || 'Your diary account is ready.'}
              </p>
              <p className="signin-success-email">
                {registeredUser.fullName} · @{registeredUser.username}
              </p>
              <button
                type="button"
                className="signin-submit-btn"
                onClick={() => {
                  setRegisteredUser(null);
                  switchMode('signin', true);
                }}
              >
                Continue to Sign in
              </button>
            </div>
          )}

          {mode === 'register' && !registeredUser && (
            <>
              <div className="signin-header is-compact">
                <h2 className="signin-title">Create account</h2>
                <p className="signin-subtitle">Begin your private year diary.</p>
              </div>

              <form className="signin-form is-compact" onSubmit={handleRegisterSubmit} noValidate>
                <div className="signin-field">
                  <label htmlFor="reg-fullname" className="signin-label">
                    Full name
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className={`signin-input ${fieldErrors.fullName ? 'has-error' : ''}`}
                    disabled={loading}
                  />
                  {fieldErrors.fullName && (
                    <span className="field-error">{fieldErrors.fullName}</span>
                  )}
                </div>

                <div className="auth-row-two">
                  <div className="signin-field">
                    <label htmlFor="reg-email" className="signin-label">
                      Email address
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={`signin-input ${fieldErrors.email ? 'has-error' : ''}`}
                      disabled={loading}
                    />
                    {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
                  </div>

                  <div className="signin-field">
                    <label htmlFor="reg-username" className="signin-label">
                      Username
                    </label>
                    <input
                      id="reg-username"
                      type="text"
                      autoComplete="username"
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value)}
                      placeholder="yourhandle"
                      className={`signin-input ${fieldErrors.username ? 'has-error' : ''}`}
                      disabled={loading}
                    />
                    {fieldErrors.username && (
                      <span className="field-error">{fieldErrors.username}</span>
                    )}
                  </div>
                </div>

                <div className="signin-field">
                  <label htmlFor="reg-password" className="signin-label">
                    Password
                  </label>
                  <div className="signin-password-wrap">
                    <input
                      id="reg-password"
                      type={showRegPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="At least 8 chars, letters & numbers"
                      className={`signin-input signin-input-password ${
                        fieldErrors.password ? 'has-error' : ''
                      }`}
                      disabled={loading}
                    />
                    <button
                      type="button"
                      className="signin-eye-btn"
                      onClick={() => setShowRegPw((v) => !v)}
                      aria-label={showRegPw ? 'Hide password' : 'Show password'}
                    >
                      {showRegPw ? (
                        <EyeOff size={16} strokeWidth={1.6} />
                      ) : (
                        <Eye size={16} strokeWidth={1.6} />
                      )}
                    </button>
                  </div>

                  {/* Live Password Strength Indicator */}
                  {regPassword && (
                    <div className="strength-wrap" aria-live="polite">
                      <div className="strength-bars">
                        {[1, 2, 3, 4].map((seg) => (
                          <span
                            key={seg}
                            className={`strength-bar ${
                              regStrength.score >= seg ? `is-${regStrength.tone}` : ''
                            }`}
                          />
                        ))}
                      </div>
                      <span className={`strength-label is-${regStrength.tone}`}>
                        {regStrength.label}
                      </span>
                    </div>
                  )}
                  {fieldErrors.password && (
                    <span className="field-error">{fieldErrors.password}</span>
                  )}
                </div>

                <div className="signin-field">
                  <label htmlFor="reg-confirm" className="signin-label">
                    Confirm password
                  </label>
                  <div className="signin-password-wrap">
                    <input
                      id="reg-confirm"
                      type={showRegConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={regConfirm}
                      onChange={(e) => setRegConfirm(e.target.value)}
                      placeholder="Repeat your password"
                      className={`signin-input signin-input-password ${
                        fieldErrors.confirmPassword ? 'has-error' : ''
                      }`}
                      disabled={loading}
                    />
                    <button
                      type="button"
                      className="signin-eye-btn"
                      onClick={() => setShowRegConfirm((v) => !v)}
                      aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showRegConfirm ? (
                        <EyeOff size={16} strokeWidth={1.6} />
                      ) : (
                        <Eye size={16} strokeWidth={1.6} />
                      )}
                    </button>
                  </div>
                  {fieldErrors.confirmPassword && (
                    <span className="field-error">{fieldErrors.confirmPassword}</span>
                  )}
                </div>

                <label className="terms-row">
                  <input
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                    disabled={loading}
                    className="terms-checkbox"
                  />
                  <span className="terms-text">
                    I accept the Terms and Conditions for storing my private diary account.
                  </span>
                </label>
                {fieldErrors.acceptTerms && (
                  <span className="field-error">{fieldErrors.acceptTerms}</span>
                )}

                <button type="submit" className="signin-submit-btn is-bare" disabled={loading}>
                  {loading ? (
                    <span className="btn-loading">
                      <Loader2 size={16} className="spin" aria-hidden="true" />
                      creating account…
                    </span>
                  ) : (
                    'create account'
                  )}
                </button>
              </form>
            </>
          )}

          {/* -------------------- FORGOT PASSWORD -------------------- */}
          {mode === 'forgot' && (
            <>
              <div className="signin-header">
                <h2 className="signin-title">Reset password</h2>
                <p className="signin-subtitle">Enter your email to receive a one-time reset code.</p>
              </div>

              <form className="signin-form" onSubmit={handleForgotSubmit} noValidate>
                <div className="signin-field">
                  <label htmlFor="forgot-email" className="signin-label">
                    Email address
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={`signin-input ${fieldErrors.forgotEmail ? 'has-error' : ''}`}
                    disabled={loading}
                  />
                  {fieldErrors.forgotEmail && (
                    <span className="field-error">{fieldErrors.forgotEmail}</span>
                  )}
                </div>

                <button type="submit" className="signin-submit-btn" disabled={loading}>
                  {loading ? (
                    <span className="btn-loading">
                      <Loader2 size={16} className="spin" aria-hidden="true" />
                      Issuing code…
                    </span>
                  ) : (
                    'Send reset code'
                  )}
                </button>

                <button
                  type="button"
                  className="auth-back-link"
                  onClick={() => switchMode('signin')}
                >
                  Back to Sign in
                </button>
              </form>
            </>
          )}

          {/* -------------------- RESET PASSWORD -------------------- */}
          {mode === 'reset' && (
            <>
              <div className="signin-header is-compact">
                <h2 className="signin-title">Choose a new password</h2>
                <p className="signin-subtitle">
                  Enter the reset code and your new password below.
                </p>
              </div>

              {devResetHint && (
                <p className="signin-dev-hint">
                  Local preview code: <code>{devResetHint}</code>
                </p>
              )}

              <form className="signin-form is-compact" onSubmit={handleResetSubmit} noValidate>
                <div className="signin-field">
                  <label htmlFor="reset-code" className="signin-label">
                    Reset code
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset code"
                    className={`signin-input ${fieldErrors.resetToken ? 'has-error' : ''}`}
                    disabled={loading}
                  />
                  {fieldErrors.resetToken && (
                    <span className="field-error">{fieldErrors.resetToken}</span>
                  )}
                </div>

                <div className="signin-field">
                  <label htmlFor="reset-password" className="signin-label">
                    New password
                  </label>
                  <div className="signin-password-wrap">
                    <input
                      id="reset-password"
                      type={showResetPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="At least 8 chars, letters & numbers"
                      className={`signin-input signin-input-password ${
                        fieldErrors.resetPassword ? 'has-error' : ''
                      }`}
                      disabled={loading}
                    />
                    <button
                      type="button"
                      className="signin-eye-btn"
                      onClick={() => setShowResetPw((v) => !v)}
                      aria-label={showResetPw ? 'Hide password' : 'Show password'}
                    >
                      {showResetPw ? (
                        <EyeOff size={16} strokeWidth={1.6} />
                      ) : (
                        <Eye size={16} strokeWidth={1.6} />
                      )}
                    </button>
                  </div>
                  {resetPassword && (
                    <div className="strength-wrap" aria-live="polite">
                      <div className="strength-bars">
                        {[1, 2, 3, 4].map((seg) => (
                          <span
                            key={seg}
                            className={`strength-bar ${
                              resetStrength.score >= seg ? `is-${resetStrength.tone}` : ''
                            }`}
                          />
                        ))}
                      </div>
                      <span className={`strength-label is-${resetStrength.tone}`}>
                        {resetStrength.label}
                      </span>
                    </div>
                  )}
                  {fieldErrors.resetPassword && (
                    <span className="field-error">{fieldErrors.resetPassword}</span>
                  )}
                </div>

                <div className="signin-field">
                  <label htmlFor="reset-confirm" className="signin-label">
                    Confirm new password
                  </label>
                  <input
                    id="reset-confirm"
                    type={showResetPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={resetConfirm}
                    onChange={(e) => setResetConfirm(e.target.value)}
                    placeholder="Repeat new password"
                    className={`signin-input ${fieldErrors.resetConfirm ? 'has-error' : ''}`}
                    disabled={loading}
                  />
                  {fieldErrors.resetConfirm && (
                    <span className="field-error">{fieldErrors.resetConfirm}</span>
                  )}
                </div>

                <button type="submit" className="signin-submit-btn" disabled={loading}>
                  {loading ? (
                    <span className="btn-loading">
                      <Loader2 size={16} className="spin" aria-hidden="true" />
                      Updating…
                    </span>
                  ) : (
                    'Update password'
                  )}
                </button>

                <button
                  type="button"
                  className="auth-back-link"
                  onClick={() => switchMode('signin')}
                >
                  Back to Sign in
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
