import { useMemo, useState } from "react";
import { ListPlus, Music2, Pause, Pencil, Play, Shuffle } from "lucide-react";
import type { Soundtrack } from "../../lib/types";
import { coverSrc } from "../../lib/backend";
import { music, useMusic } from "../../lib/music";
import { SmallButton } from "../Slab";
import { SoundtrackList } from "../library/SoundtrackList";
import { AddToPlaylist, dragSongs } from "./SongMenu";
import { withCover } from "../../lib/playlists";

type Sort = "name" | "tracks" | "artist" | "year" | "added";

/** Albums: search, sort, play, shuffle one or all. Used for Steam soundtracks and My music. */
export function AlbumBrowser({ albums, label, empty, onEdit }: { albums: Soundtrack[]; label: string; empty: string; onEdit?: (a: Soundtrack) => void }) {
  const m = useMusic();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const [pick, setPick] = useState<string | null>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const hit = (x?: string) => !!x && x.toLowerCase().includes(s);
    const l = albums.filter((a) => !s || hit(a.title) || hit(a.artist) || hit(a.genre) || a.tracks.some((t) => hit(t.title) || hit(t.artist)));
    const by: Record<Sort, (a: Soundtrack, b: Soundtrack) => number> = {
      name: (a, b) => a.title.localeCompare(b.title),
      tracks: (a, b) => b.tracks.length - a.tracks.length,
      artist: (a, b) => (a.artist ?? "~").localeCompare(b.artist ?? "~") || a.title.localeCompare(b.title),
      year: (a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title),
      added: (a, b) => newest(b) - newest(a) || a.title.localeCompare(b.title),
    };
    return [...l].sort(by[sort]);
  }, [albums, q, sort]);
  const album = list.find((a) => a.appId === pick) ?? list[0];
  const tracks = albums.reduce((n, a) => n + a.tracks.length, 0);
  const tagged = albums.some((a) => a.artist || a.year);
  if (albums.length === 0) return <p className="terminal solid p-4 text-[12px] text-steel-3">{empty}</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input data-search className="field w-64" placeholder="Search albums and songs…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search albums and songs" />
        <select className="field w-40" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="name">A to Z</option>
          <option value="tracks">Most tracks</option>
          {tagged && <option value="artist">Artist</option>}
          {tagged && <option value="year">Year</option>}
          {tagged && <option value="added">Recently added</option>}
        </select>
        <span className="text-[12px] text-steel-3">
          {albums.length} albums · {tracks} songs
        </span>
        <SmallButton className="ml-auto px-4" onClick={() => music.shuffleAll(albums)} title="Random songs from every album here">
          <span className="inline-flex items-center gap-1.5">
            <Shuffle size={14} /> Shuffle everything
          </span>
        </SmallButton>
      </div>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="terminal grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-[10px] overflow-y-auto p-2">
          {list.map((a) => {
            const playing = m.album?.appId === a.appId && m.playing;
            return (
              <button
                key={a.appId}
                type="button"
                title={a.title}
                onClick={() => setPick(a.appId)}
                onDoubleClick={() => music.play(a)}
                draggable
                onDragStart={(e) =>
                  dragSongs(
                    e,
                    a.tracks.map((t) => t.path),
                  )
                }
                className={`slot album-tile text-left ${a.appId === album?.appId ? "selected" : ""}`}
              >
                <div className="relative flex aspect-square w-full items-center justify-center bg-well">
                  {a.coverPath ? <img src={coverSrc(a.coverPath)} alt="" className="h-full w-full object-cover" /> : <Music2 size={36} className="text-steel-3" />}
                  <span
                    role="button"
                    tabIndex={-1}
                    className={`album-play ${playing ? "on" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (m.album?.appId === a.appId) music.toggle();
                      else music.play(a);
                    }}
                    aria-label={playing ? "Pause" : `Play ${a.title}`}
                  >
                    {playing ? <Pause size={18} /> : <Play size={18} />}
                  </span>
                </div>
                <div className="truncate px-2 pt-1.5 text-[12px] text-bone">{a.title}</div>
                <div className="truncate px-2 pb-1.5 text-[11px] text-steel-3">{a.artist ? `${a.artist} · ${a.tracks.length} songs` : `${a.tracks.length} songs`}</div>
              </button>
            );
          })}
          {list.length === 0 && <p className="col-span-full p-3 text-[12px] text-steel-3">Nothing matches "{q}".</p>}
        </div>
        {album && (
          <section className="terminal solid flex w-[360px] shrink-0 flex-col gap-3 overflow-y-auto p-3 [&>*]:shrink-0" aria-label={album.title}>
            {album.coverPath && <img src={coverSrc(album.coverPath)} alt="" className="aspect-square w-full rounded-[8px] object-cover" />}
            <div>
              <div className="pixel text-[14px] leading-snug text-brass-4">{album.title}</div>
              {(album.artist || album.year || album.genre) && (
                <div className="mt-1 text-[12px] text-steel-3">{[album.artist, album.year, album.genre].filter(Boolean).join(" · ")}</div>
              )}
            </div>
            <div className="flex gap-2">
              <SmallButton className="flex-1" onClick={() => music.play(album)}>
                <span className="inline-flex items-center gap-1.5">
                  <Play size={14} /> Play
                </span>
              </SmallButton>
              <SmallButton
                className="flex-1"
                onClick={() => {
                  music.setShuffle(true);
                  music.play(album, Math.floor(Math.random() * album.tracks.length));
                }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Shuffle size={14} /> Shuffle
                </span>
              </SmallButton>
            </div>
            <div className="flex gap-2">
              <SmallButton className="flex-1" onClick={() => music.enqueue(withCover(album))} title="Add every song to the end of the queue">
                <span className="inline-flex items-center gap-1.5">
                  <ListPlus size={14} /> Queue
                </span>
              </SmallButton>
              <AddToPlaylist tracks={withCover(album)} className="flex-1" />
              {onEdit && (
                <SmallButton className="px-3" onClick={() => onEdit(album)} title="Edit the name, artist, year, genre or cover, or merge it with another album">
                  <span className="inline-flex items-center gap-1.5">
                    <Pencil size={14} /> Edit
                  </span>
                </SmallButton>
              )}
            </div>
            <SoundtrackList album={album} label={label} menu />
          </section>
        )}
      </div>
    </div>
  );
}

const newest = (a: Soundtrack) => a.tracks.reduce((n, t) => Math.max(n, t.added ?? 0), 0);
