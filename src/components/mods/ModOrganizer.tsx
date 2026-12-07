import { useEffect, useState } from "react";
import {
  errorText,
  mo2Add,
  mo2Details,
  mo2Forget,
  mo2Launch,
  mo2List,
  mo2NexusUpdates,
  wabbajackPick,
  wabbajackProgress,
  type LoadOrder,
  type Mo2Instance,
  type ModUpdate,
  type WabbajackProgress,
} from "../../lib/backend";
import { PlayButton, SmallButton } from "../Slab";
import { LoadOrderList, OverlapList } from "./LoadOrder";

const gb = (b: number) => `${(b / 1e9).toFixed(b < 10e9 ? 1 : 0)} GB`;

/**
 * Mod Organizer 2 setups: Wabbajack lists, Nolvus and your own. Start one (or one of its
 * programs, like SKSE), follow a Wabbajack install, and look at the load order, file
 * overlaps and Nexus updates. Read-only: changes happen in Mod Organizer.
 */
export function ModOrganizerPane({ onError }: { onError: (m: string) => void }) {
  const [list, setList] = useState<Mo2Instance[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const run = (p: Promise<Mo2Instance[]>) => p.then(setList).catch((e) => onError(errorText(e)));
  useEffect(() => {
    run(mo2List());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = (list ?? []).filter((i) => `${i.name} ${i.game}`.toLowerCase().includes(query.toLowerCase()));
  const inst = shown.find((i) => i.dir === sel) ?? shown[0];
  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="terminal flex w-[320px] shrink-0 flex-col">
        <div className="terminal-bar">
          <span className="pixel text-[12px]">Setups · {list?.length ?? 0}</span>
          <input data-search className="field ml-auto w-36" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search setups" />
        </div>
        <ul className="stagger min-h-0 flex-1 overflow-y-auto p-1">
          {shown.map((i) => (
            <li key={i.dir}>
              <button type="button" className={`track-row ${i.dir === inst?.dir ? "on" : ""}`} onClick={() => setSel(i.dir)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{i.name}</span>
                  <span className="block truncate text-[11px] text-steel-3">
                    {[i.kind || (i.exe ? "Portable" : "Mod Organizer"), i.game, `${i.modsEnabled.toLocaleString()} mods`].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {list && list.length === 0 && (
            <li className="p-3 text-[12px] text-steel-3">
              No Mod Organizer setups found. Nolvus and Mod Organizer&apos;s own setups show up by themselves; add a Wabbajack list below.
            </li>
          )}
        </ul>
        <div className="border-t border-ink p-2">
          <SmallButton className="w-full" onClick={() => run(mo2Add())} title="Pick ModOrganizer.exe inside a Wabbajack list's folder">
            Add a Wabbajack list…
          </SmallButton>
        </div>
      </div>
      <section className="terminal solid flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4" aria-label="Setup details">
        {inst ? <Setup key={inst.dir} inst={inst} onError={onError} onForget={() => run(mo2Forget(inst.dir))} /> : <p className="text-[12px] text-steel-3">Pick a setup.</p>}
      </section>
    </div>
  );
}

function Setup({ inst, onError, onForget }: { inst: Mo2Instance; onError: (m: string) => void; onForget: () => void }) {
  const [profile, setProfile] = useState(inst.profile);
  const [runWhat, setRunWhat] = useState(inst.executables[0] ?? "");
  const [tab, setTab] = useState<"plugins" | "overlaps" | "updates">("plugins");
  const [order, setOrder] = useState<LoadOrder | null>(null);
  const [updates, setUpdates] = useState<ModUpdate[] | null>(null);
  const [wj, setWj] = useState<WabbajackProgress | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    let live = true;
    setOrder(null);
    setUpdates(null);
    mo2Details(inst.dir, profile)
      .then((o) => live && setOrder(o))
      .catch((e) => live && onError(errorText(e)));
    return () => {
      live = false;
    };
  }, [inst.dir, profile, onError]);
  useEffect(() => {
    wabbajackProgress(inst.dir)
      .then(setWj)
      .catch(() => setWj(null));
  }, [inst.dir]);
  const start = (what?: string) => {
    if (starting) return;
    setStarting(true);
    mo2Launch(inst.dir, what)
      .catch((e) => onError(errorText(e)))
      .finally(() => window.setTimeout(() => setStarting(false), 1500));
  };
  const checkUpdates = () => {
    setUpdates(null);
    setTab("updates");
    mo2NexusUpdates(inst.dir, profile)
      .then(setUpdates)
      .catch((e) => {
        setUpdates([]);
        onError(errorText(e));
      });
  };
  const pct = (a: number, b: number) => (b ? Math.floor((a / b) * 100) : 0);
  return (
    <>
      <div>
        <div className="pixel text-[14px] text-brass-4">{inst.name}</div>
        <div className="text-[12px] text-steel-3">
          {inst.game} · {inst.modsEnabled.toLocaleString()} of {inst.modsTotal.toLocaleString()} mods on · {inst.dir}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-[8px]">
        <PlayButton className="w-56" disabled={starting || !runWhat} onClick={() => start(runWhat)}>
          {starting ? "Starting…" : "Play"}
        </PlayButton>
        {inst.executables.length > 1 && (
          <select className="field" value={runWhat} onChange={(e) => setRunWhat(e.target.value)} aria-label="Program to start">
            {inst.executables.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        )}
        <SmallButton className="px-4" onClick={() => start()}>
          Open Mod Organizer
        </SmallButton>
        {inst.profiles.length > 1 && (
          <select className="field" value={profile} onChange={(e) => setProfile(e.target.value)} aria-label="Profile to look at">
            {inst.profiles.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        )}
      </div>
      <p className="text-[11px] text-steel-3">Play starts the program through Mod Organizer, so all the mods are there. Switch profiles and mods in Mod Organizer.</p>

      <div className="flex flex-col gap-1">
        <div className="side-label">Wabbajack install</div>
        {wj ? (
          <div className="flex flex-col gap-1 text-[12px]">
            <span className="text-bone">
              {wj.name} {wj.version}
            </span>
            {[
              ["Downloaded", wj.archivesDone, wj.archives, `${gb(wj.downloadBytesDone)} of ${gb(wj.downloadBytes)}`],
              ["Installed", wj.filesDone, wj.files, `${wj.filesDone.toLocaleString()} of ${wj.files.toLocaleString()} files`],
            ].map(([label, a, b, text]) => (
              <div key={label as string} className="flex items-center gap-3">
                <span className="w-20 text-steel-3">{label}</span>
                <div
                  className="h-[6px] flex-1 overflow-hidden rounded-full bg-ink"
                  role="progressbar"
                  aria-valuenow={pct(a as number, b as number)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div className="h-full rounded-full bg-[#33b5a0]" style={{ width: `${pct(a as number, b as number)}%` }} />
                </div>
                <span className="w-44 text-right text-steel-3">
                  {pct(a as number, b as number)}% · {text}
                </span>
              </div>
            ))}
            <div className="flex gap-2">
              <SmallButton className="px-3" onClick={() => wabbajackProgress(inst.dir).then(setWj)}>
                Refresh
              </SmallButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-[8px]">
            <SmallButton
              className="px-3"
              onClick={() =>
                wabbajackPick(inst.dir)
                  .then((p) => p && setWj(p))
                  .catch((e) => onError(errorText(e)))
              }
            >
              Follow a Wabbajack install…
            </SmallButton>
            <span className="text-[11px] text-steel-3">Pick the list&apos;s .wabbajack file to see how much is downloaded and installed.</span>
          </div>
        )}
      </div>

      <div className="flex gap-[8px]">
        <SmallButton selected={tab === "plugins"} onClick={() => setTab("plugins")}>
          Load order
        </SmallButton>
        <SmallButton selected={tab === "overlaps"} onClick={() => setTab("overlaps")}>
          Overlapping files
        </SmallButton>
        <SmallButton selected={tab === "updates"} onClick={checkUpdates} title="Nexus Mods updates (your Nexus key in Settings → Library)">
          Nexus updates
        </SmallButton>
        {inst.exe && (
          <SmallButton className="ml-auto" onClick={onForget} title="Stop listing it here (nothing is deleted)">
            Remove from list
          </SmallButton>
        )}
      </div>
      {tab === "plugins" &&
        (order ? (
          order.plugins.length ? (
            <LoadOrderList order={order} />
          ) : (
            <p className="text-[12px] text-steel-3">{order.source}</p>
          )
        ) : (
          <p className="text-[12px] text-steel-3">Reading the load order…</p>
        ))}
      {tab === "overlaps" && (order ? <OverlapList overlaps={order.overlaps} /> : <p className="text-[12px] text-steel-3">Looking for overlapping files…</p>)}
      {tab === "updates" &&
        (updates === null ? (
          <p className="text-[12px] text-steel-3">Checking Nexus Mods…</p>
        ) : updates.length ? (
          <>
            <ul className="well divide-y divide-ink" aria-label="Nexus updates">
              {updates.map((u) => (
                <li key={u.file} className="flex gap-2 px-3 py-1 text-[12px]">
                  <span className="flex-1 truncate text-bone">{u.name}</span>
                  <span className="text-steel-3">
                    {u.installed} → <span className="text-ok">{u.latest}</span>
                  </span>
                </li>
              ))}
            </ul>
            <span className="text-[11px] text-steel-3">Wabbajack lists and Nolvus are tested as a whole, so update them through the list, not mod by mod.</span>
          </>
        ) : (
          <p className="text-[12px] text-ok">No newer versions found. (Without a Nexus key, only what Mod Organizer already noted is shown.)</p>
        ))}
    </>
  );
}
