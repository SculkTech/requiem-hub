import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Game } from "../../lib/types";
import { Toggle } from "../Slab";

type Tags = Record<string, string[]>;

/** Every tag in use, A to Z. */
export const allTags = (tags: Tags) => [...new Set(Object.values(tags).flat())].sort((a, b) => a.localeCompare(b));

/** Tags with one game's tag added or taken off (empty games dropped). */
export function withTag(tags: Tags, gameId: string, tag: string, on: boolean): Tags {
  const t = tag.trim().slice(0, 24);
  if (!t) return tags;
  const have = tags[gameId] ?? [];
  const next = on ? (have.some((x) => x.toLowerCase() === t.toLowerCase()) ? have : [...have, t]) : have.filter((x) => x !== t);
  const out = { ...tags };
  if (next.length) out[gameId] = next;
  else delete out[gameId];
  return out;
}

/** Tag chips for the game panel: click × to take one off, type to add (existing tags are suggested). Steam's store tags follow yours, in a quieter look. */
export function TagEditor({
  tags,
  known,
  onTag,
  storeTags,
  onHideStoreTag,
}: {
  tags: string[];
  known: string[];
  onTag: (tag: string, on: boolean) => void;
  storeTags: string[];
  onHideStoreTag: (tag: string) => void;
}) {
  const [text, setText] = useState("");
  const add = () => {
    if (text.trim()) onTag(text, true);
    setText("");
  };
  return (
    <div className="flex flex-wrap items-center gap-[6px]">
      {tags.map((t) => (
        <span key={t} className="tag-chip">
          {t}
          <button type="button" onClick={() => onTag(t, false)} aria-label={`Remove tag ${t}`} title="Remove tag">
            <X size={11} />
          </button>
        </span>
      ))}
      {storeTags
        .filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()))
        .map((t) => (
          <span key={`s:${t}`} className="tag-chip store" title="From the Steam store">
            {t}
            <button type="button" onClick={() => onHideStoreTag(t)} aria-label={`Hide store tag ${t}`} title="Hide this store tag on every game (bring it back in Settings → Library)">
              <X size={11} />
            </button>
          </span>
        ))}
      <input
        className="field h-7 w-32 text-[12px]"
        list="hub-tags"
        value={text}
        maxLength={24}
        placeholder="+ Add tag"
        aria-label="Add a tag"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
        onBlur={add}
      />
      <datalist id="hub-tags">
        {known
          .filter((k) => !tags.includes(k))
          .map((k) => (
            <option key={k} value={k} />
          ))}
      </datalist>
    </div>
  );
}

export type SurpriseFilter = {
  installed: boolean;
  /** "any" | "never" (0 h) | "short" (under 2 h) | "stale" (not played in 6 months) */
  played: "any" | "never" | "short" | "stale";
  tag: string;
  /** Pick only from the collection or search that's open. */
  showing: boolean;
};
export const SURPRISE_DEFAULT: SurpriseFilter = { installed: true, played: "any", tag: "", showing: true };

const SIX_MONTHS = 182 * 86400;

export function surpriseFits(f: SurpriseFilter, tags: Tags) {
  const now = Date.now() / 1000;
  return (g: Game) => {
    const mins = g.playtimeMinutes ?? 0;
    if (f.installed && !(g.installed || g.launch.type === "uri")) return false;
    if (f.played === "never" && mins > 0) return false;
    if (f.played === "short" && mins >= 120) return false;
    if (f.played === "stale" && (!g.lastPlayed || now - g.lastPlayed < SIX_MONTHS)) return false;
    if (f.tag && !tags[g.id]?.includes(f.tag)) return false;
    return true;
  };
}

/** The little menu under Surprise me's arrow. Saved, so your picks stay. */
export function SurpriseFilters(props: { value: SurpriseFilter; tags: string[]; onChange: (f: SurpriseFilter) => void; onClose: () => void }) {
  const f = { ...SURPRISE_DEFAULT, ...props.value };
  const set = (p: Partial<SurpriseFilter>) => props.onChange({ ...f, ...p });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && props.onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    const t = window.setTimeout(() => window.addEventListener("mousedown", away));
    window.addEventListener("keydown", esc);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [props]);
  return (
    <div ref={ref} className="surprise-pop" role="dialog" aria-label="Surprise me filters">
      <div className="side-label">Pick from</div>
      <select className="field" value={f.played} onChange={(e) => set({ played: e.target.value as SurpriseFilter["played"] })} aria-label="Play time">
        <option value="any">Any game</option>
        <option value="never">Never played</option>
        <option value="short">Played under 2 hours</option>
        <option value="stale">Not played in 6 months</option>
      </select>
      <select className="field" value={f.tag} onChange={(e) => set({ tag: e.target.value })} aria-label="Tag">
        <option value="">Any tag</option>
        {props.tags.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <Toggle label="Installed only" checked={f.installed} onChange={(installed) => set({ installed })} />
      <Toggle label="Only from what's open" checked={f.showing} onChange={(showing) => set({ showing })} hint="The collection, tag or search you have open." />
    </div>
  );
}
