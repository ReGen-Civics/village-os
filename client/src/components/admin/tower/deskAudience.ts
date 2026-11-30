/**
 * WHO A LETTER GOES TO, as one grouped choice (design/TOWER.md 2.4, stone 2). Today the Letters room asks twice: the
 * kind, then the path or the gathering. The desk asks once, and the answer is the same `LetterAudience` the letter
 * routes already read (shared/comms/letters.ts), so nothing on the server changes.
 *
 * A choice is one string: `members`, `everyone`, `path:<id>` or `gathering:<id>`. Pure.
 */
import type { LetterAudience } from "@shared/comms/letters";

export type AudienceValue = string;

export const DEFAULT_AUDIENCE: AudienceValue = "members";

/** The choice for an audience. */
export function audienceValue(a: LetterAudience): AudienceValue {
  if (a.kind === "path") return `path:${a.pathId}`;
  if (a.kind === "gathering") return `gathering:${a.eventId}`;
  return a.kind;
}

/** The audience a choice names, or null for a choice that names none. */
export function audienceFrom(value: AudienceValue): LetterAudience | null {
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
