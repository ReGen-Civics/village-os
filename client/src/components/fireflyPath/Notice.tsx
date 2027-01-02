/**
 * A FULL-PAGE NOTICE on the application form ("Not open right now", the confirm link's answers), and the reader's
 * wish for stillness. Kept apart from ./Thresholds.tsx, the after-send and confirm-link screens, so the form's first
 * view carries these two and leaves the screens a visitor only meets after sending to load when they are needed
 * (scripts/route-first-view.json holds /propose-a-role to its budget).
 */
import { useEffect, useRef } from "react";

export function prefersStill(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section aria-live="polite" className="rounded-2xl border border-border bg-card p-8 shadow-sm">
      <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold text-card-foreground outline-none">
        {title}
      </h1>
      <div className="mt-3 text-muted-foreground">{children}</div>
    </section>
  );
}
