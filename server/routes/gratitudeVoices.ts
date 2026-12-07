/**
 * The hero of the Gratitude wall: one public read.
 *
 * A route module rather than another entry in server/index.ts, following the
 * pattern server/routes/faqs.ts set out. `register(app, deps)` is the only
 * export that touches Express, and the dependency slice is the complete list
 * of what this route can reach: a pool, and nothing else.
 *
 * ── THE HERO IS ANONYMOUS AND THE WALL IS NOT, AND THAT IS DELIBERATE ────
 *
 * `heroVoices` selects `message` and an opaque row id. No name, no handle, no
 * amount, no timestamp. That is what lets the hero be the one thing a stranger
 * meets first: unattributed sentences are not a directory of anybody, and the
 * hero's own examples could not exist otherwise.
 *
 * The WALL below it now carries names, handles and portraits, on Rye's ruling
 * of 2026-09-06. The cost was stated before it was made and is recorded here
 * because it is the kind of thing a later reader will want the reasoning for:
 * `resolveTyped` in server/lib/gratitude.ts chose handles over a member picker
 * precisely because a picker needs a DIRECTORY, and it ends "nothing here can
 * be asked for a LIST". Sixty rows of handle and portrait on an unauthenticated
 * endpoint is that list. It was raised, it was decided, and the decision is the
 * village's to make.
 *
 * What the ruling does NOT reach, and what this route therefore still honours:
 * the three fields it serves are exactly the three `publicView` serves with no
 * privacy flag consulted (name, handle, fronted character). Nothing gated by a
 * member's own settings is added, and `showHearts` keeps meaning their
 * BALANCES rather than their appearance here.
 *
 * ── NO CACHING HEADER, DELIBERATELY ──────────────────────────────────────
 *
 * The hero changes the moment somebody sends, and the send animation on the
 * page re-reads this. A cached hero would show a member the wall as it was
 * before their own thanks landed, which is the one moment the page most needs
 * to be right.
 */
import type { Express } from "express";

import type { AppDeps } from "../lib/appDeps";
import { heroVoices, wallEntries, type WallLogRow } from "../lib/gratitudeVoices";
import { firstNameOf, VISITOR_NEUTRAL_NAME } from "../lib/peopleLock";
import { membersHidingFirstName } from "../lib/profile";
import type { WallPerson } from "../../shared/gratitudeVoices";
import { GAME_BUILDER, isGameBuilder } from "../../shared/fixThanks";

/**
 * One side of a thanks as a visitor reads it: the first name, with no portrait and no profile address. A member
 * who turned off "Show my first name to visitors" is `VISITOR_NEUTRAL_NAME` instead, never a name or an initial.
 */
export function strangerSees(who: WallPerson, keepsNameFromVisitors = false): WallPerson {
  return { name: keepsNameFromVisitors ? VISITOR_NEUTRAL_NAME : firstNameOf(who.name), handle: null, avatar: null };
}

/**
 * The log arrives as a FUNCTION rather than as the repo.
 *
 * `gratitudeRepo` is not in `AppDeps`, and widening that type to add it would
 * hand every future route module the whole gratitude log whether or not it
 * asked. The slice a route module declares is meant to be the complete list of
 * what it can reach, and "one read of the log" is the honest size of what this
 * one needs.
 */
type Deps = Pick<AppDeps, "getPool" | "authedUser"> & {
  gratitudeLog: () => Promise<WallLogRow[]>;
  /** The members who keep their first name from visitors (server/lib/profile.ts). Tests hand one in. */
  hidingFirstName?: () => Promise<Set<string>>;
};

export function register(app: Express, deps: Deps): void {
  const { getPool, gratitudeLog, authedUser } = deps;
  const hidingFirstName = deps.hidingFirstName ?? (() => membersHidingFirstName(getPool()));

  app.get("/api/game/gratitude/voices", async (_req, res) => {
    try {
      res.json(await heroVoices(getPool()));
    } catch {
      // An empty hero is a page with no opening line, which is worse than a
      // page that says nothing. The wall below still renders, so this answers
      // with an honest empty set rather than a 500 that blanks the route.
      res.json({ voices: [], realTotal: 0 });
    }
  });

  /*
   * A STRANGER READS FIRST NAMES ONLY (R097, and the lead, 24 Nov 2026: "yes public and first names too - this
   * shows how we create and will keep it public"). The wall answers a signed-out visitor with each person's first
   * name and nothing else: no full name, no portrait and no handle, since a handle is the address of a profile.
   * While the village keeps its people for members the lock in front of every route (server/lib/peopleLock.ts)
   * takes the first names too. A signed-in member reads the wall as before. A member who turned off "Show my
   * first name to visitors" reads as "A member" on either side of a thanks they gave or received.
   */
  app.get("/api/game/gratitude/wall", async (req, res) => {
    const log = await gratitudeLog();
    const entries = await wallEntries(getPool(), log);
    if (await authedUser(req)) return res.json(entries);
    const hidden = await hidingFirstName();
    const sides = new Map(log.map((g) => [g.id, g]));
    const keeps = (id: string | undefined) => !!id && hidden.has(String(id));
    res.json(
      entries.map((e) => {
        const g = sides.get(e.id);
        // The Game Builder is the village thanking someone, not a person with a first name: it reads whole (fix desk thanks).
        const from = isGameBuilder(g?.fromId) ? { name: GAME_BUILDER, handle: null, avatar: null } : strangerSees(e.from, keeps(g?.fromId));
        return { ...e, from, to: strangerSees(e.to, keeps(g?.toId)) };
      }),
    );
  });
}
