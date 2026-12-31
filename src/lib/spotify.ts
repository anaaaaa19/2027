export interface DiarySoundtrack {
  entryDate: string;
  spotifyTrackId: string;
  spotifyUrl: string;
  title: string;
  artist: string;
  albumName?: string | null;
  artworkUrl?: string | null;
  updatedAt?: string;
}

const TRACK_ID_REGEX = /^[A-Za-z0-9]{22}$/;

/**
 * Extracts a canonical 22-character Spotify track ID from any valid Spotify track URL or URI:
 *   - https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=...
 *   - https://open.spotify.com/intl-en/track/4cOdK2wGLETKBW3PvgPWqT
 *   - spotify:track:4cOdK2wGLETKBW3PvgPWqT
 */
export function extractSpotifyTrackId(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;

  // URI format
  const uriMatch = input.match(/^spotify:track:([A-Za-z0-9]{22})$/i);
  if (uriMatch) return uriMatch[1];

  // URL format
  try {
    const withProto = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(withProto);
    if (!/(^|\.)spotify\.com$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/^(?:\/intl-[a-z-]+)?\/track\/([A-Za-z0-9]{22})(?:\/)?$/i);
    if (match && TRACK_ID_REGEX.test(match[1])) {
      return match[1];
    }
  } catch {
    return null;
  }

  return null;
}

export function buildSpotifyTrackUrl(trackId: string): string {
  return `https://open.spotify.com/track/${trackId}`;
}

export function buildSpotifyEmbedUrl(trackId: string): string {
  return `https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=0`;
}
