import { openUrl } from "../lib/backend";
import { PageHeader, RowButton } from "../components/Slab";

const LINKS = [
  { label: "CurseForge", url: "https://www.curseforge.com/" },
  { label: "IsThereAnyDeal", url: "https://isthereanydeal.com/" },
  { label: "Open Discord", url: "discord://" },
];

export function Community() {
  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader>Community</PageHeader>
      <div className="flex w-80 flex-col gap-[6px]">
        {LINKS.map((l) => (
          <RowButton key={l.url} onClick={() => openUrl(l.url)}>
            {l.label}
          </RowButton>
        ))}
      </div>
      <p className="max-w-lg text-[12px] leading-relaxed text-steel-3">
        Requiem Hub is not affiliated with Valve, GOG, Overwolf/CurseForge, Discord, Mozilla or IsThereAnyDeal. Store names appear as plain text only.
      </p>
    </div>
  );
}
