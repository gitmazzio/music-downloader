import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DOWNLOAD_DIR, SCDL_BIN } from "./config";

export interface DownloadResult {
  ok: boolean;
  file_path?: string;
  log: string;
  error?: string;
}

export function sanitizeFolderName(name: string): string {
  return (
    name
      .replace(/[\/\\:*?"<>|]+/g, "_")
      .replace(/\s+/g, " ")
      .trim() || "Untitled"
  );
}

export function playlistFolder(playlistName: string | undefined | null): string {
  const safe = sanitizeFolderName(playlistName || "Untitled");
  return path.join(DOWNLOAD_DIR, safe);
}

export async function downloadTrack(
  scUrl: string,
  targetDir: string = DOWNLOAD_DIR,
): Promise<DownloadResult> {
  fs.mkdirSync(targetDir, { recursive: true });
  const before = new Set(safeReadDir(targetDir));

  return await new Promise((resolve) => {
    const args = [
      "-l",
      scUrl,
      "--path",
      targetDir,
      "--addtofile",
      "--no-playlist-folder",
      "--original-art",
    ];
    const proc = spawn(SCDL_BIN, args, { env: process.env });
    let log = "";
    proc.stdout.on("data", (d) => (log += d.toString()));
    proc.stderr.on("data", (d) => (log += d.toString()));
    proc.on("error", (err) => {
      resolve({ ok: false, log, error: err.message });
    });
    proc.on("close", (code) => {
      if (code !== 0) {
        const tail = log.split("\n").slice(-15).join("\n").trim();
        return resolve({
          ok: false,
          log,
          error: `scdl exited with code ${code}${tail ? `\n${tail}` : ""}`,
        });
      }
      const after = safeReadDir(targetDir);
      const audioRe = /\.(mp3|m4a|flac|wav|ogg|aac|opus)$/i;
      const newFiles = after.filter((f) => !before.has(f) && audioRe.test(f));
      if (newFiles.length > 0) {
        const newest = pickNewest(newFiles.map((f) => path.join(targetDir, f)));
        return resolve({ ok: true, file_path: newest, log });
      }
      // scdl considers it ok but no new file landed.
      // This usually means "already downloaded" (same filename existed). Try to
      // recover the most recent matching file in the dir as the result.
      const recent = pickNewest(
        after.filter((f) => audioRe.test(f)).map((f) => path.join(targetDir, f)),
      );
      const alreadyMsg = /already.*download|file.*exist/i.test(log);
      if (recent && alreadyMsg) {
        return resolve({ ok: true, file_path: recent, log });
      }
      const tail = log.split("\n").slice(-15).join("\n").trim();
      resolve({
        ok: false,
        log,
        error: `scdl finished but no new audio file detected.\nscdl log:\n${tail || "(empty)"}`,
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

export async function checkScdlAvailable(): Promise<{ ok: boolean; version?: string; error?: string }> {
  return await new Promise((resolve) => {
    const proc = spawn(SCDL_BIN, ["--version"], { env: process.env });
    let out = "";
    proc.stdout.on("data", (d) => (out += d.toString()));
    proc.stderr.on("data", (d) => (out += d.toString()));
    proc.on("error", (err) => resolve({ ok: false, error: err.message }));
    proc.on("close", (code) => {
      if (code === 0) resolve({ ok: true, version: out.trim() });
      else resolve({ ok: false, error: `exited ${code}: ${out}` });
    });
  });
}
