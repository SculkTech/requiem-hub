import type { SystemInfo } from "../lib/types";
import { MOCK_TOOLS } from "../lib/mock";
import { PageHeader, SmallButton } from "../components/Slab";

const KIND: Record<string, string> = { mod_manager: "Mod manager", launcher: "Launcher", game: "Game", utility: "Utility" };

export function ModsTools({ sys }: { sys: SystemInfo }) {
  const onLinux = sys.os === "linux";
  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader>Mods &amp; Tools</PageHeader>
      <p className="text-[12px] text-steel-3">Detection runs in step 2. It looks for each tool on your computer and lets you pin it or bind it to a game.</p>
      <div className="min-h-0 flex-1 overflow-y-auto pr-2">
        <table className="w-full border-separate border-spacing-y-[4px] text-[12px]">
          <thead className="pixel text-left text-[10px] text-steel-3">
            <tr>
              <th className="px-3 font-normal">Tool</th>
              <th className="font-normal">Type</th>
              <th className="font-normal">Linux</th>
              <th className="font-normal">Found</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {MOCK_TOOLS.map((t) => {
              const unsupported = onLinux && !t.os.linux;
              return (
                <tr key={t.id} className="bg-well">
                  <td className="px-3 py-2 text-bone">{t.name}</td>
                  <td className="text-steel-3">{KIND[t.kind]}</td>
                  <td className={t.os.linux ? "text-ok" : "text-steel-3"} title={t.os.linuxNote}>
                    {t.os.linux ? "Native" : t.os.linuxNote ?? "No"}
                  </td>
                  <td className="text-steel-3">{t.detected ? "Yes" : "Not checked"}</td>
                  <td className="w-28 py-1 pr-3">
                    <SmallButton className="w-full" disabled title={unsupported ? t.os.linuxNote : "Launching arrives in step 2"}>
                      Launch
                    </SmallButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
