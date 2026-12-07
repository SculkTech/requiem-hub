import { useState } from "react";
import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Volume2, X } from "lucide-react";
import { coverSrc } from "../lib/backend";
import { EQ_BANDS, EQ_PRESETS, music, soundCtl, useMusic, useSound } from "../lib/music";

const hz = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));

/** Equalizer presets and sliders, and "Even out volume" (ReplayGain tags, else a gentle compressor). */
function SoundPanel({ onClose }: { onClose: () => void }) {
  const s = useSound();
  return (
    <div className="sound-panel" role="dialog" aria-label="Sound">
      <div className="flex items-center gap-2">
        <span className="pixel text-[11px] text-brass-4">Sound</span>
        <select
          className="field ml-auto w-40"
          value={EQ_PRESETS[s.preset] ? s.preset : "Custom"}
          onChange={(e) => EQ_PRESETS[e.target.value] && soundCtl.set({ preset: e.target.value, eq: EQ_PRESETS[e.target.value] })}
          aria-label="Equalizer preset"
        >
          {Object.keys(EQ_PRESETS).map((p) => (
            <option key={p}>{p}</option>
          ))}
          {!EQ_PRESETS[s.preset] && <option>Custom</option>}
        </select>
        <button type="button" className="nav-icon sm" onClick={onClose} aria-label="Close">
          <X size={14} />
        </button>
      </div>
      <div className="flex justify-between gap-2">
        {EQ_BANDS.map((f, i) => (
          <label key={f} className="flex flex-col items-center gap-1 text-[10px] text-steel-3">
            <span className="tabular-nums text-bone">{s.eq[i] > 0 ? `+${s.eq[i]}` : s.eq[i]}</span>
            <input
              type="range"
              className="eq-slider music-range"
              min={-12}
              max={12}
              step={1}
              value={s.eq[i]}
              onChange={(e) => soundCtl.set({ preset: "Custom", eq: s.eq.map((g, j) => (j === i ? Number(e.target.value) : g)) })}
              aria-label={`${hz(f)} Hz`}
            />
            {hz(f)}
          </label>
        ))}
      </div>
      <label className="flex cursor-pointer items-start gap-2 text-[12px] text-bone">
        <input type="checkbox" checked={s.level} onChange={(e) => soundCtl.set({ level: e.target.checked })} className="mt-0.5 accent-[var(--color-brass-3)]" />
        <span>
          Even out volume
          <span className="block text-[11px] text-steel-3">Quiet and loud songs play at about the same level. Uses the song's ReplayGain tag when it has one.</span>
        </span>
      </label>
    </div>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Slim player above the status bar; only there while a soundtrack is loaded. */
export function MusicBar() {
  const m = useMusic();
  const s = useSound();
  const [open, setOpen] = useState(false);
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
        onClick={() => music.setShuffle(!(m.shuffle || m.pool))}
        aria-pressed={m.shuffle || !!m.pool}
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
      <button
        type="button"
        className={`nav-icon ${s.level || s.eq.some((g) => g) ? "on" : ""}`}
        onClick={() => setOpen(!open)}
        aria-label="Sound: equalizer and volume levelling"
        title="Equalizer and volume levelling"
      >
        <SlidersHorizontal size={15} />
      </button>
      {open && <SoundPanel onClose={() => setOpen(false)} />}
      <Volume2 size={16} className="text-steel-3" aria-hidden="true" />
      <input type="range" className="music-range w-24" min={0} max={1} step={0.05} value={m.volume} onChange={(e) => music.volume(Number(e.target.value))} aria-label="Volume" />
      <button type="button" className="nav-icon" onClick={music.stop} aria-label="Stop and close the player">
        <X size={16} />
      </button>
    </div>
  );
}
