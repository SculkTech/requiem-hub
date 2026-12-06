import { useState } from "react";
import { Music, Pause, Play } from "lucide-react";
import type { Soundtrack } from "../../lib/types";
import { music, useMusic } from "../../lib/music";
import { coverSrc } from "../../lib/backend";

/** A soundtrack's tracks: click one to play it, or play them all. Music keeps going across screens. */
export function SoundtrackList({ album, compact }: { album: Soundtrack; compact?: boolean }) {
  const m = useMusic();
  const [all, setAll] = useState(!compact);
  const mine = m.album?.appId === album.appId;
  const tracks = all ? album.tracks : album.tracks.slice(0, 6);
  return (
    <section className="flex flex-col gap-1" aria-label={`${album.title} tracks`}>
      <div className="flex items-center gap-2 text-[12px] text-steel-3">
        <Music size={14} aria-hidden="true" />
        <span className="flex-1 truncate">Soundtrack · {album.tracks.length} tracks</span>
        <button type="button" className="nav-icon sm" onClick={() => (mine ? music.toggle() : music.play(album))} aria-label={mine && m.playing ? "Pause" : "Play soundtrack"}>
          {mine && m.playing ? <Pause size={14} /> : <Play size={14} />}
        </button>
      </div>
      <ol className="flex flex-col">
        {tracks.map((t, i) => (
          <li key={t.path}>
            <button type="button" className={`track-row ${mine && m.index === i ? "on" : ""}`} onClick={() => music.play(album, i)}>
              <span className="w-5 text-right text-[11px] text-steel-3">{i + 1}</span>
              <span className="truncate">{t.title}</span>
            </button>
          </li>
        ))}
      </ol>
      {!all && album.tracks.length > tracks.length && (
        <button type="button" className="track-row text-steel-3" onClick={() => setAll(true)}>
          Show all {album.tracks.length} tracks
        </button>
      )}
    </section>
  );
}

/** Grid tile for a soundtrack (Library → Soundtracks). */
export function SoundtrackTile({ album, selected, onSelect }: { album: Soundtrack; selected: boolean; onSelect: () => void }) {
  return (
    <button type="button" title={album.title} onClick={onSelect} onDoubleClick={() => music.play(album)} className={`slot text-left ${selected ? "selected" : ""}`}>
      <div className="flex aspect-square w-full items-center justify-center bg-well">
        {album.coverPath ? <img src={coverSrc(album.coverPath)} alt="" className="h-full w-full object-cover" /> : <Music size={36} className="text-steel-3" />}
      </div>
      <div className="truncate px-2 py-1.5 text-[12px] text-bone">{album.title}</div>
    </button>
  );
}
