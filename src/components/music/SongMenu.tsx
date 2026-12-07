import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ListEnd, ListPlus, ListStart, MoreHorizontal, Plus } from "lucide-react";
import type { Track } from "../../lib/types";
import { music } from "../../lib/music";
import { usePlaylists } from "../../lib/playlists";
import { SmallButton } from "../Slab";

/** Songs being dragged carry their file paths, so they can be dropped on a playlist. */
export const DRAG_SONGS = "application/x-hub-songs";
export function dragSongs(e: DragEvent, paths: string[]) {
  e.dataTransfer.setData(DRAG_SONGS, JSON.stringify(paths));
  e.dataTransfer.effectAllowed = "copyMove";
}

/** A small pop-up menu that closes on an outside click or Esc. */
function Popover({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  return open ? (
    <div ref={ref} className="song-menu" role="menu">
      {children}
    </div>
  ) : null;
}

/** The playlists to add to, plus "New playlist". */
function PlaylistItems({ tracks, done }: { tracks: Track[]; done: () => void }) {
  const pl = usePlaylists();
  const paths = tracks.map((t) => t.path);
  return (
    <>
      <div className="song-menu-head">Add to playlist</div>
      {pl.lists.map((p) => (
        <button key={p.id} type="button" role="menuitem" onClick={() => (pl.add(p.id, paths), done())}>
          <ListPlus size={14} /> <span className="truncate">{p.name}</span>
        </button>
      ))}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          pl.create(`Playlist ${pl.lists.length + 1}`, paths);
          done();
        }}
      >
        <Plus size={14} /> New playlist
      </button>
    </>
  );
}

/** "⋯" on a song: Play next, Add to queue, Add to playlist (and anything extra, like Remove). */
export function SongMenu({ track, extra }: { track: Track; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <span className="relative" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button type="button" className="song-more" onClick={() => setOpen(!open)} aria-label={`More for ${track.title}`} aria-haspopup="menu" aria-expanded={open}>
        <MoreHorizontal size={15} />
      </button>
      <Popover open={open} onClose={close}>
        <button type="button" role="menuitem" onClick={() => (music.enqueue([track], true), close())}>
          <ListStart size={14} /> Play next
        </button>
        <button type="button" role="menuitem" onClick={() => (music.enqueue([track]), close())}>
          <ListEnd size={14} /> Add to queue
        </button>
        {extra && <div onClick={close}>{extra}</div>}
        <PlaylistItems tracks={[track]} done={close} />
      </Popover>
    </span>
  );
}

/** A button that adds a group of songs (an album, a search result) to a playlist. */
export function AddToPlaylist({ tracks, className = "" }: { tracks: Track[]; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={`relative ${className}`}>
      <SmallButton className="w-full px-3" onClick={() => setOpen(!open)} disabled={!tracks.length} title="Add these songs to a playlist">
        <span className="inline-flex items-center gap-1.5">
          <ListPlus size={14} /> Playlist
        </span>
      </SmallButton>
      <Popover open={open} onClose={() => setOpen(false)}>
        <PlaylistItems tracks={tracks} done={() => setOpen(false)} />
      </Popover>
    </span>
  );
}
