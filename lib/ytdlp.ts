import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const YTDLP_BIN = process.env.YTDLP_BIN || "yt-dlp";

export interface DownloadResult {
  ok: boolean;
  file_path?: string;
  log: string;
  error?: string;
}

export async function checkYtdlpAvailable(): Promise<{
  ok: boolean;
  version?: string;
  error?: string;
}> {
  return await new Promise((resolve) => {
    const proc = spawn(YTDLP_BIN, ["--version"], { env: process.env });
    let out = "";
    proc.stdout.on("data", (d) => (out += d.toString()));
    proc.stderr.on("data", (d) => (out += d.toString()));
    proc.on("error", (err) => resolve({ ok: false, error: err.message }));
    proc.on("close", (code) => {
      if (code === 0) resolve({ ok: true, version: out.trim() });
      else resolve({ ok: false, error: `exited ${code}` });
    });
  });
}

export async function downloadTrack(
  scUrl: string,
  targetDir: string,
): Promise<DownloadResult> {
  fs.mkdirSync(targetDir, { recursive: true });
  const before = new Set(safeReadDir(targetDir));

  return await new Promise((resolve) => {
    // SoundCloud format IDs (yt-dlp): hls_mp3_128 / hls_opus_64 / hls_aac_160 / http_mp3_128
    // Some tracks have a broken hls_mp3_128 manifest (SoundCloud returns 404 on its info JSON).
    // We try working alternatives first and exclude hls_mp3_128 from the bestaudio fallback.
    const format = [
      "http_mp3_128",
      "hls_opus_64",
      "hls_aac_160",
      "hls_mp3_128",
      "bestaudio[format_id!=hls_mp3_128]",
      "bestaudio",
    ].join("/");
    const args = [
      "-f",
      format,
      "--extract-audio",
      "--audio-format",
      "mp3",
      "--audio-quality",
      "0",
      "--embed-metadata",
      "--embed-thumbnail",
      "--add-metadata",
      "--no-playlist",
      "--no-warnings",
      "-o",
      path.join(targetDir, "%(uploader)s - %(title)s.%(ext)s"),
      scUrl,
    ];
    const proc = spawn(YTDLP_BIN, args, { env: process.env });
    let log = "";
    proc.stdout.on("data", (d) => (log += d.toString()));
    proc.stderr.on("data", (d) => (log += d.toString()));
    proc.on("error", (err) => resolve({ ok: false, log, error: err.message }));
    proc.on("close", (code) => {
      if (code !== 0) {
        const tail = log.split("\n").slice(-15).join("\n").trim();
        return resolve({
          ok: false,
          log,
          error: `yt-dlp exited with code ${code}${tail ? `\n${tail}` : ""}`,
        });
      }
      const after = safeReadDir(targetDir);
      const audioRe = /\.(mp3|m4a|flac|wav|ogg|aac|opus)$/i;
      const newFiles = after.filter((f) => !before.has(f) && audioRe.test(f));
      const newest = pickNewest(newFiles.map((f) => path.join(targetDir, f)));
      if (newest) return resolve({ ok: true, file_path: newest, log });
      const tail = log.split("\n").slice(-15).join("\n").trim();
      resolve({
        ok: false,
        log,
        error: `yt-dlp finished but no audio file detected.\n${tail}`,
      });
    });
  });
}

function safeReadDir(dir: string): string[] {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

function pickNewest(files: string[]): string | undefined {
  let best: { f: string; m: number } | null = null;
  for (const f of files) {
    try {
      const m = fs.statSync(f).mtimeMs;
      if (!best || m > best.m) best = { f, m };
    } catch {}
  }
  return best?.f;
}
