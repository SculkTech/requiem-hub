/**
 * Steam's announced sales and fests. Valve publishes these dates ahead of time for
 * developers (partner.steamgames.com → Upcoming events); other stores don't announce
 * theirs, so only Steam is here. Copied 7 Dec 2026: update with each hub version.
 */
const EVENTS: { name: string; start: string; end: string; big?: boolean }[] = [
  { name: "Winter Sale", start: "2026-12-17", end: "2027-01-04", big: true },
  { name: "Desktop Companion Fest", start: "2027-01-14", end: "2027-01-18" },
  { name: "Shop Keeper Fest", start: "2027-01-25", end: "2027-02-01" },
  { name: "Sheep Fest", start: "2027-02-04", end: "2027-02-08" },
  { name: "Couch Co-Op Fest", start: "2027-02-08", end: "2027-02-15" },
  { name: "Rhythm Fest", start: "2027-03-08", end: "2027-03-15" },
  { name: "Spring Sale", start: "2027-03-18", end: "2027-03-25", big: true },
  { name: "Dinos vs. Robots Fest", start: "2027-03-29", end: "2027-04-05" },
  { name: "Racing Fest", start: "2027-04-12", end: "2027-04-19" },
  { name: "Witch Fest", start: "2027-04-22", end: "2027-04-26" },
  { name: "Fighting Fest", start: "2027-04-26", end: "2027-05-03" },
  { name: "Real-Time Strategy Fest", start: "2027-05-10", end: "2027-05-17" },
  { name: "Mountaineering Fest", start: "2027-05-31", end: "2027-06-03" },
  { name: "Next Fest (demos)", start: "2027-06-14", end: "2027-06-21" },
  { name: "Summer Sale", start: "2027-06-24", end: "2027-07-08", big: true },
];

const day = (s: string) => new Date(`${s}T00:00:00`);

export function SaleCalendar({ onOpen }: { onOpen: (url: string) => void }) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const list = EVENTS.filter((e) => day(e.end) >= today);
  const fmt = (s: string) => day(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: day(s).getFullYear() !== now.getFullYear() ? "numeric" : undefined });
  const months = new Map<string, typeof list>();
  for (const e of list) {
    const k = day(e.start).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    months.set(k, [...(months.get(k) ?? []), e]);
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-2">
      {[...months].map(([month, events]) => (
        <section key={month} className="flex flex-col gap-1">
          <div className="side-label">{month}</div>
          <ul className="well divide-y divide-ink">
            {events.map((e) => {
              const live = day(e.start) <= today && today <= day(e.end);
              const days = Math.round((day(e.start).getTime() - today.getTime()) / 86400000);
              return (
                <li key={e.name + e.start} className="flex items-center gap-3 px-3 py-1.5 text-[12px]">
                  <span className={`min-w-0 flex-1 truncate ${e.big ? "text-brass-4" : "text-bone"}`}>
                    Steam {e.name}
                    {e.big && <span className="ml-2 text-[10px] text-steel-3">big sale</span>}
                  </span>
                  <span className="text-steel-3">
                    {fmt(e.start)} – {fmt(e.end)}
                  </span>
                  <span className={`w-24 text-right ${live ? "text-ok" : "text-steel-3"}`}>{live ? "On now" : days === 1 ? "Tomorrow" : `In ${days} days`}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-[11px] text-steel-3">
        Dates Valve has announced (the Autumn Sale isn&apos;t dated yet). Sales start at 10 AM Pacific.{" "}
        <button type="button" className="underline hover:text-bone" onClick={() => onOpen("https://store.steampowered.com/news/collection/sales")}>
          Steam&apos;s sale news
        </button>
      </p>
    </div>
  );
}
