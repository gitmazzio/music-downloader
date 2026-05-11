import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const PLAYLISTS_DIR = path.join(DATA_DIR, "playlists");
const AUTH_FILE = path.join(DATA_DIR, "auth.json");
const DOWNLOADS_FILE = path.join(DATA_DIR, "downloads.json");

function ensureDirs() {
  fs.mkdirSync(PLAYLISTS_DIR, { recursive: true });
}

function readJSON<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(file: string, data: unknown) {
  ensureDirs();
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

export type TrackStatus =
  | "pending"
  | "matched"
  | "skipped"
  | "downloading"
  | "downloaded"
  | "error";

export interface TrackRecord {
  spotify_id: string;
  spotify_name: string;
  spotify_artists: string[];
  soundcloud_url?: string;
  soundcloud_id?: string;
  soundcloud_title?: string;
  soundcloud_duration_ms?: number;
  file_path?: string;
  status: TrackStatus;
  error?: string;
  auto_matched?: boolean;
  updated_at: number;
}

export interface PlaylistFile {
  playlist_id: string;
  playlist_name?: string;
  tracks: Record<string, TrackRecord>;
}

function playlistPath(playlist_id: string) {
  return path.join(PLAYLISTS_DIR, `${playlist_id}.json`);
}

export function loadPlaylist(playlist_id: string): PlaylistFile {
  return readJSON<PlaylistFile>(playlistPath(playlist_id), {
    playlist_id,
    tracks: {},
  });
}

export function savePlaylist(p: PlaylistFile) {
  writeJSON(playlistPath(p.playlist_id), p);
}

export function upsertTracks(
  playlist_id: string,
  playlist_name: string,
  tracks: { id: string; name: string; artists: string[] }[],
) {
  const p = loadPlaylist(playlist_id);
  p.playlist_name = playlist_name;
  const now = Math.floor(Date.now() / 1000);
  for (const t of tracks) {
    if (!p.tracks[t.id]) {
      p.tracks[t.id] = {
        spotify_id: t.id,
        spotify_name: t.name,
        spotify_artists: t.artists,
        status: "pending",
        updated_at: now,
      };
    } else {
      p.tracks[t.id].spotify_name = t.name;
      p.tracks[t.id].spotify_artists = t.artists;
    }
  }
  savePlaylist(p);
  return p;
}

export function setMatch(
  playlist_id: string,
  spotify_id: string,
  sc: { url: string; id: string; title: string; duration_ms?: number },
  opts?: { auto?: boolean },
) {
  const p = loadPlaylist(playlist_id);
  const t = p.tracks[spotify_id];
  if (!t) throw new Error("Track not found");
  t.soundcloud_url = sc.url;
  t.soundcloud_id = sc.id;
  t.soundcloud_title = sc.title;
  t.soundcloud_duration_ms = sc.duration_ms;
  t.status = "matched";
  t.error = undefined;
  t.auto_matched = opts?.auto ?? false;
  t.updated_at = Math.floor(Date.now() / 1000);
  savePlaylist(p);
}

export function setStatus(
  playlist_id: string,
  spotify_id: string,
  status: TrackStatus,
  extra?: { file_path?: string; error?: string },
) {
  const p = loadPlaylist(playlist_id);
  const t = p.tracks[spotify_id];
  if (!t) throw new Error("Track not found");
  t.status = status;
  if (extra?.file_path !== undefined) t.file_path = extra.file_path;
  if (extra?.error !== undefined) t.error = extra.error;
  t.updated_at = Math.floor(Date.now() / 1000);
  savePlaylist(p);
}

export function setSkipped(playlist_id: string, spotify_id: string) {
  setStatus(playlist_id, spotify_id, "skipped");
}

export interface AuthRecord {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  scope?: string;
}

export function getAuth(provider: string): AuthRecord | undefined {
  const all = readJSON<Record<string, AuthRecord>>(AUTH_FILE, {});
  return all[provider];
}

export function saveAuth(provider: string, a: AuthRecord) {
  const all = readJSON<Record<string, AuthRecord>>(AUTH_FILE, {});
  all[provider] = { ...all[provider], ...a };
  writeJSON(AUTH_FILE, all);
}

export interface DownloadRecord {
  soundcloud_id: string;
  soundcloud_url: string;
  title: string;
  file_paths: string[];
  first_downloaded_at: number;
  last_seen_at: number;
}

type DownloadsFile = Record<string, DownloadRecord>;

export function getDownload(soundcloud_id: string): DownloadRecord | undefined {
  const all = readJSON<DownloadsFile>(DOWNLOADS_FILE, {});
  return all[soundcloud_id];
}

export function recordDownload(rec: {
  soundcloud_id: string;
  soundcloud_url: string;
  title: string;
  file_path: string;
}) {
  const all = readJSON<DownloadsFile>(DOWNLOADS_FILE, {});
  const now = Math.floor(Date.now() / 1000);
  const existing = all[rec.soundcloud_id];
  if (existing) {
    if (!existing.file_paths.includes(rec.file_path)) {
      existing.file_paths.push(rec.file_path);
    }
    existing.last_seen_at = now;
    existing.title = rec.title;
    existing.soundcloud_url = rec.soundcloud_url;
  } else {
    all[rec.soundcloud_id] = {
      soundcloud_id: rec.soundcloud_id,
      soundcloud_url: rec.soundcloud_url,
      title: rec.title,
      file_paths: [rec.file_path],
      first_downloaded_at: now,
      last_seen_at: now,
    };
  }
  writeJSON(DOWNLOADS_FILE, all);
}

export function listDownloads(): DownloadRecord[] {
  return Object.values(readJSON<DownloadsFile>(DOWNLOADS_FILE, {}));
}
