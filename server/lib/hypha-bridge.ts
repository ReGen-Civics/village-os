/**
 * The Hypha handoff: where a change goes to be voted on Hypha, and the title it
 * carries there. THE ONE HOME for every URL that sends a member toward Hypha to
 * ACT (the read-only deep links stay in shared/hypha.ts).
 *
 * What crosses is a mechanics proposal: the page on Hypha where an agreement is
 * written, and the document to paste into it. Hypha's page reads nothing from
 * its address, so the address carries nothing, and the client copies the
 * document before it opens the page.
 *
 * What comes back is the proposal's number, never its title: no event on the
 * chain carries one. The `[gm:<id>]` marker helps a person find the proposal
 * again, and a delivery that carries the words can still be matched on it.
 */
import { HYPHA_TITLE_MAX, newAgreementUrl } from "../../shared/hyphaDecisions";

export interface MechanicsHandoff {
  /** False when the village has no Hypha configured: the surface hides. */
  configured: boolean;
  /** Where an agreement is written on Hypha, or null while unconfigured. */
  url: string | null;
  /** The exact title to give it there (marker included). Hypha takes 50 characters. */
  title: string;
}

/**
 * Build the handoff for a mechanics proposal. `orgUrl` is the village's
 * hypha.org_url variable (blank = not configured); `proposalsUrl` is the
 * resolved proposals deep link from shared/hypha.ts, which a deployment on an
 * address of its own overrides.
 */
export function buildMechanicsHandoff(input: {
  orgUrl: string;
  proposalsUrl: string;
  proposalId: string;
  proposalTitle: string;
}): MechanicsHandoff {
  const title = `[gm:${input.proposalId}] ${input.proposalTitle}`.slice(0, HYPHA_TITLE_MAX).trim();
  const base = String(input.proposalsUrl || "").trim().replace(/\/$/, "");
  if (!String(input.orgUrl || "").trim() || !base) return { configured: false, url: null, title };
  const own = base === `${String(input.orgUrl).trim().replace(/\/$/, "")}/agreements` ? newAgreementUrl(input.orgUrl) : null;
  return { configured: true, url: own ?? `${base}/create`, title };
}

/**
 * Extract the proposal id from a `[gm:<id>]` marker wherever it appears: a
 * title, a callback payload field, a pasted reference. Deliberately liberal in
 * position, strict in shape.
 */
export function extractMechanicsMarker(text: string): string | null {
  const m = /\[gm:([a-z0-9-]+)\]/i.exec(String(text ?? ""));
  return m ? m[1] : null;
}
