/**
 * The stewards' notice when an offer is sent (server/lib/crowdpoolOfferSent.ts), one rule a test.
 *
 * The store is a stand-in holding one offer and its campaign; the notification spine is a fake keeping its one
 * load-bearing property, a second notice under a key it holds is a duplicate and lands nowhere. The same rules against
 * the real tables and the real spine are in server/lib/crowdpoolOfferSent.db.test.ts, and the Send route's own act in
 * server/routes/crowdpoolVillage.test.ts.
 */
import { describe, expect, it, vi } from "vitest";
import { emitCrowdpoolEvent } from "../routes/crowdpoolEvents";
import { listenForSentOffers } from "./crowdpoolJobs";
import { crowdpoolOfferSentHandler, crowdpoolOfferSentListener, offersDoor, offerSentKey, type OfferSentDeps, type OfferSentNotice, type SentOffer } from "./crowdpoolOfferSent";
import { offerNamesPerson } from "./crowdpoolOwnOffer";
import { CROWDPOOL_NOTICE_KEYS, CROWDPOOL_NOTICE_MESSAGES } from "../../shared/noticeAreas/crowdpool";

/** A made-up person's offer: their name, their address and an amount, none of which a notice may carry. */
const PERSON = { name: "Marisol Feather", address: "marisol.feather@example.test", amountMinor: 4_375_00, amountSaid: "4,375" };

function world(over: { offer?: Partial<SentOffer> | null; stewards?: string[]; addresses?: Record<string, string>; notifyFails?: boolean } = {}) {
  const notices: OfferSentNotice[] = [];
  const asked: OfferSentNotice[] = [];
  const offer: SentOffer | null =
    over.offer === null
      ? null
      : { campaignId: "camp-1", title: "The first hundred homes", test: false, names: { userId: "u-maker", emailKey: PERSON.address, holders: [{ userId: "u-maker", emailKey: PERSON.address }] }, ...over.offer };
  const deps: OfferSentDeps = {
    store: {
      sentOffer: async (id) => (id === "offer-1" ? offer : null),
      accountAddress: async (id) => over.addresses?.[id] ?? `${id}@example.test`,
    },
    notify: async (n) => {
      asked.push(n);
      if (over.notifyFails) throw new Error("the notification spine is down");
      if (notices.some((x) => x.dedupeKey === n.dedupeKey)) return { fresh: false };
      notices.push(n);
      return { fresh: true };
    },
    stewards: async () => over.stewards ?? ["u-steward", "u-other"],
  };
  return { deps, notices, asked, sent: { kind: "offer-submitted", campaignId: "camp-1", offerId: "offer-1" } };
}

describe("an offer is sent: each steward hears once", () => {
  it("one notice per steward, under the notice key of its own, with the door to the room's Offers part", async () => {
    const w = world();
    await crowdpoolOfferSentHandler(w.deps)(w.sent);
    expect(w.notices.map((n) => n.userId)).toEqual(["u-steward", "u-other"]);
    for (const n of w.notices) {
      expect(n.type).toBe("crowdpool.offer_sent");
      expect(n.type).toBe(CROWDPOOL_NOTICE_KEYS["crowdpool.offerSent"].type);
      expect(n.title).toBe("An offer was sent in The first hundred homes");
      expect(n.words).toEqual({ key: "crowdpool.offerSent", params: { title: "The first hundred homes" } });
      expect(n.link).toBe("/admin?place=store&view=crowdpool&id=camp-1&part=offers");
      expect(n.link).toBe(offersDoor("camp-1"));
      expect(n.dedupeKey).toBe(offerSentKey("offer-1", n.userId));
    }
    // The stored English is the catalog's own sentence with the title in it, so the bell and the row agree.
    expect(w.notices[0].title).toBe(CROWDPOOL_NOTICE_MESSAGES["crowdpool.offerSent"].title.message.replace("{title}", "The first hundred homes"));
    expect(w.notices[0].body).toBe(CROWDPOOL_NOTICE_MESSAGES["crowdpool.offerSent"].body.message);
  });

  it("carries the campaign's title and nothing of the person or the offer: no name, no address, no amount", async () => {
    const w = world();
    await crowdpoolOfferSentHandler(w.deps)({ ...w.sent, ...{ makerName: PERSON.name, amountMinor: PERSON.amountMinor } });
    expect(w.notices).toHaveLength(2);
    for (const n of w.notices) {
      const everything = JSON.stringify(n);
      for (const secret of [PERSON.name, "Marisol", "Feather", PERSON.address, "marisol", String(PERSON.amountMinor), PERSON.amountSaid, "u-maker"]) expect(everything, secret).not.toContain(secret);
      // The only value the words carry is the title, and no digit stands anywhere a figure could.
      expect(Object.keys(n.words!.params ?? {})).toEqual(["title"]);
      expect(`${n.title} ${n.body}`).not.toMatch(/\d/);
    }
    expect(CROWDPOOL_NOTICE_KEYS["crowdpool.offerSent"].values).toEqual({ title: "text" });
    expect(CROWDPOOL_NOTICE_KEYS["crowdpool.offerSentTest"].values).toEqual({ title: "text" });
  });

  it("only the first send tells anybody: a steward's move back to waiting and every other act are silent", async () => {
    const w = world();
    const handle = crowdpoolOfferSentHandler(w.deps);
    for (const kind of ["offer-moved", "offer-withdrawn", "offer-left", "offer-confirmed", "place-offered", "offers-accepted", "offer-value-changed", "holder-confirm-requested"]) {
      await handle({ kind, campaignId: "camp-1", offerId: "offer-1", ...{ from: "shortlisted", to: "submitted" } });
    }
    expect(w.asked).toEqual([]);
    await handle(w.sent);
    expect(w.notices).toHaveLength(2);
  });

  it("told twice of the same send, each steward still has one notice: one stable key per offer and steward", async () => {
    const w = world();
    const handle = crowdpoolOfferSentHandler(w.deps);
    await handle(w.sent);
    await handle(w.sent);
    expect(w.asked).toHaveLength(4);
    expect(w.asked.map((n) => n.dedupeKey)).toEqual(["cp:offer-1:sent:u-steward", "cp:offer-1:sent:u-other", "cp:offer-1:sent:u-steward", "cp:offer-1:sent:u-other"]);
    expect(w.notices).toHaveLength(2);
    // Another offer is another key, and so is another steward.
    expect(new Set([offerSentKey("offer-1", "a"), offerSentKey("offer-2", "a"), offerSentKey("offer-1", "b")]).size).toBe(3);
  });

  it("a TEST campaign's notice says TEST first and carries the TEST key", async () => {
    const w = world({ offer: { test: true } });
    await crowdpoolOfferSentHandler(w.deps)(w.sent);
    expect(w.notices).toHaveLength(2);
    for (const n of w.notices) {
      expect(n.title).toBe("TEST: An offer was sent in The first hundred homes");
      expect(n.title.startsWith("TEST: ")).toBe(true);
      expect(n.words).toEqual({ key: "crowdpool.offerSentTest", params: { title: "The first hundred homes" } });
      expect(n.type).toBe(CROWDPOOL_NOTICE_KEYS["crowdpool.offerSentTest"].type);
    }
    expect(CROWDPOOL_NOTICE_MESSAGES["crowdpool.offerSentTest"].title.message).toBe("TEST: An offer was sent in {title}");
  });

  it("says nothing when the offer or its campaign is gone, or the act names another campaign", async () => {
    const gone = world({ offer: null });
    await crowdpoolOfferSentHandler(gone.deps)(gone.sent);
    expect(gone.asked).toEqual([]);
    const other = world();
    await crowdpoolOfferSentHandler(other.deps)({ ...other.sent, campaignId: "camp-2" });
    expect(other.asked).toEqual([]);
  });
});

describe("a steward the offer names is left out", () => {
  it("the steward who made it hears nothing; the others do", async () => {
    const w = world({ offer: { names: { userId: "u-steward", emailKey: null, holders: [] } } });
    await crowdpoolOfferSentHandler(w.deps)(w.sent);
    expect(w.notices.map((n) => n.userId)).toEqual(["u-other"]);
  });

  it("a steward named as a holder hears nothing, by account or by address in any spelling", async () => {
    const byAccount = world({ offer: { names: { userId: "u-maker", emailKey: null, holders: [{ userId: "u-maker" }, { userId: "u-other" }] } } });
    await crowdpoolOfferSentHandler(byAccount.deps)(byAccount.sent);
    expect(byAccount.notices.map((n) => n.userId)).toEqual(["u-steward"]);

    // The offer names an address; the steward's account holds the same person's address with a tag and other capitals.
    const byAddress = world({
      offer: { names: { userId: null, emailKey: PERSON.address, holders: [{ userId: null, emailKey: "sam@example.test" }] } },
      addresses: { "u-steward": "Sam+crowdpool@Example.test" },
    });
    await crowdpoolOfferSentHandler(byAddress.deps)(byAddress.sent);
    expect(byAddress.notices.map((n) => n.userId)).toEqual(["u-other"]);

    // And the maker's own address, when the steward sent it signed out.
    const byMakerAddress = world({ offer: { names: { userId: null, emailKey: "other@example.test", holders: [] } }, addresses: { "u-other": "other@example.test" } });
    await crowdpoolOfferSentHandler(byMakerAddress.deps)(byMakerAddress.sent);
    expect(byMakerAddress.notices.map((n) => n.userId)).toEqual(["u-steward"]);
  });

  it("is the rule the steward's routes refuse with: maker or holder, by account or by address", () => {
    const rec = { userId: "u-a", emailKey: "a@example.test", holders: [{ userId: "u-b", emailKey: null }, { userId: null, emailKey: "c@example.test" }] };
    expect(offerNamesPerson(rec, { id: "u-a", emailKey: null })).toBe(true);
    expect(offerNamesPerson(rec, { id: "u-b", emailKey: null })).toBe(true);
    expect(offerNamesPerson(rec, { id: "u-x", emailKey: "A+tag@Example.test" })).toBe(true);
    expect(offerNamesPerson(rec, { id: "u-x", emailKey: "c@example.test" })).toBe(true);
    expect(offerNamesPerson(rec, { id: "u-x", emailKey: "x@example.test" })).toBe(false);
    expect(offerNamesPerson(rec, { id: "u-x", emailKey: null })).toBe(false);
  });
});

describe("the person's Send never waits on the notice, and never fails with it", () => {
  it("the listener returns at once, before any steward is told", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const w = world();
    const stewards = w.deps.stewards;
    let work: Promise<void> | null = null;
    const listen = crowdpoolOfferSentListener({ ...w.deps, stewards: async () => (await held, stewards()), inBackground: (p) => (work = p) });
    await listen(w.sent);
    expect(w.notices).toEqual([]);
    release();
    await work;
    expect(w.notices).toHaveLength(2);
  });

  it("a spine that throws, a store that throws and a list of stewards that throws all end quietly: logged, never thrown", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const broken = world({ notifyFails: true });
      const cases: OfferSentDeps[] = [
        broken.deps,
        { ...world().deps, stewards: async () => Promise.reject(new Error("no holders read")) },
        { ...world().deps, store: { sentOffer: async () => Promise.reject(new Error("no database")), accountAddress: async () => null } },
      ];
      for (const deps of cases) {
        let work: Promise<void> | null = null;
        const listen = crowdpoolOfferSentListener({ ...deps, inBackground: (p) => (work = p) });
        await expect(listen({ kind: "offer-submitted", campaignId: "camp-1", offerId: "offer-1" })).resolves.toBeUndefined();
        await expect(work).resolves.toBeUndefined();
      }
      expect(broken.asked).toHaveLength(1);
      expect(said).toHaveBeenCalledTimes(3);
      expect(String(said.mock.calls[0][0])).toContain("the stewards could not be told of offer-submitted");
    } finally {
      said.mockRestore();
    }
  });

  it("through the crowdpool's own acts: the act that a person sent reaches the stewards, and telling it never throws", async () => {
    const w = world();
    const stop = listenForSentOffers({ store: { ...w.deps.store } as never, notify: w.deps.notify, stewards: w.deps.stewards });
    expect(stop).not.toBeNull();
    try {
      await emitCrowdpoolEvent({ kind: "offer-submitted", campaignId: "camp-1", offerId: "offer-1", statusToken: "a-status-token" });
      // The work follows in the background; one turn of the queue per await in it is enough here.
      for (let i = 0; i < 50 && w.notices.length < 2; i++) await new Promise((r) => setTimeout(r, 2));
      expect(w.notices.map((n) => n.userId)).toEqual(["u-steward", "u-other"]);
    } finally {
      stop?.();
    }
    // A store without the two reads tells nobody and listens to nothing.
    expect(listenForSentOffers({ store: {} as never, notify: w.deps.notify, stewards: w.deps.stewards })).toBeNull();
  });
});
