"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OptionSelect } from "@/components/ui/option-select";
import { Reveal } from "@/features/overview/components/reveal";
import { TONES } from "@/features/settings/components/settings-ui";
import { useNow } from "@/lib/use-now";
import { DEFAULT_FILTERS, MAX_KEYWORDS, MAX_RESULTS, PAGE_SIZE } from "../constants";
import { accentAt, exportOpportunitiesCsv, sortOpportunities } from "../format";
import { useOpportunities, getCachedOpportunityFilters } from "../hooks";
import { fetchBusinessKeywords } from "../api";
import { businessKeywordsChanged } from "../storage";
import type { SearchFilters, SortKey } from "../types";
import { FilterPanel } from "./filter-panel";
import { OpportunityCard } from "./opportunity-card";
import { NoResults, OpportunitiesError, OpportunitiesIntro, OpportunitiesSkeleton, PartialBanner } from "./opportunity-states";

const SORT_OPTIONS = [
  { value: "relevance", label: "Sort: Highest match" },
  { value: "newest", label: "Sort: Newest first" },
  { value: "company", label: "Sort: Company name" },
];

export function OpportunitiesPage() {
  // "x minutes ago" labels only need minute precision. A stable value lets the memoised cards skip the 1-second clock ticks.
  const now = Math.floor(useNow() / 60_000) * 60_000;
  const { state, run, retry, busy, save, dismiss, restore, remove } = useOpportunities();
  const [filters, setFilters] = useState<SearchFilters>(() => getCachedOpportunityFilters() ?? DEFAULT_FILTERS);
  const [sort, setSort] = useState<SortKey>("relevance");
  /** keywords from the business saved in Onboarding / Settings → Business; they fill the filters and the suggestion chips */
  const [businessKeywords, setBusinessKeywords] = useState<string[]>([]);
  /** only this many cards are drawn; "Show more" adds PAGE_SIZE at a time */
  const [visible, setVisible] = useState(PAGE_SIZE);

  useEffect(() => {
    let live = true;
    fetchBusinessKeywords()
      .then(({ keywords }) => {
        if (!live) return;
        setBusinessKeywords(keywords);
        if (keywords.length === 0) return;
        // first visit, or the business changed in Settings: start from the business keywords. Otherwise keep the person's edits.
        setFilters((prev) => (businessKeywordsChanged(keywords) || prev.keywords.length === 0 ? { ...prev, keywords: keywords.slice(0, MAX_KEYWORDS) } : prev));
      })
      .catch(() => {
        /* keywords can still be typed by hand */
      });
    return () => {
      live = false;
    };
  }, []);

  const items = useMemo(() => (state.status === "success" ? sortOpportunities(state.items, sort) : []), [state, sort]);
  // dismissed cards stay visible (faded, with Restore) but do not count as "found"
  const active = items.filter((o) => o.status !== "dismissed").length;
  // the server keeps only the best 20; when more postings matched, say so
  const totalMatches = state.status === "success" ? state.totalMatches : undefined;
  const capped = totalMatches !== undefined && totalMatches > items.length;
  const shown = items.slice(0, visible);
  const remaining = items.length - shown.length;

  // a new search or a different sort order starts again from the first 10 (state adjusted while rendering, not in an effect)
  const pagingKey = `${state.status}|${sort}`;
  const [seenPagingKey, setSeenPagingKey] = useState(pagingKey);
  if (seenPagingKey !== pagingKey) {
    setSeenPagingKey(pagingKey);
    setVisible(PAGE_SIZE);
  }

  const reset = () => setFilters({ ...DEFAULT_FILTERS, keywords: businessKeywords.slice(0, 8) });
  const search = () => {
    // with no keyword every posting used to match, so clearing the keywords and searching listed everything again
    if (filters.keywords.length === 0) {
      toast.error("Add at least one keyword to search.");
      return;
    }
    void run(filters);
  };

  return (
    <main className="mx-auto w-full max-w-[1280px] p-4 sm:p-6 lg:p-8">
      <div className="flex w-full flex-col gap-5">
        <Reveal>
          <header className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">Find Opportunities</h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                <ShieldCheck className="size-3.5 text-primary" />
                Only public and permitted sources are used
              </span>
            </div>
            <p className="max-w-3xl text-sm text-muted-foreground">
              Discover client projects, hiring signals and intent data from job portals, company pages and public registries. Save the good ones to your Leads.
            </p>
          </header>
        </Reveal>

        <Reveal delay={80} className="flex flex-col items-start gap-5 lg:flex-row">
          <FilterPanel filters={filters} onChange={setFilters} onSearch={search} onReset={reset} searching={state.status === "loading"} suggestions={businessKeywords} />

          <section aria-live="polite" className="flex w-full min-w-0 flex-1 flex-col gap-3">
            {state.status === "idle" && <OpportunitiesIntro onLaunch={search} />}
            {state.status === "loading" && <OpportunitiesSkeleton />}
            {state.status === "error" && <OpportunitiesError message={state.message} onRetry={retry} />}

            {state.status === "success" && (
              <>
                {state.failures.length > 0 && <PartialBanner failures={state.failures} shown={state.items.length} onRetry={retry} />}

                {items.length === 0 ? (
                  <NoResults onReset={reset} />
                ) : (
                  <>
                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center">
                      <div className="flex items-center gap-3">
                        <span className="size-2 rounded-full bg-primary" aria-hidden />
                        <p className="text-sm font-semibold text-foreground">
                          {capped ? `Top ${items.length} of ${totalMatches} matching opportunities` : `Found ${active} ${active === 1 ? "matching opportunity" : "matching opportunities"}`}
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            {remaining > 0 ? `showing ${shown.length} of ${items.length} · ` : ""}best {MAX_RESULTS} per search · shared with your team
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <OptionSelect aria-label="Sort opportunities" value={sort} onValueChange={(v) => setSort(v as SortKey)} options={SORT_OPTIONS} className="w-40 text-xs sm:w-48" />
                        <Button variant="outline" size="lg" className={TONES.violet.btn} onClick={() => exportOpportunitiesCsv(items)}>
                          <Download />
                          Export
                        </Button>
                      </div>
                    </div>

                    <p className="px-1 text-xs text-muted-foreground">Automated outreach respects each site’s published contact rules. Nothing is sent from this page.</p>

                    <div className="flex flex-col gap-3">
                      {shown.map((o, i) => (
                        <OpportunityCard key={o.id} item={o} accent={accentAt(i)} now={now} busy={busy.has(o.id)} onSave={save} onDismiss={dismiss} onRestore={restore} onDelete={remove} />
                      ))}
                    </div>

                    {remaining > 0 && (
                      <div className="flex justify-center pt-1">
                        <Button variant="outline" size="lg" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                          <ChevronDown />
                          Show {Math.min(PAGE_SIZE, remaining)} more
                          <span className="text-xs font-normal text-muted-foreground">({remaining} left)</span>
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        </Reveal>
      </div>
    </main>
  );
}
