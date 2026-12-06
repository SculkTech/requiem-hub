import type { ToolInfo } from "../lib/types";
import { errorText, toolBrowse, toolLaunch, toolSet } from "../lib/backend";
import { PageHeader, SmallButton } from "../components/Slab";

const KIND: Record<string, string> = { mod_manager: "Mod manager", launcher: "Launcher", game: "Game", utility: "Utility" };
const VIA: Record<string, string> = { registry: "Installed apps", desktop: "App menu", flatpak: "Flatpak", path: "Found on disk", user: "You picked it" };

export function ModsTools(props: { tools: ToolInfo[]; loading: boolean; onTools: (t: ToolInfo[]) => void; onRefresh: () => void; onError: (m: string) => void }) {
  const act = (p: Promise<ToolInfo[] | void>) =>
    p.then((t) => t && props.onTools(t)).catch((e) => props.onError(errorText(e)));

  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader right={<SmallButton className="w-32" onClick={props.onRefresh} disabled={props.loading}>{props.loading ? "Looking" : "Look again"}</SmallButton>}>
        Mods &amp; Tools
      </PageHeader>
      <p className="text-[12px] text-steel-3">
        The hub looks for each tool on your computer. If one isn't found, use Browse to point at its program. Pin a tool to put it on the Library quick bar.
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto pr-2">
        <table className="w-full border-separate border-spacing-y-[4px] text-[12px]">
          <thead className="pixel text-left text-[10px] text-steel-3">
            <tr>
              <th className="px-3 font-normal">Tool</th>
              <th className="font-normal">Found</th>
              <th className="font-normal">Pin</th>
              <th />
            </tr>
          </thead>
          <tbody className="stagger">
            {props.tools.map((t) => (
              <tr key={t.id} className={`bg-well ${t.supportedHere || t.detected ? "" : "opacity-60"}`}>
                <td className="px-3 py-2">
                  <div className="text-bone">{t.name}</div>
                  <div className="text-[11px] text-steel-3">
                    {KIND[t.kind]}
                    {!t.supportedHere && t.os.linuxNote ? ` · ${t.os.linuxNote}` : ""}
                  </div>
                </td>
                <td className="max-w-[320px]">
                  {t.detected ? (
                    <div>
                      <span className="text-ok">{VIA[t.detectedVia ?? ""] ?? "Yes"}</span>
                      <div className="truncate font-mono text-[10px] text-steel-3" title={t.location ?? ""}>{t.location}</div>
                    </div>
                  ) : (
                    <span className="text-steel-3">Not found</span>
                  )}
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Pin ${t.name}`}
                    checked={t.pinned}
                    onChange={(e) => act(toolSet(t.id, { pinned: e.target.checked }))}
                    className="accent-[var(--color-brass-3)]"
                  />
                </td>
                <td className="py-1 pr-3">
                  <div className="flex justify-end gap-[8px]">
                    {t.detectedVia === "user" && (
                      <SmallButton className="w-20" onClick={() => act(toolSet(t.id, { clearPath: true }))} title="Forget the program you picked">Reset</SmallButton>
                    )}
                    <SmallButton className="w-24" onClick={() => act(toolBrowse(t.id))}>Browse</SmallButton>
                    <SmallButton className="w-24" disabled={!t.detected} title={t.detected ? undefined : "Not found yet"} onClick={() => act(toolLaunch(t.id))}>
                      Launch
                    </SmallButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
