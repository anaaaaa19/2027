import type { DiarySoundtrack } from './spotify';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  username: string;
  createdAt: string;
}

export interface DiaryEntry {
  id: number;
  entryDate: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  soundtrack?: DiarySoundtrack | null;
}

export interface WishChamber {
  chamberIndex: number;
  title: string;
  body: string;
  unlockedAt: string | null;
  updatedAt: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : 'Something went wrong. Please try again.',
      res.status,
      data.fieldErrors as Record<string, string> | undefined,
    );
  }

  return data as T;
}

export const authApi = {
  me: () => requestJson<{ user: AuthUser }>('/api/auth/me', { method: 'GET' }),

  register: (payload: {
    fullName: string;
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
    acceptTerms: boolean;
  }) =>
    requestJson<{ message: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { identifier: string; password: string }) =>
    requestJson<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  forgotPassword: (email: string) =>
    requestJson<{ message: string; devResetToken?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (payload: { token: string; password: string; confirmPassword: string }) =>
    requestJson<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listDiary: (params?: { year?: number; date?: string }) => {
    const qs = new URLSearchParams();
    if (params?.year) qs.set('year', String(params.year));
    if (params?.date) qs.set('date', params.date);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ entries: DiaryEntry[] }>(`/api/diary${suffix}`, { method: 'GET' });
  },

  createEntry: (payload: { entryDate: string; title: string; body: string }) =>
    requestJson<{ entry: DiaryEntry }>('/api/diary', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateEntry: (id: number, payload: { title: string; body: string }) =>
    requestJson<{ entry: DiaryEntry }>(`/api/diary/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteEntry: (id: number) =>
    requestJson<{ ok: boolean }>(`/api/diary/${id}`, { method: 'DELETE' }),

  listChambers: (year: number) =>
    requestJson<{ chambers: WishChamber[] }>(`/api/chambers?year=${year}`, { method: 'GET' }),

  saveChamber: (year: number, chamberIndex: number, payload: { title: string; body: string }) =>
    requestJson<{ chamber: WishChamber }>(`/api/chambers/${year}/${chamberIndex}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  lookupSpotifyTrack: (url: string) =>
    requestJson<{ track: Omit<DiarySoundtrack, 'entryDate' | 'updatedAt'> }>(
      `/api/spotify/oembed?url=${encodeURIComponent(url)}`,
      { method: 'GET' },
    ),

  listSoundtracks: (year?: number) =>
    requestJson<{ soundtracks: DiarySoundtrack[] }>(
      `/api/soundtracks${year ? `?year=${year}` : ''}`,
      { method: 'GET' },
    ),

  saveSoundtrack: (
    entryDate: string,
    payload: {
      spotifyTrackId: string;
      spotifyUrl: string;
      title: string;
      artist: string;
      albumName?: string | null;
      artworkUrl?: string | null;
      diaryEntryId?: number | null;
    },
  ) =>
    requestJson<{ soundtrack: DiarySoundtrack }>(`/api/soundtracks/${entryDate}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteSoundtrack: (entryDate: string) =>
    requestJson<{ ok: boolean }>(`/api/soundtracks/${entryDate}`, { method: 'DELETE' }),

  listDiaryYears: () =>
    requestJson<{
      years: Array<{
        year: number;
        entryCount: number;
        chamberCount: number;
        soundtrackCount: number;
      }>;
    }>('/api/diary/years', { method: 'GET' }),

  deleteDiaryYear: (year: number) =>
    requestJson<{ ok: boolean; year: number }>(`/api/diary/year/${year}`, {
      method: 'DELETE',
    }),

  changePassword: (payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    requestJson<{ message: string }>('/api/account/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  exportAccountData: () =>
    requestJson<Record<string, unknown>>('/api/account/export', { method: 'GET' }),

  deleteAccount: (payload: { password: string; confirm: string }) =>
    requestJson<{ ok: boolean; message: string }>('/api/account', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    }),
};
