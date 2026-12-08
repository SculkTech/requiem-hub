import { useState } from "react";
import { SmallButton } from "../components/Slab";
import { WebPanelView } from "../components/WebPanelView";

const PAGES = [
  { id: "friends", label: "Steam Friends", url: "https://steamcommunity.com/chat" },
  { id: "steamcommunity", label: "Steam Community", url: "https://steamcommunity.com/" },
  { id: "curseforge", label: "CurseForge", url: "https://www.curseforge.com/" },
  { id: "modrinth", label: "Modrinth", url: "https://modrinth.com/" },
  { id: "itad", label: "IsThereAnyDeal", url: "https://isthereanydeal.com/" },
] as const;

/**
 * COMMUNITY: Steam's own friends list and chat (sign in once with your Steam account),
 * plus community sites, all inside the hub. Discord lives in its own side panel.
 */
export function Community(props: { suspended: boolean; onError: (m: string) => void; onDiscord?: () => void }) {
  const [page, setPage] = useState<(typeof PAGES)[number]>(PAGES[0]);
  const [pending, setPending] = useState<string | null>(null);
  const go = (p: (typeof PAGES)[number]) => {
    setPage(p);
    setPending(p.url);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-[8px] px-5 pt-4 pb-3">
        <span className="pixel mr-3 text-[12px] text-brass-4">Community</span>
        {PAGES.map((p) => (
          <SmallButton key={p.id} className="px-4" selected={page.id === p.id} onClick={() => go(p)}>
            {p.label}
          </SmallButton>
        ))}
        {props.onDiscord && (
          <SmallButton className="ml-auto px-4" onClick={props.onDiscord} title="Open the Discord side panel">
            Discord
          </SmallButton>
        )}
      </div>
      <div className="screen-in flex min-h-0 flex-1 flex-col">
        <WebPanelView
          name="community"
          home={PAGES[0].url}
          suspended={props.suspended}
          onError={props.onError}
          pendingUrl={pending}
          onPendingDone={() => setPending(null)}
        />
      </div>
    </div>
  );
}
