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
import { refusalWords, type RefusalWords } from "../refuse";
import { Refused, bridgePaused, decide, inTransaction, takeOut, tokenRefusal, type BridgeCtx, type Outcome } from "./bridge";
import { homeForNewTokens, isOnlyThere, livesOnlyOnHypha, loadTokenHomes } from "./homes";

/** Members handled for one token in one run. The next run goes on from there. */
const AT_ONCE = 500;

/** Send on what lives on Hypha, for everybody who is ready. Answers how many moves it opened. */
export async function sendOnWhatLivesThere(ctx: Pick<BridgeCtx, "pool">): Promise<number> {
  await loadTokenHomes(ctx.pool);
  if (bridgePaused()) return 0;
  let opened = 0;
  for (const link of await repo.allLinks(ctx.pool)) {
    if (link.state !== "linked" || !livesOnlyOnHypha(link.slug)) continue;
    for (const userId of await homesRepo.readyToSendOn(ctx.pool, link.slug, AT_ONCE)) {
      try {
        if (await sendOnFor(ctx, link.slug, userId)) opened += 1;
      } catch (e: any) {
        // One person's row must not hold up everybody else's.
        console.error(`[hypha-bridge] ${link.slug}: a balance was not sent on: ${String(e?.message ?? e)}`);
      }
    }
  }
  return opened;
}

async function sendOnFor(ctx: Pick<BridgeCtx, "pool">, slug: string, userId: string): Promise<boolean> {
  const def = tokenDef(slug);
  if (bridgePaused() || tokenRefusal(def) || !def) return false;
  const account = memberAccount(userId);
  return inTransaction(ctx.pool, async (conn) => {
    // The same locks in the same order as a member's own press.
    const link = await repo.linkLocked(conn, slug);
    if (link?.state !== "linked" || !isOnlyThere(link)) return false;
    if (!(await lockUserRowForUpdate(conn, userId)).length) return false;
    await lockLedgerAccounts(conn, account, HYPHA_BRIDGE_ACCOUNT);
    const wallet = await repo.activeWallet(conn, userId);
    if (!wallet || wallet.address === link.bridgeAddress) return false;
    if ((await repo.openOutCount(conn, userId, slug)) || (await homesRepo.isKept(conn, userId, slug))) return false;
    const units = (await balanceOf(conn, account, slug)) - (await lockedUnitsNow(conn, account, slug));
    if (units <= 0) return false;
    const sourceKey = `auto:${slug}:${userId}:${await homesRepo.ledgerLines(conn, account, slug)}`;
    if (await repo.moveBySourceLocked(conn, sourceKey)) return false;
    const id = await takeOut(conn, { def, userId, address: wallet.address, units, sourceKey, note: "Sent on by itself, because this token lives on Hypha" });
    if (!id) throw new Error("the ledger refused the amount it had just said was free");
    return true;
  });
}

/** Stop keeping it here. The next run sends it on. The member's own word, or a steward's for them. */
export async function sendOn(ctx: BridgeCtx, input: { slug: string; userId: string }): Promise<Outcome<object>> {
  const out = await decide(ctx.pool, async (conn) => {
    await repo.linkLocked(conn, input.slug);
    if (!(await homesRepo.dropHold(conn, input.userId, input.slug))) {
      throw new Refused(409, refusalWords("hypha.nothingKept", "Nothing of that token is being kept here"));
    }
    return {};
  });
  if (out.ok) await sendOnFor(ctx, input.slug, input.userId).catch((e) => console.error(`[hypha-bridge] ${input.slug}: ${String(e?.message ?? e)}`));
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
      ...(await homesRepo.whoHolds(ctx.pool, slug)),
      prices: to === "hypha" ? (await spendSurfacesFor(ctx.pool, slug)).filter((s) => s.key === "stays" || s.key === "events").map((s) => s.detail) : [],
      refused: refused?.error ?? null,
    },
  };
}

const badHome = () => refusalWords("hypha.homeShape", "A token lives in the village, in both places, or on Hypha");
/** Linked, and not yet sending on by itself. */
const startsNow = (row: homesRepo.HomeRow | null, to: TokenHome): boolean => to === "hypha" && !!row && row.state !== "pending" && !(row.home === "hypha" && row.canMove);

/**
 * Choose where a token lives. Nothing moves in this call. Choosing Hypha for a
 * token that is already there starts the job sending balances on, so it asks for
 * the token's name, typed. For one that is not there yet it only records the
 * choice, and the same press with the name starts it once it is linked.
 */
export async function setHome(ctx: BridgeCtx, input: { slug: string; home: unknown; confirm: unknown }): Promise<Outcome<{ home: TokenHome; started: boolean }>> {
  const { slug, home } = input;
  if (!isTokenHome(home)) return { ok: false, status: 400, ...badHome() };
  const refused = await homeRefusal(ctx, slug, home);
  if (refused) return { ok: false, status: 409, ...refused };
  const name = tokenDef(slug)!.name;
  const out = await decide(ctx.pool, async (conn) => {
    // A token with no row lives in the village already.
    if (home === "village" && !(await homesRepo.homeRow(conn, slug))) return { home, started: false };
    await repo.ensureLinkRow(conn, slug);
    const row = await repo.linkLocked(conn, slug);
    if (!row) throw new Error(`hypha bridge: ${slug} has no row to choose a home on`);
    const onHypha = row.state !== "pending";
    if (startsNow(row, home) && String(input.confirm ?? "").trim().toLowerCase() !== name.trim().toLowerCase()) {
      throw new Refused(400, refusalWords("hypha.typeTokenName", "Type {name} to say its balances may start going to Hypha", { name }));
    }
    const canMove = home === "hypha" ? onHypha : home === "village" ? false : row.home === "village" ? false : row.canMove;
    await homesRepo.setHomeRow(conn, slug, home, canMove);
    return { home, started: home === "hypha" && onHypha };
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
      waits: held?.waits ?? none,
      kept: held?.kept ?? none,
      keptBy,
    });
  }
  const watch = (await homesRepo.watchRows(ctx.pool)).map((w) => ({ subject: w.subject, checkedAt: w.checkedAt, findings: w.findings }));
  return { newTokens: homeForNewTokens(), tokens, watch };
}
