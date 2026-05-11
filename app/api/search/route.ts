import { NextRequest, NextResponse } from "next/server";
import { searchTracks } from "@/lib/soundcloud";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q");
  if (!q) return NextResponse.json({ error: "missing q" }, { status: 400 });
  try {
    const results = await searchTracks(q, 8);
    return NextResponse.json({ results });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ error: msg, results: [] }, { status: 500 });
  }
}
