import { NextResponse } from "next/server";
import { isConnected } from "@/lib/spotify";
import { checkScdlAvailable } from "@/lib/scdl";
import { checkYtdlpAvailable } from "@/lib/ytdlp";
import { DOWNLOAD_DIR, SPOTIFY_CLIENT_ID } from "@/lib/config";

export async function GET() {
  const [scdl, ytdlp] = await Promise.all([
    checkScdlAvailable(),
    checkYtdlpAvailable(),
  ]);
  return NextResponse.json({
    spotify_configured: !!SPOTIFY_CLIENT_ID,
    spotify_connected: isConnected(),
    scdl,
    ytdlp,
    download_dir: DOWNLOAD_DIR,
  });
}
