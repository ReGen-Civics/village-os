/**
 * THE BOX AT THE TOP OF THE SHEET: "Find anything on your sheet or in settings" (B+, the lead's pick, 8 Dec 2026).
 *
 * A combobox over the index in sheetSearch.ts. Typing narrows it, the arrow keys move through what it found, Enter
 * goes, Escape clears. "/" from anywhere on the page puts the focus here, and so do Ctrl K and Cmd K while the
 * profile is open: the same keys open the site's search on every other page, and the profile keeps them for its own
 * box the way Admin keeps them for the admin search. The site's search is one row away at the foot of the results,
 * so nothing it could find is lost.
 *
 * The keys are heard on `window` in the capture phase, ahead of the site search's own listener on `document`, and a
 * key taken here is `preventDefault`ed, which that listener already respects (FindAnything.tsx).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { Search } from "lucide-react";
import { openFindAnything, useFindAnythingReady } from "@/components/search/findAnythingDoor";
import MicInput from "@/components/form/MicInput";
import { useTokenNameLower } from "@/hooks/useTokenNames";
import { SHEET_SEARCH_HINTS, findOnSheet, type SheetHit } from "./sheetIndex";

/** True when a key press is going into something that takes text, where "/" is a letter and not a door. */
const typingInto = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// i18n-ok: a keyboard shortcut, printed the way the keyboard prints it in every language
const SHORTCUT = "Ctrl K";

/** `children` are the doors that stand beside the box. The hints run under both, so a phone has the room to say them whole. */
export default function SheetSearch({ children }: { children?: ReactNode }) {
  const { t, i18n } = useLingui();
  const [, navigate] = useLocation();
  const id = useId();
  const field = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const siteSearch = useFindAnythingReady();
  // The village names its own recognition token, so its name is a word for the treasury and the first hint.
  const token = useTokenNameLower().trim();
  const hits: SheetHit[] = findOnSheet(query, i18n, 8, token ? { treasury: token } : {});
  const hints = [...(token ? [token] : []), ...SHEET_SEARCH_HINTS.map((h) => i18n._(h))];
  // The site's search is the last row whenever there is a query, so a miss here is never a dead end.
  const rows = hits.length + (query.trim() && siteSearch ? 1 : 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !typingInto(e.target);
      const ctrlK = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
      if (!slash && !ctrlK) return;
      // A key pressed inside a dialog belongs to the dialog.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      e.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const go = (row: number) => {
    const hit = hits[row];
    setOpen(false);
    if (!hit) {
      if (row === hits.length && siteSearch) openFindAnything();
      return;
    }
    setQuery("");
    if (hit.entry.kind === "settings") {
      navigate(hit.entry.href);
      return;
    }
    // A place on this page: the address takes its anchor and the tabs open the place it lives on (ProfileTabs).
    const anchor = hit.entry.href.slice(hit.entry.href.indexOf("#"));
    if (window.location.hash === anchor) window.dispatchEvent(new HashChangeEvent("hashchange"));
    else window.location.hash = anchor;
  };

  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-opt-${i}`;
  const shown = open && query.trim().length > 0;

  return (
    <div data-sheet-search="">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="relative min-w-0 flex-1">
          <label htmlFor={`${id}-field`} className="sr-only">
            {t({ message: "Find anything on your sheet or in settings", context: "sheet search: the box's name, read aloud" })}
          </label>
          <div className="flex min-h-12 items-center gap-3 rounded-xl border border-dash-edge bg-card/70 px-4 focus-within:border-dash-gold focus-within:ring-2 focus-within:ring-ring/40">
            <Search className="h-5 w-5 shrink-0 text-dash-gold-lit" aria-hidden="true" />
            <MicInput
              ref={field}
              id={`${id}-field`}
              type="search"
              role="combobox"
              aria-expanded={shown}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={shown && rows ? optionId(active) : undefined}
              autoComplete="off"
              value={query}
              placeholder={t({ message: "Find anything on your sheet or in settings", context: "sheet search: the box's placeholder" })}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => window.setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && rows) {
                  e.preventDefault();
                  setOpen(true);
                  setActive((a) => (a + 1) % rows);
                } else if (e.key === "ArrowUp" && rows) {
                  e.preventDefault();
                  setActive((a) => (a - 1 + rows) % rows);
                } else if (e.key === "Enter" && shown && rows) {
                  e.preventDefault();
                  go(active);
                } else if (e.key === "Escape") {
                  if (query) {
                    e.preventDefault();
                    setQuery("");
                  } else field.current?.blur();
                }
              }}
              frameClassName="min-w-0 flex-1"
              className="min-h-11 w-full min-w-0 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            <span className="hidden shrink-0 items-center gap-1.5 sm:inline-flex" aria-hidden="true">
              <kbd className="rounded-md border border-border px-1.5 text-xs leading-5 text-muted-foreground">/</kbd>
              <kbd className="rounded-md border border-border px-1.5 text-xs leading-5 text-muted-foreground">{SHORTCUT}</kbd>
            </span>
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label={t({ message: "What your search found", context: "sheet search: the results, read aloud" })}
            hidden={!shown}
            className="absolute inset-x-0 top-full z-40 mt-2 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-sm"
          >
            {hits.map((h, i) => (
              <li
                key={h.entry.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(i)}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-[15px] ${i === active ? "bg-muted text-foreground" : "text-card-foreground"}`}
              >
                <span className="min-w-0 truncate">{h.label}</span>
                <span className="shrink-0 text-xs uppercase tracking-widest text-muted-foreground">
                  {h.entry.kind === "settings"
                    ? t({ message: "Settings", context: "sheet search: a result that opens the settings page" })
                    : t({ message: "Your sheet", context: "sheet search: a result on the profile itself" })}
                </span>
              </li>
            ))}
            {query.trim() && siteSearch ? (
              <li
                id={optionId(hits.length)}
                role="option"
                aria-selected={active === hits.length}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(hits.length)}
                onMouseEnter={() => setActive(hits.length)}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-[15px] text-muted-foreground ${active === hits.length ? "bg-muted text-foreground" : ""}`}
              >
                {hits.length
                  ? t({ message: "Search the whole village", context: "sheet search: the last row, which opens the site's search" })
                  : t({ message: "Nothing on your sheet. Search the whole village", context: "sheet search: the last row when the sheet has no match" })}
              </li>
            ) : null}
          </ul>
        </div>
        {children}
      </div>

      <p className="m-0 mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
        <span className="shrink-0">{t({ message: "Try:", context: "sheet search: before the hints under the box" })}</span>
        {hints.map((word) => {
          return (
            <button
              key={word}
              type="button"
              onClick={() => {
                setQuery(word);
                setActive(0);
                setOpen(true);
                field.current?.focus();
              }}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center text-foreground underline decoration-dash-gold/50 underline-offset-4 hover:decoration-dash-gold"
            >
              {word}
            </button>
          );
        })}
      </p>
    </div>
  );
}
