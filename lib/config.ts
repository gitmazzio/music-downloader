import path from "node:path";
import os from "node:os";

export const DOWNLOAD_DIR =
  process.env.DOWNLOAD_DIR || path.join(os.homedir(), "Music", "DJ");

export const DB_PATH =
  process.env.DB_PATH ||
  path.join(process.cwd(), ".data", "music-downloader.db");

export const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID || "";
export const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET || "";
export const SPOTIFY_REDIRECT_URI =
  process.env.SPOTIFY_REDIRECT_URI ||
  "http://127.0.0.1:3000/api/auth/spotify/callback";

export const SCDL_BIN = process.env.SCDL_BIN || "scdl";
