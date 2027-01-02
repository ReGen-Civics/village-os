/**
 * THE DAILY LOOK at what the village trusts on Hypha.
 *
 * A link was checked once, on the day it was made. Hypha's own settings can
 * change after that: a vote in the space can, and so can whoever keeps Hypha's
 * contracts. This reads them again each day while anything is linked.
 *
 *   about a token   it stops, both ways, and a person looks. The reason is the
 *                   finding, and starting it again accepts what was read.
 *   about a space   the stewards are told. Nothing stops. So they are of a token
 *                   linked to a space that is not the village's own.
 *
 * ONCE FOR EACH CHANGE. What was already found stays on the page and is not
 * told again, and a token a person has started again is not stopped for the same
 * finding. Only something new acts.
 *
 * A CHAIN THAT DOES NOT ANSWER CHANGES NOTHING: not a finding, not a baseline,
 * not the block the next look starts from.
 */
import type { Pool } from "mysql2/promise";
import type { WatchCode, WatchFinding } from "../../../shared/hyphaHomes";
import { acceptWatch, saveWatch, watchRow } from "../../repos/hyphaHomes";
import * as repo from "../../repos/hyphaBridge";
import { contractsOf } from "../../repos/hyphaOperator";
import { refusalWords, sentences, type RefusalWords } from "../refuse";
import { stringVar } from "../variables";
import { inTransaction } from "./bridge";
import type { SpaceFacts, SpaceSubscription } from "./spaceChain";
import type { TokenWatchFacts, WatchChain } from "./watchChain";

export interface WatchCtx {
  pool: Pool;
  chain: WatchChain;
  /** The chain the village is on, or null when it did not say. */
  chainId(): Promise<number | null>;
  now?: () => Date;
}

/** Fewer than half the voting power is enough to pass something. */
const ENOUGH = 51;
const SOON_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

const key = (f: WatchFinding) => `${f.code}|${f.detail}`;
/** What is there now and was not there at the last look. */
export const fresh = (now: readonly WatchFinding[], before: readonly WatchFinding[]): WatchFinding[] => {
  const had = new Set(before.map(key));
  return now.filter((f) => !had.has(key(f)));
};

/** What is wrong with a token, against its link and what the village has accepted. */
export function tokenFindings(
  now: TokenWatchFacts,
  accepted: TokenWatchFacts | null,
  link: { bridgeAddress: string | null },
  ownMinters: readonly string[] = [],
): WatchFinding[] {
  const out: WatchFinding[] = [];
  const say = (code: WatchCode, detail = "") => out.push({ code, detail });
  if (!now.regular) say("other-kind");
  if (now.credit) say("credit-on");
  if (now.selling) say("for-sale");
  if (!now.transferable) say("not-sendable");
  if (now.sendList) say("send-list");
  if (now.archived) say("archived");
  if (now.autoMinting) say("mints-alone");
  if (now.executor !== link.bridgeAddress) say("other-owner", now.executor);
  if (accepted && now.code !== accepted.code) say("new-code", now.code);
  if (accepted?.helper !== undefined && now.helper !== accepted.helper) say("new-helper", now.helper ?? "");
  const fine = new Set([...(accepted?.minters ?? []), ...ownMinters.map((a) => a.toLowerCase()), link.bridgeAddress ?? ""]);
  // On the first look nobody has accepted anything yet, so every right to mint is news.
  for (const m of now.minters) if (!fine.has(m)) say("new-minter", m);
  return out;
}

export interface SpaceSeen {
  members: string[];
  unity: number;
  quorum: number;
  votingPowerSource: number;
}

/** What to tell the stewards about the space. Changes are against the last look, the rest is how it stands. */
export function spaceFindings(
  now: SpaceFacts,
  paid: SpaceSubscription | null,
  before: SpaceSeen | null,
  treasuries: readonly string[],
  at: Date,
): WatchFinding[] {
  const out: WatchFinding[] = [];
  const say = (code: WatchCode, detail = "") => out.push({ code, detail });
  if (treasuries.some((t) => t !== now.executor)) say("space-treasury", now.executor);
  if (now.unity < ENOUGH || now.quorum < ENOUGH) say("weak-vote", `${now.quorum}/${now.unity}`);
  if (now.members.length < 2) say("one-member", String(now.members.length));
  if (paid && !paid.active && !paid.trialLeft) say("unpaid");
  else if (paid?.active && paid.paidUntil && new Date(paid.paidUntil).getTime() - at.getTime() < SOON_DAYS * DAY) say("unpaid-soon", paid.paidUntil.slice(0, 10));
  if (before) {
    for (const m of now.members) if (!before.members.includes(m)) say("member-in", m);
    for (const m of before.members) if (!now.members.includes(m)) say("member-out", m);
    if (now.unity !== before.unity || now.quorum !== before.quorum || now.votingPowerSource !== before.votingPowerSource) say("vote-changed", `${now.quorum}/${now.unity}`);
  }
  return out;
}

/** What a stopped token carries for each finding, with its code, as the verifier writes its own. */
const REASON: Partial<Record<WatchCode, (detail: string) => RefusalWords>> = {
  "other-kind": () => refusalWords("hypha.stopOtherKind", "This is not one of Hypha's ordinary tokens, so it could not come home whole"),
  "credit-on": () => refusalWords("hypha.stopCreditOn", "Mutual Credit was turned on for this token on Hypha, and it can make tokens nobody listed here"),
  "for-sale": () => refusalWords("hypha.stopForSale", "This token was put up for sale on Hypha, and a sale makes tokens nobody listed here"),
  "not-sendable": () => refusalWords("hypha.stopNotSendable", "On Hypha this token can no longer be sent, so nobody could bring it home"),
  "send-list": () => refusalWords("hypha.stopSendList", "On Hypha only a list of addresses may send this token now, so a member may not be able to bring it home"),
  archived: () => refusalWords("hypha.stopArchived", "This token was archived on Hypha"),
  "mints-alone": () => refusalWords("hypha.stopMintsAlone", "Proposal Auto-Minting was turned on for this token on Hypha, and it can make tokens nobody listed here"),
  "other-owner": (address) => refusalWords("hypha.stopOtherOwner", "This token answers to another address on Hypha now: {address}", { address }),
  "new-code": (address) => address
    ? refusalWords("hypha.stopNewCode", "The code of this token's contract was replaced. It runs {address} now", { address })
    : refusalWords("hypha.stopOtherCode", "The code of this token's contract was replaced"),
  "new-helper": (address) => address
    ? refusalWords("hypha.stopNewHelper", "{address} may move anybody's tokens on Hypha now without asking them", { address })
    : refusalWords("hypha.stopHelperGone", "Who may move anybody's tokens on Hypha without asking them was changed"),
  "new-minter": (address) => refusalWords("hypha.stopNewMinter", "{address} may make this token on Hypha now, and no list here covers what it makes", { address }),
};

export interface WatchReport {
  looked: number;
  silent: number;
  /** Tokens this look stopped. */
  stopped: Array<{ slug: string; reason: string }>;
  /** Spaces with something new to tell the stewards. */
  spaces: Array<{ spaceId: string; found: WatchFinding[] }>;
}

export async function lookAtHypha(ctx: WatchCtx): Promise<WatchReport> {
  const report: WatchReport = { looked: 0, silent: 0, stopped: [], spaces: [] };
  const links = (await repo.allLinks(ctx.pool)).filter((l) => l.state !== "pending" && l.contract && l.bridgeAddress);
  if (!links.length) return report;
  const chainId = await ctx.chainId();

  const spaces = new Map<string, repo.LinkRow[]>();
  for (const l of links) {
    if (chainId === null || l.chainId !== chainId) report.silent += 1;
    else if (l.spaceId) spaces.set(l.spaceId, [...(spaces.get(l.spaceId) ?? []), l]);
  }
  for (const [spaceId, mine] of Array.from(spaces)) {
    const space = await ctx.chain.spaceFacts(spaceId);
    for (const link of mine) {
      const stopped = await lookAtToken(ctx, link, space);
      if (stopped === null) report.silent += 1;
      else {
        report.looked += 1;
        if (stopped) report.stopped.push({ slug: link.slug, reason: stopped });
      }
    }
    if (!space) continue;
    const subject = `space:${spaceId}`;
    const before = await watchRow<SpaceSeen>(ctx.pool, subject);
    const paid = await ctx.chain.subscription(spaceId);
    const found = spaceFindings(space, paid, before?.seen ?? null, mine.map((l) => l.bridgeAddress!), (ctx.now ?? (() => new Date()))());
    // No answer about the payment says nothing new about it, and forgets nothing.
    if (!paid) found.push(...(before?.findings ?? []).filter((f) => f.code === "unpaid" || f.code === "unpaid-soon"));
    const ours = stringVar("hypha.space_id").trim();
    if (ours && ours !== spaceId) found.push({ code: "other-space", detail: spaceId });
    const news = fresh(found, before?.findings ?? []);
    const seen: SpaceSeen = { members: space.members, unity: space.unity, quorum: space.quorum, votingPowerSource: space.votingPowerSource };
    await saveWatch(ctx.pool, { subject, seen, accepted: null, findings: found, scanBlock: 0 });
    if (news.length) report.spaces.push({ spaceId, found: news });
  }
  return report;
}

/** The reason it stopped, "" when all is well or nothing is new, and null when the chain did not answer. */
async function lookAtToken(ctx: WatchCtx, link: repo.LinkRow, space: SpaceFacts | null): Promise<string | null> {
  const subject = `token:${link.slug}`;
  const before = await watchRow<TokenWatchFacts>(ctx.pool, subject);
  // Everybody seen with the right before, and the people of the space.
  const people = [...(before?.seen?.announced ?? []), ...(before?.seen?.minters ?? []), ...(space?.members ?? []), ...(space ? [space.creator] : [])];
  const now = await ctx.chain.token(link.contract!, { fromBlock: before ? before.scanBlock + 1 : 0, people });
  if (!now) return null;
  const seen: TokenWatchFacts = { ...now, announced: Array.from(new Set([...(before?.seen?.announced ?? []), ...now.announced])).sort() };
  // The village's own bridge contracts (0484) may make this token: an admin put each of them here.
  const own = (await contractsOf(ctx.pool, link.slug)).map((c) => c.contract);
  const found = tokenFindings(now, before?.accepted ?? null, link, own);
  const news = fresh(found, before?.findings ?? []);
  // The first reading is what later ones are held to. A right to mint found on that day is not accepted by being there.
  const accepted = before?.accepted ?? { ...seen, minters: [] };
  const reasons = news.flatMap((f) => REASON[f.code]?.(f.detail) ?? []);
  return inTransaction(ctx.pool, async (conn) => {
    const row = await repo.linkLocked(conn, link.slug);
    // It was linked to another contract meanwhile: this reading is about the old one.
    if (row?.contract !== link.contract) return "";
    await saveWatch(conn, { subject, seen, accepted, findings: found, scanBlock: now.toBlock });
    if (!news.length || row.state !== "linked") return "";
    await repo.setLinkState(conn, link.slug, "quarantined", reasons);
    return sentences(reasons);
  });
}

/** A person started a stopped token again, with a reason: what the last look read is what the village goes by now. */
export const acceptWhatWasSeen = (pool: Pool, slug: string): Promise<void> => acceptWatch(pool, `token:${slug}`);
