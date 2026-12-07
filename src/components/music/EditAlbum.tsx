import { useState } from "react";
import { ImagePlus, RotateCcw, Undo2 } from "lucide-react";
import type { Soundtrack } from "../../lib/types";
import type { AlbumEdit, AlbumEdits } from "../../lib/albumEdits";
import { coverSrc, errorText, tileArtClear, tileArtPick } from "../../lib/backend";
import { Modal } from "../Modal";
import { SmallButton } from "../Slab";

/**
 * Edit an album in the hub: name, album artist, year, genre, cover, or merge it into
 * another album (for one album that got split in two). Song files are never changed.
 */
export function EditAlbum(props: { album: Soundtrack; others: Soundtrack[]; edits: AlbumEdits; onEdits: (e: AlbumEdits) => void; onArt: () => void; onClose: () => void }) {
  const a = props.album;
  const cur = props.edits[a.appId] ?? {};
  const [f, setF] = useState({ title: a.title, artist: a.artist ?? "", year: a.year ? String(a.year) : "", genre: a.genre ?? "" });
  const [into, setInto] = useState("");
  const [msg, setMsg] = useState("");
  const put = (id: string, e: AlbumEdit | null) => {
    const next = { ...props.edits };
    if (e && Object.values(e).some((v) => v !== undefined && v !== "")) next[id] = e;
    else delete next[id];
    props.onEdits(next);
  };
  const save = () => {
    const y = Number(f.year);
    put(a.appId, {
      ...cur,
      title: f.title.trim() && f.title.trim() !== a.title ? f.title.trim() : cur.title,
      artist: f.artist.trim() && f.artist.trim() !== a.artist ? f.artist.trim() : cur.artist,
      year: y > 0 && y < 3000 && y !== a.year ? y : cur.year,
      genre: f.genre.trim() && f.genre.trim() !== a.genre ? f.genre.trim() : cur.genre,
    });
    props.onClose();
  };
  const pick = () =>
    tileArtPick("album", a.appId)
      .then((ok) => ok && (put(a.appId, { ...cur, cover: true }), props.onArt()))
      .catch((e) => setMsg(errorText(e)));
  const resetCover = () =>
    tileArtClear("album", a.appId)
      .then(() => (put(a.appId, { ...cur, cover: undefined }), props.onArt()))
      .catch((e) => setMsg(errorText(e)));
  const field = (k: keyof typeof f, label: string, w = "") => (
    <label className={`flex flex-col gap-1 text-[12px] text-steel-3 ${w}`}>
      {label}
      <input className="field" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && save()} />
    </label>
  );
  return (
    <Modal label={`Edit ${a.title}`} onClose={props.onClose} className="w-[620px]">
      <div className="pixel text-[13px] text-brass-4">Edit album</div>
      <div className="flex gap-4">
        <div className="flex w-[150px] shrink-0 flex-col gap-2">
          {a.coverPath ? (
            <img src={coverSrc(a.coverPath)} alt="" className="aspect-square w-full rounded-[8px] object-cover" />
          ) : (
            <div className="aspect-square w-full rounded-[8px] bg-well" />
          )}
          <SmallButton className="w-full" onClick={pick}>
            <span className="inline-flex items-center gap-1.5">
              <ImagePlus size={14} /> Picture
            </span>
          </SmallButton>
          {cur.cover && (
            <SmallButton className="w-full" onClick={resetCover}>
              Use the file's cover
            </SmallButton>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {field("title", "Album name")}
          {field("artist", "Album artist")}
          <div className="flex gap-2">
            {field("year", "Year", "w-24")}
            {field("genre", "Genre", "flex-1")}
          </div>
          <div className="side-label mt-2">Merge</div>
          <p className="text-[12px] text-steel-3">One album showing up twice? Merge this one into the other and their songs become one album.</p>
          <div className="flex gap-2">
            <select className="field min-w-0 flex-1" value={into} onChange={(e) => setInto(e.target.value)} aria-label="Merge into">
              <option value="">Pick the album to merge into…</option>
              {props.others.map((o) => (
                <option key={o.appId} value={o.appId}>
                  {o.title}
                  {o.artist ? ` · ${o.artist}` : ""} · {o.tracks.length} songs
                </option>
              ))}
            </select>
            <SmallButton className="px-4" disabled={!into} onClick={() => (put(a.appId, { ...cur, merge: into }), props.onClose())}>
              Merge
            </SmallButton>
          </div>
          {a.mergedFrom?.map((m) => (
            <div key={m.id} className="flex items-center gap-2 text-[12px] text-steel-3">
              <span className="min-w-0 flex-1 truncate">
                Merged in: <span className="text-bone">{m.title}</span> · {m.songs} songs
              </span>
              <SmallButton className="px-3" onClick={() => put(m.id, { ...props.edits[m.id], merge: undefined })} title="Make it its own album again">
                <span className="inline-flex items-center gap-1.5">
                  <Undo2 size={13} /> Split
                </span>
              </SmallButton>
            </div>
          ))}
        </div>
      </div>
      {msg && <p className="text-[12px] text-steel-3">{msg}</p>}
      <div className="flex items-center gap-2">
        <SmallButton
          className="px-3"
          onClick={() => {
            if (cur.cover)
              tileArtClear("album", a.appId)
                .then(props.onArt)
                .catch(() => {});
            put(a.appId, null);
            props.onClose();
          }}
          title="Undo every change to this album"
        >
          <span className="inline-flex items-center gap-1.5">
            <RotateCcw size={13} /> Reset
          </span>
        </SmallButton>
        <span className="text-[11px] text-steel-3">Changes stay in the hub. Your song files aren't touched.</span>
        <div className="ml-auto flex gap-2">
          <SmallButton className="px-4" onClick={props.onClose}>
            Cancel
          </SmallButton>
          <SmallButton className="px-5" selected onClick={save}>
            Save
          </SmallButton>
        </div>
      </div>
    </Modal>
  );
}
