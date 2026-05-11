import { NextRequest, NextResponse } from "next/server";
import { listPlaylistTracks, listPlaylists } from "@/lib/spotify";
import { upsertTracks, loadPlaylist } from "@/lib/db";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const [tracks, all] = await Promise.all([
      listPlaylistTracks(id),
      listPlaylists(),
    ]);
    const meta = all.find((p) => p.id === id);
    upsertTracks(id, meta?.name ?? id, tracks);
    return NextResponse.json({ ok: true, playlist: loadPlaylist(id) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return NextResponse.json(loadPlaylist(id));
}
