// A value import of the runtime, used below: the build compiles the English of a file that imports it and fails on a file
// that only uses `msg` (client/src/i18n/precompileEnglish.ts).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { stageLetter } from "@shared/applicantStageLetters";
import { wordsIn } from "@shared/applicantWords";
import type { PrimaryAction } from "@shared/applicantOnboarding";
import type { ActKind } from "@/components/kit/KitAct";

/**
 * EVERY PRESS ON AN APPLICATION'S PATH, AS DATA (design/GATE.md 2.5, step 3 of 5.3): the route it runs, who may press it,
 * what it does and who is told, said BEFORE the press. Pure: nothing is fetched here and nothing is pressed here. The
 * press itself stays where it is (the deciders' page's own controls, through their own routes as the person); this file
 * is what the Next act panel says about it.
 *
 * THE LETTER'S SUBJECT IS READ FROM THE LETTER FILES, NEVER TYPED TWICE: `wordsIn(...)` (shared/applicantWords.ts) and
 * `stageLetter(...)` (shared/applicantStageLetters.ts) are the very functions the email goes out through, so a subject
 * edited there is edited here. gateActs.test.ts holds that no subject is written in this file.
 *
 * The subject is the English one: the email goes in the applicant's own language, and the panel reads for the team.
 */

/** The flags the walkthrough read (`you`) and the proposal read (`you`) serve: who may press which act. */
export type ActPower = "mayFirstReply" | "mayShortlist" | "mayAskReferences" | "mayAddFinal" | "maySendToCircle" | "mayAdopt" | "mayDecline" | "mayReview";

/** The acts with a press the Gate's panel can say before it is pressed. Only the weighty kinds: each of these sends a letter, lets someone in, or ends something. */
export type GateActKey = "first_reply" | "shortlist" | "ask_references" | "add_final" | "send_to_circle" | "adopt" | "decline" | "invite" | "not_invited";

/** What the panel needs to say an act in this application's own words. */
export interface ActFacts {
  village: string;
  /** The applicant's first name; "the applicant" when the page does not know it. */
  first: string;
  /** The role or roles they apply for, as one phrase. */
  roles: string;
  /** The anchor circle's own name, or null. */
  circle: string | null;
  /** The role that makes the final call, or null. */
  finalCallRole: string | null;
}

export interface GateAct {
  key: GateActKey;
  /** The walkthrough's one primary action this act is, or null for an act reached from the decision panel. */
  primary: PrimaryAction | null;
  /** The route it runs, as the person. */
  route: string;
  /** Who may press it: the flag that says so. */
  power: ActPower;
  /** The kit's kind: the weighty ones are drawn in full above the press. */
  kind: Exclude<ActKind, "everyday" | "moves-value">;
  /** Whether the page asks once before it acts (as it does today). */
  asksFirst: boolean;
  /** What this does, in words. */
  does(f: ActFacts): string;
  /** The subject of the letter this act sends, read from the letter files, or null when it sends none. */
  subject(f: ActFacts): string | null;
  /** The stage the letter belongs to, when it goes only once the press brings the application there (the shortlist). */
  letterAt?: "references";
  /** Who is told, one line per person or group. */
  told(f: ActFacts): string[];
}

const letter = (kind: "references" | "final_interview" | "agreement", f: ActFacts): string =>
  stageLetter({
    kind,
    firstName: null,
    roleNames: [],
    booking: null,
    followupRole: null,
    finalCallRole: f.finalCallRole,
    anchorCircle: f.circle,
    referencesOpen: false,
    refineOpen: false,
    statusLink: null,
    lang: "en",
  }).subject;

const w = () => wordsIn("en");

/** "{first}, by email: “subject”". */
const byEmail = (f: ActFacts, subject: string): string => {
  const first = f.first;
  return i18n._(msg({ message: `${first}, by email: “${subject}”`, context: "admin gate, who is told: the applicant, by email, with the letter's subject" }));
};

export const GATE_ACTS: readonly GateAct[] = [
  {
    key: "first_reply",
    primary: "first_reply",
    route: "POST /api/governance/applications/:ref/first-reply",
    power: "mayFirstReply",
    kind: "sends",
    asksFirst: false,
    does: (f) => {
      const first = f.first;
      return i18n._(msg({ message: `Tells ${first} that a person has their application. The first reply's clock stops.`, context: "admin gate, what the first reply does" }));
    },
    subject: () => w().update.firstReplyTitle,
    told: (f) => [byEmail(f, w().update.firstReplyTitle)],
  },
  {
    key: "invite",
    primary: "review",
    route: "POST /api/governance/open-proposals/:id/invite",
    power: "mayReview",
    kind: "sends",
    asksFirst: false,
    does: () => i18n._(msg({ message: "Opens the first conversation for them to book.", context: "admin gate, what inviting to the conversations does" })),
    subject: (f) => w().invite.subject(f.village),
    told: (f) => [byEmail(f, w().invite.subject(f.village)), i18n._(msg({ message: "The people who hold the first conversation's role: it is their turn", context: "admin gate, who is told: the role that holds the first call" }))],
  },
  {
    key: "not_invited",
    primary: null,
    route: "POST /api/governance/open-proposals/:id/not-invited",
    power: "mayReview",
    kind: "cannot-undo",
    asksFirst: true,
    does: () => i18n._(msg({ message: "Ends the application with a kind no.", context: "admin gate, what the not invited letter does" })),
    subject: (f) => w().notInvited.subject(f.village),
    told: (f) => [byEmail(f, w().notInvited.subject(f.village))],
  },
  {
    key: "shortlist",
    primary: "shortlist",
    route: "POST /api/governance/applications/:ref/shortlist",
    power: "mayShortlist",
    kind: "sends",
    asksFirst: false,
    // QA P4-4: a yes opens the next conversation only once the first is written up (openAfterShortlist), and only then
    // does the application reach References and proposal and its letter go. Before that it stays at Our review.
    does: () => i18n._(msg({ message: "Once the first conversation is written up, opens the next conversation to book, which starts References and proposal and sends its letter. Until then the application stays at Our review and no letter goes.", context: "admin gate, what shortlisting does" })),
    subject: (f) => letter("references", f),
    letterAt: "references",
    told: (f) => {
      const told = byEmail(f, letter("references", f));
      return [i18n._(msg({ message: `${told}, when References and proposal starts`, context: "admin gate, who is told after a shortlist: the applicant, by email, only once the next stage starts" }))];
    },
  },
  {
    key: "ask_references",
    primary: "ask_references",
    route: "POST /api/governance/applications/:ref/references/ask",
    power: "mayAskReferences",
    kind: "sends",
    asksFirst: false,
    does: () => i18n._(msg({ message: "Opens the references form on their page. The References letter goes once; if it already went at the shortlist, nothing more is sent.", context: "admin gate, what asking for references does" })),
    subject: (f) => letter("references", f),
    told: (f) => [byEmail(f, letter("references", f))],
  },
  {
    key: "add_final",
    primary: "add_final",
    route: "POST /api/governance/applications/:ref/final-conversation",
    power: "mayAddFinal",
    kind: "sends",
    asksFirst: false,
    does: (f) => {
      const role = f.finalCallRole ?? i18n._(msg({ message: "the final call's role", context: "admin gate, a role not named yet" }));
      return i18n._(msg({ message: `Opens the final call with ${role} to book.`, context: "admin gate, what moving to the final conversation does" }));
    },
    subject: (f) => letter("final_interview", f),
    told: (f) => {
      const role = f.finalCallRole ?? i18n._(msg({ message: "the final call's role", context: "admin gate, a role not named yet" }));
      return [byEmail(f, letter("final_interview", f)), i18n._(msg({ message: `The people who hold ${role}: it is their turn`, context: "admin gate, who is told: the role that holds the next call" }))];
    },
  },
  {
    key: "send_to_circle",
    primary: "send_to_circle",
    route: "POST /api/governance/applications/:ref/to-circle",
    power: "maySendToCircle",
    kind: "sends",
    asksFirst: true,
    does: (f) => {
      const circle = f.circle ?? i18n._(msg({ message: "the circle", context: "admin gate, the anchor circle not named" }));
      return i18n._(msg({ message: `Fixes the proposal as it is now and asks ${circle} to consent.`, context: "admin gate, what sending to the circle does" }));
    },
    subject: (f) => letter("agreement", f),
    told: (f) => {
      const circle = f.circle ?? i18n._(msg({ message: "the circle", context: "admin gate, the anchor circle not named" }));
      return [byEmail(f, letter("agreement", f)), i18n._(msg({ message: `Each holder in ${circle} who is asked`, context: "admin gate, who is told: the circle's holders" }))];
    },
  },
  {
    key: "adopt",
    primary: "decide",
    route: "POST /api/governance/open-proposals/:id/adopt",
    power: "mayAdopt",
    kind: "lets-in",
    asksFirst: false,
    does: (f) => {
      const first = f.first;
      const roles = f.roles;
      return i18n._(msg({ message: `${first} is accepted for ${roles}. With an account they are seated now; without one, the invitation goes and they are seated when they make their account.`, context: "admin gate, what adopting does" }));
    },
    subject: (f) => w().adopt.subject(f.village, f.circle),
    told: (f) => [byEmail(f, w().adopt.subject(f.village, f.circle))],
  },
  {
    key: "decline",
    primary: null,
    route: "POST /api/governance/open-proposals/:id/decline",
    power: "mayDecline",
    kind: "cannot-undo",
    asksFirst: true,
    does: () => i18n._(msg({ message: "Ends the application with a short, kind no and other ways to take part.", context: "admin gate, what declining does" })),
    subject: (f) => w().declined.subject(f.village),
    told: (f) => [byEmail(f, w().declined.subject(f.village))],
  },
];

/** The act the walkthrough's primary action stands for, or null when that stage has no press on the path. */
export function actForPrimary(primary: PrimaryAction | null | undefined): GateAct | null {
  return primary ? GATE_ACTS.find((a) => a.primary === primary) ?? null : null;
}

/** Whether the reader may press it, from the flags the two reads serve. A flag that is absent says no. */
export function mayPress(act: GateAct, flags: Partial<Record<ActPower, boolean | undefined>>): boolean {
  return flags[act.power] === true;
}
