/**
 * ONE GROUP OF THE APPROVALS DESK (the lead, 8 Dec 2026: option A, "one desk, folded by kind"), slice 2.
 *
 * A bar with the group's name and how many wait in it, which folds the section under it. The section stays mounted
 * while folded, so its own read still runs and its count stays true; folding only hides it. A section that draws
 * nothing (every section on the review page draws nothing when nothing waits, or when its reader may not open it)
 * takes its bar with it, so the desk never shows an empty group a person cannot use.
 *
 * A group with something waiting starts open; one whose count is known to be nothing starts folded.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Trans } from "@lingui/react/macro";
import { CHIP_SOFT } from "@/components/journey/look";

/** Elements that show something with no words of their own. */
const SHOWS = new Set(["IMG", "SVG", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "VIDEO", "CANVAS", "IFRAME"]);

/**
 * Whether `node` drew anything a person can see: a visible element with words of its own, or one that shows something
 * without words. A `hidden` element, and everything inside it, drew nothing.
 */
export function drewSomething(node: Element): boolean {
  for (const c of Array.from(node.children)) {
    if ((c as HTMLElement).hidden) continue;
    if (SHOWS.has(c.tagName.toUpperCase())) return true;
    if (Array.from(c.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "")) return true;
    if (drewSomething(c)) return true;
  }
  return false;
}

export default function DeskGroup({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count: number | null;
  children: ReactNode;
}) {
  // Follows the count until a person folds or opens it: counts arrive after the first paint.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? (count === null || count > 0);
  const [empty, setEmpty] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const bodyId = `desk-${id}`;

  // Whether the section drew anything a person can see, watched as it reads: it may draw nothing at first and its cards
  // later. Judged by what was drawn, never by how many elements are there: a section that answers nothing inside a
  // wrapper (the witness anchor's div), or one hidden because the server refused its reader, drew nothing (Night QA 2).
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const check = () => setEmpty(!drewSomething(el));
    check();
    const watch = new MutationObserver(check);
    watch.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
    return () => watch.disconnect();
  }, []);

  return (
    <div
      className="scroll-mt-24 space-y-3"
      id={`group-${id}`}
      data-testid={`desk-group-${id}`}
      hidden={empty}
    >
      <h2 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          data-testid={`desk-toggle-${id}`}
          onClick={() => setChosen(!open)}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-2 text-left shadow-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight
            className={`size-5 shrink-0 text-muted-foreground motion-safe:transition-transform ${open ? "rotate-90" : ""}`}
            aria-hidden="true"
          />
          <span className="flex-1 font-display text-lg font-bold text-card-foreground">
            {title}
          </span>
          {count !== null && count > 0 ? (
            <span className={CHIP_SOFT} data-testid={`desk-count-${id}`}>
              {count}
            </span>
          ) : count === 0 ? (
            <span
              className="text-sm text-muted-foreground"
              data-testid={`desk-none-${id}`}
            >
              <Trans context="approvals desk: a group with nothing waiting">
                Nothing here now
              </Trans>
            </span>
          ) : null}
        </button>
      </h2>
      <div id={bodyId} ref={body} hidden={!open} className="space-y-6">
        {children}
      </div>
    </div>
  );
}
