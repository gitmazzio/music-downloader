import { NextRequest, NextResponse } from "next/server";
import { loadPlaylist, setMatch, setSkipped, setStatus } from "@/lib/db";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { playlist_id, spotify_id, action, sc } = body as {
    playlist_id: string;
    spotify_id: string;
    action: "match" | "skip" | "reset";
    sc?: { url: string; id: string; title: string; duration_ms?: number };
  };
  try {
    if (action === "skip") {
      setSkipped(playlist_id, spotify_id);
    } else if (action === "match" && sc) {
      setMatch(playlist_id, spotify_id, sc);
    } else if (action === "reset") {
      const p = loadPlaylist(playlist_id);
      const t = p.tracks[spotify_id];
      const next = t?.soundcloud_url ? "matched" : "pending";
      setStatus(playlist_id, spotify_id, next, { error: "" });
    } else {
      return NextResponse.json({ error: "invalid request" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
