/**
 * LAUNCH ON HYPHA: the shortest way from nothing to a village whose stewards
 * vote there, as a list whose steps turn green by what the chain says.
 *
 * The order is the point. Hypha starts every space at its own voting numbers,
 * and changing them takes a vote, so it is done while the founder is the only
 * member and one vote passes it. People come after that.
 *
 * Nothing here writes anything, and a silent chain leaves a step `unread`.
 */
import type { Pool } from "mysql2/promise";
import {
  HYPHA_APP,
  LAUNCH_PEOPLE,
  LAUNCH_PERCENT,
  slugFrom,
  spaceSlugOf,
  type HyphaLaunch,
  type LaunchStepState,
} from "../../../shared/hyphaPeople";
import * as bridgeRepo from "../../repos/hyphaBridge";
import { tokenDef } from "../ledger";
import { stringVar } from "../variables";
import { soon, spaceNumber } from "./people";
import type { SpaceChain } from "./spaceChain";

const ONE_MEMBER_ONE_VOTE = 2;
const BY_INVITATION = 2;

/** Cut at a word, so a long line does not end in half of one. */
function within(text: string, most: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= most) return s;
  const cut = s.slice(0, most);
  const space = cut.lastIndexOf(" ");
  return (space > most / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "");
}

export async function hyphaLaunch(pool: Pool, chain: SpaceChain, village: { name: string; purpose: string }): Promise<HyphaLaunch> {
  const orgUrl = stringVar("hypha.org_url").trim();
  const spaceId = spaceNumber();
  const spaceSlug = spaceSlugOf(orgUrl);
  const [facts, paid, links, wallets] = await Promise.all([
    spaceId ? soon(chain.spaceFacts(spaceId)) : null,
    spaceId ? soon(chain.subscription(spaceId)) : null,
    bridgeRepo.allLinks(pool),
    bridgeRepo.allWallets(pool),
  ]);
  const mine = new Set(wallets.filter((w) => w.active).map((w) => w.address));
  const members = facts ? facts.members.filter((m) => m !== facts.executor) : [];
  const named = (state: string) => links.filter((l) => l.state === state).map((l) => tokenDef(l.slug)?.name ?? l.slug);

  /** A step the space itself answers: not yet askable, not answered, or what it said. */
  const asked = (answer: object | null, done: boolean): LaunchStepState => (!spaceId ? "todo" : !answer ? "unread" : done ? "done" : "todo");

  return {
    steps: {
      space: spaceSlug ? "done" : "todo",
      number: asked(facts, true),
      voting: asked(facts, !!facts && facts.quorum >= LAUNCH_PERCENT && facts.unity >= LAUNCH_PERCENT && facts.votingPowerSource === ONE_MEMBER_ONE_VOTE),
      entry: asked(facts, facts?.joinMethod === BY_INVITATION),
      people: asked(facts, members.length >= LAUNCH_PEOPLE),
      subscription: asked(paid, !!paid && (paid.active || paid.trialLeft)),
      token: named("linked").length && !named("quarantined").length ? "done" : "todo",
    },
    orgUrl,
    spaceId,
    spaceSlug,
    paste: { name: within(village.name, 50), purpose: within(village.purpose, 300), slug: slugFrom(village.name) },
    space: facts
      ? {
          members: members.length,
          linked: members.filter((m) => mine.has(m)).length,
          quorum: facts.quorum,
          unity: facts.unity,
          oneMemberOneVote: facts.votingPowerSource === ONE_MEMBER_ONE_VOTE,
          byInvitation: facts.joinMethod === BY_INVITATION,
        }
      : null,
    subscription: paid,
    tokens: { linked: named("linked"), waiting: named("pending"), stopped: named("quarantined") },
  };
}

/**
 * The space's number, asked of Hypha by the name in its address. Hypha shows
 * that number nowhere a person can find it. Null when it did not answer.
 */
export async function findSpaceNumber(slug: string, get: (url: string, timeoutMs: number) => Promise<any>): Promise<{ spaceId: string | null } | null> {
  try {
    const space = await get(`${HYPHA_APP}/api/v1/spaces/${encodeURIComponent(slug)}`, 10_000);
    if (space === null) return { spaceId: null };
    if (space?.slug !== slug) return null;
    const n = space.web3SpaceId;
    return { spaceId: Number.isSafeInteger(n) && n > 0 ? String(n) : null };
  } catch {
    return null;
  }
}
