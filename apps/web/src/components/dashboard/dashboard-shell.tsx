"use client";

import { Suspense, useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { SetupReminder } from "./setup-reminder";

/** Fixed 240px sidebar + fixed 64px top bar. On < lg screens the sidebar becomes a drawer. */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);

  // While the mobile drawer is open the page behind it must not scroll, and Escape closes it.
  useEffect(() => {
    if (!navOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [navOpen]);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* useSearchParams (LinkedIn tabs) needs a Suspense boundary */}
      <Suspense fallback={null}>
        <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      </Suspense>

      <div className="lg:pl-60">
        <Topbar onMenuClick={() => setNavOpen(true)} />
        <div className="pt-16">{children}</div>
      </div>

      {/* toasts: top-right, under the top bar (see ui/sonner.tsx) */}
      <Toaster />

      {/* asks the person to finish onboarding if it isn't complete */}
      <SetupReminder />
    </div>
  );
}
