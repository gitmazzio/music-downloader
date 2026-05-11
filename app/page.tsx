"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Download,
  SkipForward,
  RotateCcw,
  FolderOpen,
  Lock,
  Music2,
  Loader2,
  ListMusic,
  AlertCircle,
  Sparkles,
  Bot,
} from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import type { PlaylistFile, TrackRecord, TrackStatus } from "@/lib/db";
import type { SpotifyPlaylist } from "@/lib/spotify";
import type { SCSearchHit } from "@/lib/soundcloud";

interface Status {
  spotify_configured: boolean;
  spotify_connected: boolean;
  scdl: { ok: boolean; version?: string; error?: string };
  ytdlp: { ok: boolean; version?: string; error?: string };
  download_dir: string;
}

const STATUS_FILTERS: { value: TrackStatus | "all"; label: string }[] = [
  { value: "all", label: "Tutte" },
  { value: "pending", label: "Pending" },
  { value: "matched", label: "Matched" },
  { value: "downloaded", label: "Downloaded" },
  { value: "skipped", label: "Skipped" },
  { value: "error", label: "Error" },
];

export default function Home() {
  const [status, setStatus] = useState<Status | null>(null);
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistFile | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [filter, setFilter] = useState("");

  async function loadStatus() {
    const r = await fetch("/api/status").then((r) => r.json());
    setStatus(r);
  }

  async function loadPlaylists() {
    const r = await fetch("/api/playlists").then((r) => r.json());
    if (r.connected) {
      const seen = new Set<string>();
      const dedup = (r.playlists as SpotifyPlaylist[]).filter((p) => {
        if (seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
      });
      setPlaylists(dedup);
    }
  }

  async function selectPlaylist(id: string) {
    setSelected(id);
    setSheetOpen(true);
    setSyncing(true);
    setPlaylist(null);
    try {
      const r = await fetch(`/api/playlists/${id}/sync`, { method: "POST" }).then((r) => r.json());
      if (r.ok) {
        setPlaylist(r.playlist);
        toast.success(`Sincronizzata "${r.playlist.playlist_name}"`, {
          description: `${Object.keys(r.playlist.tracks).length} tracce`,
        });
      } else {
        toast.error("Errore sync", { description: r.error });
      }
    } finally {
      setSyncing(false);
    }
  }

  async function reloadPlaylist() {
    if (!selected) return;
    const r = await fetch(`/api/playlists/${selected}/sync`).then((r) => r.json());
    setPlaylist(r);
  }

  async function downloadAll() {
    if (!selected) return;
    setDownloading(true);
    const t = toast.loading("Scarico tracce confermate…");
    try {
      const r = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playlist_id: selected }),
      }).then((r) => r.json());
      if (r.ok) {
        const ok = r.results.filter((x: { ok: boolean }) => x.ok).length;
        const ko = r.results.length - ok;
        toast.success(`Download completato`, {
          id: t,
          description: `${ok} ok · ${ko} errori`,
        });
      } else {
        toast.error("Errore download", { id: t, description: r.error });
      }
    } finally {
      setDownloading(false);
      await reloadPlaylist();
    }
  }

  useEffect(() => {
    loadStatus();
    loadPlaylists();
  }, []);

  const filteredPlaylists = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.owner?.display_name?.toLowerCase().includes(q),
    );
  }, [playlists, filter]);

  return (
    <TooltipProvider delay={200}>
      <div className="min-h-screen">
        <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8 space-y-6">
          <header className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Music2 className="size-5 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl font-bold leading-tight">DJ Music Downloader</h1>
                <p className="text-xs text-muted-foreground">
                  Spotify → SoundCloud · download locale per DJ
                </p>
              </div>
            </div>
            {status?.download_dir && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Badge variant="outline" className="gap-1.5 font-mono text-xs">
                      <FolderOpen className="size-3" />
                      <span className="max-w-[220px] truncate">{status.download_dir}</span>
                    </Badge>
                  }
                />
                <TooltipContent>{status.download_dir}</TooltipContent>
              </Tooltip>
            )}
          </header>

          <StatusBar status={status} onReload={loadStatus} />

          {status?.spotify_connected ? (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <ListMusic className="size-4 text-muted-foreground" />
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Playlist Spotify
                  </h2>
                  <Badge variant="secondary" className="rounded-full">
                    {playlists.length}
                  </Badge>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Cerca playlist…"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    className="pl-9"
                  />
                </div>
              </div>

              {playlists.length === 0 ? (
                <PlaylistGridSkeleton />
              ) : filteredPlaylists.length === 0 ? (
                <EmptyState
                  icon={<Search className="size-6" />}
                  title="Nessuna playlist trovata"
                  description={`Nessun risultato per "${filter}"`}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredPlaylists.map((p) => (
                    <PlaylistCard
                      key={p.id}
                      playlist={p}
                      active={selected === p.id}
                      onClick={() => selectPlaylist(p.id)}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <ConnectSpotifyCard />
          )}
        </div>

        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="right"
            className="w-full data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-3xl flex flex-col p-0 gap-0 overflow-hidden"
          >
            <PlaylistDrawerContent
              syncing={syncing}
              downloading={downloading}
              playlist={playlist}
              onChange={reloadPlaylist}
              onDownloadAll={downloadAll}
            />
          </SheetContent>
        </Sheet>
      </div>
    </TooltipProvider>
  );
}

function StatusBar({ status, onReload }: { status: Status | null; onReload: () => void }) {
  if (!status) {
    return (
      <Card>
        <CardContent className="flex gap-3 p-4">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-7 w-32" />
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-2 p-3">
        <StatusPill
          ok={status.spotify_configured}
          label={
            status.spotify_configured
              ? "Spotify configurato"
              : "Manca SPOTIFY_CLIENT_ID in .env.local"
          }
        />
        {status.spotify_connected ? (
          <StatusPill ok label="Spotify connesso" />
        ) : (
          <a
            href="/api/auth/spotify"
            className={buttonVariants({ size: "sm", variant: "default" })}
          >
            Connetti Spotify →
          </a>
        )}
        <StatusPill
          ok={status.scdl.ok}
          label={
            status.scdl.ok
              ? `scdl ok (${status.scdl.version})`
              : "scdl mancante (pipx install scdl)"
          }
        />
        <StatusPill
          ok={status.ytdlp.ok}
          label={
            status.ytdlp.ok
              ? `yt-dlp ok (fallback)`
              : "yt-dlp mancante (pipx install yt-dlp) — fallback per tracce non MP3"
          }
        />
        <div className="ml-auto">
          <Button variant="ghost" size="sm" onClick={onReload} className="gap-1.5">
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusPill({ ok, label }: { ok: boolean; label: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium",
        ok
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          : "border-red-500/30 bg-red-500/10 text-red-300",
      )}
    >
      {ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
      {label}
    </div>
  );
}

function PlaylistCard({
  playlist,
  active,
  onClick,
}: {
  playlist: SpotifyPlaylist;
  active: boolean;
  onClick: () => void;
}) {
  const editorial = playlist.owner?.id === "spotify";
  const cover = playlist.images?.[0]?.url;
  return (
    <button
      type="button"
      onClick={onClick}
      title={
        editorial
          ? "Playlist editoriale Spotify: non accessibile via API in Development Mode"
          : undefined
      }
      className={cn(
        "group relative flex items-center gap-3 rounded-lg border bg-card p-3 text-left transition-all",
        "hover:border-primary/50 hover:shadow-md hover:-translate-y-0.5",
        active && "border-primary ring-2 ring-primary/30",
        editorial && "opacity-60",
      )}
    >
      <div className="relative size-14 shrink-0 overflow-hidden rounded-md bg-muted shadow-sm">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center">
            <Music2 className="size-5 text-muted-foreground" />
          </div>
        )}
        {editorial && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <Lock className="size-4" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{playlist.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {playlist.owner?.display_name ?? "—"}
        </p>
        <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <ListMusic className="size-3" />
          {playlist?.tracks?.total ?? 0} tracce
        </div>
      </div>
    </button>
  );
}

function PlaylistGridSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg border bg-card p-3">
          <Skeleton className="size-14 rounded-md" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ConnectSpotifyCard() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center gap-3 p-10 text-center">
        <Music2 className="size-8 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Connetti Spotify</h2>
        <p className="text-sm text-muted-foreground max-w-md">
          Per importare le tue playlist devi prima collegare il tuo account Spotify.
        </p>
        <a href="/api/auth/spotify" className={buttonVariants()}>
          Connetti Spotify →
        </a>
      </CardContent>
    </Card>
  );
}

function EmptyState({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-10 text-center">
      <div className="text-muted-foreground">{icon}</div>
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="text-xs text-muted-foreground">{description}</p>}
    </div>
  );
}

function PlaylistDrawerContent({
  syncing,
  downloading,
  playlist,
  onChange,
  onDownloadAll,
}: {
  syncing: boolean;
  downloading: boolean;
  playlist: PlaylistFile | null;
  onChange: () => void;
  onDownloadAll: () => void;
}) {
  const [trackFilter, setTrackFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<TrackStatus | "all">("all");

  const tracks = useMemo(() => {
    if (!playlist) return [];
    return Object.values(playlist.tracks).sort((a, b) => b.updated_at - a.updated_at);
  }, [playlist]);

  const counts = useMemo(() => {
    return tracks.reduce(
      (acc, t) => {
        acc[t.status] = (acc[t.status] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    const q = trackFilter.trim().toLowerCase();
    return tracks.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.spotify_name.toLowerCase().includes(q) ||
        t.spotify_artists.join(" ").toLowerCase().includes(q) ||
        t.soundcloud_title?.toLowerCase().includes(q)
      );
    });
  }, [tracks, trackFilter, statusFilter]);

  const total = tracks.length || 1;
  const done = counts.downloaded || 0;
  const matched = counts.matched || 0;
  const progress = Math.round((done / total) * 100);

  return (
    <>
      <SheetHeader className="space-y-3 border-b p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate text-xl">
              {syncing && !playlist ? (
                <Skeleton className="h-6 w-48" />
              ) : (
                playlist?.playlist_name || "Playlist"
              )}
            </SheetTitle>
            <SheetDescription>
              {syncing && !playlist ? (
                "Sincronizzo tracce da Spotify…"
              ) : (
                <>
                  {tracks.length} tracce · {done} scaricate · {matched} pronte
                </>
              )}
            </SheetDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <AutoMatchButton
              playlistId={playlist?.playlist_id}
              pending={counts.pending || 0}
              onDone={onChange}
            />
            <Button
              onClick={onDownloadAll}
              disabled={!matched || downloading}
              className="gap-1.5"
            >
              {downloading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Download className="size-4" />
              )}
              Scarica {matched || 0}
            </Button>
          </div>
        </div>

        {tracks.length > 0 && (
          <div className="space-y-1.5">
            <Progress value={progress} className="h-1.5" />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{progress}% completato</span>
              <div className="flex gap-3">
                {(["pending", "matched", "downloaded", "skipped", "error"] as TrackStatus[]).map(
                  (s) =>
                    counts[s] ? (
                      <span key={s} className="flex items-center gap-1">
                        <StatusDot status={s} />
                        {counts[s]} {s}
                      </span>
                    ) : null,
                )}
              </div>
            </div>
          </div>
        )}
      </SheetHeader>

      <div className="flex flex-col gap-3 border-b p-4">
        <div className="relative">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Filtra per titolo o artista…"
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1">
          {STATUS_FILTERS.map((f) => {
            const count = f.value === "all" ? tracks.length : counts[f.value] || 0;
            const active = statusFilter === f.value;
            return (
              <Button
                key={f.value}
                size="sm"
                variant={active ? "default" : "outline"}
                onClick={() => setStatusFilter(f.value)}
                className="h-7 gap-1.5 text-xs shrink-0"
              >
                {f.label}
                <Badge
                  variant={active ? "secondary" : "outline"}
                  className="h-4 px-1.5 text-[10px] tabular-nums"
                >
                  {count}
                </Badge>
              </Button>
            );
          })}
        </div>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3">
          {syncing && !playlist ? (
            <div className="space-y-1.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-14 w-full rounded-md" />
              ))}
            </div>
          ) : filteredTracks.length === 0 ? (
            <EmptyState
              icon={<ListMusic className="size-6" />}
              title="Nessuna traccia"
              description={
                trackFilter || statusFilter !== "all"
                  ? "Modifica i filtri per vedere altre tracce"
                  : "Sincronizza la playlist per iniziare"
              }
            />
          ) : (
            <ul className="divide-y divide-border/60 rounded-lg border bg-card/30 overflow-hidden">
              {filteredTracks.map((t, i) => (
                <TrackRow
                  key={t.spotify_id}
                  index={i + 1}
                  playlistId={playlist!.playlist_id}
                  track={t}
                  onChange={onChange}
                />
              ))}
            </ul>
          )}
        </div>
      </ScrollArea>
    </>
  );
}

function AutoMatchButton({
  playlistId,
  pending,
  onDone,
}: {
  playlistId?: string;
  pending: number;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!playlistId) return;
    setBusy(true);
    const t = toast.loading(`Auto-match di ${pending} tracce…`, {
      description: "Bias verso extended mix",
    });
    try {
      const r = await fetch("/api/automatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playlist_id: playlistId }),
      }).then((r) => r.json());
      if (r.ok) {
        toast.success(`Auto-match: ${r.matched}/${r.total}`, {
          id: t,
          description:
            r.matched < r.total
              ? `${r.total - r.matched} senza risultati. Cercale a mano.`
              : "Rivedi i match marcati 🤖 e poi scarica.",
        });
      } else {
        toast.error("Auto-match fallito", { id: t });
      }
    } finally {
      setBusy(false);
      onDone();
    }
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="secondary"
            onClick={run}
            disabled={busy || !pending}
            className="gap-1.5"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            Auto-match {pending || 0}
          </Button>
        }
      />
      <TooltipContent>
        Cerca su SoundCloud e prende automaticamente la versione più lunga (3-15 min). Poi rivedi i match 🤖.
      </TooltipContent>
    </Tooltip>
  );
}

function StatusDot({ status }: { status: TrackStatus }) {
  const map: Record<TrackStatus, string> = {
    pending: "bg-muted-foreground",
    matched: "bg-blue-500",
    downloading: "bg-amber-500",
    downloaded: "bg-emerald-500",
    skipped: "bg-neutral-500",
    error: "bg-red-500",
  };
  return <span className={cn("size-1.5 rounded-full", map[status])} />;
}

function StatusBadge({ status }: { status: TrackStatus }) {
  const variants: Record<TrackStatus, string> = {
    pending: "border-neutral-500/30 bg-neutral-500/10 text-neutral-300",
    matched: "border-blue-500/30 bg-blue-500/10 text-blue-300",
    downloading: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    downloaded: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    skipped: "border-neutral-500/30 bg-neutral-500/5 text-neutral-500",
    error: "border-red-500/30 bg-red-500/10 text-red-300",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide",
        variants[status],
      )}
    >
      <StatusDot status={status} />
      {status}
    </span>
  );
}

function TrackRow({
  index,
  playlistId,
  track,
  onChange,
}: {
  index: number;
  playlistId: string;
  track: TrackRecord;
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SCSearchHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(
    `${track.spotify_artists.join(" ")} ${track.spotify_name}`,
  );

  async function search() {
    setLoading(true);
    try {
      const r = await fetch(`/api/search?q=${encodeURIComponent(query)}`).then((r) => r.json());
      setResults(r.results || []);
    } finally {
      setLoading(false);
    }
  }

  async function pick(sc: SCSearchHit) {
    await fetch("/api/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        playlist_id: playlistId,
        spotify_id: track.spotify_id,
        action: "match",
        sc: { url: sc.url, id: sc.id, title: sc.title, duration_ms: sc.duration_ms },
      }),
    });
    toast.success("Match salvato", { description: sc.title });
    setOpen(false);
    onChange();
  }

  async function skip() {
    await fetch("/api/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        playlist_id: playlistId,
        spotify_id: track.spotify_id,
        action: "skip",
      }),
    });
    onChange();
  }

  async function unskip() {
    await fetch("/api/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        playlist_id: playlistId,
        spotify_id: track.spotify_id,
        action: "reset",
      }),
    });
    onChange();
  }

  async function downloadOne() {
    setBusy(true);
    const t = toast.loading(`Scarico "${track.spotify_name}"…`);
    try {
      const r = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playlist_id: playlistId, spotify_id: track.spotify_id }),
      }).then((r) => r.json());
      const ok = r?.results?.[0]?.ok ?? r?.ok;
      if (ok) toast.success("Scaricato", { id: t });
      else toast.error("Download fallito", { id: t, description: r?.results?.[0]?.error });
    } finally {
      setBusy(false);
      onChange();
    }
  }

  function toggleOpen() {
    setOpen((v) => {
      const next = !v;
      if (next && !results) search();
      return next;
    });
  }

  const accentColor: Record<TrackStatus, string> = {
    pending: "before:bg-transparent",
    matched: "before:bg-blue-500/70",
    downloading: "before:bg-amber-500/70",
    downloaded: "before:bg-emerald-500/70",
    skipped: "before:bg-transparent",
    error: "before:bg-red-500/70",
  };

  return (
    <li
      className={cn(
        "group/row relative flex flex-col transition-colors",
        "hover:bg-accent/40",
        "before:absolute before:left-0 before:top-0 before:bottom-0 before:w-0.5",
        accentColor[track.status],
        track.status === "skipped" && "opacity-50",
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <div className="w-7 shrink-0 text-center text-xs tabular-nums text-muted-foreground/70 group-hover/row:hidden">
          {String(index).padStart(2, "0")}
        </div>
        <button
          type="button"
          onClick={() => track.status === "matched" && downloadOne()}
          className={cn(
            "hidden size-7 shrink-0 items-center justify-center rounded-full text-foreground/80 transition group-hover/row:flex",
            track.status === "matched"
              ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              : "bg-muted hover:bg-muted/80",
          )}
          disabled={track.status !== "matched" || busy}
          aria-label={track.status === "matched" ? "Scarica" : "Numero"}
        >
          {track.status === "downloading" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : track.status === "matched" ? (
            busy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Download className="size-3.5" />
            )
          ) : track.status === "downloaded" ? (
            <CheckCircle2 className="size-3.5 text-emerald-400" />
          ) : (
            <span className="text-xs tabular-nums">{String(index).padStart(2, "0")}</span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{track.spotify_name}</span>
            <StatusBadge status={track.status} />
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {track.spotify_artists.join(", ")}
            {track.soundcloud_title && (
              <>
                <span className="mx-1.5 text-muted-foreground/50">→</span>
                <span className="text-blue-400">{track.soundcloud_title}</span>
                {track.auto_matched && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-sm bg-amber-500/15 px-1 py-0.5 text-[10px] text-amber-300">
                          <Bot className="size-3" />
                          auto
                        </span>
                      }
                    />
                    <TooltipContent>
                      Match automatico — verifica la versione prima di scaricare
                    </TooltipContent>
                  </Tooltip>
                )}
                {track.soundcloud_duration_ms !== undefined && (
                  <span className="ml-1.5 text-muted-foreground/70">
                    ({fmtDur(track.soundcloud_duration_ms)})
                  </span>
                )}
              </>
            )}
          </div>
          {track.error && (
            <div className="mt-0.5 flex items-center gap-1 text-xs text-red-400">
              <AlertCircle className="size-3 shrink-0" />
              <span className="truncate">{track.error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0 opacity-60 group-hover/row:opacity-100 transition-opacity">
            {track.status === "matched" && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button size="icon" variant="default" onClick={downloadOne} disabled={busy}>
                      {busy ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Download className="size-4" />
                      )}
                    </Button>
                  }
                />
                <TooltipContent>Scarica</TooltipContent>
              </Tooltip>
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button size="icon" variant="outline" onClick={toggleOpen}>
                    <Search className="size-4" />
                  </Button>
                }
              />
              <TooltipContent>
                {track.status === "matched" ? "Cambia match" : "Cerca su SoundCloud"}
              </TooltipContent>
            </Tooltip>
            {track.status === "skipped" ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button size="icon" variant="ghost" onClick={unskip}>
                      <RotateCcw className="size-4" />
                    </Button>
                  }
                />
                <TooltipContent>Riprendi</TooltipContent>
              </Tooltip>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button size="icon" variant="ghost" onClick={skip}>
                      <SkipForward className="size-4" />
                    </Button>
                  }
                />
                <TooltipContent>Skip</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>

        {open && (
          <>
            <Separator />
            <div className="space-y-2 p-3 bg-muted/30">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && search()}
                    className="pl-9"
                    placeholder="Cerca su SoundCloud…"
                  />
                </div>
                <Button onClick={search} disabled={loading} variant="secondary">
                  {loading ? <Loader2 className="size-4 animate-spin" /> : "Cerca"}
                </Button>
              </div>
              {loading && (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-14 w-full rounded-md" />
                  ))}
                </div>
              )}
              {!loading && results && results.length === 0 && (
                <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                  Nessun risultato.
                </p>
              )}
              {!loading &&
                results &&
                results.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => pick(r)}
                    className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-accent"
                  >
                    {r.artwork_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={r.artwork_url}
                        alt=""
                        className="size-11 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-md bg-muted">
                        <Music2 className="size-4 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{r.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {r.artist} · {fmtDur(r.duration_ms)}
                        {r.plays !== undefined && ` · ▶ ${fmtCount(r.plays)}`}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          </>
        )}
    </li>
  );
}

function fmtDur(ms: number) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function fmtCount(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "k";
  return String(n);
}
