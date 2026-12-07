import { useEffect, useState } from "react";
import type { Game } from "../../lib/types";
import { PLAY_NEXT, useUserData, type Collection, type Goal } from "../../lib/userdata";
import { SmallButton } from "../Slab";

/** Collections this game is in (click a chip to add or take it out), plus Play next. */
export function CollectionChips({ game }: { game: Game }) {
  const [cols, setCols] = useUserData<Collection[]>("collections", []);
  const [next, setNext] = useUserData<string[]>("playNext", []);
  const queued = next.includes(game.id);
  const toggle = (id: string) =>
    setCols(cols.map((c) => (c.id !== id ? c : { ...c, games: c.games.includes(game.id) ? c.games.filter((g) => g !== game.id) : [...c.games, game.id] })));
  return (
    <div className="flex flex-col gap-1">
      <div className="side-label">Collections</div>
      <div className="flex flex-wrap gap-[6px]">
        <button
          type="button"
          className={`chip ${queued ? "on" : ""}`}
          aria-pressed={queued}
          onClick={() => setNext(queued ? next.filter((g) => g !== game.id) : [...next, game.id])}
          title="Your Play next list (a shelf in the Library)"
        >
          Play next
        </button>
        {cols
          .filter((c) => c.id !== PLAY_NEXT)
          .map((c) => (
            <button key={c.id} type="button" className={`chip ${c.games.includes(game.id) ? "on" : ""}`} aria-pressed={c.games.includes(game.id)} onClick={() => toggle(c.id)}>
              {c.name}
            </button>
          ))}
        {cols.length === 0 && <span className="text-[11px] text-steel-3">Make collections in the Library's Collections view.</span>}
      </div>
    </div>
  );
}

/** Your own notes for a game (saved as you type, after a short pause). */
export function GameNotes({ game }: { game: Game }) {
  const [notes, setNotes] = useUserData<Record<string, string>>("notes", {});
  const saved = notes[game.id] ?? "";
  const [text, setText] = useState(saved);
  useEffect(() => setText(saved), [saved]);
  useEffect(() => {
    if (text === saved) return;
    const t = window.setTimeout(() => {
      const next = { ...notes };
      if (text.trim()) next[game.id] = text.slice(0, 20_000);
      else delete next[game.id];
      setNotes(next);
    }, 600);
    return () => window.clearTimeout(t);
  }, [text, saved, notes, setNotes, game.id]);
  return (
    <label className="flex flex-col gap-1">
      <span className="side-label">Notes</span>
      <textarea
        className="field min-h-[72px] resize-y py-1.5 leading-relaxed"
        placeholder="Build orders, mod load notes, where you left off…"
        value={text}
        maxLength={20000}
        onChange={(e) => setText(e.target.value)}
      />
    </label>
  );
}

/** Hours played since a goal was set, and how far along it is (0-1). */
export function goalProgress(goal: Goal, game: Game) {
  const done = Math.max(0, ((game.playtimeMinutes ?? 0) - goal.startMinutes) / 60);
  return { done, frac: Math.min(1, done / Math.max(0.1, goal.hours)) };
}

/** A play-time goal: "play 10 more hours (by a date)". Progress shows here and on Stats. */
export function GoalBox({ game }: { game: Game }) {
  const [goals, setGoals] = useUserData<Record<string, Goal>>("goals", {});
  const goal = goals[game.id];
  const [edit, setEdit] = useState<{ hours: string; by: string } | null>(null);
  const save = () => {
    if (!edit) return;
    const h = Number(edit.hours);
    const next = { ...goals };
    if (h > 0 && h <= 10_000)
      next[game.id] = { hours: h, by: edit.by || undefined, startMinutes: goal?.startMinutes ?? game.playtimeMinutes ?? 0, set: goal?.set ?? Date.now() / 1000 };
    setGoals(next);
    setEdit(null);
  };
  const remove = () => {
    const next = { ...goals };
    delete next[game.id];
    setGoals(next);
  };
  const p = goal ? goalProgress(goal, game) : null;
  return (
    <div className="flex flex-col gap-1">
      <div className="side-label">Play-time goal</div>
      {edit ? (
        <div className="flex flex-wrap items-center gap-[6px] text-[12px] text-steel-3">
          Play
          <input
            className="field w-16"
            type="number"
            min={1}
            max={10000}
            value={edit.hours}
            autoFocus
            aria-label="Hours"
            onChange={(e) => setEdit({ ...edit, hours: e.target.value })}
          />
          more hours by
          <input className="field w-36" type="date" value={edit.by} aria-label="By date (optional)" onChange={(e) => setEdit({ ...edit, by: e.target.value })} />
          <SmallButton className="px-3" onClick={save}>
            Save
          </SmallButton>
          <SmallButton className="px-3" onClick={() => setEdit(null)}>
            Cancel
          </SmallButton>
        </div>
      ) : goal && p ? (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-[12px] text-bone">
            {p.done.toFixed(1)} of {goal.hours} h{goal.by ? ` by ${new Date(goal.by).toLocaleDateString()}` : ""}
            {p.frac >= 1 && <span className="text-ok">Done!</span>}
            <span className="ml-auto flex gap-2">
              <button type="button" className="text-[11px] text-steel-3 hover:text-bone" onClick={() => setEdit({ hours: String(goal.hours), by: goal.by ?? "" })}>
                Change
              </button>
              <button type="button" className="text-[11px] text-steel-3 hover:text-bone" onClick={remove}>
                Remove
              </button>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--ae-slot)]">
            <div className="h-full bg-[var(--color-brass-3)] transition-[width] duration-500" style={{ width: `${p.frac * 100}%` }} />
          </div>
        </div>
      ) : (
        <SmallButton className="w-40" onClick={() => setEdit({ hours: "10", by: "" })} title="Set how many more hours you want to play (shows on Stats)">
          Set a goal
        </SmallButton>
      )}
    </div>
  );
}
