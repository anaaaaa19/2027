import React, { useEffect, useState } from 'react';
import { LogOut, Plus, Trash2, Loader2 } from 'lucide-react';
import { ApiError, authApi, type AuthUser, type DiaryEntry } from '../lib/authApi';

interface DiaryVaultProps {
  user: AuthUser;
  selectedYear: number;
  chamberCount?: number;
  onChangeYear: () => void;
  onLogout: () => void;
  onReplayOpening: () => void;
}

/**
 * Protected private Year Diary view — accessible strictly after server-side
 * session verification. Scoped to the user's chosen year and own entries only.
 */
export const DiaryVault: React.FC<DiaryVaultProps> = ({
  user,
  selectedYear,
  chamberCount,
  onChangeYear,
  onLogout,
  onReplayOpening,
}) => {
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const defaultDateForYear = () => {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${selectedYear}-${mm}-${dd}`;
  };

  const [entryDate, setEntryDate] = useState(defaultDateForYear);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  useEffect(() => {
    setEntryDate(defaultDateForYear());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear]);

  const yearEntries = entries.filter((item) => item.entryDate.startsWith(String(selectedYear)));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    authApi
      .listDiary()
      .then((res) => {
        if (!active) return;
        setEntries(res.entries);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setError(err instanceof ApiError ? err.message : 'Unable to load your diary entries.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onLogout]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim() || !body.trim()) {
      setError('Add a title and your entry before saving.');
      return;
    }

    setSaving(true);
    try {
      const { entry } = await authApi.createEntry({
        entryDate,
        title: title.trim(),
        body: body.trim(),
      });
      setEntries((prev) => [entry, ...prev]);
      setTitle('');
      setBody('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError('');
    try {
      await authApi.deleteEntry(id);
      setEntries((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete entry.');
    }
  };

  return (
    <div className="vault-shell">
      <div className="vault-bg" aria-hidden="true">
        <img src="/assets/eyes/surreal-eyes.jpg" alt="" className="vault-bg-img" />
        <div className="vault-bg-scrim" />
      </div>

      <header className="vault-header">
        <div className="vault-user-block">
          <span className="vault-greeting">{user.fullName}</span>
          <span className="vault-handle">@{user.username}</span>
        </div>

        <div className="vault-header-actions">
          <button type="button" className="signin-ghost-btn" onClick={onChangeYear}>
            Change Year
          </button>
          <button type="button" className="signin-ghost-btn is-bare" onClick={onReplayOpening}>
            opening art
          </button>
          <button type="button" className="signin-ghost-btn is-danger is-bare" onClick={onLogout}>
            <LogOut size={12} strokeWidth={1.6} aria-hidden="true" />
            sign out
          </button>
        </div>
      </header>

      <main className="vault-main">
        <section className="vault-composer-card" aria-label={`New ${selectedYear} diary entry`}>
          <div className="vault-year-eyebrow">
            {selectedYear}
            {chamberCount ? ` · ${chamberCount} ${chamberCount === 1 ? 'chamber' : 'chambers'}` : ''}
          </div>
          <h1 className="vault-title">Your Year Diary</h1>

          {error && (
            <p className="signin-banner is-error" role="alert">
              {error}
            </p>
          )}

          <form className="vault-form" onSubmit={handleSave}>
            <div className="vault-form-row">
              <div className="signin-field">
                <label htmlFor="entry-date" className="signin-label">
                  Date
                </label>
                <input
                  id="entry-date"
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="signin-input"
                  disabled={saving}
                />
              </div>

              <div className="signin-field vault-title-field">
                <label htmlFor="entry-title" className="signin-label">
                  Title
                </label>
                <input
                  id="entry-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="What stayed with you today?"
                  className="signin-input"
                  disabled={saving}
                  maxLength={140}
                />
              </div>
            </div>

            <div className="signin-field">
              <label htmlFor="entry-body" className="signin-label">
                Entry
              </label>
              <textarea
                id="entry-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write freely…"
                className="signin-input vault-textarea"
                disabled={saving}
              />
            </div>

            <div className="vault-form-footer">
              <button type="submit" className="signin-submit-btn vault-save-btn" disabled={saving}>
                {saving ? (
                  <span className="btn-loading">
                    <Loader2 size={15} className="spin" aria-hidden="true" />
                    Saving…
                  </span>
                ) : (
                  <span className="btn-loading">
                    <Plus size={15} strokeWidth={2} aria-hidden="true" />
                    Save entry
                  </span>
                )}
              </button>
            </div>
          </form>
        </section>

        <section className="vault-entries" aria-label={`Saved ${selectedYear} entries`}>
          {loading ? (
            <p className="vault-empty">Loading your {selectedYear} entries…</p>
          ) : yearEntries.length === 0 ? (
            <p className="vault-empty">
              No entries for {selectedYear} yet. Write your first note above so ordinary weeks stop
              blurring together.
            </p>
          ) : (
            <div className="vault-entry-list">
              {yearEntries.map((item) => (
                <article key={item.id} className="vault-entry-card">
                  <div className="vault-entry-head">
                    <div>
                      <time className="vault-entry-date">{item.entryDate}</time>
                      <h2 className="vault-entry-title">{item.title}</h2>
                    </div>
                    <button
                      type="button"
                      className="vault-delete-btn"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Delete entry ${item.title}`}
                    >
                      <Trash2 size={15} strokeWidth={1.6} />
                    </button>
                  </div>
                  <p className="vault-entry-body">{item.body}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
