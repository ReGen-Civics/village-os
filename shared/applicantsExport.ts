/**
 * THE APPLICANTS, AS A SPREADSHEET (the lead, 2 Dec 2026: "I need the full list of emails of people who've applied ...
 * for now just a csv file for the list would be great"). The pure half: the columns, the words, the file's safety.
 * The read is server/repos/applicantsExport.ts; the door is server/routes/applicantsExport.ts.
 *
 *   ONE ROW PER PERSON PER PROPOSAL   a proposal for a role from outside, a pitch for a future venture, a member's
 *                                     application for a role, or a joining form (the coordinator, 2 Dec 2026: the
 *                                     list is complete, and `already_member` tells members apart)
 *   EIGHT COLUMNS, NOTHING ELSE       never an answer, a reference, the background check, a note, a vote or a score
 *   LETTERS                           yes only when the address has a yes to letters on file NOW, the answer every
 *                                     letter's count already reads: a person who stopped letters reads no
 *   IN ARRIVAL ORDER                  nothing here ranks, sorts by merit or suggests anybody
 *
 * The file opens safely in a spreadsheet: a cell that starts like a formula is neutralised, every cell is quoted, and
 * the file starts with a byte order mark so a name like "Peña" opens as written in Excel.
 */
import { TRACK_WORDS, type TrackStage } from "./applicantOnboarding";

export const APPLICANTS_EXPORT_COLUMNS = ["name", "email", "proposed_for", "kind", "stage", "proposed_on", "letters", "already_member"] as const;

export const APPLICANT_EXPORT_KINDS = ["role", "venture", "joining form"] as const;
export type ApplicantExportKind = (typeof APPLICANT_EXPORT_KINDS)[number];

export interface ApplicantExportRow {
  name: string;
  email: string;
  /** The role or venture names, or the joining form's kind in words. */
  proposedFor: string;
  kind: ApplicantExportKind;
  stage: string;
  /** The day it was sent, YYYY-MM-DD (UTC), or empty when unknown. */
  proposedOn: string;
  letters: boolean;
  /** An accepted member of the village now (server/lib/applicantAccount.ts `isAcceptedMember`). */
  alreadyMember: boolean;
}

/** A proposal's stage in words: its step on the Gate's track, or how it ended. */
export const EXPORT_ENDED_WORDS = { declined: "Declined", withdrawn: "Withdrawn" } as const;

export function stageWords(s: TrackStage | keyof typeof EXPORT_ENDED_WORDS): string {
  return s === "declined" || s === "withdrawn" ? EXPORT_ENDED_WORDS[s] : TRACK_WORDS[s];
}

/** A joining form's step in words (shared/gateInbound.ts INBOUND_STEPS), and a declined one. Anything else as stored. */
const JOINING_STEP_WORDS: Record<string, string> = { new: "New", reviewing: "Reviewing", "in-conversation": "In conversation", accepted: "Accepted", declined: "Declined" };

export function joiningStepWords(status: string | null | undefined): string {
  const s = String(status || "new").toLowerCase();
  return JOINING_STEP_WORDS[s] ?? s;
}

/**
 * One cell. A cell that starts with = + - @ (or a tab or carriage return) is a formula to a spreadsheet: a leading
 * apostrophe makes it text. Then the quotes are doubled and the whole cell quoted. Same rule as the submissions export.
 */
export function csvCell(value: string): string {
  const v = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${v.replace(/"/g, '""')}"`;
}

/** The whole file: a byte order mark, the header, one line per row, CRLF line ends. PURE. */
export function applicantsCsv(rows: readonly ApplicantExportRow[]): string {
  const lines = [APPLICANTS_EXPORT_COLUMNS.map(csvCell).join(",")];
  const yn = (b: boolean) => (b ? "yes" : "no");
  for (const r of rows) lines.push([r.name, r.email, r.proposedFor, r.kind, r.stage, r.proposedOn, yn(r.letters), yn(r.alreadyMember)].map(csvCell).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

const ROLE_ID = /^[A-Za-z0-9_.:-]{1,64}$/;

/** The optional role filter from the query: none, a role id, or null when it is not one. */
export function exportRoleOf(raw: unknown): { roleId: string | null } | null {
  if (raw === undefined || raw === null || raw === "") return { roleId: null };
  return typeof raw === "string" && ROLE_ID.test(raw) ? { roleId: raw } : null;
}

/** The file's name, with the day it was made. */
export function exportFileName(now: Date): string {
  return `applicants-${now.toISOString().slice(0, 10)}.csv`;
}
