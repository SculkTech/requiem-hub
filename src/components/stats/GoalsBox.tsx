import type { Game } from "../../lib/types";
import { useUserData, type Goal } from "../../lib/userdata";
import { goalProgress } from "../library/GameExtras";

/** Your play-time goals (set on a game's panel) with progress bars. Click one to open the game. */
export function GoalsBox({ games, onOpen }: { games: Game[]; onOpen: (id: string) => void }) {
  const [goals] = useUserData<Record<string, Goal>>("goals", {});
  const rows = Object.entries(goals)
    .map(([id, goal]) => ({ game: games.find((g) => g.id === id), goal }))
    .filter((r): r is { game: Game; goal: Goal } => !!r.game)
    .map((r) => ({ ...r, ...goalProgress(r.goal, r.game) }))
    .sort((a, b) => a.frac - b.frac);
  if (rows.length === 0) return null;
  return (
    <section className="terminal solid flex flex-col gap-2 p-4" aria-label="Play-time goals">
      <div className="side-label">Play-time goals</div>
      <ul className="flex flex-col gap-2">
        {rows.map(({ game, goal, done, frac }) => {
          const late = goal.by && frac < 1 && new Date(`${goal.by}T23:59:59`).getTime() < Date.now();
          return (
            <li key={game.id}>
              <button type="button" className="flex w-full flex-col gap-1 text-left" onClick={() => onOpen(game.id)} title="Open in the Library">
                <span className="flex items-center gap-2 text-[12px]">
                  <span className="truncate text-bone">{game.title}</span>
                  <span className="ml-auto shrink-0 text-steel-3">
                    {done.toFixed(1)} / {goal.hours} h{goal.by ? ` · by ${new Date(goal.by).toLocaleDateString()}` : ""}
                  </span>
                  {frac >= 1 && <span className="text-ok">Done</span>}
                  {late && <span className="text-[#e08a8a]">Past the date</span>}
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-[var(--ae-slot)]">
                  <span className={`block h-full ${frac >= 1 ? "bg-[var(--color-ok,#6fbf73)]" : "bg-[var(--color-brass-3)]"}`} style={{ width: `${frac * 100}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
