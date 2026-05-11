import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { loadPlaylist, setStatus, getDownload, recordDownload } from "@/lib/db";
import { downloadTrack, checkScdlAvailable } from "@/lib/scdl";
import { DOWNLOAD_DIR } from "@/lib/config";
import {
  downloadTrack as downloadTrackYtdlp,
  checkYtdlpAvailable,
} from "@/lib/ytdlp";
import { resolveStreamUrl, DrmProtectedError } from "@/lib/soundcloud";
import { downloadStreamToMp3, checkFfmpegAvailable } from "@/lib/ffmpeg";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const { playlist_id, spotify_id, force } = (await req.json()) as {
    playlist_id: string;
    spotify_id?: string;
    force?: boolean;
  };

  const check = await checkScdlAvailable();
  if (!check.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: `scdl not available: ${check.error}. Install with: pipx install scdl  (or pip3 install --user scdl)`,
      },
      { status: 500 },
    );
  }

  const p = loadPlaylist(playlist_id);
  const folder = DOWNLOAD_DIR;
  fs.mkdirSync(folder, { recursive: true });

  const targets = Object.values(p.tracks).filter((t) => {
    if (spotify_id) return t.spotify_id === spotify_id;
    if (force) return t.status === "matched" || t.status === "downloaded" || t.status === "error";
    return t.status === "matched" || t.status === "error";
  });

  type Outcome = {
    spotify_id: string;
    ok: boolean;
    error?: string;
    file_path?: string;
    source?: "scdl" | "ytdlp" | "scapi-ffmpeg" | "registry-copy" | "registry-existing";
  };
  const results: Outcome[] = [];

  for (const t of targets) {
    if (!t.soundcloud_url) {
      results.push({ spotify_id: t.spotify_id, ok: false, error: "no match" });
      continue;
    }
    setStatus(playlist_id, t.spotify_id, "downloading");

    try {
      const known = t.soundcloud_id ? getDownload(t.soundcloud_id) : undefined;
      const existingInFolder = known?.file_paths.find(
        (fp) => path.dirname(fp) === folder && fs.existsSync(fp),
      );

      if (!force && existingInFolder) {
        setStatus(playlist_id, t.spotify_id, "downloaded", { file_path: existingInFolder });
        results.push({
          spotify_id: t.spotify_id,
          ok: true,
          file_path: existingInFolder,
          source: "registry-existing",
        });
        continue;
      }

      if (!force && known) {
        const sourceFile = known.file_paths.find((fp) => fs.existsSync(fp));
        if (sourceFile) {
          const dest = path.join(folder, path.basename(sourceFile));
          if (!fs.existsSync(dest)) {
            fs.copyFileSync(sourceFile, dest);
          }
          recordDownload({
            soundcloud_id: known.soundcloud_id,
            soundcloud_url: known.soundcloud_url,
            title: known.title,
            file_path: dest,
          });
          setStatus(playlist_id, t.spotify_id, "downloaded", { file_path: dest });
          results.push({
            spotify_id: t.spotify_id,
            ok: true,
            file_path: dest,
            source: "registry-copy",
          });
          continue;
        }
      }

      let r = await downloadTrack(t.soundcloud_url, folder);
      let usedSource: Outcome["source"] = "scdl";
      const failures: string[] = [];
      if (!r.ok || !r.file_path) {
        failures.push(`scdl: ${r.error ?? "no file"}`);
        const yt = await checkYtdlpAvailable();
        if (yt.ok) {
          const fallback = await downloadTrackYtdlp(t.soundcloud_url, folder);
          if (fallback.ok && fallback.file_path) {
            r = fallback;
            usedSource = "ytdlp";
          } else {
            failures.push(`yt-dlp: ${fallback.error ?? "no file"}`);
          }
        } else {
          failures.push(`yt-dlp: not installed (pipx install yt-dlp)`);
        }
      }
      let drmError: DrmProtectedError | null = null;
      if (!r.ok || !r.file_path) {
        // Last resort: bypass scdl/yt-dlp extractors entirely. Talk to api-v2
        // directly, pick a working transcoding, hand the stream URL to ffmpeg.
        const ff = await checkFfmpegAvailable();
        if (!ff.ok) {
          failures.push(`ffmpeg: not installed (brew install ffmpeg) — needed for direct fallback`);
        } else {
          try {
            const stream = await resolveStreamUrl(t.soundcloud_url);
            const direct = await downloadStreamToMp3({
              streamUrl: stream.stream_url,
              targetDir: folder,
              uploader: stream.uploader,
              title: stream.title,
            });
            if (direct.ok && direct.file_path) {
              r = direct;
              usedSource = "scapi-ffmpeg";
            } else {
              failures.push(
                `direct (${stream.preset}/${stream.protocol}): ${direct.error ?? "no file"}`,
              );
            }
          } catch (e) {
            if (e instanceof DrmProtectedError) {
              drmError = e;
            } else {
              failures.push(`direct: ${e instanceof Error ? e.message : "err"}`);
            }
          }
        }
      }
      if (!r.ok || !r.file_path) {
        const msg = drmError
          ? `🔒 DRM-protected su SoundCloud — non scaricabile.\nFormati disponibili: ${drmError.presets.join(", ")}.\nCerca lo stesso brano da un altro upload SoundCloud (repost / edit / bootleg) col bottone Download attivo, oppure marca questa traccia come Skip.`
          : `All download methods failed.\n${failures.map((f) => `  • ${f}`).join("\n")}`;
        r = { ok: false, log: r.log ?? "", error: msg };
      }
      if (r.ok && r.file_path) {
        if (t.soundcloud_id) {
          recordDownload({
            soundcloud_id: t.soundcloud_id,
            soundcloud_url: t.soundcloud_url,
            title: t.soundcloud_title || path.basename(r.file_path),
            file_path: r.file_path,
          });
        }
        setStatus(playlist_id, t.spotify_id, "downloaded", { file_path: r.file_path });
        results.push({
          spotify_id: t.spotify_id,
          ok: true,
          file_path: r.file_path,
          source: usedSource,
        });
      } else {
        setStatus(playlist_id, t.spotify_id, "error", { error: r.error || "unknown" });
        results.push({ spotify_id: t.spotify_id, ok: false, error: r.error });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "unknown";
      setStatus(playlist_id, t.spotify_id, "error", { error: msg });
      results.push({ spotify_id: t.spotify_id, ok: false, error: msg });
    }
  }

  return NextResponse.json({ ok: true, folder, results });
}
