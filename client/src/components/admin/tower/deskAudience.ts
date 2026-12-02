/**
 * WHO A LETTER GOES TO, as one grouped choice (design/TOWER.md 2.4, stone 2). Today the Letters room asks twice: the
 * kind, then the path or the gathering. The desk asks once, and the answer is the same `LetterAudience` the letter
 * routes already read (shared/comms/letters.ts), so nothing on the server changes.
 *
 * A choice is one string: `members`, `everyone`, `path:<id>` or `gathering:<id>`, or one of the three applicant
 * audiences (the lead, 2 Dec 2026): `applicants:all`, `applicants:roles` or `applicants:people`, whose roles, people and
 * stages are chosen beside it (`ApplicantPicked`), by the same rule the Letters room uses
 * (`applicantAudienceFrom`, shared/comms/letters.ts). Pure.
 */
import { APPLICANT_PICKS, applicantAudienceFrom, NO_PICK, type ApplicantPick, type ApplicantPicked, type LetterAudience } from "@shared/comms/letters";

export type AudienceValue = string;

export const DEFAULT_AUDIENCE: AudienceValue = "members";

/** The choice for an audience. */
export function audienceValue(a: LetterAudience): AudienceValue {
  if (a.kind === "applicants") return `applicants:${a.pick}`;
  if (a.kind === "path") return `path:${a.pathId}`;
  if (a.kind === "gathering") return `gathering:${a.eventId}`;
  return a.kind;
}

/** The applicant pick a choice names, or null when it names none. */
export function applicantPickOf(value: AudienceValue): ApplicantPick | null {
  const pick = value.startsWith("applicants:") ? value.slice("applicants:".length) : "";
  return (APPLICANT_PICKS as readonly string[]).includes(pick) ? (pick as ApplicantPick) : null;
}

/**
 * The audience a choice names, or null for a choice that names none, or an applicant choice that still needs a role
 * or a person.
 */
export function audienceFrom(value: AudienceValue, picked: ApplicantPicked = NO_PICK): LetterAudience | null {
  const pick = applicantPickOf(value);
  if (pick) return applicantAudienceFrom(pick, picked);
  if (value === "members" || value === "everyone") return { kind: value };
  const at = value.indexOf(":");
  if (at < 1) return null;
  const kind = value.slice(0, at);
  const id = value.slice(at + 1);
  if (!id) return null;
  if (kind === "path") return { kind, pathId: id };
  if (kind === "gathering") return { kind, eventId: id };
  return null;
}
