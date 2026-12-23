/**
 * THE CARD'S STATUS LINE (the lead, 11 Dec 2026): one line on every card's front with the latest step, when, and who
 * acts next, e.g. "First reply sent · 2 days ago · Next: you, book the first conversation".
 *
 * Its colour says who acts (shared/gateBoard.ts `bannerToneOf`): the reader's own move and the team's in the warm "your
 * move" colour, the applicant's neutral, the circle's in the garden's living green, and amber once a card has waited
 * on the village more than seven days. The colour is never the only sign: the words say who acts, and a late card says
 * "waiting 9 days".
 *
 * It reads what the board already has: the gate-cards read's latest step (`latest`), the desk's stage (`who`,
 * `primary`, `waits`) and "waits on me" (`yours`). It orders nothing and hides nothing.
 */
import "./gate.css";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { PrimaryAction } from "@shared/applicantOnboarding";
import { bannerToneOf, LATE_AFTER_DAYS, type LatestStep, type WaitsOn } from "@shared/gateBoard";
import { whoOnCard } from "./comingInModel";

/** Each step as the status line says it happened. Keyed by the union, so a new step kind cannot draw an empty line. */
const STEP_DONE: Record<LatestStep["kind"], MessageDescriptor> = {
  confirmed: msg({ message: "Received", context: "admin gate card status line, the latest step: the application arrived" }),
  first_reply: msg({ message: "First reply sent", context: "admin gate card status line, the latest step" }),
  review: msg({ message: "Review started", context: "admin gate card status line, the latest step" }),
  invited: msg({ message: "Invitation sent", context: "admin gate card status line, the latest step" }),
  not_invited: msg({ message: "Not invited", context: "admin gate card status line, the latest step" }),
  interview: msg({ message: "Conversation written up", context: "admin gate card status line, the latest step" }),
  scores_in: msg({ message: "Conversations done", context: "admin gate card status line, the latest step" }),
  consent: msg({ message: "The circle was asked", context: "admin gate card status line, the latest step: the circle's consent round opened" }),
  decided: msg({ message: "Decided", context: "admin gate card status line, the latest step" }),
  first_cycle: msg({ message: "First cycle", context: "admin gate card status line, the latest step" }),
  cleared: msg({ message: "Cleared", context: "admin gate card status line, the latest step" }),
  shortlist: msg({ message: "Shortlist answered", context: "admin gate card status line, the latest step" }),
  refs_asked: msg({ message: "References asked for", context: "admin gate card status line, the latest step" }),
  refs_given: msg({ message: "References given", context: "admin gate card status line, the latest step" }),
  to_circle: msg({ message: "Sent to the circle", context: "admin gate card status line, the latest step" }),
  stage_mail: msg({ message: "Letter sent", context: "admin gate card status line, the latest step" }),
  start_now: msg({ message: "Start now", context: "admin gate card status line, the latest step" }),
  booked: msg({ message: "Conversation booked", context: "admin gate card status line, the latest step" }),
  unbooked: msg({ message: "Booking cancelled", context: "admin gate card status line, the latest step" }),
  wrote: msg({ message: "Wrote to them", context: "admin gate card status line, the latest step" }),
  reopened: msg({ message: "Shortlist reopened", context: "admin gate card status line, the latest step" }),
  reissued: msg({ message: "Invitation made again", context: "admin gate card status line, the latest step" }),
  ref_claimed: msg({ message: "Reference claimed", context: "admin gate card status line, the latest step" }),
  to_village: msg({ message: "Put to the village", context: "admin gate card status line, the latest step" }),
  offline_to: msg({ message: "Moved on, done offline", context: "admin gate card status line, the latest step: a decider moved it to the decision because the steps before were done offline" }),
  offline_undo: msg({ message: "Offline move undone", context: "admin gate card status line, the latest step" }),
  roles_changed: msg({ message: "Roles changed", context: "admin gate card status line, the latest step: the applicant changed the roles they apply for" }),
  moved_on: msg({ message: "Moved on, letter sent", context: "admin gate card status line, the latest step: a reviewer moved it on to a later step, the steps before done offline, and the new step's letter went" }),
};

/** The next act, short, after the name of whoever does it ("Next: Ops Steward, first reply"). Keyed by the union. */
const NEXT_ACT: Record<PrimaryAction, MessageDescriptor | null> = {
  review: msg({ message: "read the application", context: "admin gate card status line, the next act after who does it" }),
  first_reply: msg({ message: "first reply", context: "admin gate card status line, the next act after who does it" }),
  shortlist: msg({ message: "shortlist or not", context: "admin gate card status line, the next act after who does it" }),
  conversation: msg({ message: "the conversation", context: "admin gate card status line, the next act after who does it" }),
  ask_references: msg({ message: "ask for references", context: "admin gate card status line, the next act after who does it" }),
  wait_applicant: msg({ message: "references and a time to talk", context: "admin gate card status line, the next act after who does it: the applicant's part" }),
  follow_up: msg({ message: "follow up the references", context: "admin gate card status line, the next act after who does it" }),
  add_final: msg({ message: "add the final conversation", context: "admin gate card status line, the next act after who does it" }),
  final_conversation: msg({ message: "the final conversation", context: "admin gate card status line, the next act after who does it" }),
  send_to_circle: msg({ message: "send it to the circle", context: "admin gate card status line, the next act after who does it: the applicant's part" }),
  decide: msg({ message: "accept or decline", context: "admin gate card status line, the next act after who does it" }),
  welcome: msg({ message: "welcome them", context: "admin gate card status line, the next act after who does it" }),
  none: null,
};

/** "today", "yesterday", "2 days ago", in the reader's language. "" with no date. */
export function agoOf(iso: string | null | undefined, nowMs: number, locale?: string): string {
  const at = Date.parse(iso ?? "");
  if (Number.isNaN(at)) return "";
  const days = Math.max(0, Math.floor((nowMs - at) / 86_400_000));
  return new Intl.RelativeTimeFormat(locale ?? i18n.locale ?? undefined, { numeric: "auto" }).format(-days, "day");
}

/** Whole days since a time, or null with none. */
const daysSince = (iso: string | null, nowMs: number): number | null => {
  const at = Date.parse(iso ?? "");
  return Number.isNaN(at) ? null : Math.max(0, Math.floor((nowMs - at) / 86_400_000));
};

export interface BannerFacts {
  firstName: string;
  /** Whose move it is, in the walkthrough's words. */
  who: string;
  yours: boolean;
  primary: PrimaryAction | null;
  waits: WaitsOn;
  /** The latest step, when the review has taken one. */
  latest: LatestStep | null;
  /** The day it arrived, for a card with no step yet. */
  arrived: string | null;
}

/** The line's parts and its tone, for the card and its test. PURE but for the reader's language. */
export function bannerOf(f: BannerFacts, nowMs: number): { tone: ReturnType<typeof bannerToneOf>; said: string; ago: string; next: string; late: number | null } {
  const since = f.latest?.at ?? f.arrived;
  const tone = bannerToneOf({ yours: f.yours, waits: f.waits, since }, nowMs);
  const said = i18n._(f.latest ? STEP_DONE[f.latest.kind] : STEP_DONE.confirmed);
  const ago = agoOf(since, nowMs);
  const act = f.primary ? NEXT_ACT[f.primary] : null;
  const actor = f.yours
    ? i18n._(msg({ message: "you", context: "admin gate card status line, the reader acts next" }))
    : f.waits === "applicant"
      ? f.firstName
      : whoOnCard(f.who);
  const what = act ? i18n._(act) : "";
  const next = !actor && !what
    ? ""
    : what
      ? i18n._(msg({ message: `Next: ${actor}, ${what}`, context: "admin gate card status line: who acts next, then what they do" }))
      : i18n._(msg({ message: `Next: ${actor}`, context: "admin gate card status line: who acts next" }));
  return { tone, said, ago, next, late: tone === "late" ? daysSince(since, nowMs) : null };
}

export default function CardBanner({ facts, nowMs }: { facts: BannerFacts; nowMs: number }) {
  // Subscribed to the reader's language, so the line follows a switch (the macro's hook, as every Gate file uses).
  const { t } = useLingui();
  void t;
  const b = bannerOf(facts, nowMs);
  const days = b.late ?? 0;
  const parts = [b.said, b.ago, b.next].filter(Boolean);
  return (
    <p className="gate-banner" data-gate-banner={b.tone} data-gate-banner-kind={facts.latest?.kind ?? "confirmed"}>
      <span>{parts.join(" · ")}</span>
      {b.late !== null ? (
        <span className="gate-banner-late" data-gate-banner-late={days}>
          {i18n._(msg({ message: `Waiting ${days} days, more than ${LATE_AFTER_DAYS}`, context: "admin gate card status line: the card has waited on the village longer than a week" }))}
        </span>
      ) : null}
    </p>
  );
}
