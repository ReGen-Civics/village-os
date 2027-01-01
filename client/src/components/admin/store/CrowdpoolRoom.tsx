/**
 * THE CROWDPOOL ROOM: a steward runs the village's whole crowdpooling campaign from here (Rye, 2026-12-12: "When the
 * crowdpooling module is on, a room inside the store in admin to govern the entire process"; tasks.md section 4,
 * ROOM-1 to ROOM-9; spec.md US5).
 *
 *   Settings       the campaign's settings and targets; every blank named in words, each with a door to its field
 *   Lots           the masterplan (the map's own upload, never a second one, R23), the lot table, the CSV import
 *   Offers         the queue: each offer's card and log; answers with a reason, and for a decline one alternative
 *   Shortlist      by category, lot conflicts, each lot's queue, the value and cash meters against their floors, and
 *                  "accept all", shut until the contract's `acceptAll().ok`, whose preview lists exactly `toAccept`
 *   Confirmations  who is waiting to confirm and until when, the waitlist in order, a freed place offered by a press
 *   Deliveries     each part's schedule and state, the second key for cash and land, pause
 *   Chase lists    the saved filters, each count the board's own
 *   Updates        updates on a rhythm, and the share switch
 *
 * EVERY NUMBER IS THE CONTRACT'S (CrowdpoolFigures.ts): the tallies are `tallyOf`'s, the same function over the same
 * rows the member page reads, so the room and the member page agree for the same moment.
 *
 * WITH THE MODULE OFF the room reads nothing and says "This opens when Crowdpool is on." with its door, as every Store
 * room whose module is off does (lib/moduleOff.ts). The Store's row of pages has no module field to hide the view by,
 * and the shell is not this room's to change.
 *
 * Every route is ENGINE's (CrowdpoolApi.ts) behind `crowdpool.manage`; the room gates nothing itself.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitRooms } from "@/components/kit/KitRooms";
import { KitTile, KitTiles } from "@/components/kit/KitTile";
import { BTN_SECONDARY, CARD, CHIP_SOFT, H2, HINT, LABEL, LEDE, LINK_DOOR } from "@/components/journey/look";
import { moduleIsOn, useModules } from "@/modules/ModuleProvider";
import { ModuleOff } from "./ModuleOffNote";
import { openAddress } from "./openAddress";
import { heldCapabilities } from "@/lib/myCapabilities";
import {
  CROWDPOOL_ROUTES,
  getJson,
  isCampaignList,
  isCampaignRead,
  isCashTokens,
  isDeliveries,
  isEngineBoard,
  isProfile,
  isRoleMarks,
  isTestCampaign,
  isVariables,
  roomReadOf,
  type BoardRead,
  type CampaignSummary,
  type Got,
} from "./CrowdpoolApi";
import { boardFigures, CHASE_KEYS, type BoardFigures, type ChaseKey } from "./CrowdpoolFigures";
import { useCrowdpoolWords, whenText, zonePlace, type CrowdpoolWords } from "./CrowdpoolWords";
import { SettingsPart, StartCampaign } from "./CrowdpoolSetup";
import { LotsPart } from "./CrowdpoolLots";
import { ConfirmPart, OffersPart, ShortlistPart } from "./CrowdpoolBoard";
import { DeliveriesPart, SharePart } from "./CrowdpoolDelivery";
import { SecondKeyDoor } from "./CrowdpoolSecondKey";
import type { OpenPlaceCash } from "@shared/crowdpool/tally";
import "./CrowdpoolRoom.css";

/** The room's parts, in the order the work goes. */
export const PARTS = ["settings", "lots", "offers", "shortlist", "confirm", "deliveries", "chase", "share"] as const;
export type PartKey = (typeof PARTS)[number];

/** Walk 3 (W19): where a tally's tile opens. Offered opens the offers, delivered the deliveries, the rest the shortlist. PURE. */
export const tallyPart = (key: "offered" | "shortlisted" | "confirmed" | "delivered"): PartKey => (key === "delivered" ? "deliveries" : key === "offered" ? "offers" : "shortlist");
/** The id of a part's own heading (`cp-<part>-h`), which takes focus when the part is opened (W11). PURE. */
export const partHeadingId = (part: PartKey): string => `cp-${part}-h`;
export const partOf = (v: string | undefined): PartKey | null => (PARTS as readonly string[]).includes(v ?? "") ? (v as PartKey) : null;

/** What every part is handed. */
export interface PartProps {
  token: string;
  board: BoardRead;
  fig: BoardFigures;
  w: CrowdpoolWords;
  /** Read the board again after a press. */
  reload: () => void;
  /** Open another part, at a field or card when named. */
  go: (part: PartKey, anchor?: string) => void;
  /** The field or card the last door named, for a part that must draw it before it can be landed on. */
  anchor?: string;
  /** K46: after an admin removed this test campaign, back to the campaign list. */
  onRemoved?: () => void;
}

/** The old admin page for the module's second mode: the hub campaigns this village reads (C1). */
export const HUB_CAMPAIGNS_TAB = "crowdpool-admin";

export default function CrowdpoolRoom({ token, params = {}, onOpenTab }: { token: string; params?: Readonly<Record<string, string>>; onOpenTab?: (tab: string) => void }) {
  const { t } = useLingui();
  const modules = useModules();
  const phase = !modules.loaded ? "loading" : moduleIsOn(modules, "crowdpool") ? "on" : "off";
  return (
    <div className="space-y-6" data-store-view="crowdpool" data-crowdpool-module={phase}>
      <header className="space-y-2">
        <h2 className={H2}>{t({ message: "Crowdpool", context: "the Store, Crowdpool: the page heading" })}</h2>
        <p className={LEDE}>
          {t({ message: "The village's crowdpool, from its settings to the last delivery: the offers, the shortlist, accepting them together, confirmations, deliveries over the years, and sharing it on the hub.", context: "the Store, Crowdpool: the lede" })}
        </p>
        {/* The Store's row drops the old Crowdpool page because this view carries its name (sameNameDrops.test.ts), so
            this door is that page's way in from the Store: drawn in every state, the module off and every read failed. */}
        <button type="button" className={LINK_DOOR} onClick={() => (onOpenTab ? onOpenTab(HUB_CAMPAIGNS_TAB) : openAddress(`/admin?tab=${HUB_CAMPAIGNS_TAB}`))} data-crowdpool-hub-door="">
          {t({ message: "Campaigns on the hub this village reads", context: "the Store, Crowdpool: the door to the module's hub-reading page" })}
        </button>
      </header>
      {phase === "loading" ? (
        <p className={HINT} role="status">{t({ message: "Reading which modules are on.", context: "the Store, Crowdpool: while the module list loads" })}</p>
      ) : phase === "off" ? (
        <ModuleOff module="crowdpool" />
      ) : (
        <Campaigns token={token} params={params} />
      )}
    </div>
  );
}

/** A read's state that is not ready, said as the Store says it (design/STORE.md 2.16). */
function NotReady({ got, what, again }: { got: Exclude<Got<unknown>, { phase: "ready" }>; what: string; again: () => void }) {
  const { t } = useLingui();
  if (got.phase === "absent") return <p className={HINT} data-crowdpool-absent="">{t({ message: `${what} is not served by this village's server yet.`, context: "the Store, Crowdpool: a route not built yet" })}</p>;
  if (got.phase === "loading") return <p className={HINT} role="status">{t({ message: `Reading ${what}.`, context: "the Store, Crowdpool: while a read loads" })}</p>;
  if (got.phase === "off") return <ModuleOff module={got.module || "crowdpool"} />;
  if (got.phase === "refused") {
    return (
      <p className={HINT} data-crowdpool-refused="">
        {got.message && !/^[a-z_]+$/.test(got.message) ? got.message : t({ message: "Read by whoever holds the power to run the crowdpool.", context: "the Store, Crowdpool: a read refused for want of the power" })}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-destructive" data-crowdpool-failed="">
        {t({ message: `${what} could not be read just now, so nothing here is known. It may hold something.`, context: "the Store, Crowdpool: a read failed" })}
      </p>
      <button type="button" className={BTN_SECONDARY} onClick={again}>{t({ message: "Try again", context: "the Store, Crowdpool: a button after a failed read" })}</button>
    </div>
  );
}

function useGot<T>(path: string | null, token: string, isShape: (b: unknown) => b is T): [Got<T>, () => void] {
  const [got, setGot] = useState<Got<T>>({ phase: "loading" });
  const [turn, setTurn] = useState(0);
  const read = useRef<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    // Walk 3 (W19, W20): a reload keeps what is on screen while the fresh read is in flight, so the room never unmounts
    // under a press and its note ("Saved.", "Done. 1 person was emailed to confirm.") stays. A first read, or another
    // address, shows loading.
    if (read.current !== path) setGot({ phase: "loading" });
    read.current = path;
    void getJson(path, token, isShape).then((g) => {
      if (live) setGot(g);
    });
    return () => {
      live = false;
    };
  }, [path, token, isShape, turn]);
  return [got, useCallback(() => setTurn((n) => n + 1), [])];
}

function Campaigns({ token, params }: { token: string; params: Readonly<Record<string, string>> }) {
  const { t } = useLingui();
  const [list, again] = useGot(CROWDPOOL_ROUTES.campaigns, token, isCampaignList);
  const [chosen, setChosen] = useState<string | null>(params.id ?? null);
  const [removed, setRemoved] = useState(false);
  // K43: a reader the room refuses may still hold the second key's power; FLOW's read says whether anything waits for them.
  if (list.phase === "refused") return <SecondKeyDoor token={token} refused={<NotReady got={list} what={t({ message: "The campaigns", context: "the Store, Crowdpool: what is being read" })} again={again} />} />;
  if (list.phase !== "ready") return <NotReady got={list} what={t({ message: "The campaigns", context: "the Store, Crowdpool: what is being read" })} again={again} />;
  const campaigns = list.body.campaigns;
  const gone = removed ? (
    <p className="text-sm text-foreground" role="status" data-crowdpool-test-removed="">
      {t({ message: "The test campaign and everything in it were removed.", context: "the Store, Crowdpool: after a test campaign was removed (K46)" })}
    </p>
  ) : null;
  const afterRemoval = () => {
    setRemoved(true);
    setChosen(null);
    again();
  };
  if (campaigns.length === 0) return <div className="space-y-4">{gone}<StartCampaign token={token} onStarted={again} /></div>;
  const current: CampaignSummary = campaigns.find((c) => c.id === chosen) ?? campaigns[0]!;
  return (
    <div className="space-y-6">
      {gone}
      {campaigns.length > 1 ? (
        <label className="block max-w-md space-y-1">
          <span className={LABEL}>{t({ message: "Campaign", context: "the Store, Crowdpool: choosing which campaign to run" })}</span>
          <select className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" value={current.id} onChange={(e) => setChosen(e.target.value)} data-crowdpool-campaign-pick="">
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
        </label>
      ) : null}
      <Board key={current.id} token={token} campaignId={current.id} firstPart={partOf(params.part)} onRemoved={afterRemoval} />
    </div>
  );
}

/**
 * The reads the room computes from: the campaign and the board (both required), and beside them the deliveries, who
 * is reading, the dials and the legal switch, each of which may not be served yet and then reads as unknown.
 */
function Board({ token, campaignId, firstPart, onRemoved }: { token: string; campaignId: string; firstPart: PartKey | null; onRemoved?: () => void }) {
  const { t } = useLingui();
  const [read, again1] = useGot(CROWDPOOL_ROUTES.campaign(campaignId), token, isCampaignRead);
  const [board, again2] = useGot(CROWDPOOL_ROUTES.board(campaignId), token, isEngineBoard);
  const [deliveries, again3] = useGot(CROWDPOOL_ROUTES.deliveries(campaignId), token, isDeliveries);
  const [profile] = useGot(CROWDPOOL_ROUTES.profile, token, isProfile);
  const [variables, again4] = useGot(CROWDPOOL_ROUTES.variables, token, isVariables);
  const [cash, again5] = useGot(CROWDPOOL_ROUTES.cashTokens, token, isCashTokens);
  const [roles] = useGot(CROWDPOOL_ROUTES.roles, token, isRoleMarks);
  // K42: the viewer's own keys, read once a session (`heldCapabilities`); null when they could not be read.
  const [held, setHeld] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let live = true;
    void heldCapabilities().then((h) => {
      if (live) setHeld(h);
    });
    return () => {
      live = false;
    };
  }, []);
  const reload = useCallback(() => {
    again1();
    again2();
    again3();
    again4();
    again5();
  }, [again1, again2, again3, again4, again5]);
  const room = useMemo(() => {
    if (read.phase !== "ready" || board.phase !== "ready") return null;
    return roomReadOf(read.body, board.body, {
      deliveries: deliveries.phase === "ready" ? deliveries.body.deliveries : null,
      youId: profile.phase === "ready" ? String(profile.body.id) : null,
      variables: variables.phase === "ready" ? variables.body : null,
      cashTokens: cash.phase === "ready" ? cash.body : null,
      now: new Date(),
      roles: roles.phase === "ready" ? roles.body.roles : null,
      held,
    });
  }, [read, board, deliveries, profile, variables, cash, roles, held]);
  if (read.phase !== "ready") return <NotReady got={read} what={t({ message: "The campaign", context: "the Store, Crowdpool: what is being read" })} again={reload} />;
  if (board.phase !== "ready") return <NotReady got={board} what={t({ message: "The offers", context: "the Store, Crowdpool: what is being read" })} again={reload} />;
  if (!room) return null;
  return <BoardReady token={token} board={room} reload={reload} firstPart={firstPart} onRemoved={onRemoved} />;
}

/** The room on one board read. Exported for the tests, which hand it a read directly. */
export function BoardReady({ token, board, reload, firstPart = null, onRemoved }: { token: string; board: BoardRead; reload: () => void; firstPart?: PartKey | null; onRemoved?: () => void }) {
  const fig = useMemo(() => boardFigures(board), [board]);
  const w = useCrowdpoolWords(board.settings.currency);
  const { t } = useLingui();
  const [part, setPart] = useState<PartKey>(firstPart ?? (fig.problems.length ? "settings" : "shortlist"));
  // W11: a part link lands on the part. With no anchor of its own, focus goes to the part's heading, which brings it
  // into view for a click, a keyboard and a screen reader alike.
  const [anchor, setAnchor] = useState<string | undefined>(undefined);
  const go = useCallback((next: PartKey, anchor?: string) => {
    setAnchor(anchor);
    setPart(next);
    setTimeout(() => document.getElementById(anchor ?? partHeadingId(next))?.focus(), 0);
  }, []);
  const partWords: Record<PartKey, string> = {
    settings: t({ message: "Settings", context: "the Store, Crowdpool: a part of the room" }),
    lots: t({ message: "Lots", context: "the Store, Crowdpool: a part of the room" }),
    offers: t({ message: "Offers", context: "the Store, Crowdpool: a part of the room" }),
    shortlist: t({ message: "Shortlist", context: "the Store, Crowdpool: a part of the room" }),
    confirm: t({ message: "Confirmations", context: "the Store, Crowdpool: a part of the room" }),
    deliveries: t({ message: "Deliveries", context: "the Store, Crowdpool: a part of the room" }),
    chase: t({ message: "Chase lists", context: "the Store, Crowdpool: a part of the room" }),
    share: t({ message: "Updates and sharing", context: "the Store, Crowdpool: a part of the room" }),
  };
  const props: PartProps = { token, board, fig, w, reload, go, anchor, onRemoved };
  const test = isTestCampaign(board.settings);
  const place = zonePlace(board.campaign.timeZone);
  return (
    <div className="space-y-6" data-crowdpool-board="" data-crowdpool-test={test ? "yes" : undefined}>
      {test ? <TestBanner /> : null}
      <section className="space-y-2" aria-labelledby="cp-campaign-h">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="cp-campaign-h" className="font-display text-xl text-card-foreground">{board.campaign.title}</h3>
          <span className={CHIP_SOFT} data-crowdpool-phase={board.campaign.status}>{w.phase[board.campaign.status]}</span>
          <span className={CHIP_SOFT} data-crowdpool-shared={board.campaign.shared ? "on" : "off"}>
            {board.campaign.shared ? t({ message: "Shared on the hub", context: "the Store, Crowdpool: the share switch is on" }) : t({ message: "Not shared", context: "the Store, Crowdpool: the share switch is off" })}
          </span>
        </div>
        <p className={HINT} data-crowdpool-zone={board.campaign.zoneKnown ? "village" : "utc"}>
          {board.campaign.zoneKnown
            ? t({ message: `Every date and time here is in ${place} time, the village's zone.`, context: "the Store, Crowdpool: the zone every date is written in, by its place (W11)" })
            : t({ message: "Every date and time here is in UTC: the campaign's read does not name the village's zone yet.", context: "the Store, Crowdpool: the zone is not served yet" })}
        </p>
      </section>

      <Tallies {...props} />

      <KitRooms
        label={t({ message: "Parts of the crowdpool room", context: "the Store, Crowdpool: the row of parts, read aloud" })}
        rooms={PARTS.map((key) => ({ key, label: partWords[key], href: `/admin?place=store&view=crowdpool&part=${key}`, redrawn: true }))}
        current={part}
        onOpen={(room) => go(room.key as PartKey)}
        className="cp-parts"
      />

      <div data-crowdpool-part={part}>
        {part === "settings" ? <SettingsPart {...props} /> : part === "lots" ? <LotsPart {...props} /> : part === "offers" ? <OffersPart {...props} /> : part === "shortlist" ? <ShortlistPart {...props} /> : part === "confirm" ? <ConfirmPart {...props} /> : part === "deliveries" ? <DeliveriesPart {...props} /> : part === "chase" ? <ChasePart {...props} /> : <SharePart {...props} />}
      </div>
    </div>
  );
}

/**
 * The four tallies (R29 item 7) as `tallyOf` gives them, each apart and never summed (C6), then the two meters
 * against their floors (R11), then one line on what the member page shows for the same moment (`publicTally`).
 */
function Tallies({ board, fig, w, go }: PartProps) {
  const { t } = useLingui();
  const open = (part: PartKey) => () => go(part);
  const floors = fig.accept.floors;
  const sl = fig.tally.shortlisted;
  const shown = fig.shown;
  const floor = shown.floor;
  const shownLine = (offers: number, value: number | null) => {
    if (value === null) return t({ message: plural(offers, { one: `# offer, totals hidden below the public floor of ${floor}`, other: `# offers, totals hidden below the public floor of ${floor}` }), context: "the Store, Crowdpool: a tier the member page shows as a count only" });
    const total = w.money(value);
    return t({ message: plural(offers, { one: `# offer, ${total}`, other: `# offers, ${total}` }), context: "the Store, Crowdpool: a tier the member page shows in full" });
  };
  if (!board.settings.currency.trim()) {
    // design/STORE.md 2.16, "No currency set": one line and its door, never a row of zeros.
    return (
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`} data-crowdpool-no-currency="">
        <p className="text-sm text-foreground">{t({ message: "The campaign has no currency set yet, so there is no figure to work out.", context: "the Store, Crowdpool: the tallies before a currency is set" })}</p>
        <button type="button" className={BTN_SECONDARY} onClick={() => go("settings", "cp-field-currency")}>
          {t({ message: "Set the currency", context: "the Store, Crowdpool: the door to a blank setting" })}
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <KitTiles label={t({ message: "The tallies", context: "the Store, Crowdpool: the tallies' heading" })} id="cp-tallies">
        {fig.tiers.map((tier) => {
          const places = tier.places === null ? null : t({ message: plural(tier.places, { one: "# place", other: "# places" }), context: "the Store, Crowdpool: the places a tally holds" });
          const cash = w.money(tier.cashMinor);
          return (
            <KitTile
              key={tier.key}
              id={`crowdpool.${tier.key}`}
              name={w.tier[tier.key].name}
              value={<span data-crowdpool-tally-value={tier.key}>{w.money(tier.valueMinor)}</span>}
              line={
                <span data-crowdpool-tally-line={tier.key}>
                  {t({ message: plural(tier.offers, { one: `# offer, ${cash} of it cash`, other: `# offers, ${cash} of it cash` }), context: "the Store, Crowdpool: a tally's line" })}
                  {places ? `. ${places}` : ""}
                  {tier.awaitingMinor > 0 ? (
                    <span data-crowdpool-tally-awaiting={tier.key}>{`. ${t({ message: `${w.money(tier.awaitingMinor)} more awaits valuation`, context: "the Store, Crowdpool: stated value not yet counted in a tally (K19)" })}`}</span>
                  ) : null}
                  {tier.public ? ` · ${t({ message: "Public", context: "the Store, Crowdpool: a tally shown in public" })}` : ` · ${t({ message: "Admin only", context: "the Store, Crowdpool: a tally kept to the admin side" })}`}
                </span>
              }
              state="known"
              href={`/admin?place=store&view=crowdpool&part=${tallyPart(tier.key)}`}
              onOpen={open(tallyPart(tier.key))}
              where={tier.key === "delivered" ? t({ message: "Open the deliveries", context: "the Store, Crowdpool: where a tally goes" }) : tier.key === "offered" ? t({ message: "Open the offers", context: "the Store, Crowdpool: where a tally goes (W19)" }) : t({ message: "Open the shortlist", context: "the Store, Crowdpool: where a tally goes" })}
            />
          );
        })}
        <KitTile
          id="crowdpool.value-floor"
          name={t({ message: "Shortlisted value against its floor", context: "the Store, Crowdpool: a meter" })}
          value={<span data-crowdpool-meter="value">{t({ message: `${w.money(sl.valueMinor)} of ${w.wholeUp(floors.valueMinor)}`, context: "the Store, Crowdpool: a meter's value" })}</span>}
          line={t({ message: "Accept all needs both floors", context: "the Store, Crowdpool: a meter's line" })}
          state="known"
          meter={{ value: sl.valueMinor, max: floors.valueMinor }}
          href="/admin?place=store&view=crowdpool&part=shortlist"
          onOpen={open("shortlist")}
          where={t({ message: "Open the shortlist", context: "the Store, Crowdpool: where a tally goes" })}
        />
        <KitTile
          id="crowdpool.cash-floor"
          name={t({ message: "Shortlisted cash against its floor", context: "the Store, Crowdpool: a meter" })}
          value={<span data-crowdpool-meter="cash">{t({ message: `${w.money(sl.cashMinor)} of ${w.wholeUp(floors.cashMinor)}`, context: "the Store, Crowdpool: a meter's value" })}</span>}
          line={t({ message: "Cash is part of the value, never added to it", context: "the Store, Crowdpool: a meter's line" })}
          state="known"
          meter={{ value: sl.cashMinor, max: floors.cashMinor }}
          href="/admin?place=store&view=crowdpool&part=shortlist"
          onOpen={open("shortlist")}
          where={t({ message: "Open the shortlist", context: "the Store, Crowdpool: where a tally goes" })}
        />
      </KitTiles>
      <div className={`${CARD} space-y-1`} data-crowdpool-member-sees="">
        <p className="text-sm font-semibold text-foreground">{t({ message: "What the member page shows now", context: "the Store, Crowdpool: the public figures, same moment" })}</p>
        {fig.tiers.map((tier) => {
          const seen = shown[tier.key];
          return (
            <p key={tier.key} className={HINT} data-crowdpool-member-tier={tier.key}>
              {w.tier[tier.key].name}:{" "}
              {seen === null
                ? t({ message: "kept to the admin side", context: "the Store, Crowdpool: a tally the village does not show in public" })
                : shownLine(seen.offers, seen.valueMinor)}
            </p>
          );
        })}
        <p className={HINT}>
          {shown.waitingOnPerson === null
            ? t({ message: "Both pages read the same offers through the same tally, so the public figures agree with the tiles above.", context: "the Store, Crowdpool: under the public figures" })
            : t({ message: `Waiting on the person: ${shown.waitingOnPerson}. Both pages read the same offers through the same tally, so the public figures agree with the tiles above.`, context: "the Store, Crowdpool: under the public figures" })}
        </p>
      </div>
      <CashStillNeeded board={board} fig={fig} w={w} />
    </div>
  );
}

/**
 * Category by category, the share each open lot is asked for (K37 c): lots of one category share one minimum, so one
 * line each, a range where a lot sets its own. In the settings' category order. PURE.
 */
export function sharesByCategory(perLot: OpenPlaceCash["perLot"], categories: ReadonlyArray<{ id: string; label: string }>): Array<{ categoryId: string; label: string; open: number; lowMinor: number; highMinor: number }> {
  return categories
    .map((c) => {
      const lots = perLot.filter((l) => l.categoryId === c.id);
      const shares = lots.map((l) => l.shareMinor);
      return { categoryId: c.id, label: c.label, open: lots.length, lowMinor: shares.length ? Math.min(...shares) : 0, highMinor: shares.length ? Math.max(...shares) : 0 };
    })
    .filter((c) => c.open > 0);
}

/**
 * K37 (the coordinator, 14 Dec 2026): cash still needed is the target less the basis tier's PLEDGED cash, never cash that
 * arrived, and below the public floor the public figure leaves the tier's cash out. Stewards read it at both tiers, with
 * no floor, from the contract's `cashPerOpenPlace` (`fig.cashOpen`), and the share each open place is asked for.
 */
function CashStillNeeded({ board, fig, w }: Pick<PartProps, "board" | "fig" | "w">) {
  const { t } = useLingui();
  const tiers = [
    ["confirmed", fig.cashOpen.confirmed],
    ["shortlisted", fig.cashOpen.shortlisted],
  ] as const;
  const lots = board.settings.mode === "lots";
  return (
    <div className={`${CARD} space-y-2`} data-crowdpool-cash-needed="">
      <p className="text-sm font-semibold text-foreground">{t({ message: "Cash still needed", context: "the Store, Crowdpool: the cash target less the pledged cash (K37 c)" })}</p>
      <p className={HINT}>
        {t({ message: "The cash target less the cash pledged at each tier, never the cash that has arrived. Only stewards read it here, whatever the public floor.", context: "the Store, Crowdpool: what cash still needed is (K37 c)" })}
      </p>
      {tiers.map(([key, cash]) => {
        const needed = w.wholeUp(cash.cashStillNeededMinor);
        const open = t({ message: plural(cash.openPlaces, { one: "# open place", other: "# open places" }), context: "the Store, Crowdpool: a count of open places (K37 c)" });
        return (
          <div key={key} className="space-y-1" data-crowdpool-cash-needed-tier={key}>
            <p className="text-sm text-foreground" data-crowdpool-cash-needed-sum={key}>
              {t({ message: `${w.tier[key].name}: ${needed} still needed, ${open}.`, context: "the Store, Crowdpool: cash still needed at a tier (K37 c)" })}
            </p>
            {lots ? (
              <ul className="space-y-1">
                {sharesByCategory(cash.perLot, board.settings.categories).map((c) => {
                  const count = t({ message: plural(c.open, { one: "# open lot", other: "# open lots" }), context: "the Store, Crowdpool: a count of open lots (K37 c)" });
                  const low = w.wholeUp(c.lowMinor);
                  const high = w.wholeUp(c.highMinor);
                  return (
                    <li key={c.categoryId} className={HINT} data-crowdpool-cash-share={`${key}:${c.categoryId}`}>
                      {c.lowMinor === c.highMinor
                        ? t({ message: `${c.label}: ${low} a lot, ${count}`, context: "the Store, Crowdpool: each open lot's cash share in a category (K37 c)" })
                        : t({ message: `${c.label}: ${low} to ${high} a lot, ${count}`, context: "the Store, Crowdpool: open lots' cash shares in a category, a range (K37 c)" })}
                    </li>
                  );
                })}
              </ul>
            ) : cash.perSeatMinor !== null ? (
              <p className={HINT} data-crowdpool-cash-share={`${key}:seat`}>
                {t({ message: `${w.wholeUp(cash.perSeatMinor)} a place.`, context: "the Store, Crowdpool: each open place's cash share (K37 c)" })}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The saved filters (research REC-44): each count is the board's own list, read once (CrowdpoolFigures `chase`). */
function ChasePart({ board, fig, w, go }: PartProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState<ChaseKey>("answer");
  const facts = fig.facts;
  const nameOf = (offerId: string) => facts.get(offerId)?.names.join(", ") || t({ message: "An offer with no name on record", context: "the Store, Crowdpool: an offer whose people have no name" });
  const ids = fig.chase[open];
  const isOffers = open === "answer" || open === "person";
  return (
    <section className="space-y-4" aria-labelledby="cp-chase-h" data-crowdpool-chase="">
      <h3 id="cp-chase-h" tabIndex={-1} className="font-display text-xl text-card-foreground">{t({ message: "Chase lists", context: "the Store, Crowdpool: a section" })}</h3>
      <p className={HINT}>{t({ message: "Saved filters over the same offers and deliveries the rest of the room reads, so each count matches the board.", context: "the Store, Crowdpool: under chase lists" })}</p>
      <ul className="flex flex-wrap gap-2">
        {CHASE_KEYS.map((key) => (
          <li key={key}>
            <button type="button" className={BTN_SECONDARY} aria-pressed={open === key} onClick={() => setOpen(key)} data-crowdpool-chase-filter={key} data-count={fig.chase[key].length}>
              {w.chase[key].name}: {w.count(fig.chase[key].length)}
            </button>
          </li>
        ))}
      </ul>
      <p className={HINT}>{w.chase[open].line}</p>
      {!isOffers && fig.deliveries === null ? (
        <p className={HINT} data-crowdpool-chase-absent={open}>{t({ message: "Deliveries are not served by this village's server yet, so this list cannot be read.", context: "the Store, Crowdpool: a chase list over deliveries not served yet" })}</p>
      ) : ids.length === 0 ? (
        <p className="text-sm text-foreground" data-crowdpool-chase-empty={open}>{t({ message: "Nothing here now.", context: "the Store, Crowdpool: an empty chase list" })}</p>
      ) : (
        <ul className="space-y-2" data-crowdpool-chase-list={open}>
          {ids.map((id) => {
            if (isOffers) {
              const by = fig.confirmByOf.get(id);
              return (
                <li key={id} className={`${CARD} flex flex-wrap items-center justify-between gap-3`} data-crowdpool-chase-item={id}>
                  <span className="text-sm text-foreground">{nameOf(id)}</span>
                  {by ? <span className={HINT}>{t({ message: `Confirms by ${whenText(by, board.campaign.timeZone, w.locale)}`, context: "the Store, Crowdpool: an accepted offer's deadline" })}</span> : null}
                  <button type="button" className={BTN_SECONDARY} onClick={() => go(open === "answer" ? "offers" : "confirm", `cp-offer-${id}`)}>
                    {t({ message: "Open the offer", context: "the Store, Crowdpool: a chase list's door" })}
                  </button>
                </li>
              );
            }
            const d = (fig.deliveries ?? []).find((x) => x.row.id === id)!;
            return (
              <li key={id} className={`${CARD} flex flex-wrap items-center justify-between gap-3`} data-crowdpool-chase-item={id}>
                <span className="text-sm text-foreground">{nameOf(d.offerId)}: {w.part[d.partKind as keyof typeof w.part] ?? d.partKind}, {w.money(d.row.valueMinor)}</span>
                <span className={HINT}>{t({ message: `Due ${w.day(d.row.dueOn)}`, context: "the Store, Crowdpool: a delivery's date" })}</span>
                <button type="button" className={BTN_SECONDARY} onClick={() => go("deliveries", `cp-delivery-${id}`)}>
                  {t({ message: "Open the delivery", context: "the Store, Crowdpool: a chase list's door" })}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * K46 (a): the word's size, from its length, so it stays whole once turned (MEMBER's `testBannerFontSize`, copied: the
 * member pages and the room write the banner alike). "TEST" is min(30vw, 16rem); "PRUEBA" min(22vw, 16rem). PURE.
 */
export function testBannerFontSize(word: string): string {
  const letters = Math.max(1, Array.from(word).length);
  return `min(${Math.min(Math.floor(95 / (0.62 * letters + 0.5)), 30)}vw, 16rem)`;
}

/**
 * K46 (a): the diagonal TEST banner across the centre of a test campaign's room, as MEMBER draws it on the member pages
 * (`TestBanner.tsx`, copied): fixed to the screen and centred, ON TOP of the content and faint, so an opaque card
 * never hides it, and taking no press (`pointer-events-none`: a press reaches whatever is under it). It sits under the
 * site's header and any dialog (z-40). Screen readers read one line instead of the word. How faint is MEMBER's number
 * (0.14 since 27 Dec 2026, when the lead asked for a quieter word; `TestBanner.tsx` says why that one), and the room's
 * test holds this copy to MEMBER's classes and style, so the two cannot part.
 */
function TestBanner() {
  const { t } = useLingui();
  const word = t({ message: "TEST", context: "the Store, Crowdpool: the banner across a test campaign (K46); PRUEBA in Spanish" });
  return (
    <>
      <p className="sr-only" data-crowdpool-test-line="">
        {t({ message: "This is a test campaign.", context: "the Store, Crowdpool: a test campaign, read aloud once (K46, MEMBER's words)" })}
      </p>
      <div aria-hidden="true" data-crowdpool-test-banner="" className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center overflow-hidden select-none">
        <span className="font-display font-bold leading-none text-notice" style={{ fontWeight: 800, transform: "rotate(-30deg)", opacity: 0.14, whiteSpace: "nowrap", fontSize: testBannerFontSize(word) }}>
          {word}
        </span>
      </div>
    </>
  );
}
