"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";

/** Only the first scrolling tab bar of a visit gets the small "peek" animation, so it never repeats on every page. */
let peeked = false;

/**
 * A horizontally scrolling tab row that tells phone users there are more tabs.
 * On phones (below the `md` breakpoint) a round arrow button appears on whichever side still has hidden tabs; tapping it scrolls that way,
 * and the first time a row overflows it slides a little to show it can be swiped. From `md` up nothing extra is shown, so the web layout is unchanged.
 * Pass the usual tablist props (role, aria-label, className); `wrapperClassName` styles the outer box.
 */
export function ScrollableTablist({ className, wrapperClassName, children, ...props }: React.ComponentProps<"div"> & { wrapperClassName?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMore((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
      if (left) setTouched(true);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    Array.from(el.children).forEach((child) => observer.observe(child));

    // One gentle nudge on phones so the row is seen to move; skipped when the person prefers reduced motion.
    let back: number | undefined;
    let start: number | undefined;
    const canNudge = !peeked && window.matchMedia("(max-width: 767px)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (canNudge) {
      start = window.setTimeout(() => {
        if (el.scrollWidth <= el.clientWidth + 4 || el.scrollLeft > 0) return;
        peeked = true;
        el.scrollTo({ left: 56, behavior: "smooth" });
        back = window.setTimeout(() => el.scrollTo({ left: 0, behavior: "smooth" }), 650);
      }, 700);
    }
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
      window.clearTimeout(start);
      window.clearTimeout(back);
    };
  }, []);

  const scrollBy = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * Math.max(120, (ref.current.clientWidth ?? 0) * 0.6), behavior: "smooth" });
  const chip = "absolute top-1/2 z-10 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground shadow-md outline-none md:hidden";

  return (
    <div className={cn("relative", wrapperClassName)}>
      <div ref={ref} className={className} {...props}>
        {children}
      </div>
      {more.left && (
        <button type="button" aria-hidden tabIndex={-1} onClick={() => scrollBy(-1)} className={cn(chip, "left-0")}>
          <ChevronLeft className="size-4" />
        </button>
      )}
      {more.right && (
        <button type="button" aria-hidden tabIndex={-1} onClick={() => scrollBy(1)} className={cn(chip, "right-0", !touched && "motion-safe:animate-pulse")}>
          <ChevronRight className="size-4" />
        </button>
      )}
    </div>
  );
}
