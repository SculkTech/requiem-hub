export function StatusBar({ items }: { items: string[] }) {
  return (
    <footer className="pixel relative z-10 flex h-6 shrink-0 items-center gap-4 border-t-2 border-ink bg-panel px-3 text-[10px] text-steel-3">
      {items.map((s, i) => (
        <span key={i} className="flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 bg-steel-2" />
          {s}
        </span>
      ))}
      <span className="ml-auto">No telemetry</span>
    </footer>
  );
}
