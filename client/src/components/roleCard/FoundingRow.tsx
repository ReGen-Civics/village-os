/**
 * ONE OPEN FOUNDING ROLE ON THE TEAM SHEET, CLOSED (FoundingLineup.tsx): its painting, its status pill, its name, its
 * aim, its pay split, the apply-by date and the facts, how full it is, the domains it holds and the related roles it
 * will onboard, with "Read the card". Opened, its card sits inside the same frame (the lead, 21 Nov 2026).
 *
 * THE LOOK THE LEAD CHOSE (23 Nov 2026, after the phase 1 options):
 *   - the painting: on a phone a 4:3 band across the top, the whole subject in frame and the words at the full card
 *     width; from 640px a side panel down the card's left edge, full height and edge to edge, as the Upcoming roles
 *     cards draw theirs. The paintings are 720x960, so both crops stay sharp.
 *   - the status pill says the kind ("Open paid role", "Open role"), and the pay split shows as a thin bar with a
 *     one-line legend in place of the old "Open paid role ·" line (PaySplitMini.tsx); a volunteer role says so.
 *   - b2: circle, commitment and place on one line with their signs. The apply-by date left its small gold tile for a
 *     stamp (the lead, 24 Nov 2026, ApplyByStamp.tsx): a line of plain text under "Read the card" from 1024px (26 Nov 2026: once a tilted seal), and a ribbon
 *     across the painting's top edge below that, both in the village's true gold (the dash gold, never `notice`, which a village may tint the colour
 *     of its buttons).
 *   - b1: the related roles as wrapping chips (lineupParts.tsx).
 */
import { lazy, Suspense, type ReactNode } from "react";
import { ArrowRight, Clock} from "lucide-react";
import { MushroomNetwork, SeedPin } from "@/components/sacred/living";
import { useLingui } from "@lingui/react/macro";
import type { RoleFill } from "@shared/commitmentRange";
import type { ShareNames } from "@shared/contributionToken";
import type { PayShare } from "@shared/roleCardSections";
import ArtImage from "@/components/roleDraft/ArtImage";
import { Domains, FillMeter, OpenPill, ToBeAdded } from "./lineupParts";
import { comingSoonSeat, filledSeat, pillKind, type ApplyByParts, type FrontKind, type FrontPay } from "./frontWords";
import { ApplyByRibbon, ApplyByStamp } from "./ApplyByStamp";
import PaySplitMini from "./PaySplitMini";
import NoCeilingNote, { ApplyByPassedNote } from "@/components/roleEdit/NoCeilingNote";

// The role page's own "Copy link" (Rye, 11 Dec 2026: "yes add copy link"), its own chunk as on the page and the opened row.
const SeatLinkCopy = lazy(() => import("./SeatLinkCopy"));

export interface FoundingRowProps {
  id: string;
  name: string;
  aim: string | null;
  art: string | null;
  /** The role's kind for its pill and its split: paid, volunteer, or not said. */
  kind: FrontKind | null;
  /** The pay shape in force (the card's own, else the village's), drawn small for a paid role. */
  payShape: readonly PayShare[];
  shareNames: ShareNames;
  /**
   * The role's pay at the top of the card (the lead, 1 Dec 2026): "Up to $6,000 a month" and each part's amount, from
   * the card's own ceiling for a reader who receives it (frontWords.ts `frontPay`); null shows the percents only.
   */
  pay?: FrontPay | null;
  /** "Volunteer role", for a volunteer role. */
  volunteer: string | null;
  /** The last day to apply in the stamp's pieces (frontWords.ts `applyByParts`); null for none or one gone by. */
  applyBy: ApplyByParts | null;
  /** The last day to apply once it has gone by, in words (frontWords.ts `applyByPassed`), for the people who may edit the card. */
  passed?: string | null;
  circle: string | null;
  commitment: string | null;
  where: string | null;
  fill: RoleFill | null;
  seat: Record<string, any>;
  toBeAdded: ReadonlyArray<{ id: string; name: string }>;
  onOpenAdded?: (id: string) => void;
  here: boolean;
  cardSlot: ReactNode;
  onOpen: () => void;
  cardId: string;
  /** Its own page, `/roles/<slug>`, which the card's "Copy link" copies; none, no link. */
  path?: string;
  /** This paid role's card sets no pay ceiling: true only from the list an ADMIN is sent (the lead, 1 Dec 2026). */
  noCeiling?: boolean;
  /** After the card is saved from one of its notes, so the page reads the team again. */
  onCeilingSaved?: () => void;
}

/**
 * The facts grouped (b2): circle, commitment and place as one quiet line, each with its own sign, at 14px. The apply-by
 * date is the stamp's now (ApplyByStamp.tsx).
 */
export function FactsGrouped({ circle, commitment, where }: { circle: string | null; commitment: string | null; where: string | null }) {
  const facts = [
    [MushroomNetwork, circle],
    [Clock, commitment],
    [SeedPin, where],
  ].filter((f): f is [typeof MushroomNetwork, string] => !!f[1]);
  if (facts.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-card-foreground" data-front-facts="">
      {facts.map(([Icon, f]) => (
        <li key={f} className="inline-flex items-center gap-1.5">
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {f}
        </li>
      ))}
    </ul>
  );
}

export default function FoundingRow(p: FoundingRowProps) {
  const { t } = useLingui();
  // A coming-soon role featured here says it is upcoming and gives no last day to apply: its card's act is the
  // waitlist, so the row may not call it open (Nikita's QA, 9 Dec 2026).
  // A role its holders cover says so, and gives no last day either (the roles e2e pass, 9 Dec 2026).
  const soon = comingSoonSeat(p.seat);
  const filled = filledSeat(p.seat, p.fill);
  const applyBy = soon || filled ? null : p.applyBy;
  const frame = `rounded-2xl border-2 bg-card shadow-sm ${p.here && p.cardSlot ? "border-notice" : "border-notice/50"}`;
  return (
    <li className={`overflow-hidden ${frame}`} data-role-frame={p.id}>
      <div className={`grid sm:grid-cols-[13rem_minmax(0,1fr)] ${p.here ? "bg-notice/10" : ""}`}>
        {/* Below 1024px the last day to apply rides with the painting: a ribbon across its top edge, above it, so the
            whole subject stays in frame. */}
        <div className="flex flex-col border-b border-notice/30 sm:min-h-full sm:border-b-0 sm:border-r">
          {applyBy && <ApplyByRibbon parts={applyBy} className="lg:hidden" />}
          <div className="relative aspect-[4/3] sm:aspect-auto sm:flex-1">
            <ArtImage portrait src={p.art} className="absolute inset-0" imgClassName="object-[50%_35%]" />
          </div>
        </div>
        <div className="grid min-w-0 gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-w-0">
            <OpenPill kind={pillKind(p.kind, soon, filled)} />
            {/* THE PAY AT THE TOP (the lead, 1 Dec 2026, layout A): in the village's gold, under the pill, above the name. */}
            {p.kind === "paid" && p.pay ? (
              <p className="mt-1.5 font-display text-xl text-dash-gold" data-front-pay="">
                {p.pay.headline}
              </p>
            ) : null}
            {/* A heading, so a screen reader can move from role to role (the group's heading is an h2). */}
            <h3 className="mt-1 font-display text-2xl leading-snug text-card-foreground sm:text-3xl">{p.name}</h3>
            {p.aim ? <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{p.aim}</p> : null}
            {p.kind === "paid" && <PaySplitMini shape={p.payShape} names={p.shareNames} pay={p.pay ?? null} className="mt-2.5" />}
            {p.volunteer && (
              <p className="mt-1.5 text-sm font-semibold text-card-foreground" data-front-kind="">
                {p.volunteer}
              </p>
            )}
            {p.kind === "paid" && p.noCeiling && <NoCeilingNote roleId={p.id} onSaved={p.onCeilingSaved} className="mt-1" />}
            {p.passed && !soon && !filled && <ApplyByPassedNote roleId={p.id} day={p.passed} onSaved={p.onCeilingSaved} className="mt-1" />}
            <FactsGrouped circle={p.circle} commitment={p.commitment} where={p.where} />
            {p.fill && <FillMeter f={p.fill} />}
            <Domains seat={p.seat} />
            <ToBeAdded roles={p.toBeAdded} onOpen={p.onOpenAdded} />
          </div>
          <div className="grid gap-10 lg:justify-items-center">
          <div className="grid gap-2 lg:justify-items-center">
          <button
            type="button"
            onClick={p.onOpen}
            aria-expanded={p.here}
            aria-controls={p.cardId}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-notice bg-notice px-4 font-semibold text-background hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:w-auto"
            data-founding-role={p.id}
          >
            {t({ message: "Read the card", context: "team sheet: open this role's card" })}
            <span className="sr-only">{`: ${p.name}`}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </button>
          {/* The role's own page as a link, the same one its page and its opened card copy, with its "copied" line. From
              1024px a fixed width, so the line wraps and never moves the button beside it. */}
          {p.path && (
            <Suspense fallback={null}>
              <div className="lg:w-56 lg:text-center" data-front-copy-link={p.id}>
                <SeatLinkCopy path={p.path} seatName={p.name} bare />
              </div>
            </Suspense>
          )}
          </div>
          {/* From 1024px the card's right column is empty under the button: the last day to apply, as plain text, stands there. */}
          {applyBy && <ApplyByStamp parts={applyBy} className="hidden lg:block" />}
          </div>
        </div>
      </div>
      {p.here && p.cardSlot ? (
        <div className="p-2 sm:p-3" data-card-inline="">
          {p.cardSlot}
        </div>
      ) : null}
    </li>
  );
}
