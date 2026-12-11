"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useSearchParams } from "next/navigation";
import { cn } from "cn";
import { Reveal } from "@/features/overview/components/reveal";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { countByTab, matchesTab } from "../format";
import { useNow } from "@/lib/use-now";
import { useActivity } from "../hooks";
import { markActivitySeen } from "../store";
import type { ActivityJob, ActivityTab } from "../types";
import { ActivityEmpty, ActivityError, ActivitySkeleton } from "./activity-states";
import { JobDetailsDialog } from "./job-details-dialog";
import { JobRow } from "./job-row";
import { ScrollableTablist } from "@/components/ui/scrollable-tablist";

const PAGE_SIZE = 10;

const TABS: { id: ActivityTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "running", label: "Running" },
  { id: "failed", label: "Failed" },
  { id: "completed", label: "Completed" },
];

const COLUMNS: { label: string; align?: "center" | "right" }[] = [
  // Started, Duration and Retries live in "View details" so the table stays easy to scan.
  // The four data columns are exactly the same width; the last one only holds the "..." menu.
  { label: "Task" },
  { label: "Related lead" },
  { label: "Agent" },
  { label: "Status" },
  { label: "", align: "right" },
];

export function ActivityPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { state, reload, busy, retry, cancel, remove } = useActivity();
  const now = useNow();
  const tabParam = TABS.find((t) => t.id === searchParams.get("tab"))?.id ?? "all";
  const [tab, setTab] = useState<ActivityTab>(tabParam);
  const [syncedTabParam, setSyncedTabParam] = useState<ActivityTab>(tabParam);
  const [page, setPage] = useState(0);
  // /activity?tab=running (top-bar search) switches the tab, also when the page is already open.
  if (syncedTabParam !== tabParam) { setSyncedTabParam(tabParam); setTab(tabParam); setPage(0); }
  const [viewed, setViewed] = useState<ActivityJob | null>(null);
  const [viewOpen, setViewOpen] = useState(false);

  const jobs = useMemo(() => (state.status === "success" ? state.jobs : []), [state]);
  const counts = useMemo(() => countByTab(jobs), [jobs]);
  const filtered = useMemo(() => jobs.filter((j) => matchesTab(j, tab)), [jobs, tab]);

  // being on this page means the sidebar "new activity" counter is cleared, also for tasks that arrive while it is open
  useEffect(() => {
    if (state.status === "success") markActivitySeen();
  }, [state]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const from = filtered.length === 0 ? 0 : current * PAGE_SIZE + 1;
  const to = current * PAGE_SIZE + rows.length;

  const pick = (next: ActivityTab) => {
    setTab(next);
    setPage(0);
  };

  // the dialog shows the latest copy of the job (e.g. after a retry), not the snapshot from when it was opened
  const viewedJob = viewed ? (jobs.find((j) => j.id === viewed.id) ?? viewed) : null;

  return (
    <main className="mx-auto w-full max-w-[1280px] p-4 sm:p-6 lg:p-8">
      {state.status === "loading" && <ActivitySkeleton />}
      {state.status === "error" && <ActivityError message={state.message} onRetry={reload} />}

      {state.status === "success" && (
        <div className="flex w-full flex-col gap-6">
          <Reveal>
            <header>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">Activity</h1>
              <p className="mt-1 text-sm text-muted-foreground">Track what your workspace is doing, from lead research and email drafting to LinkedIn syncing. Review results, retry failed tasks, and open related leads from one place.</p>
            </header>
          </Reveal>

          <Reveal delay={80} className="flex flex-col gap-6">
            <ScrollableTablist role="tablist" aria-label="Filter activity" className="flex h-10 items-center gap-1 overflow-x-auto border-b border-border whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {TABS.map(({ id, label }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    id={`activity-tab-${id}`}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    aria-controls="activity-panel"
                    onClick={() => pick(id)}
                    className={cn(
                      "-mb-px flex h-full shrink-0 cursor-pointer items-center border-b-2 px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                      active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    {label} <span className="ml-1 tabular-nums">({counts[id]})</span>
                  </button>
                );
              })}
            </ScrollableTablist>

            <section id="activity-panel" role="tabpanel" aria-labelledby={`activity-tab-${tab}`} className="overflow-hidden rounded-xl border border-border bg-card transition-all duration-200 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5">
              {filtered.length === 0 ? (
                <ActivityEmpty tab={tab} />
              ) : (
                <>
                  <Table className="w-full table-fixed">
                    <colgroup>
                      {/* phones show Task, Status and the menu only (Lead and Agent move under the task title) */}
                      <col className="md:w-[36%]" />
                      <col className="hidden md:table-column md:w-[calc((64%-48px)/3)]" />
                      <col className="hidden md:table-column md:w-[calc((64%-48px)/3)]" />
                      <col className="w-28 md:w-[calc((64%-48px)/3)]" />
                      <col className="w-12" />
                    </colgroup>
                    <TableHeader className="bg-muted/60">
                      <TableRow className="h-11 border-border hover:bg-transparent">
                        {COLUMNS.map((c, i) => (
                          <TableHead
                            key={i}
                            className={cn(
                              "px-4 text-xs font-semibold tracking-wider text-muted-foreground uppercase",
                              c.align === "center" && "text-center",
                              c.align === "right" && "text-right",
                              (i === 1 || i === 2) && "hidden md:table-cell",
                            )}
                          >
                            {c.label || <span className="sr-only">Actions</span>}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((job) => (
                        <JobRow
                          key={job.id}
                          job={job}
                          now={now}
                          busy={busy.has(job.id)}
                          onRetry={retry}
                          onCancel={cancel}
                          onDelete={remove}
                          onView={(j) => {
                            setViewed(j);
                            setViewOpen(true);
                          }}
                          onOpenLead={(j) => j.lead.name && router.push(`/leads?search=${encodeURIComponent(j.lead.name)}`)}
                        />
                      ))}
                    </TableBody>
                  </Table>

                  <div className="flex h-14 items-center justify-between border-t border-border px-4">
                    <span className="text-xs text-muted-foreground" aria-live="polite">
                      Showing {from}-{to} of {filtered.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <PagerButton disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft className="size-3.5" />Previous</PagerButton>
                      <PagerButton disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}>Next<ChevronRight className="size-3.5" /></PagerButton>
                    </div>
                  </div>
                </>
              )}
            </section>
          </Reveal>
        </div>
      )}

      <JobDetailsDialog job={viewedJob} open={viewOpen} onOpenChange={setViewOpen} now={now} />
    </main>
  );
}

function PagerButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary px-3 text-xs font-medium text-muted-foreground outline-none transition-colors hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:text-muted-foreground"
    >
      {children}
    </button>
  );
}
