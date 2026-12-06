import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";

/** Every action waits 70 ms after the click so the press reads (Requiem rule). */
function usePress(onClick?: () => void) {
  const [pressed, setPressed] = useState(false);
  const handle = () => {
    if (!onClick) return;
    setPressed(true);
    window.setTimeout(() => {
      setPressed(false);
      onClick();
    }, 70);
  };
  return { pressed, handle };
}

type Common = { onClick?: () => void; disabled?: boolean; title?: string; className?: string };

/** The one brass main action on a screen (PLAY, DONE, FINISH). */
export function PlayButton({ children, ...p }: Common & { children: ReactNode }) {
  const { pressed, handle } = usePress(p.onClick);
  return (
    <button type="button" className={`slab slab-play ${pressed ? "pressed" : ""} ${p.className ?? ""}`} disabled={p.disabled} title={p.title} onClick={handle}>
      <div className="win" />
      <span>{children}</span>
    </button>
  );
}

/** Main destination: label left, brass process arrow fills on hover. */
export function RowButton({ children, selected, arrow = true, ...p }: Common & { children: ReactNode; selected?: boolean; arrow?: boolean }) {
  const { pressed, handle } = usePress(p.onClick);
  return (
    <button
      type="button"
      aria-current={selected ? "page" : undefined}
      className={`slab slab-row ${selected ? "selected" : ""} ${pressed ? "pressed" : ""} ${p.className ?? ""}`}
      disabled={p.disabled}
      title={p.title}
      onClick={handle}
    >
      <span className="relative">{children}</span>
      {arrow && !selected && <i className="slab-arrow" />}
    </button>
  );
}

type DropProps = Pick<ButtonHTMLAttributes<HTMLButtonElement>, "onDragOver" | "onDragLeave" | "onDrop">;

/** Secondary action, centred label. Use two side by side for a Pair. */
export function SmallButton({ children, selected, onDragOver, onDragLeave, onDrop, ...p }: Common & DropProps & { children: ReactNode; selected?: boolean }) {
  const { pressed, handle } = usePress(p.onClick);
  return (
    <button
      type="button"
      className={`slab slab-small ${selected ? "selected" : ""} ${pressed ? "pressed" : ""} ${p.className ?? ""}`}
      disabled={p.disabled}
      title={p.title}
      onClick={handle}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <span className="relative">{children}</span>
    </button>
  );
}

/** Page header: brass-4 caps on a face slab with a lit tab. */
export function PageHeader({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <div className="slab slab-row selected pointer-events-none flex-1" style={{ cursor: "default" }}>
        <span className="relative">{children}</span>
      </div>
      {right}
    </div>
  );
}

export function Toggle({ label, checked, onChange, disabled, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) {
  return (
    <label className={`flex items-start gap-3 py-1.5 ${disabled ? "opacity-50" : "cursor-pointer"}`} title={hint}>
      <span className="well mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center" style={checked ? { outline: "2px solid var(--color-tab)" } : undefined}>
        {checked && <span className="block h-2 w-2 bg-brass-3" />}
      </span>
      <input type="checkbox" className="sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="text-bone">{label}</span>
        {hint && <span className="block text-xs text-steel-3">{hint}</span>}
      </span>
    </label>
  );
}
