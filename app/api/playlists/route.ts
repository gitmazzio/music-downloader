import { NextResponse } from "next/server";
import { listPlaylists, isConnected } from "@/lib/spotify";

export async function GET() {
  if (!isConnected()) {
    return NextResponse.json({ connected: false, playlists: [] });
  }
  try {
    const playlists = await listPlaylists();
    return NextResponse.json({ connected: true, playlists });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ connected: true, error: msg, playlists: [] }, { status: 500 });
  }
}
