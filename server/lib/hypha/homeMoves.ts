/**
 * A TOKEN WHOSE HOME IS HYPHA: choosing it, and sending on what lands here.
 *
 * The bridge's job presses Move for a member who would otherwise have to press
 * it each time. It decides nothing: a steward chose where the token lives, with
 * the people and amounts in front of them and the token's name typed, and the
 * member linked the wallet it goes to. From there it is an ordinary move. It
 * waits for a steward's list and a vote on Hypha, and the member may take it
 * back until then.
 *
 * NOBODY IS SURPRISED (0485). Choosing Hypha sets a day, `hypha.home_notice_days`
 * ahead, and tells everybody who holds the token that day. Until then it works
 * here as before. Somebody who first holds it later is told before theirs goes,
 * and a balance whose owner could not be told stays where it is. A wallet is
 * held to the same days, fixed on the day it is linked, so a setting changed
 * afterwards hurries nothing. And nothing goes by itself to one that only a
 * steward has named: its owner says it is theirs first.
 *
 * ONE LEDGER LINE, ONE MOVE. The row's `source_key` carries how many lines the
 * account has in this token, which only grows. Two runs at once write one row.
 *
 * WHAT CAME HOME STAYS. Tokens that come home, and a move the member took back,
 * leave a row in `hypha_holds`, and the job passes that member by until they, or
 * a steward, say to send it on.
 */
import { MODULE_VOUCHERS, spendSurfacesFor } from "../spending";
import type { HomePreview, HomesView, TokenHome } from "../../../shared/hyphaHomes";
import { isTokenHome } from "../../../shared/hyphaHomes";
import { HYPHA_BRIDGE_ACCOUNT } from "../../../shared/hyphaBridge";
import * as homesRepo from "../../repos/hyphaHomes";
import * as repo from "../../repos/hyphaBridge";
import { lockedUnitsNow } from "../../repos/unitLocks";
import { lockUserRowForUpdate } from "../../repos/users";
import { allTokens, balanceOf, lockLedgerAccounts, memberAccount, tokenDef } from "../ledger";
import type { NotifyInput } from "../notify";
import { refusalWords, type RefusalWords } from "../refuse";
import { deadlineInVillage } from "../villageReaders";
import { Refused, bridgePaused, decide, inTransaction, takeOut, tokenRefusal, type BridgeCtx, type Outcome } from "./bridge";
import { homeForNewTokens, isOnlyThere, isSetToGo, livesOnlyOnHypha, loadTokenHomes, noticeDays } from "./homes";

/** Members handled for one token in one run. The next run goes on from there. */
const AT_ONCE = 500;

const DAY = 24 * 60 * 60 * 1000;

/** What one holder is told. The route turns it into a notice under `dedupeKey`. */
export interface HomeNotice { userId: string; name: string; startsAt: Date; now: boolean; dedupeKey: string }
/** A pool, and the way to tell a member something. */
export interface TellingCtx extends Pick<BridgeCtx, "pool"> { tell: (notice: HomeNotice) => Promise<unknown> }

/** The notice itself, in the village's own day. Its link lands on the card where a member links their account. */
export const homeTeller = (notify: (n: NotifyInput) => Promise<unknown>): TellingCtx["tell"] => ({ userId, name, startsAt, now, dedupeKey }) =>
  now
    ? notify({
        userId, type: "token_home", title: `${name} lives on Hypha now`, body: "What you hold here goes to your own wallet there, where balances are public. Open your profile to link your account",
        link: "/profile#hypha", dedupeKey, words: { key: "wallet.hyphaHomeNow", params: { name } },
      })
    : notify({
        userId, type: "token_home", title: `${name} goes to Hypha on ${deadlineInVillage(startsAt)}`,
        body: "Until then it works here as always. From that day what you hold goes to your own wallet on Hypha, where balances are public. Open your profile to link your account",
        link: "/profile#hypha", dedupeKey, words: { key: "wallet.hyphaHomeStarts", params: { name, startsAt } },
      });

async function tellOne(ctx: TellingCtx, slug: string, startsAt: Date, userId: string): Promise<boolean> {
  const dedupeKey = homesRepo.homeNoticeKey(slug, startsAt, userId);
  if (await homesRepo.wasTold(ctx.pool, dedupeKey)) return true;
  await ctx.tell({ userId, name: tokenDef(slug)?.name ?? slug, startsAt, now: startsAt.getTime() <= Date.now(), dedupeKey });
  return homesRepo.wasTold(ctx.pool, dedupeKey);
}

/** Tell everybody who holds this token that it goes to Hypha, and when. Pressed twice, it tells nobody twice. */
export async function tellHolders(ctx: TellingCtx, slug: string): Promise<number> {
  const row = await homesRepo.homeRow(ctx.pool, slug);
  if (!isSetToGo(row)) return 0;
  let told = 0;
  for (const userId of await homesRepo.holdersNotTold(ctx.pool, slug, row.startsAt)) if (await tellOne(ctx, slug, row.startsAt, userId)) told += 1;
  return told;
}

/** Send on what lives on Hypha, for everybody who is ready. Answers how many moves it opened. */
export async function sendOnWhatLivesThere(ctx: TellingCtx): Promise<number> {
  await loadTokenHomes(ctx.pool);
  const links = (await repo.allLinks(ctx.pool)).filter(isSetToGo);
  // Whoever came to hold it since, and whoever the first telling missed.
  for (const link of links) if (link.startsAt.getTime() > Date.now()) await tellHolders(ctx, link.slug);
  if (bridgePaused()) return 0;
  let opened = 0;
  for (const link of links) {
    if (link.state !== "linked" || !livesOnlyOnHypha(link.slug)) continue;
    for (const userId of await homesRepo.readyToSendOn(ctx.pool, link.slug, noticeDays(), AT_ONCE)) {
      try {
        if (!(await tellOne(ctx, link.slug, link.startsAt, userId))) continue;
        if (await sendOnFor(ctx, link.slug, userId)) opened += 1;
      } catch (e: any) {
        // One person's row must not hold up everybody else's.
        console.error(`[hypha-bridge] ${link.slug}: a balance was not sent on: ${String(e?.message ?? e)}`);
      }
    }
  }
  return opened;
}

/** `asked` when the member pressed it themselves: a new wallet waits for everybody else's word, and not for its owner's. */
async function sendOnFor(ctx: Pick<BridgeCtx, "pool">, slug: string, userId: string, asked = false): Promise<boolean> {
  const def = tokenDef(slug);
  if (bridgePaused() || tokenRefusal(def) || !def) return false;
  const account = memberAccount(userId);
  return inTransaction(ctx.pool, async (conn) => {
    // The same locks in the same order as a member's own press.
    const link = await repo.linkLocked(conn, slug);
    if (link?.state !== "linked" || !isOnlyThere(link)) return false;
    const [who] = await lockUserRowForUpdate(conn, userId);
    if (!who || String(who.id) !== userId) return false;
    await lockLedgerAccounts(conn, account, HYPHA_BRIDGE_ACCOUNT);
    const wallet = await repo.activeWallet(conn, userId);
    if (!wallet || wallet.address === link.bridgeAddress) return false;
    if (!asked && !(await homesRepo.walletHasWaited(conn, wallet.id, noticeDays()))) return false;
    if ((await repo.openOutCount(conn, userId, slug)) || (await homesRepo.isKept(conn, userId, slug))) return false;
    const units = (await balanceOf(conn, account, slug)) - (await lockedUnitsNow(conn, account, slug));
    if (units <= 0) return false;
    const sourceKey = `auto:${slug}:${userId}:${await homesRepo.ledgerLines(conn, account, slug)}`;
    if (await repo.moveBySourceLocked(conn, sourceKey)) return false;
    const id = await takeOut(conn, { def, userId, address: wallet.address, units, sourceKey, note: "Sent on by itself, because this token lives on Hypha" });
    if (!id) throw new Error("the ledger refused the amount it had just said was free");
    // Their own press, to the wallet they have: that says it is theirs.
    if (asked) await repo.speakForWallet(conn, wallet.id);
    return true;
  });
}

/** Stop keeping it here. The next run sends it on. The member's own word, or a steward's for them. */
export async function sendOn(ctx: BridgeCtx, input: { slug: string; userId: string; bySteward?: boolean }): Promise<Outcome<object>> {
  const out = await decide(ctx.pool, async (conn) => {
    await repo.linkLocked(conn, input.slug);
    if (!(await homesRepo.dropHold(conn, input.userId, input.slug))) {
      throw new Refused(409, refusalWords("hypha.nothingKept", "Nothing of that token is being kept here"));
    }
    return {};
  });
  if (out.ok) await sendOnFor(ctx, input.slug, input.userId, !input.bySteward).catch((e) => console.error(`[hypha-bridge] ${input.slug}: ${String(e?.message ?? e)}`));
  return out;
}

// ── Choosing where a token lives ────────────────────────────────────────────

/** Why this home cannot be chosen for this token now, or null. Going back to the village is always allowed. */
async function homeRefusal(ctx: BridgeCtx, slug: string, home: TokenHome): Promise<RefusalWords | null> {
  const def = tokenDef(slug);
  if (!def) return refusalWords("hypha.noSuchToken", "There is no such token here");
  if (home === "village") return null;
  if (!ctx.moduleOn) return refusalWords("hypha.moduleOff", "Turn the Hypha module on first");
  const token = tokenRefusal(def);
  if (token || home !== "hypha") return token;
  const stays = await homesRepo.staysChargedIn(ctx.pool, slug);
  return stays ? refusalWords("hypha.staysCharged", "{n} stay(s) are being charged in {name} night by night. End them, or move them to another token first", { n: stays, name: def.name }) : null;
}

/** What one choice would do, with people and amounts, before anybody presses it. */
export async function previewHome(ctx: BridgeCtx, slug: string, to: unknown): Promise<Outcome<{ preview: HomePreview }>> {
  const def = tokenDef(slug);
  if (!def) return { ok: false, status: 404, ...refusalWords("hypha.noSuchToken", "There is no such token here") };
  if (!isTokenHome(to)) return { ok: false, status: 400, ...badHome() };
  const row = await homesRepo.homeRow(ctx.pool, slug);
  const refused = await homeRefusal(ctx, slug, to);
  return {
    ok: true,
    preview: {
      slug, name: def.name, decimals: def.decimals, from: row?.home ?? "village", to,
      starts: startsNow(row, to),
      noticeDays: noticeDays(),
      ...(await homesRepo.whoHolds(ctx.pool, slug)),
      prices: to === "hypha" ? (await spendSurfacesFor(ctx.pool, slug)).filter((s) => s.key === "stays" || s.key === "events").map((s) => s.detail) : [],
      refused,
    },
  };
}

const badHome = () => refusalWords("hypha.homeShape", "A token lives in the village, in both places, or on Hypha");
/** Linked, and with no day set yet for its balances to go. */
const startsNow = (row: homesRepo.HomeRow | null, to: TokenHome): boolean => to === "hypha" && !!row && row.state !== "pending" && !isSetToGo(row);

/**
 * Choose where a token lives. Nothing moves in this call. Choosing Hypha for a
 * token that is already there sets the day the job starts sending balances on, so
 * it asks for the token's name, typed. The caller then tells the holders. For one that is not there yet it only records the
 * choice, and the same press with the name starts it once it is linked.
 */
export async function setHome(ctx: BridgeCtx, input: { slug: string; home: unknown; confirm: unknown }): Promise<Outcome<{ home: TokenHome; started: boolean; startsAt: Date | null }>> {
  const { slug, home } = input;
  if (!isTokenHome(home)) return { ok: false, status: 400, ...badHome() };
  const refused = await homeRefusal(ctx, slug, home);
  if (refused) return { ok: false, status: 409, ...refused };
  const name = tokenDef(slug)!.name;
  const out = await decide(ctx.pool, async (conn) => {
    // A token with no row lives in the village already.
    if (home === "village" && !(await homesRepo.homeRow(conn, slug))) return { home, started: false, startsAt: null };
    await repo.ensureLinkRow(conn, slug);
    const row = await repo.linkLocked(conn, slug);
    if (!row) throw new Error(`hypha bridge: ${slug} has no row to choose a home on`);
    const onHypha = row.state !== "pending";
    const starts = startsNow(row, home);
    if (starts && String(input.confirm ?? "").trim().toLowerCase() !== name.trim().toLowerCase()) {
      throw new Refused(400, refusalWords("hypha.typeTokenName", "Type {name} to say its balances may start going to Hypha", { name }));
    }
    const canMove = home === "hypha" ? onHypha : home === "village" ? false : row.home === "village" ? false : row.canMove;
    // Whole seconds, as the column keeps them. Pressing it again does not move the day.
    const startsAt = starts ? new Date(Math.floor(Date.now() / 1000) * 1000 + noticeDays() * DAY) : home === "hypha" ? row.startsAt : null;
    await homesRepo.setHomeRow(conn, slug, home, canMove, startsAt);
    return { home, started: home === "hypha" && onHypha, startsAt };
  });
  if (out.ok) await loadTokenHomes(ctx.pool);
  return out;
}

/** Every token that could live on Hypha, and where each lives now. */
export async function homesView(ctx: Pick<BridgeCtx, "pool">, nameOf: (userId: string) => Promise<string | null>): Promise<HomesView> {
  const rows = new Map((await homesRepo.homeRows(ctx.pool)).map((r) => [r.slug, r]));
  const none = { people: 0, units: 0 };
  const tokens: HomesView["tokens"] = [];
  for (const def of allTokens()) {
    const row = rows.get(def.slug);
    // One that could never cross is left out, unless it has a row already.
    if (!row && (def.governance !== "platform" || def.kind !== "credit" || def.isExample || def.expiryPolicy || !def.active || MODULE_VOUCHERS.has(def.slug))) continue;
    const held = row?.home === "hypha" ? await homesRepo.whoHolds(ctx.pool, def.slug) : null;
    const keptBy: HomesView["tokens"][number]["keptBy"] = [];
    if (isOnlyThere(row)) for (const k of await homesRepo.keptPeople(ctx.pool, def.slug)) keptBy.push({ userId: k.userId, name: (await nameOf(k.userId)) ?? "A departed member" });
    tokens.push({
      slug: def.slug, name: def.name, decimals: def.decimals,
      home: row?.home ?? "village",
      state: (row?.state as HomesView["tokens"][number]["state"]) ?? "none",
      onlyThere: isOnlyThere(row),
      startsAt: isSetToGo(row) ? row.startsAt.toISOString() : null,
      waits: held?.waits ?? none,
      kept: held?.kept ?? none,
      keptBy,
    });
  }
  const watch = (await homesRepo.watchRows(ctx.pool)).map((w) => ({ subject: w.subject, checkedAt: w.checkedAt, findings: w.findings }));
  return { newTokens: homeForNewTokens(), tokens, watch };
}
