/**
 * THE FIVE FRAMES, THE PAGE'S HALF: the shapes GET /api/canvas/blocks/:id
 * sends, and every sentence the frames say about them (plan 2.3, "Five
 * frames"; Wave 3b, 2026-09-28). docs/canvas-api.md is the contract.
 *
 * Pure, so each sentence is tested on its own line, and so the components in
 * client/src/components/canvas/ never need to sift or count. The canvas copy
 * test (canvasCopy.test.ts) holds those components to R55 by forbidding the
 * shapes a count takes (`.filter(`, `.length}` and the rest). Anything that
 * picks some items out of a list lives here instead, and it only ever picks
 * within ONE block: nothing in this file compares blocks or adds them up.
 *
 * ── TELLING THE TRUTH ABOUT WHAT ADOPTING DOES ─────────────────────────────
 *
 * `adoptEffect` is the one place that says what pressing Adopt will do, by
 * pen and by moment. Before the Birthing a suggestion that names a setting
 * writes it; after it, a dial, module, exit-term or matrix suggestion is filed
 * as a proposal in its author's name, and the care door goes to the conflict
 * agreement's own vote while Conflict Evolution is on, which the sentence says
 * instead of offering a button that would be refused. The
 * server decides in the end (`pen` on each suggestion), and the page only
 * ever offers what `pen.youMayAdopt` says will work.
 */
import {
  CANVAS_DOORS,
  isAdminOnlySection,
  isCanvasDoorId,
  MODULE_DOOR_LIFECYCLES,
  MODULE_LIFECYCLE_WORDS,
  penForProposal,
  type CanvasDoorId,
  type ClosingChange,
  type DialChange,
  type DocumentShareChange,
  type ExitTermsChange,
  type MatrixRowChange,
  type ModuleChange,
  type ProposalSource,
  type ProposalStatus,
  type ProposalTarget,
  type RestorativeChange,
} from "@shared/canvasFrames";
import type { CanvasBlockId } from "@shared/governanceCanvas";
import type { CanvasPen } from "@shared/powerHands";
import { msg, plural, t } from "@lingui/core/macro";
import { readingDate } from "./canvasCopy";

// ── The frames ──────────────────────────────────────────────────────────────

export const FRAME_IDS = ["sense", "see", "learn", "say", "adopt"] as const;
export type FrameId = (typeof FRAME_IDS)[number];

/** Each frame's name and the one line under the frame buttons that says what it holds. */
export const FRAMES: Record<FrameId, { label: string; intro: string }> = {
  sense: {
    get label() { return t({ message: "Sense", context: "governance canvas, frame button: how a block stands today" }); },
    get intro() { return t({ message: "How this block stands today, in one of the canvas's five words and a sentence. Every reading is kept, with who gave it and when.", context: "governance canvas, line under the frame buttons: Sense" }); },
  },
  see: {
    get label() { return t({ message: "See", context: "governance canvas, frame button: what the settings and records show" }); },
    get intro() { return t({ message: "What the village's settings and records already show about this block. Each fact links to where it is changed.", context: "governance canvas, line under the frame buttons: See" }); },
  },
  learn: {
    get label() { return t({ message: "Learn", context: "governance canvas, frame button: where to read up" }); },
    get intro() { return t({ message: "Where to read up on this block before the village answers it.", context: "governance canvas, line under the frame buttons: Learn" }); },
  },
  say: {
    get label() { return t({ message: "Say", context: "governance canvas, frame button: the village's answer" }); },
    get intro() { return t({ message: "The village's answer in its own words, and where anybody in the village can suggest a change to it.", context: "governance canvas, line under the frame buttons: Say" }); },
  },
  adopt: {
    get label() { return t({ message: "Adopt", context: "governance canvas, frame button: suggestions waiting for a decision" }); },
    get intro() { return t({ message: "Suggestions waiting for a decision: who made each one and when, what adopting it would do, and who decides.", context: "governance canvas, line under the frame buttons: Adopt" }); },
  },
};

// ── What GET /api/canvas/blocks/:id sends ──────────────────────────────────

/** Who adopts a suggestion, as the server words it for this viewer. */
export interface PenView {
  pen: CanvasPen;
  how: "act" | "ballot";
  who: "the-gate" | "admins" | "founders" | "any-member" | "live-holders";
  sentence: string;
  ballotBuilt: boolean;
  youMayAdopt: boolean;
}

export type SuggestionChange = DialChange | ModuleChange | ExitTermsChange | RestorativeChange | MatrixRowChange | DocumentShareChange;

export interface ProposalView {
  id: number;
  blockId: CanvasBlockId;
  target: ProposalTarget;
  sectionId: string | null;
  door: string | null;
  change: SuggestionChange | null;
  body: string;
  /** Present only where the purpose line exists; null when none was given. */
  servesPurpose?: string | null;
  source: ProposalSource;
  proposedBy: { id: string; name: string };
  createdAt: string;
  status: ProposalStatus;
  decidedBy?: string | null;
  decidedByName?: string;
  decisionNote?: string | null;
  decidedAt?: string | null;
  outcome?: Record<string, unknown> | null;
  /**
   * Present when adopting is certain to be refused today, as the sentence
   * that says why (the care door, while a conflict agreement holds it before
   * the Birthing). The pen can still decline it.
   */
  cannotAdopt?: string;
  pen: PenView;
  youProposedIt: boolean;
  /** This viewer holds the village's story and may set this open suggestion aside (D7). Absent reads as no. */
  youMaySetAside?: boolean;
}

/** A decided suggestion, as Adopt lists it under "Decided lately". */
export interface DecidedView {
  id: number;
  blockId: CanvasBlockId;
  target: ProposalTarget;
  sectionId: string | null;
  door: string | null;
  change: SuggestionChange | null;
  body: string;
  servesPurpose?: string | null;
  source: ProposalSource;
  proposedBy: { id: string; name: string };
  createdAt: string;
  status: ProposalStatus;
  /** Declined by the member who made it. */
  withdrawn: boolean;
  /** Adopted by filing it as a proposal the village votes on. */
  filed: boolean;
  /** Set aside by whoever holds the village's story, with a note (D7). Absent reads as no. */
  setAside?: boolean;
  decidedBy: { id: string; name: string };
  /** The pen's note. Null when none was written. */
  decisionNote: string | null;
  decidedAt: string | null;
  youProposedIt: boolean;
}

export type SectionStatus = "confirmed" | "proposed" | "blank" | "not-shared" | "admin-only";

export interface AnswerSection {
  id: string;
  title: string;
  readable: boolean;
  status: SectionStatus;
  body?: string;
  audience?: string;
  updatedAt?: string;
  revision?: number;
}

export interface ObservedFact {
  id: string;
  text: string;
  href: string;
  label: string;
}

export interface DoorView {
  id?: CanvasDoorId;
  label: string;
  href: string;
  kind?: "dial" | "exit-policy" | "module";
  why?: string;
  wired: boolean;
  /** A dial door's dial: what it takes and what it reads today, whatever its module's lifecycle. */
  dial?: DialFacts | null;
}

/** The keys a block's `pens` may carry. */
export type PenKey = "words" | "adminWords" | "purpose" | "dial" | "module" | "consequence";

export interface BlockFramesPayload {
  block: {
    id: CanvasBlockId;
    number: number;
    name: string;
    briefSections: readonly string[];
    elsewhere?: { note: string; href: string; label: string };
  };
  answer: {
    sections: AnswerSection[];
    /** The Purpose block only: the statement, or null when none is written. */
    purposeStatement?: { statement: string; writtenAt: string } | null;
  };
  observed: ObservedFact[];
  proposals: ProposalView[];
  /** The block's decided suggestions, newest decision first, with their notes. */
  decided: DecidedView[];
  doors: DoorView[];
  pens: Partial<Record<PenKey, PenView>>;
  birthed: boolean;
  /** Before the Birthing: a stored conflict agreement holds the care door, so the canvas cannot write it. */
  careDoorInAgreement: boolean;
  /**
   * After the Birthing, the care door changes by the conflict agreement's own
   * vote. True while Conflict Evolution is on; off, the care door waits for the
   * structural vote like the other exit terms. Absent reads as true.
   */
  careDoorByAgreement?: boolean;
  servesPurpose: { scoped: boolean; matrixScoped: boolean; requiredToday: boolean };
  notesArePublic: string;
}

export interface MatrixRowView {
  id: number;
  subject: string;
  approval: string;
  consultation: string;
  information: string;
  method: string;
  riskTags: string[];
  updatedBy: { id: string; name: string };
  updatedAt: string;
}

export interface MatrixRowsPayload {
  rows: MatrixRowView[];
  pen: PenView;
  riskTagsAreInformation: string;
}

// ── Reading failures ────────────────────────────────────────────────────────

/** Why a read failed, in words, and whether asking again could help. A refusal gets the same answer twice. */
export function readFailure(status: number | null, error: unknown, noun: string): { message: string; retry: boolean } {
  if (status === 401 || error === "auth_required") return { message: t({ message: `Sign in to read ${noun}.`, context: "governance canvas, a read refused because nobody is signed in" }), retry: false };
  if ((status === 403 || status === 404) && typeof error === "string" && error) return { message: error, retry: false };
  const Noun = `${noun.charAt(0).toUpperCase()}${noun.slice(1)}`;
  return { message: t({ message: `${Noun} could not be read just now.`, context: "governance canvas, a read failed and may work if asked again" }), retry: true };
}

/**
 * The sentence a refusal carries. Most routes put it in `error`; a few answer
 * with a code there and the sentence in `message` (`restorative_in_agreement`,
 * `unknown_role`), and a code is never shown to a member.
 */
export function refusalText(body: unknown, fallback: string): string {
  const b = (body ?? {}) as { error?: unknown; message?: unknown };
  const error = typeof b.error === "string" ? b.error.trim() : "";
  const message = typeof b.message === "string" ? b.message.trim() : "";
  const isCode = /^[a-z0-9_.:-]+$/.test(error);
  if (message && (isCode || !error)) return message;
  if (error && !isCode) return error;
  return message || fallback;
}

// ── Say: the answer as it stands ────────────────────────────────────────────

/** A section's state, said from the reader's side. Keyed by the union, so a new state cannot render as nothing. */
export const SECTION_STATUS_WORDS: Record<SectionStatus, string> = {
  get confirmed() { return t({ message: "Adopted", context: "governance canvas, a section's state: the village adopted its words" }); },
  get proposed() { return t({ message: "A draft nobody has adopted yet", context: "governance canvas, a section's state: only a draft" }); },
  get blank() { return t({ message: "Nothing written yet", context: "governance canvas, a section's state: no words" }); },
  get "not-shared"() { return t({ message: "Written, and not opened to members", context: "governance canvas, a section's state: words closed to members" }); },
  get "admin-only"() { return t({ message: "Kept with the administrators", context: "governance canvas, a section's state: words only administrators read" }); },
};

/**
 * A mark beside a section's state, for a viewer who reads words members do
 * not: the four administrators' sections, and a section whose words are not
 * opened to members. Only an administrator is ever sent those words, and the
 * Say frame used to show them exactly as it shows shared ones, right above a
 * box whose suggestions every member reads (audit of Wave 3b, 2026-09-28).
 */
export function sectionClosedLine(s: Pick<AnswerSection, "id" | "readable" | "audience" | "body">): string | null {
  if (!s.readable || !s.body) return null;
  if (isAdminOnlySection(s.id)) return t({ message: "Kept with the administrators: members never read these words.", context: "governance canvas, mark beside a section only administrators read" });
  if (s.audience === "admin") return t({ message: "Only the administrators read these words today.", context: "governance canvas, mark beside a section whose words are closed to members" });
  return null;
}

/** Whether a section's written words are closed to members today, said from either side of the screen. */
function closedToMembers(s: AnswerSection | undefined): boolean {
  return !!s && !isAdminOnlySection(s.id) && (s.status === "not-shared" || (s.readable && s.audience === "admin" && !!s.body));
}

/**
 * Who reads a suggestion sent from the box, said above its first field. A
 * suggestion to one of the four administrators' sections is read by the
 * administrators and its author; every other suggestion by the whole village,
 * including one to a section whose own words are closed to members, which the
 * line then says in so many words.
 */
export function suggestionReaders(option: Pick<SuggestionOption, "target" | "sectionId">, sections: readonly AnswerSection[], notesArePublic: string): string {
  const first = t({ message: "Your first name and today's date go with it.", context: "governance canvas, suggestion box: what is shown with a suggestion" });
  if (option.target !== "words") return `${notesArePublic} ${first}`;
  if (isAdminOnlySection(String(option.sectionId))) {
    return t({ message: `A suggestion to this section is read by the administrators and by you. ${first}`, context: "governance canvas, suggestion box: who reads a suggestion to an administrators' section" });
  }
  const section = sections.find((s) => s.id === option.sectionId);
  if (closedToMembers(section)) {
    return t({ message: `${notesArePublic} The words under this section are closed to members today, and a suggestion to it is read by everyone in the village. ${first}`, context: "governance canvas, suggestion box: who reads a suggestion to a section whose words are closed to members" });
  }
  return `${notesArePublic} ${first}`;
}

/** Who reads the pen's note on a suggestion: the village, or the administrators and its author. */
export function noteReaders(p: Pick<ProposalView, "target" | "sectionId">, notesArePublic: string): string {
  return p.target === "words" && isAdminOnlySection(String(p.sectionId))
    ? t({ message: "The administrators and the member who made this suggestion can read what you write here.", context: "governance canvas, adopt card: who reads the note on an administrators' suggestion" })
    : notesArePublic;
}

/** "Suggested by Sage on 3 October 2026", with where it came from when that was not a member. */
export function suggestedLine(p: Pick<ProposalView, "proposedBy" | "createdAt" | "source" | "youProposedIt">, locale?: string): string {
  const who = p.youProposedIt ? t({ message: "you", context: "governance canvas, a suggestion's author when it is the reader" }) : p.proposedBy.name || t({ message: "a member", context: "governance canvas, a suggestion's author with no name on file" });
  const when = readingDate(p.createdAt, locale);
  if (p.source === "derived") return t({ message: `Drafted from the live system by ${who} on ${when}`, context: "governance canvas, who drafted a suggestion from the live system and when" });
  if (p.source === "import") return t({ message: `Imported by ${who} on ${when}`, context: "governance canvas, who imported a suggestion and when" });
  return t({ message: `Suggested by ${who} on ${when}`, context: "governance canvas, who made a suggestion and when" });
}

/** "Declined by Ivy on 5 October 2026." How a decided suggestion was decided, and by whom. */
export function decidedLine(d: Pick<DecidedView, "status" | "withdrawn" | "filed" | "setAside" | "decidedBy" | "decidedAt" | "youProposedIt">, locale?: string): string {
  const day = d.decidedAt ? readingDate(d.decidedAt, locale) : "";
  const on = d.decidedAt ? ` ${t({ message: `on ${day}`, context: "governance canvas, decided suggestion: the date a decision was made, joined to the line before it" })}` : "";
  if (d.withdrawn) {
    const by = d.youProposedIt ? t({ message: "you", context: "governance canvas, a suggestion's author when it is the reader" }) : t({ message: "the member who made it", context: "governance canvas, a withdrawn suggestion's author" });
    return t({ message: `Withdrawn by ${by}${on}.`, context: "governance canvas, decided suggestion: withdrawn by its author" });
  }
  const who = d.decidedBy.name || t({ message: "the pen", context: "governance canvas, whoever holds the pen on a suggestion, when no name is on file" });
  if (d.filed) return t({ message: `Filed${on} as a proposal to change the Game's rules, in its author's name. The village decides it.`, context: "governance canvas, decided suggestion: filed as a proposal for the village to vote on" });
  if (d.setAside) return t({ message: `Set aside by ${who}${on}, who holds the village's story.`, context: "governance canvas, decided suggestion: set aside by the holder of the village's story" });
  return d.status === "adopted"
    ? t({ message: `Adopted by ${who}${on}.`, context: "governance canvas, decided suggestion: adopted" })
    : t({ message: `Declined by ${who}${on}.`, context: "governance canvas, decided suggestion: declined" });
}

/** The words a module lifecycle is shown in: the same words the adopt route answers in. */
export const LIFECYCLE_WORDS: Record<ModuleChange["to"], string> = MODULE_LIFECYCLE_WORDS;

export const MODULE_LIFECYCLES = MODULE_DOOR_LIFECYCLES;

const doorOf = (door: string | null) => (door && isCanvasDoorId(door) ? CANVAS_DOORS[door] : null);

/** What a suggestion changes, as a heading. */
export function proposalHeadline(p: Pick<ProposalView, "target" | "sectionId" | "door" | "change">, sectionTitles: Record<string, string>): string {
  if (p.target === "words") {
    const section = sectionTitles[String(p.sectionId)] ?? String(p.sectionId);
    return t({ message: `Words for ${section}`, context: "governance canvas, suggestion heading: new words for a section" });
  }
  if (p.target === "purpose") return t({ message: "The governing purpose statement", context: "governance canvas, suggestion heading: the purpose statement" });
  // A suggestion only ever adds a row: the server refuses one that names a
  // row to overwrite, and never honours one stored.
  if (p.target === "matrix") {
    const subject = (p.change as MatrixRowChange | null)?.subject ?? "";
    return t({ message: `A new row for the Decision Matrix: ${subject}`, context: "governance canvas, suggestion heading: a new Decision Matrix row" });
  }
  if (p.target === "document") {
    const title = (p.change as DocumentShareChange | null)?.title ?? "";
    return t({ message: `A document for the village's notebook: ${title}`, context: "governance canvas, suggestion heading: a document to share" });
  }
  return doorOf(p.door)?.label ?? t({ message: "A setting", context: "governance canvas, suggestion heading: a setting with no name" });
}

/** A dial value in the dial's own words: a choice by its label, a number with its unit. */
export function dialValueWords(raw: string, dial: DialFacts | null | undefined): string {
  const choice = dial?.choices?.find((c) => c.value === raw);
  if (choice) return choice.label;
  return dial?.unit && raw ? `${raw} ${dial.unit}` : raw;
}

/** The dial a suggestion's door names, as the block sent it, or null for any other suggestion. */
export function dialOf(p: Pick<ProposalView, "door">, doors: readonly DoorView[]): DialFacts | null {
  return p.door && isCanvasDoorId(p.door) ? dialFor(p.door, doors) : null;
}

/** The change a suggestion carries, one line per field, in words. Empty for words and the purpose statement. */
export function changeLines(p: Pick<ProposalView, "target" | "door" | "change">, dial?: DialFacts | null): string[] {
  const c = (p.change ?? {}) as Record<string, unknown>;
  if (p.target === "matrix") {
    const row = c as unknown as MatrixRowChange;
    const { approval, consultation, information, method } = row;
    const riskTags = (row.riskTags ?? []).join(", ");
    return [
      t({ message: `Who approves it: ${approval}`, context: "governance canvas, a suggested Decision Matrix row: who approves" }),
      t({ message: `Who is asked first: ${consultation}`, context: "governance canvas, a suggested Decision Matrix row: who is asked first" }),
      t({ message: `Who is told: ${information}`, context: "governance canvas, a suggested Decision Matrix row: who is told" }),
      ...(method ? [t({ message: `How it is decided: ${method}`, context: "governance canvas, a suggested Decision Matrix row: how it is decided" })] : []),
      ...((row.riskTags ?? []).length ? [t({ message: `Risk tags: ${riskTags}`, context: "governance canvas, a suggested Decision Matrix row: risk tags" })] : []),
    ];
  }
  if (p.target !== "setting") return [];
  const door = doorOf(p.door);
  if (door?.kind === "dial") {
    const value = dialValueWords(String((c as unknown as DialChange).value ?? ""), dial);
    return [t({ message: `New value: ${value}`, context: "governance canvas, a suggested change to a dial: the new value" })];
  }
  if (door?.kind === "module") {
    const to = (c as unknown as ModuleChange).to;
    const lifecycle = LIFECYCLE_WORDS[to] ?? to;
    return [t({ message: `Switched ${lifecycle}`, context: "governance canvas, a suggested change to a module: the new lifecycle" })];
  }
  const out: string[] = [];
  if (door?.id === "exit:closing") {
    const k = c as unknown as ClosingChange;
    const statement = k.statement;
    return [t({ message: `The words: ${statement}`, context: "governance canvas, a suggested change to the closing words" })];
  }
  if (door?.id === "exit:terms") {
    const terms = c as ExitTermsChange;
    if (terms.noticePeriodDays !== undefined) {
      const days = terms.noticePeriodDays;
      out.push(plural(days, { one: "Notice before leaving: # day", other: "Notice before leaving: # days" }));
    }
    if (terms.valuationMethod !== undefined) {
      const method = terms.valuationMethod;
      out.push(t({ message: `How a departing member's contribution is valued: ${method}`, context: "governance canvas, a suggested change to the exit terms: how a contribution is valued" }));
    }
    if (terms.unwindSteps !== undefined) {
      const steps = terms.unwindSteps.join(" / ");
      out.push(t({ message: `The steps of leaving: ${steps}`, context: "governance canvas, a suggested change to the exit terms: the steps of leaving" }));
    }
    if (terms.involuntaryProcess !== undefined) {
      const how = terms.involuntaryProcess;
      out.push(t({ message: `When somebody is asked to leave: ${how}`, context: "governance canvas, a suggested change to the exit terms: when somebody is asked to leave" }));
    }
    return out;
  }
  const r = c as RestorativeChange;
  if (r.steps !== undefined) {
    const steps = r.steps.join(" / ");
    out.push(t({ message: `The restorative steps: ${steps}`, context: "governance canvas, a suggested change to the care door: the restorative steps" }));
  }
  if (r.intakeContactRole !== undefined) {
    const role = r.intakeContactRole;
    out.push(role ? t({ message: `The care role: ${role}`, context: "governance canvas, a suggested change to the care door: the care role" }) : t({ message: "The care role: none", context: "governance canvas, a suggested change to the care door: no care role" }));
  }
  if (r.coverRole !== undefined) {
    const role = r.coverRole;
    out.push(role ? t({ message: `The cover role: ${role}`, context: "governance canvas, a suggested change to the care door: the cover role" }) : t({ message: "The cover role: none", context: "governance canvas, a suggested change to the care door: no cover role" }));
  }
  if (r.replyHours !== undefined) {
    const hours = r.replyHours;
    out.push(hours === null ? t({ message: "No promised reply time", context: "governance canvas, a suggested change to the care door: no promised reply time" }) : t({ message: `A reply within ${hours} hours`, context: "governance canvas, a suggested change to the care door: the promised reply time" }));
  }
  return out;
}

// ── Adopt: what pressing the button does ────────────────────────────────────

/**
 * What adopting this suggestion would do, today, said plainly. `birthed` is
 * the Birthing (the Game started), read by the server on this request.
 */
export function adoptEffect(
  p: Pick<ProposalView, "target" | "sectionId" | "door" | "change" | "pen" | "proposedBy" | "youProposedIt" | "cannotAdopt">,
  birthed: boolean,
  sectionTitles: Record<string, string>,
  dial?: DialFacts | null,
  careDoorByAgreement = true,
): string {
  const pen = p.pen;
  // The server's own sentence, where adopting is certain to be refused today.
  if (p.cannotAdopt) return p.cannotAdopt;
  if (p.target === "words") {
    const section = sectionTitles[String(p.sectionId)] ?? String(p.sectionId);
    return t({ message: `Adopting writes these words into ${section} as the village's adopted answer.`, context: "governance canvas, adopt card: what adopting does to words" });
  }
  if (p.target === "document") {
    return t({
      message: "Adopting shares this document with the village: every member can read it in the notebook under the canvas, and it goes into the canvas pack a member takes with them. Read it first in that notebook, under Waiting for your decision.",
      context: "governance canvas, adopt card: what adopting does to a document",
    });
  }
  if (p.target === "purpose") {
    return pen.how === "act"
      ? t({ message: "Adopting writes this as the governing purpose statement.", context: "governance canvas, adopt card: what adopting does to the purpose statement" })
      : t({
          message: "Every power is with the village now, so a new statement goes to a vote of the whole village, opened from Start a proposal with a line on how it serves the purpose.",
          context: "governance canvas, adopt card: the purpose statement goes to a vote",
        });
  }
  const door = doorOf(p.door);
  if (p.target === "setting" && door?.kind === "dial") {
    if (pen.how === "act") {
      const setting = lowerFirst(door.label);
      const value = dialValueWords(String((p.change as DialChange | null)?.value ?? ""), dial);
      return t({ message: `The Game has not started, so adopting sets ${setting} to ${value} straight away.`, context: "governance canvas, adopt card: what adopting does to a dial before the Game starts" });
    }
    const whose = authorsName(p);
    return t({
      message: `The Game has started, so adopting files this as a proposal to change the Game's rules, in ${whose} name, and the village votes on it. Only the member who suggested it can file it.`,
      context: "governance canvas, adopt card: what adopting does to a dial after the Game starts",
    });
  }
  if (p.target === "setting" && door?.kind === "module") {
    const to = LIFECYCLE_WORDS[(p.change as ModuleChange | null)?.to ?? "off"];
    if (pen.how === "act") {
      return birthed
        ? t({ message: `Adopting switches this ${to} straight away. Since the Game started, whoever holds the power to switch modules does this, and with nobody holding it the village votes.`, context: "governance canvas, adopt card: what adopting does to a module after the Game starts" })
        : t({ message: `The Game has not started, so adopting switches this ${to} straight away.`, context: "governance canvas, adopt card: what adopting does to a module before the Game starts" });
    }
    return t({ message: "The Game has started, so adopting files this as a proposal in its author's name, and the village votes on it.", context: "governance canvas, adopt card: a module change is filed as a proposal" });
  }
  // The consequence pen: the exit terms, the care door, the closing words and the matrix.
  if (pen.how === "ballot") {
    if (door?.id === "exit:closing") {
      return t({ message: "The Game has started, so what closing the village means changes only by a closing policy vote at the structural tier. Open that vote from the exit policy page.", context: "governance canvas, adopt card: the closing words need a vote" });
    }
    if (door?.id === "exit:restorative" && careDoorByAgreement) {
      return t({ message: "The Game has started, so the care door changes only by a vote on the village's conflict agreement, which carries the whole agreement. Open that vote from the agreement itself.", context: "governance canvas, adopt card: the care door needs a vote on the conflict agreement" });
    }
    const whose = authorsName(p);
    return t({ message: `The Game has started, so adopting files this as a proposal in ${whose} name, and the village votes on it at the structural tier. Only the member who suggested it can file it.`, context: "governance canvas, adopt card: a consequence change is filed as a proposal" });
  }
  if (p.target === "matrix") return t({ message: "The Game has not started, so adopting adds this row to the Decision Matrix straight away.", context: "governance canvas, adopt card: what adopting does to a matrix row" });
  return door?.id === "exit:restorative"
    ? t({ message: "The Game has not started, so adopting writes this into the exit policy's care door straight away.", context: "governance canvas, adopt card: what adopting does to the care door" })
    : t({ message: "The Game has not started, so adopting writes this into the exit policy straight away.", context: "governance canvas, adopt card: what adopting does to the exit policy" });
}

/** Whose name a filed proposal carries, as the possessive that sits before "name": "your" or "Ivy's". */
function authorsName(p: Pick<ProposalView, "proposedBy" | "youProposedIt">): string {
  if (p.youProposedIt) return t({ message: "your", context: "governance canvas, adopt card: the proposal is filed in the reader's name" });
  const author = p.proposedBy.name || t({ message: "its author", context: "governance canvas, adopt card: the proposal's author, no name on file" });
  return t({ message: `${author}'s`, context: "governance canvas, adopt card: the proposal is filed in its author's name" });
}

/** The Adopt button's words: what it does, in a few. */
export function adoptLabel(p: Pick<ProposalView, "target" | "door" | "pen">): string {
  if (p.target === "words") return t({ message: "Adopt these words", context: "governance canvas, adopt button for words" });
  if (p.target === "purpose") return t({ message: "Adopt this statement", context: "governance canvas, adopt button for the purpose statement" });
  if (p.target === "matrix") return t({ message: "Adopt this row", context: "governance canvas, adopt button for a matrix row" });
  if (p.target === "document") return t({ message: "Share it with the village", context: "governance canvas, adopt button for a document" });
  const door = doorOf(p.door);
  if (door?.kind === "dial" || door?.kind === "module") return p.pen.how === "ballot" ? t({ message: "File it as a proposal", context: "governance canvas, adopt button that files a proposal" }) : t({ message: "Adopt and change the setting", context: "governance canvas, adopt button for a setting" });
  return t({ message: "Adopt and write it into the exit policy", context: "governance canvas, adopt button for the exit policy" });
}

/**
 * Whether this viewer is offered Adopt. The server's `youMayAdopt` says yes to
 * every member on a purpose statement once the village holds the pen, because
 * any member may open that vote; the vote is opened from the proposal wizard
 * and never from here (the adopt route answers 409 with its door), so the page
 * links there instead of offering a button that is refused.
 */
export function mayAdopt(p: Pick<ProposalView, "target" | "pen" | "cannotAdopt">): boolean {
  return p.pen.youMayAdopt && !p.cannotAdopt && !(p.target === "purpose" && p.pen.how === "ballot");
}

/** The purpose statement goes to a vote from the proposal wizard: offered where adopting cannot carry it. */
export function opensPurposeVote(p: Pick<ProposalView, "target" | "pen">): boolean {
  return p.target === "purpose" && p.pen.how === "ballot";
}

/** Whether this viewer is offered Decline: the pen, acting alone, on somebody else's suggestion. */
export function mayDecline(p: Pick<ProposalView, "pen" | "youProposedIt">): boolean {
  return !p.youProposedIt && p.pen.how === "act" && p.pen.youMayAdopt;
}

/**
 * The Adopt frame's opening line, which changes at the Birthing. After it no
 * one sentence is true of every setting: a dial is filed as a proposal, the
 * governance module stays with the administrators and switches straight away,
 * the care door goes through the conflict agreement's own vote, and the exit
 * terms and the matrix are filed as proposals the village votes on at the
 * structural tier. So the line sends the reader to each
 * card, whose `adoptEffect` says which (audit of Wave 3b, 2026-09-28).
 */
export function adoptIntro(birthed: boolean): string {
  return birthed
    ? t({ message: "The Game has started, so what adopting does now depends on the suggestion. Each one below says what adopting it would do, and who decides.", context: "governance canvas, Adopt frame opening line after the Game starts" })
    : t({ message: "The Game has not started, so adopting a suggestion that names a setting writes the setting straight away, through that setting's own checks.", context: "governance canvas, Adopt frame opening line before the Game starts" });
}

/** The pens a block names, in a fixed order, without repeating a sentence. */
export function penSentences(pens: Partial<Record<PenKey, PenView>>): string[] {
  const order: PenKey[] = ["words", "adminWords", "purpose", "dial", "module", "consequence"];
  const out: string[] = [];
  for (const key of order) {
    const s = pens[key]?.sentence;
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** Which of a block's pens covers a suggestion. */
export function penKeyFor(p: { target: ProposalTarget; sectionId?: string | null; door?: string | null }): PenKey {
  const byPen: Record<CanvasPen, PenKey> = {
    prose: "words",
    admin: "adminWords",
    purpose: "purpose",
    dial: "dial",
    module: "module",
    consequence: "consequence",
  };
  return byPen[penForProposal(p)];
}

// ── See: where the words and the settings part ──────────────────────────────

export interface GapFact {
  id: string;
  text: string;
  href?: string;
  label?: string;
}

/**
 * Where the village's words and its settings say different things, or where
 * one exists without the other, as plain facts. Nothing is graded: each is a
 * sentence the reader weighs. Only facts the page can know for certain are
 * here, and a sentence is never written about words the viewer may not read.
 */
export function gapFacts(payload: Pick<BlockFramesPayload, "block" | "answer" | "doors" | "proposals">): GapFact[] {
  const out: GapFact[] = [];
  const wired = payload.doors.filter((d) => d.wired);
  const readable = payload.answer.sections.filter((s) => s.readable);
  // The doors are NOT named here. A door's label is the setting's name, and
  // one of them once read as a state ("Governance switched on for members"):
  // listed after "already apply", it told a member governance was on while
  // the fact above said it was off, which is the default (audit of Wave 3b,
  // 2026-09-28; the label is now "How widely governance is switched on"). The
  // doors are listed by name below the gaps.
  if (wired.length > 0) {
    for (const s of readable) {
      if (s.status === "blank") {
        const title = s.title;
        out.push({ id: `blank-${s.id}`, text: t({ message: `Nothing is written yet under ${title}, while the settings behind this block, listed below, already work as they are set today.`, context: "governance canvas, See frame: a section with no words while its settings work" }) });
      } else if (s.status === "proposed") {
        const title = s.title;
        out.push({ id: `draft-${s.id}`, text: t({ message: `The words under ${title} are a draft nobody has adopted yet, while the settings behind this block, listed below, already work as they are set today.`, context: "governance canvas, See frame: a section with only a draft while its settings work" }) });
      }
    }
  }
  for (const s of payload.answer.sections) {
    if (s.status === "not-shared") {
      const title = s.title;
      out.push({ id: `not-shared-${s.id}`, text: t({ message: `Words under ${title} are written and not opened to members, so members read the settings without them.`, context: "governance canvas, See frame: a section whose words are closed to members" }) });
    }
  }
  const purpose = payload.answer.purposeStatement;
  if (payload.block.id === "purpose" && purpose !== undefined) {
    const adopted = readable.filter((s) => s.status === "confirmed").map((s) => s.title);
    if (purpose === null && adopted.length > 0) {
      const names = listed(adopted);
      out.push({ id: "purpose-unwritten", text: t({ message: `The village has adopted words under ${names}, and its governing purpose statement is not written yet.`, context: "governance canvas, See frame: sections adopted while the purpose statement is not written" }) });
    }
    if (purpose !== null) {
      for (const s of readable) {
        if (s.status === "blank") {
          const title = s.title;
          out.push({ id: `purpose-${s.id}`, text: t({ message: `The governing purpose statement is written, and nothing is written yet under ${title}.`, context: "governance canvas, See frame: the purpose statement is written while a section is blank" }) });
        }
      }
    }
  }
  for (const p of payload.proposals) {
    if (p.status !== "open" || (p.target !== "setting" && p.target !== "matrix")) continue;
    const what = p.target === "matrix" ? t({ message: "the Decision Matrix", context: "governance canvas, See frame: what an open suggestion changes" }) : lowerFirst(doorOf(p.door)?.label ?? t({ message: "a setting", context: "governance canvas, See frame: what an open suggestion changes, a setting with no name" }));
    const who = p.youProposedIt ? t({ message: "You", context: "governance canvas, See frame: who made an open suggestion, the reader" }) : p.proposedBy.name || t({ message: "A member", context: "governance canvas, See frame: who made an open suggestion, no name on file" });
    out.push({ id: `open-${p.id}`, text: t({ message: `${who} suggested a change to ${what}. Until it is decided, the setting stays as it is.`, context: "governance canvas, See frame: an open suggestion to a setting" }) });
  }
  for (const d of payload.doors) {
    if (!d.wired) {
      const setting = d.label;
      const why = d.why ?? "";
      out.push({ id: `unwired-${d.label}`, text: t({ message: `${setting} cannot be changed from the canvas yet. ${why}`, context: "governance canvas, See frame: a setting the canvas cannot change yet" }).trim(), href: d.href, label: t({ message: "Where it is set", context: "governance canvas, See frame: link to where a setting is changed" }) });
    }
  }
  return out;
}

/**
 * The link a See fact or door may carry for this viewer, or null. Some
 * controls live on the administrators' pages, and a member who follows one
 * lands on "Not an admin", whose only button signs them out (audit of Wave 3b,
 * 2026-09-28). The fact itself stays readable to everyone (the ruling of
 * 2026-09-25: every dial is visible); only the dead link goes, and the page
 * says where the setting lives instead (`ADMIN_PAGES_LINE`).
 */
export function followableHref(href: string | undefined, admin: boolean): string | null {
  if (!href) return null;
  return !admin && /^\/admin(?:[/?#]|$)/.test(href) ? null : href;
}

/** Said in place of a link a member cannot follow. */
export const ADMIN_PAGES_LINE = msg({ message: "Set on the administrators' pages.", context: "governance canvas, See frame: said in place of a link a member cannot follow" });

// ── Say: the suggestion box ─────────────────────────────────────────────────

/** One thing a suggestion on this block can aim at. `key` is unique within the block. */
export interface SuggestionOption {
  key: string;
  target: ProposalTarget;
  sectionId?: string;
  door?: CanvasDoorId;
  label: string;
}

/** What a member can suggest on this block, in the order the page offers it. */
export function suggestionOptions(payload: Pick<BlockFramesPayload, "block" | "answer" | "doors">): SuggestionOption[] {
  const titles = sectionTitlesOf(payload.answer.sections);
  const out: SuggestionOption[] = [];
  if (payload.block.id === "purpose") out.push({ key: "purpose", target: "purpose", label: t({ message: "The governing purpose statement", context: "governance canvas, suggestion box: aim at the purpose statement" }) });
  for (const id of payload.block.briefSections) {
    const mark = isAdminOnlySection(id)
      ? ` ${t({ message: "(kept with the administrators)", context: "governance canvas, suggestion box: a section only administrators read" })}`
      : closedToMembers(payload.answer.sections.find((s) => s.id === id))
        ? ` ${t({ message: "(its words are closed to members today)", context: "governance canvas, suggestion box: a section whose words are closed to members" })}`
        : "";
    const section = titles[id] ?? id;
    out.push({ key: `words:${id}`, target: "words", sectionId: id, label: `${t({ message: `Words for ${section}`, context: "governance canvas, suggestion box: aim at a section's words" })}${mark}` });
  }
  for (const d of payload.doors) {
    // A door suggested from its own page (the closing words) stays out of the box.
    if (d.wired && d.id && !CANVAS_DOORS[d.id].suggestedOnItsPage) {
      const setting = lowerFirst(d.label);
      out.push({ key: `setting:${d.id}`, target: "setting", door: d.id, label: t({ message: `A setting: ${setting}`, context: "governance canvas, suggestion box: aim at a setting" }) });
    }
  }
  if (payload.block.id === "power") out.push({ key: "matrix", target: "matrix", label: t({ message: "A row of the Decision Matrix", context: "governance canvas, suggestion box: aim at a matrix row" }) });
  return out;
}

/**
 * What becomes of a suggestion once it is sent, where the pen's own sentence
 * would promise a vote that cannot take it; null where that sentence is the
 * whole truth. Said in the box BEFORE anybody writes, so a member does not
 * learn it from the Adopt card after filing (audit of Wave 3b, 2026-09-28).
 * The same three cases the adopt route refuses with 409 after the Birthing.
 */
export function suggestionFate(
  option: Pick<SuggestionOption, "target" | "door">,
  pen: PenView | undefined,
  careDoorInAgreement = false,
  careDoorByAgreement = true,
): { text: string; href?: string; label?: string } | null {
  // Before the Birthing, once a conflict agreement is saved (a draft counts),
  // the exit-policy save refuses every canvas write to the care door, and the
  // agreement's editor sits right above this box (audit of Wave 3b,
  // 2026-09-28).
  if (careDoorInAgreement && option.target === "setting" && option.door === "exit:restorative") {
    return {
      text: t({ message: "The village's conflict agreement holds the care door now, so a suggestion here cannot be adopted from the canvas. The change belongs in the agreement above.", context: "governance canvas, suggestion box: the conflict agreement holds the care door" }),
    };
  }
  if (!pen || pen.how !== "ballot") return null;
  if (careDoorByAgreement && option.target === "setting" && option.door === "exit:restorative") {
    return {
      text: t({ message: "The Game has started, so the care door changes only by a vote on the whole conflict agreement, opened from the agreement itself. A suggestion here stays open as a note to the village, and it cannot be adopted from the canvas.", context: "governance canvas, suggestion box: the care door needs a vote after the Game starts" }),
    };
  }
  if (option.target === "purpose") {
    return {
      text: t({ message: "That vote is opened from Start a proposal, with a line on how it serves the purpose. A suggestion here stays open as a note to the village, and it cannot be adopted from the canvas.", context: "governance canvas, suggestion box: the purpose statement goes to a vote" }),
      href: "/propose",
      label: t({ message: "Start a proposal", context: "governance canvas, suggestion box: link to the proposal wizard" }),
    };
  }
  if (option.target === "matrix" || (option.target === "setting" && (option.door === "exit:terms" || option.door === "exit:restorative"))) {
    return { text: t({ message: "The Game has started, so the member who suggests this files it as a proposal, and the village votes on it at the structural tier.", context: "governance canvas, suggestion box: the member files the change as a proposal" }) };
  }
  return null;
}

export function sectionTitlesOf(sections: readonly AnswerSection[]): Record<string, string> {
  return Object.fromEntries(sections.map((s) => [s.id, s.title]));
}

/** The fields the suggestion box collects, all as typed. */
export interface SuggestionFields {
  body: string;
  servesPurpose: string;
  /** A dial's value, or a module's lifecycle. */
  value: string;
  noticePeriodDays: string;
  valuationMethod: string;
  unwindSteps: string;
  involuntaryProcess: string;
  steps: string;
  replyHours: string;
  /** KEEP leaves the role as it is; "" names no role. */
  intakeContactRole: string;
  coverRole: string;
  subject: string;
  approval: string;
  consultation: string;
  information: string;
  method: string;
  riskTags: string;
}

/** Leave a role as it is: the field is not sent at all. */
export const KEEP = "__keep__";

export const EMPTY_FIELDS: SuggestionFields = {
  body: "",
  servesPurpose: "",
  value: "",
  noticePeriodDays: "",
  valuationMethod: "",
  unwindSteps: "",
  involuntaryProcess: "",
  steps: "",
  replyHours: "",
  intakeContactRole: KEEP,
  coverRole: KEEP,
  subject: "",
  approval: "",
  consultation: "",
  information: "",
  method: "",
  riskTags: "",
};

const linesOf = (text: string): string[] => text.split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
const tagsOf = (text: string): string[] => text.split(/[,\n]/).map((s) => s.trim()).filter((s) => s.length > 0);

/**
 * The body POST /api/canvas/proposals takes, from the box's fields. Only the
 * fields somebody filled are sent, so an empty box changes nothing; the shared
 * validator then refuses what is missing in the route's own words.
 */
export function suggestionBody(blockId: CanvasBlockId, option: SuggestionOption, f: SuggestionFields, scoped: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = { blockId, target: option.target, body: f.body.trim() };
  if (scoped && f.servesPurpose.trim()) body.servesPurpose = f.servesPurpose.trim();
  if (option.target === "words") body.sectionId = option.sectionId;
  if (option.target === "matrix") {
    body.change = {
      subject: f.subject,
      approval: f.approval,
      consultation: f.consultation,
      information: f.information,
      method: f.method,
      riskTags: tagsOf(f.riskTags),
    };
  }
  if (option.target !== "setting" || !option.door) return body;
  body.door = option.door;
  const door = CANVAS_DOORS[option.door];
  if (door.kind === "dial") body.change = { value: f.value.trim() };
  else if (door.kind === "module") body.change = { to: f.value };
  else if (door.id === "exit:terms") {
    const c: Record<string, unknown> = {};
    if (f.noticePeriodDays.trim()) c.noticePeriodDays = Number(f.noticePeriodDays.trim());
    if (f.valuationMethod.trim()) c.valuationMethod = f.valuationMethod.trim();
    if (linesOf(f.unwindSteps).length) c.unwindSteps = linesOf(f.unwindSteps);
    if (f.involuntaryProcess.trim()) c.involuntaryProcess = f.involuntaryProcess.trim();
    body.change = c;
  } else {
    const c: Record<string, unknown> = {};
    if (linesOf(f.steps).length) c.steps = linesOf(f.steps);
    if (f.intakeContactRole !== KEEP) c.intakeContactRole = f.intakeContactRole;
    if (f.coverRole !== KEEP) c.coverRole = f.coverRole;
    if (f.replyHours.trim()) c.replyHours = Number(f.replyHours.trim());
    body.change = c;
  }
  return body;
}

/** The box's label for the suggestion's own text, which reads differently per aim. */
export function bodyLabel(option: SuggestionOption, sectionTitles: Record<string, string>): string {
  if (option.target === "words") {
    const section = sectionTitles[String(option.sectionId)] ?? option.sectionId;
    return t({ message: `The words you suggest for ${section}`, context: "governance canvas, suggestion box: label for suggested words" });
  }
  if (option.target === "purpose") return t({ message: "The statement, whole, as the village would read it", context: "governance canvas, suggestion box: label for a suggested purpose statement" });
  if (option.target === "matrix") return t({ message: "Why this row, in a sentence or more", context: "governance canvas, suggestion box: label for why a matrix row is suggested" });
  return t({ message: "Why this change, in a sentence or more", context: "governance canvas, suggestion box: label for why a change is suggested" });
}

/** A dial's definition and current value, as the block's dial door carries it, for the box. */
export interface DialFacts {
  key: string;
  label: string;
  type: string;
  unit: string | null;
  min: number | null;
  max: number | null;
  choices: Array<{ value: string; label: string; hint?: string }> | null;
  value: unknown;
}

/**
 * The dial a door names, as GET /api/canvas/blocks/:id sent it on that door.
 * Read from the block and never from GET /api/game/mechanics, which hides the
 * dials of a module below members: on a new fork that turned the Power
 * block's only dial into a blank text box (audit of Wave 3b, 2026-09-28).
 */
export function dialFor(door: CanvasDoorId, doors: readonly DoorView[]): DialFacts | null {
  const key = CANVAS_DOORS[door].dialKey;
  const dial = doors.find((d) => d.id === door)?.dial ?? null;
  return dial && dial.key === key ? dial : null;
}

/** "Today: 3 vouches" or "Today: Consent". */
export function dialToday(d: DialFacts): string {
  const raw = String(d.value ?? "");
  const choice = d.choices?.find((c) => c.value === raw);
  if (choice) {
    const label = choice.label;
    return t({ message: `Today: ${label}`, context: "governance canvas, a dial's current value, a named choice" });
  }
  const value = `${raw}${d.unit ? ` ${d.unit}` : ""}`;
  return t({ message: `Today: ${value}`, context: "governance canvas, a dial's current value, a number with its unit" });
}

// ── Small words ─────────────────────────────────────────────────────────────

function lowerFirst(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  const last = names.slice(-1)[0];
  const earlier = names.slice(0, -1).join(", ");
  return t({ message: `${earlier} and ${last}`, context: "a list of names, the last joined with and" });
}
