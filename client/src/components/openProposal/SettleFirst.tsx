/**
 * WHAT TO SETTLE BEFORE ACCEPTING, together, above the buttons (23 Dec 2026). Each of these holds Accept back until somebody
 * ticks it, so they stand in one place and none hides behind the row the buttons are pinned to:
 *
 *   the terms not agreed yet     (OpenTalksWarning)
 *   the steps it has not been through, and every place taken   (BeforeAdopt)
 *   a role above its commitment limit   (OverLimitWarning)
 *
 * A GREY BUTTON SAYS WHY IT IS GREY. `WhatWaits` is the line above Accept that names what is left, in that same order, and a
 * press on it goes there. Nothing is ticked for anybody: each stays a person's own act, and the server asks for each too.
 */
import type { RenewalRisk } from "@shared/renewalPay";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { displayLocale } from "@/lib/displayLocale";
import { useDecideWords } from "./decideWords";
import { OpenTalksWarning, OverLimitWarning, type ServedDeciderOffer, type ServedOverLimit } from "./TermsWeOffer";

/** What is left before Adopt, for a decider (audit M10, B3): conversations not written up, roles with every seat taken. */
export interface ServedBeforeAdopt {
  /** The steps it has not been through (the lead, 30 Nov 2026: accepted at any step), and their sentences. */
  skipped?: string[];
  skippedWords?: string[];
  conversations: Array<{ roleId: string; role: string; unheld: boolean; words: string }>;
  seatsFull: Array<{ name: string; seats: number; taken: number }>;
  seatsWords: string | null;
  /** Above the role's commitment limit (the lead, 20 Nov 2026): a confirm step before Adopt. */
  overLimit?: ServedOverLimit | null;
  /** They hold one of the roles now: what accepting today would leave off their invoice (shared/renewalPay.ts). Asked on the press. */
  renewal?: RenewalRisk | null;
}

/** The decider's own ticks, one for each thing that can hold Accept back. */
export interface Settled {
  talks: boolean;
  steps: boolean;
  seat: boolean;
  limit: boolean;
}
export const NOTHING_SETTLED: Settled = { talks: false, steps: false, seat: false, limit: false };

interface Asked {
  agent?: unknown;
  offer?: ServedDeciderOffer | null;
  beforeAdopt?: ServedBeforeAdopt | null;
}

/** What still holds Accept back, in the order it is drawn. An agent is offered no terms, so none of a person's wait on it. */
export function leftToSettle(p: Asked, s: Settled): Array<keyof Settled> {
  const b = p.beforeAdopt;
  const out: Array<keyof Settled> = [];
  if (p.offer?.openTalks.length && !s.talks && !p.agent) out.push("talks");
  if (b?.skipped?.length && !s.steps) out.push("steps");
  if (b?.seatsFull.length && !s.seat) out.push("seat");
  if (b?.overLimit?.roles.length && !s.limit) out.push("limit");
  return out;
}

/** The ticks as the adopt route reads them. */
export const settledBody = (s: Settled): Record<string, true> => ({
  ...(s.talks ? { confirmOpenTalks: true as const } : {}),
  ...(s.seat ? { whenASeatOpens: true as const } : {}),
  ...(s.steps ? { confirmSkipped: true as const } : {}),
  ...(s.limit ? { confirmOverLimit: true as const } : {}),
});

export default function SettleFirst({ p, settled, onSettled }: { p: Asked; settled: Settled; onSettled: (s: Settled) => void }) {
  const tick = (key: keyof Settled) => (v: boolean) => onSettled({ ...settled, [key]: v });
  return (
    <div id="op-settle" tabIndex={-1} className="mt-3 grid scroll-mt-24 gap-3 empty:hidden focus:outline-none" data-settle-first="">
      {p.offer && !p.agent ? <OpenTalksWarning settings={p.offer.openTalks} confirmed={settled.talks} onConfirm={tick("talks")} /> : null}
      <BeforeAdopt left={p.beforeAdopt ?? null} forASeat={settled.seat} onForASeat={tick("seat")} anyway={settled.steps} onAnyway={tick("steps")} />
      <OverLimitWarning over={p.beforeAdopt?.overLimit} confirmed={settled.limit} onConfirm={tick("limit")} />
    </div>
  );
}

/** The line above a grey Accept: what it waits for, by name. Nothing once each is settled. */
export function WhatWaits({ left, id }: { left: ReadonlyArray<keyof Settled>; id: string }) {
  const { t } = useLingui();
  if (!left.length) return null;
  const words: Record<keyof Settled, string> = {
    talks: t({ message: "the open terms", context: "open proposal: what Accept waits for, in a list" }),
    steps: t({ message: "the steps it skips", context: "open proposal: what Accept waits for, in a list" }),
    seat: t({ message: "a role with no place free", context: "open proposal: what Accept waits for, in a list" }),
    limit: t({ message: "a role above its limit", context: "open proposal: what Accept waits for, in a list" }),
  };
  const what = new Intl.ListFormat(displayLocale(), { type: "conjunction" }).format(left.map((k) => words[k]));
  return (
    <a id={id} href="#op-settle" className="mb-2 flex min-h-11 items-center text-sm font-semibold text-foreground underline underline-offset-4" data-what-waits={left.join(" ")}>
      {t({ message: `To settle first: ${what}.`, context: "open proposal: the line above a grey Accept, then the list of what it waits for" })}
    </a>
  );
}

/**
 * WHAT IS LEFT BEFORE YOU ACCEPT (audit M10, B3; the lead, 30 Nov 2026): the steps it has not been through, each
 * named, with the deliberate tick to accept it anyway ("we can accept a proposal at any step (it's up to us)"); each
 * conversation not written up, by role, with a door to the chart when nobody holds that role; and, when every seat of
 * a role is taken, the seat count and the deliberate choice to accept for when a seat opens. Accept stays disabled
 * until each is ticked, so it never answers a refusal the page could have shown.
 */
function BeforeAdopt({ left, forASeat, onForASeat, anyway, onAnyway }: { left: ServedBeforeAdopt | null; forASeat: boolean; onForASeat: (v: boolean) => void; anyway: boolean; onAnyway: (v: boolean) => void }) {
  const DW = useDecideWords();
  const { t } = useLingui();
  // Said by the page in its reader's language, from what the server names; its own English only for a step this page does not know.
  const skipped = (left?.skipped ?? []).map((s, i) => (DW.skips as Record<string, string | undefined>)[s] ?? left?.skippedWords?.[i] ?? "").filter(Boolean);
  if (!left || (!skipped.length && !left.conversations.length && !left.seatsFull.length)) return null;
  return (
    <div className="rounded-xl border-2 border-notice/60 bg-card p-4" data-before-adopt="">
      <p className="font-semibold text-foreground">{DW.leftHeading}</p>
      {skipped.length > 0 && (
        <div className="mt-2" data-skipped-steps={(left.skipped ?? []).join(" ")}>
          {skipped.map((line) => (
            <p key={line} className="text-sm text-foreground">{line}</p>
          ))}
          <p className="mt-1 text-sm text-foreground">{DW.skipsAsk}</p>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={anyway} onChange={(e) => onAnyway(e.target.checked)} className="size-5" data-accept-anyway="" />
            {DW.skipsYes}
          </label>
        </div>
      )}
      {left.conversations.length > 0 && (
        <ul className="mt-2 grid gap-2 text-sm text-foreground">
          {left.conversations.map((c) => (
            <li key={c.roleId} data-conversation-left={c.unheld ? "unheld" : "missing"}>
              {c.unheld ? DW.conversationUnheld(c.role) : DW.conversationMissing(c.role)}
              {c.unheld && (
                <>
                  {" "}
                  <Link href="/map/circles" className="font-semibold text-notice underline underline-offset-2">
                    {DW.chartLink}
                  </Link>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {left.seatsFull.length > 0 && (
        <div className="mt-2" data-seats-full="">
          <p className="text-sm text-foreground">{DW.seatsFull(left.seatsFull)}</p>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={forASeat} onChange={(e) => onForASeat(e.target.checked)} className="size-5" />
            {t`Accept them for when a place opens`}
          </label>
        </div>
      )}
    </div>
  );
}
