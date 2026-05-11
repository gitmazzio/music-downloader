import { NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/spotify";
import { SPOTIFY_CLIENT_ID } from "@/lib/config";

export async function GET() {
  if (!SPOTIFY_CLIENT_ID) {
    return NextResponse.json(
      { error: "Missing SPOTIFY_CLIENT_ID. Configure .env.local" },
      { status: 500 },
    );
  }
  const state = Math.random().toString(36).slice(2);
  return NextResponse.redirect(authorizeUrl(state));
}
