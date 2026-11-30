/**
 * THE TREASURY'S TWO READS, for a member who keeps the books without being an
 * admin (Rye, 2026-11-15: "Founders and Treasurers can mint tokens from after
 * launch ... mint tokens from pay requests and give bonuses").
 *
 *   GET /api/treasury/doors          which treasury surfaces this member may open
 *   GET /api/treasury/mint-options   what the hand-mint form needs, for a `token.mint` holder
 *
 * The writes are unchanged and keep their own gates: the hand mint
 * (`POST /api/admin/tokens/:slug/mint`) and the second signature ask
 * `token.mint` themselves, and the grants queue and its decline open to a
 * holder through `ROUTE_POWERS` (server/lib/operatorRoutes.ts). The payout
 * list asks `cash.pay` (server/routes/cashOwed.ts) and the End of Moon queue
 * its review keys (server/routes/moonReview.ts). Nothing here widens any of
 * them.
 *
 * WHY A READ OF ITS OWN rather than opening `GET /api/admin/tokens` and
 * `GET /api/admin/players` to the holder: those answer the registry's whole
 * issuance and the roster with every member's email, stage and admin groups.
 * A treasurer picking who to pay needs a name and a token, so this answers
 * exactly that, and the two admin reads stay the admin's.
 *
 * `doors` asks the same gate every write asks (`mayAct`), so the menu entry and
 * the page show a treasurer what the server will let them do, and nothing it
 * would refuse. An admin is answered by the same gate: before launch the gate
 * says yes to them, and once the village holds a power it says what it says.
 */
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import type { Capability } from "../../shared/capabilities";
import { sortMembersByName } from "../../shared/memberOrder";
import { agentIdsAmong } from "../repos/users";
import { getPool } from "../db/pool";

/** Gratitude is never minted by hand (Rye, 2026-10-23); the mint route refuses it, so the picker never offers it. */
const HAND_MINT_NEVER = "gratitude";

/** The keys the End of Moon queue answers to that pay people (server/routes/moonReview.ts). */
const PAY_KEYS: readonly Capability[] = ["cash.pay", "moon.approve_alone"] as Capability[];

export type TreasuryDeps = Pick<AppDeps, "authedUser" | "mayAct" | "guardCapability" | "members"> & Partial<Pick<AppDeps, "getPool">> & {
  /** The token registry, `allTokens()` in server/lib/ledger.ts. */
  tokens(): ReadonlyArray<{ slug: string; name: string; decimals?: number; governance?: string; isExample?: boolean; kind?: string }>;
  /** `ledger.admin_mint_cycle_cap`, the per-moon ceiling the hand mint counts against. */
  mintCap(): number;
};

/**
 * HOW THE READER HOLDS A TREASURY POWER, in the gate's own terms (the verdict's `source` and `villageHolds`), so the
 * Treasury can say it truly (the coordinator, 28 Nov 2026: the page told a founder "the village gave you the power
 * behind this desk by its vote" before any vote).
 *
 *   admin   the admin short-circuit: an admin holds a key the village does not hold yet (before launch, or a key the
 *           village never takes on). The break-glass is a founder reaching past the village, and is an admin's too.
 *   vote    a key the village holds, reached through a seat or a badge; once the village holds a key the gate counts
 *           only what its vote gave (R157 for badges; the seat is filled by the village's ballot).
 *   seat    a seat, on a key the village does not hold yet.
 *   badge   a badge, on a key the village does not hold yet.
 */
export type HeldHow = "admin" | "vote" | "seat" | "badge";

export function heldHow(v: { ok: boolean; source?: string; villageHolds?: boolean }): HeldHow | null {
  if (!v.ok) return null;
  if (v.source === "admin" || v.source === "admin-override") return "admin";
  if (v.villageHolds) return "vote";
  return v.source === "badge" ? "badge" : "seat";
}

/** What `GET /api/treasury/doors` answers. */
export interface TreasuryDoors {
  /** `token.mint`: the hand-mint form and the grants waiting for a second signer. */
  mint: boolean;
  /** `cash.pay`: the payout list (`/cash-payouts`). */
  cashPay: boolean;
  /** `cash.pay` or `moon.approve_alone`: the End of Moon review queue. */
  pay: boolean;
  /** How each open door is held, and the pricing desk's `role.pay` beside them; null for a door that is shut. Words only. */
  how: { mint: HeldHow | null; cashPay: HeldHow | null; pay: HeldHow | null; prices: HeldHow | null };
}

export function register(app: Express, deps: TreasuryDeps): void {
  const { authedUser, mayAct, guardCapability, members } = deps;

  app.get("/api/treasury/doors", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    const [mint, prices, ...pay] = await Promise.all([mayAct(req, "token.mint" as Capability), mayAct(req, "role.pay" as Capability), ...PAY_KEYS.map((k) => mayAct(req, k))]);
    // The End of Moon door is open by whichever of its keys says yes first, in PAY_KEYS order.
    const payBy = pay.find((v) => v.ok) ?? pay[0];
    const doors: TreasuryDoors = {
      mint: mint.ok,
      cashPay: pay[0].ok,
      pay: pay.some((v) => v.ok),
      how: { mint: heldHow(mint), cashPay: heldHow(pay[0]), pay: heldHow(payBy), prices: heldHow(prices) },
    };
    res.json(doors);
  });

  app.get("/api/treasury/mint-options", async (req, res) => {
    if (!(await guardCapability(req, res, "token.mint" as Capability))) return;
    const tokens = deps
      .tokens()
      .filter((t) => t.governance === "platform" && !t.isExample && t.slug !== HAND_MINT_NEVER)
      .map((t) => ({ slug: t.slug, name: t.name, decimals: Number(t.decimals ?? 0) || 0, kind: t.kind ?? undefined }));
    // A name and a handle, nothing else: no email, no stage, no admin groups.
    // Standing-example identities are content, not people, and are left off the
    // same way the roster leaves them off.
    const listed = sortMembersByName((await members.all()).filter((u: any) => !u.isExample));
    // An agent account is marked, so a page that picks a PERSON (the Store's "Find a person") can leave it out. It stays
    // in the list: who may receive a mint is unchanged.
    let agents = new Set<string>();
    try {
      agents = await agentIdsAmong((deps.getPool ?? getPool)(), listed.map((u: any) => String(u.id)));
    } catch {
      // Unread, nobody is marked: the list stays whole, as it was.
    }
    const people = listed.map((u: any) => ({
      id: String(u.id),
      name: String(u.name ?? ""),
      handle: u.handle ?? null,
      ...(agents.has(String(u.id)) ? { agent: true } : {}),
    }));
    res.json({ tokens, members: people, mintCapPerCycle: Number(deps.mintCap()) || 0 });
  });
}
