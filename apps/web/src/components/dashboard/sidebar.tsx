"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bot, ChevronsUpDown, LogOut, User } from "lucide-react";
import { cn } from "cn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logoutUser } from "@/features/auth/api";
import { can } from "@/lib/permissions";
import { useRole } from "@/lib/use-role";
import { useStoredUser } from "@/lib/use-stored-user";
import { useUnseenActivityCount, useRunningDiscoverCount } from "@/features/activity/store";
import { useNavCounts } from "@/features/overview/hooks";
import { NAV_SECTIONS, isNavActive, type NavBadgeTone, type NavItem } from "./nav-config";

/**
 * Solid pill colours taken from the theme (the fallbacks only matter if a variable is missing). Written as inline styles
 * rather than Tailwind classes so a pill can never end up grey. Text uses --primary-foreground, which is white in light
 * mode and dark in dark mode, matching how light / dark the theme colours themselves are in each mode.
 */
const pillColor: Record<NavBadgeTone, string> = {
  primary: "var(--primary, #818cf8)",
  warning: "var(--warning, #fbbf24)",
  violet: "var(--violet, #a78bfa)",
  info: "var(--info, #38bdf8)",
  pink: "var(--pink, #f472b6)",
  teal: "var(--teal, #2dd4bf)",
  destructive: "var(--destructive, #f87171)",
  success: "var(--success, #4ade80)",
};

function NavLink({
  item,
  active,
  count,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  count?: number;
  onNavigate: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center justify-between rounded-lg px-2 py-2 text-sm font-medium transition-all duration-200",
        // left accent bar: always shown when active, grows in on hover
        "before:absolute before:top-1/2 before:left-0 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-primary before:transition-all before:duration-200",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground before:h-5"
          : "text-muted-foreground before:h-0 hover:bg-muted hover:text-foreground hover:before:h-4 motion-safe:hover:translate-x-0.5",
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon
          className={cn(
            "size-[18px] shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110",
            !active && "group-hover:text-primary",
          )}
        />
        <span className="[overflow-wrap:anywhere]">{item.label}</span>
      </span>
      {item.badge && count ? (
        <span
          className="min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] leading-none font-bold tabular-nums shadow-sm"
          style={{ backgroundColor: pillColor[item.badge.tone], color: "var(--primary-foreground, #0b0f19)" }}
        >
          {count}
        </span>
      ) : null}
    </Link>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const tab = useSearchParams().get("tab");
  const router = useRouter();
  const counts = useNavCounts();
  // the Activity pill counts tasks that started since the Activity page was last opened (+1 for every search, draft, video...)
  const runningTasks = useUnseenActivityCount();
  const runningDiscoverTasks = useRunningDiscoverCount();
  // reactive: a photo or name saved in Settings appears here immediately
  const user = useStoredUser();
  // role is read after mount (localStorage) so the server render and the first client render match
  const role = useRole();

  const signOut = async () => {
    await logoutUser();
    router.replace("/login");
  };

  return (
    <>
      {/* mobile backdrop */}
      <div
        aria-hidden
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-40 bg-black/60 transition-opacity lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[min(15rem,85vw)] flex-col justify-between lg:w-60 border-r border-sidebar-border bg-sidebar transition-transform duration-200 select-none lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* brand */}
          <Link
            href="/overview"
            onClick={onClose}
            className="group flex items-center gap-2 border-b border-sidebar-border px-4 py-4 transition-colors hover:bg-muted/60"
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Bot className="size-[18px]" />
            </div>
            <span className="[overflow-wrap:anywhere] text-base font-semibold leading-tight text-foreground">
              AI Sales Agent
            </span>
          </Link>

          {/* navigation */}
          <nav aria-label="Main" className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-2 py-3">
            {NAV_SECTIONS.map((section, i) => (
              <div key={section.title ?? i} className={cn(i > 0 && "pt-1")}>
                {section.title && (
                  <div className="mb-1 px-2 text-[11px] font-semibold tracking-wider text-muted-foreground/80 uppercase">
                    {section.title}
                  </div>
                )}
                <div className="space-y-0.5">
                  {section.items.filter((item) => !item.adminOnly || (role !== null && can.connectIntegrations(role))).map((item) => (
                    <NavLink
                      key={item.href}
                      item={item}
                      active={isNavActive(item, pathname, tab)}
                      count={item.badge ? (item.badge.key === "activity" ? runningTasks : item.badge.key === "opportunities" ? (runningDiscoverTasks || (counts?.opportunities ?? 0)) : counts?.[item.badge.key]) : undefined}
                      onNavigate={onClose}
                    />
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* footer: user */}
        <div className="flex shrink-0 flex-col gap-2 border-t border-sidebar-border bg-sidebar p-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="group flex w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-card p-1.5 text-left transition-all duration-200 outline-none hover:border-primary/40 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="relative">
                {user?.avatar || user?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={(user.avatar || user.avatarUrl) ?? undefined}
                    alt={user?.name ?? "Account"}
                    className="size-8 rounded-full object-cover border border-border"
                  />
                ) : (
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {user?.name ? user.name.slice(0, 2).toUpperCase() : <User className="size-[18px]" />}
                  </span>
                )}
                <span className="absolute right-0 bottom-0 size-2 rounded-full bg-success ring-2 ring-sidebar" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="[overflow-wrap:anywhere] text-xs leading-tight font-semibold text-foreground">
                  {user?.name ?? "Your account"}
                </span>
                <span className="[overflow-wrap:anywhere] text-[11px] text-muted-foreground capitalize">
                  {user?.role?.toLowerCase() ?? "Member"}
                </span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-56">
              {/* Base UI's GroupLabel must live inside a Group, otherwise it throws when the menu opens */}
              <DropdownMenuGroup>
                <DropdownMenuLabel className="flex flex-col gap-0.5">
                  <span className="[overflow-wrap:anywhere] text-sm font-medium text-foreground">{user?.name}</span>
                  <span className="[overflow-wrap:anywhere] text-xs font-normal text-muted-foreground">
                    {user?.email}
                  </span>
                  {user?.organization?.name && (
                    <span className="[overflow-wrap:anywhere] text-xs font-normal text-muted-foreground">
                      {user.organization.name}
                    </span>
                  )}
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut}>
                <LogOut className="size-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}
