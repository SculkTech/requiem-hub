import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Clock, Download, Flame, ListEnd, ListMusic, Pause, Play, Plus, Shuffle, Trash2, Upload, X } from "lucide-react";
import type { Soundtrack, Track } from "../../lib/types";
import { coverSrc, errorText, playlistExport, playlistImport, tileArtGet } from "../../lib/backend";
import type { PlayStats } from "../../lib/music";
import { DRAG_SONGS, dragSongs } from "./SongMenu";
import { applyEdits, type AlbumEdits } from "../../lib/albumEdits";
import { EditAlbum } from "./EditAlbum";
import { music, useMusic } from "../../lib/music";
import { usePlaylists, withCover } from "../../lib/playlists";
import { useUserData } from "../../lib/userdata";
import { SmallButton } from "../Slab";
import { AlbumBrowser } from "./AlbumBrowser";
import { AddToPlaylist, SongMenu } from "./SongMenu";

type View = "albums" | "artists" | "songs" | "playlists" | "queue";
type Col = "order" | "title" | "artist" | "album" | "year" | "seconds" | "added" | "plays";
type Song = Track & { src: "mine" | "steam"; plays?: number; last?: number };
/** Paths match whatever the slashes or (on Windows) letter case. */
const pkey = (p: string) => p.replace(/\\/g, "/").toLowerCase();

const mmss = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
const day = (t?: number) => (t ? new Date(t * 1000).toLocaleDateString() : "");
const total = (l: Track[]) => {
  const s = l.reduce((n, t) => n + (t.seconds ?? 0), 0);
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`;
};

/** My music: Albums, Artists, Songs, Playlists and the Queue, like a regular music app. */
export function MusicLibrary({ albums: raw, soundtracks, empty }: { albums: Soundtrack[]; soundtracks: Soundtrack[]; empty: ReactNode }) {
  const [view, setView] = useUserData<View>("musicLibraryView", "albums");
  const [edits, setEdits] = useUserData<AlbumEdits>("albumEdits", {});
  const [art, setArt] = useState<Record<string, string>>({});
  const [artTick, setArtTick] = useState(0);
  const [editing, setEditing] = useState<Soundtrack | null>(null);
  const coverKeys = Object.keys(edits)
    .filter((id) => edits[id].cover)
    .map((id) => `album:${id}`)
    .join("|");
  useEffect(() => {
    let live = true;
    tileArtGet(coverKeys ? coverKeys.split("|") : [])
      .then((a) => live && setArt(a))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [coverKeys, artTick]);
  const albums = useMemo(() => applyEdits(raw, edits, art), [raw, edits, art]);
  const m = useMusic();
  const [stats] = useUserData<PlayStats>("playStats", {});
  const pool = useMemo<Song[]>(
    () =>
      [
        ...albums.flatMap((a) => withCover(a).map((t) => ({ ...t, src: "mine" as const }))),
        ...soundtracks.flatMap((a) => withCover(a).map((t) => ({ ...t, src: "steam" as const }))),
      ].map((t) => ({ ...t, plays: stats[t.path]?.n, last: stats[t.path]?.last })),
    [albums, soundtracks, stats],
  );
  const queued = m.album ? m.album.tracks.length - m.index - 1 : 0;
  // While songs are being dragged, a bar of playlists appears to drop them on.
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const start = (e: DragEvent) => e.dataTransfer?.types.includes(DRAG_SONGS) && setDragging(true);
    const end = () => setDragging(false);
    window.addEventListener("dragstart", start);
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragstart", start);
      window.removeEventListener("dragend", end);
      window.removeEventListener("drop", end);
    };
  }, []);
  const tabs: [View, string][] = [
    ["albums", "Albums"],
    ["artists", "Artists"],
    ["songs", "Songs"],
    ["playlists", "Playlists"],
    ["queue", queued > 0 ? `Queue · ${queued}` : "Queue"],
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="music-subtabs" role="tablist" aria-label="Music library">
        {tabs.map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
            {label}
          </button>
        ))}
      </div>
      {view === "albums" && (albums.length ? <AlbumBrowser albums={albums} label="Album" empty="" onEdit={setEditing} /> : empty)}
      {view === "artists" && (albums.length ? <Artists albums={albums} onEdit={setEditing} /> : empty)}
      {view === "songs" && <Songs pool={pool} />}
      {view === "playlists" && <Playlists pool={pool} />}
      {view === "queue" && <Queue />}
      {dragging && view !== "playlists" && <DropDock />}
      {editing && (
        <EditAlbum
          album={albums.find((a) => a.appId === editing.appId) ?? editing}
          others={albums.filter((a) => a.appId !== editing.appId).sort((a, b) => a.title.localeCompare(b.title))}
          edits={edits}
          onEdits={setEdits}
          onArt={() => setArtTick((n) => n + 1)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/** Drop songs on a playlist (or on New playlist, or the queue). */
function DropDock() {
  const pl = usePlaylists();
  const [over, setOver] = useState<string | null>(null);
  const target = (id: string, label: ReactNode, onPaths: (paths: string[]) => void) => (
    <div
      key={id}
      className={`drop-chip ${over === id ? "on" : ""}`}
      onDragOver={(e) => (e.preventDefault(), setOver(id))}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        const paths = JSON.parse(e.dataTransfer.getData(DRAG_SONGS) || "[]") as string[];
        if (paths.length) onPaths(paths);
      }}
    >
      {label}
    </div>
  );
  return (
    <div className="drop-dock" aria-label="Drop on a playlist">
      <span className="text-[11px] uppercase tracking-wider text-steel-3">Drop on</span>
      {target("queue", "Queue", (paths) => music.enqueue(paths.map((p) => ({ title: p.split(/[\\/]/).pop() ?? p, path: p }))))}
      {pl.lists.map((p) => target(p.id, p.name, (paths) => pl.add(p.id, paths)))}
      {target("new", "+ New playlist", (paths) => pl.create(`Playlist ${pl.lists.length + 1}`, paths))}
    </div>
  );
}

/** Artists down the left, their albums on the right. */
function Artists({ albums, onEdit }: { albums: Soundtrack[]; onEdit: (a: Soundtrack) => void }) {
  const artists = useMemo(() => {
    const by = new Map<string, Soundtrack[]>();
    for (const a of albums) {
      const k = a.artist ?? "Unknown artist";
      by.set(k, [...(by.get(k) ?? []), a]);
    }
    return [...by.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [albums]);
  const [pick, setPick] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const shown = artists.filter(([n]) => n.toLowerCase().includes(q.trim().toLowerCase()));
  const cur = artists.find(([n]) => n === pick) ?? shown[0];
  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="terminal solid flex w-[240px] shrink-0 flex-col gap-2 p-2">
        <input className="field" placeholder="Find an artist…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an artist" />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.map(([n, l]) => (
            <button key={n} type="button" className={`lib-row !pl-2 ${cur?.[0] === n ? "on" : ""}`} onClick={() => setPick(n)}>
              <span className="min-w-0 flex-1 truncate">{n}</span>
              <span className="text-[11px] text-steel-3">{l.reduce((s, a) => s + a.tracks.length, 0)}</span>
            </button>
          ))}
        </div>
      </div>
      {cur && <AlbumBrowser key={cur[0]} albums={cur[1]} label="Album" empty="" onEdit={onEdit} />}
    </div>
  );
}

/** Every song in one table: click a column to sort, double-click to play. */
function Songs({ pool }: { pool: Song[] }) {
  const [q, setQ] = useState("");
  const [src, setSrc] = useState<"all" | "mine" | "steam">("mine");
  const [sort, setSort] = useUserData<{ col: Col; desc: boolean }>("musicSongSort", { col: "artist", desc: false });
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const hit = (x?: string) => !!x && x.toLowerCase().includes(s);
    return sortSongs(
      pool.filter((t) => (src === "all" || t.src === src) && (!s || hit(t.title) || hit(t.artist) || hit(t.album) || hit(t.genre))),
      sort.col,
      sort.desc,
    );
  }, [pool, q, src, sort]);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input data-search className="field w-64" placeholder="Search songs, artists, albums…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search songs" />
        <select className="field w-44" value={src} onChange={(e) => setSrc(e.target.value as typeof src)} aria-label="Which songs">
          <option value="mine">My music</option>
          <option value="steam">Steam soundtracks</option>
          <option value="all">Everything</option>
        </select>
        <span className="text-[12px] text-steel-3">
          {list.length} songs · {total(list)}
        </span>
        <div className="ml-auto flex gap-2">
          <SmallButton className="px-3" onClick={() => music.playList(list, 0, "Songs")} disabled={!list.length}>
            <span className="inline-flex items-center gap-1.5">
              <Play size={14} /> Play all
            </span>
          </SmallButton>
          <SmallButton
            className="px-3"
            onClick={() => list.length && (music.setShuffle(true), music.playList(list, Math.floor(Math.random() * list.length), "Songs"))}
            disabled={!list.length}
          >
            <span className="inline-flex items-center gap-1.5">
              <Shuffle size={14} /> Shuffle
            </span>
          </SmallButton>
          <SmallButton className="px-3" onClick={() => music.enqueue(list)} disabled={!list.length} title="Add these songs to the end of the queue">
            <span className="inline-flex items-center gap-1.5">
              <ListEnd size={14} /> Queue
            </span>
          </SmallButton>
          <AddToPlaylist tracks={list} />
        </div>
      </div>
      <SongTable songs={list} sort={sort} onSort={setSort} onPlay={(i) => music.playList(list, i, "Songs")} />
    </div>
  );
}

function sortSongs<T extends Track>(l: T[], col: Col, desc: boolean): T[] {
  if (col === "order") return desc ? [...l].reverse() : l;
  const txt = (t: Track) => (col === "title" ? t.title : col === "artist" ? (t.artist ?? "~") : (t.album ?? "~")).toLowerCase();
  const num = (t: Track & { plays?: number }) => (col === "year" ? (t.year ?? 0) : col === "seconds" ? (t.seconds ?? 0) : col === "plays" ? (t.plays ?? 0) : (t.added ?? 0));
  const tie = (a: Track, b: Track) => (a.album ?? "").localeCompare(b.album ?? "") || (a.number ?? 0) - (b.number ?? 0) || a.title.localeCompare(b.title);
  const out = [...l].sort((a, b) => (["title", "artist", "album"].includes(col) ? txt(a).localeCompare(txt(b)) : num(a) - num(b)) || tie(a, b));
  return desc ? out.reverse() : out;
}

const COLS: [Col, string, string][] = [
  ["order", "#", "w-10 text-right"],
  ["title", "Title", "min-w-0 flex-[3]"],
  ["artist", "Artist", "min-w-0 flex-[2]"],
  ["album", "Album", "min-w-0 flex-[2]"],
  ["year", "Year", "w-12"],
  ["added", "Added", "w-24"],
  ["plays", "Plays", "w-12 text-right"],
  ["seconds", "Length", "w-14 text-right"],
];

/** The song table. Long lists show 400 rows at a time so big libraries stay quick. */
function SongTable(props: {
  songs: Track[];
  sort?: { col: Col; desc: boolean };
  onSort?: (s: { col: Col; desc: boolean }) => void;
  onPlay: (i: number) => void;
  rowExtra?: (i: number) => ReactNode;
  menuExtra?: (i: number) => ReactNode;
  /** Drag a row onto another to move it (playlists). */
  onReorder?: (from: number, to: number) => void;
}) {
  const m = useMusic();
  const [limit, setLimit] = useState(400);
  const [over, setOver] = useState<number | null>(null);
  const now = m.album?.tracks[m.index]?.path;
  return (
    <div className="terminal solid song-table min-h-0 flex-1 overflow-y-auto" role="table" aria-label="Songs">
      <div className="song-row head" role="row">
        {COLS.map(([c, label, w]) => (
          <button
            key={c}
            type="button"
            role="columnheader"
            className={`${w} truncate text-left ${props.onSort ? "" : "pointer-events-none"}`}
            onClick={() => props.onSort?.({ col: c, desc: props.sort?.col === c ? !props.sort.desc : c === "added" || c === "year" || c === "plays" })}
          >
            {label}
            {props.sort?.col === c && (props.sort.desc ? <ChevronDown size={12} className="ml-0.5 inline" /> : <ChevronUp size={12} className="ml-0.5 inline" />)}
          </button>
        ))}
        <span className="w-[60px]" />
      </div>
      {props.songs.slice(0, limit).map((t, i) => (
        <div
          key={`${t.path}-${i}`}
          role="row"
          tabIndex={0}
          className={`song-row ${t.path === now ? "on" : ""} ${over === i ? "drop" : ""}`}
          draggable
          onDragStart={(e) => {
            dragSongs(e, [t.path]);
            if (props.onReorder) e.dataTransfer.setData("application/x-hub-row", String(i));
          }}
          onDragOver={(e) => {
            if (props.onReorder && e.dataTransfer.types.includes("application/x-hub-row")) {
              e.preventDefault();
              setOver(i);
            }
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null);
            const from = Number(e.dataTransfer.getData("application/x-hub-row"));
            if (props.onReorder && e.dataTransfer.getData("application/x-hub-row") !== "" && from !== i) props.onReorder(from, i);
          }}
          onDoubleClick={() => props.onPlay(i)}
          onKeyDown={(e) => e.key === "Enter" && props.onPlay(i)}
          title={t.comment}
        >
          <span className="w-10 text-right text-steel-3">
            {t.path === now && m.playing ? (
              <span className="eq !ml-0">
                <i />
                <i />
                <i />
              </span>
            ) : (
              i + 1
            )}
          </span>
          <span className="flex min-w-0 flex-[3] items-center gap-2">
            {t.cover ? (
              <img src={coverSrc(t.cover)} alt="" loading="lazy" className="h-7 w-7 shrink-0 rounded-[3px] object-cover" />
            ) : (
              <span className="h-7 w-7 shrink-0 rounded-[3px] bg-well" />
            )}
            <span className="truncate text-bone">{t.title}</span>
          </span>
          <span className="min-w-0 flex-[2] truncate">{t.artist}</span>
          <span className="min-w-0 flex-[2] truncate">{t.album}</span>
          <span className="w-12">{t.year || ""}</span>
          <span className="w-24">{day(t.added)}</span>
          <span className="w-12 text-right tabular-nums">{(t as Song).plays || ""}</span>
          <span className="w-14 text-right tabular-nums">{mmss(t.seconds)}</span>
          <span className="flex w-[60px] items-center justify-end gap-0.5">
            <button type="button" className="song-more" onClick={() => props.onPlay(i)} aria-label={`Play ${t.title}`}>
              <Play size={13} />
            </button>
            {props.rowExtra?.(i)}
            <SongMenu track={t} extra={props.menuExtra?.(i)} />
          </span>
        </div>
      ))}
      {props.songs.length > limit && (
        <button type="button" className="song-row justify-center text-steel-3" onClick={() => setLimit(limit + 400)}>
          Show {Math.min(400, props.songs.length - limit)} more of {props.songs.length - limit}
        </button>
      )}
      {props.songs.length === 0 && <p className="p-4 text-[12px] text-steel-3">No songs here.</p>}
    </div>
  );
}

const AUTO = [
  { id: "auto:most", name: "Most played", icon: Flame },
  { id: "auto:recent", name: "Recently played", icon: Clock },
];

/** Your playlists down the left (plus Most played and Recently played, which fill themselves); the open one on the right. */
function Playlists({ pool }: { pool: Song[] }) {
  const pl = usePlaylists();
  const [pick, setPick] = useState<string | null>(null);
  const [sort, setSort] = useState<{ col: Col; desc: boolean }>({ col: "order", desc: false });
  const [note, setNote] = useState("");
  const [over, setOver] = useState<string | null>(null);
  const byPath = useMemo(() => new Map(pool.map((t) => [pkey(t.path), t])), [pool]);
  const auto = AUTO.find((a) => a.id === pick);
  const cur = auto ? null : (pl.lists.find((p) => p.id === pick) ?? (pick ? undefined : pl.lists[0]));
  const autoSongs = !auto
    ? []
    : auto.id === "auto:most"
      ? pool
          .filter((t) => t.plays)
          .sort((a, b) => (b.plays ?? 0) - (a.plays ?? 0) || (b.last ?? 0) - (a.last ?? 0))
          .slice(0, 100)
      : pool
          .filter((t) => t.last)
          .sort((a, b) => (b.last ?? 0) - (a.last ?? 0))
          .slice(0, 100);
  const rows = cur ? cur.paths.map((p, i) => ({ t: byPath.get(pkey(p)), i })).filter((r): r is { t: Song; i: number } => !!r.t) : autoSongs.map((t, i) => ({ t, i }));
  const missing = cur ? cur.paths.length - rows.length : 0;
  const ordered = sort.col === "order" && !sort.desc;
  const sorted = ordered
    ? rows
    : sortSongs(
        rows.map((r) => ({ ...r.t, __i: r.i })),
        sort.col,
        sort.desc,
      ).map((t) => ({ t: t as Song, i: t.__i }));
  const songs = sorted.map((r) => r.t);
  const name = cur?.name ?? auto?.name ?? "";
  const show = !!(cur || auto);
  const doImport = () =>
    playlistImport()
      .then((r) => {
        if (!r) return;
        const inLib = r.paths.map((p) => byPath.get(pkey(p))?.path).filter((p): p is string => !!p);
        const p = pl.create(r.name, inLib);
        setPick(p.id);
        const away = r.paths.length - inLib.length + r.missing;
        setNote(
          away
            ? `Imported ${inLib.length} songs. ${away} weren't found in your music folders (add their folder in Folders, then import again).`
            : `Imported ${inLib.length} songs.`,
        );
      })
      .catch((e) => setNote(errorText(e)));
  const doExport = () =>
    playlistExport(
      name,
      songs.map((t) => ({ path: t.path, title: t.title, artist: t.artist, seconds: t.seconds })),
    )
      .then((ok) => ok && setNote(`Saved "${name}" as a playlist file.`))
      .catch((e) => setNote(errorText(e)));
  const row = (id: string, label: ReactNode, count: number, drop: boolean) => (
    <button
      key={id}
      type="button"
      className={`lib-row !pl-2 ${pick === id || (!pick && cur?.id === id) ? "on" : ""} ${over === id ? "drop" : ""}`}
      onClick={() => setPick(id)}
      onDragOver={(e) => {
        if (drop && e.dataTransfer.types.includes(DRAG_SONGS)) {
          e.preventDefault();
          setOver(id);
        }
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        setOver(null);
        const paths = JSON.parse(e.dataTransfer.getData(DRAG_SONGS) || "[]") as string[];
        if (drop && paths.length) pl.add(id, paths);
      }}
    >
      {label}
      <span className="text-[11px] text-steel-3">{count}</span>
    </button>
  );
  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="terminal solid flex w-[240px] shrink-0 flex-col gap-2 p-2">
        <div className="flex gap-2">
          <SmallButton className="flex-1" onClick={() => setPick(pl.create(`Playlist ${pl.lists.length + 1}`).id)}>
            <span className="inline-flex items-center gap-1.5">
              <Plus size={14} /> New
            </span>
          </SmallButton>
          <SmallButton className="flex-1" onClick={doImport} title="Open an .m3u or .m3u8 playlist file from another music app">
            <span className="inline-flex items-center gap-1.5">
              <Download size={14} /> Import
            </span>
          </SmallButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {AUTO.map((a) =>
            row(
              a.id,
              <>
                <a.icon size={14} className="mr-2 shrink-0 text-brass-3" />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
              </>,
              a.id === "auto:most" ? Math.min(100, pool.filter((t) => t.plays).length) : Math.min(100, pool.filter((t) => t.last).length),
              false,
            ),
          )}
          <div className="side-section !px-2">Your playlists</div>
          {pl.lists.map((p) =>
            row(
              p.id,
              <>
                <ListMusic size={14} className="mr-2 shrink-0 text-steel-3" />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
              </>,
              p.paths.length,
              true,
            ),
          )}
          {pl.lists.length === 0 && <p className="p-2 text-[12px] text-steel-3">No playlists yet. Make one here, import one, or drag songs onto a playlist.</p>}
        </div>
      </div>
      {show && (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <div className="terminal solid playlist-head flex flex-wrap items-center gap-3 p-3">
            <div className="playlist-art">
              {songs
                .filter((t) => t.cover)
                .slice(0, 4)
                .map((t, i) => (
                  <img key={i} src={coverSrc(t.cover)} alt="" />
                ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] uppercase tracking-wider text-steel-3">{auto ? "Fills itself as you listen" : "Playlist"}</div>
              {cur ? (
                <input
                  key={cur.id}
                  className="playlist-name"
                  defaultValue={cur.name}
                  onBlur={(e) => pl.rename(cur.id, e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  aria-label="Playlist name"
                />
              ) : (
                <div className="playlist-name">{name}</div>
              )}
              <div className="text-[12px] text-steel-3">
                {rows.length} songs · {total(songs)}
                {missing > 0 && ` · ${missing} missing (file moved or deleted)`}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <SmallButton className="px-3" onClick={() => music.playList(songs, 0, name)} disabled={!songs.length}>
                <span className="inline-flex items-center gap-1.5">
                  <Play size={14} /> Play
                </span>
              </SmallButton>
              <SmallButton
                className="px-3"
                onClick={() => songs.length && (music.setShuffle(true), music.playList(songs, Math.floor(Math.random() * songs.length), name))}
                disabled={!songs.length}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Shuffle size={14} /> Shuffle
                </span>
              </SmallButton>
              <SmallButton className="px-3" onClick={() => music.enqueue(songs)} disabled={!songs.length}>
                <span className="inline-flex items-center gap-1.5">
                  <ListEnd size={14} /> Queue
                </span>
              </SmallButton>
              <SmallButton className="px-3" onClick={doExport} disabled={!songs.length} title="Save as an .m3u8 file other music apps can open">
                <span className="inline-flex items-center gap-1.5">
                  <Upload size={14} /> Export
                </span>
              </SmallButton>
              {cur && (
                <SmallButton className="px-3" onClick={() => (pl.remove(cur.id), setPick(null))} title="Delete this playlist (the songs stay)">
                  <span className="inline-flex items-center gap-1.5">
                    <Trash2 size={14} /> Delete
                  </span>
                </SmallButton>
              )}
            </div>
          </div>
          {note && <p className="text-[12px] text-steel-3">{note}</p>}
          <SongTable
            songs={songs}
            sort={sort}
            onSort={setSort}
            onPlay={(i) => music.playList(songs, i, name)}
            onReorder={cur && ordered ? (from, to) => pl.moveTo(cur.id, sorted[from].i, sorted[to].i) : undefined}
            rowExtra={(i) =>
              cur &&
              ordered && (
                <>
                  <button type="button" className="song-more" onClick={() => pl.move(cur.id, sorted[i].i, -1)} aria-label="Move up">
                    <ArrowUp size={13} />
                  </button>
                  <button type="button" className="song-more" onClick={() => pl.move(cur.id, sorted[i].i, 1)} aria-label="Move down">
                    <ArrowDown size={13} />
                  </button>
                </>
              )
            }
            menuExtra={(i) =>
              cur && (
                <button type="button" role="menuitem" onClick={() => pl.removeAt(cur.id, sorted[i].i)}>
                  <X size={14} /> Remove from this playlist
                </button>
              )
            }
          />
        </div>
      )}
    </div>
  );
}

/** What's playing now and what plays next. */
function Queue() {
  const m = useMusic();
  const a = m.album;
  if (!a) return <p className="terminal solid p-4 text-[12px] text-steel-3">Nothing playing. Play an album, a playlist or a song, or use ⋯ → Add to queue.</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-[13px] text-bone">Playing from {a.title}</span>
        <span className="text-[12px] text-steel-3">
          {a.tracks.length - m.index - 1} up next · {total(a.tracks.slice(m.index + 1))}
        </span>
        <SmallButton className="ml-auto px-3" onClick={music.clearUpcoming} disabled={m.index >= a.tracks.length - 1}>
          Clear up next
        </SmallButton>
      </div>
      <div className="terminal solid song-table min-h-0 flex-1 overflow-y-auto">
        {a.tracks.map((t, i) => (
          <div key={`${t.path}-${i}`} className={`song-row ${i === m.index ? "on" : ""} ${i < m.index ? "opacity-50" : ""}`} onDoubleClick={() => music.play(a, i, true)}>
            <span className="w-10 text-right text-steel-3">
              {i === m.index ? m.playing ? <Pause size={13} className="inline" /> : <Play size={13} className="inline" /> : i + 1}
            </span>
            <span className="flex min-w-0 flex-[3] items-center gap-2">
              {(t.cover ?? a.coverPath) ? (
                <img src={coverSrc(t.cover ?? a.coverPath)} alt="" className="h-7 w-7 shrink-0 rounded-[3px] object-cover" />
              ) : (
                <span className="h-7 w-7 shrink-0 rounded-[3px] bg-well" />
              )}
              <span className="truncate text-bone">{t.title}</span>
            </span>
            <span className="min-w-0 flex-[2] truncate">{t.artist ?? ""}</span>
            <span className="min-w-0 flex-[2] truncate">{t.album ?? a.title}</span>
            <span className="w-14 text-right tabular-nums">{mmss(t.seconds)}</span>
            <span className="flex w-[84px] justify-end gap-0.5">
              <button type="button" className="song-more" onClick={() => music.move(i, -1)} disabled={i === 0} aria-label="Move up">
                <ArrowUp size={13} />
              </button>
              <button type="button" className="song-more" onClick={() => music.move(i, 1)} disabled={i === a.tracks.length - 1} aria-label="Move down">
                <ArrowDown size={13} />
              </button>
              <button type="button" className="song-more" onClick={() => music.removeAt(i)} disabled={i === m.index} aria-label="Take out of the queue">
                <X size={13} />
              </button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
