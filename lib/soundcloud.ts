// Resolve a public SoundCloud client_id by scraping soundcloud.com (same approach scdl uses).
// Then expose search/track lookup against api-v2.soundcloud.com.

let cachedClientId: { id: string; ts: number } | null = null;
const CLIENT_ID_TTL_MS = 6 * 60 * 60 * 1000; // 6h

async function resolveClientId(): Promise<string> {
  if (cachedClientId && Date.now() - cachedClientId.ts < CLIENT_ID_TTL_MS) {
    return cachedClientId.id;
  }
  const html = await (await fetch("https://soundcloud.com/", {
    headers: { "User-Agent": "Mozilla/5.0" },
  })).text();
  const scriptUrls = Array.from(
    html.matchAll(/<script[^>]+src="([^"]+\.js)"/g),
  ).map((m) => m[1]);
  for (const url of scriptUrls.reverse()) {
    const js = await (await fetch(url)).text();
    const m = js.match(/client_id\s*[:=]\s*"([a-zA-Z0-9]{20,})"/);
    if (m) {
      cachedClientId = { id: m[1], ts: Date.now() };
      return m[1];
    }
  }
  throw new Error("Could not resolve SoundCloud client_id");
}

export interface SCTrack {
  id: number;
  title: string;
  permalink_url: string;
  duration: number;
  user: { username: string; permalink: string };
  artwork_url: string | null;
  playback_count?: number;
  likes_count?: number;
}

export interface SCSearchHit {
  id: string;
  url: string;
  title: string;
  artist: string;
  duration_ms: number;
  artwork_url: string | null;
  plays?: number;
  likes?: number;
}

interface Transcoding {
  url: string;
  preset: string;
  format: { protocol: string; mime_type: string };
}

export class DrmProtectedError extends Error {
  presets: string[];
  constructor(presets: string[]) {
    super(
      `Track is DRM-protected on SoundCloud (encrypted HLS). All available formats use protected streams: ${presets.join(", ")}. SoundCloud applies DRM to some label-signed releases — this brano cannot be downloaded by any standard tool. Try: cerca lo stesso pezzo su SoundCloud da un altro upload (repost / edit / bootleg) che mostri il bottone Download attivo.`,
    );
    this.name = "DrmProtectedError";
    this.presets = presets;
  }
}

function isDrmProtocol(protocol: string): boolean {
  const p = protocol.toLowerCase();
  return p.includes("encrypt") || p.includes("cbc") || p.includes("drm") || p.includes("fairplay");
}

interface ResolvedTrack {
  id: number;
  title: string;
  user?: { username?: string };
  media?: { transcodings?: Transcoding[] };
  permalink_url?: string;
}

async function resolveTrack(scUrl: string): Promise<ResolvedTrack> {
  const cid = await resolveClientId();
  const res = await fetch(
    `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(scUrl)}&client_id=${cid}`,
    { headers: { "User-Agent": "Mozilla/5.0" } },
  );
  if (!res.ok) throw new Error(`SoundCloud resolve failed: ${res.status}`);
  return (await res.json()) as ResolvedTrack;
}

export interface ResolvedStream {
  stream_url: string;
  protocol: string;
  preset: string;
  mime: string;
  title: string;
  uploader: string;
}

// Talk to api-v2 directly. Iterates over transcodings in our preference order,
// trying each one's media URL until one returns a usable stream URL.
// This bypasses yt-dlp's SoundCloud extractor which aborts on the first broken
// transcoding (e.g. when hls_mp3 manifest 404s).
// Throws DrmProtectedError if every transcoding uses an encrypted protocol.
export async function resolveStreamUrl(scUrl: string): Promise<ResolvedStream> {
  const cid = await resolveClientId();
  const track = await resolveTrack(scUrl);
  const transcodings = track.media?.transcodings ?? [];
  if (transcodings.length === 0) throw new Error("no transcodings available");

  const drmTranscodings = transcodings.filter((t) => isDrmProtocol(t.format.protocol));
  const usableTranscodings = transcodings.filter((t) => !isDrmProtocol(t.format.protocol));
  if (usableTranscodings.length === 0) {
    throw new DrmProtectedError(drmTranscodings.map((t) => `${t.preset} (${t.format.protocol})`));
  }

  // Preference: progressive (single file, most stable) > opus (small) > aac > mp3 (often broken)
  const score = (t: Transcoding): number => {
    if (t.format.protocol === "progressive") return 0;
    const p = t.preset.toLowerCase();
    if (p.includes("opus")) return 1;
    if (p.includes("aac")) return 2;
    if (p.includes("mp3")) return 3;
    return 4;
  };
  const ranked = [...usableTranscodings].sort((a, b) => score(a) - score(b));

  const errors: string[] = [];
  for (const t of ranked) {
    try {
      const sep = t.url.includes("?") ? "&" : "?";
      const r = await fetch(`${t.url}${sep}client_id=${cid}`, {
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      if (!r.ok) {
        errors.push(`${t.preset} (${t.format.protocol}): HTTP ${r.status}`);
        continue;
      }
      const data = (await r.json()) as { url?: string };
      if (!data.url) {
        errors.push(`${t.preset}: empty url`);
        continue;
      }
      return {
        stream_url: data.url,
        protocol: t.format.protocol,
        preset: t.preset,
        mime: t.format.mime_type,
        title: track.title,
        uploader: track.user?.username || "unknown",
      };
    } catch (e) {
      errors.push(`${t.preset}: ${e instanceof Error ? e.message : "err"}`);
    }
  }
  throw new Error(`no working transcoding. Tried:\n${errors.join("\n")}`);
}

export async function searchTracks(query: string, limit = 8): Promise<SCSearchHit[]> {
  const clientId = await resolveClientId();
  const url = new URL("https://api-v2.soundcloud.com/search/tracks");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("client_id", clientId);
  const res = await fetch(url.toString(), {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`SoundCloud search failed: ${res.status}`);
  const data = (await res.json()) as { collection: SCTrack[] };
  return data.collection.map((t) => ({
    id: String(t.id),
    url: t.permalink_url,
    title: t.title,
    artist: t.user?.username ?? "",
    duration_ms: t.duration,
    artwork_url: t.artwork_url,
    plays: t.playback_count,
    likes: t.likes_count,
  }));
}
