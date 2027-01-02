/**
 * WHOSE HYPHA ACCOUNT IS WHOSE.
 *
 * Two ways in. A member asks, and a steward confirms after looking at the
 * member's own Hypha profile. Or the member signs in to Hypha, and Hypha says
 * which wallet is theirs (connect.ts). Both end in `recordWallet`
 * (bridge.ts), so the wallet rules are one set of rules: an address belongs to
 * one member for good, and nothing changes while a move is on its way.
 *
 * Nothing a member types is believed by itself. What they typed is shown to a
 * steward, and is never said back to another member.
 *
 * Unlinking is open whatever the module says. So is taking back an ask.
 */
import { randomUUID } from "crypto";
import type { PoolConnection } from "mysql2/promise";
import { cleanAddress } from "../../../shared/hyphaBridge";
import {
  cleanProfileSlug,
  type AdminPeople,
  type MyHypha,
  type PeoplePartState,
  type PeopleReason,
  type SpaceCompared,
} from "../../../shared/hyphaPeople";
import { VARIABLES_BY_KEY } from "../../../shared/gameVariables";
import * as bridgeRepo from "../../repos/hyphaBridge";
import * as repo from "../../repos/hyphaPeople";
import type { NotifyInput } from "../notify";
import { refusalWords, type RefusalWords } from "../refuse";
import { stringVar } from "../variables";
import { Refused, alone, decide, lockMember, recordWallet, undoWallet, type BridgeCtx, type Outcome, type Refusal } from "./bridge";
import { loadTokenHomes } from "./homes";
import type { SpaceChain } from "./spaceChain";

type Ctx = Pick<BridgeCtx, "pool" | "moduleOn" | "stewards">;

const no = (status: number, words: RefusalWords): Refusal => ({ ok: false, status, ...words });

// ── Is this part on? ────────────────────────────────────────────────────────

/** Another part's dial, or "village" in a build that does not have that part. */
const home = (key: string): string => (VARIABLES_BY_KEY[key] ? stringVar(key) : "village");

/**
 * On when a person chose it, and on by itself when another part cannot work
 * without it: tokens that go to Hypha need a wallet to go to, and a vote there
 * needs a voter. Nothing is written for that, so turning the other part back
 * turns this one back too, and the screen always says why. New tokens start in
 * both places, so a village that changed nothing has this on with the module:
 * members link their account on their profile from the first day.
 */
export function peoplePart(): PeoplePartState {
  const because: PeopleReason | null =
    stringVar("hypha.people") === "on" ? "chosen"
      : home("hypha.tokens_home") !== "village" || stringVar("hypha.bridge_mode") === "live" ? "tokens"
        : home("hypha.decisions_home") !== "village" ? "decisions"
          : null;
  return { on: because !== null, because };
}

const closed = (ctx: Ctx): RefusalWords | null =>
  ctx.moduleOn && peoplePart().on ? null : refusalWords("hypha.peopleClosed", "Linking a Hypha account is closed in this village just now");

// ── A member's own ──────────────────────────────────────────────────────────

export async function myHypha(ctx: Ctx, userId: string, signIn: boolean): Promise<MyHypha> {
  const wallet = await bridgeRepo.activeWallet(ctx.pool, userId);
  const last = await repo.latestRequest(ctx.pool, userId);
  const slugs = wallet ? await repo.profileSlugs(ctx.pool) : new Map<string, string>();
  const open = closed(ctx) === null;
  // An answer stays on the page only while it is news: a yes is the link itself, and a no matters until something is linked.
  const shown = last && (last.state === "waiting" || (last.state === "refused" && !wallet)) ? last : null;
  return {
    open,
    signIn: open && signIn,
    linked: wallet ? { address: wallet.address, profileSlug: slugs.get(wallet.address) ?? null, proof: wallet.proof, spoken: wallet.spoken } : null,
    request: shown ? { address: shown.address, profileSlug: shown.profileSlug, state: shown.state, reason: shown.reason, askedAt: shown.askedAt } : null,
    moving: (await bridgeRepo.openOutCount(ctx.pool, userId)) > 0,
  };
}

/** The member's own words for "a move is on its way". The stewards' are in bridge.ts. */
async function refuseMyMove(conn: PoolConnection, userId: string): Promise<void> {
  if (await bridgeRepo.openOutCount(conn, userId)) {
    throw new Refused(409, refusalWords("hypha.myWalletBusy", "You have a move on its way to the wallet you have now. Wait for it, or cancel it first"));
  }
}

/**
 * Ask for an account to be linked. An address that is somebody else's here, or
 * the village's own, gets one and the same answer, so the door never tells one
 * member whose wallet an address is.
 */
export async function askToLink(ctx: Ctx, input: { userId: string; address: unknown; profile: unknown }): Promise<Outcome<{ id: string }>> {
  const shut = closed(ctx);
  if (shut) return no(409, shut);
  const address = cleanAddress(input.address);
  if (!address) return no(400, refusalWords("hypha.walletShape", "That is not a wallet address. It is 0x and 40 letters and numbers"));
  const typed = String(input.profile ?? "").trim();
  const profileSlug = typed ? cleanProfileSlug(typed) : null;
  if (typed && !profileSlug) return no(400, refusalWords("hypha.profileShape", "That is not a Hypha profile. Paste the link to your own page there, or leave it empty"));

  return decide(ctx.pool, async (conn) => {
    await lockMember(conn, input.userId);
    if (await repo.waitingRequestLocked(conn, input.userId)) {
      throw new Refused(409, refusalWords("hypha.askWaiting", "You already asked. Take that one back first if it was wrong"));
    }
    const known = await bridgeRepo.walletAt(conn, address);
    if (known?.userId === input.userId && known.active) throw new Refused(409, refusalWords("hypha.alreadyMine", "That wallet is already linked to you"));
    const villages = (await bridgeRepo.allLinks(conn)).some((l) => l.bridgeAddress === address || l.contract === address);
    if (villages || cleanAddress(stringVar("hypha.treasury_address")) === address || (known && known.userId !== input.userId)) {
      throw new Refused(409, refusalWords("hypha.askASteward", "That address cannot be linked from here. Ask a steward to look at it with you"));
    }
    await refuseMyMove(conn, input.userId);
    const id = `hlr-${randomUUID()}`;
    await repo.insertRequest(conn, { id, userId: input.userId, address, profileSlug });
    return { id };
  });
}

export async function takeBackAsk(ctx: Ctx, userId: string): Promise<Outcome<object>> {
  if (!(await repo.dropWaiting(ctx.pool, userId))) return no(409, refusalWords("hypha.nothingAsked", "Nothing of yours is waiting"));
  return { ok: true };
}

/**
 * "Yes, this wallet is mine", of one a steward linked. They send back the address they looked at. Open whatever the
 * module says, like unlinking: it is the member's own word about their own account.
 */
export async function sayMine(ctx: Ctx, input: { userId: string; address: unknown }): Promise<Outcome<object>> {
  const out = await decide(ctx.pool, async (conn) => {
    await lockMember(conn, input.userId);
    const wallet = await bridgeRepo.activeWallet(conn, input.userId);
    if (!wallet || wallet.address !== cleanAddress(input.address)) throw new Refused(409, refusalWords("hypha.walletMoved", "The wallet linked to you changed a moment ago. Look at it again"));
    await bridgeRepo.speakForWallet(conn, wallet.id);
    return {};
  });
  if (out.ok) await loadTokenHomes(ctx.pool);
  return out;
}

/** The address stays theirs, so tokens that come home from it later still reach them. */
export async function unlinkMine(ctx: Ctx, userId: string): Promise<Outcome<object>> {
  const out = await decide(ctx.pool, async (conn) => {
    await lockMember(conn, userId);
    await refuseMyMove(conn, userId);
    if (!(await bridgeRepo.retireWallets(conn, userId))) throw new Refused(409, refusalWords("hypha.nothingLinked", "No Hypha account of yours is linked"));
    return {};
  });
  if (out.ok) await loadTokenHomes(ctx.pool);
  return out;
}

/**
 * Whoever set or took away a wallet, its owner hears of it, so a change nobody
 * asked for is never a quiet one. The bell, and an email for whoever wants one.
 */
export const walletTeller = (notify: (n: NotifyInput) => Promise<unknown>) => (userId: string): Promise<unknown> =>
  notify({
    userId, type: "wallet", title: "The Hypha wallet linked to you here has changed", body: "Open your profile to see it. If this was not you, and you did not ask for it, tell a steward today",
    link: "/profile#hypha", dedupeKey: `hypha-wallet:${userId}:${Date.now()}`, words: { key: "wallet.hyphaChanged", params: {} },
  });

/**
 * What Hypha itself said about a member who signed in there. It never takes the place of a wallet they have now: they
 * unlink that one first, by a press of their own, so no wallet changes because of what another server answered.
 *
 * Where somebody else here has the address on a steward's word and nothing has crossed through it, that link was
 * wrong: it goes, and `freed` says whose it was, so they can be told.
 */
export async function linkSignedIn(
  ctx: Ctx,
  input: { userId: string; address: string; hyphaId: string; profileSlug: string | null },
): Promise<{ ok: true; freed: string | null } | { ok: false; result: "closed" | "taken" | "moving" | "another" }> {
  if (closed(ctx)) return { ok: false, result: "closed" };
  let freed: string | null = null;
  const out = await decide(ctx.pool, async (conn) => {
    freed = null;
    // Both people's rows in one order, so two sign-ins that cross wait for each other.
    const has = await bridgeRepo.walletAt(conn, input.address);
    for (const id of Array.from(new Set([input.userId, ...(has ? [has.userId] : [])])).sort()) await lockMember(conn, id);
    const owner = await repo.ownerOfHyphaId(conn, input.hyphaId);
    if (owner && owner !== input.userId) throw new Refused(409, refusalWords("hypha.accountTaken", "That Hypha account belongs to another member here"));
    const now = await bridgeRepo.activeWallet(conn, input.userId);
    if (now && now.address !== input.address) {
      await refuseMyMove(conn, input.userId);
      return { another: true };
    }
    const held = await bridgeRepo.walletAt(conn, input.address);
    if (held && has && held.userId === has.userId && held.userId !== input.userId && (await undoWallet(conn, held))) freed = held.userId;
    await recordWallet(conn, { userId: input.userId, address: input.address, by: input.userId, word: "hypha" });
    await repo.setWalletAccount(conn, input.address, { proof: "hypha-signin", profileSlug: input.profileSlug, hyphaId: input.hyphaId });
    // Hypha has answered, so an older ask for some other address has nothing left to answer.
    await repo.dropWaiting(conn, input.userId);
    return {};
  });
  if (!out.ok) return { ok: false, result: out.code === "hypha.walletBusy" || out.code === "hypha.myWalletBusy" ? "moving" : "taken" };
  if ("another" in out) return { ok: false, result: "another" };
  await loadTokenHomes(ctx.pool);
  return { ok: true, freed };
}

// ── The stewards' ───────────────────────────────────────────────────────────

const movedOn = () => refusalWords("hypha.askMovedOn", "That ask changed a moment ago. Look at it again");

/**
 * Yes, this is their wallet. The steward sends back the address they looked at:
 * a member can take an ask back and make another while the page stands open. The
 * ask is the member's own word, so it may take the place of a wallet they have.
 */
export async function confirmAsk(ctx: Ctx, input: { id: string; address: unknown; by: string }): Promise<Outcome<{ userId: string; alone: boolean }>> {
  if (!ctx.moduleOn) return no(409, refusalWords("hypha.moduleOff", "Turn the Hypha module on first"));
  const seen = await repo.requestById(ctx.pool, input.id);
  if (!seen) return no(404, movedOn());
  const may = await alone(ctx, input.by, seen.userId);
  if ("refusal" in may) return no(409, may.refusal);
  const out = await decide(ctx.pool, async (conn) => {
    await lockMember(conn, seen.userId);
    const ask = await repo.requestLocked(conn, seen.id);
    if (ask?.state !== "waiting" || ask.address !== cleanAddress(input.address)) throw new Refused(409, movedOn());
    await repo.decideRequest(conn, ask.id, "confirmed", input.by, null);
    await recordWallet(conn, { userId: ask.userId, address: ask.address, by: input.by, word: "member" });
    await repo.setWalletAccount(conn, ask.address, { proof: "steward-checked", profileSlug: ask.profileSlug, hyphaId: null });
    return { userId: ask.userId, alone: may.alone };
  });
  if (out.ok) await loadTokenHomes(ctx.pool);
  return out;
}

/** No, with a reason the member reads. Open with the module off: it only answers. */
export async function refuseAsk(ctx: Ctx, input: { id: string; reason: unknown; by: string }): Promise<Outcome<{ userId: string; reason: string }>> {
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 3) return no(400, refusalWords("hypha.sayWhyNot", "Say why, so they know what to put right"));
  const seen = await repo.requestById(ctx.pool, input.id);
  if (!seen) return no(404, movedOn());
  return decide(ctx.pool, async (conn) => {
    await lockMember(conn, seen.userId);
    const ask = await repo.requestLocked(conn, seen.id);
    if (ask?.state !== "waiting") throw new Refused(409, movedOn());
    await repo.decideRequest(conn, ask.id, "refused", input.by, reason);
    return { userId: ask.userId, reason: reason.slice(0, 500) };
  });
}

/** The space's members beside the accounts linked here. Pure. */
export function compareSpace(
  members: readonly string[],
  executor: string,
  wallets: ReadonlyArray<{ address: string; name: string; active: boolean }>,
): SpaceCompared {
  const there = new Set(members.map((m) => m.toLowerCase()).filter((m) => m !== executor.toLowerCase()));
  const known = new Map(wallets.map((w) => [w.address, w]));
  const active = wallets.filter((w) => w.active).map(({ name, address }) => ({ name, address }));
  return {
    both: active.filter((w) => there.has(w.address)),
    onlyThere: Array.from(there).filter((a) => !known.get(a)?.active).map((address) => ({ address, name: known.get(address)?.name ?? null })),
    onlyHere: active.filter((w) => !there.has(w.address)),
  };
}

const WAIT_MS = 5_000;

/** The chain's answer, or null when it takes longer than a page should wait. */
export function soon<T>(asked: Promise<T | null>): Promise<T | null> {
  let timer: NodeJS.Timeout;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), WAIT_MS); });
  return Promise.race([asked.catch(() => null), late]).finally(() => clearTimeout(timer));
}

export const spaceNumber = (): string => {
  const id = stringVar("hypha.space_id").trim();
  return /^[1-9][0-9]{0,29}$/.test(id) ? id : "";
};

/** The stewards' page about people, whole. */
export async function adminPeople(
  ctx: Ctx,
  space: SpaceChain,
  nameOf: (userId: string) => Promise<string | null>,
  signIn: AdminPeople["signIn"],
): Promise<AdminPeople> {
  const names = new Map<string, string>();
  const named = async (userId: string): Promise<string> => {
    if (!names.has(userId)) names.set(userId, (await nameOf(userId)) ?? "A departed member");
    return names.get(userId)!;
  };
  const wallets = await bridgeRepo.allWallets(ctx.pool);
  const slugs = await repo.profileSlugs(ctx.pool);
  const waiting = await repo.waitingRequests(ctx.pool);
  const requests: AdminPeople["requests"] = [];
  for (const r of waiting) {
    requests.push({
      id: r.id, userId: r.userId, name: await named(r.userId), address: r.address, profileSlug: r.profileSlug, askedAt: r.askedAt,
      clash: waiting.some((o) => o.id !== r.id && o.address === r.address) || wallets.some((w) => w.address === r.address && w.userId !== r.userId),
    });
  }
  const people = await Promise.all(wallets.map(async (w) => ({ ...w, name: await named(w.userId) })));
  const spaceId = spaceNumber();
  const facts = spaceId ? await soon(space.spaceFacts(spaceId)) : null;
  return {
    ...peoplePart(),
    moduleOn: ctx.moduleOn,
    requests,
    linked: people.filter((w) => w.active).map((w) => ({ userId: w.userId, name: w.name, address: w.address, profileSlug: slugs.get(w.address) ?? null, proof: w.proof })),
    spaceId,
    compared: facts ? compareSpace(facts.members, facts.executor, people) : null,
    signIn,
  };
}
