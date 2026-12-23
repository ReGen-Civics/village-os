/**
 * WHAT THE GUIDE MAY PREPARE FOR THE PERSON TO PRESS, ON AN APPLICATION (Rye, 11 Dec 2026: "Also be able to scan mine
 * and other members' comments with Scarlet and help do the follow-ups that we mention in there. Make sure Scarlet can
 * interact the way I need to move all roles along, draft messages, etc.").
 *
 * This widens her rule 3 ("she writes nothing") for the person asking, and only so far: she PREPARES an act and the
 * person PRESSES it. Each act is drawn as a card with what will happen, Approve, Edit and Skip. Nothing is sent or moved
 * until the person presses Approve, and then the act runs as that person, through the same route and permission check
 * the Gate's own page uses (server/lib/guideActs.ts), and the applicant's story records it as done by them with her help.
 *
 * WHAT SHE STILL NEVER DOES: rank, score, select or recommend who to accept or decline. An act that decides where an
 * applicant goes (invite, not invited, decline, shortlist, ask for references) is drawn only when it has a BASIS the
 * server can check: the person's own latest message asked for that kind of act, or a comment a member wrote on that
 * application, read this turn, said it (`decisionBasis`). The card shows the basis, word for word from the record, so
 * the person sees whose decision it is. She may say what the comments say; the choice stays the people's.
 *
 * PURE: no I/O. The server reads, signs and runs (server/lib/guideActs.ts); the dock draws (client/src/components/admin/
 * dock/DockCards.tsx).
 */
import { APPLICANT_LETTER_LIMITS } from "./applicantLetter";
import { APPLICANT_NOTE_MAX } from "./applicantWords";
import { COMMENT_MAX } from "./gateCards";
import { kindOfRef } from "./applicationReview";
import { LONG_TEXT_FROM, openingOf } from "./longText";

/** Every act she may prepare. Each names the Gate route it runs through, in server/lib/guideActs.ts. */
export const GUIDE_ACT_KINDS = ["invite", "not_invited", "decline", "shortlist", "ask_references", "letter", "note"] as const;
export type GuideActKind = (typeof GUIDE_ACT_KINDS)[number];

/** The acts that decide where an applicant goes. Each needs a basis the server can check. */
export const DECIDING_ACTS: readonly GuideActKind[] = ["invite", "not_invited", "decline", "shortlist", "ask_references"];

/** The most cards one answer may carry ("approve all 4" is fine; a page of them is not). */
export const GUIDE_ACTS_MAX = 6;

/** What the Gate's own reads said this person may do on one application, read this turn (server/lib/guideComments.ts). */
export interface ActPermits {
  /** Our review's two answers: invite to the conversations, or the not-invited letter. */
  mayReview: boolean;
  mayDecline: boolean;
  mayShortlist: boolean;
  mayAskReferences: boolean;
  /** Write to the applicant: the welcoming role, or the power to fill roles. */
  mayWrite: boolean;
  /** Write a note on the card: the card's own readers. */
  mayNote: boolean;
}

/** One application as the comments reader left it for the act builder: who, their language, what the person may do, and the comments' ids. */
export interface ActContext {
  ref: string;
  name: string;
  /** The applicant's language, for a letter or a note to them. */
  language: string | null;
  may: ActPermits;
  /** The comments read this turn, by the id the reader gave them, for a decision's basis. */
  comments: ReadonlyMap<string, { by: string; at: string; text: string }>;
}

/** One act, read and checked, exactly as it will run. Signed into the card's ticket. */
export type GuideAct =
  | { kind: "invite" | "not_invited" | "decline"; ref: string; note: string | null }
  | { kind: "shortlist" | "ask_references"; ref: string }
  | { kind: "letter"; ref: string; subject: string; body: string; nonce: string }
  | { kind: "note"; ref: string; body: string };

/** Why a deciding act may be drawn: the person asked, or a member's comment on it said so. Shown on the card. */
export type ActBasis = { kind: "asked" } | { kind: "comment"; by: string; at: string; text: string };

/** The card the dock draws. Every word is the server's, read from the act and the records. */
export interface HelperActCard {
  kind: GuideActKind;
  ref: string;
  /** The applicant's first name, as the Gate gave it. */
  name: string;
  /** What will happen, in one sentence. */
  what: string;
  /** The words that will go, when the act carries any (a letter's body, a note, a letter's personal line). Editable on the card. */
  text: string | null;
  /** A letter's subject. Editable on the card. */
  subject: string | null;
  /** The applicant's language, when the words go to them. */
  language: string | null;
  basis: ActBasis | null;
  /** The act exactly as the server read it, signed for the person who asked. Approve hands it back. */
  ticket: string;
}

/** What Approve answers (POST /api/admin/helper/act). */
export interface HelperActDone {
  done: true;
  /** The Gate route's own words, when it gave some. */
  message: string;
}

export const GUIDE_ACT_WORDS = {
  unknownKind: "She can move an application on, write to an applicant, or write a note. That one is done by hand, on the application's page.",
  notRead: "Ask her to read the comments on that application first, so she knows what you may do there.",
  notYours: "That is not yours to do on this application, so there is nothing to approve.",
  openOnly: "That act is for an application that came in from outside, on its own page.",
  noBasis: "Moving an applicant on is your decision. Say which act you want for them, or point her to the comment that says it.",
  note: `A note is up to ${COMMENT_MAX.toLocaleString("en")} characters.`,
  letterNote: `A letter's personal line is up to ${APPLICANT_NOTE_MAX} characters.`,
  subject: `A letter needs a subject of up to ${APPLICANT_LETTER_LIMITS.subject} characters.`,
  body: `A letter needs its words, up to ${APPLICANT_LETTER_LIMITS.body} characters.`,
  tooMany: `She prepares up to ${GUIDE_ACTS_MAX} at a time. Ask for the rest after these.`,
  gone: "That card is no longer here. Ask her again and it will be prepared afresh.",
  used: "That card was already approved. Nothing was done twice.",
  agent: "Acting on an application is a person's press. An agent account or a connector cannot.",
  off: "Acting from the guide is open while the village's guide dock is on.",
} as const;

/** Words of asking for each deciding act, English and Spanish, as a person types or says them. */
const ASKED: Record<Exclude<GuideActKind, "letter" | "note">, RegExp> = {
  invite: /\binvit/i,
  not_invited: /\bnot[- ]invited\b|\bno invitad|\bnot invite|\bdon'?t invite|\bdecline|\brechaz|\bsay no\b|\bdecir(le)? que no|\bturn (?:\w+ )?down/i,
  decline: /\bdeclin|\brechaz|\bsay no\b|\bdecir(le)? que no|\bturn (?:\w+ )?down|\bnot (?:go ahead|move on)/i,
  shortlist: /\bshortlist|\bpreselec|\bnext step|\bsiguiente paso|\bmove (?:\w+ )*(?:on|along|forward)|\bavanz|\breferences?\b|\breferencias?\b/i,
  ask_references: /\breferences?\b|\breferencias?\b/i,
};

/** Whether the person's own words asked for this kind of act. PURE. */
export function askedFor(kind: GuideActKind, lastMessage: string): boolean {
  if (kind === "letter" || kind === "note") return true;
  return ASKED[kind].test(lastMessage);
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  return s && s.length <= max ? s : null;
};

/** A letter's nonce: chosen once per card, so a second press of the same letter sends nothing. */
export function letterNonce(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  return `scarlet${h.toString(36)}${seed.length.toString(36)}`.slice(0, 32);
}

/** The basis of a deciding act, or null when it has none the server can check. PURE. */
export function decisionBasis(kind: GuideActKind, raw: Record<string, unknown>, ctx: ActContext, lastMessage: string): ActBasis | null {
  if (!DECIDING_ACTS.includes(kind)) return null;
  const cited = typeof raw.because === "string" ? ctx.comments.get(raw.because.trim()) : undefined;
  // A whole call quoted on a card would bury the card: a long comment is quoted by its opening, still word for word, and
  // the person opens the rest where it was written.
  if (cited) return { kind: "comment", by: cited.by, at: cited.at, text: cited.text.length > LONG_TEXT_FROM ? openingOf(cited.text) : cited.text };
  return askedFor(kind, lastMessage) ? { kind: "asked" } : null;
}

/**
 * Read ONE act the model asked for, against what the person may do on that application as the Gate's reads said this
 * turn. Edits from the card come back through `readEdit`, never through here. PURE.
 */
export function readGuideAct(raw: unknown, contexts: ReadonlyMap<string, ActContext>, lastMessage: string): { ok: true; act: GuideAct; basis: ActBasis | null; ctx: ActContext } | { ok: false; error: string } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const kind = r.kind as GuideActKind;
  if (!(GUIDE_ACT_KINDS as readonly unknown[]).includes(kind)) return { ok: false, error: GUIDE_ACT_WORDS.unknownKind };
  const ref = typeof r.ref === "string" ? r.ref.trim() : "";
  const ctx = contexts.get(ref);
  if (!ctx) return { ok: false, error: GUIDE_ACT_WORDS.notRead };
  if (kind !== "note" && kindOfRef(ref) !== "open") return { ok: false, error: GUIDE_ACT_WORDS.openOnly };
  const may = ctx.may;
  const allowed: Record<GuideActKind, boolean> = {
    invite: may.mayReview,
    not_invited: may.mayReview,
    decline: may.mayDecline,
    shortlist: may.mayShortlist,
    ask_references: may.mayAskReferences,
    letter: may.mayWrite,
    note: may.mayNote,
  };
  if (!allowed[kind]) return { ok: false, error: GUIDE_ACT_WORDS.notYours };
  const basis = decisionBasis(kind, r, ctx, lastMessage);
  if (DECIDING_ACTS.includes(kind) && !basis) return { ok: false, error: GUIDE_ACT_WORDS.noBasis };
  const built = buildAct(kind, ref, r);
  return built.ok ? { ok: true, act: built.act, basis, ctx } : built;
}

/** An act of this kind on this ref, from its words. Shared by the model's read and the card's Edit. PURE. */
export function buildAct(kind: GuideActKind, ref: string, r: Record<string, unknown>): { ok: true; act: GuideAct } | { ok: false; error: string } {
  if (kind === "invite" || kind === "not_invited" || kind === "decline") {
    const raw = r.text ?? r.note;
    const note = raw == null || raw === "" ? null : text(raw, APPLICANT_NOTE_MAX);
    if (raw != null && raw !== "" && !note) return { ok: false, error: GUIDE_ACT_WORDS.letterNote };
    return { ok: true, act: { kind, ref, note } };
  }
  if (kind === "shortlist" || kind === "ask_references") return { ok: true, act: { kind, ref } };
  if (kind === "letter") {
    const subject = text(typeof r.subject === "string" ? r.subject.replace(/\s+/g, " ") : r.subject, APPLICANT_LETTER_LIMITS.subject);
    if (!subject) return { ok: false, error: GUIDE_ACT_WORDS.subject };
    const body = text(r.text ?? r.body, APPLICANT_LETTER_LIMITS.body);
    if (!body) return { ok: false, error: GUIDE_ACT_WORDS.body };
    return { ok: true, act: { kind, ref, subject, body, nonce: letterNonce(`${ref}|${subject}|${body}`) } };
  }
  const body = text(r.text ?? r.body, COMMENT_MAX);
  if (!body) return { ok: false, error: GUIDE_ACT_WORDS.note };
  return { ok: true, act: { kind: "note", ref, body } };
}

/** The same act with the person's edits from the card: only the words change, never the kind or the application. PURE. */
export function readEdit(act: GuideAct, edit: unknown): { ok: true; act: GuideAct } | { ok: false; error: string } {
  if (!edit || typeof edit !== "object") return { ok: true, act };
  const e = edit as Record<string, unknown>;
  if (act.kind === "shortlist" || act.kind === "ask_references") return { ok: true, act };
  if (act.kind === "letter") return buildAct("letter", act.ref, { subject: e.subject ?? act.subject, text: e.text ?? act.body });
  if (act.kind === "note") return buildAct("note", act.ref, { text: e.text ?? act.body });
  return buildAct(act.kind, act.ref, { text: e.text ?? ("note" in act ? act.note : null) ?? "" });
}

/** What will happen, in one sentence, from the act and the applicant's first name. PURE. */
export function actSentence(act: GuideAct, name: string): string {
  switch (act.kind) {
    case "invite":
      return `Invite ${name} to the conversations, and send them the invitation letter.`;
    case "not_invited":
      return `Send ${name} the not-invited letter. Their application closes as a no.`;
    case "decline":
      return `Decline ${name}'s application, and send them the decline letter.`;
    case "shortlist":
      return `Shortlist ${name}: their application moves on to references and proposal.`;
    case "ask_references":
      return `Ask ${name} for their references.`;
    case "letter":
      return `Send ${name} this letter, from you.`;
    case "note":
      return `Write this note on ${name}'s card, for the team. It is never sent to ${name}.`;
  }
}

/** The card's words that go somewhere, for drawing and editing. PURE. */
export function actText(act: GuideAct): { text: string | null; subject: string | null } {
  if (act.kind === "letter") return { text: act.body, subject: act.subject };
  if (act.kind === "note") return { text: act.body, subject: null };
  if (act.kind === "shortlist" || act.kind === "ask_references") return { text: null, subject: null };
  // The decision letters' personal line: empty when she wrote none, so the person may still add one with Edit.
  return { text: "note" in act ? (act.note ?? "") : null, subject: null };
}

/** Whether the words of this act go to the applicant (so the card names their language). PURE. */
export const toTheApplicant = (kind: GuideActKind): boolean => kind !== "note" && kind !== "shortlist";
