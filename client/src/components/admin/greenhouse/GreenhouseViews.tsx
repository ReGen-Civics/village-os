/**
 * THE GREENHOUSE'S ONE ROW OF PAGES, drawn in the shell's `rowsFor` slot in place of its generic row of tabs
 * (design GREENHOUSE.md, 2.3, 2.13 and step 2 of 5.3).
 *
 * Shelf, Dials and Season, then a thin rule and the rooms, then More for the ground's other pages. On a phone the
 * three views stay in the row and the rest sit under More. The pill you are on is lit, gold edged. Every pill opens an
 * existing tab, so every page keeps its own route and its own gate; this row decides nothing about who may open what.
 *
 * THE REMEMBERED RETURN. The row keeps the last Greenhouse page this person had, in their own browser
 * (garden/gardenMemory.ts), and when the door on the grounds opens the Greenhouse bare it puts that page back, without
 * a new history entry. Opening a view from the row always names it, so a pill is never redirected.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { NavGroup } from "@/components/admin/adminNavGroups";
import { personalKey, recall, remember } from "@/components/admin/garden/gardenMemory";
import { rowsOnGround, type TabTable } from "@/components/admin/gardenMount/groundTabs";
import { goTo, returnTo, useGreenhouseSearch } from "./greenhouseNav";
import { greenhouseRow, openedBare, returnAddress } from "./greenhouseRow";
import { useGreenhouseWords } from "./greenhouseWords";

/** Where the row keeps a person's last Greenhouse page. */
export const GREENHOUSE_RETURN_KEY = "greenhouse.return";

const PILL = "inline-flex min-h-[44px] shrink-0 items-center rounded-lg border px-3 text-sm font-medium";
const pill = (here: boolean) => `${PILL} ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`;

export interface GreenhouseViewsProps {
  /** The table of admin tabs, as Admin hands it to the garden. */
  tabs: TabTable;
  /** The menu's groups as the rail would draw them now. */
  groups: readonly NavGroup[];
  /** The tab open now. */
  tab: string | null;
  onOpenTab: (tab: string) => void;
  /** The person, so two people on one browser each keep their own return. */
  personKey?: string;
}

export default function GreenhouseViews({ tabs, groups, tab, onOpenTab, personKey }: GreenhouseViewsProps) {
  const words = useGreenhouseWords();
  const search = useGreenhouseSearch();
  const moreId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const rows = rowsOnGround(tabs, "greenhouse", groups);
  const open = rows.map((r) => r.key);
  const labelOf = (key: string) => words.row.rooms[key] ?? rows.find((r) => r.key === key)?.label ?? key;
  const model = greenhouseRow(open);

  // The return first, once, then the page this person is on is kept for the next return.
  const key = personalKey(GREENHOUSE_RETURN_KEY, personKey);
  const checked = useRef(false);
  useEffect(() => {
    if (!checked.current) {
      checked.current = true;
      const back = openedBare(search) ? returnAddress(recall(key), open) : null;
      if (back && back !== search) {
        returnTo(back);
        return;
      }
    }
    if (tab && open.includes(tab)) remember(key, search);
    // `open` is derived from the props on every draw; the address and the tab are what move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, search, tab]);

  const go = (to: string, params = {}) => {
    setMoreOpen(false);
    goTo(onOpenTab, to, params);
  };

  const viewLabel = { shelf: words.row.shelf, dials: words.row.dials, season: words.row.season } as const;
  const roomsAndMore = [...model.rooms, ...model.more];

  return (
    <div className="flex flex-col gap-2" data-greenhouse-row="">
      <nav aria-label={words.row.label} className="flex flex-wrap items-center gap-2">
        {model.views.map((v) => (
          <button key={v.id} type="button" data-greenhouse-view={v.id} aria-current={tab === v.tab ? "page" : undefined} onClick={() => go(v.tab, v.params)} className={pill(tab === v.tab)}>
            {viewLabel[v.id]}
          </button>
        ))}
        {model.rooms.length > 0 && <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border lg:inline-block" />}
        {model.rooms.map((r) => (
          <button key={r} type="button" data-admin-tab={r} aria-current={tab === r ? "page" : undefined} onClick={() => go(r)} className={`${pill(tab === r)} hidden lg:inline-flex`}>
            {labelOf(r)}
          </button>
        ))}
        {roomsAndMore.length > 0 && (
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls={moreId}
            onClick={() => setMoreOpen((o) => !o)}
            // On a wide screen the rooms are in the row, so More holds only the ground's other pages.
            className={`${pill(!!tab && (model.more.includes(tab) || (model.more.length === 0 && model.rooms.includes(tab))))} ${model.more.length === 0 ? "lg:hidden" : ""}`}
          >
            {words.row.more}
          </button>
        )}
      </nav>
      {moreOpen && (
        <ul
          id={moreId}
          className="flex flex-wrap gap-2 rounded-xl border border-border bg-card p-2"
          onKeyDown={(e) => {
            if (e.key === "Escape") setMoreOpen(false);
          }}
        >
          {roomsAndMore.map((k) => (
            <li key={k} className={model.rooms.includes(k) ? "lg:hidden" : ""}>
              <button type="button" data-admin-tab={k} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)} className={pill(tab === k)}>
                {labelOf(k)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
