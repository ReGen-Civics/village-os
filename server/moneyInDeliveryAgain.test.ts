/**
 * K41 c (ADV round 7, E2) and K44 c, with NO database: a delivery whose money_in record ended declined, disowned or reversed takes a new
 * record. The old one stays as history, with its own facts and its ended key; the new one is a fresh record that waits
 * for the person's own yes, by its own fingerprint, and issues as any other does.
 *
 * money_in keys a delivery's record by the delivery alone (`delivery:<ref>`, one delivery, one record), and every
 * ending rewrites that key to `ended:<id>`, so the delivery is free again. The statements are stood in for over an
 * in-memory money_in whose unique key is the dedupe key, as the table's is. The database test for the same path,
 * issue included, is in server/moneyIn.test.ts, which CI runs.
 *
 * And K42 on the same stand-ins: a decline is the second key's "no", so money_in refuses exactly whom the sign-off
 * refuses (the person paid, the recorder while another cash key holder could act, anyone the holders do not name).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import { moneyInDeliveryKey, normalDeliveryRef } from "../shared/moneyIn";
import { EARNED_EQUITY } from "./lib/economy";
import { loadTokenRegistry } from "./lib/ledger";
import { confirmMoneyIn, declineMoneyIn, disownMoneyIn, recordMoneyIn, reverseMoneyIn, signOffMoneyIn, type RecordMoneyInInput } from "./lib/moneyIn";

const h = vi.hoisted(() => {
  type Row = Record<string, any>;
  // The columns a fresh row reads back as NULL (on #2500 the Voice ones too).
  const NULLS = {
    confirmedAt: null,
    signedBy: null,
    signedAt: null,
    noticeEndsAt: null,
    issuedAt: null,
    issuedUnits: null,
    endedAt: null,
    endedBy: null,
    endReason: null,
    agreementRef: null,
    commitmentId: null,
    voiceBasisMinor: null,
    voiceCurrency: null,
  };
  const rows = new Map<string, Row>();
  const fns = {
    async insertMoneyIn(_db: unknown, r: Row) {
      for (const row of rows.values()) {
        if (row.dedupeKey === r.dedupeKey) throw Object.assign(new Error("Duplicate entry for key 'dedupe_key'"), { code: "ER_DUP_ENTRY" });
      }
      rows.set(r.id, { ...NULLS, ...r });
    },
    async moneyInRowByDedupeKey(_db: unknown, key: string) {
      for (const row of rows.values()) if (row.dedupeKey === key) return { ...row };
      return null;
    },
    async moneyInRowById(_db: unknown, id: string) {
      const r = rows.get(id);
      return r ? { ...r } : null;
    },
    async moveMoneyIn(_db: unknown, id: string, from: string, to: string, patch: Record<string, unknown> = {}) {
      const r = rows.get(id);
      if (!r || r.status !== from) return false;
      rows.set(id, { ...r, ...patch, status: to });
      return true;
    },
  };
  return { rows, fns };
});

vi.mock("./repos/moneyIn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./repos/moneyIn")>()),
  insertMoneyIn: h.fns.insertMoneyIn,
  moneyInRowByDedupeKey: h.fns.moneyInRowByDedupeKey,
  moneyInRowById: h.fns.moneyInRowById,
  moveMoneyIn: h.fns.moveMoneyIn,
}));

const pool = {} as unknown as Pool;
const PERSON = "u-person";
const STEWARD = "u-steward";
const SIGNER = "u-signer";
const HOLDERS = [SIGNER];

/** A delivery's goods as FLOW's seam records them: the delivery is the receipt and the key. */
const delivery = (deliveryId: string, over: Partial<RecordMoneyInInput> = {}): RecordMoneyInInput => ({
  kind: "contribution",
  form: "goods",
  userId: PERSON,
  amountMinor: 500_00,
  currency: "USD",
  channel: "other",
  receiptRef: `crowdpool:delivery:${deliveryId}`,
  deliveryRef: deliveryId,
  earmark: "campaign:c-1",
  receivedOn: "2026-12-10",
  tokensPerUnit: 1,
  recordedBy: STEWARD,
  now: new Date("2026-12-14T10:00:00Z"),
  ...over,
});

beforeEach(async () => {
  h.rows.clear();
  await loadTokenRegistry({
    query: async () => [[{ slug: EARNED_EQUITY, name: "Earned equity", description: null, kind: "equity", governance: "platform", transferable: 0, decimals: 0, active: 1, is_example: 0, expiry_policy: null }]],
  } as unknown as Pool);
});

const recorded = async (input: RecordMoneyInInput) => {
  const r = await recordMoneyIn(pool, input);
  if (!r.ok) throw new Error(`could not record: ${r.error}`);
  return r;
};

describe("a delivery whose record ended takes a new record (K41 c), no database", () => {
  it("records again after a decline, keeps the declined record as history, and the new one waits for its own yes", async () => {
    const first = await recorded(delivery("dlv-1"));
    expect(first).toMatchObject({ duplicate: false, record: { status: "awaiting_holder_yes", amountMinor: 500_00 } });
    // While it stands, the delivery has one record: asking again answers it.
    expect(await recorded(delivery("dlv-1"))).toMatchObject({ duplicate: true, record: { id: first.record.id } });
    expect(await confirmMoneyIn(pool, { id: first.record.id, userId: PERSON, fingerprint: first.record.fingerprint })).toMatchObject({ ok: true });
    expect(await declineMoneyIn(pool, { id: first.record.id, signerId: SIGNER, signoffHolders: HOLDERS, reason: "the wrong amount" })).toMatchObject({ ok: true, duplicate: false });

    // The right amount, against the same delivery: a new record.
    const again = await recorded(delivery("dlv-1", { amountMinor: 450_00 }));
    expect(again.duplicate).toBe(false);
    expect(again.record.id).not.toBe(first.record.id);
    expect(again.record).toMatchObject({ status: "awaiting_holder_yes", amountMinor: 450_00, units: 450 });
    expect(again.record.fingerprint).not.toBe(first.record.fingerprint);

    // The declined one is history: its own facts, its ended key, its reason.
    const old = h.rows.get(first.record.id);
    expect(old).toMatchObject({ status: "declined", amountMinor: 500_00, dedupeKey: `ended:${first.record.id}`, endReason: "the wrong amount" });
    // The new record holds the delivery's own key now.
    expect(h.rows.get(again.record.id)?.dedupeKey).toBe(moneyInDeliveryKey(normalDeliveryRef("dlv-1")));

    // One delivery, one standing record: the delivery now answers the new one.
    expect(await recorded(delivery("dlv-1", { amountMinor: 450_00 }))).toMatchObject({ duplicate: true, record: { id: again.record.id } });
    // The person says yes to the new record by its own fingerprint; the old fingerprint is not this record.
    expect(await confirmMoneyIn(pool, { id: again.record.id, userId: PERSON, fingerprint: first.record.fingerprint })).toMatchObject({ ok: false, code: "not_the_record" });
    expect(await confirmMoneyIn(pool, { id: again.record.id, userId: PERSON, fingerprint: again.record.fingerprint })).toMatchObject({ ok: true, record: { status: "awaiting_signoff" } });
    // A yes again on the declined record is refused: the new record is the one to say yes to.
    expect(await confirmMoneyIn(pool, { id: first.record.id, userId: PERSON, fingerprint: first.record.fingerprint })).toMatchObject({ ok: false, code: "wrong_state" });
    expect(h.rows.get(first.record.id)?.status).toBe("declined");
  });

  it("records again after the person disowned it, keeping the disowned record as history", async () => {
    const first = await recorded(delivery("dlv-2"));
    expect(await disownMoneyIn(pool, { id: first.record.id, userId: PERSON, reason: "not my delivery" })).toMatchObject({ ok: true, duplicate: false });
    const again = await recorded(delivery("dlv-2"));
    expect(again.duplicate).toBe(false);
    expect(again.record.id).not.toBe(first.record.id);
    expect(again.record.status).toBe("awaiting_holder_yes");
    expect(h.rows.get(first.record.id)).toMatchObject({ status: "disowned", dedupeKey: `ended:${first.record.id}`, endReason: "not my delivery" });
    expect(h.rows.size).toBe(2);
  });

  it("records again after its record was reversed before it issued, keeping the reversed record as history (K44 c)", async () => {
    const first = await recorded(delivery("dlv-rev"));
    expect(await confirmMoneyIn(pool, { id: first.record.id, userId: PERSON, fingerprint: first.record.fingerprint })).toMatchObject({ ok: true });
    // Signed off and not yet posted, as cash that bounced while the switch was off stands (adversary finding 5).
    h.rows.set(first.record.id, { ...h.rows.get(first.record.id), status: "signed_off", signedBy: SIGNER, signedAt: new Date("2026-12-14T09:00:00Z") });
    expect(await reverseMoneyIn(pool, { id: first.record.id, by: SIGNER, reason: "the bank returned it" })).toMatchObject({ ok: true, duplicate: false, record: { status: "reversed" } });
    // While the reversed record ends, the delivery is free: a second ask makes a new record.
    const again = await recorded(delivery("dlv-rev"));
    expect(again.duplicate).toBe(false);
    expect(again.record.id).not.toBe(first.record.id);
    expect(again.record.status).toBe("awaiting_holder_yes");
    expect(h.rows.get(again.record.id)?.dedupeKey).toBe(moneyInDeliveryKey(normalDeliveryRef("dlv-rev")));
    expect(h.rows.get(first.record.id)).toMatchObject({ status: "reversed", dedupeKey: `ended:${first.record.id}`, endReason: "the bank returned it" });
    // The reversed record takes no yes; the new one takes its own.
    expect(await confirmMoneyIn(pool, { id: first.record.id, userId: PERSON, fingerprint: first.record.fingerprint })).toMatchObject({ ok: false, code: "wrong_state" });
    expect(await confirmMoneyIn(pool, { id: again.record.id, userId: PERSON, fingerprint: again.record.fingerprint })).toMatchObject({ ok: true, record: { status: "awaiting_signoff" } });
    expect(h.rows.size).toBe(2);
  });

  it("takes no yes on a record that ended, though it had one, and answers a yes again on a standing record as the yes it had", async () => {
    const ENDINGS = ["declined", "disowned", "reversed"] as const;
    for (const [i, ending] of ENDINGS.entries()) {
      const r = await recorded(delivery(`dlv-end-${i}`));
      expect(await confirmMoneyIn(pool, { id: r.record.id, userId: PERSON, fingerprint: r.record.fingerprint })).toMatchObject({ ok: true, duplicate: false });
      // Ended after its yes, however it ended (a reversal after it issued, a disown while held, a decline).
      h.rows.set(r.record.id, { ...h.rows.get(r.record.id), status: ending, dedupeKey: `ended:${r.record.id}` });
      expect(await confirmMoneyIn(pool, { id: r.record.id, userId: PERSON, fingerprint: r.record.fingerprint })).toMatchObject({ ok: false, code: "wrong_state" });
      expect(h.rows.get(r.record.id)?.status).toBe(ending);
    }
    // Standing records answer a yes again as the yes they had: waiting for the sign-off, and issued.
    for (const [i, standing] of (["awaiting_signoff", "issued"] as const).entries()) {
      const r = await recorded(delivery(`dlv-stand-${i}`));
      expect(await confirmMoneyIn(pool, { id: r.record.id, userId: PERSON, fingerprint: r.record.fingerprint })).toMatchObject({ ok: true });
      h.rows.set(r.record.id, { ...h.rows.get(r.record.id), status: standing });
      expect(await confirmMoneyIn(pool, { id: r.record.id, userId: PERSON, fingerprint: r.record.fingerprint })).toMatchObject({ ok: true, duplicate: true, record: { status: standing } });
    }
  });

  it("gives a delivery whose record still stands no second record, whatever the second ask says", async () => {
    const first = await recorded(delivery("dlv-3"));
    expect(await confirmMoneyIn(pool, { id: first.record.id, userId: PERSON, fingerprint: first.record.fingerprint })).toMatchObject({ ok: true });
    const asked = await recorded(delivery("dlv-3", { amountMinor: 450_00 }));
    expect(asked).toMatchObject({ duplicate: true, record: { id: first.record.id, amountMinor: 500_00 }, differs: ["amountMinor"] });
    expect(h.rows.size).toBe(1);
  });
});

describe("a decline is the second key's no (K42), no database", () => {
  it("lets any cash key holder decline who is neither the person paid nor its recorder, and refuses exactly whom the sign-off refuses", async () => {
    const CASHIER = "u-cashier";
    const cashKey = [CASHIER, STEWARD, SIGNER];
    const presses: Array<{ who: string; holders: string[]; code: string }> = [
      { who: PERSON, holders: [...cashKey, PERSON], code: "signoff_self" },
      { who: STEWARD, holders: cashKey, code: "signoff_recorder" },
      { who: "u-nobody", holders: cashKey, code: "signoff_not_role" },
    ];
    for (const [i, p] of presses.entries()) {
      const r = await recorded(delivery(`dlv-k42-${i}`));
      expect(await confirmMoneyIn(pool, { id: r.record.id, userId: PERSON, fingerprint: r.record.fingerprint })).toMatchObject({ ok: true });
      const declined = await declineMoneyIn(pool, { id: r.record.id, signerId: p.who, signoffHolders: p.holders, reason: "no" });
      const signed = await signOffMoneyIn(pool, { id: r.record.id, signerId: p.who, signoffHolders: p.holders });
      expect({ declined, signed }).toMatchObject({ declined: { ok: false, code: p.code }, signed: { ok: false, code: p.code } });
      expect(h.rows.get(r.record.id)?.status).toBe("awaiting_signoff");
    }
    // A cash key holder who neither recorded it nor is paid by it declines; money_in asks no steward power of them.
    const r = await recorded(delivery("dlv-k42-ok"));
    await confirmMoneyIn(pool, { id: r.record.id, userId: PERSON, fingerprint: r.record.fingerprint });
    expect(await declineMoneyIn(pool, { id: r.record.id, signerId: CASHIER, signoffHolders: cashKey, reason: "it bounced" })).toMatchObject({ ok: true, record: { status: "declined" } });
    expect(h.rows.get(r.record.id)).toMatchObject({ status: "declined", endedBy: CASHIER, endReason: "it bounced" });
  });

  it("lets the recorder decline when no other cash key holder could act, as the sign-off does", async () => {
    const r = await recorded(delivery("dlv-k42-alone"));
    await confirmMoneyIn(pool, { id: r.record.id, userId: PERSON, fingerprint: r.record.fingerprint });
    expect(await declineMoneyIn(pool, { id: r.record.id, signerId: STEWARD, signoffHolders: [STEWARD, PERSON], reason: "recorded twice" })).toMatchObject({ ok: true, record: { status: "declined" } });
  });
});
