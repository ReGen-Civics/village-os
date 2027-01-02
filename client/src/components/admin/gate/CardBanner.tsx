/**
 * THE CARD'S STATUS LINE (the lead, 11 Dec 2026): one line on every card's front with the latest step, when, and who
 * acts next, e.g. "First reply sent · 2 days ago · Next: you, book the first conversation".
 *
 * Its colour says who acts (shared/gateBoard.ts `bannerToneOf`): the reader's own move and the team's in the warm "your
 * move" colour, the applicant's neutral, the circle's in the garden's living green, and amber once a card has waited
 * on the village more than seven days. The colour is never the only sign: the words say who acts, and a late card says
 * "waiting 9 days". The days count from what the village promised, never from the arrival alone (`waitsSince`): a role
 * whose review opens on 27 December waits on nobody before it, and the line says that day.
 *
 * WHO ACTS IS NEVER GUESSED (23 Dec 2026). "You" stands only where something is due from the reader now (`mine`,
 * shared/myNextStep.ts `waitingOf`), and it names that very act. A card that waits on the applicant names the applicant,
 * and one that waits on both names both. It read "Next: you, references and a time to talk" on a card nobody but the
 * applicant could move, because it took everything a person may do for something they had to.
 *
 * It reads what the board already has: the gate-cards read's latest step (`latest`), the desk's stage (`who`,
 * `primary`, `waits`, `turn`) and the reader's own next steps. It orders nothing and hides nothing.
 */
import "./gate.css";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { PrimaryAction, TalkTurn, TrackStage, WaitsOn } from "@shared/applicantOnboarding";
import { bannerToneOf, waitsSince, type LatestStep } from "@shared/gateBoard";
import type { WaitingAct } from "@shared/myNextStep";
import type { Door } from "./cardDoor";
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

/** The turns nobody acts on until a day that is set, which the line says in place of an act. */
type SetDay = "ahead" | "opens";
const isSetDay = (turn: TalkTurn): turn is SetDay => turn === "ahead" || turn === "opens";
/** What the open conversation needs, by whose turn it is, after the name of whoever does it. */
const TALK_ACT: Record<Exclude<TalkTurn, SetDay>, MessageDescriptor> = {
  unheld: msg({ message: "seat somebody to talk with them", context: "admin gate card status line, the next act after who does it: nobody holds the conversation's role" }),
  books: msg({ message: "book a time to talk", context: "admin gate card status line, the next act after who does it: the applicant's part" }),
  writes: msg({ message: "send them times to talk", context: "admin gate card status line, the next act after who does it: nobody can book, so the interviewer writes with times" }),
  held: msg({ message: "write up the conversation", context: "admin gate card status line, the next act after who does it: the call has been held" }),
};

/** What is due from the reader, after "Next: you,". Keyed by the union, so a new act cannot draw an empty line. */
const YOUR_ACT: Record<WaitingAct, MessageDescriptor> = {
  review: NEXT_ACT.review!,
  first_reply: NEXT_ACT.first_reply!,
  write_times: TALK_ACT.writes,
  fill_role: TALK_ACT.unheld,
  score: TALK_ACT.held,
  shortlist: NEXT_ACT.shortlist!,
  ask_references: NEXT_ACT.ask_references!,
  claim: msg({ message: "take on a reference", context: "admin gate card status line, what is due from the reader: a reference nobody has taken on" }),
  follow_up: msg({ message: "follow up your reference", context: "admin gate card status line, what is due from the reader: the reference they took on" }),
  add_final: NEXT_ACT.add_final!,
  consent: msg({ message: "say whether you consent", context: "admin gate card status line, what is due from the reader: their circle asks them" }),
  decide: NEXT_ACT.decide!,
};
/** The acts that are the open conversation's, not the stage's own. */
const ABOUT_THE_TALK: ReadonlySet<WaitingAct> = new Set<WaitingAct>(["write_times", "fill_role", "score"]);

/** The applicant's part, where it depends on what else is open. */
const THEIR_REFERENCES = msg({ message: "their references", context: "admin gate card status line, the next act after who does it: the applicant adds their references, and has no time to book" });
const THEIR_ANSWER = msg({ message: "answer our counter-offer", context: "admin gate card status line, the next act after who does it: the applicant's part at Agreement" });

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

/** "Thu 14 Jan, 10:00": the day and time a call was booked for, in the reader's own zone. */
export function callOn(iso: string | null | undefined, locale?: string): string {
  const at = Date.parse(iso ?? "");
  if (Number.isNaN(at)) return "";
  return new Intl.DateTimeFormat(locale ?? i18n.locale ?? undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at);
}

/** "27 December": the day a role's review opens, a civil day the server sends as its first moment. */
export function opensOn(iso: string | null | undefined, locale?: string): string {
  const at = Date.parse(iso ?? "");
  return Number.isNaN(at) ? "" : new Intl.DateTimeFormat(locale ?? i18n.locale ?? undefined, { day: "numeric", month: "long", timeZone: "UTC" }).format(at);
}

export interface BannerFacts {
  firstName: string;
  /** Whose move it is, in the walkthrough's words. */
  who: string;
  /** What is due from this reader now, or null: the first of their waiting acts (shared/myNextStep.ts `waitingOf`). */
  mine: WaitingAct | null;
  primary: PrimaryAction | null;
  waits: WaitsOn;
  stage?: TrackStage;
  /** Whose turn the conversation in play is, who on our side acts on it, and the time said for its call (`Track`). */
  turn?: TalkTurn | null;
  talk?: string | null;
  callAt?: string | null;
  /** When its role's review opens, or opened. */
  opens?: string | null;
  /** The reader holds the conversation in play. */
  withYou?: boolean;
  /** The latest step, when the review has taken one. */
  latest: LatestStep | null;
  /** The day it arrived, for a card with no step yet. */
  arrived: string | null;
}

/** Whoever moves the card next, and what they do: the stage's own act, and the conversation open beside it. */
interface Mover {
  about: "stage" | "talk";
  who: string;
  act: MessageDescriptor | null;
}

/** Everybody the card waits on, the stage's act first. The reader's own part is named by its own act, in place of theirs. */
function moversOf(f: BannerFacts): Mover[] {
  const turn = f.turn ?? null;
  const talking = f.primary === "conversation" || f.primary === "final_conversation";
  const out: Mover[] = [];
  if (f.primary === "wait_applicant") out.push({ about: "stage", who: f.firstName, act: f.stage === "agreement" ? THEIR_ANSWER : turn === null || turn === "books" ? NEXT_ACT.wait_applicant : THEIR_REFERENCES });
  else if (f.primary === "send_to_circle") out.push({ about: "stage", who: f.firstName, act: NEXT_ACT.send_to_circle });
  else if (!talking || turn === null) out.push({ about: "stage", who: whoOnCard(f.who), act: f.primary ? NEXT_ACT[f.primary] : null });
  // The conversation: the stage's own act while it is in our review or the final one, and beside the references.
  if (turn && !isSetDay(turn) && !(turn === "books" && f.primary === "wait_applicant")) out.push({ about: "talk", who: turn === "books" ? f.firstName : whoOnCard(f.talk ?? f.who), act: TALK_ACT[turn] });
  if (f.mine) {
    const me: Mover = { about: ABOUT_THE_TALK.has(f.mine) ? "talk" : "stage", who: i18n._(msg({ message: "you", context: "admin gate card status line, the reader acts next" })), act: YOUR_ACT[f.mine] };
    // Theirs stands in place of the team's own line for it. The applicant's part is never dropped, and neither is the
    // stage's act where the circle asks the reader something beside it.
    const beside = f.mine === "consent" && f.waits !== "circle";
    const at = beside ? -1 : out.findIndex((m) => m.about === me.about && m.who !== f.firstName);
    if (at >= 0) out.splice(at, 1);
    out.unshift(me);
  }
  return out;
}

/** The line's parts and its tone, for the card and its test: `lines` says who acts, the reader's own part first. PURE but for the reader's language. */
export function bannerOf(f: BannerFacts, nowMs: number): { tone: ReturnType<typeof bannerToneOf>; said: string; ago: string; lines: string[]; next: string; late: number | null } {
  const stepAt = f.latest?.at ?? f.arrived;
  const since = waitsSince({ latest: f.latest?.at ?? null, arrived: f.arrived, opens: f.opens, heldAt: f.turn === "held" ? f.callAt : null });
  const tone = bannerToneOf({ yours: f.mine !== null, waits: f.waits, since }, nowMs);
  const said = i18n._(f.latest ? STEP_DONE[f.latest.kind] : STEP_DONE.confirmed);
  const ago = agoOf(stepAt, nowMs);
  const line = (m: Mover, first: boolean): string => {
    const actor = m.who;
    const what = m.act ? i18n._(m.act) : "";
    if (!actor) return "";
    if (!first) return what ? i18n._(msg({ message: `${actor}, ${what}`, context: "admin gate card status line: somebody else who acts at the same time, then what they do" })) : actor;
    return what
      ? i18n._(msg({ message: `Next: ${actor}, ${what}`, context: "admin gate card status line: who acts next, then what they do" }))
      : i18n._(msg({ message: `Next: ${actor}`, context: "admin gate card status line: who acts next" }));
  };
  // Before its role's review opens the day stands in place of the team's own act: nobody owes one yet.
  const day = f.waits === "day" && f.turn !== "ahead" && Date.parse(f.opens ?? "") > nowMs ? opensOn(f.opens) : "";
  const next = day ? [i18n._(msg({ message: `Review opens ${day}`, context: "admin gate card status line: nothing is due or booked before the role's review opens, on this day" }))] : moversOf(f).map((m, n) => line(m, n === 0)).filter(Boolean);
  if (f.turn === "ahead") {
    const day = callOn(f.callAt);
    const role = f.talk ? whoOnCard(f.talk) : "";
    next.push(
      f.withYou
        ? i18n._(msg({ message: `Talks with you on ${day}`, context: "admin gate card status line: a call is booked with the reader, on this day" }))
        : role
          ? i18n._(msg({ message: `Talks with ${role} on ${day}`, context: "admin gate card status line: a call is booked with the holder of this role, on this day" }))
          : i18n._(msg({ message: `A call is booked for ${day}`, context: "admin gate card status line: a call is booked on this day" })),
    );
  }
  return { tone, said, ago, lines: next, next: next.join(" · "), late: tone === "late" ? daysSince(since, nowMs) : null };
}

/**
 * The line itself. `door`: where the reader's own act is done, so what is due from them is one press from any card, with
 * how many more wait after it. `short` (the kanban) leaves the latest step to the line's title: the column says the stage.
 */
export default function CardBanner({ facts, nowMs, door = null, more = 0, short = false }: { facts: BannerFacts; nowMs: number; door?: Door | null; more?: number; short?: boolean }) {
  // Subscribed to the reader's language, so the line follows a switch (the macro's hook, as every Gate file uses).
  const { t } = useLingui();
  const b = bannerOf(facts, nowMs);
  const days = b.late ?? 0;
  const before = [b.said, b.ago].filter(Boolean).join(" · ");
  const [first, ...rest] = b.lines;
  const mine = facts.mine !== null && !!door;
  const after = [...(mine ? rest : b.lines), ...(more ? [t({ message: `and ${more} more`, context: "admin gate card status line: more acts wait on the reader after the one named" })] : [])];
  return (
    <p className="gate-banner" data-gate-banner={b.tone} data-gate-banner-kind={facts.latest?.kind ?? "confirmed"} title={short ? before : undefined}>
      <span>
        {short ? "" : `${before}${b.lines.length ? " · " : ""}`}
        {mine ? <a className="gate-banner-act" {...door!} data-gate-your-step={facts.mine!}>{first}</a> : null}
        {mine && after.length ? " · " : ""}
        {after.join(" · ")}
      </span>
      {b.late !== null ? (
        <span className="gate-banner-late" data-gate-banner-late={days}>
          {t({ message: `Waiting ${days} days`, context: "admin gate card status line: the card has waited on the village longer than it should" })}
        </span>
      ) : null}
    </p>
  );
}
