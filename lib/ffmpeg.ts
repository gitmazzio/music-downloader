import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { sanitizeFolderName } from "./scdl";

const FFMPEG_BIN = process.env.FFMPEG_BIN || "ffmpeg";

export interface FfmpegResult {
  ok: boolean;
  file_path?: string;
  log: string;
  error?: string;
}

export async function checkFfmpegAvailable(): Promise<{
  ok: boolean;
  version?: string;
  error?: string;
}> {
  return await new Promise((resolve) => {
    const proc = spawn(FFMPEG_BIN, ["-version"], { env: process.env });
    let out = "";
    proc.stdout.on("data", (d) => (out += d.toString()));
    proc.stderr.on("data", (d) => (out += d.toString()));
    proc.on("error", (err) => resolve({ ok: false, error: err.message }));
    proc.on("close", (code) => {
      if (code === 0) {
        const m = out.match(/ffmpeg version (\S+)/);
        resolve({ ok: true, version: m?.[1] });
      } else resolve({ ok: false, error: `exited ${code}` });
    });
  });
}

// Download an arbitrary stream URL (HLS m3u8 or direct mp3/etc.) and remux to mp3.
// We always re-encode to mp3 (even if the source is already mp3) for consistency.
export async function downloadStreamToMp3(opts: {
  streamUrl: string;
  targetDir: string;
  uploader: string;
  title: string;
}): Promise<FfmpegResult> {
  fs.mkdirSync(opts.targetDir, { recursive: true });
  const baseName = sanitizeFolderName(`${opts.uploader} - ${opts.title}`);
  const outPath = path.join(opts.targetDir, `${baseName}.mp3`);

  return await new Promise((resolve) => {
    const args = [
      "-y",
      "-loglevel",
      "error",
      "-i",
      opts.streamUrl,
      "-vn",
      "-c:a",
      "libmp3lame",
      "-q:a",
      "2",
      outPath,
    ];
    const proc = spawn(FFMPEG_BIN, args, { env: process.env });
    let log = "";
    proc.stdout.on("data", (d) => (log += d.toString()));
    proc.stderr.on("data", (d) => (log += d.toString()));
    proc.on("error", (err) => resolve({ ok: false, log, error: err.message }));
    proc.on("close", (code) => {
      if (code !== 0) {
        const tail = log.split("\n").slice(-10).join("\n").trim();
        return resolve({
          ok: false,
          log,
          error: `ffmpeg exited ${code}${tail ? `\n${tail}` : ""}`,
        });
      }
      if (!fs.existsSync(outPath)) {
        return resolve({ ok: false, log, error: "ffmpeg succeeded but no output file" });
      }
      resolve({ ok: true, file_path: outPath, log });
    });
  });
}
