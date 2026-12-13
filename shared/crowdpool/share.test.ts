/**
 * The share document: what it carries, what it never carries, and that the server's own signer covers exactly the
 * bytes `signingBody` rebuilds. Controls in tasks.md (SPEC-C23 to C25).
 */
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { NAME_HIDDEN_MAX, buildShareDoc, nameVerdict, publishableName, readShareDoc, signingBody, withdrawnShareDoc, type CofounderEntry, type ShareInput } from "./share";
import { needFill, tallyOf, toTallyRow } from "./tally";
import { canonicalJson } from "../canonicalJson";
import { signDocument, verifyDocument } from "../../server/lib/villageExport";
import { EUR, cash, lotOffer, lotSettings, offer, role, settings, table } from "./__fixtures__/campaign";
import type { CampaignNeed, Offer } from "./model";

const full = () => role({ commitmentPct: 100 });
const DISCLAIMER = { text: "Crowdpooling is for people joining as co-founders. Anyone investing goes through the investor route.", investorUrl: "https://village.example/invest" };

function input(offers: Offer[], cofounders: CofounderEntry[], over: Partial<ShareInput> = {}): ShareInput {
  const s = over.settings ?? settings();
  const needs: CampaignNeed[] = [
    { id: "n-role", kind: "role", label: "Gardener", wanted: 2 },
    { id: "n-cash", kind: "cash", label: "Cash", wanted: EUR(900_000) },
  ];
  const tally = tallyOf(offers.map((o) => toTallyRow(o, s, table())));
  return {
    instanceId: "inst-1",
    village: { name: "Test Village", origin: "https://village.example/" },
    campaign: { id: "camp-1", slug: "founding", title: "Founding", summary: "Join us", status: "open" },
    settings: s,
    tally,
    needs,
    fills: needFill(needs, offers, s.publicBasis),
    cofounders,
    disclaimer: DISCLAIMER,
    generatedAt: "2027-01-01T00:00:00.000Z",
    ...over,
  };
}

const offers = [
  offer([role({ commitmentPct: 100, needId: "n-role" }), cash(70_000)], { id: "a", state: "confirmed" }),
  offer([full(), cash(30_000)], { id: "b", state: "confirmed" }),
];
const people: CofounderEntry[] = [
  { displayName: "Zed  Person", seatKind: "person", showName: true, confirmed: true },
  { displayName: "Ana", seatKind: "household", showName: true, confirmed: true },
  { displayName: "Hidden", seatKind: "person", showName: false, confirmed: true },
  { displayName: "Waiting", seatKind: "person", showName: true, confirmed: false },
  { displayName: "someone@mail.example", seatKind: "person", showName: true, confirmed: true },
];

describe("names only with the person's tick (R15) [SPEC-C23]", () => {
  const doc = buildShareDoc(input(offers, people));

  it("names the confirmed who ticked, in name order, and nobody else", () => {
    expect(doc.cofounders.named).toEqual([
      { displayName: "Ana", seatKind: "household" },
      { displayName: "Zed Person", seatKind: "person" },
    ]);
    expect(doc.cofounders.confirmed).toBe(2);
  });

  it("a named entry carries a name and a kind, never a role, a lot or an amount", () => {
    for (const n of doc.cofounders.named) expect(Object.keys(n).sort()).toEqual(["displayName", "seatKind"]);
  });
});

describe("totals, cash and needs in public [SPEC-C24]", () => {
  const doc = buildShareDoc(input(offers, people));

  it("below the floor no tier total appears", () => {
    expect(doc.tally.confirmed?.valueMinor).toBeNull();
    expect(doc.tally.confirmed?.cashMinor).toBeNull();
    expect(doc.tally.confirmed?.offers).toBe(2);
  });

  it("the cash per open seat is worked from the target alone below the floor", () => {
    // Two confirmed is below the floor, so the cash is worked from the target alone; the places still show.
    expect(doc.cashPerOpenPlace).toEqual({ perSeatMinor: Math.ceil(EUR(900_000) / 38), openPlaces: 38, basis: null });
  });

  it("a cash need never appears; other needs carry the hub's word", () => {
    expect(doc.needs.map((n) => n.id)).toEqual(["n-role"]);
    expect(doc.needs[0]).toMatchObject({ hubResource: "role", offered: 1, confirmed: 1, shortlisted: null, delivered: null });
  });

  it("carries the disclaimer and joins on the village's own origin (R16)", () => {
    expect(doc.disclaimer).toEqual(DISCLAIMER);
    expect(doc.joinUrl).toBe("https://village.example/crowdpool/founding?from=hub");
    expect(doc.terms.roleRequired).toBe(true);
  });

  it("by lots: categories and lots, taken lots, and each open lot's share", () => {
    const s = lotSettings();
    const lotOffers = [lotOffer([full()], "cat-c", "c1", { id: "x", state: "confirmed" })];
    const d = buildShareDoc(input(lotOffers, [], { settings: s }));
    expect(d.campaign.mode).toBe("lots");
    expect(d.terms.valuePerSeatMinor).toBeNull();
    expect(d.categories.find((c) => c.id === "cat-c")).toEqual({ id: "cat-c", label: "Category C", minimumMinor: EUR(250_000), lots: 1, offered: 1, shortlisted: null, confirmed: 1 });
    expect(d.lots.find((l) => l.id === "c1")).toMatchObject({ taken: "confirmed", cashShareMinor: null });
    expect(d.lots.find((l) => l.id === "a3")).toMatchObject({ taken: null, minimumMinor: EUR(60_000) });
    expect(d.targets).toEqual({ valueMinor: EUR(850_000), cashMinor: EUR(300_000), places: 8 });
  });
});

describe("the hub's reader refuses what breaks the rules [SPEC-C25]", () => {
  const doc = buildShareDoc(input(offers, people));

  it("accepts what the village builds, and the withdrawn form", () => {
    expect(readShareDoc(JSON.parse(JSON.stringify(doc)))).toMatchObject({ ok: true });
    expect(readShareDoc(withdrawnShareDoc({ instanceId: "inst-1", campaign: { id: "camp-1", slug: "founding" }, generatedAt: doc.generatedAt }))).toMatchObject({ ok: true });
  });

  it("refuses an amount beside a name", () => {
    const bad = JSON.parse(JSON.stringify(doc));
    bad.cofounders.named[0].cashMinor = 100;
    expect(readShareDoc(bad)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
  });

  it("refuses totals below the floor, a cash need, a join link off the village, a missing disclaimer, an unknown version", () => {
    const t = JSON.parse(JSON.stringify(doc));
    t.tally.confirmed.cashMinor = 100;
    expect(readShareDoc(t)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
    const n = JSON.parse(JSON.stringify(doc));
    n.needs.push({ id: "x", kind: "cash" });
    expect(readShareDoc(n)).toEqual({ ok: false, problem: "CASH_NEED_PRESENT" });
    const j = JSON.parse(JSON.stringify(doc));
    j.joinUrl = "https://elsewhere.example/crowdpool/founding";
    expect(readShareDoc(j)).toEqual({ ok: false, problem: "JOIN_OFF_ORIGIN" });
    const d = JSON.parse(JSON.stringify(doc));
    d.disclaimer.text = " ";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
    expect(readShareDoc({ ...doc, v: 2 })).toEqual({ ok: false, problem: "UNKNOWN_VERSION" });
  });
});

describe("signing with the village's own signer", () => {
  it("signingBody is the exact text the server's signer covers, and the signature verifies", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const key = {
      kid: "k1",
      publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
      privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      createdAt: "2027-01-01T00:00:00.000Z",
    };
    const doc = buildShareDoc(input(offers, people));
    const signed = signDocument(doc as unknown as Record<string, unknown>, key, "2027-01-01T00:00:01.000Z");
    expect(verifyDocument(signed, key.publicKeyPem)).toBe(true);
    expect(signingBody(signed)).toBe(canonicalJson({ ...doc, signedAt: "2027-01-01T00:00:01.000Z" }));
    const tampered = { ...signed, targets: { ...(signed.targets as Record<string, unknown>), cashMinor: 1 } };
    expect(verifyDocument(tampered, key.publicKeyPem)).toBe(false);
  });
});

describe("the document carries only the public tallies (R29 item 7) and no draft lot (R23) [SPEC-C38]", () => {
  const s = lotSettings();
  s.lots = s.lots.map((l) => (l.id === "d2" ? { ...l, confirmed: false } : l));
  const held = [lotOffer([full()], "cat-a", "a1", { id: "x", state: "shortlisted" })];
  const doc = buildShareDoc(input(held, [], { settings: s }));

  it("shortlisted and delivered read null, and a lot held only on the shortlist shows open", () => {
    expect(doc.tally.shortlisted).toBeNull();
    expect(doc.tally.delivered).toBeNull();
    expect(doc.tally.offered?.offers).toBe(1);
    expect(doc.lots.find((l) => l.id === "a1")?.taken).toBeNull();
  });

  it("a draft lot never appears, nor counts in its category", () => {
    expect(doc.lots.map((l) => l.id)).not.toContain("d2");
    expect(doc.categories.find((c) => c.id === "cat-d")?.lots).toBe(1);
  });

  it("the hub's reader accepts a tally kept in admin", () => {
    expect(readShareDoc(JSON.parse(JSON.stringify(doc)))).toMatchObject({ ok: true });
  });
});

describe("the reader trusts only itself (K11, K12, R45) [SPEC-C71, C73 to C75]", () => {
  const doc = buildShareDoc(input(offers, people));
  const copy = () => JSON.parse(JSON.stringify(doc));

  it("holds its own floor of 3, whatever floor the document claims", () => {
    for (const claimed of [1, 0, -5, "x", null]) {
      const t = copy();
      t.tally.floor = claimed;
      t.tally.confirmed = { offers: 2, places: 2, placesByCategory: {}, valueMinor: 0, cashMinor: 0 };
      expect(readShareDoc(t)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
    }
  });

  it("takes exact public money (R45), and refuses money that is no whole count", () => {
    const t = copy();
    t.tally.offered = { offers: 5, places: 5, placesByCategory: {}, valueMinor: EUR(20_000) + 1, cashMinor: EUR(15_000) + 37 };
    expect(readShareDoc(t)).toMatchObject({ ok: true });
    for (const bad of [-1, 1.5, "100"]) {
      t.tally.offered.cashMinor = bad;
      expect(readShareDoc(t)).toEqual({ ok: false, problem: "MISSING_FIELD" });
    }
    const n = copy();
    delete n.campaign.currency;
    expect(readShareDoc(n)).toEqual({ ok: false, problem: "MISSING_FIELD" });
  });

  it("a disclaimer of characters nobody can see is no disclaimer", () => {
    const d = copy();
    d.disclaimer.text = "\u200B\u200C\u200D\uFEFF \t\u00A0";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
  });

  it("re-runs the name rule on every named entry", () => {
    for (const bad of ["someone@mail.example", "call 5551234567", "  ", "Zed  Person"]) {
      const d = copy();
      d.cofounders.named[0].displayName = bad;
      expect(readShareDoc(d)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
  });

  it("the waiting count travels only with a public shortlist", () => {
    const d = copy();
    expect(d.tally.shortlisted).toBeNull();
    d.tally.waitingOnPerson = 2;
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "TOTAL_BELOW_FLOOR" });
  });
});

describe("a name nobody can see is no name, on both sides (HUB, v1.2.3) [SPEC-C101]", () => {
  it("the village never publishes it, and the reader refuses it", () => {
    for (const invisible of ["\u200B", "\u200B\u200C\u200D", "\uFEFF \u200B", "\u2800\u2800"]) expect(publishableName(invisible)).toBeNull();
    // Since v1.2.7 a zero-width space inside a visible name is a hidden character, refused (a look-alike risk).
    expect(publishableName("A\u200Bna")).toBeNull();
    const d = JSON.parse(JSON.stringify(buildShareDoc(input(offers, people))));
    d.cofounders.named[0].displayName = "\u200B\u200C";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
  });
});

describe("no control character reaches the public page (ADV on v1.2.3) [SPEC-C131]", () => {
  it("a name loses its control characters, and one made only of them is no name", () => {
    expect(publishableName("\u0001\u0002")).toBeNull();
    expect(publishableName("A\u0007na")).toBe("Ana");
    const d = JSON.parse(JSON.stringify(buildShareDoc(input(offers, people))));
    d.cofounders.named[0].displayName = "A\u0007na";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
  });

  it("a disclaimer of control characters is no disclaimer", () => {
    const d = JSON.parse(JSON.stringify(buildShareDoc(input(offers, people))));
    d.disclaimer.text = "\u0001\u0007";
    expect(readShareDoc(d)).toEqual({ ok: false, problem: "NO_DISCLAIMER" });
  });
});

describe("the name rule holds in every script (ADV on v1.2.4) [SPEC-C130]", () => {
  it("refuses a long number however it is written", () => {
    for (const raw of [
      "Ana \uFF18\uFF18\uFF18\uFF15\uFF15\uFF15\uFF11\uFF12\uFF13\uFF14",
      "Ana 888\u200B555\u200B1234",
      "Ana 888\u2060555\u00AD1234",
      "Ana \u0668\u0668\u0668\u0665\u0665\u0665\u0661\u0662\u0663\u0664",
      "Ana 888 555 1234",
      "Ana (888) 555-1234",
    ]) expect(publishableName(raw)).toBeNull();
    expect(publishableName("Ana 12")).toBe("Ana 12");
  });

  it("refuses an address with a full-width or small @", () => {
    expect(publishableName("ana\uFF20mail.com")).toBeNull();
    expect(publishableName("ana\uFE6Bmail.com")).toBeNull();
  });

  it("publishes no bidi override, and full-width letters as typed", () => {
    expect(publishableName("A\u202Ena")).toBe("Ana");
    expect(publishableName("\uFF3Aed")).toBe("\uFF3Aed");
  });

  it("the reader refuses what the rule would change", () => {
    for (const bad of ["Ana 888\u200B555\u200B1234", "A\u202Ena", "ana\uFF20mail.com"]) {
      const d = JSON.parse(JSON.stringify(buildShareDoc(input(offers, people))));
      d.cofounders.named[0].displayName = bad;
      expect(readShareDoc(d)).toEqual({ ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" });
    }
  });
});

describe("the name rule tests a stripped copy and publishes the person's own text (ADV on v1.2.5) [SPEC-C135 to C141]", () => {
  it("is idempotent, so the hub never refuses a name the village built: 20,000 random names", () => {
    const pool = [
      "a", "Z", "\u00E9", "e\u0301", "\u0301", "\u200D", "\u200C", "\u200B", "\u2060", "\u00AD", "\u202E", "\u2066", "\u0007",
      "\uFE0F", "\u{1F469}", "\u{1F1E8}", "\u{1F1F7}", "\u0DC1", "\u0DCA", "\u0DBB", "\u0DD3", "\u0D28", "\u0D4D", "\u0645",
      "\u06CC", " ", "\t", "1", "\u0663", "\uFF18", "-", "\u2013", ".", "\u00B7", ",", "'", "_", ":", "@", "\uFF20", "\u3164",
      "\uFF3A", "\u0130", "\u00DF", "\uFB01", "\u2800",
    ];
    let seed = 20_261_212;
    const next = () => (seed = (seed * 48_271) % 2_147_483_647);
    let broken = 0;
    let first = "";
    for (let i = 0; i < 20_000; i += 1) {
      const length = 1 + (next() % 24);
      let raw = "";
      for (let j = 0; j < length; j += 1) raw += pool[next() % pool.length];
      const once = publishableName(raw);
      if (once === null) continue;
      const bad = publishableName(once) !== once || /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/.test(once);
      if (bad) {
        broken += 1;
        if (first === "") first = JSON.stringify(raw);
      }
    }
    expect(broken, `first: ${first}`).toBe(0);
    // ADV's own case, a joiner before a combining accent: since K28 a ZWJ after a Latin letter is refused outright.
    expect(publishableName("Rene\u200D\u0301 Ruiz")).toBeNull();
    expect(publishableName("Rene\u0301 Ruiz")).toBe("Ren\u00E9 Ruiz");
  });

  it("keeps the joiners, emoji, flags and variation selectors that real names carry", () => {
    for (const name of [
      "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645",
      "\u0DC1\u0DCA\u200D\u0DBB\u0DD3 Lanka",
      "\u0D28\u0D4D\u200D",
      "Ana \u{1F469}\u200D\u{1F469}\u200D\u{1F467}",
      "Ana \u{1F1E8}\u{1F1F7}",
      "Ana \u2764\uFE0F",
    ]) expect(publishableName(name)).toBe(name);
    // Since K28 (e) a decomposed accent publishes composed (NFC), which reads the same.
    expect(publishableName("Rene\u0301 Ruiz")).toBe("Ren\u00E9 Ruiz");
  });

  it("refuses six digits with anything but letters between them, dates included", () => {
    for (const raw of [
      "Ana 411\u2013111", "Ana 411\u2014111", "Ana 411\u2010111", "Ana 411\u2212111", "Ana 411\u00B7111",
      "Ana 411,111", "Ana 411'111", "Ana 411_111", "Ana 41:11:11", "Pia (1990-2024)",
      "Ana 888\u3164555\u31641234",
    ]) expect(publishableName(raw)).toBeNull();
    expect(publishableName("Ana 12 Calle 3456")).toBe("Ana 12 Calle 3456");
  });

  it("an @ in any form is refused, though the published text keeps the person's own characters", () => {
    expect(publishableName("ana\uFF20mail.com")).toBeNull();
    expect(publishableName("ana\uFE6Bmail.com")).toBeNull();
  });

  it("cuts at the length limit on a grapheme boundary, never half an emoji", () => {
    const family = "\u{1F469}\u200D\u{1F469}\u200D\u{1F467}";
    expect(publishableName("a".repeat(59) + family)).toBe("a".repeat(59));
    expect(publishableName("a".repeat(58) + "\u{1F1E8}\u{1F1F7}")).toBe("a".repeat(58));
    const cut = publishableName("b".repeat(55) + family + "c")!;
    expect(cut).toBe("b".repeat(55));
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cut)).toBe(false);
    expect(publishableName(cut)).toBe(cut);
  });

  it("strips controls and bidi controls from what is published", () => {
    expect(publishableName("A\u0007na")).toBe("Ana");
    expect(publishableName("A\u202Ena \u2066Ruiz\u2069")).toBe("Ana Ruiz");
  });
});

describe("a name carries no text a viewer cannot see (ADV on v1.2.6) [SPEC-C142 to C144]", () => {
  const tags = (text: string) => Array.from(text, (c) => String.fromCodePoint(0xe0000 + c.codePointAt(0)!)).join("");

  it("refuses ADV's case: an address in tag characters after a visible name", () => {
    expect(publishableName("Pia One" + tags("pia@mail.example"))).toBeNull();
    expect(publishableName("Pia One" + tags("4111 1111"))).toBeNull();
  });

  it("refuses a payload in variation selectors, a run of joiners, and any other invisible character", () => {
    expect(publishableName("Pia \u{1F600}\uFE00\uFE01\uFE02")).toBeNull();
    expect(publishableName("Pia \u{1F600}\uFE0F\uFE0F")).toBeNull();
    expect(publishableName("Pia One\u200D\u200C\u200D\u200C")).toBeNull();
    for (const hidden of ["\u200B", "\u2060", "\u00AD", "\u180E", "\u{E0100}", "\u3164"]) expect(publishableName(`Pi${hidden}a One`)).toBeNull();
    // A BOM is whitespace to the rule, so it becomes an ordinary, visible space: nothing hidden is published.
    expect(publishableName("Pi\uFEFFa One")).toBe("Pi a One");
  });

  it("keeps what real text needs: joiners after a letter, one emoji selector, a subdivision flag", () => {
    for (const name of [
      "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645",
      "\u0D28\u0D4D\u200D",
      "Ana \u{1F469}\u200D\u{1F469}\u200D\u{1F467}",
      "Ana \u2764\uFE0F",
      "Ana \u{1F3F3}\uFE0F\u200D\u{1F308}",
      "Ana #\uFE0F\u20E3",
      "Ana \u{1F3F4}" + tags("gbeng") + "\u{E007F}",
      "Ana \u{1F3F4}" + tags("gbsct") + "\u{E007F}",
    ]) expect(publishableName(name)).toBe(name);
  });

  it("a flag's tags are a subdivision code, never a payload", () => {
    expect(publishableName("Ana \u{1F3F4}" + tags("4111111111") + "\u{E007F}")).toBeNull();
    expect(publishableName("Ana \u{1F3F4}" + tags("gbeng"))).toBeNull();
  });

  it("refuses every hidden payload: 10,000 random names with tags, selectors, joiner runs or other invisibles", () => {
    const bases = ["Pia One", "Ana", "\u0645\u06CC", "Rene\u0301", "\u{1F600}", "\u0DC1\u0DCA", "Zo\u00EB B"];
    const hiddenPool = [
      ...Array.from({ length: 95 }, (_, k) => String.fromCodePoint(0xe0020 + k)),
      ...Array.from({ length: 16 }, (_, k) => String.fromCodePoint(0xfe00 + k)),
      "\u{E0100}", "\u{E01EF}", "\u200B", "\u2060", "\u00AD", "\u180E", "\u3164", "\u034F", "\u{1BCA0}",
    ];
    let seed = 1_212_027;
    const next = () => (seed = (seed * 48_271) % 2_147_483_647);
    let leaked = 0;
    let first = "";
    for (let i = 0; i < 10_000; i += 1) {
      const base = bases[next() % bases.length]!;
      const kind = next() % 3;
      let payload = "";
      if (kind === 0) for (let j = 0, n = 2 + (next() % 18); j < n; j += 1) payload += hiddenPool[next() % hiddenPool.length];
      else if (kind === 1) for (let j = 0, n = 2 + (next() % 18); j < n; j += 1) payload += next() % 2 === 0 ? "\u200D" : "\u200C";
      else payload = hiddenPool[next() % hiddenPool.length]! + hiddenPool[next() % hiddenPool.length]!;
      const at = next() % 2 === 0 ? base.length : 1;
      const raw = base.slice(0, at) + payload + base.slice(at);
      if (publishableName(raw) !== null) {
        leaked += 1;
        if (first === "") first = JSON.stringify(raw);
      }
    }
    expect(leaked, `first: ${first}`).toBe(0);
  });
});

describe("every invisible character a name keeps changes what the reader sees, and they are capped (K28) [SPEC-C148 to C154]", () => {
  const tags = (text: string) => Array.from(text, (c) => String.fromCodePoint(0xe0000 + c.codePointAt(0)!)).join("");
  const flag = (code: string) => "\u{1F3F4}" + tags(code) + "\u{E007F}";
  const hiddenCount = (text: string) => (text.match(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu) ?? []).length;

  it("closes ADV's three channels on v1.2.7", () => {
    // Joiner bits after Latin letters.
    expect(publishableName("P\u200Ci\u200Da\u200C O\u200Dne")).toBeNull();
    expect(publishableName("Pia\u200C One")).toBeNull();
    expect(publishableName("P\u200Cia One")).toBeNull();
    // Selector choices across emoji: FE0F after an emoji-default face, and too many FE0E.
    expect(publishableName("Pia \u{1F600}\uFE0F")).toBeNull();
    expect(publishableName("Pia " + "\u{1F600}\uFE0E".repeat(9))).toBeNull();
    // Shape-valid flags holding digits or another code.
    expect(publishableName("Pia " + flag("gb123"))).toBeNull();
    expect(publishableName("Pia " + flag("gbabc"))).toBeNull();
  });

  it("a ZWNJ only between letters of a joining script or after a virama, a ZWJ only after a virama or inside an emoji sequence", () => {
    for (const kept of [
      "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645",
      "\u0915\u094D\u200C\u0937",
      "\u0DC1\u0DCA\u200D\u0DBB\u0DD3",
      "\u0D28\u0D4D\u200D",
      "Ana \u{1F469}\u200D\u{1F469}\u200D\u{1F467}",
      "Ana \u{1F469}\u{1F3FD}\u200D\u{1F4BB}",
    ]) expect(publishableName(kept)).toBe(kept);
    // A ZWJ in Arabic script, and a ZWNJ at a word's edge, change nothing a reader sees.
    expect(publishableName("\u0628\u200D\u0628")).toBeNull();
    expect(publishableName("\u0645\u06CC\u200C Ana")).toBeNull();
  });

  it("FE0F only after a text-default emoji, FE0E only after an emoji-default one", () => {
    for (const kept of ["Ana \u2764\uFE0F", "Ana #\uFE0F\u20E3", "Ana \u{1F600}\uFE0E", "Ana \u{1F3F3}\uFE0F\u200D\u{1F308}"]) expect(publishableName(kept)).toBe(kept);
    expect(publishableName("Ana \u2764\uFE0E")).toBeNull();
    expect(publishableName("Ana \u{1F600}\uFE0F")).toBeNull();
  });

  it("only the flags of England, Scotland and Wales keep their tags", () => {
    for (const code of ["gbeng", "gbsct", "gbwls"]) expect(publishableName("Ana " + flag(code))).toBe("Ana " + flag(code));
    for (const code of ["gbnir", "usca", "gbeng0"]) expect(publishableName("Ana " + flag(code))).toBeNull();
  });

  it("caps the invisible code points at 8 in all", () => {
    expect(NAME_HIDDEN_MAX).toBe(8);
    expect(publishableName("Ana " + "\u{1F600}\uFE0E".repeat(8))).not.toBeNull();
    expect(publishableName("Ana " + flag("gbsct") + " \u{1F469}\u200D\u{1F469}\u200D\u{1F467}")).not.toBeNull();
    expect(publishableName("Ana " + flag("gbeng") + flag("gbsct"))).toBeNull();
  });

  it("no publishable name carries more than 8 invisible code points: 10,000 random names of kept marks", () => {
    const pieces = [
      "Ana", " ", "\u0645\u06CC\u200C\u062E", "\u0915\u094D\u200C\u0937", "\u0DC1\u0DCA\u200D\u0DBB", "\u2764\uFE0F",
      "\u{1F600}\uFE0E", "\u{1F469}\u200D\u{1F467}", flag("gbeng"), flag("gbwls"), "#\uFE0F\u20E3", "\u{1F3F3}\uFE0F\u200D\u{1F308}",
    ];
    let seed = 1_212_028;
    const next = () => (seed = (seed * 48_271) % 2_147_483_647);
    let over = 0;
    let published = 0;
    let first = "";
    for (let i = 0; i < 10_000; i += 1) {
      let raw = "";
      for (let j = 0, n = 1 + (next() % 8); j < n; j += 1) raw += (j === 0 ? "" : " ") + pieces[next() % pieces.length];
      const once = publishableName(raw);
      if (once === null) continue;
      published += 1;
      if (hiddenCount(once) > NAME_HIDDEN_MAX || publishableName(once) !== once) {
        over += 1;
        if (first === "") first = JSON.stringify(raw);
      }
    }
    expect(over, `first: ${first}`).toBe(0);
    expect(published).toBeGreaterThan(1_000);
  });

  it("says why a name is refused, so the page can tell a pasted character from a phone number", () => {
    expect(nameVerdict("Pi\u200Ba")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
    expect(nameVerdict("Ana 888 555 1234")).toEqual({ ok: false, reason: "CONTACT_DETAIL" });
    expect(nameVerdict("ana@mail.example")).toEqual({ ok: false, reason: "CONTACT_DETAIL" });
    expect(nameVerdict("   ")).toEqual({ ok: false, reason: "EMPTY" });
    expect(nameVerdict("\u2800\u2800")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
    expect(nameVerdict("Ana Ruiz")).toEqual({ ok: true, name: "Ana Ruiz" });
  });

  it("Traditional Mongolian, which needs its free variation selectors, stays refused (K28)", () => {
    expect(nameVerdict("\u182E\u180B\u1823\u1829")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
  });
});

describe("one script per word and the published text in NFC (K28 (e), (f)) [SPEC-C155 to C163]", () => {
  it("publishes composed accents, and stays the same on a second pass", () => {
    const once = publishableName("Rene\u0301 Ruiz")!;
    expect(once).toBe("Ren\u00E9 Ruiz");
    expect(publishableName(once)).toBe(once);
  });

  it("refuses a word that mixes scripts, with the reason", () => {
    expect(nameVerdict("\u0418van")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("p\u0430ypal Ruiz")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
  });

  it("keeps Japanese, Chinese and Korean names, Han with Latin, and words in different scripts", () => {
    for (const name of [
      "\u6797\u3055\u3084\u304B",
      "\u9234\u6728\u30A2\u30AD\u30E9",
      "\uAE40\uBBFC\uC900",
      "\u674E\u5C0F\u9F8DBruce",
      "Ivan \u0418\u0432\u0430\u043D\u043E\u0432",
    ]) expect(publishableName(name)).toBe(name);
  });

  it("refuses styled look-alike letters and letters that stand in for another", () => {
    expect(nameVerdict("\u212Fmma")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("\u2132red")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("\u{1D5BA}na")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("Vi\u217C")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
  });

  it("strips before NFC: a mark or control between a letter and its accent never leaves the name unstable", () => {
    for (const raw of ["Rene\u200E\u0301 Ruiz", "Rene\u0007\u0301 Ruiz"]) {
      const once = publishableName(raw)!;
      expect(once).toBe("Ren\u00E9 Ruiz");
      expect(publishableName(once)).toBe(once);
    }
  });

  it("refuses a look-alike from any other script inside a Latin word", () => {
    for (const raw of ["L\u0585la", "\u13AAna", "\uA4EEna", "\u2C81na", "\u2113ola", "\u{1D5C8}la"]) {
      expect(nameVerdict(raw)).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    }
  });

  it("keeps the real names K28 names", () => {
    for (const name of ["\u5C71\u7530\u3086\u3046\u5B50", "Ka\u02BBiulani"]) expect(publishableName(name)).toBe(name);
  });

  it("modifier letters, full-width and half-width forms stand", () => {
    for (const name of ["\u02BBOla", "\u041C\u0430\u0440\u02BC\u044F\u043D\u0430", "B\u02B0ima", "\uFF3Aed", "\uFF71\uFF72"]) {
      expect(publishableName(name)).toBe(name);
    }
  });
});

describe("blanks count as hidden, dashes split words, a second script is bounded, same-script ligatures stand (K28 (g) to (i)) [SPEC-C166 to C176]", () => {
  it("refuses characters that draw nothing: ADV's Braille-blank groups, the half fill space, the null notehead", () => {
    expect(nameVerdict("Pia One \u2800 \u2800\u2800 \u2800")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
    expect(nameVerdict("Pia\u303F One")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
    expect(nameVerdict("Pia \u{1D159}One")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
    expect(nameVerdict("Pia\u3164One")).toEqual({ ok: false, reason: "HIDDEN_CHARACTER" });
  });

  it("splits words at spaces and any dash, never at a dot", () => {
    expect(publishableName("Anna-\u041C\u0430\u0440\u0438\u044F Ivanova")).toBe("Anna-\u041C\u0430\u0440\u0438\u044F Ivanova");
    expect(publishableName("Anna\u2013\u041C\u0430\u0440\u0438\u044F")).toBe("Anna\u2013\u041C\u0430\u0440\u0438\u044F");
    expect(publishableName("A.B.C.E.H.K.M.O.P.T.X")).toBe("A.B.C.E.H.K.M.O.P.T.X");
    expect(nameVerdict("A.B.C.\u0415.H.K")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("Dr.\u0418\u0432\u0430\u043D")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("Ann.\u0418\u0432\u0430\u043D")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
  });

  it("allows at most 4 words outside the most-used script, each of 3 letters or more", () => {
    const latin = "Ana Bea Cid Dan Eva Fay";
    const cyrillic = ["\u0418\u0432\u0430\u043D", "\u041F\u0451\u0442\u0440", "\u041E\u043B\u0435\u0433", "\u041D\u0438\u043D\u0430", "\u0412\u0435\u0440\u0430"];
    expect(publishableName(`${latin} ${cyrillic.slice(0, 4).join(" ")}`)).not.toBeNull();
    expect(nameVerdict(`${latin} ${cyrillic.join(" ")}`)).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    // Spaced initials cannot swap alphabets one bit at a time: Cyrillic, Greek or Cherokee twins of A, B, C.
    expect(nameVerdict("A \u0412 C \u0415 H K")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("A \u0392 C D")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("A \u13AA B \u13DF")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
  });

  it("pins the names K28 (h) keeps: the 3-letter minimum only pairs look-alike scripts, and a tie never lets order decide", () => {
    for (const name of [
      "Jenny \u738B",
      "Wang \u5C0F\u660E",
      "Kim \uBBFC\uC900",
      "Dan \u05D3\u05DF",
      "Ali \u0639\u0644\u064A",
      "Anna-\u041C\u0430\u0440\u0438\u044F Ivanova",
      "Pia \u041C\u0430\u0440\u0438\u044F",
    ]) expect(publishableName(name)).toBe(name);
    expect(publishableName("Li \u5C0F\u660E")).toBe("Li \u5C0F\u660E");
    expect(nameVerdict("\u0392 Pia")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("Pia \u0392")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("\u0392 A")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    expect(nameVerdict("A \u0392")).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
  });

  it("counts a Japanese, Chinese or Korean name as one script", () => {
    expect(publishableName("\u6797 \u3055")).toBe("\u6797 \u3055");
    const tenWords = "\u5C71 \u7530 \u6797 \u674E \u738B \u3055 \u3084 \u304B \u3086 \u3053";
    expect(publishableName(tenWords)).toBe(tenWords);
    expect(publishableName("\u5C71\u7530 \u3086\u3046\u5B50")).toBe("\u5C71\u7530 \u3086\u3046\u5B50");
  });

  it("lets a letter spelled as several letters of its own script stand", () => {
    for (const name of ["\u0132sselmeer", "\u01C5ana", "\u0149ame", "\uFB13\u0561", "\uFDF2", "\u0644\uFEFB"]) expect(publishableName(name)).toBe(name);
  });

  it("refuses the Latin presentation ligatures, letter numbers, and single-letter look-alikes", () => {
    for (const raw of ["Gra\uFB01ti", "Ra\uFB00a", "\u216B Ana", "\uFE8D\u0644", "\u3131\uAE40", "\uFDFA"]) {
      expect(nameVerdict(raw)).toEqual({ ok: false, reason: "MIXED_SCRIPT" });
    }
  });
});

