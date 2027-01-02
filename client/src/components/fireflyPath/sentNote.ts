/**
 * WHAT A SEND'S ANSWER SAYS ABOUT A CONFIRMED-AT-SEND APPLICATION (the lead's Q4, 7 Dec 2026), read by the page
 * after Send and by the conversation path. A module of its own, with no components, so the conversation path can
 * read it without pulling the thresholds into its chunk (scripts/route-first-view.json, /propose-a-role).
 */
import type { StepAfterSubmit } from "@shared/openProposals";
import type { SentNote } from "./Thresholds";

/** A status page address of its own, or null. */
export const ownStatusPath = (v: unknown): string | null => (typeof v === "string" && v.startsWith("/application-status/") ? v : null);
/** The dated steps after submit the server carried, checked. */
export const stepsFrom = (v: unknown): StepAfterSubmit[] => (Array.isArray(v) ? v.filter((x: any) => x && typeof x.name === "string" && typeof x.when === "string").slice(0, 8) : []);

/** The confirmed-at-send part of a send's answer, for a SentNote: nothing unless the server says it confirmed. */
export function confirmedFrom(data: any): Pick<SentNote, "confirmed" | "statusPath" | "steps" | "emailed" | "inProfile"> {
  if (data?.confirmed !== true) return {};
  return { confirmed: true, statusPath: ownStatusPath(data.statusPath), steps: stepsFrom(data.steps), ...(data.emailed === false ? { emailed: false } : {}), ...(data.inProfile === true ? { inProfile: true } : {}) };
}
