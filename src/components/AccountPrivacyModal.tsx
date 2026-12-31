import React, { useEffect, useState } from 'react';
import { Download, Loader2, Shield, Trash2, X } from 'lucide-react';
import { ApiError, authApi, type AuthUser } from '../lib/authApi';

interface YearSummary {
  year: number;
  entryCount: number;
  chamberCount: number;
  soundtrackCount: number;
}

interface AccountPrivacyModalProps {
  user: AuthUser;
  onClose: () => void;
  onYearDeleted: (year: number) => void;
  onAccountDeleted: () => void;
}

type ModalTab = 'overview' | 'password' | 'privacy';

export const AccountPrivacyModal: React.FC<AccountPrivacyModalProps> = ({
  user,
  onClose,
  onYearDeleted,
  onAccountDeleted,
}) => {
  const [tab, setTab] = useState<ModalTab>('overview');
  const [years, setYears] = useState<YearSummary[]>([]);
  const [yearsLoading, setYearsLoading] = useState(true);
  const [busyYear, setBusyYear] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Delete account state
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [status, setStatus] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    setYearsLoading(true);
    authApi
      .listDiaryYears()
      .then(({ years: list }) => {
        if (active) setYears(list);
      })
      .catch(() => {
        if (active) setYears([]);
      })
      .finally(() => {
        if (active) setYearsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleExport = async () => {
    setStatus(null);
    setExporting(true);
    try {
      const data = await authApi.exportAccountData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `year-diary-export-${user.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus({ kind: 'ok', text: 'Your diary export has been downloaded.' });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Could not export your data.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteYear = async (year: number) => {
    const confirmed = window.confirm(
      `Permanently delete ALL entries, wishes, chambers, and soundtracks for ${year}? This cannot be undone.`,
    );
    if (!confirmed) return;
    setStatus(null);
    setBusyYear(year);
    try {
      await authApi.deleteDiaryYear(year);
      setYears((prev) => prev.filter((y) => y.year !== year));
      setStatus({ kind: 'ok', text: `Deleted all data for ${year}.` });
      onYearDeleted(year);
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Could not delete that year.',
      });
    } finally {
      setBusyYear(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setPwBusy(true);
    try {
      const res = await authApi.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatus({ kind: 'ok', text: res.message });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Could not update password.',
      });
    } finally {
      setPwBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setDeleteBusy(true);
    try {
      await authApi.deleteAccount({
        password: deletePassword,
        confirm: deleteConfirmText.trim(),
      });
      onAccountDeleted();
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Could not delete account.',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  const joinedLabel = (() => {
    try {
      return new Date(user.createdAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return user.createdAt;
    }
  })();

  return (
    <div
      className="acct-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Account and privacy settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="acct-panel">
        <div className="acct-head">
          <div className="acct-title-wrap">
            <Shield size={16} strokeWidth={1.6} aria-hidden="true" />
            <h2 className="acct-title">account &amp; privacy</h2>
          </div>
          <button
            type="button"
            className="acct-close-btn"
            onClick={onClose}
            aria-label="Close account settings"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <nav className="acct-tabs" aria-label="Account sections">
          {(['overview', 'password', 'privacy'] as ModalTab[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`acct-tab ${tab === t ? 'is-active' : ''}`}
              onClick={() => {
                setTab(t);
                setStatus(null);
              }}
            >
              {t === 'overview' ? 'data & years' : t === 'password' ? 'security' : 'privacy notice'}
            </button>
          ))}
        </nav>

        {status && (
          <p className={`acct-status ${status.kind === 'error' ? 'is-error' : 'is-ok'}`} role="status">
            {status.text}
          </p>
        )}

        {tab === 'overview' && (
          <div className="acct-section">
            <div className="acct-profile-grid">
              <div>
                <span className="acct-label">name</span>
                <p className="acct-value">{user.fullName}</p>
              </div>
              <div>
                <span className="acct-label">username</span>
                <p className="acct-value">@{user.username}</p>
              </div>
              <div>
                <span className="acct-label">email</span>
                <p className="acct-value">{user.email}</p>
              </div>
              <div>
                <span className="acct-label">joined</span>
                <p className="acct-value">{joinedLabel}</p>
              </div>
            </div>

            <div className="acct-divider" />

            <div className="acct-row-between">
              <span className="acct-label">personal copy</span>
              <button
                type="button"
                className="acct-text-btn"
                onClick={handleExport}
                disabled={exporting}
              >
                {exporting ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                export my diary (json)
              </button>
            </div>

            <div className="acct-divider" />

            <span className="acct-label">saved diary years</span>
            {yearsLoading ? (
              <p className="acct-muted">loading years…</p>
            ) : years.length === 0 ? (
              <p className="acct-muted">no saved entries or chambers yet.</p>
            ) : (
              <ul className="acct-year-list">
                {years.map((y) => (
                  <li key={y.year} className="acct-year-item">
                    <div>
                      <strong className="acct-year-num">{y.year}</strong>
                      <span className="acct-muted">
                        {' '}
                        · {y.entryCount} {y.entryCount === 1 ? 'entry' : 'entries'} ·{' '}
                        {y.chamberCount} {y.chamberCount === 1 ? 'chamber' : 'chambers'} ·{' '}
                        {y.soundtrackCount} {y.soundtrackCount === 1 ? 'song' : 'songs'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="acct-danger-link"
                      disabled={busyYear === y.year}
                      onClick={() => handleDeleteYear(y.year)}
                    >
                      <Trash2 size={13} />
                      {busyYear === y.year ? 'deleting…' : 'delete year'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'password' && (
          <div className="acct-section">
            <form className="acct-form" onSubmit={handleChangePassword}>
              <h3 className="acct-subheading">change password</h3>
              <label className="acct-field">
                <span className="acct-label">current password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="acct-input"
                  required
                />
              </label>
              <label className="acct-field">
                <span className="acct-label">new password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="acct-input"
                  placeholder="at least 8 chars, letters & numbers"
                  required
                />
              </label>
              <label className="acct-field">
                <span className="acct-label">confirm new password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="acct-input"
                  required
                />
              </label>
              <button type="submit" className="acct-text-btn" disabled={pwBusy}>
                {pwBusy ? 'updating…' : 'update password & revoke other sessions'}
              </button>
            </form>

            <div className="acct-divider" />

            <form className="acct-form" onSubmit={handleDeleteAccount}>
              <h3 className="acct-subheading is-danger">delete account permanently</h3>
              <p className="acct-muted">
                This immediately removes your profile, sessions, diary entries, wish chambers, and
                saved soundtrack metadata from the database. Download an export first if you want a
                copy.
              </p>
              <label className="acct-field">
                <span className="acct-label">confirm password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="acct-input"
                  required
                />
              </label>
              <label className="acct-field">
                <span className="acct-label">type DELETE to confirm</span>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="acct-input"
                  placeholder="DELETE"
                  required
                />
              </label>
              <button type="submit" className="acct-danger-link is-strong" disabled={deleteBusy}>
                <Trash2 size={13} />
                {deleteBusy ? 'deleting account…' : 'permanently delete my account'}
              </button>
            </form>
          </div>
        )}

        {tab === 'privacy' && (
          <div className="acct-section acct-privacy-copy">
            <h3 className="acct-subheading">what we store</h3>
            <p>
              Your name, username, email address, securely hashed password (scrypt with random
              per-user salt), active session token hashes, diary entries, wish chambers, and any
              Spotify track links/metadata you explicitly attach to a date.
            </p>
            <h3 className="acct-subheading">who can access it</h3>
            <p>
              Every diary entry, chamber, and soundtrack is private by default and strictly scoped
              to your authenticated server-side session. There are no public diary URLs, no search
              engine indexing, and no analytics or third-party trackers receiving your diary text.
            </p>
            <h3 className="acct-subheading">spotify embeds</h3>
            <p>
              When you choose a soundtrack, only the Spotify track URL/ID is looked up against
              Spotify&apos;s official oEmbed/embed service. Your diary text is never sent to Spotify.
            </p>
            <h3 className="acct-subheading">export &amp; deletion</h3>
            <p>
              You can export your complete diary as JSON or permanently delete an individual entry,
              a full diary year, or your entire account at any time from the tabs above. Existing
              point-in-time database backups expire automatically according to the server&apos;s
              retention schedule.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
