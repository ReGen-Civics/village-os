/**
 * THE READER'S PATH, for every surface that names a next step (the Root).
 *
 * A signed-in member's path is the server's own answer (`me.path`,
 * server/lib/pathFacts.ts), read at most once per half minute across the
 * whole app, because every page mounts its own Layout and the strip sits in
 * all of them. A profile change (a quest turned in, an agreement aligned)
 * clears it, which is exactly when the step moves. A visitor has no account
 * to read, so their path is worked out here by the same conductor
 * (shared/yourPath.ts) from the clock, and from their confirmed applications
 * once their address is proved (their visitor profile).
 *
 * This file imports the conductor, so it belongs to the lazy chunks that draw
 * the path and never to the app shell.
 */
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchGameMe, type GameMe } from "@/lib/gameApi";
import { onProfileRefresh } from "@/lib/profileRefresh";
import { isVerifiedVisitor } from "@/lib/entranceStatus";
import { civilDay, visitorFacts, yourPathAll, VISITOR_APPLICATIONS_PATH, type PathAnswer, type PathMilestone, type ProposalFacts } from "@shared/yourPath";

export interface PathView extends PathAnswer {
  today: string;
  also: PathAnswer[];
  dates: Partial<Record<PathMilestone, string>>;
  /** True for somebody with no account. */
  visitor: boolean;
}

const TTL_MS = 30_000;
let cache: { at: number; path: PathView | null } | null = null;

/** For tests, and for a page that knows the path just moved. */
export function clearPathCache(): void {
  cache = null;
  visitorCache = null;
}

/** Hand the cache a payload a page already fetched, so the strip does not ask again. */
export function rememberPath(me: Pick<GameMe, "path"> | null | undefined): void {
  if (me?.path) cache = { at: Date.now(), path: { ...me.path, visitor: false } };
}

export function visitorPath(now: Date = new Date(), proposals: ProposalFacts[] = []): PathView {
  const all = yourPathAll(visitorFacts(now, "UTC", null, proposals));
  return { ...all[0], today: civilDay(now, "UTC"), also: all.slice(1), dates: {}, visitor: true };
}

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

async function readVisitorProposals(): Promise<ProposalFacts[]> {
  if (visitorCache && Date.now() - visitorCache.at < TTL_MS) return visitorCache.proposals;
  // Asked only of a visitor whose address is proved (the lead, 10 Dec 2026): every other signed-out reader is answered
  // 401, and the QA probe of 9 Dec found that refusal in the console of every page, from the path line above it.
  const res = (await isVerifiedVisitor()) ? await fetch("/api/visitor/me", { credentials: "same-origin" }) : null;
  const proposals = res?.ok ? visitorProposals(((await res.json().catch(() => null)) as { profile?: any } | null)?.profile) : [];
  visitorCache = { at: Date.now(), proposals };
  return proposals;
}

/** The reader's path, or null while it is not known yet (and for a member on a server older than the path). */
export function usePath(): PathView | null {
  return usePathState().path;
}

/**
 * The path and whether the answer is in: `known` is false only while it is
 * still being worked out, so a surface can hold its space until then and draw
 * nothing once the answer is that there is no path (the root strip, which
 * used to appear 76px tall after the page had drawn and push it all down).
 */
export function usePathState(): { path: PathView | null; known: boolean } {
  const { user, loading } = useAuth() as { user: unknown; loading?: boolean };
  const fresh = !!user && !!cache && Date.now() - cache.at < TTL_MS;
  const [state, setState] = useState<{ path: PathView | null; known: boolean }>(() => (fresh && cache ? { path: cache.path, known: true } : { path: null, known: false }));
  const setPath = (path: PathView | null) => setState({ path, known: true });

  useEffect(() => {
    if (loading) return;
    if (!user) {
      // The clock's answer at once, then the visitor's own confirmed applications when their address is proved.
      setPath(visitorPath());
      let here = true;
      void readVisitorProposals()
        .then((proposals) => {
          if (here && proposals.length) setPath(visitorPath(new Date(), proposals));
        })
        .catch(() => undefined);
      return () => {
        here = false;
      };
    }
    let live = true;
    const load = (force: boolean) => {
      if (!force && cache && Date.now() - cache.at < TTL_MS) {
        setPath(cache.path);
        return;
      }
      void fetchGameMe()
        .then((me) => {
          const next = me?.path ? { ...me.path, visitor: false } : null;
          cache = { at: Date.now(), path: next };
          if (live) setPath(next);
        })
        // A failed read is an answer too: no path to show, and no space to hold for one.
        .catch(() => {
          if (live) setState((s) => (s.known ? s : { path: null, known: true }));
        });
    };
    load(false);
    const off = onProfileRefresh(() => {
      cache = null;
      load(true);
    });
    return () => {
      live = false;
      off();
    };
  }, [user, loading]);

  return state;
}
