/**
 * THE CROWDPOOL REHEARSAL PACK, READ: a village's truth pack (settings.json, lots.csv, roles.csv, kept in the
 * maintainers' private operations repository, never in this tree) turned into the bodies the rehearsal village is
 * set up with, plus the test people who walk it.
 *
 *   readPack(dir)                -> { settings, lots, roles, problems }
 *   lotCsv(lots)                 -> the lot CSV in the contract's pinned columns (shared/crowdpool/lots.ts
 *                                   LOT_CSV_COLUMNS: lot, category, category_minimum, lot_minimum, place_ref)
 *   campaignSettings(pack, opts) -> CampaignSettings as the contract shapes it (shared/crowdpool/model.ts), with
 *                                   every value the pack does not settle listed in `provisional`
 *   bandedRoles(roles)           -> the roles the pack records a pay band for, as role-edit bodies
 *   PEOPLE                       -> the rehearsal's test accounts, one per journey (TEST DATA, example.test)
 *
 * Pure: no clock, no network, no database. The pack names its village; this file names none, so the platform's
 * brand rule holds (scripts/check-brand-refs.mjs scans scripts/).
 *
 * WHY "PROVISIONAL" IS A RETURN VALUE. The pack was written while the contract moved (v1.1 to v1.2); a value it
 * carries that a later ruling changed is corrected here and SAID, so a reader of the run's report sees which
 * figures were the pack's and which the rehearsal chose. A pass on a figure nobody chose is not a pass.
 */
import fs from "node:fs";
import path from "node:path";

/** Parses CSV text (RFC 4180: quoted fields, doubled quotes, CRLF or LF). Returns rows of strings, header first. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const s = String(text).replace(/^﻿/, "");
  while (i < s.length) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"' && field === "") {
      quoted = true;
      i++;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (c === "\r" || c === "\n") {
      row.push(field);
      field = "";
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      i += c === "\r" && s[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    field += c;
    i++;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

/** CSV rows as objects keyed by the header (lower case, trimmed). */
export function csvObjects(text) {
  const [head, ...rest] = parseCsv(text);
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

/** One CSV field, quoted when it must be. */
function cell(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The money dials a pack must carry, by their real keys (R35 the legal switch; R36 cash Voice, ECON #2500). */
export const LEGAL_SWITCH_KEY = "crowdpool.cash_tokens_on";
export const CASH_VOICE_KEY = "voice.cash_pct";

/** The contract's pinned lot CSV columns (shared/crowdpool/lots.ts, contract v1.2). */
export const LOT_CSV_COLUMNS = ["lot", "category", "category_minimum", "lot_minimum", "place_ref"];

/**
 * The optional column after them: a category's one-line description (K34, contract v1.2.13), on the category's
 * first row. The v1.2 parser ignores it, so it is sent only when the pack carries one, and is stored once K34 lands.
 */
export const LOT_CSV_DESCRIPTION = "category_description";

/**
 * Reads a pack folder. Every problem is a sentence, never a throw, so a stand-up can print them all at once;
 * the caller refuses to go on when `problems` is not empty.
 */
export function readPack(dir) {
  const problems = [];
  const at = (f) => path.join(dir, f);
  const read = (f) => {
    try {
      return fs.readFileSync(at(f), "utf8");
    } catch {
      problems.push(`the pack has no ${f} in ${dir}`);
      return null;
    }
  };
  const settingsText = read("settings.json");
  const lotsText = read("lots.csv");
  const rolesText = read("roles.csv");
  let settings = null;
  if (settingsText !== null) {
    try {
      settings = JSON.parse(settingsText);
    } catch (e) {
      problems.push(`settings.json does not parse: ${e.message}`);
    }
  }
  const lots = lotsText === null ? [] : normaliseLots(csvObjects(lotsText), settings);
  const roles = rolesText === null ? [] : csvObjects(rolesText);
  if (settings && !settings.campaign) problems.push("settings.json has no campaign");
  problems.push(...dialProblems(settings));
  problems.push(...lotProblems(lots, settings));
  return { dir, settings, lots, roles, problems };
}

/**
 * The money dials, read by their exact keys and never guessed: a pack without them, or with a value of the wrong
 * shape, is refused, so a stand-up can never leave a dial unset and still call the village ready.
 */
export function dialProblems(settings) {
  if (!settings) return [];
  const d = settings.moneyDials ?? {};
  const out = [];
  if (typeof d[LEGAL_SWITCH_KEY] !== "boolean") out.push(`settings.json moneyDials has no boolean ${LEGAL_SWITCH_KEY} (R35)`);
  const pct = d[CASH_VOICE_KEY];
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct < 0 || pct > 100) out.push(`settings.json moneyDials has no ${CASH_VOICE_KEY} between 0 and 100 (R36)`);
  return out;
}

/** A label as an id: lower case, runs of anything else as one hyphen ("Studio home S01" -> "studio-home-s01"). */
export function slugOf(label) {
  return String(label ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);
}

/**
 * The pack's lots in one shape, whichever the pack was written in: the contract's pinned columns (lot, category,
 * category_minimum, lot_minimum, place_ref; contract v1.2, the pack since ops de56c3b) or the pack's first draft
 * (category_id, category_label, category_minimum_usd, lot_id, lot_label, lot_minimum_usd, place_ref). In the pinned
 * shape a lot's id is its name as a slug, and its category is matched to settings.json by label.
 */
export function normaliseLots(rows, settings) {
  const cats = settings?.campaign?.categories ?? [];
  const byLabel = new Map(cats.map((c) => [String(c.label).toLowerCase(), c]));
  return rows.map((r) => {
    if (r.lot_id !== undefined || r.category_id !== undefined) return r;
    const cat = byLabel.get(String(r.category ?? "").toLowerCase());
    return {
      lot_id: slugOf(r.lot),
      lot_label: r.lot,
      category_id: cat?.id ?? slugOf(r.category),
      category_label: r.category,
      category_minimum_usd: r.category_minimum,
      lot_minimum_usd: r.lot_minimum ?? "",
      place_ref: r.place_ref ?? "",
      category_description: r.category_description ?? "",
    };
  });
}

/** The pack's lots checked against its own categories: unique ids and labels, a known category, one minimum each. */
export function lotProblems(lots, settings) {
  const out = [];
  const cats = new Map((settings?.campaign?.categories ?? []).map((c) => [c.id, c]));
  const ids = new Set();
  const labels = new Set();
  lots.forEach((l, i) => {
    const line = i + 2;
    if (!l.lot_id) out.push(`lots.csv line ${line}: no lot_id`);
    if (ids.has(l.lot_id)) out.push(`lots.csv line ${line}: lot_id ${l.lot_id} twice`);
    ids.add(l.lot_id);
    if (labels.has(l.lot_label)) out.push(`lots.csv line ${line}: lot_label ${l.lot_label} twice`);
    labels.add(l.lot_label);
    const cat = cats.get(l.category_id);
    if (!cat) {
      out.push(`lots.csv line ${line}: category ${l.category_id} is not in settings.json`);
      return;
    }
    if (Number(l.category_minimum_usd) * 100 !== cat.minimumMinor) {
      out.push(`lots.csv line ${line}: category minimum ${l.category_minimum_usd} differs from settings.json's ${cat.minimumMinor / 100}`);
    }
    if (!/^\d+$/.test(l.category_minimum_usd ?? "")) out.push(`lots.csv line ${line}: category minimum ${l.category_minimum_usd} is not whole digits`);
  });
  return out;
}

/**
 * The lot CSV the room's import takes. `lot` is the lot's label (what a person reads), unique by lotProblems;
 * the pack's own `lot_id` is kept in `byLabel` so the walk can name a lot either way. `place_ref` is left blank, as
 * the pack leaves it: one group key on many lots would collide in the investor path's reservation (pack README
 * section 9).
 */
export function lotCsv(lots) {
  const described = lots.some((l) => String(l.category_description ?? "").trim() !== "");
  const lines = [[...LOT_CSV_COLUMNS, ...(described ? [LOT_CSV_DESCRIPTION] : [])].join(",")];
  for (const l of lots) {
    const row = [l.lot_label, l.category_label, l.category_minimum_usd, l.lot_minimum_usd ?? "", l.place_ref ?? ""];
    if (described) row.push(l.category_description ?? "");
    lines.push(row.map(cell).join(","));
  }
  return lines.join("\n") + "\n";
}

/**
 * The category the walk's waitlist plays out in (E4, E5 and R42's move). The lapser, the moved offer and the last
 * offer are a role alone, so a role must reach EVERY lot in it (a lot's own minimum first): `reachMinor` is the
 * walk's strongest role at 100% over the campaign's years. It is never `exceptId`, the cheap category the other
 * offers share. Of the reachable ones, the fewest lots (the fewest fillers), then the cheaper; with none reachable,
 * the fewest lots, and the steps say why they are refused. Lots are the campaign's (`categoryId`, `minimumMinor`).
 */
export function pickWaitCategory(cats, lots, { exceptId = null, reachMinor = Infinity } = {}) {
  const rows = cats
    .filter((c) => c.id !== exceptId)
    .map((c) => {
      const own = lots.filter((l) => (l.categoryId ?? l.category) === c.id);
      const top = own.reduce((m, l) => Math.max(m, l.minimumMinor ?? c.minimumMinor ?? 0), c.minimumMinor ?? 0);
      return { c, n: own.length, top };
    })
    .filter((r) => r.n > 0);
  const order = (a, b) => a.n - b.n || (a.c.minimumMinor ?? 0) - (b.c.minimumMinor ?? 0);
  const reachable = rows.filter((r) => r.top <= reachMinor).sort(order);
  return (reachable[0] ?? rows.sort(order)[0])?.c ?? null;
}

/** A lot's minimum: its own when it has one, else its category's. */
export function lotMinimumMinor(lot, cat) {
  return lot?.minimumMinor ?? cat?.minimumMinor ?? 0;
}

/**
 * K34 (v1.2.13): each category's description as the pack wrote it, by category id: settings.json's categories[] first,
 * else the first non-blank `category_description` on that category's lots.csv rows. A category with none is left out.
 */
export function categoryDescriptions(pack) {
  const out = new Map();
  for (const c of pack.settings?.campaign?.categories ?? []) if (typeof c.description === "string" && c.description.trim() !== "") out.set(c.id, c.description);
  for (const l of pack.lots ?? []) if (!out.has(l.category_id) && String(l.category_description ?? "").trim() !== "") out.set(l.category_id, l.category_description);
  return out;
}

/**
 * K34: does a read's categories carry every description the pack wrote, word for word? `categories` is what the server
 * answered (a campaign's settings.categories, or the public read's categories). Returns the ids missing one, the ids
 * whose words differ, and how many matched. Pure.
 */
export function describedAsPack(categories, want) {
  const got = new Map((Array.isArray(categories) ? categories : []).map((c) => [c?.id, c?.description ?? null]));
  const missing = [];
  const differing = [];
  for (const [id, words] of want) {
    const has = got.get(id) ?? null;
    if (has === null) missing.push(id);
    else if (has !== words) differing.push({ id, want: words, got: has });
  }
  return { ok: want.size > 0 && missing.length === 0 && differing.length === 0, matched: want.size - missing.length - differing.length, missing, differing };
}

/**
 * R9: does a read's lots keep each lot's own minimum the pack gave (the ridge's sizes, R48), and no own minimum where the
 * pack gave none? Matched by label, which the pack holds unique. `lots` is the server's (each with `label` and
 * `minimumMinor`). Pure.
 */
export function lotMinimumsAsPack(lots, pack) {
  const got = new Map((Array.isArray(lots) ? lots : []).map((l) => [l?.label, l?.minimumMinor ?? null]));
  const wrong = [];
  let own = 0;
  for (const l of pack.lots ?? []) {
    const want = l.lot_minimum_usd ? Math.round(Number(l.lot_minimum_usd) * 100) : null;
    if (want !== null) own++;
    if (!got.has(l.lot_label) || got.get(l.lot_label) !== want) wrong.push({ lot: l.lot_label, want, got: got.has(l.lot_label) ? got.get(l.lot_label) : "absent" });
  }
  return { ok: (pack.lots ?? []).length > 0 && wrong.length === 0, own, wrong };
}

/** Lots counted by category, in the pack's category order. */
export function lotCounts(pack) {
  const counts = new Map((pack.settings?.campaign?.categories ?? []).map((c) => [c.id, 0]));
  for (const l of pack.lots) counts.set(l.category_id, (counts.get(l.category_id) ?? 0) + 1);
  return Object.fromEntries(counts);
}

/** The value target a blank target derives to (Q12): the sum of the lots' minimums, in minor units. */
export function derivedValueTargetMinor(pack) {
  const cats = new Map((pack.settings?.campaign?.categories ?? []).map((c) => [c.id, c.minimumMinor]));
  return pack.lots.reduce((sum, l) => sum + (l.lot_minimum_usd ? Number(l.lot_minimum_usd) * 100 : cats.get(l.category_id) ?? 0), 0);
}

/**
 * The campaign's settings for the rehearsal, from the pack, with the corrections later rulings made. Returns
 * `{ settings, provisional }`: each provisional entry names the field, the value used, and why.
 *
 * opts.closesOn       the close date (the pack has none: TEST DATA)
 * opts.approvals      { recordedBy, recordedAt, note } (R33; the pack says the village's are in place)
 * opts.legalSwitchOn  the cash-tokens dial (R35); default the pack's
 */
export function campaignSettings(pack, opts = {}) {
  const c = pack.settings?.campaign ?? {};
  const dials = pack.settings?.moneyDials ?? {};
  const provisional = [];
  const say = (field, value, why) => provisional.push({ field, value, why });

  // R29 item 7 and R30: four tallies, offered and confirmed public; the public basis reads confirmed. The pack's
  // `publicBasis: "shortlisted"` predates both (its own _sources says so).
  const tiers = pack.settings?.publicTallies ?? {};
  const publicTallies = {
    offered: tiers.offered ? tiers.offered === "public" : true,
    shortlisted: tiers.shortlisted ? tiers.shortlisted === "public" : false,
    confirmed: tiers.confirmed ? tiers.confirmed === "public" : true,
    delivered: tiers.delivered ? tiers.delivered === "public" : false,
  };
  let publicBasis = c.publicBasis ?? "confirmed";
  if (publicBasis !== "confirmed") {
    say("publicBasis", "confirmed", `the pack says ${publicBasis}; R30 reads S8's public basis as confirmed since R29 item 7 made shortlisted admin-only`);
    publicBasis = "confirmed";
  }
  const closesOn = opts.closesOn ?? c.closesOn ?? null;
  if (!c.closesOn) say("closesOn", closesOn, "the pack has no close date (Q22); TEST DATA");
  // The contract's names (v1.2 model.ts LOT_ASSIGNMENTS): "first-come" or "steward".
  const lotAssignment = /first.?come/.test(String(pack.settings?.lotAssignment ?? "")) || c.completionTieBreak ? "first-come" : "steward";
  const approvals = opts.approvals ?? null;
  if (approvals) say("approvals", approvals.note, "R33: the village's approvals are in place; the rehearsal records them as its steward (TEST DATA who and when)");
  const legalSwitchOn = opts.legalSwitchOn ?? dials[LEGAL_SWITCH_KEY] === true;

  const settings = {
    mode: c.mode ?? "lots",
    currency: c.currency ?? "USD",
    valuePerSeatMinor: c.valuePerSeatMinor ?? 0,
    categories: (c.categories ?? []).map((k) => ({ id: k.id, label: k.label, minimumMinor: k.minimumMinor })),
    lots: [], // the lots come in through the room's CSV import, as drafts a steward confirms (R23)
    minCashPerPlaceMinor: c.minCashPerPlaceMinor ?? 0,
    maxYears: c.maxYears ?? 7,
    targets: { valueMinor: c.targets?.valueMinor ?? null, cashMinor: c.targets?.cashMinor ?? null, seats: c.targets?.seats ?? 0 },
    acceptFloors: { valueMinor: c.acceptFloors?.valueMinor ?? null, cashMinor: c.acceptFloors?.cashMinor ?? null },
    minRoleYears: c.minRoleYears ?? 1,
    confirmWindowDays: c.confirmWindowDays ?? 14,
    publicBasis,
    publicTallies,
    behindAfterDays: c.behindAfterDays ?? null,
    lotAssignment,
    assignmentCriteria: null,
    commentWindowDays: c.commentWindowDays ?? null,
    approvals,
    closesOn,
    extendedTo: c.extendedTo ?? null,
    publicFloor: c.publicFloor ?? 3,
    tokensPerUnit: c.tokensPerUnit ?? dials.tokensPerDollarOfValue ?? null,
    // R36, the contract's ValueTable.cashVoicePct: the percent of the work-Voice scale one unit of cash earns.
    cashVoicePct: dials[CASH_VOICE_KEY] ?? null,
  };
  const dialValues = {
    cashTokensOn: legalSwitchOn,
    cashVoicePct: dials[CASH_VOICE_KEY] ?? null,
  };
  return { settings, dials: dialValues, village: pack.settings?.village ?? {}, clock: villageClock(pack), valuationModel: pack.settings?.valuationModel ?? null, provisional };
}

/**
 * The village's clock, the season document's zone every crowdpool date reads (`villageTimezone()`): the pack's
 * `season.timezone`, else its village zone, else null (the platform's UTC stays, and dates read "UTC time").
 */
export function villageClock(pack) {
  const s = pack.settings ?? {};
  return s["season.timezone"] ?? s.season?.timezone ?? s.village?.timezone ?? null;
}

/**
 * The Voice one cash record should earn, in Voice's minor units, worked out from R36's words and nothing of the
 * app's: the cash in whole units of its currency, times the model's Voice per unit, at the village's percent,
 * floored at Voice's decimals. The pack's README: $100 at 1 Voice per dollar and 10% is 10 Voice.
 */
export function cashVoiceMinorExpected({ amountMinor, cashDigits = 2, voicePerUnit, pct, voiceDecimals }) {
  if (![amountMinor, voicePerUnit, pct, voiceDecimals].every(Number.isFinite)) return null;
  const voice = (amountMinor / 10 ** cashDigits) * voicePerUnit * (pct / 100);
  return Math.floor(voice * 10 ** voiceDecimals + 1e-9);
}

/**
 * The roles the pack records a band for, as the role editor saves them (POST /api/org/role-edit/:id): the band's
 * TOP as the card's pay ceiling (a ceiling is one figure, never a range: shared/roleCardSections.ts PayCeiling) and
 * the minimum commitment. Matched to the village's seeded roles by name.
 */
export function bandedRoles(roles) {
  return roles
    .filter((r) => r.band_high_usd_per_moon)
    .map((r) => ({
      id: r.role_id,
      name: r.role_name,
      ceiling: { amount: Number(r.band_high_usd_per_moon), currency: "USD", per: "moon" },
      bandLow: Number(r.band_low_usd_per_moon) || null,
      commitmentMin: r.commitment_min_pct ? Number(r.commitment_min_pct) : null,
      source: r.band_source,
    }));
}

/** Moons a year, as the contract counts a role paid by the moon (shared/crowdpool/value.ts). */
export const MOONS_A_YEAR = 12.37;

/**
 * A role's value at a commitment over years, in minor units, the way the contract's roleValueMinor works it for a
 * band paid by the moon: the ceiling at that commitment, times moons a year, times years, floored once. Used only to
 * choose test offers that land where a journey needs them (over or under a minimum); the SERVER's figure is the one
 * the walk asserts against.
 */
export function roleValueMinorEstimate(ceilingPerMoon, commitmentPct, years) {
  return Math.floor(ceilingPerMoon * 100 * (commitmentPct / 100) * MOONS_A_YEAR * years);
}

/**
 * The smallest commitment, in tens of percent from `fromPct`, at which a band reaches `minimumMinor` in `years`.
 * Null when not even 100% reaches it.
 */
export function commitmentToReach(ceilingPerMoon, minimumMinor, years, fromPct = 10) {
  for (let pct = Math.max(10, Math.ceil(fromPct / 10) * 10); pct <= 100; pct += 10) {
    if (roleValueMinorEstimate(ceilingPerMoon, pct, years) >= minimumMinor) return pct;
  }
  return null;
}

/** Every test person's password on the throwaway village. */
export const PASSWORD = "RehearsalPerson123!"; // module-review-ok: a test password on a scratch schema, never a real credential

/**
 * The test accounts, TEST DATA, all on example.test. `journey` names the journey that owns the account, so the
 * report can say which account showed which defect. Nobody here is a real person.
 */
export const PEOPLE = [
  { key: "steward", name: "Sol Steward", journey: "D", holds: "the crowdpool steward role (crowdpool.manage), not an admin" },
  { key: "signer", name: "Tess Signer", journey: "B", holds: "a cash sign-off role, the second key (never the recorder or the person)" },
  { key: "cashOnly", name: "Cass Cash", journey: "A", holds: "nothing; offers cash alone" },
  { key: "mixed", name: "Mira Mixed", journey: "B", holds: "the village's token already (R25) before offering" },
  { key: "rolesOnly", name: "Rio Roles", journey: "C", holds: "nothing; offers a role alone on a village lot" },
  { key: "supporter", name: "Noa Supporter", journey: "C", holds: "nothing; a supporter offer with no lot (Q15)" },
  { key: "below", name: "Bo Below", journey: "E", holds: "nothing; an offer under its lot's minimum" },
  { key: "household", name: "Hana Hart", journey: "E", holds: "nothing; makes a household offer with Hugo Hart" },
  { key: "org", name: "Olu Orchard", journey: "E", holds: "nothing; offers for an organisation, Orchard Co-op" },
  { key: "lapser", name: "Lou Lapse", journey: "E", holds: "nothing; is accepted and never confirms" },
  { key: "withdrawer", name: "Will Withdraw", journey: "E", holds: "nothing; withdraws a sent offer" },
  { key: "first", name: "Ada First", journey: "E", holds: "nothing; wants the same lot as Ben Second, sends first" },
  { key: "second", name: "Ben Second", journey: "E", holds: "nothing; wants the same lot as Ada First, sends second" },
  { key: "waitlisted", name: "Wren Waitlist", journey: "E", holds: "nothing; the offer after every lot is taken" },
  { key: "mover", name: "Max Mover", journey: "E", holds: "nothing; sends early for a village lot, then moves to a pricier category (R42)" },
];

/** A person's address on example.test, from their name. */
export function emailOf(person) {
  return `${person.name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@example.test`;
}

/** The filler accounts that take every remaining lot for the waitlist edge: `filler.NNN@example.test`. */
export function fillerPeople(n) {
  return Array.from({ length: n }, (_, i) => ({ key: `filler${String(i + 1).padStart(3, "0")}`, name: `Filler ${String(i + 1).padStart(3, "0")}`, journey: "E", holds: "nothing; takes one lot so the next offer meets a full village" }));
}
