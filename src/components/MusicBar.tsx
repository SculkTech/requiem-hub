import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, X } from "lucide-react";
import { coverSrc } from "../lib/backend";
import { music, useMusic } from "../lib/music";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Slim player above the status bar; only there while a soundtrack is loaded. */
export function MusicBar() {
  const m = useMusic();
  if (!m.album) return null;
  const track = m.album.tracks[m.index];
  return (
    <div className="music-bar relative z-20 flex h-12 shrink-0 items-center gap-3 border-t-2 border-ink px-3" role="region" aria-label="Music player">
      {(track?.cover ?? m.album.coverPath) ? (
        <img src={coverSrc(track?.cover ?? m.album.coverPath)} alt="" className="h-9 w-9 rounded-[4px] object-cover" />
      ) : (
        <div className="h-9 w-9 bg-well" />
      )}
      <div className="min-w-0 w-56">
        <div className="truncate text-[12px] text-bone">{track?.title}</div>
        <div className="truncate text-[11px] text-steel-3">{track?.artist ? `${track.artist} · ${track.album ?? m.album.title}` : m.album.title}</div>
      </div>
      <button
        type="button"
        className={`nav-icon ${m.shuffle || m.pool ? "on" : ""}`}
        onClick={() => music.setShuffle(!m.shuffle)}
        aria-pressed={m.shuffle}
        aria-label="Shuffle"
        title={m.pool ? "Shuffling all soundtracks" : "Shuffle this soundtrack"}
      >
        <Shuffle size={15} />
      </button>
      <button type="button" className="nav-icon" onClick={() => music.skip(-1)} aria-label="Previous track">
        <SkipBack size={16} />
      </button>
      <button type="button" className="nav-icon on" onClick={music.toggle} aria-label={m.playing ? "Pause" : "Play"}>
        {m.playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <button type="button" className="nav-icon" onClick={() => music.skip(1)} aria-label="Next track">
        <SkipForward size={16} />
      </button>
      <button type="button" className={`nav-icon ${m.repeat !== "off" ? "on" : ""}`} onClick={music.cycleRepeat} aria-label={`Repeat: ${m.repeat}`} title={`Repeat: ${m.repeat}`}>
        {m.repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
      </button>
      <span className="w-10 text-right text-[11px] text-steel-3">{clock(m.time)}</span>
      <input
        type="range"
        className="music-range flex-1"
        min={0}
        max={m.length || 0}
        step={1}
        value={Math.min(m.time, m.length || 0)}
        onChange={(e) => music.seek(Number(e.target.value))}
        aria-label="Position"
      />
      <span className="w-10 text-[11px] text-steel-3">{clock(m.length)}</span>
      <Volume2 size={16} className="text-steel-3" aria-hidden="true" />
      <input type="range" className="music-range w-24" min={0} max={1} step={0.05} value={m.volume} onChange={(e) => music.volume(Number(e.target.value))} aria-label="Volume" />
      <button type="button" className="nav-icon" onClick={music.stop} aria-label="Stop and close the player">
        <X size={16} />
      </button>
    </div>
  );
}
