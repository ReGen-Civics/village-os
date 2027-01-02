/**
 * A SIGNED-OUT VISITOR'S OWN APPLICATIONS, for the path (lib/usePath.ts). Its own chunk, loaded only for a signed-out
 * reader, because the front door's first view is at its budget to the byte (scripts/route-first-view.json, 10 Dec 2026).
 */
import { VISITOR_APPLICATIONS_PATH, type ProposalFacts } from "@shared/yourPath";
import { gateHinted, readEntranceStatus } from "./entranceStatus";

/** The visitor's answer is read at most once per half minute, as the member's path is. */
const TTL_MS = 30_000;

/**
 * A visitor's confirmed applications, as the path reads them (the lead's Q3, 7 Dec 2026). Only a visitor whose address
 * is proved has a profile to read; anybody else is answered 401 and has none. Each is followed on the visitor's own
 * list, so its page is that list.
 */
export function visitorProposals(profile: { applications?: Array<{ id?: unknown; status?: unknown }> } | null | undefined): ProposalFacts[] {
  return (profile?.applications ?? [])
    .filter((a) => a && typeof a.id === "string" && a.status === "confirmed")
    .map((a) => ({ ref: String(a.id), statusHref: VISITOR_APPLICATIONS_PATH, status: "confirmed" as const, step: null, by: null, withRole: null, termsToAnswer: false, invite: null, ownAccountAtAdoption: false, nextSeason: null }));
}

let visitorCache: { at: number; proposals: ProposalFacts[] } | null = null;

export async function readVisitorProposals(): Promise<ProposalFacts[]> {
  if (visitorCache && Date.now() - visitorCache.at < TTL_MS) return visitorCache.proposals;
  // Asked only of a visitor whose address is proved (the lead, 10 Dec 2026): every other signed-out reader is answered
  // 401, and the QA probe of 9 Dec found that refusal in the console of every page, from the path line. No entrance
  // kept (no gate hint) means no visitor profile exists, so nothing is asked there either.
  const res = gateHinted() && (await readEntranceStatus())?.verifiedVisitor ? await fetch("/api/visitor/me", { credentials: "same-origin" }) : null;
  const proposals = res?.ok ? visitorProposals(((await res.json().catch(() => null)) as { profile?: any } | null)?.profile) : [];
  visitorCache = { at: Date.now(), proposals };
  return proposals;
}

/** For tests: forget the visitor's answer. */
export function forgetVisitorRead(): void {
  visitorCache = null;
}
