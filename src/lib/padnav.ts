/**
 * Controller support for the whole hub (outside couch mode): the D-pad or left stick
 * moves focus to the nearest button in that direction, A presses it, B goes back
 * (like Esc), LB/RB switch screens, the right stick scrolls, Start opens couch mode.
 * Standard gamepad mapping. Only runs while a controller is plugged in.
 */
const A = 0;
const B = 1;
const LB = 4;
const RB = 5;
const START = 9;
const UP = 12;
const DOWN = 13;
const LEFT = 14;
const RIGHT = 15;
const FIRST_REPEAT = 380;
const REPEAT = 120;

type Dir = "up" | "down" | "left" | "right";
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"]), [role="button"]';

function visible(el: Element) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
  const s = getComputedStyle(el);
  return s.visibility !== "hidden" && s.display !== "none" && !el.closest("[inert], [aria-hidden='true']");
}

/** The focusable element nearest in a direction: mostly along it, a little off to the side. */
function next(from: Element | null, dir: Dir): HTMLElement | null {
  // Inside an open dialog, stay in it.
  const scope = document.querySelector<HTMLElement>('[role="dialog"]') ?? document.body;
  const all = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e !== from && visible(e));
  if (!from || from === document.body || !scope.contains(from)) return all[0] ?? null;
  const a = from.getBoundingClientRect();
  const [ax, ay] = [a.left + a.width / 2, a.top + a.height / 2];
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const e of all) {
    const b = e.getBoundingClientRect();
    const [bx, by] = [b.left + b.width / 2, b.top + b.height / 2];
    const along = dir === "up" ? ay - by : dir === "down" ? by - ay : dir === "left" ? ax - bx : bx - ax;
    if (along <= 2) continue;
    const side = dir === "up" || dir === "down" ? Math.abs(bx - ax) : Math.abs(by - ay);
    const score = along + side * 2.5;
    if (score < bestScore) [best, bestScore] = [e, score];
  }
  return best;
}

function scrollParent(el: Element | null): HTMLElement | null {
  for (let e = el?.parentElement ?? null; e; e = e.parentElement) {
    const s = getComputedStyle(e);
    if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight) return e;
  }
  return document.querySelector<HTMLElement>("main .overflow-y-auto");
}

export function startPadNav(opts: { onStart: () => void; onTab: (delta: number) => void; paused: () => boolean }) {
  let raf = 0;
  const held = new Map<number, number>(); // button -> next repeat time
  let first = true; // ignore buttons already held when this starts
  const press = (b: number, on: boolean, now: number, repeat: boolean) => {
    if (!on) return void held.delete(b);
    const due = held.get(b);
    if (due === undefined) {
      held.set(b, now + FIRST_REPEAT);
      return !first;
    }
    if (repeat && now >= due) {
      held.set(b, now + REPEAT);
      return true;
    }
    return false;
  };
  const move = (dir: Dir) => {
    document.documentElement.classList.add("pad-nav");
    const el = next(document.activeElement, dir);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };
  const tick = (now: number) => {
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected);
    if (!pad) return void (raf = 0);
    raf = requestAnimationFrame(tick);
    if (!document.hasFocus() || opts.paused()) {
      first = true;
      held.clear();
      return;
    }
    const btn = (i: number) => !!pad.buttons[i]?.pressed;
    const [lx, ly, , ry] = [pad.axes[0] ?? 0, pad.axes[1] ?? 0, pad.axes[2] ?? 0, pad.axes[3] ?? 0];
    const dirs: [number, Dir, boolean][] = [
      [UP, "up", btn(UP) || ly < -0.6],
      [DOWN, "down", btn(DOWN) || ly > 0.6],
      [LEFT, "left", btn(LEFT) || lx < -0.6],
      [RIGHT, "right", btn(RIGHT) || lx > 0.6],
    ];
    for (const [b, d, on] of dirs) if (press(b, on, now, true)) move(d);
    if (press(A, btn(A), now, false)) {
      const el = document.activeElement as HTMLElement | null;
      if (el && el !== document.body) {
        document.documentElement.classList.add("pad-nav");
        if (el instanceof HTMLSelectElement) el.showPicker?.();
        else el.click();
      } else move("down");
    }
    if (press(B, btn(B), now, false)) {
      const el = document.activeElement ?? document.body;
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    }
    if (press(LB, btn(LB), now, false)) opts.onTab(-1);
    if (press(RB, btn(RB), now, false)) opts.onTab(1);
    if (press(START, btn(START), now, false)) opts.onStart();
    if (Math.abs(ry) > 0.25) scrollParent(document.activeElement)?.scrollBy({ top: ry * 18 });
    first = false;
  };
  const begin = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  // Mouse use hides the controller focus ring again.
  const mouse = () => document.documentElement.classList.remove("pad-nav");
  window.addEventListener("gamepadconnected", begin);
  window.addEventListener("mousedown", mouse);
  if ([...(navigator.getGamepads?.() ?? [])].some((p) => p?.connected)) begin();
  return () => {
    window.removeEventListener("gamepadconnected", begin);
    window.removeEventListener("mousedown", mouse);
    cancelAnimationFrame(raf);
  };
}
