/**
 * The crowdpool rehearsal's own self-test: the pack reader, the lot CSV it writes, the settings corrections it
 * says out loud, and the guards that keep the stand-up and the walk off anything real.
 *
 *   node --test scripts/rehearsal/crowdpool.test.mjs
 *
 * With CROWDPOOL_PACK set to a real pack folder it also reads that pack and checks it whole (the pack lives in the
 * maintainers' private operations repository, so CI never has one and those tests skip by name).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  bandedRoles,
  campaignSettings,
  commitmentToReach,
  csvObjects,
  derivedValueTargetMinor,
  emailOf,
  fillerPeople,
  lotCounts,
  lotCsv,
  LOT_CSV_COLUMNS,
  lotProblems,
  parseCsv,
  PEOPLE,
  readPack,
  roleValueMinorEstimate,
  villageClock,
  cashVoiceMinorExpected,
  pickWaitCategory,
  lotMinimumMinor,
  normaliseLots,
  LOT_CSV_DESCRIPTION,
  categoryDescriptions,
  describedAsPack,
  lotMinimumsAsPack,
} from "./crowdpool-pack.mjs";
import { saveModelOnScratch, splitSchemaUrl } from "./valuation-model.mjs";
import { assertRehearsalTarget, CROWDPOOL_SCHEMA_PREFIX, libraryPlan, lotsConfirmedOf, lotsHeld, lotsOf } from "./crowdpool-village.mjs";

const SETTINGS = {
  village: { timezone: "America/Costa_Rica" },
  campaign: {
    mode: "lots",
    currency: "USD",
    maxYears: 7,
    minRoleYears: 1,
    targets: { valueMinor: null, cashMinor: 500000, seats: 0 },
    acceptFloors: { valueMinor: null, cashMinor: null },
    confirmWindowDays: 14,
    publicBasis: "shortlisted",
    completionTieBreak: true,
    publicFloor: 3,
    tokensPerUnit: 1,
    categories: [
      { id: "small", label: "Small lots", minimumMinor: 20000000 },
      { id: "big", label: "Big lots", minimumMinor: 50000000 },
    ],
  },
  moneyDials: { "crowdpool.cash_tokens_on": true, "voice.cash_pct": 10, tokensPerDollarOfValue: 1 },
  lotAssignment: "first_come_first_served",
  publicTallies: { offered: "public", confirmed: "public", shortlisted: "admin_only", delivered: "admin_only" },
};

const LOTS = `category_id,category_label,category_minimum_usd,lot_id,lot_label,lot_minimum_usd,place_ref,sort,note
small,Small lots,200000,lot-1,"Small, one",,,1,"a note, with a comma"
small,Small lots,200000,lot-2,Small two,250000,,2,
big,Big lots,500000,lot-3,"Big ""three""",,,3,
`;

function packDir(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-pack-"));
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), body);
  return dir;
}

test("CSV: quoted fields, doubled quotes and CRLF all read back", () => {
  const rows = parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n\r\nlast,\n');
  assert.deepEqual(rows, [["a", "b"], ["x, y", 'he said "hi"'], ["last", ""]]);
});

test("the lot CSV is written in the contract's pinned columns and survives a round trip", () => {
  const lots = csvObjects(LOTS);
  const text = lotCsv(lots);
  const back = csvObjects(text);
  assert.deepEqual(Object.keys(back[0]), LOT_CSV_COLUMNS);
  assert.deepEqual(
    back.map((r) => [r.lot, r.category, r.category_minimum, r.lot_minimum]),
    [
      ["Small, one", "Small lots", "200000", ""],
      ["Small two", "Small lots", "200000", "250000"],
      ['Big "three"', "Big lots", "500000", ""],
    ],
  );
  for (const r of back) for (const f of ["category_minimum", "lot_minimum"]) assert.match(r[f], /^\d*$/, `${f} is whole digits with no thousands separator (the contract refuses one)`);
});

test("a pack in the contract's pinned lot columns reads the same as the first draft's", () => {
  const pinned = "lot,category,category_minimum,lot_minimum,place_ref\n\"Small, one\",Small lots,200000,,\nSmall two,Small lots,200000,250000,\n\"Big \"\"three\"\"\",Big lots,500000,,\n";
  const a = readPack(packDir({ "settings.json": JSON.stringify(SETTINGS), "lots.csv": pinned, "roles.csv": "role_id\n" }));
  const b = readPack(packDir({ "settings.json": JSON.stringify(SETTINGS), "lots.csv": LOTS, "roles.csv": "role_id\n" }));
  assert.deepEqual(a.problems, []);
  assert.deepEqual(lotCounts(a), lotCounts(b));
  assert.equal(derivedValueTargetMinor(a), derivedValueTargetMinor(b));
  assert.deepEqual(a.lots.map((l) => l.category_id), ["small", "small", "big"], "categories matched to settings by label");
  assert.equal(a.lots[0].lot_id, "small-one");
  assert.equal(lotCsv(a.lots), lotCsv(b.lots), "the same CSV goes to the import either way");
});

test("a pack with a stray category, a twice-used id or a disagreeing minimum is refused line by line", () => {
  const lots = csvObjects(`${LOTS}nope,Nope,1,lot-1,Small two,,,4,\nbig,Big lots,400000,lot-9,Nine,,,5,\n`);
  const problems = lotProblems(lots, SETTINGS);
  assert.ok(problems.some((p) => /line 5: lot_id lot-1 twice/.test(p)), problems.join("\n"));
  assert.ok(problems.some((p) => /line 5: lot_label Small two twice/.test(p)));
  assert.ok(problems.some((p) => /line 5: category nope is not in settings.json/.test(p)));
  assert.ok(problems.some((p) => /line 6: category minimum 400000 differs/.test(p)));
});

test("settings: later rulings correct the pack, and every correction is said", () => {
  const dir = packDir({ "settings.json": JSON.stringify(SETTINGS), "lots.csv": LOTS, "roles.csv": "role_id,role_name\n" });
  const pack = readPack(dir);
  assert.deepEqual(pack.problems, []);
  const { settings, dials, provisional } = campaignSettings(pack, { closesOn: "2027-03-01", approvals: { recordedBy: "s", recordedAt: "2026-12-12T00:00:00Z", note: "rehearsal" } });
  assert.equal(settings.publicBasis, "confirmed", "R30: the public basis reads confirmed");
  assert.deepEqual(settings.publicTallies, { offered: true, shortlisted: false, confirmed: true, delivered: false }, "R29 item 7");
  assert.equal(settings.lotAssignment, "first-come", "R27, R29 item 2, in the contract's own word");
  assert.equal(settings.cashVoicePct, 10, "R36, the contract's cashVoicePct");
  assert.equal(settings.maxYears, 7, "R20");
  assert.equal(settings.confirmWindowDays, 14, "R12");
  assert.equal(settings.minCashPerPlaceMinor, 0, "R2");
  assert.deepEqual(settings.lots, [], "lots come in through the import, as drafts (R23)");
  assert.equal(dials.cashTokensOn, true, "R35: on for the rehearsal village");
  assert.equal(dials.cashVoicePct, 10, "R36");
  for (const f of ["publicBasis", "closesOn", "approvals"]) assert.ok(provisional.some((p) => p.field === f), `${f} is said`);
  assert.equal(campaignSettings(pack, { legalSwitchOn: false }).dials.cashTokensOn, false, "the OFF village");
});

test("a pack without the money dials by their real keys is refused, never guessed (R35, R36)", () => {
  const lots = LOTS;
  const without = { ...SETTINGS, moneyDials: { "crowdpool.cash_tokens_on": true, "crowdpool.cash_voice_pct (PROVISIONAL key name)": 10 } };
  const a = readPack(packDir({ "settings.json": JSON.stringify(without), "lots.csv": lots, "roles.csv": "role_id\n" }));
  assert.ok(a.problems.some((p) => /voice\.cash_pct/.test(p)), a.problems.join("\n"));
  const badSwitch = { ...SETTINGS, moneyDials: { "crowdpool.cash_tokens_on": "yes", "voice.cash_pct": 10 } };
  const b = readPack(packDir({ "settings.json": JSON.stringify(badSwitch), "lots.csv": lots, "roles.csv": "role_id\n" }));
  assert.ok(b.problems.some((p) => /crowdpool\.cash_tokens_on/.test(p)), b.problems.join("\n"));
  const outOfRange = { ...SETTINGS, moneyDials: { "crowdpool.cash_tokens_on": true, "voice.cash_pct": 140 } };
  const c = readPack(packDir({ "settings.json": JSON.stringify(outOfRange), "lots.csv": lots, "roles.csv": "role_id\n" }));
  assert.ok(c.problems.some((p) => /between 0 and 100/.test(p)));
});

test("the derived value target is the sum of the lots' minimums, a lot's own minimum first (Q12, R9)", () => {
  const dir = packDir({ "settings.json": JSON.stringify(SETTINGS), "lots.csv": LOTS, "roles.csv": "role_id\n" });
  const pack = readPack(dir);
  assert.equal(derivedValueTargetMinor(pack), (200000 + 250000 + 500000) * 100);
  assert.deepEqual(lotCounts(pack), { small: 2, big: 1 });
});

test("a role's value: a third less from 3 years to 2, and the commitment that reaches a minimum", () => {
  const three = roleValueMinorEstimate(12029, 30, 3);
  const two = roleValueMinorEstimate(12029, 30, 2);
  assert.ok(Math.abs(two - (three * 2) / 3) <= 1);
  // A $200,000 lot in 7 years on a $12,029-a-moon band: 20% reaches it ($208k), 10% does not ($104k).
  assert.equal(commitmentToReach(12029, 20000000, 7), 20);
  assert.ok(roleValueMinorEstimate(12029, 10, 7) < 20000000);
  assert.equal(commitmentToReach(1000, 100000000, 7), null, "a small band never reaches a big lot");
});

test("banded roles carry the band's top as the ceiling, by the moon", () => {
  const roles = csvObjects("role_id,role_name,band_low_usd_per_moon,band_high_usd_per_moon,band_source,commitment_min_pct\na,Alpha,9623,12029,memo,30\nb,Beta,,,,\n");
  assert.deepEqual(bandedRoles(roles), [{ id: "a", name: "Alpha", ceiling: { amount: 12029, currency: "USD", per: "moon" }, bandLow: 9623, commitmentMin: 30, source: "memo" }]);
});

test("every test person is on example.test, each address once", () => {
  const all = [...PEOPLE, ...fillerPeople(120)];
  const emails = all.map(emailOf);
  assert.equal(new Set(emails).size, emails.length);
  for (const e of emails) assert.match(e, /^[a-z0-9.]+@example\.test$/);
  for (const p of PEOPLE) assert.match(p.journey, /^[A-F]$/);
});

test("the stand-up refuses anything that is not a loopback scratch schema with its own prefix", () => {
  assert.doesNotThrow(() => assertRehearsalTarget({ base: "http://127.0.0.1:7801", server: "mysql://root:pw@127.0.0.1:3307", schema: `${CROWDPOOL_SCHEMA_PREFIX}` }));
  assert.doesNotThrow(() => assertRehearsalTarget({ base: "http://127.0.0.1:7801", server: "mysql://root:pw@localhost:3307", schema: `${CROWDPOOL_SCHEMA_PREFIX}_off` }));
  assert.throws(() => assertRehearsalTarget({ base: "http://127.0.0.1:7801", server: "mysql://root:pw@db.example.org:3306", schema: CROWDPOOL_SCHEMA_PREFIX }), /this machine/);
  assert.throws(() => assertRehearsalTarget({ base: "https://village.example.org", server: "mysql://root:pw@127.0.0.1:3307", schema: CROWDPOOL_SCHEMA_PREFIX }), /localhost/);
  assert.throws(() => assertRehearsalTarget({ base: "http://127.0.0.1:7801", server: "mysql://root:pw@127.0.0.1:3307", schema: "village_rehearsal_roles" }), /crowdpool/);
  assert.throws(() => assertRehearsalTarget({ base: "http://127.0.0.1:7801", server: "mysql://root:pw@127.0.0.1:3307", schema: "railway" }), /village_rehearsal/);
});

test("the real pack, when one is named, reads whole and lands every lot in a known category", { skip: !process.env.CROWDPOOL_PACK && "set CROWDPOOL_PACK to a pack folder" }, () => {
  const pack = readPack(process.env.CROWDPOOL_PACK);
  assert.deepEqual(pack.problems, []);
  const counts = lotCounts(pack);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), pack.lots.length);
  const csv = csvObjects(lotCsv(pack.lots));
  assert.equal(csv.length, pack.lots.length);
  const { settings, clock, valuationModel } = campaignSettings(pack, { closesOn: "2027-03-01" });
  assert.equal(settings.categories.length, Object.keys(counts).length);
  assert.ok(bandedRoles(pack.roles).length >= 1, "at least one role carries a recorded band");
  // The pack states its own sum of minimums; the lots it carries must add up to it (R47: 122 places, $45.3M).
  const stated = pack.settings?.derived?.valueTargetIfBlank_usd;
  if (stated !== undefined) assert.equal(derivedValueTargetMinor(pack), stated * 100, "the lots' minimums do not sum to the pack's stated value target");
  assert.ok(clock, "the pack names the village's clock");
  // The walk's two picks on this pack: the cheapest category, and a waitlist category a role alone can fill (R48).
  const cats = pack.settings.campaign.categories;
  const lots = pack.lots.map((l) => ({ id: l.lot_id, categoryId: l.category_id, minimumMinor: l.lot_minimum_usd ? Number(l.lot_minimum_usd) * 100 : null }));
  const reach = Math.max(...bandedRoles(pack.roles).map((b) => roleValueMinorEstimate(b.ceiling.amount, 100, settings.maxYears)));
  const cheapest = [...cats].sort((a, b) => a.minimumMinor - b.minimumMinor)[0];
  const wait = pickWaitCategory(cats, lots, { exceptId: cheapest.id, reachMinor: reach });
  assert.ok(wait && wait.id !== cheapest.id, "no waitlist category apart from the cheapest");
  const top = Math.max(...lots.filter((l) => l.categoryId === wait.id).map((l) => lotMinimumMinor(l, wait)));
  assert.ok(top <= reach, `the waitlist category ${wait.id} has a lot at ${top / 100}, past a role's ${reach / 100}`);
  if (pack.lots.some((l) => l.category_description)) assert.ok(lotCsv(pack.lots).split("\n")[0].endsWith(`,${LOT_CSV_DESCRIPTION}`), "the pack's category descriptions are dropped from the import");
  if (valuationModel) assert.ok(valuationModel.currency && Number.isFinite(valuationModel.voicePerUnit), "the pack's valuation model has a currency and a Voice per unit");
  // K34 and R9 as the stand-up reads them back: the pack's words for every category it describes, and each lot's own
  // minimum, held against lots shaped as the server keeps them (label, minimumMinor).
  const words = categoryDescriptions(pack);
  if (pack.lots.some((l) => l.category_description)) assert.equal(words.size, cats.length, "a category the pack describes in lots.csv has no words");
  const served = pack.lots.map((l) => ({ label: l.lot_label, minimumMinor: l.lot_minimum_usd ? Number(l.lot_minimum_usd) * 100 : null }));
  const mins = lotMinimumsAsPack(served, pack);
  assert.ok(mins.ok, JSON.stringify(mins.wrong.slice(0, 3)));
  assert.equal(mins.own, pack.lots.filter((l) => l.lot_minimum_usd).length);
});

test("the village's clock is the pack's season zone, else its village zone, else none", () => {
  assert.equal(villageClock({ settings: { "season.timezone": "America/Costa_Rica", village: { timezone: "Europe/Lisbon" } } }), "America/Costa_Rica");
  assert.equal(villageClock({ settings: { village: { timezone: "Europe/Lisbon" } } }), "Europe/Lisbon");
  assert.equal(villageClock({ settings: {} }), null);
  const { clock, valuationModel } = campaignSettings({ settings: { "season.timezone": "America/Costa_Rica", valuationModel: { version: 1, currency: "USD", voicePerUnit: 1 } }, lots: [], roles: [] });
  assert.equal(clock, "America/Costa_Rica");
  assert.deepEqual(valuationModel, { version: 1, currency: "USD", voicePerUnit: 1 });
  assert.equal(campaignSettings({ settings: {}, lots: [], roles: [] }).valuationModel, null);
});

test("cash Voice expected from R36's words: $100 at 1 Voice per dollar and 10% is 10 Voice", () => {
  assert.equal(cashVoiceMinorExpected({ amountMinor: 10_000, voicePerUnit: 1, pct: 10, voiceDecimals: 2 }), 1_000);
  assert.equal(cashVoiceMinorExpected({ amountMinor: 7_500_000, voicePerUnit: 1, pct: 10, voiceDecimals: 2 }), 750_000, "the walk's first instalment, $75,000, is 7,500 Voice");
  assert.equal(cashVoiceMinorExpected({ amountMinor: 1, voicePerUnit: 1, pct: 10, voiceDecimals: 2 }), 0, "a cent at 10% floors to nothing");
  assert.equal(cashVoiceMinorExpected({ amountMinor: 10_000, voicePerUnit: 1, pct: 0, voiceDecimals: 2 }), 0, "a 0 dial earns none");
  assert.equal(cashVoiceMinorExpected({ amountMinor: 10_000, voicePerUnit: undefined, pct: 10, voiceDecimals: 2 }), null);
});

test("the waitlist category is another than the cheap one, every lot within a role's reach, the fewest lots (R48)", () => {
  const cats = [
    { id: "cheap", minimumMinor: 19_000_000 },
    { id: "tall", minimumMinor: 241_000_000 },
    { id: "four", minimumMinor: 57_500_000 },
    { id: "five", minimumMinor: 49_000_000 },
    { id: "ridge", minimumMinor: 43_000_000 },
  ];
  const lot = (id, categoryId, minimumMinor = null) => ({ id, categoryId, minimumMinor });
  const lots = [
    lot("c1", "cheap"),
    lot("t1", "tall"), lot("t2", "tall"),
    ...["f1", "f2", "f3", "f4"].map((id) => lot(id, "four")),
    ...["v1", "v2", "v3", "v4", "v5"].map((id) => lot(id, "five")),
    lot("r1", "ridge"), lot("r2", "ridge", 92_000_000), lot("r3", "ridge"),
  ];
  const reach = 104_159_110; // the strongest recorded band at 100% over 7 years
  assert.equal(pickWaitCategory(cats, lots, { exceptId: "cheap", reachMinor: reach }).id, "ridge", "three lots, the dearest at its own $920k, still within reach");
  assert.equal(pickWaitCategory(cats, lots, { exceptId: "cheap", reachMinor: 80_000_000 }).id, "four", "the ridge's own $920k lot is past reach, so the next fewest");
  assert.equal(pickWaitCategory(cats, lots, { exceptId: "cheap", reachMinor: 1 }).id, "tall", "none reachable: the fewest lots, and the steps say why");
  assert.equal(pickWaitCategory(cats, lots, { reachMinor: reach }).id, "cheap", "with nothing excepted the cheap one's single lot wins");
  assert.equal(pickWaitCategory([], [], {}), null);
  assert.equal(lotMinimumMinor({ minimumMinor: 92_000_000 }, { minimumMinor: 43_000_000 }), 92_000_000);
  assert.equal(lotMinimumMinor({ minimumMinor: null }, { minimumMinor: 43_000_000 }), 43_000_000);
});

test("a category's description rides as the CSV's sixth column only when the pack carries one (K34)", () => {
  const settings = { campaign: { categories: [{ id: "elder-condos", label: "Elder condos", minimumMinor: 30_500_000 }] } };
  const rows = csvObjects('lot,category,category_minimum,lot_minimum,place_ref,category_description\nElder condo C01,Elder condos,305000,,,"Built, with a say in its design."\nElder condo C02,Elder condos,305000,,,\n');
  const lots = normaliseLots(rows, settings);
  assert.equal(lots[0].category_description, "Built, with a say in its design.");
  const out = csvObjects(lotCsv(lots));
  assert.deepEqual(Object.keys(out[0]), [...LOT_CSV_COLUMNS, LOT_CSV_DESCRIPTION]);
  assert.equal(out[0].category_description, "Built, with a say in its design.", "a comma inside the words is quoted, not a new column");
  assert.equal(out[1].category_description, "");
  const plain = csvObjects(lotCsv(lots.map((l) => ({ ...l, category_description: "" }))));
  assert.deepEqual(Object.keys(plain[0]), LOT_CSV_COLUMNS, "no description anywhere: the pinned five columns, as before");
});

test("the read-back holds each category to the pack's own words, settings.json first, lots.csv after (K34)", () => {
  const pack = {
    settings: { campaign: { categories: [{ id: "a", description: "From settings." }, { id: "b", description: "  " }, { id: "c" }] } },
    lots: [
      { category_id: "a", category_description: "From the CSV, not used." },
      { category_id: "b", category_description: "" },
      { category_id: "b", category_description: "B from the CSV." },
      { category_id: "c", category_description: "" },
    ],
  };
  const words = categoryDescriptions(pack);
  assert.deepEqual([...words], [["a", "From settings."], ["b", "B from the CSV."]], "settings first; a blank there falls to the CSV; none anywhere is left out");
  assert.deepEqual(describedAsPack([{ id: "a", description: "From settings." }, { id: "b", description: "B from the CSV." }, { id: "c" }], words), { ok: true, matched: 2, missing: [], differing: [] });
  const off = describedAsPack([{ id: "a", description: "From settings" }, { id: "c" }], words);
  assert.equal(off.ok, false);
  assert.deepEqual(off.missing, ["b"]);
  assert.deepEqual(off.differing, [{ id: "a", want: "From settings.", got: "From settings" }], "a dropped full stop is a difference");
  assert.equal(describedAsPack(undefined, words).ok, false, "no categories read is no pass");
  assert.equal(describedAsPack([], new Map()).ok, false, "a pack with no words proves nothing");
});

test("the read-back keeps each lot's own minimum where the pack gave one, and none where it gave none (R9, R48)", () => {
  const pack = { lots: [{ lot_label: "Ridge R01", lot_minimum_usd: "" }, { lot_label: "Ridge R04", lot_minimum_usd: "490000" }] };
  const good = [{ label: "Ridge R01", minimumMinor: null }, { label: "Ridge R04", minimumMinor: 49_000_000 }];
  assert.deepEqual(lotMinimumsAsPack(good, pack), { ok: true, own: 1, wrong: [] });
  assert.deepEqual(lotMinimumsAsPack([good[0], { label: "Ridge R04", minimumMinor: null }], pack).wrong, [{ lot: "Ridge R04", want: 49_000_000, got: null }], "an own minimum dropped to the category's");
  assert.deepEqual(lotMinimumsAsPack([{ label: "Ridge R01", minimumMinor: 43_000_000 }, good[1]], pack).wrong, [{ lot: "Ridge R01", want: null, got: 43_000_000 }], "an own minimum the pack never gave");
  assert.deepEqual(lotMinimumsAsPack([good[1]], pack).wrong, [{ lot: "Ridge R01", want: null, got: "absent" }], "a lot the import lost");
  assert.equal(lotMinimumsAsPack([], { lots: [] }).ok, false, "no lots is no pass");
});

test("the valuation model is saved only on a rehearsal scratch schema on this machine", async () => {
  assert.deepEqual(splitSchemaUrl("mysql://root:pw@127.0.0.1:3307/village_rehearsal_crowdpool_walk"), { server: "mysql://root:pw@127.0.0.1:3307", schema: "village_rehearsal_crowdpool_walk" });
  const model = { version: 1, currency: "USD", voicePerUnit: 1 };
  await assert.rejects(saveModelOnScratch({ server: "mysql://root:pw@db.example.com:3306", schema: "village_rehearsal_x", model, actorId: null }), /this machine/);
  await assert.rejects(saveModelOnScratch({ server: "mysql://root:pw@127.0.0.1:3307", schema: "railway", model, actorId: null }), /village_rehearsal/);
});

test("the save child loads the app's saveModelVersion and asks only the database it was handed", async () => {
  // A loopback port nothing listens on: the child gets past every import and fails at its first query, there.
  const net = await import("node:net");
  const port = await new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
  // A whole model, so validateModel passes and the save reaches the database (a thin one is refused before it).
  const model = {
    version: 1,
    currency: "USD",
    tokens: { credits: "credits", equity: "earned-equity", voice: "village-voice" },
    voicePerUnit: 1,
    reward: { equityMatchPct: 100, creditsBonusPct: 10, defaultCashPct: 0 },
    bands: [],
    complexity: [{ key: "routine", label: "Routine", pct: 0 }],
    responsibility: [{ key: "none", label: "None", pct: 0 }],
    benefit: { maxPct: 25 },
    voiceCapPerMemberPerMoon: null,
    minQuestMinor: 500,
    exchange: null,
  };
  const r = await saveModelOnScratch({ server: `mysql://root:pw@127.0.0.1:${port}`, schema: "village_rehearsal_probe", model, actorId: null });
  assert.equal(r.ok, false);
  assert.match(String(r.problems?.[0]), new RegExp(`ECONNREFUSED 127\\.0\\.0\\.1:${port}`), `the child asked some other database: ${JSON.stringify(r)}`);
});

// ── The walk's machinery (crowdpool-e2e.mjs) ─────────────────────────────────────────────────────────────────────

import { cellOf, findingsOf, homeLink, laneFor, lettersOf, linksIn, markdownReport, readOutbox, stepRecord } from "./crowdpool-e2e.mjs";
import { codesOf, offerBody, lotPlace, offeredRoles, rolePart, cashPart } from "./crowdpool-walk.mjs";

test("a failed step becomes a finding with its repro, its lane and its screenshot; passes, skips and not-runs do not", () => {
  const steps = [
    stepRecord({ journey: "B", account: "mixed", name: "gate", ok: true }),
    stepRecord({ journey: "B", account: "mixed", name: "send the offer", ok: true }),
    stepRecord({ journey: "A", account: "cashOnly", name: "unrelated", ok: true }),
    stepRecord({ journey: "B", account: "mixed", name: "second key issues units", ok: false, expected: "units up by 75000", actual: "404", shot: "C:/shots/b.png", route: "POST /api/admin/crowdpool/deliveries/:id/second-key" }),
    stepRecord({ journey: "B", account: "mixed", name: "after it", ok: false, skipped: true }),
    stepRecord({ journey: "E", account: "mixed", name: "precondition", ok: false, notRun: true }),
  ];
  const f = findingsOf(steps);
  assert.equal(f.length, 1);
  assert.deepEqual(f[0].repro, ["gate", "send the offer", "second key issues units"]);
  assert.equal(f[0].screenshot, "C:/shots/b.png");
  assert.equal(f[0].lane, "ENGINE", "a delivery ROUTE is ENGINE's (plan.md section 4); FLOW owns the library behind it");
  assert.equal(f[0].severity, "high", "units are money");
  const md = markdownReport({ meta: { startedAt: "s", finishedAt: "f", base: "http://127.0.0.1:1", schema: "x", conditions: {} }, steps, findings: f });
  assert.match(md, /\| B \| 2 \| 1 \| 1 \| 0 \|/);
  assert.match(md, /### B-01 \(high\) second key issues units/);
});

test("a report cell holds a value's own backslashes and pipes and never splits (CodeQL js/incomplete-sanitization)", () => {
  /** The cell's pipes that a markdown table splits on: one not preceded by an odd run of backslashes. */
  const splits = (cell) => [...cell.matchAll(/(\\*)\|/g)].filter((m) => m[1].length % 2 === 0).length;
  for (const v of ["a|b", "a\\|b", "a\\\\|b", "C:\\shots\\b.png", "\\", "|\\|\\\\|"]) {
    const cell = cellOf(v);
    assert.equal(splits(cell), 0, `${JSON.stringify(v)} -> ${JSON.stringify(cell)}`);
    assert.equal(cell.replace(/\\(.)/g, "$1"), v, "unescaping gives the value back");
  }
  assert.equal(cellOf("a \n\t b"), "a b");
  const long = cellOf("\\".repeat(400));
  assert.equal(long, "\\\\".repeat(300), "cut before escaping: never half an escape");
  const steps = [stepRecord({ journey: "B", account: "mixed", name: "x", ok: false, expected: "a\\|b", actual: "c" })];
  const row = markdownReport({ meta: { startedAt: "s", finishedAt: "f", base: "http://127.0.0.1:1", schema: "x", conditions: {} }, steps, findings: findingsOf(steps) }).split("\n").find((l) => l.startsWith("| 1 |"));
  assert.equal(splits(row) - 1, 7, "the step row keeps its seven columns");
});

test("a letter's link under the village's public origin comes home to the loopback village, a lookalike host does not", () => {
  const v = { publicOrigin: "https://village.example.test", base: "http://127.0.0.1:5874" };
  assert.equal(homeLink("https://village.example.test/crowdpool/offer/x?t=1", v.publicOrigin, v.base), "http://127.0.0.1:5874/crowdpool/offer/x?t=1");
  assert.equal(homeLink("https://village.example.test", v.publicOrigin, v.base), "http://127.0.0.1:5874");
  assert.equal(homeLink("https://village.example.test.evil.org/x", v.publicOrigin, v.base), "https://village.example.test.evil.org/x");
  assert.equal(homeLink("https://village.example.testing/x", v.publicOrigin, v.base), "https://village.example.testing/x");
  const mail = { html: '<a href="https://village.example.test/crowdpool/status/abc">see</a> <a href="https://village.example.test.evil.org/x">no</a>', text: "" };
  assert.deepEqual(linksIn(mail, v), ["http://127.0.0.1:5874/crowdpool/status/abc"]);
  assert.deepEqual(linksIn(mail), [], "without the village's origin nothing is followed");
});

test("lanes: a step that names its lane keeps it; else the route decides, then the surface", () => {
  assert.equal(laneFor({ lane: "ROLES", name: "x", route: "POST /api/crowdpool/offers/:id/confirm" }).lane, "ROLES");
  assert.equal(laneFor({ name: "the room draws", surface: "room /admin store crowdpool" }).lane, "ROOM");
  assert.equal(laneFor({ name: "x", route: "GET /api/public/crowdpool/:slug/share.json" }).lane, "FLOW");
  assert.equal(laneFor({ name: "the builder", surface: "page /crowdpool/offer builder" }).lane, "MEMBER");
  assert.equal(laneFor({ name: "x", route: "POST /api/crowdpool/offers/:id/submit" }).lane, "ENGINE");
  // The first run's mis-routes, 12 Dec: an admin route is ENGINE's, never ROOM's; the acknowledgement route is ENGINE's.
  assert.equal(laneFor({ name: "the steward records approvals", route: "GET /api/admin/crowdpool/campaigns/:id" }).lane, "ENGINE");
  assert.equal(laneFor({ name: "the acknowledgement is recorded", route: "GET /api/crowdpool/acknowledgement" }).lane, "ENGINE");
  assert.equal(laneFor({ name: "cash Voice", route: "ledger village-voice" }).lane, "ECON");
  assert.equal(laneFor({ name: "the lapse", route: "job crowdpool-lapse" }).lane, "FLOW");
  assert.equal(laneFor({ name: "a receipt", surface: "mail receipt" }).lane, "FLOW");
});

test("only loopback links are followed out of an email", () => {
  const links = linksIn({ html: '<a href="http://127.0.0.1:5874/crowdpool/offer/x?t=1&amp;u=2">see</a> <a href="https://evil.example.org/">no</a>', text: "or http://localhost:5874/a" });
  assert.deepEqual(links.sort(), ["http://127.0.0.1:5874/crowdpool/offer/x?t=1&u=2", "http://localhost:5874/a"].sort());
});

test("an offer body is the contract's shape, and refusal codes are read wherever the route puts them", () => {
  const b = offerBody({ place: lotPlace("village-lots", ["a"]), parts: [rolePart("r1", "role-x", 30, 7), cashPart("c1", 100)] });
  assert.deepEqual(b.holders, [{ ref: "self" }]);
  assert.equal(b.parts[0].holderRef, "self");
  assert.deepEqual(codesOf({ json: { error: "OFFER_REFUSED", codes: ["CASH_ONLY"], check: { refusals: [{ code: "NO_ROLE" }] } } }).sort(), ["CASH_ONLY", "NO_ROLE", "OFFER_REFUSED"]);
});

test("the account's own address confirmation is never read as a crowdpool letter (a false pass, 12 Dec)", async () => {
  const { isCrowdpoolMail } = await import("./crowdpool-walk.mjs");
  assert.equal(isCrowdpoolMail({ subject: "Confirm your email address", text: "Confirm your email address to finish joining.", html: "" }), false);
  assert.equal(isCrowdpoolMail({ subject: "Please confirm your place as a co-founder", text: "Confirm by 26 Dec.", html: "" }), true);
  assert.equal(isCrowdpoolMail({ subject: "Your offer is with the stewards", text: "", html: "<a href='http://127.0.0.1/crowdpool/offer/x'>see</a>" }), true);
});

test("a confirm names the values the person read: the view's valueVersion rides with the agreement (K35 a)", async () => {
  const { confirmPayload } = await import("./crowdpool-walk.mjs");
  const agreement = { id: "agr-1", hash: "h1", version: 1 };
  assert.deepEqual(confirmPayload(agreement, { valueVersion: "vv-abc", offer: {} }), { agreementId: "agr-1", agreementHash: "h1", valueVersion: "vv-abc" });
  assert.deepEqual(confirmPayload(agreement, { offer: { valueVersion: "vv-in-offer" } }), { agreementId: "agr-1", agreementHash: "h1", valueVersion: "vv-in-offer" });
  assert.deepEqual(confirmPayload(agreement, { offer: {} }), { agreementId: "agr-1", agreementHash: "h1" }, "a view with no version sends none, and K35's server answers BAD_BODY, which the walk reports");
  assert.deepEqual(confirmPayload(agreement, { valueVersion: "" }), { agreementId: "agr-1", agreementHash: "h1" });
});

test("a value letter names the part and its move in order, in either language (W21)", async () => {
  const { namesTheMove, letterMoneyLike, aroundWord } = await import("./crowdpool-walk.mjs");
  assert.equal(letterMoneyLike(2_000_000, "USD"), "$20,000");
  assert.equal(letterMoneyLike(1_999_950, "USD"), "$19,999", "a letter's figure is whole units rounded down since K40");
  const en = { subject: "A value in your offer changed: Rehearsal", text: "A steward changed a value in your offer to Rehearsal.\n- Your tractor: $20,000 to $19,999\nPlease read your offer again." };
  assert.equal(namesTheMove(en, "tractor", 2_000_000, 1_999_900, "USD"), true);
  assert.equal(namesTheMove(en, "tractor", 1_999_900, 2_000_000, "USD"), false, "the figures in the other order are another move");
  assert.equal(namesTheMove(en, "harvester", 2_000_000, 1_999_900, "USD"), false, "another part's word");
  assert.equal(namesTheMove({ text: "A steward changed a value in your offer." }, "tractor", 2_000_000, 1_999_900, "USD"), false, "walk 3's letter, no part and no figures");
  const es = { text: `- Su aporte (tractor): ${letterMoneyLike(2_000_000, "USD", "es")} a ${letterMoneyLike(1_999_900, "USD", "es")}` };
  assert.equal(namesTheMove(es, "tractor", 2_000_000, 1_999_900, "USD"), true);
  const html = { text: "", html: "<p>- Your tractor: $20,000 to $19,999</p>" };
  assert.equal(namesTheMove(html, "tractor", 2_000_000, 1_999_900, "USD"), true, "a letter with no text part is read from its HTML");
  assert.match(aroundWord(en, "tractor"), /^.{0,12}tractor: \$20,000 to \$19,999/);
});

test("K40: a figure for people is whole units, down for a worth and up for what is asked, and the cents never show", async () => {
  const { wholeMoney, exactMoney, showsWhole } = await import("./crowdpool-walk.mjs");
  assert.equal(wholeMoney(20_779_131, "USD"), "$207,791");
  assert.equal(wholeMoney(20_779_131, "USD", "en", "up"), "$207,792");
  assert.equal(wholeMoney(20_779_100, "USD", "en", "up"), "$207,791", "a whole figure rounds to itself either way");
  assert.equal(exactMoney(20_779_131, "USD"), "$207,791.31");
  assert.equal(showsWhole("Local Liaison $207,791 87 moons", 20_779_131, "USD"), true);
  assert.equal(showsWhole("Local Liaison $207,791.31 87 moons", 20_779_131, "USD"), false, "walk 4's W29: the cents still show");
  assert.equal(showsWhole("Local Liaison $207,792", 20_779_131, "USD"), false, "a worth rounded up");
  assert.equal(showsWhole("Short by $207,792.", 20_779_131, "USD", "up"), true, "what is asked rounds up");
  assert.equal(showsWhole("- Role, 30% for 1 year: $44,625\n- Cash: $150,000", 4_462_565, "USD"), true, "the figure at a line's end");
  assert.equal(showsWhole(`Rol: ${wholeMoney(4_462_565, "USD", "es")}`, 4_462_565, "USD"), true, "in Spanish");
  assert.equal(showsWhole(`Rol: ${exactMoney(4_462_565, "USD", "es")}`, 4_462_565, "USD"), false, "the Spanish exact figure");
});

test("K39 b: value letters are found by their machine label and the key they were sent under, the act id last", async () => {
  const { valueLettersOf } = await import("./crowdpool-walk.mjs");
  const act = "0b6f1c8e-6a3e-4c55-9f47-2f1d1d7e9a10";
  const mails = [
    { file: "0081", origin: "crowdpool.value-changed", letterKey: `cp:co-1:value-changed:${act}` },
    { file: "0082", origin: "crowdpool.value-changed", letterKey: "cp:co-1:value-changed:val-22164dfa01572f7e6dc35d227739f220" },
    { file: "0083", origin: "crowdpool.value-changed", letterKey: `cp:co-2:value-changed:${act}` },
    { file: "0084", origin: "crowdpool.confirmed", letterKey: "cp:co-1:confirmed" },
    { file: "0085", origin: "crowdpool.value-changed", letterKey: null },
  ];
  assert.deepEqual(valueLettersOf(mails, "co-1").map((m) => [m.file, m.mark]), [["0081", act], ["0082", "val-22164dfa01572f7e6dc35d227739f220"]]);
  assert.deepEqual(valueLettersOf(mails, "co-9"), []);
});

test("K40 reads the role's exact worth off the person's own check: the total less the cash and each other counted part", async () => {
  const { roleWorthOf } = await import("./crowdpool-walk.mjs");
  const view = (parts, check) => ({ offer: { parts }, check });
  const parts = [{ id: "r1", kind: "role" }, { id: "c1", kind: "cash", amountMinor: 15_000_000 }, { id: "e1", kind: "equipment", statedValueMinor: 2_000_000, agreedValueMinor: 1_999_900 }];
  assert.deepEqual(roleWorthOf(view(parts, { valueMinor: 21_462_465, cashMinor: 15_000_000 })), { partId: "r1", minor: 4_462_565 });
  const stated = [{ id: "r1", kind: "role" }, { id: "e1", kind: "equipment", statedValueMinor: 2_000_000 }];
  assert.deepEqual(roleWorthOf(view(stated, { valueMinor: 6_462_565, cashMinor: 0 })), { partId: "r1", minor: 4_462_565 }, "a part not yet agreed counts as stated");
  const addOn = [...parts, { id: "e2", kind: "equipment", statedValueMinor: 500_000, addOn: "pending" }];
  assert.deepEqual(roleWorthOf(view(addOn, { valueMinor: 21_462_465, cashMinor: 15_000_000 })), { partId: "r1", minor: 4_462_565 }, "a waiting add-on counts for nothing");
  assert.equal(roleWorthOf(view([...parts, { id: "r2", kind: "role" }], { valueMinor: 1, cashMinor: 0 })), null, "two roles cannot be told apart");
  assert.equal(roleWorthOf(view(parts, null)), null);
});

test("the outbox keeps the key the server sent each letter under, beside its origin (K39 b)", async () => {
  const { sourceOf } = await import("./outbox.mjs");
  const email = { body: { tags: [{ name: "msg", value: "msg_1" }, { name: "kind", value: "essential" }] } };
  assert.deepEqual(await sourceOf(email, async () => ({ origin: "crowdpool.value-changed", key: "cp:co-1:value-changed:act-1" })), { origin: "crowdpool.value-changed", letterKey: "cp:co-1:value-changed:act-1" });
  assert.deepEqual(await sourceOf(email, async () => "open_proposal.confirm"), { origin: "open_proposal.confirm", letterKey: null }, "a lookup that answers the origin alone, as the roles rehearsal's does");
  assert.deepEqual(await sourceOf(email, async () => null), { origin: "essential", letterKey: null });
  assert.deepEqual(await sourceOf({ body: {} }, null), { origin: "letter", letterKey: null });
});

test("K41 c and d: a delivery's history holds exactly the ended records, in the order they ended", async () => {
  const { historyHolds } = await import("./crowdpool-walk.mjs");
  const earlier = [{ id: "mi-1", status: "disowned", recordedBy: "u-sol" }, { id: "mi-2", status: "declined", recordedBy: "u-sol" }];
  assert.equal(historyHolds(earlier, [["mi-1", "disowned"], ["mi-2", "declined"]]), true);
  assert.equal(historyHolds(earlier, [["mi-2", "declined"], ["mi-1", "disowned"]]), false, "the order is the order they ended");
  assert.equal(historyHolds(earlier, [["mi-1", "disowned"]]), false, "a record more than asked for");
  assert.equal(historyHolds(earlier.slice(0, 1), [["mi-1", "declined"]]), false, "ended another way");
  assert.equal(historyHolds(undefined, []), true, "no history when nothing was recorded again");
  assert.equal(historyHolds(null, [["mi-1", "disowned"]]), false);
});

test("a served day matches by its calendar day, written plain or as a moment from a DATE column", async () => {
  const { sameDay } = await import("./crowdpool-walk.mjs");
  assert.equal(sameDay("2026-12-12", "2026-12-12"), true);
  assert.equal(sameDay("2026-12-12T00:00:00.000Z", "2026-12-12"), true);
  const local = new Date(2026, 11, 12);
  assert.equal(sameDay(local.toISOString(), "2026-12-12"), true, "local midnight sent as UTC, as the driver does");
  assert.equal(sameDay("2026-12-13", "2026-12-12"), false);
  assert.equal(sameDay(null, "2026-12-12"), false);
  assert.equal(sameDay("not a day", "2026-12-12"), false);
});

test("K44 b and K41 b: a figure under one unit keeps its cents, and a move inside one unit shows both figures exactly", async () => {
  const { letterMoneyLike, namesTheMove } = await import("./crowdpool-walk.mjs");
  assert.equal(letterMoneyLike(50, "USD"), "$0.50", "above 0 and under one unit: its cents");
  assert.equal(letterMoneyLike(0, "USD"), "$0");
  assert.equal(letterMoneyLike(100, "USD"), "$1");
  assert.equal(letterMoneyLike(2_000_050, "USD"), "$20,000", "a whole unit and more rounds down");
  assert.equal(namesTheMove({ text: "- Your tractor: $20,000 to $0.50" }, "tractor", 2_000_000, 50, "USD"), true);
  assert.equal(namesTheMove({ text: "- Your tractor: $20,000 to $0" }, "tractor", 2_000_000, 50, "USD"), false, "K44 b's defect: under one unit read as $0");
  assert.equal(namesTheMove({ text: "- Your tractor: $7,999.99 to $7,999.50" }, "tractor", 799_999, 799_950, "USD"), true, "K41 b: inside one unit, both exact");
  assert.equal(namesTheMove({ text: "- Your tractor: $7,999 to $7,999" }, "tractor", 799_999, 799_950, "USD"), false, "whole units would hide the move");
});

test("K46 b: a TEST letter starts its subject with the prefix and opens with the test line, in either language", async () => {
  const { isTestLetter, hasTestPrefix, TEST_LETTER } = await import("./crowdpool-walk.mjs");
  const en = { subject: "TEST: Your offer is received: Rehearsal TEST campaign", text: `${TEST_LETTER.en.line}\n\nHello Rio,\n\nThank you.` };
  const es = { subject: "PRUEBA: Recibimos su oferta", text: `${TEST_LETTER.es.line}\n\nHola Rio,` };
  assert.equal(isTestLetter(en), true);
  assert.equal(isTestLetter(es), true);
  assert.equal(isTestLetter({ subject: "TEST: Your offer", text: "Hello Rio,\n\nThank you." }), false, "the prefix without the opening line");
  assert.equal(isTestLetter({ subject: "Your offer: Rehearsal TEST campaign", text: `${TEST_LETTER.en.line}` }), false, "the line without the prefix");
  assert.equal(isTestLetter({ subject: "TEST: Your offer", text: "", html: `<p>${TEST_LETTER.en.line}</p><p>Hello</p>` }), true, "read from the HTML when there is no text part");
  assert.equal(hasTestPrefix({ subject: "Your offer is confirmed: Rehearsal crowdpool (TEST DATA)" }), false, "a real campaign whose title says TEST DATA");
  assert.equal(hasTestPrefix({ subject: "PRUEBA: Su oferta" }), true);
});

test("K36 a raises a minimum one whole unit past what the accepted offer brings, and says nothing without a check", async () => {
  const { minimumAbove } = await import("./crowdpool-walk.mjs");
  assert.equal(minimumAbove({ valueMinor: 22_591_300, heldMinor: 900_000 }), 23_491_400);
  assert.equal(minimumAbove({ valueMinor: 22_591_350, heldMinor: 0 }), 22_591_400);
  assert.equal(minimumAbove({ valueMinor: 100 }), 200, "no held units counts as none");
  assert.equal(minimumAbove(null), null);
  assert.equal(minimumAbove({ valueMinor: "22591300" }), null, "a figure the check does not give as a number");
  assert.equal(minimumAbove({ valueMinor: 100, heldMinor: 0 }, 0), null);
});

test("a letter's words are read as one line, its HTML only when it has no text part", async () => {
  const { squash, plainOf } = await import("./crowdpool-walk.mjs");
  assert.equal(squash(" a\n\nb c d "), "a b c d");
  assert.equal(plainOf({ subject: "S", text: "T", html: "<b>H</b>" }), "S\nT");
  assert.equal(squash(plainOf({ subject: "S", text: " ", html: "<p>Tom &amp; Ana&#39;s &quot;lot&quot;</p>" })), `S Tom & Ana's "lot"`);
});

test("a crowdpool letter is found by its origin, never by its words, and the outbox keeps the origin", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-outbox-"));
  const put = (n, origin, subject) => fs.writeFileSync(path.join(dir, `${String(n).padStart(4, "0")}-en-x.json`), JSON.stringify({ at: "2026-12-14T00:00:00Z", origin, body: { to: ["mira@example.test"], subject, text: "", html: "" } }));
  put(1, "crowdpool.value-changed", "A value in your offer changed: X");
  put(2, "crowdpool.add-on-answered", "Your add-on was accepted: X");
  put(3, "crowdpool.receipt", "A value in your offer changed (a receipt reworded to look like one)");
  put(4, undefined, "No origin at all");
  const mails = readOutbox(dir);
  assert.deepEqual(mails.map((m) => m.origin), ["crowdpool.value-changed", "crowdpool.add-on-answered", "crowdpool.receipt", null]);
  assert.deepEqual(lettersOf(mails, "value-changed").map((m) => m.subject), ["A value in your offer changed: X"], "the subject of letter 3 alone never makes it one");
  assert.equal(lettersOf(mails, "add-on-answered").length, 1);
  assert.deepEqual(lettersOf(undefined, "value-changed"), []);
});

test("the read-back counts only the lots a steward confirmed, and says null when it cannot tell", () => {
  const lot = (id, confirmed) => ({ id, label: id, categoryId: "village", minimumMinor: null, placeRef: null, source: "csv", confirmed });
  const drafts = { settings: { lots: [lot("a", false), lot("b", false), lot("c", true)] } };
  assert.equal(lotsHeld(drafts), 3);
  assert.equal(lotsConfirmedOf(drafts), 1, "two drafts are not confirmed lots");
  assert.deepEqual(lotsOf(drafts).filter((l) => l.confirmed === false).map((l) => l.id), ["a", "b"]);
  assert.equal(lotsConfirmedOf({ allLots: [lot("a", true)] }), 1, "ENGINE's early shape still reads");
  assert.equal(lotsConfirmedOf({ settings: { lots: [{ id: "a" }] } }), null, "a lot with no confirmed flag makes the count unreadable");
  assert.equal(lotsHeld({ settings: {} }), null);
  assert.equal(lotsConfirmedOf(null), null);
});

test("the library plan keeps back one offerable role, never a role the walk offers, and never offers a future venture", () => {
  const role = (roleId, amount, flags = {}) => ({ roleId, name: roleId, ceiling: { amount, currency: "USD", per: "moon" }, comingSoon: false, futureVenture: false, ...flags });
  const banded = [role("lead", 900), role("venture", 5000, { futureVenture: true }), role("soon", 4000, { comingSoon: true }), role("second", 700), role("third", 300), role("fourth", 500)];
  const { unmarked } = libraryPlan(banded, banded.map((b) => ({ id: b.roleId, name: b.name })));
  assert.equal(unmarked.roleId, "third", "the lowest offerable ceiling is kept back");
  const ctx = { v: { pack: { banded } } };
  assert.deepEqual(offeredRoles(ctx).sort((x, y) => y.ceiling.amount - x.ceiling.amount).map((b) => b.roleId), ["lead", "second", "fourth"]);
  assert.equal(banded.find((b) => b.roleId === "venture").marked, true, "a venture is marked like the rest, only never offered");
  const spareRoles = [...banded.map((b) => ({ id: b.roleId, name: b.name })), { id: "unbanded", name: "Unbanded" }];
  const fresh = banded.map((b) => ({ ...b }));
  assert.equal(libraryPlan(fresh, spareRoles).unmarked.roleId, "unbanded", "an offerable role with no band is the first choice");
  assert.ok(fresh.every((b) => b.marked));
  const two = [role("a", 2), role("b", 1)];
  assert.equal(libraryPlan(two, two.map((b) => ({ id: b.roleId }))).unmarked, null, "with only two offerable roles none is kept back");
  assert.equal(offeredRoles({ v: { pack: { banded: [{ roleId: "old", ceiling: { amount: 1 } }] } } }).length, 1, "a village.json from before the plan still offers its roles");
});
