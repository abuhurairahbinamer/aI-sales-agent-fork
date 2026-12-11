"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bell, Building2, Megaphone, User, Users, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import { Reveal } from "@/features/overview/components/reveal";
import { can, type AppRole } from "@/lib/permissions";
import { useRole } from "@/lib/use-role";
import { HOVER_BUTTONS, ICON_POP, TAB_HOVER, TONES, type Tone } from "./settings-ui";
import type { SettingsTabId } from "../types";
import { BusinessTab } from "./business-tab";
import { NotificationsTab } from "./notifications-tab";
import { OutreachTab } from "./outreach-tab";
import { ProfileTab } from "./profile-tab";
import { TeamTab } from "./team-tab";
import { UsageTab } from "./usage-tab";
import { ScrollableTablist } from "@/components/ui/scrollable-tablist";

type TabDef = { id: SettingsTabId; label: string; icon: LucideIcon; tone: Tone; allow?: (r: AppRole) => boolean };

// Members see Profile, Team (read only), and Notifications & Usage. The usage panel remains Owner-only.
const TABS: TabDef[] = [
  { id: "profile", label: "Profile", icon: User, tone: "primary" },
  { id: "business", label: "Business", icon: Building2, tone: "success", allow: can.editWorkspaceSettings },
  { id: "team", label: "Team", icon: Users, tone: "info" },
  { id: "outreach", label: "Outreach Strategy", icon: Megaphone, tone: "warning", allow: can.editWorkspaceSettings },
  { id: "notifications", label: "Notifications & Usage", icon: Bell, tone: "pink" },
];

const isTab = (v: string | null, tabs: TabDef[]): v is SettingsTabId => tabs.some((t) => t.id === v);

export function SettingsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const raw = params.get("tab");
  // read after mount: the role comes from localStorage, which the server render can't see
  const role = useRole();
  const visibleTabs = TABS.filter((t) => !t.allow || (role !== null && t.allow(role)));
  // Keep old bookmarks that opened the former Usage tab working after the tabs were combined.
  const requestedTab = raw === "usage" ? "notifications" : raw;
  const tab: SettingsTabId = isTab(requestedTab, visibleTabs) ? requestedTab : "profile";

  const go = (id: SettingsTabId) => router.replace(id === "profile" ? pathname : `${pathname}?tab=${id}`, { scroll: false });

  return (
    <main className={cn("mx-auto flex w-full max-w-[1280px] flex-col gap-6 p-4 sm:p-6 lg:p-8", HOVER_BUTTONS)}>
      <Reveal>
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage your personal account, company profile, and outreach parameters.
          </p>
        </header>
      </Reveal>

      <div>
        <ScrollableTablist role="tablist" aria-label="Settings sections" className="flex w-full items-center gap-1 overflow-x-auto overflow-y-hidden border-b border-border whitespace-nowrap [scrollbar-width:none] sm:gap-2 [&::-webkit-scrollbar]:hidden">
          {visibleTabs.map(({ id, label, icon: Icon, tone }) => {
            const active = tab === id;
            const tabLabel = id === "notifications" && role !== "OWNER" ? "Notifications" : label;
            return (
              <button
                key={id}
                id={`tab-${id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${id}`}
                onClick={() => go(id)}
                className={cn(
                  "group -mb-px flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-primary font-semibold text-primary" : "border-transparent font-medium text-muted-foreground hover:text-foreground", !active && TAB_HOVER,
                )}
              >
                <Icon className={cn("size-4", ICON_POP, TONES[tone].text)} />
                {tabLabel}
              </button>
            );
          })}
        </ScrollableTablist>
      </div>

      <Reveal key={tab}>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "profile" && <ProfileTab />}
          {tab === "business" && <BusinessTab />}
          {tab === "team" && <TeamTab />}
          {tab === "outreach" && <OutreachTab />}
          {tab === "notifications" && (
            <div className="flex flex-col gap-6">
              <NotificationsTab />
              {role === "OWNER" && <UsageTab onOpenOutreach={() => go("outreach")} />}
            </div>
          )}
        </div>
      </Reveal>
    </main>
  );
}
