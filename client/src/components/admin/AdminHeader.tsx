/**
 * The admin header: which page you are on, what it is for, and your own
 * settings in one corner.
 *
 * Left: the village and its address in small type, the open page's name, and
 * its one-line purpose (the same words as "What is this?", from adminAreas).
 * A page that draws its own filters gets a link that lands in them.
 *
 * Right, together: the Sera board shortcut for a steward, Edit words for an
 * admin who may edit words (words/EditWordsHeaderButton.tsx), the language
 * selector at every width (spec i18n US2), and one "you" menu holding the
 * per-device Light look (adminLook.ts; night is how the garden opens; the old
 * dashboard has its own Night look, adminNight.ts), today's
 * handled count, and sign out (Rye, 2026-11-09: "put these settings neatly
 * in the corner").
 *
 * The count never leaves the browser, and the look is remembered on this
 * device only.
 *
 * ON A PHONE IT IS ONE ROW (`phone`; 23 Dec 2026). The page's name, its line
 * and the village's address took up to 131 px of every room, over a strip and
 * a row for the way back. Now: the way back, the room's own name under its
 * place's, the language and the You menu, a finger tall. The room's line is
 * read aloud and said on the page itself; Edit words is a row of the You menu.
 */
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, LogOut, MessageCircle } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { LanguagePicker } from "@/i18n/LanguagePicker";
import { EditWordsHeaderButton } from "@/components/words/EditWordsHeaderButton";
import { HANDLED_EVENT, readHandledCount } from "./handledToday";
import { whatIsThis } from "./adminWords";
import { ADMIN_FILTERS_ID, focusAdminFilters, tabHasFilters } from "./adminFilters";
import { ADMIN_HEADER_ID } from "./AdminHelperHost";
import { setAdminLook, useAdminLook } from "./adminLook";
import "./adminNight.css";

/** What the header names: a room by its own name, and the place it is in. */
export interface AdminTitle {
  name: string;
  help: string;
  /** The place the room is in ("The Library"). Left out: the name stands alone (the grounds, the Desk, a place itself). */
  place?: string;
  /** The page of the tab table the room is, when it is one, so its own filters can be offered. */
  tab?: string;
  /** The room has a button of its own in the place's line, lit while it is open: a phone's header then names the place alone. */
  lit?: boolean;
}

/** The door to the open page's own filters. */
function FiltersLink({ className }: { className: string }) {
  return (
    <a
      href={`#${ADMIN_FILTERS_ID}`}
      onClick={(e) => {
        if (focusAdminFilters()) e.preventDefault();
      }}
      className={className}
    >
      <Trans context="admin header, jumps to the page's own filters">Change the filters</Trans>
    </a>
  );
}

/**
 * What a page of the tab table is called and for, handed to the garden's shell (which never imports the table), with the
 * door to its filters for a phone, whose header has one row and no room for it.
 */
export function aboutRoom(tab: string): { name: string; help: string; filters: ReactNode | null } {
  return { ...whatIsThis(tab), filters: tabHasFilters(tab) ? <FiltersLink className="inline-flex min-h-[44px] items-center rounded-lg border border-border px-3 text-sm font-medium text-muted-foreground" /> : null };
}

export default function AdminHeader({
  villageName,
  siteUrl,
  tab,
  grounds = false,
  title,
  userName = "",
  night = false,
  onNight,
  onSignOut,
  extra,
  defaultLocale = null,
  onHelper,
  search,
  inline,
  phone,
}: {
  villageName: string;
  siteUrl: string;
  /** The open admin tab, whose name and purpose the header carries. */
  tab: string;
  /** True on the garden's grounds, where no page is open: the header names the grounds, never the last page opened. */
  grounds?: boolean;
  /** Inside a place that draws its own views: the place's name and what it holds, in place of the open tab's. */
  title?: AdminTitle | null;
  userName?: string;
  /** The old dashboard's own look and its switch. Left out in the garden, whose switch is the Light look. */
  night?: boolean;
  onNight?: (next: boolean) => void;
  onSignOut: () => void;
  extra?: ReactNode;
  /** The village default language, for the selector's ordering (dial `village.default_locale`). */
  defaultLocale?: string | null;
  /** Opens the Admin helper (the village guide's panel). Absent, the menu has no helper row. */
  onHelper?: () => void;
  /** The Admin search (search/AdminSearch.tsx), shown at every width. */
  search?: ReactNode;
  /** The garden's band, folded into this row on a short window so the map and a room keep their height. */
  inline?: ReactNode;
  /** On a phone: one row, with the way back to the grounds in its corner (null on the grounds themselves). */
  phone?: { back: ReactNode | null };
}) {
  const { t } = useLingui();
  const host = siteUrl.replace(/^https?:\/\//, "");
  // A title the garden hands in wins (a place, or the Desk lens on the grounds); else the grounds, else the tab.
  const page: AdminTitle = title ?? (grounds
    ? {
        name: t({ message: "The grounds", context: "admin header, on the garden's grounds" }),
        help: t({ message: "Every admin page lives in a place here. Open one to work there.", context: "admin header, on the garden's grounds" }),
      }
    : whatIsThis(tab));
  const village = villageName.trim();
  const eyebrow = village
    ? t({ message: `${village} admin`, context: "admin header" })
    : t({ message: "Admin", context: "admin header" });

  const helpId = useId();

  if (phone) {
    // THE BUILDING'S NAME, WHOLE (the coordinator, 23 Dec 2026): the room is named by the lit button right under this row,
    // so the two together were cut for nothing. A page with no button there (one proposal, one draft) is named here, under
    // the building it is in; a long name takes the smaller size and two lines, never cut and never a third.
    const alone = !!page.place && page.lit === true;
    const shown = alone ? page.place! : page.name;
    const long = shown.length > 18;
    return (
      <header id={ADMIN_HEADER_ID} data-header-phone="" className="sticky top-0 z-30 border-b border-border bg-card text-card-foreground">
        <div className="flex items-center gap-2 px-3 py-1.5">
          {phone.back}
          <div className="min-w-0 flex-1">
            {alone ? null : <p className="truncate text-xs leading-tight text-muted-foreground">{page.place ?? eyebrow}</p>}
            <h1 aria-describedby={page.help ? helpId : undefined} className={`line-clamp-2 break-words font-display font-semibold leading-tight text-foreground ${long ? "text-sm" : "text-lg"}`}>
              {shown}
              {alone ? <span className="sr-only">: {page.name}</span> : null}
            </h1>
            {page.help ? <p id={helpId} className="sr-only">{page.help}</p> : null}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {search}
            <LanguagePicker tone="onSheet" villageDefault={defaultLocale} />
            <YouMenu userName={userName} onSignOut={onSignOut} onHelper={onHelper} words={<EditWordsHeaderButton row />} />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header id={ADMIN_HEADER_ID} className="sticky top-0 z-30 border-b border-border bg-card text-card-foreground">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* With the band folded in beside it, the title takes what the band leaves, 15rem at the least (the help line is whole
            on hover). When that is too little for the page's name, the shell draws the band under this row (useOneRow). */}
        <div className={inline ? "flex-1" : "min-w-0"} style={inline ? { minWidth: "15rem" } : undefined}>
          <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {eyebrow}
            {host && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="normal-case tracking-normal">{host}</span>
              </>
            )}
          </p>
          {/* On a phone the page's name and its line may take two lines each: one line cut them both mid-word ("The Store:
              Comma…"). From 768 they keep to one line, whole on hover. */}
          <h1 className="line-clamp-2 break-words font-display text-xl font-semibold leading-tight text-foreground sm:text-2xl md:line-clamp-1">{page.place ? `${page.place}: ${page.name}` : page.name}</h1>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
            <p className="line-clamp-2 min-w-0 max-w-full text-muted-foreground md:line-clamp-1" title={page.help}>{page.help}</p>
            {!grounds && tabHasFilters(title ? title.tab ?? "" : tab) && (
              <FiltersLink className="-my-3 inline-flex min-h-11 shrink-0 items-center whitespace-nowrap font-medium text-foreground underline underline-offset-2" />
            )}
          </div>
        </div>
        {inline ? <div className="hidden shrink-0 lg:flex" data-header-inline="">{inline}</div> : null}
        <div className="flex shrink-0 items-center gap-2">
          {search}
          <div className="hidden sm:contents">{extra}</div>
          <EditWordsHeaderButton />
          <LanguagePicker tone="onSheet" villageDefault={defaultLocale} />
          <YouMenu userName={userName} night={night} onNight={onNight} onSignOut={onSignOut} onHelper={onHelper} />
        </div>
      </div>
    </header>
  );
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? "" : "";
  return (first + last).toUpperCase();
}

function useHandledToday(): number {
  const [handled, setHandled] = useState(() => readHandledCount(new Date()));
  useEffect(() => {
    const sync = () => setHandled(readHandledCount(new Date()));
    window.addEventListener(HANDLED_EVENT, sync);
    window.addEventListener("focus", sync);
    const id = window.setInterval(sync, 60_000);
    return () => {
      window.removeEventListener(HANDLED_EVENT, sync);
      window.removeEventListener("focus", sync);
      window.clearInterval(id);
    };
  }, []);
  return handled;
}

/** What the page adds to the You menu, from inside its own chunk: in the garden, a person's own names for the buildings (garden/placeNames.tsx). */
export const YouMenuMore = createContext<ReactNode>(null);

/** One button in the corner; the personal and device settings open under it. */
function YouMenu({
  userName,
  night = false,
  onNight,
  onSignOut,
  onHelper,
  words,
}: {
  userName: string;
  night?: boolean;
  onNight?: (next: boolean) => void;
  onSignOut: () => void;
  onHelper?: () => void;
  /** Edit words, as a row of this menu: on a phone, whose header has one row. */
  words?: ReactNode;
}) {
  const { t } = useLingui();
  const more = useContext(YouMenuMore);
  const [open, setOpen] = useState(false);
  const handled = useHandledToday();
  const day = useAdminLook() === "day";
  // The one look switch: the garden's Light look, or the old dashboard's Night look.
  const look = onNight
    ? { on: night, press: () => onNight(!night), name: t({ message: "Night look", context: "admin header, per-device dark colours" }), help: t`This device only. Admin stays light for everyone else.` }
    : { on: day, press: () => setAdminLook(day ? "night" : "day"), name: t({ message: "Light look", context: "admin header, per-device light colours" }), help: t({ message: "Admin in daylight, on this device only. Off, it is night.", context: "admin header, under the light look's switch" }) };
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const name = userName.trim();
  const firstName = name.split(/\s+/)[0] ?? "";
  const initials = initialsOf(name);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={name
          ? t({ message: `Your settings, ${name}`, context: "admin header, menu button" })
          : t({ message: "Your settings", context: "admin header, menu button" })}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card pl-1 pr-2 text-sm font-medium text-card-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-deep text-xs font-semibold text-white">
          {initials || "·"}
        </span>
        {firstName && <span className="hidden max-w-[8rem] truncate md:inline">{firstName}</span>}
        <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label={t({ message: "Your settings", context: "admin header, menu button" })}
          style={{ maxHeight: "calc(100dvh - 5rem)", overflowY: "auto" }} className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card p-2 text-card-foreground shadow-lg"
        >
          {name && (
            <div className="px-3 pb-2 pt-1">
              <p className="truncate text-sm font-semibold text-foreground">{name}</p>
              <p className="text-xs text-muted-foreground"><Trans context="admin header">Signed in to admin</Trans></p>
            </div>
          )}
          {words ? <div className="border-t border-border py-1 empty:hidden" data-you-words="">{words}</div> : null}
          {onHelper && (
            <div className="border-t border-border py-1">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onHelper();
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-card-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span className="flex-1"><Trans context="admin header, opens the village guide's helper panel">Ask your guide</Trans></span>
                {onNight ? <kbd className="hidden rounded border border-border px-1.5 text-xs text-muted-foreground sm:inline">{t({ message: "Ctrl /", context: "admin header, keyboard shortcut for the helper" })}</kbd> : null}
              </button>
            </div>
          )}
          {more}
          <div className="border-t border-border px-3 py-3">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="min-w-0">
                <span id={`${panelId}-look`} className="block text-sm font-medium text-foreground">{look.name}</span>
                <span id={`${panelId}-look-help`} className="block text-xs text-muted-foreground">{look.help}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={look.on}
                aria-labelledby={`${panelId}-look`}
                aria-describedby={`${panelId}-look-help`}
                onClick={look.press}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${look.on ? "border-teal-deep bg-teal-deep" : "border-border bg-muted"}`}
              >
                <span aria-hidden="true" className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${look.on ? "translate-x-6" : "translate-x-1"}`} />
              </button>
            </label>
            <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
              <Trans>Handled today on this device: {handled}</Trans>
            </p>
          </div>
          <div className="border-t border-border pt-1">
            <button
              type="button"
              onClick={onSignOut}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium text-card-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <Trans context="admin header">Sign out</Trans>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
