import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { artDownload, artSearch, errorText, openInHubLink, type OnlineArt } from "../../lib/backend";
import type { Game } from "../../lib/types";
import { Modal } from "../Modal";
import { SmallButton } from "../Slab";

/** Pick a cover or banner from SteamGridDB. */
export function ArtSearch({ game, onClose, onSet }: { game: Game; onClose: () => void; onSet: () => void }) {
  const [banner, setBanner] = useState(false);
  const [name, setName] = useState(game.title);
  const [query, setQuery] = useState<string>();
  const [list, setList] = useState<OnlineArt[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setList(null);
    setNote("");
    artSearch(game.id, banner, query)
      .then((l) => live && setList(l))
      .catch((e) => {
        if (!live) return;
        setList([]);
        setNote(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [game.id, banner, query]);
  const pick = (a: OnlineArt) => {
    if (busy) return;
    setBusy(true);
    setNote("Downloading…");
    artDownload(game.id, banner, a.url)
      .then(onSet)
      .catch((e) => {
        setNote(errorText(e));
        setBusy(false);
      });
  };
  const search = () => {
    if (name.trim()) setQuery(name.trim());
  };
  // On the page itself: the details panel is animated and would trap the dialog inside it.
  return createPortal(
    <Modal label="Find art online" onClose={onClose}>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input className="field min-w-0 flex-1" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-label="Game name to search" />
        <SmallButton onClick={search}>Search</SmallButton>
        {([false, true] as const).map((b) => (
          <SmallButton key={String(b)} selected={banner === b} onClick={() => setBanner(b)}>
            {b ? "Banners" : "Covers"}
          </SmallButton>
        ))}
        <SmallButton onClick={onClose}>Close</SmallButton>
      </form>
      <p className="min-h-4 text-[12px] text-steel-3" role="status">
        {note || (!list ? "Searching…" : list.length === 0 ? "Nothing found. Try a shorter or different name." : "Click a picture to use it.")}
      </p>
      <div className={`grid min-h-[200px] gap-2 overflow-y-auto ${banner ? "grid-cols-2" : "grid-cols-5"}`}>
        {list?.map((a) => (
          <button key={a.url} type="button" className="slot self-start overflow-hidden" disabled={busy} onClick={() => pick(a)} title={a.author ? `By ${a.author}` : undefined} aria-label={`Use this picture${a.author ? ` by ${a.author}` : ""}`}>
            <img src={a.thumb} alt="" loading="lazy" className={`block w-full object-cover ${banner ? "aspect-[96/31]" : "aspect-[2/3]"}`} />
          </button>
        ))}
      </div>
      <p className="text-[11px] text-steel-3">
        Fan-made art from{" "}
        <button type="button" className="underline hover:text-bone" onClick={() => openInHubLink("https://www.steamgriddb.com/")}>
          SteamGridDB
        </button>
        .
      </p>
    </Modal>,
    document.body,
  );
}
