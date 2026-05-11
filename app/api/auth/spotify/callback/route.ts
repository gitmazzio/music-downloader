import { NextRequest, NextResponse } from "next/server";
import { exchangeCode } from "@/lib/spotify";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const error = req.nextUrl.searchParams.get("error");
  if (error) {
    return NextResponse.redirect(new URL(`/?spotify_error=${error}`, req.url));
  }
  if (!code) {
    return NextResponse.redirect(new URL("/?spotify_error=missing_code", req.url));
  }
  try {
    await exchangeCode(code);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.redirect(new URL(`/?spotify_error=${encodeURIComponent(msg)}`, req.url));
  }
  return NextResponse.redirect(new URL("/?spotify=connected", req.url));
}
