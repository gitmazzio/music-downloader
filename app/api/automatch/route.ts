import { NextRequest, NextResponse } from "next/server";
import { loadPlaylist, setMatch } from "@/lib/db";
import { searchTracks, type SCSearchHit } from "@/lib/soundcloud";

// Pick the best result with a bias toward extended mixes:
// - Drop snippets (<90s) and full DJ mixes (>15min)
// - Prefer the longest among the remaining (DJ-friendly: extended/club mix > radio edit)
// - Fall back to the first result if nothing fits the window
function pickBest(results: SCSearchHit[]): SCSearchHit | null {
  if (results.length === 0) return null;
  const MIN = 90 * 1000;
  const MAX = 15 * 60 * 1000;
  const inRange = results.filter((r) => r.duration_ms >= MIN && r.duration_ms <= MAX);
  if (inRange.length === 0) return results[0];
  // Sort by duration desc → first wins (longest reasonable = extended mix)
  return [...inRange].sort((a, b) => b.duration_ms - a.duration_ms)[0];
}

export async function POST(req: NextRequest) {
  const { playlist_id, only_pending = true } = (await req.json()) as {
    playlist_id: string;
    only_pending?: boolean;
  };

  const p = loadPlaylist(playlist_id);
  const targets = Object.values(p.tracks).filter((t) =>
    only_pending ? t.status === "pending" : t.status !== "downloaded",
  );

  const results: { spotify_id: string; matched: boolean; reason?: string }[] = [];
  for (const t of targets) {
    const query = `${t.spotify_artists.join(" ")} ${t.spotify_name}`;
    try {
      const hits = await searchTracks(query, 8);
      const best = pickBest(hits);
      if (!best) {
        results.push({ spotify_id: t.spotify_id, matched: false, reason: "no results" });
        continue;
      }
      setMatch(
        playlist_id,
        t.spotify_id,
        { url: best.url, id: best.id, title: best.title, duration_ms: best.duration_ms },
        { auto: true },
      );
      results.push({ spotify_id: t.spotify_id, matched: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "unknown";
      results.push({ spotify_id: t.spotify_id, matched: false, reason: msg });
    }
  }

  return NextResponse.json({
    ok: true,
    matched: results.filter((r) => r.matched).length,
    total: results.length,
    results,
  });
}
