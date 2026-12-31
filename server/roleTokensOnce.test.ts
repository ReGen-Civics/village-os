/**
 * A ROLE'S OWN TOKENS ARE PAID ONCE FOR EACH PERSON, ROLE, MOON AND TOKEN, whatever number of seatings that moon holds
 * (`onceForRoleMoon`, server/lib/economy.ts), on a real schema.
 *
 * People are accepted and renewed through the door the village's own go through (`adoptApplication`), a seat is ended by
 * hand by the org chart's own function, the settlement is the function the hourly job calls, and every expectation is
 * read off the ledger's rows. What is pinned:
 *
 *   - somebody renewed in the middle of a moon, twice even, is paid that moon once, and the next moon once;
 *   - the same on either side of the turn, on the day a moon turns;
 *   - two people who swap roles are each paid for each role they held, and swapping back pays nothing again;
 *   - one person with two roles is paid for both, also when one agreement covers and renews the two;
 *   - when the role's list changes between two seatings the first amount stands, and a token it gains is paid once;
 *   - a run that stopped half way is finished by the next one, and nothing it had paid is paid again;
 *   - a row the release before this rule wrote is recognised by the key it carries, spelled out here;
 *   - a payment by hand neither counts as the role's nor stops it, and an agent's seat is paid nothing, as before;
 *   - a village whose Game has not started is paid nothing, and that leaves nothing behind that stops the first payment;
 *   - of two runs at once, one reading who sat there before a renewal and one after it, only one pays;
 *   - on terms the End of Moon invoice pays, the tokens left to the settlement are paid once as well;
 *   - a payment a person took back is not made again because of a renewal, as it never was for one seating.
 *
 * Every person and role here is invented.
 */
import crypto from "node:crypto";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SeatSettings } from "../shared/seatSettings";
import type { SeatCalendar } from "../shared/seatTerms";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { CREDITS, cycleWindow, ensureVoiceToken, fromLedgerUnits, reverse, runSettlement, toLedgerUnits, VILLAGE_VOICE, villageId } from "./lib/economy";
import { recordGameStart } from "./lib/gameStart";
import { handMint } from "./lib/handMint";
import { CYCLE_POOL_FAUCET, loadTokenRegistry, memberAccount, postTransfer } from "./lib/ledger";
import { endSeating, seatHolder } from "./lib/orgChart";
import { adoptApplication } from "./lib/seatApplicationCloser";
import { loadVariables } from "./lib/variables";
import { insertApplication } from "./repos/seatApplications";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const civil = (at: number) => new Date(at).toISOString().slice(0, 10);

/** This moon and the next, off the village's own clock. */
const MOON = cycleWindow(new Date());
const NEXT = cycleWindow(new Date(MOON.endsAt.getTime() + HOUR));
const MIDDLE = new Date((MOON.startsAt.getTime() + MOON.endsAt.getTime()) / 2);
const NEXT_MIDDLE = new Date((NEXT.startsAt.getTime() + NEXT.endsAt.getTime()) / 2);

const CALENDAR: SeatCalendar = { seasons: [{ id: "s-now", startsOn: civil(Date.now() - 30 * DAY), endsOn: civil(Date.now() + 200 * DAY) }], currentSeasonId: "s-now", timezone: "UTC" };
/** Terms that move no money, so the settlement pays the role's whole list. */
const UNPAID: SeatSettings = { v: 1, pay: { kind: "honorary" } } as SeatSettings;
/** Terms the End of Moon invoice pays. XTS is the ISO code reserved for testing. */
const PAID: SeatSettings = { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 100_000, per: "moon" } } as SeatSettings;

const configured = testDbConfigured();
if (!configured) console.warn("[roleTokensOnce] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

describe.skipIf(!configured)("a role's own tokens, once for each person, role, moon and token", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0] as any[]; // module-review-ok: fixtures and reads on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    await loadVariables(pool);
    await ensureVoiceToken(pool, "Village Voice");
    await loadTokenRegistry(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    for (const t of ["org_role_assignments", "org_roles", "seat_applications", "mint_rules"]) await q(`DELETE FROM \`${t}\``);
    await recordGameStart(pool, { ballotId: "bal-fixture", startedBy: "u-keeper", note: "Started for this suite." });
    // Both rules read their amount from the role, as a village paying its roles has them.
    for (const token of [CREDITS, VILLAGE_VOICE]) {
      await q(
        "INSERT INTO `mint_rules` (`id`, `village_id`, `trigger`, `token_slug`, `amount`, `ceiling`, `recipient`, `enabled`, `effective_from_cycle`) VALUES (?, ?, 'role.cycle', ?, NULL, 0, 'holder', 1, 0)",
        [`once-${token}`, villageId(), token],
      );
    }
  });

  type Tokens = Array<{ token: string; amount: number }>;
  const role = (id: string, tokens: Tokens, seats = 1) =>
    q("INSERT INTO `org_roles` (`id`, `name`, `seats`, `value_tokens`) VALUES (?, ?, ?, ?)", [id, id, seats, JSON.stringify(tokens)]);
  const nowPays = (id: string, tokens: Tokens) => q("UPDATE `org_roles` SET `value_tokens` = ? WHERE `id` = ?", [JSON.stringify(tokens), id]);

  let n = 0;
  const person = async (name: string): Promise<string> => {
    const id = `u-${name}-${(n += 1)}`;
    await q("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES (?, ?, ?, 'x')", [id, name, `${id}@example.test`]);
    await q("INSERT INTO `ledger_accounts` (`id`, `kind`, `user_id`, `label`, `faucet`) VALUES (?, 'member', ?, ?, 0)", [memberAccount(id), id, id]);
    return id;
  };

  /** The village accepts somebody for these roles, on one agreement. Answers each new seating by its role, and whether it renewed one. */
  const accept = async (who: string, roles: string[], settings: SeatSettings = UNPAID) => {
    const id = `sa-${crypto.randomBytes(8).toString("hex")}`;
    await insertApplication(pool, {
      id, candidateUserId: who, proposedBy: who, seatIds: roles, note: null, deliverables: null, settings, settingsHash: "0".repeat(64),
      termEndsAt: new Date(Date.now() + 90 * DAY), termSeasonId: "s-now", termFollowsSeason: false, startsAt: null, status: "awaiting-holder",
    });
    const { outcome } = await adoptApplication(
      pool, id, ["awaiting-holder"], { via: "holder", ref: "u-keeper", authority: "org.seat@keepers" },
      { now: new Date(), lapse: { currentSeasonId: "s-now", cadence: "season_turn" }, calendar: CALENDAR },
    );
    if (outcome.kind !== "seated") throw new Error(`accepting ${who} for ${roles.join(", ")} answered ${JSON.stringify(outcome)}`);
    return outcome.seated;
  };
  const takesUp = async (who: string, roles: string[], settings?: SeatSettings) => {
    const seated = await accept(who, roles, settings);
    expect(seated.map((s) => [s.seatId, s.renewed]).sort(), "a first seating in each role").toEqual(roles.map((r) => [r, false]).sort());
    return Object.fromEntries(seated.map((s) => [s.seatId, s.assignmentId])) as Record<string, string>;
  };
  const isRenewed = async (who: string, roles: string[], settings?: SeatSettings) => {
    const seated = await accept(who, roles, settings);
    expect(seated.map((s) => [s.seatId, s.renewed]).sort(), "each role renewed: one seating ended, another begun").toEqual(roles.map((r) => [r, true]).sort());
    return Object.fromEntries(seated.map((s) => [s.seatId, s.assignmentId])) as Record<string, string>;
  };
  /** The seat is ended by hand on the org chart. */
  const stepsDown = async (seating: string) => expect(await endSeating(pool, seating, "stepped down")).toBe(true);

  /** The hourly job asks. */
  const asks = (at: Date, on: mysql.Pool = pool) => runSettlement(on, at);

  const paid = (roleId: string, moon: string, token: string, amount: number) => `${roleId}, ${moon}, ${token}: ${amount}`;
  const lines = (...list: string[]) => list.sort();
  /** Every row the settlement wrote for the seatings of this case. The rows of earlier cases stay in the ledger, unread. */
  const written = async () => {
    const roleOf = new Map((await q("SELECT `id`, `org_role_id` FROM `org_role_assignments`")).map((s) => [String(s.id), String(s.org_role_id)]));
    if (roleOf.size === 0) return [];
    const rows = await q("SELECT `source_ref`, `to_account`, `token_type`, `amount`, `idempotency_key` FROM `token_ledger` WHERE `source` = 'role_cycle' AND `source_ref` IN (?)", [Array.from(roleOf.keys())]);
    return rows.map((r) => {
      const [token, key] = [String(r.token_type), String(r.idempotency_key)];
      return { to: String(r.to_account), key, line: paid(String(roleOf.get(String(r.source_ref))), key.split(":")[2], token, fromLedgerUnits(token, Number(r.amount))) };
    });
  };
  /** What it paid one person: role, moon, token and amount, one line for each row. */
  const paidTo = async (who: string) => (await written()).filter((r) => r.to === memberAccount(who)).map((r) => r.line).sort();

  it("somebody renewed in the middle of a moon is paid that moon once, and the next moon once", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }, { token: VILLAGE_VOICE, amount: 50 }]);
    const ana = await person("ana");
    await takesUp(ana, ["r-water"]);
    expect((await asks(MIDDLE)).stewardsThanked).toBe(1);
    const thisMoon = [paid("r-water", MOON.key, CREDITS, 100), paid("r-water", MOON.key, VILLAGE_VOICE, 50)];
    expect(await paidTo(ana)).toEqual(lines(...thisMoon));

    await isRenewed(ana, ["r-water"]);
    const after = await asks(MIDDLE);
    expect(await paidTo(ana), "the second seating of the same moon").toEqual(lines(...thisMoon));
    expect({ minted: after.minted, thanked: after.stewardsThanked, settled: after.alreadyRun }, "the run reads as a moon already settled").toEqual({ minted: [], thanked: 0, settled: true });

    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    expect(await paidTo(ana), "and a third").toEqual(lines(...thisMoon));

    await asks(NEXT_MIDDLE);
    await asks(NEXT_MIDDLE);
    expect(await paidTo(ana), "the next moon is its own").toEqual(lines(...thisMoon, paid("r-water", NEXT.key, CREDITS, 100), paid("r-water", NEXT.key, VILLAGE_VOICE, 50)));
  });

  it("on the day a moon turns, a renewal on either side of the turn pays the old moon once and the new moon once", async () => {
    const [justBefore, justAfter, anHourOn] = [-1, 1, 61].map((minutes) => new Date(MOON.endsAt.getTime() + minutes * 60_000));
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    await role("r-fire", [{ token: CREDITS, amount: 60 }]);
    const [ana, ben] = [await person("ana"), await person("ben")];
    await takesUp(ana, ["r-water"]);
    await takesUp(ben, ["r-fire"]);
    await asks(MIDDLE);
    // Ana's new terms begin in the old moon's last minutes, Ben's in the new moon's first.
    await isRenewed(ana, ["r-water"]);
    await asks(justBefore);
    await asks(justAfter);
    await isRenewed(ben, ["r-fire"]);
    await asks(anHourOn);
    expect(await paidTo(ana)).toEqual(lines(paid("r-water", MOON.key, CREDITS, 100), paid("r-water", NEXT.key, CREDITS, 100)));
    expect(await paidTo(ben)).toEqual(lines(paid("r-fire", MOON.key, CREDITS, 60), paid("r-fire", NEXT.key, CREDITS, 60)));
  });

  it("two people who swap roles are each paid for each role they held, and swapping back pays nothing again", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    await role("r-fire", [{ token: CREDITS, amount: 60 }]);
    const [ana, ben] = [await person("ana"), await person("ben")];
    const swap = async (a: string, b: string, was: { a: string; b: string }) => {
      await stepsDown(was.a);
      await stepsDown(was.b);
      return { a: (await takesUp(ana, [a]))[a], b: (await takesUp(ben, [b]))[b] };
    };
    let at = { a: (await takesUp(ana, ["r-water"]))["r-water"], b: (await takesUp(ben, ["r-fire"]))["r-fire"] };
    await asks(MIDDLE);
    at = await swap("r-fire", "r-water", at);
    await asks(MIDDLE);
    // What one of them was paid for a role never takes the other's payment for it away.
    const both = lines(paid("r-water", MOON.key, CREDITS, 100), paid("r-fire", MOON.key, CREDITS, 60));
    expect([await paidTo(ana), await paidTo(ben)], "each held both roles in this moon").toEqual([both, both]);
    await swap("r-water", "r-fire", at);
    await asks(MIDDLE);
    expect([await paidTo(ana), await paidTo(ben)], "back where they began").toEqual([both, both]);
  });

  it("one person with two roles is paid for both, also when one agreement covers and renews the two", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    await role("r-fire", [{ token: CREDITS, amount: 60 }]);
    const ana = await person("ana");
    await takesUp(ana, ["r-water", "r-fire"]);
    await asks(MIDDLE);
    const both = lines(paid("r-water", MOON.key, CREDITS, 100), paid("r-fire", MOON.key, CREDITS, 60));
    expect(await paidTo(ana)).toEqual(both);
    await isRenewed(ana, ["r-water", "r-fire"]);
    await asks(MIDDLE);
    expect(await paidTo(ana)).toEqual(both);
  });

  it("when the role's list changes between two seatings the first amount stands, and a token it gains is paid once", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    const ana = await person("ana");
    await takesUp(ana, ["r-water"]);
    await asks(MIDDLE);

    await nowPays("r-water", [{ token: CREDITS, amount: 250 }, { token: VILLAGE_VOICE, amount: 50 }]);
    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    const thisMoon = [paid("r-water", MOON.key, CREDITS, 100), paid("r-water", MOON.key, VILLAGE_VOICE, 50)];
    expect(await paidTo(ana), "raised, with a token added").toEqual(lines(...thisMoon));

    await nowPays("r-water", [{ token: CREDITS, amount: 40 }, { token: VILLAGE_VOICE, amount: 10 }]);
    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    expect(await paidTo(ana), "and lowered").toEqual(lines(...thisMoon));

    await asks(NEXT_MIDDLE);
    expect(await paidTo(ana), "the next moon pays the list as it stands then").toEqual(lines(...thisMoon, paid("r-water", NEXT.key, CREDITS, 40), paid("r-water", NEXT.key, VILLAGE_VOICE, 10)));
  });

  it("a run that stopped half way is finished by the next one, and nothing it had paid is paid again", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }, { token: VILLAGE_VOICE, amount: 50 }]);
    await role("r-fire", [{ token: CREDITS, amount: 60 }, { token: VILLAGE_VOICE, amount: 30 }]);
    const [ana, ben] = [await person("ana"), await person("ben")];
    await takesUp(ana, ["r-water"]);
    await takesUp(ben, ["r-fire"]);

    /** The same database, until one payment is written: then no posting can open, as when the server stops. */
    const stopping = new Proxy(pool, {
      get(target, name) {
        const own = Reflect.get(target, name);
        if (name !== "getConnection") return typeof own === "function" ? own.bind(target) : own;
        return async () => {
          if ((await written()).length >= 1) throw new Error("the server stopped here");
          return target.getConnection();
        };
      },
    });
    await expect(asks(MIDDLE, stopping)).rejects.toThrow("the server stopped here");
    expect(await written(), "one token of one person, and no more").toHaveLength(1);

    await isRenewed(ana, ["r-water"]);
    await isRenewed(ben, ["r-fire"]);
    await asks(MIDDLE);
    await asks(MIDDLE);
    expect(await paidTo(ana)).toEqual(lines(paid("r-water", MOON.key, CREDITS, 100), paid("r-water", MOON.key, VILLAGE_VOICE, 50)));
    expect(await paidTo(ben)).toEqual(lines(paid("r-fire", MOON.key, CREDITS, 60), paid("r-fire", MOON.key, VILLAGE_VOICE, 30)));
  });

  it("a moon the release before this rule paid is recognised by the key its row carries", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    const ana = await person("ana");
    const seating = (await takesUp(ana, ["r-water"]))["r-water"];
    // Spelled out and never built: whoever changes the key's spelling pays every moon in it again, and this case says so.
    const posted = await postTransfer(pool, {
      from: CYCLE_POOL_FAUCET, to: memberAccount(ana), tokenType: CREDITS, amount: toLedgerUnits(CREDITS, 100), source: "role_cycle", sourceRef: seating,
      description: `Thanks for holding a role through ${MOON.key}`, idempotencyKey: `role.cycle:local:${MOON.key}:${seating}:${ana}:credits`,
    });
    expect([posted.ok, posted.duplicate], String(posted.error ?? "")).toEqual([true, false]);
    const once = [paid("r-water", MOON.key, CREDITS, 100)];
    await asks(MIDDLE);
    expect(await paidTo(ana), "the same seating asked again").toEqual(once);
    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    expect(await paidTo(ana), "and a new seating beside it").toEqual(once);
    await asks(NEXT_MIDDLE);
    expect(await paidTo(ana), "the next moon as ever").toEqual(lines(...once, paid("r-water", NEXT.key, CREDITS, 100)));
  });

  it("a payment by hand neither counts as the role's nor stops it, before a renewal or after it", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    const ana = await person("ana");
    const byHand = async (amount: number) => {
      const members = { byId: async (id: string) => ({ id, name: "Ana", email: `${id}@example.test` }), update: async () => null };
      const out = await handMint({ pool, members }, { slug: CREDITS, toUserId: ana, amount, reason: "Mended the pump on a Sunday.", contribution: "other", actingId: "u-keeper" });
      expect(out.status, JSON.stringify(out.body)).toBe(200);
    };
    await takesUp(ana, ["r-water"]);
    await byHand(7);
    await asks(MIDDLE);
    const once = [paid("r-water", MOON.key, CREDITS, 100)];
    expect(await paidTo(ana), "the role is paid beside it").toEqual(once);
    await isRenewed(ana, ["r-water"]);
    await byHand(9);
    await asks(MIDDLE);
    expect(await paidTo(ana)).toEqual(once);
    const hands = await q("SELECT `amount` FROM `token_ledger` WHERE `source` = 'admin_mint' AND `to_account` = ?", [memberAccount(ana)]);
    expect(hands.map((r) => fromLedgerUnits(CREDITS, Number(r.amount))).sort(), "both payments by hand stand").toEqual([7, 9]);
  });

  it("an agent's seat is paid nothing, given once or again, and the person who keeps it is paid for their own once", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }], 2);
    const ana = await person("ana");
    const agentSits = async () => {
      const r = await seatHolder(pool, "r-water", { isAgent: true, agentSlug: "loom", displayName: "Loom", keeperUserId: ana });
      expect(r.ok, String(r.reason ?? "")).toBe(true);
      return r.assignmentId as string;
    };
    const agent = await agentSits();
    await takesUp(ana, ["r-water"]);
    await asks(MIDDLE);
    await stepsDown(agent);
    await agentSits();
    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    expect(await paidTo(ana)).toEqual([paid("r-water", MOON.key, CREDITS, 100)]);
    expect(await written(), "and nobody else is paid for the role").toHaveLength(1);
  });

  it("before the Game starts nobody is paid, and nothing is left behind that stops the first payment", async () => {
    await q("DELETE FROM `app_config` WHERE `config_key` = 'game-start'");
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    const ana = await person("ana");
    await takesUp(ana, ["r-water"]);
    await asks(MIDDLE);
    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    expect(await written(), "not started").toEqual([]);

    await recordGameStart(pool, { ballotId: "bal-fixture", startedBy: "u-keeper", note: "The vote carried." });
    await asks(MIDDLE);
    const once = [paid("r-water", MOON.key, CREDITS, 100)];
    expect(await paidTo(ana), "the moon the Game starts in, for the seating held then").toEqual(once);
    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    expect(await paidTo(ana), "and a renewal inside that first moon").toEqual(once);
  });

  it("of two runs at once, one that read who sat there before a renewal and one after it, only one pays", async () => {
    const people: Array<{ who: string; roleId: string }> = [];
    for (let i = 0; i < 12; i += 1) {
      const roleId = `r-pair-${i}`;
      await role(roleId, [{ token: CREDITS, amount: 100 }, { token: VILLAGE_VOICE, amount: 50 }]);
      const who = await person(`pair${i}`);
      await takesUp(who, [roleId]);
      people.push({ who, roleId });
    }
    // The first run reads the seats and is held there, so the renewals land between its reading and its paying.
    let go = () => {};
    const mayPay = new Promise<void>((resolve) => (go = resolve));
    let seen = () => {};
    const hasRead = new Promise<void>((resolve) => (seen = resolve));
    const held = new Proxy(pool, {
      get(target, name) {
        const own = Reflect.get(target, name);
        if (name !== "query") return typeof own === "function" ? own.bind(target) : own;
        return async (...args: Parameters<mysql.Pool["query"]>) => {
          const answer = await target.query(...args);
          if (String(args[0]).includes("`application_terms`")) {
            seen();
            await mayPay;
          }
          return answer;
        };
      },
    });
    const first = asks(MIDDLE, held);
    await hasRead;
    for (const p of people) await isRenewed(p.who, [p.roleId]);
    go();
    await Promise.all([first, asks(MIDDLE)]);
    for (const p of people) {
      expect(await paidTo(p.who)).toEqual(lines(paid(p.roleId, MOON.key, CREDITS, 100), paid(p.roleId, MOON.key, VILLAGE_VOICE, 50)));
    }
  });

  it("on terms the End of Moon invoice pays, the tokens left to the settlement are paid once as well", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }, { token: VILLAGE_VOICE, amount: 50 }]);
    const ana = await person("ana");
    await takesUp(ana, ["r-water"], PAID);
    await asks(MIDDLE);
    // Credits are the invoice's to share out (moonRewardOnce.test.ts), so the settlement pays Voice alone.
    const once = [paid("r-water", MOON.key, VILLAGE_VOICE, 50)];
    expect(await paidTo(ana)).toEqual(once);
    await isRenewed(ana, ["r-water"], PAID);
    await asks(MIDDLE);
    expect(await paidTo(ana)).toEqual(once);
  });

  it("a payment a person took back is not made again because of a renewal, as it never was for one seating", async () => {
    await role("r-water", [{ token: CREDITS, amount: 100 }]);
    const ana = await person("ana");
    await takesUp(ana, ["r-water"]);
    await asks(MIDDLE);
    const back = await reverse(pool, (await written())[0].key, { note: "paid in error" });
    expect(back.ok, JSON.stringify(back)).toBe(true);
    await asks(MIDDLE);
    expect(await written(), "the same seating is not paid again").toHaveLength(1);
    await isRenewed(ana, ["r-water"]);
    await asks(MIDDLE);
    expect(await written(), "nor is the next one, this moon").toHaveLength(1);
    await asks(NEXT_MIDDLE);
    expect(await paidTo(ana), "the next moon is paid as ever").toEqual(lines(paid("r-water", MOON.key, CREDITS, 100), paid("r-water", NEXT.key, CREDITS, 100)));
  });
});
