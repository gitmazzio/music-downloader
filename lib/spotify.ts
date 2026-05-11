import {
  SPOTIFY_CLIENT_ID,
  SPOTIFY_CLIENT_SECRET,
  SPOTIFY_REDIRECT_URI,
} from "./config";
import { getAuth, saveAuth } from "./db";

const SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "user-read-private",
].join(" ");

export function authorizeUrl(state: string) {
  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: SPOTIFY_REDIRECT_URI,
    scope: SCOPES,
    state,
  });
  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export async function exchangeCode(code: string) {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " +
        Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString(
          "base64",
        ),
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
    }),
  });
  if (!res.ok) throw new Error(`Spotify token exchange failed: ${await res.text()}`);
  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
    token_type: string;
  };
  saveAuth("spotify", {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + data.expires_in - 30,
    scope: data.scope,
  });
  return data;
}

async function refreshIfNeeded(): Promise<string> {
  const auth = getAuth("spotify");
  if (!auth) throw new Error("Spotify not connected");
  const now = Math.floor(Date.now() / 1000);
  if (auth.expires_at && auth.expires_at > now) return auth.access_token;
  if (!auth.refresh_token) throw new Error("Missing refresh token, please reconnect");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " +
        Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString(
          "base64",
        ),
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: auth.refresh_token,
    }),
  });
  if (!res.ok) throw new Error(`Spotify refresh failed: ${await res.text()}`);
  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    scope?: string;
  };
  saveAuth("spotify", {
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? auth.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + data.expires_in - 30,
    scope: data.scope ?? auth.scope,
  });
  return data.access_token;
}

export class SpotifyApiError extends Error {
  status: number;
  path: string;
  constructor(path: string, status: number, body: string) {
    super(`Spotify API ${path} failed: ${status} ${body}`);
    this.status = status;
    this.path = path;
  }
}

async function api<T>(path: string): Promise<T> {
  const token = await refreshIfNeeded();
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new SpotifyApiError(path, res.status, await res.text());
  return res.json() as Promise<T>;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  images: { url: string }[];
  tracks: { total: number };
  owner: { id: string; display_name: string };
}

export async function listPlaylists(): Promise<SpotifyPlaylist[]> {
  const out: SpotifyPlaylist[] = [];
  let url = "/me/playlists?limit=50";
  while (true) {
    const data = await api<{ items: SpotifyPlaylist[]; next: string | null }>(url);
    out.push(...data.items);
    if (!data.next) break;
    url = data.next.replace("https://api.spotify.com/v1", "");
  }
  return out;
}

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: string[];
}

type ItemsPage = {
  items: {
    item: {
      type: string;
      id: string;
      name: string;
      artists: { name: string }[];
    } | null;
  }[];
  next: string | null;
};

export async function listPlaylistTracks(playlistId: string): Promise<SpotifyTrack[]> {
  const out: SpotifyTrack[] = [];
  let url = `/playlists/${playlistId}/items?limit=100&fields=items(item(type,id,name,artists(name))),next`;
  while (true) {
    const data = await api<ItemsPage>(url);
    for (const it of data.items) {
      const inner = it.item;
      if (!inner || inner.type !== "track" || !inner.id) continue;
      out.push({
        id: inner.id,
        name: inner.name,
        artists: inner.artists.map((a) => a.name),
      });
    }
    if (!data.next) break;
    url = data.next.replace("https://api.spotify.com/v1", "");
  }
  return out;
}

export function isConnected() {
  return !!getAuth("spotify");
}
