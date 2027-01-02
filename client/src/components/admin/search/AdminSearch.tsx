/**
 * ADMIN SEARCH: one search bar at the top of every Admin page (Admin
 * evolution, PR 3). The lead's words: "I should be able to search for 'mail
 * settings' and then find the send me a test button."
 *
 * Opened by its field in the header, by "/" (outside a text field), by
 * Ctrl K / Cmd K, or by a door elsewhere on the page (FindDoor below: the
 * garden's thumb bar on a phone). Ctrl / stays with the guide (AdminHelperHost).
 * On a touch screen the list opens without the keyboard over it: a press on the
 * field brings the keyboard.
 *
 *   before typing   recent places on this device, then EVERY PAGE this person may open, grouped by its place in the
 *                   garden (or by the menu's groups outside it), so a page somebody knows is one press away. The arrows
 *                   follow the columns, Page Up and Page Down go place by place (gridMove.ts)
 *   typing          pages, controls, dials and steward pages, best first
 *                   (rankAdminSearch, shared/adminSearch.ts); under the best
 *                   page, the controls that live on it
 *   Enter           goes to the highlighted result's address. A control's
 *                   page opens with that control focused; a page that names
 *                   its first act (Mail settings: Send me a test) focuses it
 *   nothing found   the words stay, the areas stay one click away, and the
 *                   guide is offered with the same words
 *
 * SEARCHING NEVER ACTS. A result is an address. Pressing the button there is
 * the person's own, separate act. The index comes from
 * GET /api/admin/search-index, which asked the one gate, so a control this
 * person cannot use is never offered.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Search, X, ArrowRight } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { RosterPerson } from "@shared/findAdmin";
import { adminSearchHref, controlsOn, rankAdminSearch, type AdminSearchEntry } from "@shared/adminSearch";
import { API_BASE, authHeaders } from "../adminApi";
import type { NavGroup } from "../adminNavGroups";
import { usePlaceEntries, usePlaceGroups, type PlaceGroup } from "./placeIndex";
import { moveInGrid } from "./gridMove";
import "./findAll.css";
import { useCanEditWords } from "@/components/words/wordsSwitch";
import { goTo, isSearchShortcut, readRecent, rememberAt, rememberPlace, rosterEntries, searchEntries, type RecentPlace } from "./adminSearchModel";

/** Said on `window` by a door that opens the search from somewhere else on the page. */
const OPEN_EVENT = "admin-search:open";

/** A button that opens the search, for a spot its own field is not in: the garden's bar at the foot of a phone. */
export function FindDoor({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <button type="button" aria-haspopup="dialog" className={className} data-find-door="" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      {children}
    </button>
  );
}

/** Whether this screen is worked by touch, where a focused field raises a keyboard over half the list. */
const byTouch = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

type Row =
  | { type: "entry"; entry: AdminSearchEntry }
  | { type: "page"; page: PlaceGroup["pages"][number]; group: string }
  | { type: "recent"; place: RecentPlace }
  | { type: "guide" };

export default function AdminSearch({
  password,
  groups,
  onHelper,
  field = false,
}: {
  password: string;
  /**
   * Drawn as a whole field with its words at every width (the garden's side panel). Left out, it is the header's
   * button, which a phone draws as a lone magnifier: in the side panel on a phone that icon read as nothing at all.
   */
  field?: boolean;
  /** The menu this person sees, already filtered by the modules that are on. */
  groups: readonly NavGroup[];
  /** Opens the guide's panel. Absent, no guide row. */
  onHelper?: () => void;
}) {
  const { t } = useLingui();
  const kindWord: Record<AdminSearchEntry["kind"], string> = {
    page: t({ message: "Page", context: "admin search, kind of result" }),
    control: t({ message: "Button or field", context: "admin search, kind of result" }),
    dial: t({ message: "Dial", context: "admin search, kind of result" }),
    outside: t({ message: "Page", context: "admin search, kind of result" }),
    // An act lands on the page that holds its control (shared/adminActs.ts): the same words as a control.
    act: t({ message: "Button or field", context: "admin search, kind of result" }),
    // A place of the garden, or one of its pages.
    place: t({ message: "Page", context: "admin search, kind of result" }),
    person: t({ message: "Person", context: "admin search, kind of result" }),
  };
  const playersLine = t({ message: "On the Players page, in the Hall", context: "admin search, where a person from the roster opens" });
  const places = usePlaceEntries();
  const inGarden = usePlaceGroups();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [served, setServed] = useState<AdminSearchEntry[] | null>(null);
  const [recent, setRecent] = useState<RecentPlace[]>(() => readRecent());
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  // Where the focus goes back to: whatever opened the search, its own field when nothing else did.
  const from = useRef<HTMLElement | null>(null);
  const [touch, setTouch] = useState(false);
  const openNow = useCallback(() => {
    from.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    setTouch(byTouch());
    setActive(0);
    setOpen(true);
  }, []);
  useEffect(() => {
    window.addEventListener(OPEN_EVENT, openNow);
    return () => window.removeEventListener(OPEN_EVENT, openNow);
  }, [openNow]);
  // With no field focused, the dialog itself holds the focus, so Escape, Tab and a screen reader start inside it.
  useEffect(() => {
    if (open && touch) dialog.current?.focus();
  }, [open, touch]);
  const listId = useId();

  // The keys that open it, anywhere in Admin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (open || !isSearchShortcut(e)) return;
      e.preventDefault();
      openNow();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, openNow]);

  // The index, fetched the first time search opens. A failure leaves the pages.
  useEffect(() => {
    if (!open || served) return;
    const ctrl = new AbortController();
    fetch(`${API_BASE}/admin/search-index`, { headers: authHeaders(password), signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { entries: [] }))
      .then((d) => setServed(Array.isArray(d?.entries) ? d.entries : []))
      .catch(() => {
        if (!ctrl.signal.aborted) setServed([]);
      });
    return () => ctrl.abort();
  }, [open, served, password]);

  // The roster, read from the Players page's own route the first time search opens. Its own door answers: a failure or a
  // refusal leaves no people, and the rest of search stands.
  const [roster, setRoster] = useState<RosterPerson[] | null>(null);
  useEffect(() => {
    if (!open || roster) return;
    const ctrl = new AbortController();
    fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password), signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: unknown) => {
        const list = Array.isArray(rows) ? (rows as Array<Partial<RosterPerson> | null>) : [];
        setRoster(
          list
            .filter((p): p is Partial<RosterPerson> & { id: string } => !!p && (typeof p.id === "string" || typeof p.id === "number"))
            .map((p) => ({ id: String(p.id), name: String(p.name ?? ""), email: typeof p.email === "string" ? p.email : null, handle: typeof p.handle === "string" ? p.handle : null })),
        );
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setRoster([]);
      });
    return () => ctrl.abort();
  }, [open, roster, password]);

  useEffect(() => {
    if (open) setRecent(readRecent());
  }, [open]);

  const people = useMemo(() => rosterEntries(roster ?? [], playersLine), [roster, playersLine]);
  // Edit words, for an admin who may edit words: an address like every result (searching never acts). It is this page's
  // own address with `?words=on`, which turns the switch on and is cleaned at once (words/EditWordsRoot.tsx).
  const canEditWords = useCanEditWords();
  const wordsEntry = useMemo<AdminSearchEntry | null>(() => {
    if (!canEditWords) return null;
    const params = new URLSearchParams(window.location.search);
    params.set("words", "on");
    return {
      id: "edit-words",
      kind: "outside",
      title: t({ message: "Edit words", context: "admin search: the result that turns Edit words on" }),
      help: t({ message: "Turn on Edit words, then tap any text on a page to change it.", context: "admin search: what the Edit words result does" }),
      synonyms: [
        t({ message: "change text", context: "admin search: another name people use for Edit words" }),
        t({ message: "wording", context: "admin search: another name people use for Edit words" }),
        t({ message: "typo", context: "admin search: another name people use for Edit words" }),
        t({ message: "translate", context: "admin search: another name people use for Edit words" }),
      ],
      path: `${window.location.pathname}?${params.toString()}`,
    };
    // The page's address is read when the search opens, so the result lands back on the page the admin is on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEditWords, open, t]);
  const all = useMemo(
    () => searchEntries(groups, [...(served ?? []), ...people], wordsEntry ? [...places, wordsEntry] : places),
    [groups, served, people, places, wordsEntry]
  );
  const ranked = useMemo(() => (query.trim() ? rankAdminSearch(query, all, 12) : []), [query, all]);
  const best = ranked[0]?.kind === "page" ? ranked[0] : null;
  const jumps = useMemo(() => (best?.tab ? controlsOn(best.tab, all) : []), [best, all]);

  // Every page, by its place; outside the garden, by the menu's own groups.
  const everyPage: readonly PlaceGroup[] = useMemo(
    () => (inGarden.length ? inGarden : groups.map((g) => ({ key: g.title, name: g.title, pages: g.items.map((i) => ({ id: `room.${i.key}`, title: i.label, href: `/admin?tab=${encodeURIComponent(i.key)}` })) }))),
    [inGarden, groups],
  );

  const rows: Row[] = useMemo(() => {
    if (!query.trim()) return [...recent.map((place) => ({ type: "recent" as const, place })), ...everyPage.flatMap((g) => g.pages.map((page) => ({ type: "page" as const, page, group: g.key })))];
    const list: Row[] = ranked.map((entry) => ({ type: "entry" as const, entry }));
    if (onHelper) list.push({ type: "guide" });
    return list;
  }, [query, ranked, recent, onHelper, everyPage]);

  useEffect(() => setActive(0), [query]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    requestAnimationFrame(() => (from.current?.isConnected ? from.current : opener.current)?.focus());
  }, []);

  // Escape closes it wherever the focus is while it is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  const choose = useCallback(
    (row: Row) => {
      if (row.type === "guide") {
        setOpen(false);
        setQuery("");
        onHelper?.();
        return;
      }
      if (row.type === "recent" || row.type === "page") {
        const at = row.type === "recent" ? row.place : row.page;
        // Said with its place: two places have a room called Settings.
        if (row.type === "page") rememberAt({ ...row.page, title: `${everyPage.find((g) => g.key === row.group)?.name ?? ""}: ${row.page.title}` });
        setOpen(false);
        setQuery("");
        goTo(at.href);
        return;
      }
      setRecent(rememberPlace(row.entry));
      setOpen(false);
      setQuery("");
      goTo(adminSearchHref(row.entry));
    },
    [onHelper, everyPage],
  );

  const optionAt = (i: number) => document.getElementById(optionId(i));
  const move = (to: number) => {
    setActive(to);
    // The highlighted page is brought into sight: the list is far longer than the dialog.
    optionAt(to)?.scrollIntoView?.({ block: "nearest" });
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    // Before a word is typed the list is laid out in columns and has the arrows to itself; Home and End too.
    if (!query && e.key !== "Enter") {
      const drawn = rows.map((row, i) => {
        const box = optionAt(i)?.getBoundingClientRect();
        return { left: box?.left ?? 0, top: box?.top ?? 0, group: row.type === "page" ? row.group : "" };
      });
      const to = moveInGrid(e.key, active, drawn);
      if (to !== null) {
        e.preventDefault();
        move(to);
        return;
      }
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      move(rows.length ? (active + 1) % rows.length : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(rows.length ? (active - 1 + rows.length) % rows.length : 0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const row = rows[active];
      if (row) choose(row);
    }
  };

  const optionId = (i: number) => `${listId}-opt-${i}`;
  // i18n-ok: keyboard shortcut, printed as the key is
  const shortcut = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform ?? "") ? "⌘K" : "Ctrl K";

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={openNow}
        aria-haspopup="dialog"
        aria-label={t({ message: "Search Admin", context: "admin search, opens the search" })}
        data-admin-search-field={field ? "" : undefined}
        className={
          field
            ? "flex min-h-11 w-full items-center justify-start gap-2 rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground hover:border-foreground/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            : "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground hover:border-foreground/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-w-[15rem] sm:justify-start"
        }
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className={field ? "inline" : "hidden sm:inline"}><Trans context="admin search, field placeholder">Search Admin</Trans></span>
        {field ? null : ( // the old dashboard's own button, with its marks
          <span className="ml-auto hidden items-center gap-1 sm:inline-flex" aria-hidden="true">
            <kbd className="rounded border border-border px-1.5 text-xs">/</kbd>
            <kbd className="rounded border border-border px-1.5 text-xs">{shortcut}</kbd>
          </span>
        )}
      </button>

      {open && inPage(
        <div className="fixed inset-0 z-50" role="presentation">
          <div className="absolute inset-0 bg-black/40" aria-hidden="true" onClick={close} />
          <div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            // A place, not a box of words: a whole page on a phone. `data-scene` keeps it in the look around it, where a
            // plain dialog turns to sand at night (client/src/index.css, "DIALOGUE IS SAND").
            data-scene=""
            tabIndex={-1}
            onKeyDown={(e) => { if (e.target === dialog.current) onKeyDown(e); }}
            aria-label={t({ message: "Search Admin", context: "admin search, dialog name" })}
            className="absolute inset-x-0 top-0 flex max-h-full flex-col bg-card text-card-foreground shadow-sm sm:inset-x-auto sm:left-1/2 sm:top-[10vh] sm:max-h-[75vh] sm:w-[40rem] sm:-translate-x-1/2 sm:rounded-2xl sm:border sm:border-border"
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                ref={input}
                // The field takes the focus the moment it mounts, so the first
                // key typed after "/" or Ctrl K is already a search. Not on a
                // touch screen, where it would raise the keyboard over the list.
                autoFocus={!touch}
                // text, not search: a search field draws the browser's own clear
                // cross beside the close button, two crosses for two acts.
                type="text"
                enterKeyHint="go"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                role="combobox"
                aria-expanded={rows.length > 0}
                aria-controls={listId}
                aria-activedescendant={rows.length ? optionId(active) : undefined}
                aria-autocomplete="list"
                aria-label={t({ message: "Search Admin", context: "admin search, input name" })}
                placeholder={t({ message: "Search settings, pages and buttons", context: "admin search, input placeholder" })}
                className="min-h-11 w-full rounded-lg bg-transparent px-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="button"
                onClick={close}
                aria-label={t({ message: "Close search", context: "admin search, close" })}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto py-2">
              {!query.trim() ? (
                <div id={listId} role="listbox" aria-label={t({ message: "Every page, by its place", context: "admin search, the list before a word is typed" })} className="find-all">
                  {recent.length ? (
                    <FindGroup name={t({ message: "Recent places", context: "admin search, heading" })}>
                      {recent.map((place, i) => (
                        <FindPage key={place.id} id={optionId(i)} selected={i === active} title={place.title} here={isHere(place.href)} onOpen={() => choose({ type: "recent", place })} />
                      ))}
                    </FindGroup>
                  ) : null}
                  {everyPage.map((g, n) => {
                    const first = recent.length + everyPage.slice(0, n).reduce((sum, was) => sum + was.pages.length, 0);
                    return (
                      <FindGroup key={g.key} name={g.name}>
                        {g.pages.map((page, i) => (
                          <FindPage key={page.id} id={optionId(first + i)} selected={first + i === active} title={page.title} here={isHere(page.href)} onOpen={() => choose({ type: "page", page, group: g.key })} />
                        ))}
                      </FindGroup>
                    );
                  })}
                </div>
              ) : (
              <ul id={listId} role="listbox" aria-label={t({ message: "Results", context: "admin search, results list" })} className="px-2">
                {rows.map((row, i) => {
                  const selected = i === active;
                  const base = `flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${selected ? "bg-muted ring-1 ring-ring" : ""}`;
                  if (row.type === "recent" || row.type === "page") return null;
                  if (row.type === "guide") {
                    return (
                      <li key="guide" id={optionId(i)} role="option" aria-selected={selected} className={base} onMouseEnter={() => setActive(i)} onClick={() => choose(row)}>
                        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="min-w-0 flex-1 text-foreground">
                          <Trans context="admin search, ask the guide row">Ask your guide about “{query}”</Trans>
                        </span>
                      </li>
                    );
                  }
                  const e = row.entry;
                  return (
                    <li key={e.id} id={optionId(i)} role="option" aria-selected={selected} className={`${base} flex-wrap`} onMouseEnter={() => setActive(i)} onClick={() => choose(row)}>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium text-foreground">{e.title}</span>
                        <span className="truncate text-xs text-muted-foreground">{e.help}</span>
                      </span>
                      <span className="shrink-0 rounded-full border border-border px-2 text-xs text-muted-foreground">{kindWord[e.kind]}</span>
                      {i === 0 && best && jumps.length > 0 && (
                        <span className="flex w-full flex-wrap gap-1.5 pt-1" aria-hidden="true">
                          {jumps.slice(0, 4).map((j) => (
                            <span key={j.id} className="rounded-full border border-border px-2 py-0.5 text-xs text-foreground">{j.title}</span>
                          ))}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
              )}

              {query.trim() && ranked.length === 0 && (
                <p className="px-4 py-3 text-sm text-muted-foreground" role="status">
                  <Trans context="admin search, no results">Nothing in Admin matches “{query}”. Try another word, or clear the words to see every page.</Trans>
                </p>
              )}
            </div>

            <p className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 border-t border-border px-4 py-2 text-xs text-muted-foreground">
              {touch ? null : query.trim() ? (
                <span><Trans context="admin search, footer">↑ ↓ to move, Enter to open, Esc to close.</Trans></span>
              ) : (
                <span><Trans context="admin search, footer while every page is listed">Arrows to move, Page Down for the next place, Enter to open, Esc to close.</Trans></span>
              )}
              <span><Trans context="admin search, footer">Search only takes you there. Nothing runs from here.</Trans></span>
            </p>
          </div>
        </div>,
        opener.current,
      )}
    </>
  );
}

/**
 * The search drawn at the garden's own root when it is opened inside the garden, wherever its field stands: on a phone the
 * field is in a sheet that is shut and moved away, and a dialog inside it would go with it. The garden's root keeps the
 * night's colours. Outside the garden it is drawn where it stands.
 */
function inPage(dialog: ReactNode, field: HTMLElement | null): ReactNode {
  const root = field?.closest("[data-admin-garden]");
  return root ? createPortal(dialog, root) : dialog;
}

/** Whether an address is the page open now, so the list says where the person is. */
function isHere(href: string): boolean {
  return href === `${window.location.pathname}${window.location.search}`;
}

function FindGroup({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} data-find-group={name}>
      <p id={id} className="find-all-place">{name}</p>
      <div className="find-all-pages">{children}</div>
    </div>
  );
}

function FindPage({ id, selected, title, here, onOpen }: { id: string; selected: boolean; title: string; here: boolean; onOpen: () => void }) {
  return (
    <div id={id} role="option" aria-selected={selected} aria-current={here ? "page" : undefined} className="find-all-page" data-find-page="" onClick={onOpen}>
      {title}
    </div>
  );
}
