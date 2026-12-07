import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, ListEnd, ListMusic, Pause, Play, Plus, Shuffle, Trash2, X } from "lucide-react";
import type { Soundtrack, Track } from "../../lib/types";
import { coverSrc, tileArtGet } from "../../lib/backend";
import { applyEdits, type AlbumEdits } from "../../lib/albumEdits";
import { EditAlbum } from "./EditAlbum";
import { music, useMusic } from "../../lib/music";
import { usePlaylists, withCover } from "../../lib/playlists";
import { useUserData } from "../../lib/userdata";
import { SmallButton } from "../Slab";
import { AlbumBrowser } from "./AlbumBrowser";
import { AddToPlaylist, SongMenu } from "./SongMenu";

type View = "albums" | "artists" | "songs" | "playlists" | "queue";
type Col = "order" | "title" | "artist" | "album" | "year" | "seconds" | "added";
type Song = Track & { src: "mine" | "steam" };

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
  const pool = useMemo<Song[]>(
    () => [
      ...albums.flatMap((a) => withCover(a).map((t) => ({ ...t, src: "mine" as const }))),
      ...soundtracks.flatMap((a) => withCover(a).map((t) => ({ ...t, src: "steam" as const }))),
    ],
    [albums, soundtracks],
  );
  const queued = m.album ? m.album.tracks.length - m.index - 1 : 0;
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
  const num = (t: Track) => (col === "year" ? (t.year ?? 0) : col === "seconds" ? (t.seconds ?? 0) : (t.added ?? 0));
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
}) {
  const m = useMusic();
  const [limit, setLimit] = useState(400);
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
            onClick={() => props.onSort?.({ col: c, desc: props.sort?.col === c ? !props.sort.desc : c === "added" || c === "year" })}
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
          className={`song-row ${t.path === now ? "on" : ""}`}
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

/** Your playlists down the left; the open one on the right. */
function Playlists({ pool }: { pool: Song[] }) {
  const pl = usePlaylists();
  const [pick, setPick] = useState<string | null>(null);
  const [sort, setSort] = useState<{ col: Col; desc: boolean }>({ col: "order", desc: false });
  const byPath = useMemo(() => new Map(pool.map((t) => [t.path, t])), [pool]);
  const cur = pl.lists.find((p) => p.id === pick) ?? pl.lists[0];
  const rows = cur ? cur.paths.map((p, i) => ({ t: byPath.get(p), i })).filter((r): r is { t: Song; i: number } => !!r.t) : [];
  const missing = cur ? cur.paths.length - rows.length : 0;
  const sorted =
    sort.col === "order" && !sort.desc
      ? rows
      : sortSongs(
          rows.map((r) => ({ ...r.t, __i: r.i })),
          sort.col,
          sort.desc,
        ).map((t) => ({ t, i: t.__i }));
  const songs = sorted.map((r) => r.t);
  const ordered = sort.col === "order" && !sort.desc;
  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="terminal solid flex w-[240px] shrink-0 flex-col gap-2 p-2">
        <SmallButton className="w-full" onClick={() => setPick(pl.create(`Playlist ${pl.lists.length + 1}`).id)}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New playlist
          </span>
        </SmallButton>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {pl.lists.map((p) => (
            <button key={p.id} type="button" className={`lib-row !pl-2 ${cur?.id === p.id ? "on" : ""}`} onClick={() => setPick(p.id)}>
              <ListMusic size={14} className="mr-2 shrink-0 text-steel-3" />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="text-[11px] text-steel-3">{p.paths.length}</span>
            </button>
          ))}
          {pl.lists.length === 0 && <p className="p-2 text-[12px] text-steel-3">No playlists yet. Make one here, or use ⋯ on any song → Add to playlist.</p>}
        </div>
      </div>
      {cur && (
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
              <div className="text-[11px] uppercase tracking-wider text-steel-3">Playlist</div>
              <input
                key={cur.id}
                className="playlist-name"
                defaultValue={cur.name}
                onBlur={(e) => pl.rename(cur.id, e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                aria-label="Playlist name"
              />
              <div className="text-[12px] text-steel-3">
                {rows.length} songs · {total(songs)}
                {missing > 0 && ` · ${missing} missing (file moved or deleted)`}
              </div>
            </div>
            <div className="flex gap-2">
              <SmallButton className="px-3" onClick={() => music.playList(songs, 0, cur.name)} disabled={!songs.length}>
                <span className="inline-flex items-center gap-1.5">
                  <Play size={14} /> Play
                </span>
              </SmallButton>
              <SmallButton
                className="px-3"
                onClick={() => songs.length && (music.setShuffle(true), music.playList(songs, Math.floor(Math.random() * songs.length), cur.name))}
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
              <SmallButton className="px-3" onClick={() => (pl.remove(cur.id), setPick(null))} title="Delete this playlist (the songs stay)">
                <span className="inline-flex items-center gap-1.5">
                  <Trash2 size={14} /> Delete
                </span>
              </SmallButton>
            </div>
          </div>
          <SongTable
            songs={songs}
            sort={sort}
            onSort={setSort}
            onPlay={(i) => music.playList(songs, i, cur.name)}
            rowExtra={(i) =>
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
            menuExtra={(i) => (
              <button type="button" role="menuitem" onClick={() => pl.removeAt(cur.id, sorted[i].i)}>
                <X size={14} /> Remove from this playlist
              </button>
            )}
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
