/**
 * THE HAND-MINT'S DECISION, ONCE (moved out of `POST /api/admin/tokens/:slug/mint` in server/index.ts, 4 Dec 2026).
 *
 * WHY IT MOVED. The fix desk's thanks in a minted token (server/lib/fixThanks.ts) must pass exactly the guards a
 * hand-mint passes: the token's refusals, the recipient's, the per-cycle cap with the grants already waiting counted,
 * the co-sign line, and "a grant to yourself waits for a second signer". Re-implementing any of those beside the route
 * would be a second copy of the value rules to keep in step forever, so the body of the route moved here UNCHANGED in
 * what it checks, in what order, with which status and words, and in what it writes and posts. The route now parses
 * its body exactly as before and hands the rest to `handMint`; its answers are byte for byte what they were. The
 * suites that drive the real route and pin its answers: server/tokenMint.routes.e2e.test.ts (a reason is required,
 * a member is refused, a self-grant waits and its own signature is refused), server/adminTokens.e2e.test.ts (the
 * threshold, the cap with what waits counted, a member refused), server/mintCap.e2e.test.ts (the cap's own refusal
 * and every door's source) and server/decimals.routes.e2e.test.ts (the units a hand-mint posts, one cap across doors).
 *
 * THE ONE ADDITION is `tag`, and only the fix desk's thanks passes it. Absent, nothing below behaves differently. With
 * it:
 *   - the posting carries the tag's source (`fix_thanks`) and the tag's idempotency key (`fix_thanks:<report>:<user>`)
 *     in place of `admin_mint` and the route's request key;
 *   - a key that already posted answers "already sent" and moves nothing, whatever the token or the dials say now;
 *   - a grant that waits for a second signer records the same source and key on its `admin_mint_requests` row, so the
 *     approval (server/lib/mintRequests.ts `approveMintRequest`) posts under that key and can never post twice; and a
 *     request already waiting under the key is answered again instead of a second one being raised.
 */
import type { Pool } from "mysql2/promise";
import { GRATITUDE_ONLY_SENT } from "../../shared/workValue";
import { handMintSource, type ContributionKind } from "../../shared/voiceSourceCaps";
import { finerThanScale, fromLedgerUnits, HEARTS, toLedgerUnits } from "./economy";
import { recordEvent } from "./events";
import { EXAMPLE_REFUSAL_BODY } from "./examples";
import { mintRecipientRefusal } from "./gratitude";
import { memberAccount, postTransfer, tokenDef } from "./ledger";
import { capRefusal, mintCapGuard, mintCycleStart, readCycleIssuance } from "./mintCap";
import { numberVar } from "./variables";
import { insertMintRequest, pendingMintTotal, waitingRequestForKey } from "../repos/adminMintRequests";
import { postingByKey } from "../repos/tokenLedger";
import { refusalWords } from "./refuse";

export interface HandMintDeps {
  pool: Pool;
  members: {
    byId(id: string): Promise<any | null>;
    update(id: string, mutate: (u: any) => void): Promise<any | null>;
  };
}

/** The fix desk's thanks: the ledger source and key its posting carries. Nothing else passes this. */
export interface HandMintTag {
  source: "fix_thanks";
  /** The thanks key is `fix_thanks:<reportId>:<userId>` (shared/fixThanks.ts `thanksKey`). */
  reportId: string;
  userId: string;
}

/** The posting key a tag names, the same string `thanksKey` builds. */
const tagKey = (tag: HandMintTag): string => `fix_thanks:${tag.reportId}:${tag.userId}`;

export interface HandMintAsk {
  slug: string;
  toUserId: unknown;
  /** HUMAN, as typed. */
  amount: number;
  reason: unknown;
  contribution: ContributionKind;
  /** The signed-in account pressing, or null. */
  actingId: string | null;
  /** The route's `requestId`, for its own idempotency key. */
  requestId?: unknown;
  tag?: HandMintTag;
}

/** Exactly what the route answers: a status and a body. */
export interface HandMintAnswer {
  status: number;
  body: Record<string, unknown>;
}

const answer = (status: number, body: Record<string, unknown>): HandMintAnswer => ({ status, body });

/** The threshold above which a hand-mint waits for a second steward. 0 is off. */
export function cosignOver(): number {
  return numberVar("ledger.admin_mint_cosign_over");
}

export async function handMint(deps: HandMintDeps, ask: HandMintAsk): Promise<HandMintAnswer> {
  const { pool, members } = deps;
  const { slug, toUserId, reason, contribution } = ask;
  const amt = ask.amount;
  const def = tokenDef(slug);
  if (!def) return answer(404, { error: `unknown token "${slug}"` });
  // Same rule as stocking: a hand-mint is a real ledger row against a slug
  // that retirement deletes, and the next boot then refuses to serve.
  if (def.isExample) return answer(409, EXAMPLE_REFUSAL_BODY as unknown as Record<string, unknown>);
  if (def.governance !== "platform") {
    return answer(400, { error: `${slug} is issued on Hypha and cannot be minted here` });
  }
  // Rye, 2026-10-23: Gratitude is only sent member to member.
  if (slug === HEARTS) return answer(400, { error: GRATITUDE_ONLY_SENT });
  if (!toUserId || !Number.isFinite(amt) || amt <= 0) return answer(400, { error: "toUserId and a positive amount are required" });
  if (finerThanScale(amt, def.decimals)) return answer(400, { error: `${def.name} ${def.decimals > 0 ? `goes to ${def.decimals} decimal places` : "is minted in whole amounts"}, so ${amt} cannot be minted exactly. Nothing was minted` });
  if (!String(reason ?? "").trim()) {
    return answer(400, { ...refusalWords("hand.reasonRequiredEveryHandMint", "A reason is required. Every hand-mint must explain itself") });
  }
  const target = await members.byId(String(toUserId));
  const refused = mintRecipientRefusal(target);
  if (!target || refused) return answer(refused?.status ?? 404, (refused?.body ?? { ...refusalWords("common.memberNotFound", "Member not found") }) as Record<string, unknown>); // nothing is minted to a tombstone or a standing example: server/lib/gratitude.ts

  /*
   * 0106: NOBODY GRANTS THEMSELVES POWER ALONE.
   *
   * QA-2 self-granted 25 through this route and watched their own balance go
   * from 20 to 45. Every guard above is real and not one of them looked at
   * who the tokens were going to. The sharp edge is `village-voice`: under
   * `governance.weight_mode = token` that balance IS voting weight, so the
   * scaffolding could mint itself the electorate.
   *
   * A GRANT TO YOURSELF WAITS FOR A SECOND SIGNER, at any amount (Rye,
   * 2026-11-15: founders and Treasurers mint from pay requests, which can be
   * their own). It is recorded as a pending request below and moves only when
   * somebody else holding `token.mint` signs it. It was refused flat before.
   *
   * The actor is the signed-in account (`authedUser`): `adminActor` is null
   * for a steward or Treasurer who is not an admin. An unnamed actor refuses.
   */
  if (!ask.actingId) return answer(401, { error: "auth_required" });
  const actingId = ask.actingId;
  const toSelf = String(actingId) === String(target.id);

  // THE FIX DESK'S THANKS ONLY: a thanks whose key already posted moved once, and moves nothing now.
  if (ask.tag && (await postingByKey(pool, tagKey(ask.tag)))) {
    return answer(200, { success: true, duplicate: true });
  }

  // The dial is WHOLE tokens, and this pre-flight weighs it in whole tokens:
  // `minted` below is `fromLedgerUnits(issuance.net)` and `amt` is what the
  // steward typed, so both sides of the comparison are the same unit. The
  // conversion happens on the LEDGER side here and on the DIAL side inside
  // `mintCapGuard`, which is the enforcement and counts in minor units.
  const cap = numberVar("ledger.admin_mint_cycle_cap");
  if (cap <= 0) return answer(403, { ...refusalWords("hand.manualMintingDisabledLedgerAdmin", "Manual minting is disabled (ledger.admin_mint_cycle_cap is 0)") });
  // Pre-flight for a readable refusal; the guard on the post is the rule.
  // A grant already waiting for a second steward is spoken for and counts
  // here, or a hundred requests just under the cap would hold a hundred
  // times it (`pendingMintTotal`).
  const issuance = await readCycleIssuance(pool, slug, mintCycleStart());
  const minted = fromLedgerUnits(slug, issuance.net);
  const waiting = await pendingMintTotal(pool, slug);

  // THE FIX DESK'S THANKS ONLY: a thanks already waiting for a second signer is answered again, never asked twice.
  if (ask.tag) {
    const already = await waitingRequestForKey(pool, tagKey(ask.tag));
    if (already) {
      return answer(202, {
        pending: true, requestId: already.id, tokenSlug: already.tokenSlug, toUserId: already.toUserId, amount: already.amount,
        contribution: already.contribution, cosignOver: cosignOver(), toSelf: String(already.toUserId) === String(already.requestedBy),
        message: "Already waiting for a second signer to agree",
      });
    }
  }

  if (minted + waiting + amt > cap) {
    return answer(409, {
      error: capRefusal(slug, cap, issuance) +
        (waiting > 0 ? `, and ${waiting} more is waiting for a second steward` : ""),
      minted,
      waiting,
      cap,
      remaining: Math.max(0, cap - minted - waiting),
    });
  }

  /*
   * 0106: A GRANT OVER THE THRESHOLD WAITS FOR A SECOND STEWARD.
   *
   * `docs/FOUNDATION_HANDOFF_2026-08-11.md` section 3b recorded this as
   * specified and unbuilt. The threshold is a village dial with the same
   * shape as `library.intake_dual_signoff_over`, which is the one second
   * signature this codebase had already built, so this follows it rather
   * than inventing a scheme. 0 turns it off.
   *
   * NOTHING MOVES HERE. The row holds the token, the recipient, the amount
   * and the reason exactly as they were asked for, and the approval reads
   * every one of them back from the row. An approval that does not pin the
   * amount is an approval of nothing.
   */
  // WHOLE TOKENS on both sides. `amt` is what the steward typed and the
  // dial is a whole-token figure, so they are weighed as they are; the
  // only conversion on this route is `toLedgerUnits(slug, amt)` at the
  // post. Scaling the dial up to meet a ledger amount is right only on a
  // route that takes ledger amounts, and this one does not: it would
  // raise the co-sign threshold by the token's scale, which is a
  // governance weakening wearing a units fix.
  const threshold = cosignOver();
  if (toSelf || (threshold > 0 && amt > threshold)) {
    const why = toSelf ? "This grant pays you, so it waits for a second signer" : `${amt} ${def.name} is over the ${threshold} a steward may grant alone`;
    if (!Number.isInteger(amt)) return answer(400, { error: `${why}, and a grant that waits for a second steward is recorded in whole ${def.name}. Ask for a whole amount. Nothing was recorded` }); // admin_mint_requests.amount is BIGINT
    const requestId = `amr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await insertMintRequest(pool, {
      id: requestId, tokenSlug: slug, toUserId: String(target.id), amount: amt, reason: String(reason).trim().slice(0, 500),
      requestedBy: String(actingId), contribution, ledgerSource: ask.tag?.source ?? null, ledgerKey: ask.tag ? tagKey(ask.tag) : null,
    });
    void recordEvent(pool, {
      kind: "audit",
      text: `mint-requested:${amt}:${slug}`,
      actorUserId: actingId,
      entityType: "user",
      entityRef: target.id,
      audience: "admin",
    });
    return answer(202, {
      pending: true,
      requestId,
      tokenSlug: slug,
      toUserId: target.id,
      amount: amt,
      contribution,
      cosignOver: threshold,
      toSelf,
      message: toSelf
        ? "Recorded. This grant pays you, so it waits for a second signer to agree"
        : `Recorded. ${amt} ${def.name} is over the ${threshold} a village steward may grant alone, so it waits for a second steward to agree`,
    });
  }

  const r = await postTransfer(pool, {
    from: "sys:mint",
    to: memberAccount(target.id),
    tokenType: slug,
    amount: toLedgerUnits(slug, amt),
    source: ask.tag ? ask.tag.source : handMintSource(contribution), // admin_mint, or admin_mint_cash for cash put in
    sourceRef: String(actingId),
    description: String(reason).trim().slice(0, 500),
    idempotencyKey: ask.tag
      ? `fix_thanks:${ask.tag.reportId}:${ask.tag.userId}`
      : String(ask.requestId ?? "").trim()
        ? `admin_mint:${slug}:${String(ask.requestId).trim().slice(0, 60)}`
        : `admin_mint:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  }, mintCapGuard(slug, toLedgerUnits(slug, amt)));
  if (!r.ok) return answer(r.error?.includes("mint cap") ? 409 : 400, { error: r.error });
  // Recognition minted by hand still updates the profile's cached balance.
  if (slug === "gratitude") {
    await members.update(target.id, (u: any) => { u.recognitionBalance = r.toBalance; });
  }
  void recordEvent(pool, {
    kind: "audit",
    text: `mint:${amt}:${slug}`,
    actorUserId: String(actingId),
    entityType: "user",
    entityRef: target.id,
    audience: "admin",
  });
  // `waiting` is subtracted here too, or this number would tell an admin
  // they have room the next grant will be refused for. The 409 above already
  // counts it; a success body that did not would be the same claim made
  // quietly.
  return answer(200, {
    success: true,
    ...(r.duplicate && ask.tag ? { duplicate: true } : {}),
    toBalance: r.toBalance,
    minted: minted + amt,
    waiting,
    cap,
    remaining: Math.max(0, cap - minted - waiting - amt),
  });
}
