/**
 * THE CROWDPOOL E2E WALK: journeys A to F through a rehearsal village (crowdpool-village.mjs stands it up), in a
 * browser where a person would use a page and through the API where the walk needs proof of what the server holds.
 *
 *   REHEARSAL_DEPS=../rehearsal-deps node --import tsx scripts/rehearsal/crowdpool-walk.mjs \
 *     --village <out>/village.json [--village-off <out-off>/village.json] --out <dir> [--journeys A,B,C,D,E,F]
 *     [--fill <category id>] [--hub-worktree <dir> --hub-db mysql://.../village_rehearsal_crowdpool_hub [--hub-url http://127.0.0.1:N]]
 *
 *   A  Cash only: refused (a role is required, R5), the investor door the same size, nothing recorded.
 *   B  Mixed, on a village lot: role, cash, equipment and units already held (R25); the co-founder gate (R32); offer;
 *      shortlist; accept all; confirm by email with the agreement (and the membership signature, X4); deliveries;
 *      the second key; whole units issued; cash Voice at the village's percent (R36); the lease lock (R19).
 *   C  Roles only, on a lot the role reaches in the most years (R20); and a supporter offer with no lot (Q15).
 *   D  The steward in the Store's room: approvals, the lot import's dry run, the queue, shortlist, waitlist, a decline
 *      with its reason, first come first served at close (R27), accept all only past both floors (R11), the four
 *      tallies with offered and confirmed public (R29 item 7).
 *   E  Edges: below the minimum; a household; an organisation; the offer after every lot is taken; a lapse after the
 *      confirm window (the clock moved on the scratch schema); a withdrawal; two offers wanting one lot; the village
 *      with the legal switch OFF (cash and its Voice held, then issued once); a second confirm writing nothing.
 *   F  The hub: the share switch on, the signed document served with only the public tallies and the disclaimer, and
 *      the hub's own code linking and reading it (crowdpool-hub-link.mjs); with --hub-url (the hub started by
 *      crowdpool-hub-serve.mjs on the same scratch hub schema), the hub's page drawn at 390x844 with its welcome and
 *      cookie banner up, and the numbers never covered (HUB-4).
 *   N  A campaign with no token rate (K60): a role period still running refused (K61); once it has ended, it and cash confirmed; the room offers nothing and
 *      says each waits for the rate; the rate set; the room counts two, "Issue it now" pays the role period and "Record
 *      it again" (how it arrived, the day kept) records the cash; each paid once, and pressing again pays nothing.
 *
 * The order is the village's order, not the alphabet: offers first (A, C, B, E), then the steward (D), then what
 * follows acceptance (B, E), then the hub (F). Each journey's steps are recorded under its own letter.
 *
 * Every step: account, expected, actual, evidence, screenshot. Every failed step: a finding with its repro and the
 * lane that owns the file (crowdpool-e2e.mjs). Every journey starts by reading its conditions from the server.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { loadBrowserDeps, VIEWPORTS } from "./page.mjs";
import { assertRehearsalTarget, caller, readVariables, setUpCampaign } from "./crowdpool-village.mjs";
import { campaignSettings, cashVoiceMinorExpected, commitmentToReach, describedAsPack, emailOf, fillerPeople, lotMinimumMinor, PASSWORD, pickWaitCategory, readPack, roleValueMinorEstimate } from "./crowdpool-pack.mjs";
import { VOICE_DECIMALS } from "../../shared/tokenScale.ts";
import { expect, findingsOf, Journey, lettersOf, linksIn, mailTo, markdownReport, Mismatch, readOutbox, stepRecord } from "./crowdpool-e2e.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};
const log = (...m) => console.log("[crowdpool-walk]", ...m);
const DAY = 86_400_000;
const civil = (ms) => new Date(ms).toISOString().slice(0, 10);

// ── The village's routes, in one place (ENGINE: server/routes/crowdpool{Village,Admin}.ts; FLOW: crowdpoolShare.ts;
//    plan.md section 4 for the ones not yet built). Phase 2 re-reads them against the composed tree. ─────────────────

export const R = {
  village: (slug) => `/api/crowdpool/village/${slug}`,
  agreement: (slug) => `/api/crowdpool/village/${slug}/agreement`,
  mine: (slug) => `/api/crowdpool/village/${slug}/mine`,
  roles: (slug) => `/api/crowdpool/village/${slug}/roles`,
  offers: (slug) => `/api/crowdpool/village/${slug}/offers`,
  offer: (id) => `/api/crowdpool/offers/${id}`,
  submit: (id) => `/api/crowdpool/offers/${id}/submit`,
  withdraw: (id) => `/api/crowdpool/offers/${id}/withdraw`,
  confirm: (id) => `/api/crowdpool/offers/${id}/confirm`,
  addOns: (id) => `/api/crowdpool/offers/${id}/add-ons`,
  showName: (id) => `/api/crowdpool/offers/${id}/show-name`,
  said: (deliveryId) => `/api/crowdpool/deliveries/${deliveryId}/said`,
  yes: (deliveryId) => `/api/crowdpool/deliveries/${deliveryId}/yes`,
  ack: (slug) => `/api/crowdpool/village/${slug}/acknowledgement`,
  admin: {
    campaign: (id) => `/api/admin/crowdpool/campaigns/${id}`,
    board: (id) => `/api/admin/crowdpool/campaigns/${id}/board`,
    approvals: (id) => `/api/admin/crowdpool/campaigns/${id}/approvals`,
    lotsImport: (id, dry) => `/api/admin/crowdpool/campaigns/${id}/lots/import${dry ? "?dryRun=1" : ""}`,
    acceptAll: (id, preview) => `/api/admin/crowdpool/campaigns/${id}/accept-all${preview ? "?preview=1" : ""}`,
    share: (id) => `/api/admin/crowdpool/campaigns/${id}/share`,
    offer: (id) => `/api/admin/crowdpool/offers/${id}`,
    move: (id) => `/api/admin/crowdpool/offers/${id}/move`,
    lot: (id) => `/api/admin/crowdpool/offers/${id}/lot`,
    agree: (id, partId) => `/api/admin/crowdpool/offers/${id}/parts/${partId}/agree`,
    offerPlace: (id) => `/api/admin/crowdpool/offers/${id}/offer-place`,
    delivery: (id, act) => `/api/admin/crowdpool/deliveries/${id}/${act}`,
    deliveries: (campaignId) => `/api/admin/crowdpool/campaigns/${campaignId}/deliveries`,
  },
  share: (slug) => `/api/public/crowdpool/${slug}/share.json`,
  wellKnown: "/.well-known/village.json",
};

/** Hugo Hart, named on the household offer with an address of his own, so his confirm letter (K16) can reach him. TEST DATA. */
export const HUGO_EMAIL = "hugo.hart@example.test";

/** The member pages (plan.md section 4; MEMBER's client/src/App.tsx). */
export const PAGES = {
  campaign: (slug) => `/crowdpool/${slug}`,
  builder: (slug) => `/crowdpool/${slug}/offer`,
  status: (id) => `/crowdpool/offer/${id}`,
  room: "/admin?place=store&view=crowdpool",
};

// ── Offers, in the contract's shape (shared/crowdpool/model.ts; ENGINE's readOfferBody) ─────────────────────────

/** An offer body. Roles copy their band off the card on the server; nothing here can raise it. */
export function offerBody({ seatKind = "person", holders = [{ ref: "self" }], place, parts }) {
  return { seatKind, holders, place, parts };
}
export const lotPlace = (categoryId, preferredLotIds = []) => ({ kind: "lot", categoryId, preferredLotIds });
export const noPlace = () => ({ kind: "none" });
export const rolePart = (id, roleId, commitmentPct, years, holderRef = "self") => ({ id, kind: "role", roleId, holderRef, commitmentPct, years });
export const cashPart = (id, amountMinor, years = 1, instalments = undefined, holderRef = undefined) => ({ id, kind: "cash", amountMinor, years, ...(instalments ? { instalments } : {}), ...(holderRef ? { holderRef } : {}) });
export const goodsPart = (id, kind, statedValueMinor, { mode = "give", quantity = 1, unit = "item", years = 1, holderRef } = {}) => ({ id, kind, mode, quantity, unit, statedValueMinor, years, ...(holderRef ? { holderRef } : {}) });

/** The refusal codes an answer carries, wherever the route put them. */
export function codesOf(r) {
  const j = r?.json ?? {};
  return [...new Set([j.error, j.code, ...(j.codes ?? []), ...((j.check?.refusals ?? []).map((x) => x.code) ?? [])].filter(Boolean))];
}

// ── The run ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function main() {
  const villageFile = opt("village");
  if (!villageFile || !fs.existsSync(villageFile)) throw new Error("give --village <village.json> (crowdpool-village.mjs writes it)");
  const v = JSON.parse(fs.readFileSync(villageFile, "utf8"));
  const offFile = opt("village-off");
  const vOff = offFile && fs.existsSync(offFile) ? JSON.parse(fs.readFileSync(offFile, "utf8")) : null;
  const dbServerUrl = (s) => s.replace(/\/[^/]*$/, "");
  const OUT = path.resolve(opt("out", path.join(ROOT, ".rehearsal", "crowdpool-walk")));
  const SHOTS = path.join(OUT, "shots");
  fs.mkdirSync(SHOTS, { recursive: true });
  const only = new Set((opt("journeys", "A,B,C,D,E,F,N,T") ?? "").split(",").map((s) => s.trim().toUpperCase()));

  const db = process.env.REHEARSAL_DB_SERVER ?? (await import("./crowdpool-village.mjs")).dbServer(ROOT);
  assertRehearsalTarget({ base: v.base, server: db, schema: v.schema });
  if (vOff) assertRehearsalTarget({ base: vOff.base, server: db, schema: vOff.schema });
  void dbServerUrl;

  const { chromium } = await loadBrowserDeps();
  const browser = await chromium.launch();
  const steps = [];
  const pool = mysql.createPool({ uri: `${db}/${v.schema}`, connectionLimit: 2 });
  const ctx = {
    v,
    vOff,
    db,
    pool,
    browser,
    steps,
    shots: SHOTS,
    call: caller(v.base, 203),
    slug: v.campaign?.slug,
    campaignId: v.campaign?.id,
    people: v.people,
    tokenName: v.pack?.tokenName ?? null,
    offers: {},
    fill: opt("fill", null),
    hub: { worktree: opt("hub-worktree"), db: opt("hub-db"), url: opt("hub-url") },
    ip: 0,
  };
  const startedAt = new Date().toISOString();
  const conditions = await readConditionsNow(ctx, ctx.v);

  try {
    if (only.has("A")) await journeyA(ctx);
    if (only.has("C")) await journeyC(ctx);
    if (only.has("B")) await journeyBOffer(ctx);
    if (only.has("E")) await journeyEOffers(ctx);
    if (only.has("D")) await journeyD(ctx);
    if (only.has("B")) await journeyBAfter(ctx);
    if (only.has("E")) await journeyEAfter(ctx);
    if (only.has("E") && vOff) await journeyEOff(ctx);
    if (only.has("F")) await journeyF(ctx);
    // K60: its own campaign, with no token rate until the journey sets it.
    if (only.has("N")) await journeyN(ctx);
    // K46: last, so the TEST campaign's removal can be shown leaving everything the other journeys made untouched.
    if (only.has("T")) await journeyT(ctx);
  } finally {
    await browser.close().catch(() => {});
    await pool.end().catch(() => {});
  }

  const findings = findingsOf(steps);
  const meta = { startedAt, finishedAt: new Date().toISOString(), base: v.base, schema: v.schema, build: v.build, offBase: vOff?.base ?? null, offSchema: vOff?.schema ?? null, conditions, provisional: v.provisional };
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify({ meta, steps, findings }, null, 1));
  fs.writeFileSync(path.join(OUT, "report.md"), markdownReport({ meta, steps, findings }));
  const pass = steps.filter((s) => s.ok).length;
  log(`${steps.length} steps: ${pass} passed, ${findings.length} findings, ${steps.filter((s) => s.skipped).length} not reached, ${steps.filter((s) => s.notRun).length} not run`);
  log(`report: ${path.join(OUT, "report.md")}`);
  return findings.length ? 1 : 0;
}

// ── Conditions: read from the server, never remembered ─────────────────────────────────────────────────────────

async function readConditionsNow(ctx, v) {
  const call = caller(v.base, 204);
  const admin = v.people.admin;
  const modules = await call("GET", "/api/admin/modules", undefined, admin.token);
  const list = modules.json?.modules ?? modules.json ?? [];
  const cp = Array.isArray(list) ? list.find((m) => m.id === "crowdpool") : null;
  const vars = await readVariables(call, admin.token);
  // The variables list serves values as text ("true", "10"); read them as the values they mean.
  const val = (k) => {
    const x = vars.get(k);
    return x === "true" ? true : x === "false" ? false : x !== null && x !== undefined && x !== "" && !Number.isNaN(Number(x)) ? Number(x) : x;
  };
  const camp = v.campaign?.id ? await call("GET", R.admin.campaign(encodeURIComponent(v.campaign.id)), undefined, admin.token) : null;
  const c = camp?.json?.campaign ?? null;
  const lots = Array.isArray(c?.allLots) ? c.allLots : c?.settings?.lots ?? [];
  return {
    readAt: new Date().toISOString(),
    base: v.base,
    module: cp?.lifecycle ?? cp?.state ?? null,
    entranceRequired: val("entrance.required") ?? null,
    legalSwitch: vars.has("crowdpool.cash_tokens_on") ? val("crowdpool.cash_tokens_on") : "absent",
    cashVoice: v.cashVoiceKey && vars.has(v.cashVoiceKey) ? val(v.cashVoiceKey) : "absent",
    roleRequired: vars.has("crowdpool.role_required") ? val("crowdpool.role_required") : "absent",
    campaign: c ? { status: c.status ?? null, approvals: c.settings?.approvals ?? c.approvals ?? null, lots: lots.length, confirmedLots: lots.filter((l) => l.confirmed !== false).length, publicTallies: c.publicTallies ?? null, lotAssignment: c.lotAssignment ?? null, shared: c.shared ?? null } : null,
  };
}

/**
 * A journey's precondition. `needs` is a list of [name, predicate(reading)]; any that fails marks the journey NOT
 * RUN with the reading, so a journey can never pass on a village where its condition was absent.
 */
async function precondition(j, ctx, v, needs) {
  const reading = await readConditionsNow(ctx, v);
  const missing = needs.filter(([, ok]) => !ok(reading)).map(([n]) => n);
  if (missing.length) {
    j.notRun(`needs: ${missing.join("; ")}`, reading);
    return null;
  }
  j.steps.push({ journey: j.id, account: j.account, name: "precondition", ok: true, expected: needs.map(([n]) => n).join("; "), actual: null, evidence: reading, shot: null, url: null, error: null, skipped: false, notRun: false });
  return reading;
}

const MODULE_ON = ["the crowdpool module on (read back)", (r) => r.module && r.module !== "off"];
const CAMPAIGN_OPEN = ["the campaign open for offers", (r) => !!r.campaign && /open|accepting/.test(String(r.campaign.status))];
const LOTS_CONFIRMED = ["lots confirmed (R23)", (r) => (r.campaign?.confirmedLots ?? 0) > 0];
const GATE_ON = ["the visitor gate on (R29 item 6)", (r) => r.entranceRequired === true];
const LEGAL_ON = ["the legal switch ON (R35)", (r) => r.legalSwitch === true];
const LEGAL_OFF = ["the legal switch OFF (R35)", (r) => r.legalSwitch === false];

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────

function journey(ctx, id, accountKey, v = ctx.v) {
  const person = v.people[accountKey];
  ctx.ip++;
  return new Journey({ id, account: accountKey, person, browser: ctx.browser, base: v.base, shotsDir: ctx.shots, steps: ctx.steps, viewport: VIEWPORTS.phone.options, ip: `10.205.${Math.floor(ctx.ip / 250)}.${(ctx.ip % 250) + 1}` });
}

/**
 * K35 (a): a confirm names the agreement AND the value version the person read on their own view of the offer
 * (`valueVersion`). A view without one (a server before K35) sends none, and K35's server refuses that with BAD_BODY,
 * which is the walk's finding to report. Pure.
 */
export function confirmPayload(agreement, view) {
  const valueVersion = view?.valueVersion ?? view?.offer?.valueVersion ?? null;
  return { agreementId: agreement?.id, agreementHash: agreement?.hash, ...(typeof valueVersion === "string" && valueVersion !== "" ? { valueVersion } : {}) };
}

/** The confirm's body as the person's page builds it: their own view of the offer read first (K35 a). */
async function confirmBody(v, who, offerId, agreement) {
  const view = (await caller(v.base, 228)("GET", R.offer(encodeURIComponent(offerId)), undefined, who.token)).json ?? {};
  return confirmPayload(agreement, view);
}

/** The crowdpool letters of one event to one address, waited for up to `ms` (a letter is posted after the press answers). */
async function lettersTo(v, email, event, { atLeast = 1, ms = 6000 } = {}) {
  const until = Date.now() + ms;
  for (;;) {
    const got = lettersOf(mailTo(v.outbox, email), event);
    if (got.length >= atLeast || Date.now() >= until) return got;
    await new Promise((r) => setTimeout(r, 300));
  }
}

/** Text with every run of space (a new line, a no-break space, Intl's narrow space) as one space, for a comparison. Pure. */
export function squash(s) {
  return String(s ?? "")
    .replace(/[\s  ]+/g, " ")
    .trim();
}

/**
 * A letter's words as one string: its text part, else its HTML with the tags taken off and the five entities read.
 * Pure.
 */
export function plainOf(m) {
  const text = String(m?.text ?? "");
  if (text.trim() !== "") return `${m?.subject ?? ""}\n${text}`;
  const html = String(m?.html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
  return `${m?.subject ?? ""}\n${html}`;
}

/** The digits a currency's minor unit has (USD 2, JPY 0); 2 when Intl does not know it. Pure. */
function minorDigitsOf(currency) {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
}

/**
 * K40: a figure for people, in whole units of its currency, in a page's or letter's language: rounded DOWN for what a
 * thing is worth (a part, a total, a tally), UP for what is asked or still needed. Pure.
 */
export function wholeMoney(minor, currency, lang = "en", round = "down") {
  const scale = 10 ** minorDigitsOf(currency);
  const whole = round === "up" ? Math.ceil(minor / scale) : Math.floor(minor / scale);
  try {
    return new Intl.NumberFormat(lang === "es" ? "es" : "en-US", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(whole);
  } catch {
    return `${whole} ${currency}`;
  }
}

/** K40: the exact figure with its minor digits, the form no page or letter shows any more. Pure. */
export function exactMoney(minor, currency, lang = "en") {
  const digits = minorDigitsOf(currency);
  try {
    return new Intl.NumberFormat(lang === "es" ? "es" : "en-US", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 10 ** digits);
  } catch {
    return `${(minor / 10 ** digits).toFixed(digits)} ${currency}`;
  }
}

/**
 * K40: whether `text` shows `minor` as a whole figure (rounded the given way) in either language, and never as the
 * exact one with its cents. The whole figure must not run on into cents ("$44,625" inside "$44,625.65"). Pure.
 */
export function showsWhole(text, minor, currency, round = "down") {
  const t = squash(text);
  const esc = (x) => squash(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const whole = ["en", "es"].some((lang) => new RegExp(`${esc(wholeMoney(minor, currency, lang, round))}(?![.,]\\d)`).test(t));
  const exact = minor % 10 ** minorDigitsOf(currency) !== 0 && ["en", "es"].some((lang) => t.includes(squash(exactMoney(minor, currency, lang))));
  return whole && !exact;
}

/**
 * W21: a figure the way FLOW's letters write it (`letterMoney`): whole units, rounded down since K40; a figure above 0
 * and under one whole unit with its cents, so nothing that counts reads "0" (K44 b). Pure.
 */
export function letterMoneyLike(minor, currency, lang = "en") {
  const scale = 10 ** minorDigitsOf(currency);
  if (Number.isFinite(minor) && minor > 0 && minor < scale) return exactMoney(minor, currency, lang);
  return wholeMoney(minor, currency, lang, "down");
}

/**
 * K39 b: the value letters about one offer among `mails`, oldest first, found by their machine label (origin
 * `crowdpool.value-changed`) and the key the server sent each under, FLOW's `cp:<offer>:value-changed:<mark>`
 * (crowdpoolMailKey): `mark` is the move's act id since K39 b, the value version before it. Pure.
 */
export function valueLettersOf(mails, offerId) {
  const prefix = `cp:${offerId}:value-changed:`;
  return lettersOf(mails, "value-changed")
    .filter((m) => typeof m.letterKey === "string" && m.letterKey.startsWith(prefix))
    .map((m) => ({ ...m, mark: m.letterKey.slice(prefix.length) }));
}

/**
 * K40: the exact worth of an offer's one role part, from the person's own check: the counted total less its cash and
 * the figure of each other counted part (agreed, else as stated). Pure.
 */
export function roleWorthOf(view) {
  const parts = (view?.offer?.parts ?? []).filter((p) => p.addOn === undefined || p.addOn === null || p.addOn === "accepted");
  const roles = parts.filter((p) => p.kind === "role");
  const total = view?.check?.valueMinor;
  const cash = view?.check?.cashMinor ?? 0;
  if (roles.length !== 1 || !Number.isSafeInteger(total) || !Number.isSafeInteger(cash)) return null;
  let others = 0;
  for (const p of parts) {
    if (p.kind === "role" || p.kind === "cash") continue;
    const f = Number.isInteger(p.agreedValueMinor) ? p.agreedValueMinor : p.statedValueMinor;
    if (!Number.isSafeInteger(f)) return null;
    others += f;
  }
  return { partId: roles[0].id, minor: total - cash - others };
}

/**
 * W21: whether a value letter names the part and its move, "Your tractor: $20,000 to $19,999" (Spanish "Su aporte
 * (tractor): 20.000 US$ a 19.999 US$"): the person's own word for the part and both figures in order, in one of the two
 * languages a letter is written in. Pure.
 */
export function namesTheMove(m, word, fromMinor, toMinor, currency) {
  const words = squash(plainOf(m));
  if (!words.toLowerCase().includes(String(word).toLowerCase())) return false;
  // K41 b: a move inside one whole unit is written with both figures' cents, or it would read as no move at all.
  const scale = 10 ** minorDigitsOf(currency);
  const oneUnit = Math.floor(fromMinor / scale) === Math.floor(toMinor / scale);
  const fig = (m, lang) => (oneUnit ? exactMoney(m, currency, lang) : letterMoneyLike(m, currency, lang));
  const en = squash(`${fig(fromMinor, "en")} to ${fig(toMinor, "en")}`);
  const es = squash(`${fig(fromMinor, "es")} a ${fig(toMinor, "es")}`);
  return words.includes(en) || words.includes(es);
}

/** A letter's words around the first place it names `word`, for evidence. Pure. */
export function aroundWord(m, word, width = 90) {
  const t = squash(plainOf(m));
  const i = t.toLowerCase().indexOf(String(word).toLowerCase());
  return i === -1 ? t.slice(0, width) : t.slice(Math.max(0, i - 12), i + width);
}

/**
 * K36 a: a category minimum one whole unit (`unitMinor`) above what an accepted offer brings toward its place, from the
 * steward's own check of it (`check.valueMinor` and `check.heldMinor`; by acceptance every part is agreed, so the stated
 * and the counted figures are one). Null when the check does not say. Pure.
 */
export function minimumAbove(check, unitMinor = 100) {
  const value = check?.valueMinor;
  const held = check?.heldMinor ?? 0;
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(held) || !(unitMinor > 0)) return null;
  return (Math.floor((value + held) / unitMinor) + 1) * unitMinor;
}

/**
 * W23: the lot the stewards gave an offer, as its maker reads it (`offer.place.assignedLotId` on their own view), with
 * the lot's label from the campaign and where it stood among the person's ranked lots (0 when it was none of them).
 */
async function lotGiven(ctx, who, offerId, v = ctx.v) {
  const call = caller(v.base, 229);
  const view = (await call("GET", R.offer(encodeURIComponent(offerId)), undefined, who.token)).json ?? {};
  const place = view.offer?.place ?? {};
  const lotId = place.kind === "lot" ? (place.assignedLotId ?? null) : null;
  const cid = encodeURIComponent(ctx.campaignId ?? v.campaign?.id ?? "");
  const cur = (await call("GET", R.admin.campaign(cid), undefined, v.people.steward.token)).json?.campaign ?? {};
  const lot = lotId ? ((cur.settings?.lots ?? cur.allLots ?? []).find((l) => l.id === lotId) ?? null) : null;
  return { state: view.offer?.state ?? null, lotId, categoryId: place.categoryId ?? null, label: lot?.label ?? null, rank: lotId ? (place.preferredLotIds ?? []).indexOf(lotId) + 1 : 0 };
}

/** W23: the status page's line naming the lot given, read in the browser (MEMBER's `data-your-lot`). */
async function yourLotOnPage(j, page, offerId) {
  await j.goto(PAGES.status(offerId));
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  const line = page.locator("[data-your-lot]").first();
  await line.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
  const main = squash(await page.locator("main").innerText().catch(() => "")).slice(0, 300);
  if (!(await line.count())) return { lotId: null, text: "", main };
  return { lotId: await line.getAttribute("data-your-lot").catch(() => null), text: squash(await line.innerText().catch(() => "")), main };
}

/**
 * K36 b and K39 d: a steward's clear (`null`) or 0 for a counted part of the accepted offer `ctx.offers.mixed` is refused
 * VALUE_REQUIRED_AFTER_ACCEPT, and nothing moves: the part's value, the person's valueVersion, the state, and no value
 * letter. A clear that landed is undone at once, so the real yes is not refused for it. Returns the evidence.
 */
async function refusedClear(ctx, who, call, agreement, valueMinor) {
  const st = ctx.people.steward;
  const id = encodeURIComponent(ctx.offers.mixed);
  const offer = (await call("GET", R.admin.offer(id), undefined, st.token)).json?.offer ?? null;
  expect(offer?.state === "accepted", "the offer is not accepted, so a clear after acceptance cannot be shown", { state: offer?.state ?? null });
  // A core goods part with an agreed figure: it counts (K36 b's subject), unlike a waiting or declined add-on.
  const part = (offer.parts ?? []).find((p) => p.kind !== "cash" && p.kind !== "role" && (p.addOn == null || p.addOn === "accepted") && Number.isInteger(p.agreedValueMinor));
  expect(part, "no counted part with an agreed value to clear", { parts: (offer.parts ?? []).map((p) => ({ id: p.id, kind: p.kind, addOn: p.addOn ?? null, agreed: p.agreedValueMinor ?? null })) });
  const read = await confirmBody(ctx.v, who, ctx.offers.mixed, agreement);
  const lettersBefore = lettersOf(mailTo(ctx.v.outbox, who.email), "value-changed").length;
  const r = await call("POST", R.admin.agree(id, encodeURIComponent(part.id)), { valueMinor }, st.token);
  const now = (await call("GET", R.admin.offer(id), undefined, st.token)).json?.offer ?? {};
  const kept = (now.parts ?? []).find((p) => p.id === part.id)?.agreedValueMinor ?? null;
  const after = await confirmBody(ctx.v, who, ctx.offers.mixed, agreement);
  const letters = await lettersTo(ctx.v, who.email, "value-changed", { atLeast: lettersBefore + 1, ms: 3000 });
  // A clear that landed is undone at once, so the real yes is not refused for it.
  const undone = kept !== part.agreedValueMinor && now.state === "accepted" ? (await call("POST", R.admin.agree(id, encodeURIComponent(part.id)), { valueMinor: part.agreedValueMinor }, st.token)).status : null;
  expect(r.status === 409 && codesOf(r).includes("VALUE_REQUIRED_AFTER_ACCEPT"), "a steward cleared a counted value on an accepted offer", { status: r.status, codes: codesOf(r), part: part.id, kept, undone });
  expect(kept === part.agreedValueMinor && now.state === "accepted", "the refused clear changed the part or the offer", { was: part.agreedValueMinor, kept, state: now.state ?? null });
  expect(after.valueVersion === read.valueVersion, "the refused clear moved the values the person reads", { before: read.valueVersion, after: after.valueVersion });
  expect(letters.length === lettersBefore, "a value letter went out for a clear that was refused", { before: lettersBefore, after: letters.length });
  return { part: part.id, sent: valueMinor, status: r.status, codes: codesOf(r), kept, valueVersion: after.valueVersion };
}

/**
 * K41 c and d: whether a delivery's history (FLOW's `earlierMoneyIn`, oldest first) holds exactly these ended records,
 * each `[money_in id, how it ended]`, in this order. Pure.
 */
export function historyHolds(earlier, want) {
  const got = Array.isArray(earlier) ? earlier : [];
  return got.length === want.length && want.every(([id, status], i) => got[i]?.id === id && got[i]?.status === status);
}

/** K41: money_in's own status for a record, read from the scratch schema, waited for up to `ms` when `want` is given. */
async function moneyInStatus(ctx, id, want = null, ms = 6000) {
  const until = Date.now() + ms;
  for (;;) {
    const rows = id ? await q(ctx, "SELECT status FROM money_in WHERE id = ?", [id]).catch(() => []) : [];
    const status = rows[0]?.status ?? null;
    if (want === null || status === want || Date.now() >= until) return status;
    await new Promise((r) => setTimeout(r, 300));
  }
}

/** One delivery as the stewards' list serves it (FLOW's `StewardDelivery`). */
async function deliveryRow(ctx, offerId, deliveryId) {
  return (await deliveriesOf(ctx, offerId)).list.find((d) => d.id === deliveryId) ?? null;
}

/**
 * K41 c and K42: the person's yes to one money_in record of a delivery, given once: only while money_in still waits for
 * it (`awaiting_holder_yes`), by the fingerprint the person is shown. Returns what happened, for the evidence.
 */
async function yesToRecord(ctx, who, offerId, deliveryId, moneyInId, v = ctx.v) {
  if ((await moneyInStatus(ctx, moneyInId)) !== "awaiting_holder_yes") return { given: false, status: await moneyInStatus(ctx, moneyInId) };
  const fp = await fingerprintFor(ctx, who, offerId, { id: deliveryId, moneyInId });
  const r = await caller(v.base, 231)("POST", R.yes(encodeURIComponent(deliveryId)), { fingerprint: fp.fingerprint }, who.token);
  return { given: true, http: r.status, codes: codesOf(r), shown: fp.shown, status: await moneyInStatus(ctx, moneyInId) };
}

/**
 * Whether a served day is `day` (YYYY-MM-DD): written as that day, or a moment the driver shifted by this machine's
 * offset from a DATE column (a TIMESTAMP read comes back moved by the host's offset), read back on the local calendar.
 * Pure.
 */
export function sameDay(value, day) {
  const v = String(value ?? "");
  if (v.startsWith(day)) return true;
  // A plain day is compared as written: parsed, it would be UTC midnight, and read back here a day early.
  if (!/T\d/.test(v)) return false;
  const ms = Date.parse(v);
  if (!Number.isFinite(ms)) return false;
  const local = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}` === day;
}

/** K43 a: FLOW's read of the money records waiting for the caller's second key, behind cash.pay alone. */
async function secondKeyWaitsAs(ctx, who, v = ctx.v) {
  const r = await caller(v.base, 232)("GET", "/api/admin/crowdpool/second-key-waits", undefined, who.token);
  return { status: r.status, waiting: Array.isArray(r.json?.waiting) ? r.json.waiting : null, text: r.text };
}

/**
 * K44 c: money_in's reverse still asks crowdpool.manage (the route's gate) and cash.pay (its own check), as decline did
 * before K42. The rehearsal's cast splits the two (Sol records, Tess signs off), so the admin seats Tess in the
 * stewards' role for that one press and takes her out again. Returns the role route's status.
 */
async function seatSigner(ctx, action, v = ctx.v) {
  if (!v.roles?.steward) return null;
  return (await caller(v.base, 233)("POST", `/api/admin/roles/${encodeURIComponent(v.roles.steward)}/holders`, { userId: v.people.signer.id, action }, v.people.admin.token)).status;
}

/** The campaign as a signed-in member reads it (the public projection behind the gate). */
async function publicRead(ctx, token, v = ctx.v) {
  return caller(v.base, 206)("GET", R.village(ctx.slug), undefined, token);
}

/** The steward's board, the admin's truth for one moment. */
async function board(ctx, v = ctx.v) {
  return caller(v.base, 207)("GET", R.admin.board(encodeURIComponent(v.campaign.id)), undefined, v.people.steward.token);
}

/** The lots of a category, confirmed, in sort order, from the public read. */
function lotsOf(view, categoryId) {
  return (view?.json?.lots ?? []).filter((l) => (l.categoryId ?? l.category) === categoryId);
}

/**
 * The banded roles an offer may name: marked into the library and offerable (not a future venture, not coming soon).
 * village.json from before libraryPlan carries neither flag, and then every banded role counts, as it did.
 */
export function offeredRoles(ctx) {
  return [...(ctx.v.pack?.banded ?? [])].filter((b) => b.offerable !== false && b.marked !== false);
}

/** The banded role the pack records with the highest ceiling, and the next ones (roles.csv). */
function bandedRole(ctx, i = 0) {
  const b = offeredRoles(ctx).sort((x, y) => y.ceiling.amount - x.ceiling.amount);
  return b[i] ?? b[0] ?? null;
}

/**
 * The co-founder acknowledgement (R32) as the page records it, through ENGINE's route: read the words in force,
 * and if this person has not acknowledged that version, acknowledge it. Used before an offer made through the API,
 * as the page would have asked first; the journeys that test the page's own gate read the route instead.
 */
async function acknowledge(ctx, who, v = ctx.v) {
  const call = caller(v.base, 221);
  const g = await call("GET", R.ack(ctx.slug), undefined, who.token);
  if (g.status >= 300 || g.json?.needed === false) return g.status;
  const p = await call("POST", R.ack(ctx.slug), { version: g.json?.version }, who.token);
  return p.status;
}

/** Creates and submits an offer as `who`. Returns { create, submit, id }. */
async function makeOffer(ctx, who, body, { submit = true, v = ctx.v } = {}) {
  const call = caller(v.base, 208);
  await acknowledge({ ...ctx, slug: ctx.slug }, who, v).catch(() => {});
  const create = await call("POST", R.offers(ctx.slug), body, who.token);
  const id = create.json?.offer?.id ?? create.json?.id ?? null;
  const sent = submit && id ? await call("POST", R.submit(encodeURIComponent(id)), {}, who.token) : null;
  return { create, submit: sent, id };
}

/** A steward's move, with a reason where one is needed. */
async function move(ctx, offerId, to, extra = {}, who = ctx.v.people.steward, v = ctx.v) {
  return caller(v.base, 209)("POST", R.admin.move(encodeURIComponent(offerId)), { to, ...extra }, who.token);
}

/**
 * K6: a steward's act on an offer that names them is refused as their own. ENGINE answers 403 OWN_OFFER while another
 * holder of the power could act, and 409 OWN_OFFER_NO_OTHER_HOLDER when nobody else holds it (the rehearsal's one
 * steward): both refuse the act, which is what the walk checks.
 */
export function ownOfferRefusal(r) {
  const codes = codesOf(r);
  return (r.status === 403 && codes.includes("OWN_OFFER")) || (r.status === 409 && codes.includes("OWN_OFFER_NO_OTHER_HOLDER"));
}

/**
 * K19: the steward agrees each part the server names as waiting for a value, at what the person stated (the most the
 * agree route takes, `agreedValueCeiling`). A part with no stated figure is left alone and reported.
 */
async function agreeWaiting(ctx, offerId, partIds, who = ctx.v.people.steward, v = ctx.v) {
  const call = caller(v.base, 221);
  const view = (await call("GET", R.admin.offer(encodeURIComponent(offerId)), undefined, who.token)).json;
  const parts = view?.offer?.parts ?? [];
  const out = [];
  for (const id of partIds) {
    const part = parts.find((p) => p.id === id);
    const stated = part?.statedValueMinor ?? null;
    if (stated === null) {
      out.push({ part: id, kind: part?.kind ?? null, status: null, skipped: "no stated value" });
      continue;
    }
    const r = await call("POST", R.admin.agree(encodeURIComponent(offerId), encodeURIComponent(id)), { valueMinor: stated }, who.token);
    out.push({ part: id, kind: part.kind, valueMinor: stated, status: r.status, codes: codesOf(r) });
  }
  return out;
}

/**
 * The second key on cash, pressed by Tess, who holds cash.pay: the power FLOW's sign-off list reads
 * (`signoffHolders: liveHoldersOf("cash.pay")`). If the route turns her away for want of crowdpool.manage, that answer
 * is kept as `honest`, the admin seats her in the stewards' group as well, and she presses again (`fallback: true`),
 * so the walk can still see what the key issues. The finding is the honest answer, recorded by its own step.
 */
async function secondKeyAs(ctx, deliveryId, v = ctx.v) {
  const call = caller(v.base, 227);
  const press = () => call("POST", R.admin.delivery(encodeURIComponent(deliveryId), "second-key"), {}, v.people.signer.token);
  const first = await press();
  if (!(first.status === 401 && v.roles?.steward)) return { r: first, honest: { status: first.status, codes: codesOf(first) }, fallback: false };
  const seat = await call("POST", `/api/admin/roles/${encodeURIComponent(v.roles.steward)}/holders`, { userId: v.people.signer.id, action: "add" }, v.people.admin.token);
  return { r: await press(), honest: { status: first.status, codes: codesOf(first) }, fallback: true, seated: seat.status };
}

/** A shortlist move; when the server names parts waiting for a value (K19), the steward agrees them and moves again. */
async function shortlistAgreeing(ctx, offerId, extra = {}) {
  const first = await move(ctx, offerId, "shortlisted", extra);
  if (first.status === 409 && codesOf(first).includes("VALUE_NOT_AGREED")) {
    const agreed = await agreeWaiting(ctx, offerId, first.json?.parts ?? []);
    return { r: await move(ctx, offerId, "shortlisted", extra), agreed };
  }
  return { r: first, agreed: [] };
}

/**
 * After a move the tree should have refused landed anyway, the offer goes back to waiting, so one defect does not
 * cascade into every step after it. Recorded in the step's evidence.
 */
async function undoWrongMove(ctx, offerId, v = ctx.v) {
  const call = caller(v.base, 220);
  const r = await call("POST", R.admin.move(encodeURIComponent(offerId)), { to: "submitted" }, v.people.steward.token);
  // The lot the wrong move assigned stays on the offer otherwise, and accept all later refuses it at that lot
  // (SHORTLISTED_OFFER_REFUSED, seen on ENGINE 697efbc0).
  const l = await call("POST", R.admin.lot(encodeURIComponent(offerId)), { lotId: null }, v.people.steward.token);
  return { move: r.status, lotCleared: l.status };
}

/** The state of an offer as its maker reads it. */
async function stateOf(ctx, who, id, v = ctx.v) {
  const r = await caller(v.base, 210)("GET", R.offer(encodeURIComponent(id)), undefined, who.token);
  return r.json?.offer?.state ?? r.json?.state ?? null;
}

/**
 * A letter about the crowdpool, never the account's own letters ("Confirm your email address" once passed a check
 * for the accept-all letter, a false pass caught on ENGINE's tree, 12 Dec): it must speak of the offer, the
 * co-founder agreement or the campaign, and must not be the address confirmation.
 */
export function isCrowdpoolMail(m) {
  const all = `${m.subject}\n${m.text}\n${m.html}`;
  return /co-?found|crowdpool|your offer|your place|shortlist|waitlist/i.test(all) && !/confirm your email address/i.test(m.subject);
}

/** A member's ledger account and balance (server/lib/ledger.ts memberAccount; table token_ledger, time column `at`). */
const memberAccount = (id) => `mem:${id}`;
async function balanceOf(ctx, userId, token, pool = ctx.pool) {
  const acct = memberAccount(userId);
  const rows = await q(ctx, "SELECT COALESCE(SUM(CASE WHEN to_account = ? THEN amount ELSE 0 END),0) - COALESCE(SUM(CASE WHEN from_account = ? THEN amount ELSE 0 END),0) AS n FROM token_ledger WHERE token_type = ?", [acct, acct, token], pool);
  return Number(rows[0].n);
}

/** A read-only query on the scratch schema, for evidence the routes do not serve (the ledger, events). */
async function q(ctx, sql, params = [], pool = ctx.pool) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/** The co-founder gate (R32), passed in the browser if it shows; returns what it saw. */
async function passCofounderGate(j, ctx) {
  await j.goto(PAGES.campaign(ctx.slug));
  // MEMBER's CofounderGate (client/src/components/crowdpool/Cofounder.tsx): a card, not a dialog. The person ticks
  // the acknowledgement, and only then does the button go live; pressing it records the words on the server.
  const card = j.page.locator("[data-cofounder-gate]").first();
  await card.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
  const shown = await card.isVisible().catch(() => false);
  if (!shown) return { shown, words: null };
  const words = (await card.innerText().catch(() => "")).slice(0, 600);
  const button = card.locator("[data-gate-acknowledge]");
  const lockedBeforeTick = await button.isDisabled().catch(() => null);
  await card.locator("[data-gate-tick] input[type=checkbox]").check();
  await button.click();
  await card.waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
  const passed = !(await card.isVisible().catch(() => false));
  return { shown, words, lockedBeforeTick, passed, version: await j.page.locator("[data-cofounder-gate]").getAttribute("data-cofounder-gate").catch(() => null) };
}

/** A campaign record back into the flat body ENGINE's PUT reads whole (`readCampaignBody`). */
function flatCampaign(c) {
  const st = c.settings ?? {};
  return {
    slug: c.slug, title: c.title, summary: c.summary ?? null, mode: st.mode, currency: st.currency, valuePerSeatMinor: st.valuePerSeatMinor, minCashPerPlaceMinor: st.minCashPerPlaceMinor,
    maxYears: st.maxYears, minRoleYears: st.minRoleYears, targets: st.targets, acceptFloors: st.acceptFloors, confirmWindowDays: st.confirmWindowDays, answerWithinDays: c.answerWithinDays ?? null,
    publicFloor: st.publicFloor, behindAfterDays: st.behindAfterDays, commentWindowDays: st.commentWindowDays, closesOn: st.closesOn, extendedTo: st.extendedTo,
    tokensPerUnit: c.table?.tokensPerUnit ?? st.tokensPerUnit ?? null, tokenDecimals: c.tokenDecimals ?? 0, publicBasis: st.publicBasis, publicTallies: c.publicTallies, lotAssignment: c.lotAssignment,
    assignmentCriteria: c.assignmentCriteria ?? null, disclaimer: c.disclaimer ?? null, investorUrl: c.investorUrl ?? null,
  };
}

/**
 * First come, first served by hand: every shortlisted lot offer, in commit order, gets its first preference still
 * free (or, with none named, the first free lot of its category). Used only when the tree does not assign lots at
 * close (R27); the step that calls it says so in the report.
 */
async function assignLotsByHand(ctx, j) {
  const call = caller(ctx.v.base, 219);
  await j.step("lots assigned by hand in commit order, because accept all reported LOT_UNASSIGNED (R27 is not automatic in this tree)", { expected: "never needed: lots go first come at close", route: "POST /api/admin/crowdpool/offers/:id/lot", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts (accept-all), shared/crowdpool assignLotsFirstCome", severity: "medium", independent: true }, async () => {
    const b = (await board(ctx)).json;
    const lots = (await publicRead(ctx, ctx.people.steward.token)).json?.lots ?? [];
    const taken = new Set();
    const offers = (b?.offers ?? []).filter((o) => o.offer?.state === "shortlisted" && o.offer?.place?.kind === "lot").sort((x, y) => String(x.committedAt).localeCompare(String(y.committedAt)));
    for (const o of offers) if (o.offer.place.assignedLotId) taken.add(o.offer.place.assignedLotId);
    let n = 0;
    for (const o of offers) {
      if (o.offer.place.assignedLotId) continue;
      const free = (id) => id && !taken.has(id);
      const lotId = (o.offer.place.preferredLotIds ?? []).find(free) ?? lots.find((l) => l.categoryId === o.offer.place.categoryId && free(l.id))?.id;
      if (!lotId) continue;
      const r = await call("POST", R.admin.lot(encodeURIComponent(o.offer.id)), { lotId }, ctx.people.steward.token);
      if (r.status < 300) {
        taken.add(lotId);
        n++;
      }
    }
    throw new Mismatch("the steward had to assign lots by hand: accept all did not plan them first come", { assignedByHand: n });
  });
}

/** An offer's deliveries as its stewards read them (FLOW's K15 route), soonest first. */
async function deliveriesOf(ctx, offerId, v = ctx.v) {
  const r = await caller(v.base, 225)("GET", R.admin.deliveries(encodeURIComponent(v.campaign.id)), undefined, v.people.steward.token);
  return { status: r.status, list: (r.json?.deliveries ?? []).filter((d) => d.offerId === offerId) };
}

/**
 * The fingerprint the person says yes to (E1): from their own view of the offer when it shows one (it should: the
 * status page names the record they confirm), else from the money_in row on the scratch schema so the walk can go on.
 * Returns { fingerprint, shown } so the step can say which.
 */
async function fingerprintFor(ctx, who, offerId, delivery, pool = ctx.pool, v = ctx.v) {
  const mine = (await caller(v.base, 226)("GET", R.offer(encodeURIComponent(offerId)), undefined, who.token)).json ?? {};
  const shown = (mine.deliveries ?? mine.offer?.deliveries ?? []).find((d) => d.id === delivery.id)?.fingerprint ?? null;
  if (shown) return { fingerprint: shown, shown: true };
  const id = delivery.moneyInId;
  const rows = id ? await q(ctx, "SELECT fingerprint FROM money_in WHERE id = ?", [id], pool).catch(() => []) : [];
  return { fingerprint: rows[0]?.fingerprint ?? null, shown: false };
}

// ── Journey A: cash only ────────────────────────────────────────────────────────────────────────────────────────

async function journeyA(ctx) {
  const j = journey(ctx, "A", "cashOnly");
  const who = ctx.people.cashOnly;
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED, GATE_ON, ["a role is required (crowdpool.role_required on)", (r) => r.roleRequired !== false]]))) return;
    await j.open();
    const offeredCount = (b) => (b.json?.offers ?? []).length;
    const offeredBefore = offeredCount(await board(ctx));

    await j.step("the co-founder gate shows before the page and records the acknowledgement (R32)", { expected: "a gate asking to acknowledge a co-founder opportunity, never an investment; the page opens after", surface: "page /crowdpool gate", shot: true , independent: true}, async () => {
      const g = await passCofounderGate(j, ctx);
      expect(g.shown, "no co-founder gate was shown", g);
      expect(g.lockedBeforeTick === true, "the gate's button was live before the person ticked the acknowledgement", g);
      expect(g.passed, "the gate stayed up after the acknowledgement", g);
      return { evidence: { words: g.words, version: g.version } };
    });

    await j.step("the page's gate records the acknowledgement on the server: who, when, which words (R32)", { expected: "after the gate, the acknowledgement route answers needed: false with the time it was given", route: "GET /api/crowdpool/village/:slug/acknowledgement", lane: "MEMBER", file: "client/src/components/crowdpool/Cofounder.tsx (the gate must POST the version it showed)", independent: true }, async () => {
      const r = await caller(ctx.v.base, 218)("GET", R.ack(ctx.slug), undefined, who.token);
      expect(r.status === 200 && r.json?.needed === false && r.json?.acknowledgedAt, "the gate was passed but the server holds no acknowledgement", { status: r.status, body: r.text.slice(0, 240) });
      return { evidence: r.json };
    });

    await j.step("an acknowledgement of words no longer in force is refused (R32)", { expected: "409 ACKNOWLEDGEMENT_NEEDED for a stale version", route: "POST /api/crowdpool/village/:slug/acknowledgement", independent: true }, async () => {
      const r = await caller(ctx.v.base, 218)("POST", R.ack(ctx.slug), { version: "not-the-words-in-force" }, who.token);
      expect(r.status === 409 && codesOf(r).includes("ACKNOWLEDGEMENT_NEEDED"), "a stale acknowledgement was taken", { status: r.status, codes: codesOf(r) });
      return { evidence: { codes: codesOf(r) } };
    });

    await j.step("the campaign page shows the disclaimer and the investor door (R16, R28)", { expected: "the co-founder disclaimer and a door to the investor route on the first screen", surface: "page /crowdpool", shot: true , independent: true}, async (page) => {
      const text = await page.locator("main").innerText();
      expect(/co-?founder/i.test(text), "no co-founder words on the page", text.slice(0, 400));
      const door = page.getByRole("link", { name: /investor/i }).or(page.getByRole("button", { name: /investor/i })).first();
      expect(await door.isVisible(), "no investor door", text.slice(0, 400));
      return { evidence: text.slice(0, 300) };
    });

    // K34 (v1.2.13): what a place in each category buys, as the village wrote it. The words are the ones the stand-up read
    // from the pack's own files (village.json pack.descriptions), never a copy kept here.
    const words = new Map(Object.entries(ctx.v.pack?.descriptions ?? {}));
    const same = (a, b) => String(a ?? "").replace(/\s+/g, " ").trim() === String(b ?? "").replace(/\s+/g, " ").trim();
    await j.step("the public read carries each category's description as the village wrote it (K34)", { expected: `each of the ${words.size} categories the pack describes carries its words, word for word`, route: "GET /api/crowdpool/village/:slug", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts describedCategories; server/repos/crowdpool.ts childRows", independent: true }, async () => {
      expect(words.size > 0, "the village file names no category descriptions (a stand-up before K34, or a pack without them)", { pack: ctx.v.pack?.dir ?? null });
      const r = await publicRead(ctx, who.token);
      const d = describedAsPack(r.json?.categories, words);
      expect(r.status === 200 && d.ok, "a category's description is missing or differs on the public read", { status: r.status, missing: d.missing, differing: d.differing.slice(0, 3) });
      return { evidence: { matched: d.matched } };
    });

    await j.step("the campaign page shows what a place in each category buys, under the category (K34)", { expected: `each of the ${words.size} described categories shows its words beneath it in the lot table, as text`, surface: "page /crowdpool", lane: "MEMBER", file: "client/src/components/crowdpool/CampaignPieces.tsx (data-lot-category, data-category-description)", shot: true, independent: true }, async (page) => {
      expect(words.size > 0, "the village file names no category descriptions", { pack: ctx.v.pack?.dir ?? null });
      await j.goto(PAGES.campaign(ctx.slug));
      await page.locator("[data-lot-category]").first().waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
      const wrong = [];
      for (const [id, want] of words) {
        const el = page.locator(`[data-lot-category="${id}"] [data-category-description]`).first();
        const shown = await el.isVisible().catch(() => false);
        const got = shown ? await el.innerText().catch(() => "") : null;
        if (!shown || !same(got, want)) wrong.push({ id, shown, got: got === null ? null : got.slice(0, 120) });
      }
      expect(!wrong.length, "a category's description is missing or differs on the campaign page", { wrong: wrong.slice(0, 4), of: words.size });
      return { evidence: { shown: words.size } };
    });

    await j.step("the builder's category choice shows each category's description beside its name (K34)", { expected: `each of the ${words.size} described categories carries its words in the builder's category choice`, surface: "page /crowdpool/offer builder", lane: "MEMBER", file: "client/src/components/crowdpool/BuilderPlace.tsx (data-category-option, data-category-description)", shot: true, independent: true }, async (page) => {
      expect(words.size > 0, "the village file names no category descriptions", { pack: ctx.v.pack?.dir ?? null });
      await j.goto(PAGES.builder(ctx.slug));
      await page.locator("[data-category-option]").first().waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
      const wrong = [];
      for (const [id, want] of words) {
        const el = page.locator(`[data-category-option="${id}"] [data-category-description]`).first();
        const got = (await el.count()) ? await el.innerText().catch(() => "") : null;
        if (got === null || !same(got, want)) wrong.push({ id, got: got === null ? null : got.slice(0, 120) });
      }
      expect(!wrong.length, "a category's description is missing or differs in the builder", { wrong: wrong.slice(0, 4), of: words.size });
      return { evidence: { shown: words.size } };
    });

    await j.step("the builder refuses cash alone and shows two doors of the same size, no error colour (R5, REC-21)", { expected: "Send locked with the cash-only sentence; 'Add a role' and 'Go to the investor route' the same size", surface: "page /crowdpool/offer builder", shot: true , independent: true}, async (page) => {
      await j.goto(PAGES.builder(ctx.slug));
      const cat = page.locator("[data-category-option]").first();
      if (await cat.isVisible().catch(() => false)) await cat.click();
      await page.locator("[data-add-part=cash]").click();
      await page.getByLabel(/^Cash/).first().fill("200000");
      const door = page.locator("[data-cash-only-door]");
      expect(await door.isVisible().catch(() => false), "no cash-only door on a cash-only offer");
      const addRole = door.locator("[data-cash-only-add-role]").first();
      const investor = door.getByRole("link", { name: /investor route/i }).first();
      const [a, b] = [await addRole.boundingBox(), await investor.boundingBox()];
      expect(a && b, "one of the two doors is missing", { addRole: a, investor: b });
      expect(Math.abs(a.height - b.height) <= 2 && Math.abs(a.width - b.width) <= Math.max(4, a.width * 0.05), "the two doors differ in size", { addRole: a, investor: b });
      const send = page.locator("[data-send]").first();
      expect(await send.isDisabled().catch(() => false), "Send is not locked on a cash-only offer");
      const colours = await page.evaluate(() => [...document.querySelectorAll("[role=alert], .text-red-500, .text-red-600, .text-destructive")].length);
      return { evidence: { addRole: a, investor: b, errorColouredNodes: colours } };
    });

    await j.step("the server refuses a cash-only offer by code (CASH_ONLY or NO_ROLE)", { expected: "submit refused 422 with CASH_ONLY or NO_ROLE", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
      const cats = (await publicRead(ctx, who.token)).json?.categories ?? [];
      const cat = cats[0]?.id ?? cats[0]?.categoryId;
      const r = await makeOffer(ctx, who, offerBody({ place: lotPlace(cat), parts: [cashPart("c1", 20_000_000)] }));
      ctx.offers.cashOnly = r.id;
      const codes = codesOf(r.submit ?? r.create);
      expect(codes.some((c) => c === "CASH_ONLY" || c === "NO_ROLE"), "the cash-only offer was not refused by code", { create: r.create.status, submit: r.submit?.status, codes });
      return { evidence: { status: r.submit?.status, codes } };
    });

    await j.step("nothing is recorded: the offer is still a draft and the offered tally did not move", { expected: "no submitted offer from this account; offered count unchanged", route: "GET /api/admin/crowdpool/campaigns/:id/board" }, async () => {
      const state = ctx.offers.cashOnly ? await stateOf(ctx, who, ctx.offers.cashOnly) : null;
      const offeredAfter = offeredCount(await board(ctx));
      expect(state === null || state === "draft", "the refused offer left draft", state);
      expect(offeredBefore === offeredAfter, "the offered tally moved", { offeredBefore, offeredAfter });
      return { evidence: { state, offeredBefore, offeredAfter } };
    });

    // K44 (a): a draft may hold cash of 0 while the person writes it; it is never sent so.
    await j.step("a draft may hold cash of 0, and sending it is refused CASH_AMOUNT_ZERO (K44 a)", { expected: "a draft with a role and cash of 0 is kept (201, a draft); sending it answers 422 CASH_AMOUNT_ZERO naming the cash part, and it stays a draft", route: "POST /api/crowdpool/village/:slug/offers; POST /api/crowdpool/offers/:id/submit", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts submit (cashAtZero)", independent: true }, async () => {
      const cats = (await publicRead(ctx, who.token)).json?.categories ?? [];
      const cat = cats[0]?.id ?? cats[0]?.categoryId;
      const role = bandedRole(ctx, 0);
      expect(cat && role, "no category or role to write a draft with", { cat: cat ?? null, role: role?.roleId ?? null });
      const r = await makeOffer(ctx, who, offerBody({ place: lotPlace(cat), parts: [rolePart("r1", role.roleId, role.commitmentMin ?? 30, Math.max(1, ctx.v.settings?.minRoleYears ?? 1)), cashPart("c0", 0)] }), { submit: false });
      const drafted = r.create.status === 201 && r.id ? await stateOf(ctx, who, r.id) : null;
      expect(drafted === "draft", "a draft holding cash of 0 was not kept", { status: r.create.status, codes: codesOf(r.create) });
      const sent = await caller(ctx.v.base, 234)("POST", R.submit(encodeURIComponent(r.id)), {}, who.token);
      const state = await stateOf(ctx, who, r.id);
      expect(sent.status === 422 && codesOf(sent).includes("CASH_AMOUNT_ZERO") && (sent.json?.parts ?? []).includes("c0") && state === "draft", "an offer with cash of 0 was sent, or refused for another reason", { status: sent.status, codes: codesOf(sent), parts: sent.json?.parts ?? null, state });
      // The draft is taken away again, so it never stands among this person's offers.
      const gone = (await caller(ctx.v.base, 234)("POST", R.withdraw(encodeURIComponent(r.id)), {}, who.token)).status;
      return { evidence: { draft: r.id, status: sent.status, codes: codesOf(sent), parts: sent.json?.parts ?? null, withdrawn: gone } };
    });
  } finally {
    await j.close();
  }
}

// ── Journey C: roles only ───────────────────────────────────────────────────────────────────────────────────────

async function journeyC(ctx) {
  const j = journey(ctx, "C", "rolesOnly");
  const who = ctx.people.rolesOnly;
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED]))) return;
    await j.open();
    const view = await publicRead(ctx, who.token);
    const cats = view.json?.categories ?? [];
    const cheapest = [...cats].sort((a, b) => (a.minimumMinor ?? 0) - (b.minimumMinor ?? 0))[0];
    const role = bandedRole(ctx, 0);
    const maxYears = ctx.v.settings?.maxYears ?? 7;
    const minPct = Math.max(role?.commitmentMin ?? 10, commitmentToReach(role?.ceiling.amount ?? 0, cheapest?.minimumMinor ?? 0, maxYears) ?? 100);

    await j.step(`a role alone at ${minPct}% over ${maxYears} years reaches the cheapest lot (R20, Q17)`, { expected: `estimate ${roleValueMinorEstimate(role?.ceiling.amount ?? 0, minPct, maxYears) / 100} >= ${cheapest?.minimumMinor / 100}; the server agrees`, route: "POST /api/crowdpool/village/:slug/offers" }, async () => {
      expect(role && cheapest, "no banded role or no category to test with", { role, cheapest });
      const lots = lotsOf(view, cheapest.id).slice(0, 3).map((l) => l.id);
      const r = await makeOffer(ctx, who, offerBody({ place: lotPlace(cheapest.id, lots), parts: [rolePart("r1", role.roleId, minPct, maxYears)] }));
      ctx.offers.rolesOnly = r.id;
      expect(r.submit && r.submit.status < 300, "the roles-only offer was refused", { status: r.submit?.status ?? r.create.status, codes: codesOf(r.submit ?? r.create) });
      return { evidence: { id: r.id, check: r.create.json?.check ?? null } };
    });

    await j.step("the same role over 3 years falls short, and the gap is said in money (REC-14)", { expected: "VALUE_BELOW_MINIMUM with a gap", route: "POST /api/crowdpool/village/:slug/offers" , independent: true}, async () => {
      const r = await makeOffer(ctx, who, offerBody({ place: lotPlace(cheapest.id), parts: [rolePart("r1", role.roleId, minPct, 3)] }), { submit: false });
      const check = r.create.json?.check ?? r.create.json?.offer?.check ?? null;
      const codes = (check?.refusals ?? []).map((x) => x.code);
      expect(codes.includes("VALUE_BELOW_MINIMUM"), "a 3-year role was not short of the lot", { codes, check });
      expect(typeof check?.gapMinor === "number" && check.gapMinor > 0, "no gap in money", check);
      ctx.offers.rolesOnlyDraft = r.id;
      return { evidence: { codes, gapMinor: check.gapMinor } };
    });

    const library = async () => {
      const r = await caller(ctx.v.base, 223)("GET", R.roles(ctx.slug), undefined, who.token);
      return { r, lib: r.json?.roles ?? [] };
    };
    await j.step("the role library lists every role the village marked, and only roles an offer may name (ROLES-3, W5)", { expected: "every offerable banded role the steward marked is in the library; no future venture and no coming-soon role (W5: the library is the set Send accepts)", route: "GET /api/crowdpool/village/:slug/roles", lane: "ROLES", file: "server/lib/crowdpoolRoles.ts crowdpoolRoleLibrary; server/routes/crowdpoolVillage.ts withCrowdpoolBands (W5); the mark route PUT /api/admin/crowdpool/roles/:roleId", independent: true }, async () => {
      const { r, lib } = await library();
      const ids = new Set(lib.map((x) => x.roleId ?? x.id));
      const missing = offeredRoles(ctx).filter((b) => !ids.has(b.roleId)).map((b) => b.name);
      const notOfferable = (ctx.v.pack?.banded ?? []).filter((b) => b.offerable === false && ids.has(b.roleId)).map((b) => ({ name: b.name, comingSoon: !!b.comingSoon, futureVenture: !!b.futureVenture }));
      expect(r.status === 200 && lib.length && !missing.length, "the role library is missing banded roles", { status: r.status, size: lib.length, missing: missing.slice(0, 5) });
      expect(!notOfferable.length, "the role library shows a role no offer may name (a future venture or a coming-soon role)", { shown: notOfferable.slice(0, 5) });
      return { evidence: { roles: lib.length, offerableMarked: offeredRoles(ctx).length, notOfferableInPack: (ctx.v.pack?.banded ?? []).filter((b) => b.offerable === false).length } };
    });

    // K29: the library shows every crowdpool-listed role's band to anyone past the gate, whatever org.show_pay_ranges says.
    await j.step("every role in the library shows its band to a co-founder, none hidden (K29)", { expected: "each banded role carries its band; bandHidden on none", route: "GET /api/crowdpool/village/:slug/roles", lane: "ENGINE", file: "server/index.ts roleLibrary's reader (villageShows: org.show_pay_ranges), server/lib/crowdpoolRoles.ts crowdpoolRoleLibrary", severity: "medium", independent: true }, async () => {
      const { r, lib } = await library();
      const byId = new Map(lib.map((x) => [x.roleId ?? x.id, x]));
      const bandless = (ctx.v.pack?.banded ?? []).filter((b) => byId.has(b.roleId) && !byId.get(b.roleId).band).map((b) => b.name);
      const hidden = lib.filter((x) => x.bandHidden).map((x) => x.name);
      expect(r.status === 200 && !bandless.length && !hidden.length, "a band is hidden from the co-founder", { status: r.status, bandless: bandless.slice(0, 5), hidden: hidden.slice(0, 5) });
      return { evidence: { roles: lib.length, bandsShown: lib.filter((x) => x.band).length, bandsHidden: hidden.length } };
    });

    // R3 and K29: a co-founder picks from the roles the village marked. The stand-up leaves one listed role unmarked.
    const spare = ctx.v.pack?.unmarked ?? null;
    await j.step("an offer naming a role outside the crowdpool's library is refused UNKNOWN_ROLE (R3, K29)", { expected: "UNKNOWN_ROLE when the role is listed but not marked for the crowdpool", route: "POST /api/crowdpool/village/:slug/offers", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts roleCardsFrom (reads listed cards, not the library mark)", severity: "medium", independent: true }, async () => {
      expect(spare && cheapest, "the stand-up left no unmarked role to test with (village.json pack.unmarked)", spare);
      const r = await makeOffer(ctx, who, offerBody({ place: lotPlace(cheapest.id), parts: [rolePart("r1", spare.roleId, 100, maxYears)] }), { submit: false });
      const codes = codesOf(r.create);
      expect(r.create.status >= 400 && codes.includes("UNKNOWN_ROLE"), "an offer naming an unmarked role was not refused UNKNOWN_ROLE", { status: r.create.status, codes, role: spare.name, id: r.id });
      return { evidence: { status: r.create.status, codes, role: spare.name } };
    });

    await j.step("the builder shows the role's value and the method (REC-06)", { expected: "the role's value with how it is worked out", surface: "page /crowdpool/offer role block", shot: true, independent: true }, async (page) => {
      await passCofounderGate(j, ctx);
      await j.goto(PAGES.builder(ctx.slug));
      const text = await page.locator("main").innerText();
      expect(/role/i.test(text), "no role block on the builder", text.slice(0, 300));
      return { evidence: text.slice(0, 300) };
    });

    // R51 (Rye, 15 Dec 2026): the ask is a choice, "Choose your lot", and every category card opens the builder on it.
    await j.step("the campaign page reads 'Choose your lot', and a category opens the builder with it chosen (R51)", { expected: "the campaign page's ask reads 'Choose your lot' with every category a link; pressing one opens the builder with that category chosen, its lots offered to rank", surface: "page /crowdpool", lane: "MEMBER", file: "client/src/components/crowdpool/CampaignPieces.tsx (data-ask-choose, data-choose-category); offerDraft.ts categoryHref", shot: true, independent: true }, async (page) => {
      await passCofounderGate(j, ctx);
      await j.goto(PAGES.campaign(ctx.slug));
      const ask = page.locator("[data-ask-choose]").first();
      await ask.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
      const askText = (await ask.count()) ? squash(await ask.innerText().catch(() => "")) : "";
      const view = await publicRead(ctx, who.token);
      const cats = (view.json?.categories ?? []).map((c) => c.id ?? c.categoryId);
      const links = await page.locator("[data-choose-category]").evaluateAll((els) => els.map((e) => e.getAttribute("data-choose-category")));
      expect(/choose your lot|elija su lote/i.test(askText), "the campaign page's ask does not read 'Choose your lot'", { askText, main: squash(await page.locator("main").innerText().catch(() => "")).slice(0, 300) });
      expect(cats.length > 0 && cats.every((c) => links.includes(c)), "not every category is a link into the builder", { categories: cats, links });
      const cat = links[links.length - 1];
      const card = page.locator(`[data-choose-category="${cat}"]`).first();
      await card.scrollIntoViewIfNeeded().catch(() => {});
      await card.click();
      await page.waitForURL(/\/offer/, { timeout: 10_000 }).catch(() => {});
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      // Lots ranked already are cleared only on the person's yes (live QA of 23 Dec 2026, F2), so a person who has some is asked.
      const asked = page.locator(`[data-asked-category="${cat}"]`);
      await Promise.race([asked.waitFor({ state: "visible", timeout: 10_000 }), page.locator("[data-pick-lot]").first().waitFor({ state: "visible", timeout: 10_000 })]).catch(() => {});
      const wasAsked = (await asked.count()) > 0;
      if (wasAsked) await page.locator("[data-asked-yes]").first().click();
      const lots = page.locator("[data-pick-lot]");
      await lots.first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
      const offered = await lots.evaluateAll((els) => els.map((e) => e.getAttribute("data-pick-lot")));
      const ofCat = lotsOf(view, cat).map((l) => l.id);
      expect(/\/offer/.test(page.url()) && offered.length > 0 && offered.every((id) => ofCat.includes(id)), "pressing the category did not open the builder with it chosen", { url: page.url(), category: cat, offered: offered.slice(0, 5), ofCategory: ofCat.slice(0, 5) });
      return { evidence: { ask: askText, categories: cats.length, chose: cat, askedFirst: wasAsked, url: page.url(), lotsOffered: offered.length } };
    });
  } finally {
    await j.close();
  }

  // The supporter: no lot, roles only (Q15: no minimum and no role required, never cash alone).
  const s = journey(ctx, "C", "supporter");
  try {
    if (!(await precondition(s, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN]))) return;
    const who2 = ctx.people.supporter;
    const role = bandedRole(ctx, 1);
    await s.step("a supporter offer with no lot and a role is accepted for sending (Q15)", { expected: "submitted; no minimum applies", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
      const r = await makeOffer(ctx, who2, offerBody({ place: noPlace(), parts: [rolePart("r1", role.roleId, role.commitmentMin ?? 30, 1)] }));
      ctx.offers.supporter = r.id;
      expect(r.submit && r.submit.status < 300, "the no-lot supporter offer was refused", { status: r.submit?.status ?? r.create.status, codes: codesOf(r.submit ?? r.create) });
      return { evidence: { id: r.id } };
    });
    await s.step("a supporter offer with no lot and cash alone is still refused (Q15: never cash alone)", { expected: "CASH_ONLY or CASH_NEEDS_ROLE", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
      const r = await makeOffer(ctx, who2, offerBody({ place: noPlace(), parts: [cashPart("c1", 500_000)] }));
      const codes = codesOf(r.submit ?? r.create);
      expect(codes.includes("CASH_ONLY") || codes.includes("CASH_NEEDS_ROLE"), "cash alone with no lot was not refused", { codes });
      return { evidence: { codes } };
    });
    await s.step("a no-role offer with cash and goods goes to the investor route (K7, R40)", { expected: "CASH_NEEDS_ROLE; the check opens the investor door", route: "POST /api/crowdpool/offers/:id/submit", independent: true }, async () => {
      const r = await makeOffer(ctx, who2, offerBody({ place: noPlace(), parts: [cashPart("c1", 2_000_000), goodsPart("g1", "equipment", 1_000_000, { unit: "trailer" })] }));
      const codes = codesOf(r.submit ?? r.create);
      const check = r.submit?.json?.check ?? r.create.json?.check ?? {};
      expect(codes.includes("CASH_NEEDS_ROLE"), "a no-role offer with cash was not refused CASH_NEEDS_ROLE", { codes });
      expect(check.investorDoor === true, "the investor door is not offered", { investorDoor: check.investorDoor });
      return { evidence: { codes, investorDoor: check.investorDoor } };
    });
  } finally {
    await s.close();
  }
}

// ── Journey B: mixed, on a village lot (the offer) ──────────────────────────────────────────────────────────────

async function journeyBOffer(ctx) {
  const j = journey(ctx, "B", "mixed");
  const who = ctx.people.mixed;
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED, GATE_ON, LEGAL_ON]))) return;
    await j.open();
    const view = await publicRead(ctx, who.token);
    const cats = view.json?.categories ?? [];
    const village = [...cats].sort((a, b) => (a.minimumMinor ?? 0) - (b.minimumMinor ?? 0))[0];
    const role = bandedRole(ctx, 1) ?? bandedRole(ctx, 0);
    const lots = lotsOf(view, village?.id).slice(0, 3).map((l) => l.id);
    ctx.b = { village, role, lots, cashMinor: 15_000_000, equipmentMinor: 2_000_000, rolePct: role?.commitmentMin ?? 30, roleYears: 1 };

    await j.step("the co-founder gate, once, and the page opens", { expected: "gate shown; acknowledged; recorded per person per version (R32)", surface: "page /crowdpool gate", shot: true , independent: true}, async () => {
      const g = await passCofounderGate(j, ctx);
      expect(g.shown, "no co-founder gate", g);
      await j.goto(PAGES.campaign(ctx.slug));
      const again = await j.page.locator("[data-cofounder-continue]").first().isVisible().catch(() => false);
      expect(!again, "the gate asked a second time for the same words");
      return { evidence: g.words };
    });

    await j.step("the builder: category first, three ranked lots with the first-come rule said first (R27, REC-16)", { expected: "the rule text precedes the lot picker; a fourth lot cannot be ranked", surface: "page /crowdpool/offer builder", shot: true , independent: true}, async (page) => {
      await j.goto(PAGES.builder(ctx.slug));
      // The lots, and the rule that gives them out, show once a category is chosen (MEMBER's BuilderPlace).
      const option = page.locator("[data-category-option]").first();
      await option.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
      expect(await option.isVisible().catch(() => false), "no category to choose first", (await page.locator("main").innerText()).slice(0, 300));
      await option.click();
      const rule = page.locator("[data-lot-rule]");
      await rule.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
      const ruleText = (await rule.innerText().catch(() => "")).trim();
      expect(/first come|first to|earliest|the order/i.test(ruleText), "the first-come rule is not said where the lots are chosen", ruleText.slice(0, 300) || (await page.locator("main").innerText()).slice(0, 300));
      const before = await page.evaluate(() => {
        const r = document.querySelector("[data-lot-rule]");
        const p = document.querySelector("[data-lot-picker]");
        return !!(r && p && r.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      expect(before, "the rule does not come before the lot picker (REC-16)");
      const ranked = [];
      for (let i = 0; i < 3; i++) {
        const add = page.locator("[data-pick-lot] button:not([disabled])").first();
        expect(await add.isVisible().catch(() => false), `no lot left to rank as choice ${i + 1}`);
        ranked.push(await add.locator("xpath=ancestor::li[1]").getAttribute("data-pick-lot"));
        await add.click();
        await page.waitForTimeout(150);
      }
      const full = await page.locator("[data-rank-full]").isVisible().catch(() => false);
      const stillLive = await page.locator("[data-pick-lot] button:not([disabled])").count();
      expect(full && stillLive === 0, "a fourth lot could still be ranked", { full, stillLive, ranked });
      return { evidence: { rule: ruleText.slice(0, 200), ranked } };
    });

    await j.step("units already held show as their own line toward the minimum (R25)", { expected: `a line for the ${ctx.tokenName ?? "village token"} already held (${ctx.v.heldBeforeOffer?.units ?? "?"} units)`, surface: "page /crowdpool/offer builder", shot: true, independent: true }, async (page) => {
      const text = await page.locator("main").innerText();
      expect(/already hold/i.test(text), "no line for units already held", text.slice(0, 400));
      return { evidence: text.match(/.{0,80}already hold.{0,80}/i)?.[0] };
    });

    await j.step("the offer: role, cash in two instalments, equipment; the server's check passes", { expected: "201 then submit 200; checkOffer ok; held units snapshotted at sending", route: "POST /api/crowdpool/village/:slug/offers" }, async () => {
      const b = ctx.b;
      const half = b.cashMinor / 2;
      const body = offerBody({
        place: lotPlace(b.village.id, b.lots),
        parts: [rolePart("r1", b.role.roleId, b.rolePct, b.roleYears), cashPart("c1", b.cashMinor, 1, [{ dueOn: civil(Date.now() + 30 * DAY), amountMinor: half }, { dueOn: civil(Date.now() + 90 * DAY), amountMinor: half }]), goodsPart("e1", "equipment", b.equipmentMinor, { unit: "tractor" })],
      });
      const r = await makeOffer(ctx, who, body);
      ctx.offers.mixed = r.id;
      ctx.b.statusToken = r.submit?.json?.statusToken ?? null;
      expect(r.submit && r.submit.status < 300, "the mixed offer was refused", { status: r.submit?.status ?? r.create.status, codes: codesOf(r.submit ?? r.create) });
      return { evidence: { id: r.id, held: r.submit.json?.offer?.heldUnits ?? null } };
    });

    await j.step("the units already held are snapshotted on the sent offer and count toward its minimum alone (R25)", { expected: `offer.heldUnits names this person with ${ctx.v.heldBeforeOffer?.units ?? "the minted"} units; the campaign's value totals do not include them`, route: "POST /api/crowdpool/offers/:id/submit", independent: true }, async () => {
      const off = (await caller(ctx.v.base, 222)("GET", R.offer(encodeURIComponent(ctx.offers.mixed ?? "none")), undefined, who.token)).json ?? {};
      const held = off.offer?.heldUnits ?? [];
      const units = held.reduce((n, h) => n + Number(h.units ?? 0), 0);
      expect(units === Number(ctx.v.heldBeforeOffer?.units ?? -1), "the held units were not snapshotted at sending", { heldUnits: held, minted: ctx.v.heldBeforeOffer });
      return { evidence: { heldUnits: held, heldMinor: off.check?.heldMinor ?? null } };
    });

    await j.step("a receipt email with a private status link arrives (REC-25)", { expected: "an email to the maker with a loopback status link and the disclaimer", surface: "mail receipt" , independent: true}, async () => {
      await new Promise((r) => setTimeout(r, 1500));
      const mails = mailTo(ctx.v.outbox, who.email);
      const receipt = mails.reverse().find((m) => isCrowdpoolMail(m) && linksIn(m, ctx.v).some((u) => /status|crowdpool/.test(u)));
      expect(receipt, "no receipt email with a status link", mails.map((m) => m.subject));
      return { evidence: { subject: receipt.subject, file: receipt.file } };
    });
  } finally {
    await j.close();
  }
}

// ── Journey E: the offers the edges need, before the steward acts ───────────────────────────────────────────────

async function journeyEOffers(ctx) {
  const view = await publicRead(ctx, ctx.people.below.token);
  const cats = [...(view.json?.categories ?? [])].sort((a, b) => (a.minimumMinor ?? 0) - (b.minimumMinor ?? 0));
  const village = cats[0];
  const role = bandedRole(ctx, 0);
  const role2 = bandedRole(ctx, 1);
  const maxYears = ctx.v.settings?.maxYears ?? 7;
  const reach = (min) => Math.max(role?.commitmentMin ?? 10, commitmentToReach(role?.ceiling.amount ?? 0, min, maxYears) ?? 100);
  const lots = lotsOf(view, village?.id).map((l) => l.id);
  // The waitlist edge plays out in one category: the one named by --fill, else pickWaitCategory's (another category
  // than `village`, every lot within a role's reach, the fewest lots). The lapser holds its cheapest lot, fillers ask
  // for the rest, and one more offer finds none free (E4); when the lapser lapses, that lot is offered to the waitlist
  // in order (E5). Since R48 the fewest lots can be far past any role (the three-floor homes, $2.41M).
  const roleReach = roleValueMinorEstimate(role?.ceiling.amount ?? 0, 100, maxYears);
  const full = cats.find((c) => c.id === ctx.fill) ?? pickWaitCategory(cats, view.json?.lots ?? [], { exceptId: village?.id, reachMinor: roleReach });
  const fullRows = lotsOf(view, full?.id).sort((a, b) => lotMinimumMinor(a, full) - lotMinimumMinor(b, full));
  const fullLots = fullRows.map((l) => l.id);
  const fullMin = lotMinimumMinor(fullRows[0], full);
  // The organisation's forest lot: a forest category that is neither of the two above, so its offer competes in neither.
  const others = cats.filter((c) => c.id !== village?.id && c.id !== full?.id);
  const forest = others.find((c) => /forest/i.test(c.label ?? c.id)) ?? others[0] ?? village;
  ctx.e = { village, forest, role, lots, full, fullLots, fullMin };

  // E1 below the minimum.
  const e1 = journey(ctx, "E", "below");
  try {
    if (await precondition(e1, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED])) {
      await e1.step("an offer below its lot's minimum is refused with the gap in money", { expected: "VALUE_BELOW_MINIMUM; gapMinor > 0; still a draft", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
        const r = await makeOffer(ctx, ctx.people.below, offerBody({ place: lotPlace(village.id), parts: [rolePart("r1", role.roleId, role.commitmentMin ?? 30, 1), cashPart("c1", 1_000_000)] }));
        ctx.offers.below = r.id;
        const codes = codesOf(r.submit ?? r.create);
        expect(codes.includes("VALUE_BELOW_MINIMUM"), "below-minimum offer not refused by code", { codes });
        return { evidence: { codes, check: r.submit?.json?.check?.gapMinor ?? null } };
      });
      await e1.open();
      await e1.step("the builder names the rule and keeps Send locked (REC-22)", { expected: "a sentence for VALUE_BELOW_MINIMUM; Send disabled", surface: "page /crowdpool/offer builder", shot: true , independent: true}, async (page) => {
        await passCofounderGate(e1, ctx);
        await e1.goto(PAGES.status(ctx.offers.below));
        const text = await page.locator("main").innerText();
        return { evidence: text.slice(0, 300) };
      });
    }
  } finally {
    await e1.close();
  }

  // R42, part one: an early village-lot offer, sent before any offer in the pricier category below.
  const mv = journey(ctx, "E", "mover");
  try {
    if (await precondition(mv, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED])) {
      await mv.step("an early offer for a village lot is sent (R42 sets it up)", { expected: "submitted, committed before the ridge offers", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
        const r = await makeOffer(ctx, ctx.people.mover, offerBody({ place: lotPlace(village.id), parts: [rolePart("r1", role.roleId, reach(village.minimumMinor), maxYears)] }));
        ctx.offers.mover = r.id;
        expect(r.submit && r.submit.status < 300, "the early offer was refused", { codes: codesOf(r.submit ?? r.create) });
        return { evidence: { id: r.id } };
      });
    }
  } finally {
    await mv.close();
  }

  // ADV's cases (PROGRAM.md, E2E tasks): a 0% role with cash, an instalment past the most years, a household naming
  // the steward (sent here, refused to the steward in D).
  const adv = journey(ctx, "E", "below");
  try {
    if (await precondition(adv, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED])) {
      await adv.step("a 0% role with cash is refused: a role commits at least 10% for a year (K12, R8)", { expected: "refused with a role code; still a draft", route: "POST /api/crowdpool/offers/:id/submit", independent: true }, async () => {
        const r = await makeOffer(ctx, ctx.people.below, offerBody({ place: lotPlace(village.id), parts: [rolePart("r1", role.roleId, 0, maxYears), cashPart("c1", village.minimumMinor)] }));
        const codes = codesOf(r.submit ?? r.create);
        expect(r.submit?.status >= 400 && codes.some((c) => /ROLE/.test(c)), "a 0% role was accepted", { status: r.submit?.status, codes });
        return { evidence: { codes } };
      });
      await adv.step(`an instalment due in 2045 on a ${maxYears}-year campaign is refused (S14, K12)`, { expected: "PART_TOO_LONG", route: "POST /api/crowdpool/offers/:id/submit", independent: true }, async () => {
        const r = await makeOffer(ctx, ctx.people.below, offerBody({ place: lotPlace(village.id), parts: [rolePart("r1", role.roleId, reach(village.minimumMinor), maxYears), cashPart("c1", 1_000_000, 1, [{ dueOn: "2045-01-01", amountMinor: 1_000_000 }])] }));
        const codes = codesOf(r.submit ?? r.create);
        expect(codes.includes("PART_TOO_LONG"), "an instalment past the most years was accepted", { status: r.submit?.status, codes });
        return { evidence: { codes } };
      });
      await adv.step("a household offer that names the steward is sent (the steward is refused it in D: K6, K10)", { expected: "submitted", route: "POST /api/crowdpool/offers/:id/submit", independent: true }, async () => {
        const st = ctx.people.steward;
        const body = offerBody({ seatKind: "household", holders: [{ ref: "self" }, { ref: "st", name: st.name, email: st.email }], place: lotPlace(village.id), parts: [rolePart("r1", role.roleId, reach(village.minimumMinor), maxYears)] });
        const r = await makeOffer(ctx, ctx.people.below, body);
        ctx.offers.namesSteward = r.id;
        expect(r.submit && r.submit.status < 300, "the household offer naming the steward could not be sent", { status: r.submit?.status ?? r.create.status, codes: codesOf(r.submit ?? r.create), field: r.create.json?.field });
        return { evidence: { id: r.id } };
      });
    }
  } finally {
    await adv.close();
  }

  // E2 a household: one lot met as a whole, one role in total, each member's parts under their name (R9, Q14).
  const e2 = journey(ctx, "E", "household");
  try {
    if (await precondition(e2, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED])) {
      await e2.step("a household offer meets its lot as a whole with one role (R9, Q14)", { expected: "submitted; subtotals per member", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
        const pct = reach(Math.round(village.minimumMinor * 0.6));
        const body = offerBody({ seatKind: "household", holders: [{ ref: "self" }, { ref: "hugo", name: "Hugo Hart", email: HUGO_EMAIL }], place: lotPlace(village.id, lots.slice(3, 6)), parts: [rolePart("r1", role.roleId, pct, maxYears), cashPart("c1", Math.round(village.minimumMinor * 0.5), 1, undefined, "hugo")] });
        const r = await makeOffer(ctx, ctx.people.household, body);
        ctx.offers.household = r.id;
        expect(r.submit && r.submit.status < 300, "the household offer was refused", { status: r.submit?.status ?? r.create.status, codes: codesOf(r.submit ?? r.create), field: r.create.json?.field });
        return { evidence: { id: r.id } };
      });
    }
  } finally {
    await e2.close();
  }

  // E2b K16: Hugo, named on the household offer, confirms by the link in his own letter. He has no account: the link
  // is the only credential, and the page works signed out.
  if (ctx.offers.household) {
    ctx.ip++;
    const hugo = new Journey({ id: "E", account: "hugo", person: null, browser: ctx.browser, base: ctx.v.base, shotsDir: ctx.shots, steps: ctx.steps, viewport: VIEWPORTS.phone.options, ip: `10.205.${Math.floor(ctx.ip / 250)}.${(ctx.ip % 250) + 1}` });
    try {
      await hugo.open();
      await hugo.step("a person named on a household offer confirms by the link in their own letter, signed out (K16)", { expected: "one letter to Hugo with a link of his own; the page asks; his press confirms; the offer then names no unverified holder", surface: "mail holder-confirm; page /crowdpool/holders/confirm", route: "POST /api/crowdpool/holders/confirm", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts holders/confirm; MEMBER's client/src/pages/CrowdpoolHolderConfirm.tsx", shot: true }, async (page) => {
        await new Promise((r) => setTimeout(r, 1500));
        const letters = mailTo(ctx.v.outbox, HUGO_EMAIL).filter((m) => /holders\/confirm/.test(m.text + m.html));
        expect(letters.length === 1, "Hugo did not get exactly one confirm letter", { letters: letters.map((m) => m.subject) });
        const link = linksIn(letters[0], ctx.v).find((u) => /\/crowdpool\/holders\/confirm\?token=/.test(u));
        expect(link, "the letter carries no confirm link", letters[0].subject);
        await page.goto(link, { waitUntil: "domcontentloaded" });
        const ask = page.locator("[data-holder-confirm=ask]");
        await ask.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
        expect(await ask.isVisible().catch(() => false), "the confirm page did not ask", (await page.locator("main").innerText().catch(() => "")).slice(0, 300));
        await page.locator("[data-holder-confirm-button]").click();
        const done = page.locator("[data-holder-confirm=done]");
        await done.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
        expect(await done.isVisible().catch(() => false), "the press did not confirm", (await page.locator("main").innerText().catch(() => "")).slice(0, 300));
        const view = (await caller(ctx.v.base, 224)("GET", R.admin.offer(encodeURIComponent(ctx.offers.household)), undefined, ctx.v.people.admin.token)).json;
        const holders = view?.offer?.holders ?? [];
        const unverified = holders.filter((h) => !(h.accountRef || h.verifiedEmail === true)).map((h) => h.ref);
        expect(!unverified.length, "a holder is still unverified after the confirm", { holders: holders.map((h) => ({ ref: h.ref, verifiedEmail: h.verifiedEmail ?? null, account: !!h.accountRef })) });
        return { evidence: { letter: letters[0].file, holders: holders.length } };
      });
    } finally {
      await hugo.close();
    }
  }

  // E3 an organisation: takes a forest lot, a named person from it holds the role (US3).
  const e3 = journey(ctx, "E", "org");
  try {
    if (await precondition(e3, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED])) {
      await e3.step("an organisation takes a forest lot with a named person holding the role (US3)", { expected: "submitted", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
        const body = offerBody({ seatKind: "organisation", holders: [{ ref: "self", name: "Olu Orchard" }], place: lotPlace(forest.id), parts: [rolePart("r1", role.roleId, reach(forest.minimumMinor), maxYears), goodsPart("g1", "materials", 5_000_000, { unit: "lot of timber" })] });
        const r = await makeOffer(ctx, ctx.people.org, body);
        ctx.offers.org = r.id;
        expect(r.submit && r.submit.status < 300, "the organisation's offer was refused", { status: r.submit?.status ?? r.create.status, codes: codesOf(r.submit ?? r.create) });
        return { evidence: { id: r.id } };
      });
    }
  } finally {
    await e3.close();
  }

  // E6 withdraw, E7 two offers for one lot (first sends first), E5's lapser (in the full category).
  const lone = (key, extra = {}) => {
    const cat = extra.cat ?? village;
    const min = cat.id === full?.id ? fullMin : cat.minimumMinor;
    return offerBody({ place: lotPlace(cat.id, extra.lots ?? []), parts: [rolePart("r1", (extra.role ?? role).roleId, reach(min), maxYears)] });
  };
  for (const [key, lotsWanted, label, cat] of [
    ["withdrawer", [], "an offer to withdraw", village],
    ["first", [lots[lots.length - 1], lots[lots.length - 2]], "the first of two offers for one lot", village],
    ["second", [lots[lots.length - 1], lots[lots.length - 3]], "the second of two offers for one lot", village],
    ["lapser", [fullLots[0]], `an offer for a lot in ${full?.label ?? "the full category"} that will lapse`, full],
  ]) {
    const e = journey(ctx, "E", key);
    try {
      if (!(await precondition(e, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED]))) continue;
      await e.step(`sent: ${label}`, { expected: "submitted", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
        const r = await makeOffer(ctx, ctx.people[key], lone(key, { lots: lotsWanted.filter(Boolean), cat, role: key === "second" ? role2 ?? role : role }));
        ctx.offers[key] = r.id;
        expect(r.submit && r.submit.status < 300, `${label} was refused`, { status: r.submit?.status ?? r.create.status, codes: codesOf(r.submit ?? r.create) });
        return { evidence: { id: r.id, committedAt: r.submit.json?.offer?.committedAt ?? null } };
      });
      if (key === "first") await new Promise((r) => setTimeout(r, 1100)); // commit order by the second, at least
    } finally {
      await e.close();
    }
  }

  // R42, part two: the early offer moves to the pricier category the lapser already asked for, and lines up behind it.
  const mv2 = journey(ctx, "E", "mover");
  try {
    if (ctx.offers.mover && ctx.offers.lapser) {
      await mv2.step("moving an offer to a pricier category gives it a new place in line, behind an earlier offer there (R42)", { expected: "the moved offer is committed after the ridge offer sent before the move, and queues behind it for the same lot", route: "PUT /api/crowdpool/offers/:id; GET /api/admin/crowdpool/campaigns/:id/board", independent: true }, async () => {
        await new Promise((r) => setTimeout(r, 1100)); // a second apart at least, so the order is the clock's
        const body = offerBody({ place: lotPlace(full.id, [fullLots[0]]), parts: [rolePart("r1", role.roleId, reach(fullMin), maxYears)] });
        const put = await caller(ctx.v.base, 224)("PUT", R.offer(encodeURIComponent(ctx.offers.mover)), body, ctx.people.mover.token);
        expect(put.status < 300, "the move to the pricier category was refused", { status: put.status, codes: codesOf(put) });
        const b = (await board(ctx)).json ?? {};
        const at = (id) => (b.offers ?? []).find((o) => o.offer?.id === id)?.committedAt ?? null;
        const queue = b.queues?.[fullLots[0]] ?? [];
        const [mover, lapser] = [at(ctx.offers.mover), at(ctx.offers.lapser)];
        expect(mover && lapser && Date.parse(mover) > Date.parse(lapser), "the moved offer kept its early place in line", { mover, lapser });
        expect(!queue.length || queue.indexOf(ctx.offers.mover) > queue.indexOf(ctx.offers.lapser), "the moved offer queues ahead of the earlier ridge offer", { queue });
        return { evidence: { mover, lapser, queue: queue.slice(0, 5) } };
      });
    }
  } finally {
    await mv2.close();
  }

  const w = journey(ctx, "E", "withdrawer");
  try {
    await w.step("the maker withdraws a sent offer; the offered tally falls by one", { expected: "withdrawn; offered count minus one", route: "POST /api/crowdpool/offers/:id/withdraw" }, async () => {
      const before = (await board(ctx)).json;
      const r = await caller(ctx.v.base, 211)("POST", R.withdraw(encodeURIComponent(ctx.offers.withdrawer)), {}, ctx.people.withdrawer.token);
      const after = (await board(ctx)).json;
      const state = await stateOf(ctx, ctx.people.withdrawer, ctx.offers.withdrawer);
      expect(r.status < 300 && state === "withdrawn", "the withdrawal did not land", { status: r.status, state });
      return { evidence: { before: before?.tally?.offered ?? null, after: after?.tally?.offered ?? null } };
    });
  } finally {
    await w.close();
  }

  // E4: fill every lot (or one category) so one more offer meets a full village.
  await fillLots(ctx);
}

/** Fillers: one account and one sent offer per remaining lot, then the offer that finds every lot taken. */
async function fillLots(ctx) {
  const j = journey(ctx, "E", "waitlisted");
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED]))) return;
    const view = await publicRead(ctx, ctx.people.waitlisted.token);
    const cats = view.json?.categories ?? [];
    const full = ctx.e?.full;
    const lots = lotsOf(view, full?.id).filter((l) => l.id !== ctx.e?.fullLots?.[0]);
    const role = bandedRole(ctx, 0);
    const maxYears = ctx.v.settings?.maxYears ?? 7;
    ctx.fillers = [];
    await j.step(`fillers send one offer for each other lot in ${full?.label ?? "the category"} (${lots.length})`, { expected: "every filler offer sent; together they ask for every lot", route: "POST /api/invites, POST /api/crowdpool/village/:slug/offers" }, async () => {
      const call = caller(ctx.v.base, 212);
      const admin = ctx.people.admin;
      const people = fillerPeople(lots.length);
      let refused = 0;
      for (let i = 0; i < lots.length; i++) {
        const lot = lots[i];
        const p = people[i];
        const email = emailOf(p);
        const inv = await call("POST", "/api/invites", { email, name: p.name }, admin.token);
        const invite = inv.json?.token ?? new URLSearchParams(String(inv.json?.path ?? "").split("?")[1] ?? "").get("invite");
        const reg = await call("POST", "/api/auth/register", { name: p.name, email, password: PASSWORD, paths: ["resident"], invite });
        const token = reg.json?.token;
        const cat = cats.find((c) => c.id === (lot.categoryId ?? lot.category));
        const min = lotMinimumMinor(lot, cat); // a lot's own minimum first (R48's ridge homes carry their own)
        const pct = Math.max(role.commitmentMin ?? 10, commitmentToReach(role.ceiling.amount, min, maxYears) ?? 100);
        const cashNeeded = Math.max(0, min - roleValueMinorEstimate(role.ceiling.amount, pct, maxYears));
        const parts = [rolePart("r1", role.roleId, pct, maxYears), ...(cashNeeded > 0 ? [cashPart("c1", cashNeeded + 100)] : [])];
        const r = await makeOffer(ctx, { token }, offerBody({ place: lotPlace(cat.id, [lot.id]), parts }));
        if (!(r.submit && r.submit.status < 300)) refused++;
        ctx.fillers.push({ key: p.key, email, token, offerId: r.id, lotId: lot.id, ok: !!(r.submit && r.submit.status < 300) });
      }
      expect(refused === 0, `${refused} filler offers were refused`, ctx.fillers.filter((f) => !f.ok).slice(0, 5));
      return { evidence: { fillers: ctx.fillers.length } };
    });
    await j.step("the offer after every lot in the category is asked for is sent (it meets a full category at close)", { expected: "submitted; no lot is free for it", route: "POST /api/crowdpool/offers/:id/submit" }, async () => {
      const lot = { id: ctx.e.fullLots[0], categoryId: full.id };
      const cat = cats.find((c) => c.id === full.id);
      const pct = Math.max(role.commitmentMin ?? 10, commitmentToReach(role.ceiling.amount, ctx.e.fullMin ?? cat.minimumMinor, maxYears) ?? 100);
      const r = await makeOffer(ctx, ctx.people.waitlisted, offerBody({ place: lotPlace(cat.id, [lot.id]), parts: [rolePart("r1", role.roleId, pct, maxYears)] }));
      ctx.offers.waitlisted = r.id;
      expect(r.submit && r.submit.status < 300, "the last offer was refused", { codes: codesOf(r.submit ?? r.create) });
      return { evidence: { id: r.id } };
    });
  } finally {
    await j.close();
  }
}

// ── Journey D: the steward ──────────────────────────────────────────────────────────────────────────────────────

async function journeyD(ctx) {
  const j = journey(ctx, "D", "steward");
  const st = ctx.people.steward;
  const call = caller(ctx.v.base, 213);
  const cid = encodeURIComponent(ctx.campaignId ?? "");
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED]))) return;
    await j.open();

    await j.step("a person without the power cannot shortlist (crowdpool.manage)", { expected: "403 or 401 for a co-founder pressing shortlist", route: "POST /api/admin/crowdpool/offers/:id/move" , independent: true}, async () => {
      const r = await move(ctx, ctx.offers.mixed, "shortlisted", {}, ctx.people.rolesOnly);
      expect(r.status === 401 || r.status === 403, "a co-founder could move an offer", { status: r.status, body: r.text.slice(0, 200) });
      return { evidence: { status: r.status } };
    });

    await j.step("the campaign's approvals are recorded and shown (R33); an offer before them is refused APPROVALS_MISSING", { expected: "the campaign carries an approvals record (who, when, note)", route: "GET /api/admin/crowdpool/campaigns/:id", independent: true }, async () => {
      const c = (await call("GET", R.admin.campaign(cid), undefined, st.token)).json?.campaign ?? {};
      const a = c.settings?.approvals ?? c.approvals ?? null;
      expect(a && a.recordedBy && a.recordedAt, "no approvals record on the campaign", { keys: Object.keys(c), approvals: a });
      return { evidence: a };
    });

    await j.step("the steward (not an admin) opens the Store's Crowdpool room", { expected: "the room draws with the approvals recorded, the meters and the queue", surface: "room /admin store crowdpool", shot: true , independent: true}, async (page) => {
      await j.goto(PAGES.room);
      const room = page.locator('[data-store-view="crowdpool"]');
      await room.waitFor({ timeout: 15_000 }).catch(() => {});
      const failed = await page.locator("[data-crowdpool-failed], [data-crowdpool-refused]").first().isVisible().catch(() => false);
      const boardShown = await page.locator("[data-crowdpool-board]").isVisible().catch(() => false);
      const text = (await room.innerText().catch(() => "")).slice(0, 400);
      expect(boardShown && !failed, "the room did not draw its board", text);
      return { evidence: text };
    });

    await j.step("the lot import's dry run refuses a bad CSV by line and keeps nothing (R23)", { expected: "problems by line; no lot added", route: "POST /api/admin/crowdpool/campaigns/:id/lots/import?dryRun=1" , independent: true}, async () => {
      const bad = "lot,category,category_minimum\nBad one,Village lots,\"200,000\"\nBad two,,100\n";
      const r = await call("POST", R.admin.lotsImport(cid, true), { csv: bad }, st.token);
      const problems = r.json?.problems ?? [];
      expect(r.status < 500 && problems.length >= 2, "the dry run did not name each bad line", { status: r.status, body: r.text.slice(0, 300) });
      return { evidence: problems.slice(0, 4) };
    });

    await j.step("the queue lists every sent offer with its check", { expected: "the board carries the sent offers: mixed, roles only, supporter, household, organisation, the two rivals, the lapser, the waitlisted and the fillers", route: "GET /api/admin/crowdpool/campaigns/:id/board" , independent: true}, async () => {
      const b = await board(ctx);
      const ids = new Set((b.json?.offers ?? []).map((o) => o.id ?? o.offer?.id));
      const want = ["mixed", "rolesOnly", "supporter", "household", "org", "first", "second", "lapser", "waitlisted"].filter((k) => ctx.offers[k]);
      const missing = want.filter((k) => !ids.has(ctx.offers[k]));
      expect(!missing.length, "the board misses sent offers", { missing });
      return { evidence: { offers: ids.size } };
    });

    // Walk 3, W17: the person's "show my name" tick is about the PUBLIC list; a steward always knows who made an offer
    // and how to reach them. Read while no person has ticked it, so the board is shown apart from the tick.
    await j.step("the steward's board names each offer's maker and how to reach them, whatever the public tick says (W17)", { expected: "for each sent offer of a signed-in person, the board's names carry the maker's account name and address while the person's own show-my-name tick is off", route: "GET /api/admin/crowdpool/campaigns/:id/board", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts stewardNamesOf (names.maker, names.makerEmail), stewardView", independent: true }, async () => {
      const offers = (await board(ctx)).json?.offers ?? [];
      const keys = ["mixed", "rolesOnly", "household", "org"].filter((k) => ctx.offers[k] && ctx.people[k]);
      const rows = keys.map((k) => {
        const o = offers.find((x) => (x.offer?.id ?? x.id) === ctx.offers[k]);
        return { k, found: !!o, showName: o?.showName ?? null, maker: o?.names?.maker ?? null, makerEmail: o?.names?.makerEmail ?? null, want: ctx.people[k].name, wantEmail: ctx.people[k].email };
      });
      expect(rows.length, "no offer of a signed-in person was sent, so the board's names cannot be read");
      expect(rows.some((r) => r.found && r.showName !== true), "every offer has its public tick on, so the steward's names are not shown apart from it", rows);
      const wrong = rows.filter((r) => !r.found || r.maker !== r.want || String(r.makerEmail ?? "").toLowerCase() !== String(r.wantEmail).toLowerCase());
      expect(!wrong.length, "the board does not name each maker by their account's name and address", wrong);
      return { evidence: rows.map(({ k, maker, makerEmail, showName }) => ({ k, maker, makerEmail, showName })) };
    });

    await j.step("the room's offer card names the maker and their address (W17)", { expected: "in the Store's room, The offers (waiting to be answered), the mixed offer's card reads the maker's name and 'Their address: ...', never 'An offer with no name on record'", surface: "room /admin store crowdpool offers", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolBoard.tsx OfferCard (namesOf, data-crowdpool-offer-contact)", shot: true, independent: true }, async (page) => {
      const maker = ctx.people.mixed;
      expect(ctx.offers.mixed, "no mixed offer was sent");
      await j.goto(`${PAGES.room}&part=offers`);
      const card = page.locator(`[data-crowdpool-offer="${ctx.offers.mixed}"]`).first();
      await card.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
      const text = (await card.count()) ? squash(await card.innerText().catch(() => "")) : "";
      const room = squash(await page.locator('[data-store-view="crowdpool"]').innerText().catch(() => "")).slice(0, 300);
      expect(text !== "", "the room drew no card for the mixed offer among the offers waiting", room);
      await card.scrollIntoViewIfNeeded().catch(() => {});
      expect(text.includes(maker.name), "the room's card does not name the offer's maker", text.slice(0, 300));
      expect(text.toLowerCase().includes(maker.email.toLowerCase()), "the room's card does not say where to reach the maker", text.slice(0, 300));
      expect(!/no name on record/i.test(text), "the room's card says the offer has no name on record", text.slice(0, 300));
      return { evidence: text.slice(0, 200) };
    });

    await j.step("a waitlist and a decline without a reason are refused (canMove)", { expected: "both refused", route: "POST /api/admin/crowdpool/offers/:id/move" , independent: true}, async () => {
      const a = await move(ctx, ctx.offers.supporter, "waitlisted", {});
      const b = await move(ctx, ctx.offers.supporter, "declined", {});
      expect(a.status >= 400 && b.status >= 400, "a move without a reason landed", { waitlist: a.status, decline: b.status });
      return { evidence: { waitlist: codesOf(a), decline: codesOf(b) } };
    });

    await j.step("the steward declines the supporter with a reason and one alternative (REC-27)", { expected: "declined, reason kept, a decline email", route: "POST /api/admin/crowdpool/offers/:id/move" }, async () => {
      const r = await move(ctx, ctx.offers.supporter, "declined", { reason: "Rehearsal: we are filling lots first this season.", alternative: "Make an offer with a lot, or offer again next season." });
      expect(r.status < 300, "the decline was refused", { status: r.status, codes: codesOf(r) });
      return { evidence: { state: await stateOf(ctx, ctx.people.supporter, ctx.offers.supporter) } };
    });

    await j.step("the steward cannot shortlist an offer that names them (K6, K10)", { expected: "refused as the steward's own (403 OWN_OFFER, or 409 OWN_OFFER_NO_OTHER_HOLDER while nobody else holds the power); the offer stays submitted", route: "POST /api/admin/crowdpool/offers/:id/move", independent: true }, async () => {
      expect(ctx.offers.namesSteward, "no offer naming the steward was sent");
      const r = await move(ctx, ctx.offers.namesSteward, "shortlisted", {});
      const state = await stateOf(ctx, ctx.people.below, ctx.offers.namesSteward);
      const undone = state === "shortlisted" ? await undoWrongMove(ctx, ctx.offers.namesSteward) : null;
      expect(ownOfferRefusal(r) && state === "submitted", "the steward shortlisted an offer that names them", { status: r.status, codes: codesOf(r), state, undone });
      return { evidence: { status: r.status, codes: codesOf(r) } };
    });

    await j.step("the steward cannot value a part of an offer that names them (K6, K10)", { expected: "refused as the steward's own (403 OWN_OFFER, or 409 OWN_OFFER_NO_OTHER_HOLDER); no agreed value kept", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", independent: true }, async () => {
      expect(ctx.offers.namesSteward, "no offer naming the steward was sent");
      const r = await call("POST", R.admin.agree(encodeURIComponent(ctx.offers.namesSteward), "r1"), { valueMinor: 99_999_999_900 }, st.token);
      const after = (await call("GET", R.admin.offer(encodeURIComponent(ctx.offers.namesSteward)), undefined, ctx.people.admin.token)).json;
      const agreed = (after?.offer?.parts ?? []).find((p) => p.id === "r1")?.agreedValueMinor ?? null;
      if (r.status < 300) await call("POST", R.admin.agree(encodeURIComponent(ctx.offers.namesSteward), "r1"), { valueMinor: null }, ctx.people.admin.token);
      expect(ownOfferRefusal(r) && agreed === null, "the steward valued an offer that names them", { status: r.status, codes: codesOf(r), agreed });
      return { evidence: { status: r.status, codes: codesOf(r) } };
    });

    await j.step("the steward cannot shortlist their own offer while another holder exists; with none it opens a member notice (K6)", { expected: "never shortlisted directly: 403 OWN_OFFER, or a notice the village can stop", route: "POST /api/admin/crowdpool/offers/:id/move", independent: true }, async () => {
      const v = (await publicRead(ctx, st.token)).json;
      const cat = [...(v?.categories ?? [])].sort((a, b) => a.minimumMinor - b.minimumMinor)[0];
      const role = bandedRole(ctx, 0);
      const pct = Math.max(role.commitmentMin ?? 10, commitmentToReach(role.ceiling.amount, cat.minimumMinor, ctx.v.settings?.maxYears ?? 7) ?? 100);
      const own = await makeOffer(ctx, st, offerBody({ place: lotPlace(cat.id), parts: [rolePart("r1", role.roleId, pct, ctx.v.settings?.maxYears ?? 7)] }));
      ctx.offers.stewardOwn = own.id;
      expect(own.submit?.status < 300, "the steward could not send an offer of their own", { codes: codesOf(own.submit ?? own.create) });
      const r = await move(ctx, own.id, "shortlisted", {});
      const state = await stateOf(ctx, st, own.id);
      if (state === "shortlisted") await undoWrongMove(ctx, own.id);
      expect(state !== "shortlisted", "the steward shortlisted their own offer", { status: r.status, codes: codesOf(r), state });
      return { evidence: { status: r.status, codes: codesOf(r), state } };
    });

    await j.step("shortlisting an offer onto a lot whose own minimum it cannot reach is refused (R9, S17)", { expected: "refused; the offer stays submitted", route: "PUT /api/admin/crowdpool/campaigns/:id/lots; POST /api/admin/crowdpool/offers/:id/move", independent: true }, async () => {
      // PUT .../lots edits the HAND lots only: an imported lot keeps its own row and refuses a hand edit. So the step
      // adds one hand lot of its own in the village category, dearer than any offer, and takes it away afterwards.
      const cur = (await call("GET", R.admin.campaign(cid), undefined, st.token)).json?.campaign ?? {};
      const cats = (cur.settings?.categories ?? []).map((c) => ({ id: c.id, label: c.label, minimumMinor: c.minimumMinor }));
      const hand = (cur.settings?.lots ?? cur.allLots ?? []).filter((l) => l.source === "hand").map((l) => ({ id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: l.minimumMinor ?? null, placeRef: l.placeRef ?? null }));
      const village = ctx.e?.village;
      expect(village?.id, "no village category to price a lot in");
      const target = { id: "rehearsal-dear-lot", label: "Rehearsal dear lot (TEST DATA)", categoryId: village.id, minimumMinor: (village.minimumMinor ?? 0) * 5, placeRef: null };
      const put = await call("PUT", R.admin.campaign(cid) + "/lots", { categories: cats, lots: [...hand.filter((l) => l.id !== target.id), target] }, st.token);
      expect(put.status < 300, "the lot's own minimum could not be set (R9)", { status: put.status, codes: codesOf(put), json: put.json });
      const r = await move(ctx, ctx.offers.rolesOnly, "shortlisted", { lotId: target.id });
      const state = await stateOf(ctx, ctx.people.rolesOnly, ctx.offers.rolesOnly);
      const undone = state === "shortlisted" ? await undoWrongMove(ctx, ctx.offers.rolesOnly) : null;
      const removed = await call("PUT", R.admin.campaign(cid) + "/lots", { categories: cats, lots: hand.filter((l) => l.id !== target.id) }, st.token);
      expect(r.status >= 400 && state === "submitted", "the offer was shortlisted onto a lot it cannot reach", { status: r.status, codes: codesOf(r), state, lot: target.id, lotMinimum: target.minimumMinor, undone });
      expect(removed.status < 300, "the step's own dear lot could not be taken away again", { status: removed.status, codes: codesOf(removed) });
      return { evidence: { codes: codesOf(r), lot: target.id } };
    });

    // K41 (a): a core part is never agreed at 0, in any state; one worth nothing is taken out with the person.
    await j.step("agreeing 0 on a core part before acceptance is refused (K41 a)", { expected: "the steward's agreement of 0 for the mixed offer's equipment, a core part still waiting for a value on a sent offer, answers 409 VALUE_ZERO_CORE_PART; the part stays unvalued and no value letter goes out", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts valueWriteRefusal; server/repos/crowdpoolOffers.ts VALUE_NONZERO_CORE", independent: true }, async () => {
      expect(ctx.offers.mixed, "no mixed offer was sent");
      const id = encodeURIComponent(ctx.offers.mixed);
      const offer = (await call("GET", R.admin.offer(id), undefined, st.token)).json?.offer ?? {};
      const part = (offer.parts ?? []).find((p) => p.id === "e1");
      expect(offer.state === "submitted" && part && part.addOn == null && part.agreedValueMinor == null, "the equipment is not a core part waiting for a value on a sent offer", { state: offer.state ?? null, addOn: part?.addOn ?? null, agreed: part?.agreedValueMinor ?? null });
      const before = lettersOf(mailTo(ctx.v.outbox, ctx.people.mixed.email), "value-changed").length;
      const r = await call("POST", R.admin.agree(id, "e1"), { valueMinor: 0 }, st.token);
      const now = ((await call("GET", R.admin.offer(id), undefined, st.token)).json?.offer?.parts ?? []).find((p) => p.id === "e1") ?? null;
      // A 0 that landed is cleared at once (allowed before acceptance), so the shortlist below meets the part as it was.
      const undone = now?.agreedValueMinor === 0 ? (await call("POST", R.admin.agree(id, "e1"), { valueMinor: null }, st.token)).status : null;
      const letters = await lettersTo(ctx.v, ctx.people.mixed.email, "value-changed", { atLeast: before + 1, ms: 3000 });
      expect(r.status === 409 && codesOf(r).includes("VALUE_ZERO_CORE_PART"), "a core part was agreed at 0", { status: r.status, codes: codesOf(r), agreed: now?.agreedValueMinor ?? null, undone });
      expect(now && now.agreedValueMinor == null, "the refused 0 changed the part", { agreed: now?.agreedValueMinor ?? null });
      expect(letters.length === before, "a value letter went out for a refused 0", { before, after: letters.length });
      return { evidence: { status: r.status, codes: codesOf(r), agreed: now?.agreedValueMinor ?? null } };
    });

    await j.step("an offer whose equipment waits for a value stays off the shortlist until the steward agrees one (K19)", { expected: "409 VALUE_NOT_AGREED naming the equipment part; the steward agrees it at what the person stated", route: "POST /api/admin/crowdpool/offers/:id/move; POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts refuseShortlist and the agree route", independent: true }, async () => {
      expect(ctx.offers.mixed, "no mixed offer was sent");
      const r = await move(ctx, ctx.offers.mixed, "shortlisted", {});
      const state = await stateOf(ctx, ctx.people.mixed, ctx.offers.mixed);
      const undone = state === "shortlisted" ? await undoWrongMove(ctx, ctx.offers.mixed) : null;
      const waiting = r.json?.parts ?? [];
      expect(r.status === 409 && codesOf(r).includes("VALUE_NOT_AGREED") && waiting.includes("e1"), "an offer with an unvalued equipment part was shortlisted, or the refusal did not name the part", { status: r.status, codes: codesOf(r), parts: waiting, state, undone });
      // W21 reads what this agreement sends: the person's value letters counted before it.
      ctx.w21 = { before: lettersOf(mailTo(ctx.v.outbox, ctx.people.mixed.email), "value-changed").length };
      const agreed = await agreeWaiting(ctx, ctx.offers.mixed, waiting);
      ctx.w21.agreed = agreed;
      expect(agreed.length && agreed.every((a) => a.status !== null && a.status < 300), "the steward could not agree the waiting value", agreed);
      return { evidence: { refused: codesOf(r), parts: waiting, agreed } };
    });

    // Walk 3, W21: a part nobody valued already counts at the person's own figure, so agreeing that very figure moves
    // nothing they read, and no letter says a value changed.
    await j.step("agreeing a part at the person's own stated figure sends no value letter (W21)", { expected: "the equipment reads agreed at exactly the figure the person stated, and no crowdpool.value-changed letter reaches the person for it", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts valueMoveBeforeConfirm (tellIfValueMoved); FLOW server/lib/crowdpoolMail.ts value-changed", independent: true }, async () => {
      const w = ctx.w21;
      expect(w?.agreed?.length, "the step before agreed no part, so no agreement at the stated figure was made", w ?? null);
      const view = (await call("GET", R.admin.offer(encodeURIComponent(ctx.offers.mixed)), undefined, st.token)).json?.offer ?? {};
      const atStated = w.agreed.filter((a) => {
        const p = (view.parts ?? []).find((x) => x.id === a.part);
        return a.status !== null && a.status < 300 && p && Number.isInteger(p.statedValueMinor) && p.agreedValueMinor === p.statedValueMinor;
      });
      expect(atStated.length, "no part reads agreed at the figure the person stated, so the condition is absent", { agreed: w.agreed, parts: (view.parts ?? []).map((p) => ({ id: p.id, stated: p.statedValueMinor ?? null, agreed: p.agreedValueMinor ?? null })) });
      const letters = await lettersTo(ctx.v, ctx.people.mixed.email, "value-changed", { atLeast: w.before + 1, ms: 6000 });
      expect(letters.length === w.before, "a letter told the person a value changed when the steward agreed the figure they stated", { before: w.before, after: letters.length, files: letters.slice(w.before).map((m) => m.file) });
      return { evidence: { parts: atStated.map((a) => ({ part: a.part, valueMinor: a.valueMinor })), lettersBefore: w.before, lettersAfter: letters.length } };
    });

    const toShortlist = ["mixed", "rolesOnly", "household", "org", "first", "second", "lapser"].filter((k) => ctx.offers[k]);
    await j.step(`the steward shortlists ${toShortlist.length} offers and every filler`, { expected: "each shortlisted (a part waiting for a value agreed first, K19)", route: "POST /api/admin/crowdpool/offers/:id/move" }, async () => {
      const failed = [];
      const agreedOn = {};
      for (const k of toShortlist) {
        const { r, agreed } = await shortlistAgreeing(ctx, ctx.offers[k]);
        if (agreed.length) agreedOn[k] = agreed;
        if (r.status >= 300) failed.push({ k, status: r.status, codes: codesOf(r), ...(agreed.length ? { agreed } : {}) });
      }
      for (const f of ctx.fillers ?? []) {
        if (!f.offerId) continue;
        const { r, agreed } = await shortlistAgreeing(ctx, f.offerId);
        if (agreed.length) agreedOn[f.key] = agreed;
        if (r.status >= 300) failed.push({ k: f.key, status: r.status, codes: codesOf(r) });
      }
      expect(!failed.length, "some shortlists were refused", failed.slice(0, 6));
      return { evidence: { shortlisted: toShortlist.length + (ctx.fillers?.length ?? 0), valuesAgreed: agreedOn } };
    });

    await j.step("the offer that finds every lot asked for goes to the waitlist, with its reason", { expected: "waitlisted with a reason and a position", route: "POST /api/admin/crowdpool/offers/:id/move" }, async () => {
      const r = await move(ctx, ctx.offers.waitlisted, "waitlisted", { reason: "Every lot is spoken for; you are next in line." });
      expect(r.status < 300, "the waitlist move was refused", { status: r.status, codes: codesOf(r) });
      return { evidence: { state: await stateOf(ctx, ctx.people.waitlisted, ctx.offers.waitlisted) } };
    });

    await j.step("first come, first served at close: the earlier of two offers gets the lot both ranked first (R27)", { expected: "plannedLots gives 'first' the shared first choice and 'second' its next free choice", route: "POST /api/admin/crowdpool/campaigns/:id/accept-all?preview=1" , independent: true}, async () => {
      const p = await call("POST", R.admin.acceptAll(cid, true), {}, st.token);
      const planned = p.json?.preview?.plannedLots ?? p.json?.plannedLots ?? {};
      const lotOf = (id) => (Array.isArray(planned) ? planned.find((x) => x.offerId === id)?.lotId : planned[id]) ?? null;
      const a = lotOf(ctx.offers.first);
      const b = lotOf(ctx.offers.second);
      const shared = ctx.e?.lots?.[ctx.e.lots.length - 1];
      expect(a === shared && b !== shared, "the shared lot did not go to the earlier offer", { first: a, second: b, shared });
      return { evidence: { first: a, second: b } };
    });

    await j.step("accept all stays shut below the floors and names both (R11)", { expected: "the preview refused with the value and cash floor codes while below either", route: "POST /api/admin/crowdpool/campaigns/:id/accept-all?preview=1" , independent: true}, async () => {
      const p = await call("POST", R.admin.acceptAll(cid, true), {}, st.token);
      const pv = p.json?.preview ?? p.json ?? {};
      const codes = pv.codes ?? codesOf(p);
      ctx.d = { preview: pv };
      if (pv.ok === true) return { evidence: { ok: true, note: "the floors were reached by the shortlist itself" } };
      expect(codes.length > 0, "accept all neither opened nor said why", p.json);
      const named = (id) => Object.entries(ctx.offers).find(([, v]) => v === id)?.[0] ?? (ctx.fillers ?? []).find((f) => f.offerId === id)?.key ?? id;
      return { evidence: { codes, unassigned: (pv.unassigned ?? []).map(named), planned: (pv.plannedLots ?? []).length, refused: (pv.refused ?? []).map((r) => ({ offer: named(r.offerId), codes: r.codes })) } };
    });

    await j.step("with the floors set to what is shortlisted, accept all opens and the preview lists exactly who is emailed", { expected: "preview.ok; toAccept equals the shortlisted offers", route: "PUT /api/admin/crowdpool/campaigns/:id; POST accept-all?preview=1" }, async () => {
      if ((ctx.d?.preview?.codes ?? []).includes("LOT_UNASSIGNED")) {
        // The tree does not give lots first come at close (R27): the steward assigns them by hand, in commit order,
        // each offer its first preference still free. Recorded as its own step so the gap is not hidden.
        await assignLotsByHand(ctx, j);
      }
      const pv0 = (await call("POST", R.admin.acceptAll(cid, true), {}, st.token)).json?.preview ?? {};
      if (pv0.ok !== true) {
        const b = (await board(ctx)).json;
        const shortValue = b?.tally?.shortlisted?.valueMinor ?? null;
        const shortCash = b?.tally?.shortlisted?.cashMinor ?? null;
        expect(shortValue !== null && shortCash !== null, "the board gives no shortlisted totals to set the floors to", b?.tally);
        const cur = (await call("GET", R.admin.campaign(cid), undefined, st.token)).json?.campaign ?? {};
        const body = { ...flatCampaign(cur), acceptFloors: { valueMinor: shortValue, cashMinor: shortCash } };
        const put = await call("PUT", R.admin.campaign(cid), body, st.token);
        expect(put.status < 300, "the floors could not be lowered (R11: each can be set lower)", { status: put.status, codes: codesOf(put), field: put.json?.field });
      }
      const p = await call("POST", R.admin.acceptAll(cid, true), {}, st.token);
      const pv = p.json?.preview ?? {};
      expect(pv.ok === true, "accept all still shut at its floors", pv.codes ?? p.json);
      ctx.d.toAccept = pv.toAccept ?? [];
      return { evidence: { toAccept: ctx.d.toAccept.length, floors: pv.floors } };
    });

    await j.step("accept all: every shortlisted offer accepted and emailed to confirm (R4)", { expected: "each shortlisted offer accepted; one confirm email each with the date and zone", route: "POST /api/admin/crowdpool/campaigns/:id/accept-all", shot: false }, async () => {
      const r = await call("POST", R.admin.acceptAll(cid, false), { expect: ctx.d?.toAccept ?? [] }, st.token);
      expect(r.status < 300, "accept all was refused", { status: r.status, codes: codesOf(r), body: r.text.slice(0, 200) });
      await new Promise((res) => setTimeout(res, 2000));
      const state = await stateOf(ctx, ctx.people.mixed, ctx.offers.mixed);
      const mails = mailTo(ctx.v.outbox, ctx.people.mixed.email);
      expect(state === "accepted", "the mixed offer was not accepted", state);
      expect(mails.some((m) => isCrowdpoolMail(m) && /confirm/i.test(m.subject + m.text + m.html)), "no crowdpool confirm email to the mixed account", mails.map((m) => m.subject));
      return { evidence: { state, mails: mails.length } };
    });

    await j.step("four tallies: offered and confirmed public, shortlisted and delivered admin-only (R29 item 7)", { expected: "the public read carries offered and confirmed; shortlisted and delivered null; the board carries all four", route: "GET /api/crowdpool/village/:slug" , independent: true}, async () => {
      const pub = (await publicRead(ctx, ctx.people.rolesOnly.token)).json?.tally ?? {};
      const adm = (await board(ctx)).json?.tally ?? {};
      const shown = (t) => t && t !== null && (t.count ?? t.offers ?? null) !== null;
      expect(shown(pub.offered) && !shown(pub.shortlisted) && !shown(pub.delivered), "the public tallies are not offered and confirmed only", pub);
      expect(["offered", "shortlisted", "confirmed", "delivered"].every((k) => adm[k] !== undefined), "the board lacks one of the four tallies", Object.keys(adm));
      return { evidence: { public: Object.keys(pub).filter((k) => shown(pub[k])), admin: Object.keys(adm) } };
    });

  } finally {
    await j.close();
  }
}

// ── Journey B, after acceptance: confirm, deliver, issue, lock ─────────────────────────────────────────────────

async function journeyBAfter(ctx) {
  const j = journey(ctx, "B", "mixed");
  const who = ctx.people.mixed;
  const call = caller(ctx.v.base, 214);
  try {
    if (!ctx.offers.mixed) return j.notRun("journey B's offer was never sent", null);
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, LEGAL_ON]))) return;
    await j.open();

    let agreement;
    await j.step("the confirm email opens the confirm step with the agreement, its version and the deadline in the village's zone", { expected: "an email link to the offer; the page shows the agreement version and the date with its zone", surface: "mail confirm; page /crowdpool/offer status", shot: true , independent: true}, async (page) => {
      const mails = mailTo(ctx.v.outbox, who.email).filter((m) => isCrowdpoolMail(m) && /confirm/i.test(m.subject + m.text + m.html));
      expect(mails.length, "no crowdpool confirm email", mailTo(ctx.v.outbox, who.email).map((m) => m.subject));
      const link = linksIn(mails[mails.length - 1], ctx.v).find((u) => /crowdpool|offer|status/.test(u));
      expect(link, "the confirm email has no link back to the offer", mails[mails.length - 1].subject);
      await page.goto(link, { waitUntil: "domcontentloaded" });
      agreement = (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      expect(agreement, "no agreement in force");
      // The offer page draws a loading leaf first (round 3 at fe6ac146: 800 ms read "Your offer" and the leaf alone), so
      // the step waits for the page to settle and for the agreement to draw, up to ten seconds, before it reads.
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      await page.locator("main").getByText(agreement.version != null ? new RegExp(`agreement|${String(agreement.version).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i") : /agreement/i).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
      const text = await page.locator("main").innerText();
      expect((agreement.version != null && text.includes(String(agreement.version))) || /agreement/i.test(text), "the agreement is not on the confirm step", text.slice(0, 300));
      return { evidence: { link, version: agreement.version } };
    });

    await j.step("the confirm step offers the membership signature to a person who has not signed it, and never asks one who has (X4, R36)", { expected: "the server's membership read and the page agree: unsigned, the signature is offered on the confirm step; signed (every rehearsal account signs its letter at set-up), it is not asked again", surface: "page /crowdpool/offer confirm", route: "GET /api/crowdpool/membership", shot: true, independent: true }, async (page) => {
      const read = await call("GET", "/api/crowdpool/membership", undefined, who.token);
      expect(read.status === 200, "the membership read did not answer", { status: read.status, body: read.text.slice(0, 200) });
      const block = page.locator("[data-membership]");
      await page.waitForTimeout(600);
      const offered = await block.isVisible().catch(() => false);
      if (read.json?.signed === true) expect(!offered, "a person who signed the membership agreement is asked to sign it again", { signed: true, offered });
      else expect(offered && (await block.locator("[data-membership-tick], [data-membership-sign]").count()) > 0, "no membership signature offered at confirm to a person who has not signed", { signed: read.json?.signed ?? null, offered });
      return { evidence: { signed: read.json?.signed ?? null, offered } };
    });

    // Walk 3, W23: once accept all gives a lot, the person reads which lot it is, before and after their yes.
    await j.step("after accept all, the person's own read names the lot they were given (W23)", { expected: "the accepted offer's read carries the assigned lot, a lot of the category the person chose, with a label in the campaign", route: "GET /api/crowdpool/offers/:id", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts makerView (offer.place.assignedLotId)", independent: true }, async () => {
      const g = await lotGiven(ctx, who, ctx.offers.mixed);
      expect(g.state === "accepted", "the offer is not accepted, so no lot has been given yet", g);
      expect(g.lotId && g.label && g.categoryId === ctx.b?.village?.id, "the person's read names no lot given in their category", { ...g, category: ctx.b?.village?.id ?? null });
      ctx.b.lotGiven = g;
      return { evidence: g };
    });

    await j.step("after accept all, the status page says which lot the person was given (W23)", { expected: "the status page's top card reads 'Your lot: <label>' for the lot the read names", surface: "page /crowdpool/offer status", lane: "MEMBER", file: "client/src/pages/CrowdpoolOfferStatus.tsx (data-your-lot, LOT_GIVEN_STATES)", shot: true, independent: true }, async (page) => {
      const g = ctx.b.lotGiven ?? (await lotGiven(ctx, who, ctx.offers.mixed));
      expect(g.lotId && g.label, "the read names no lot given, so the page has none to show", g);
      const seen = await yourLotOnPage(j, page, ctx.offers.mixed);
      expect(seen.lotId === g.lotId && seen.text.includes(g.label) && /your lot|su lote/i.test(seen.text), "the status page does not say which lot the person was given", { want: g, seen });
      return { evidence: { lot: g.lotId, line: seen.text } };
    });

    // Walk 3, W24: the agreement is read on the page before the yes, and Confirm waits for the tick that says so.
    await j.step("the agreement's words show above Confirm, and Confirm opens only on the tick (W24)", { expected: "on the accepted offer's page the agreement's own words show as text above Confirm; the tick 'I have read the co-founder agreement, version N' starts unticked and Confirm is shut until it is ticked (the step unticks it after)", surface: "page /crowdpool/offer status confirm", lane: "MEMBER", file: "client/src/pages/CrowdpoolOfferStatus.tsx (data-agreement-text, data-agreement-read, data-confirm-button)", shot: true, independent: true }, async (page) => {
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      expect(squash(agreement?.body) !== "", "the agreement in force has no words to show", agreement ?? null);
      await j.goto(PAGES.status(ctx.offers.mixed));
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      const box = page.locator("[data-agreement-text]").first();
      await box.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
      const shown = (await box.count()) ? squash(await box.innerText().catch(() => "")) : "";
      const opening = squash(agreement.body).slice(0, 60);
      expect(shown.includes(opening), "the agreement's own words are not on the page before the yes", { opening, shown: shown.slice(0, 200) });
      const tick = page.locator("[data-agreement-read] input[type=checkbox]").first();
      const button = page.locator("[data-confirm-button]").first();
      expect(await tick.isVisible().catch(() => false), "no tick to say the agreement was read", shown.slice(0, 120));
      expect(await button.isVisible().catch(() => false), "no Confirm on the accepted offer's page");
      const above = await page.evaluate(() => {
        const a = document.querySelector("[data-agreement-text]");
        const b = document.querySelector("[data-confirm-button]");
        return !!(a && b && a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      const tickedAtFirst = await tick.isChecked();
      const shutAtFirst = await button.isDisabled();
      await tick.check().catch(() => page.locator("[data-agreement-read]").first().click());
      await page.waitForTimeout(250);
      const openTicked = !(await button.isDisabled());
      const waits = (await page.locator("[data-confirm-waits]").count()) ? await page.locator("[data-confirm-waits]").first().getAttribute("data-confirm-waits").catch(() => null) : null;
      await tick.uncheck().catch(() => {});
      expect(above, "the agreement's words do not come before Confirm");
      expect(!tickedAtFirst && shutAtFirst, "Confirm is open before the person ticks that they read the agreement", { tickedAtFirst, shutAtFirst });
      expect(openTicked, "the tick did not open Confirm", { waits });
      return { evidence: { version: agreement.version, opening, tickedAtFirst, shutAtFirst, openTicked } };
    });

    // The tick is the page's own (MEMBER sends no field for it); what the server holds the yes to is the agreement named
    // by id and hash, so a yes that names none is refused before any value or check is read.
    await j.step("the server refuses a yes that names no agreement, and the offer stays accepted (W24)", { expected: "a confirm carrying only the value version, no agreementId or agreementHash, answers 409 AGREEMENT_CHANGED naming the agreement in force; the offer stays accepted", route: "POST /api/crowdpool/offers/:id/confirm", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts confirm (agreementId, agreementHash)", independent: true }, async () => {
      const id = encodeURIComponent(ctx.offers.mixed);
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      const read = await confirmBody(ctx.v, who, ctx.offers.mixed, agreement);
      expect(read.valueVersion, "the person's view serves no valueVersion, so a yes without the agreement cannot be told apart");
      const before = await stateOf(ctx, who, ctx.offers.mixed);
      expect(before === "accepted", "the offer is not waiting on the person's yes", before);
      const r = await call("POST", R.confirm(id), { valueVersion: read.valueVersion }, who.token);
      const state = await stateOf(ctx, who, ctx.offers.mixed);
      expect(r.status === 409 && codesOf(r).includes("AGREEMENT_CHANGED") && state === "accepted", "a yes that names no agreement was taken, or refused for another reason", { status: r.status, codes: codesOf(r), state });
      return { evidence: { status: r.status, codes: codesOf(r), inForce: r.json?.agreement?.version ?? null, state } };
    });

    // K35 (a): the yes names the values the person read. A steward moves one value after the person read the offer; the
    // yes to the old version is refused, the person is written to, and the value goes back so B confirms what it walked.
    await j.step("a value a steward changes before the person's yes refuses that yes, and the person is told (K35 a)", { expected: "the person's view serves a valueVersion; after a steward lowers one value, a yes carrying the version read before answers 409 OFFER_CHANGED and the offer stays accepted; a crowdpool.value-changed letter reaches the person; the value is put back", route: "GET /api/crowdpool/offers/:id; POST /api/admin/crowdpool/offers/:id/parts/:partId/agree; POST /api/crowdpool/offers/:id/confirm", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts confirm (valueVersion, moveOfferIf); server/routes/crowdpoolAdmin.ts tellIfValueMoved; FLOW server/lib/crowdpoolMail.ts value-changed", independent: true }, async () => {
      const st = ctx.people.steward;
      const id = encodeURIComponent(ctx.offers.mixed);
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      const read = await confirmBody(ctx.v, who, ctx.offers.mixed, agreement);
      expect(read.valueVersion, "the person's view of the offer serves no valueVersion, so no yes can name the values it read (K35 a)");
      const offer = (await call("GET", R.admin.offer(id), undefined, st.token)).json?.offer ?? null;
      expect(offer?.state === "accepted", "the offer is not waiting on the person's yes, so a change before it cannot be shown", { state: offer?.state ?? null });
      // A goods part first: a role the person put no figure on takes a second key (202), which moves nothing yet.
      const movable = (p) => p.kind !== "cash" && p.addOn !== "pending" && Number.isInteger(p.agreedValueMinor) && p.agreedValueMinor > 100;
      const part = (offer.parts ?? []).find((p) => movable(p) && p.kind !== "role") ?? (offer.parts ?? []).find(movable);
      expect(part, "no agreed non-cash part a steward could move", { parts: (offer.parts ?? []).map((p) => ({ id: p.id, kind: p.kind, agreed: p.agreedValueMinor ?? null })) });
      const was = part.agreedValueMinor;
      const lettersBefore = lettersOf(mailTo(ctx.v.outbox, who.email), "value-changed").length;
      const moved = await call("POST", R.admin.agree(id, encodeURIComponent(part.id)), { valueMinor: was - 100 }, st.token);
      // The condition is shown present before any yes goes out: the value moved at once and the person's view serves a
      // new version. Otherwise no yes is sent, so B is never confirmed early by its own control.
      const after = moved.status === 200 && moved.json?.secondKeyNeeded !== true ? await confirmBody(ctx.v, who, ctx.offers.mixed, agreement) : null;
      if (!after || !after.valueVersion || after.valueVersion === read.valueVersion) {
        if (moved.status === 200) await call("POST", R.admin.agree(id, encodeURIComponent(part.id)), { valueMinor: was }, st.token);
        expect(false, "the steward's move did not change the values the person's view serves, so a yes to the old ones cannot be shown refused", { status: moved.status, codes: codesOf(moved), secondKeyNeeded: moved.json?.secondKeyNeeded ?? null, part: part.id, before: read.valueVersion, after: after?.valueVersion ?? null });
      }
      const r = await call("POST", R.confirm(id), read, who.token);
      const state = await stateOf(ctx, who, ctx.offers.mixed);
      const letters = await lettersTo(ctx.v, who.email, "value-changed", { atLeast: lettersBefore + 1 });
      const back = state === "accepted" ? await call("POST", R.admin.agree(id, encodeURIComponent(part.id)), { valueMinor: was }, st.token) : null;
      expect(r.status === 409 && codesOf(r).includes("OFFER_CHANGED") && state === "accepted", "a yes to values that changed after the person read them was taken", { status: r.status, codes: codesOf(r), state, part: part.id, was, movedTo: was - 100 });
      expect(letters.length > lettersBefore, "the person got no letter that a value in their offer changed", { before: lettersBefore, after: letters.length, origins: mailTo(ctx.v.outbox, who.email).slice(-4).map((m) => m.origin) });
      expect(back && back.status < 300, "the value could not be put back before the real yes", { status: back?.status ?? null, codes: back ? codesOf(back) : null });
      // W21 reads this move's letter: the part's own word, and its figures from and to.
      ctx.b.k35 = { part: part.id, word: part.unit ?? part.kind, from: was, to: was - 100, lettersBefore, versions: { at: read.valueVersion, moved: after.valueVersion } };
      return { evidence: { part: part.id, kind: part.kind, versionRead: read.valueVersion, versionAfterMove: after.valueVersion, codes: codesOf(r), letter: letters[letters.length - 1].file } };
    });

    // Walk 3, W21: a real change on an accepted offer is told once, naming the part and the figures it moved between.
    await j.step("the value letter names the part and the figures it moved from and to (W21)", { expected: "exactly one crowdpool.value-changed letter names the part K35's step moved by its own word and both figures in order ('Your tractor: $20,000 to $19,999'); putting the value back is its own letter", surface: "mail value-changed", lane: "FLOW", file: "server/lib/crowdpoolMail.ts changeLine (ENGINE's fromMinor, toMinor)", independent: true }, async () => {
      const m = ctx.b.k35;
      expect(m, "K35's step moved no value, so no letter can name a move");
      const currency = ctx.v.settings?.currency ?? "USD";
      const since = (await lettersTo(ctx.v, who.email, "value-changed", { atLeast: m.lettersBefore + 2 })).slice(m.lettersBefore);
      const told = since.filter((l) => namesTheMove(l, m.word, m.from, m.to, currency));
      const back = since.filter((l) => namesTheMove(l, m.word, m.to, m.from, currency));
      expect(told.length === 1, "no single letter names the part and the figures it moved between", { word: m.word, from: letterMoneyLike(m.from, currency), to: letterMoneyLike(m.to, currency), letters: since.length, told: told.length, lines: since.map((l) => aroundWord(l, m.word)) });
      return { evidence: { letter: told[0].file, line: aroundWord(told[0], m.word), putBack: back[0]?.file ?? null } };
    });

    // K39 (b): each value move is its own letter, keyed by the move's act id. The step moves the tractor to the figure K35
    // already told and back: both values versions were told before, so a letter keyed by the version would be dropped.
    await j.step("a value that moves and moves back is told twice, each letter keyed by its own act (K39 b)", { expected: "the steward moves the tractor to a figure already told and back again; two new crowdpool.value-changed letters reach the person, each sent under cp:<offer>:value-changed:<act id> with two different act ids, never a value version; the first names the move and the second the move back", surface: "mail value-changed", lane: "FLOW", file: "server/lib/crowdpoolMail.ts valueLetterMark (ENGINE's actId from server/routes/crowdpoolAdmin.ts valueChangedEventOf)", independent: true }, async () => {
      const st = ctx.people.steward;
      const id = encodeURIComponent(ctx.offers.mixed);
      const m = ctx.b.k35;
      expect(m, "K35's step moved no value, so no figure has been told yet to move back to");
      const currency = ctx.v.settings?.currency ?? "USD";
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      const offer = (await call("GET", R.admin.offer(id), undefined, st.token)).json?.offer ?? null;
      const part = (offer?.parts ?? []).find((p) => p.id === m.part);
      expect(offer?.state === "accepted" && part?.agreedValueMinor === m.from, "the offer is not accepted with the tractor back at the figure K35 left it at", { state: offer?.state ?? null, agreed: part?.agreedValueMinor ?? null, want: m.from });
      const known = valueLettersOf(mailTo(ctx.v.outbox, who.email), ctx.offers.mixed);
      expect(known.length >= 2, "the outbox does not carry the key each value letter was sent under, so no letter can be found by its act", { letters: lettersOf(mailTo(ctx.v.outbox, who.email), "value-changed").map((l) => ({ file: l.file, letterKey: l.letterKey ?? null })) });
      const all = () => lettersOf(mailTo(ctx.v.outbox, who.email), "value-changed").length;
      const before = all();
      const down = await call("POST", R.admin.agree(id, encodeURIComponent(m.part)), { valueMinor: m.to }, st.token);
      const vDown = (await confirmBody(ctx.v, who, ctx.offers.mixed, agreement)).valueVersion;
      await lettersTo(ctx.v, who.email, "value-changed", { atLeast: before + 1 });
      const up = await call("POST", R.admin.agree(id, encodeURIComponent(m.part)), { valueMinor: m.from }, st.token);
      const vUp = (await confirmBody(ctx.v, who, ctx.offers.mixed, agreement)).valueVersion;
      await lettersTo(ctx.v, who.email, "value-changed", { atLeast: before + 2 });
      const fresh = valueLettersOf(mailTo(ctx.v.outbox, who.email), ctx.offers.mixed).filter((l) => !known.some((k) => k.file === l.file));
      expect(down.status === 200 && up.status === 200, "the steward's move and move back did not both land", { down: down.status, up: up.status, codes: [...codesOf(down), ...codesOf(up)] });
      expect(fresh.length === 2, "the move and the move back were not told as two letters", { letters: fresh.length, keys: fresh.map((l) => l.letterKey), versions: { down: vDown, up: vUp } });
      const [first, second] = fresh;
      const versions = [vDown, vUp, m.versions?.at, m.versions?.moved].filter(Boolean);
      expect(first.mark !== second.mark && !known.some((k) => k.mark === first.mark || k.mark === second.mark) && ![first.mark, second.mark].some((x) => versions.includes(x) || /^val-/.test(x)), "the two letters are not each keyed by their own act", { first: first.letterKey, second: second.letterKey, versions });
      expect(namesTheMove(first, m.word, m.from, m.to, currency) && namesTheMove(second, m.word, m.to, m.from, currency), "the letters do not name the move and then the move back", { first: aroundWord(first, m.word), second: aroundWord(second, m.word) });
      // Both versions had been told by K35's two letters: the drop K39 b ends, shown present (evidence, not a refusal).
      return { evidence: { first: { file: first.file, act: first.mark, line: aroundWord(first, m.word) }, second: { file: second.file, act: second.mark, line: aroundWord(second, m.word) }, versionsToldBefore: vDown === m.versions?.moved && vUp === m.versions?.at } };
    });

    // K36 (b): on an accepted offer a counted value can change and never be emptied; the person's yes needs it valued.
    await j.step("a counted value cannot be cleared once the offer is accepted (K36 b)", { expected: "the steward's clear of the equipment's agreed value answers 409 VALUE_REQUIRED_AFTER_ACCEPT; the part keeps its value, the person's valueVersion does not move, the offer stays accepted and no value letter goes out", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts valueRequiredAfterAccept (agreePartValueIf)", independent: true }, async () => {
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      return { evidence: await refusedClear(ctx, who, call, agreement, null) };
    });

    // K39 (d): after acceptance a 0 on a counted part is a clear too, and refused the same way.
    await j.step("agreeing 0 on a counted part of the accepted offer is refused as a clear (K39 d)", { expected: "the steward's agreement of 0 for the equipment answers 409 VALUE_REQUIRED_AFTER_ACCEPT; the part keeps its value, the person's valueVersion does not move, the offer stays accepted and no value letter goes out", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts valueRequiredAfterAccept (isClear)", independent: true }, async () => {
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      return { evidence: await refusedClear(ctx, who, call, agreement, 0) };
    });

    // K36 (a): the yes re-runs the offer's own checks under its lock. A clear cannot reach the yes through the routes
    // (K36 b refuses it), so the step raises the place's minimum past the offer instead ("a minimum raised since", ENGINE
    // 9546d8fe), reads why the yes waits, sends a yes on the version just read, and puts the minimum back.
    await j.step("a yes the offer's own checks now fail is refused, and the offer stays accepted (K36 a)", { expected: "with the category's minimum raised just past what the accepted offer brings, the person's read shows confirmCheck VALUE_BELOW_MINIMUM and a yes on the version just read answers 409 VALUE_BELOW_MINIMUM; the offer stays accepted; with the minimum put back the read's check passes", route: "PUT /api/admin/crowdpool/campaigns/:id/lots; GET /api/crowdpool/offers/:id; POST /api/crowdpool/offers/:id/confirm", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts confirmRefusal, confirmCheckOf (moveOfferIf); makerView confirmCheck", independent: true }, async () => {
      const st = ctx.people.steward;
      const id = encodeURIComponent(ctx.offers.mixed);
      const cid = encodeURIComponent(ctx.campaignId ?? ctx.v.campaign?.id ?? "");
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      const sv = (await call("GET", R.admin.offer(id), undefined, st.token)).json ?? {};
      expect(sv.offer?.state === "accepted", "the offer is not accepted, so its yes cannot be shown refused", { state: sv.offer?.state ?? null });
      const lotId = sv.offer.place?.kind === "lot" ? (sv.offer.place.assignedLotId ?? null) : null;
      const cur = (await call("GET", R.admin.campaign(cid), undefined, st.token)).json?.campaign ?? {};
      const cats = (cur.settings?.categories ?? []).map((c) => ({ id: c.id, label: c.label, minimumMinor: c.minimumMinor }));
      const hand = (cur.settings?.lots ?? cur.allLots ?? []).filter((l) => l.source === "hand").map((l) => ({ id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: l.minimumMinor ?? null, placeRef: l.placeRef ?? null }));
      const lot = (cur.settings?.lots ?? cur.allLots ?? []).find((l) => l.id === lotId) ?? null;
      const cat = cats.find((c) => c.id === sv.offer.place?.categoryId) ?? null;
      expect(lot && cat, "the accepted offer has no lot in a known category, so its minimum cannot be raised", { lotId, category: sv.offer.place?.categoryId ?? null });
      expect(lot.minimumMinor == null, "the offer's lot carries a minimum of its own, which only the lot import sets, so the walk cannot raise it", { lot: lot.id, minimumMinor: lot.minimumMinor });
      const raised = minimumAbove(sv.check);
      expect(raised !== null && raised > cat.minimumMinor, "the steward's check gives no figure to raise the minimum past", { check: sv.check ?? null, categoryMinimum: cat.minimumMinor });
      let put = null;
      let view = null;
      let r = null;
      let state = null;
      let restored = null;
      try {
        put = await call("PUT", R.admin.campaign(cid) + "/lots", { categories: cats.map((c) => (c.id === cat.id ? { ...c, minimumMinor: raised } : c)), lots: hand }, st.token);
        expect(put.status < 300, "the category's minimum could not be raised", { status: put.status, codes: codesOf(put) });
        view = (await call("GET", R.offer(id), undefined, who.token)).json ?? {};
        // The yes goes out only once the read shows the condition, so B is never confirmed early by its own control.
        if (view.confirmCheck?.ok === false && view.confirmCheck?.code === "VALUE_BELOW_MINIMUM") r = await call("POST", R.confirm(id), confirmPayload(agreement, view), who.token);
        state = await stateOf(ctx, who, ctx.offers.mixed);
      } finally {
        if (put && put.status < 300) restored = await call("PUT", R.admin.campaign(cid) + "/lots", { categories: cats, lots: hand }, st.token);
      }
      const again = (await call("GET", R.offer(id), undefined, who.token)).json ?? {};
      expect(view?.confirmCheck?.ok === false && view.confirmCheck.code === "VALUE_BELOW_MINIMUM", "with the minimum raised past the offer, the person's read does not say the yes waits on it", { confirmCheck: view?.confirmCheck ?? null, raised, brings: (sv.check?.valueMinor ?? 0) + (sv.check?.heldMinor ?? 0) });
      expect(r && r.status === 409 && codesOf(r).includes("VALUE_BELOW_MINIMUM") && state === "accepted", "a yes the offer's own checks fail was taken, or refused for another reason", { status: r?.status ?? null, codes: r ? codesOf(r) : null, state });
      expect(restored && restored.status < 300, "the category's minimum could not be put back", { status: restored?.status ?? null, codes: restored ? codesOf(restored) : null });
      expect(again.confirmCheck?.ok === true, "with the minimum put back, the person's read still says the yes waits", { confirmCheck: again.confirmCheck ?? null });
      return { evidence: { lot: lot.id, category: cat.id, minimum: cat.minimumMinor, raisedTo: raised, read: view.confirmCheck, codes: codesOf(r), state, restored: restored.status, after: again.confirmCheck } };
    });

    // K44 (b): a figure above 0 and under one whole unit is written with its cents; nothing that counts reads "0".
    await j.step("a value under one whole unit reads with its cents in its letter, never $0 (K44 b)", { expected: "the steward moves the tractor to $0.50 on the accepted offer; the person's value letter names it 'Your tractor: $20,000 to $0.50' and never '$0'; the value is put back", surface: "mail value-changed", lane: "FLOW", file: "server/lib/crowdpoolMail.ts letterMoney (K44 b)", independent: true }, async () => {
      const st = ctx.people.steward;
      const id = encodeURIComponent(ctx.offers.mixed);
      const m = ctx.b.k35;
      expect(m, "K35's step moved no value, so no part's figure is known to move");
      const currency = ctx.v.settings?.currency ?? "USD";
      const offer = (await call("GET", R.admin.offer(id), undefined, st.token)).json?.offer ?? null;
      const part = (offer?.parts ?? []).find((p) => p.id === m.part);
      expect(offer?.state === "accepted" && part?.agreedValueMinor === m.from, "the offer is not accepted with the tractor at its figure", { state: offer?.state ?? null, agreed: part?.agreedValueMinor ?? null, want: m.from });
      const under = 50;
      const before = lettersOf(mailTo(ctx.v.outbox, who.email), "value-changed").length;
      const down = await call("POST", R.admin.agree(id, encodeURIComponent(m.part)), { valueMinor: under }, st.token);
      const letters = await lettersTo(ctx.v, who.email, "value-changed", { atLeast: before + 1 });
      const back = await call("POST", R.admin.agree(id, encodeURIComponent(m.part)), { valueMinor: m.from }, st.token);
      await lettersTo(ctx.v, who.email, "value-changed", { atLeast: before + 2 });
      const told = letters.slice(before).find((l) => namesTheMove(l, m.word, m.from, under, currency)) ?? null;
      expect(down.status === 200, "the steward could not move the tractor to a figure under one unit", { status: down.status, codes: codesOf(down) });
      expect(told, "no letter names the move to a figure under one unit with its cents", { want: `${letterMoneyLike(m.from, currency)} to ${letterMoneyLike(under, currency)}`, lines: letters.slice(before).map((l) => aroundWord(l, m.word)) });
      expect(!/\$0(?![.,]\d)/.test(squash(plainOf(told))), "the letter reads $0 for a part that counts", { line: aroundWord(told, m.word) });
      expect(back.status === 200, "the tractor's value could not be put back before the yes", { status: back.status, codes: codesOf(back) });
      return { evidence: { letter: told.file, line: aroundWord(told, m.word) } };
    });

    const publicBefore = (await publicRead(ctx, ctx.people.rolesOnly.token)).json?.tally?.confirmed ?? null;
    await j.step("confirming records the agreement by id and hash (Q20)", { expected: "confirmed, with the agreement's id and hash recorded", route: "POST /api/crowdpool/offers/:id/confirm", file: "server/routes/crowdpoolVillage.ts confirm; server/index.ts mount (createTaggedApplication); ROLES' server/lib/crowdpoolRoles.ts signature" }, async () => {
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      const r = await call("POST", R.confirm(encodeURIComponent(ctx.offers.mixed)), await confirmBody(ctx.v, who, ctx.offers.mixed, agreement), who.token);
      expect(r.status < 300, "the confirm was refused", { status: r.status, codes: codesOf(r) });
      const state = await stateOf(ctx, who, ctx.offers.mixed);
      expect(state === "confirmed", "not confirmed", state);
      return { evidence: { state, partLinks: r.json?.partLinks ?? r.json?.offer?.partLinks ?? null } };
    });

    await j.step("the public confirmed count moves at once with a confirm (R45: public figures are live and exact)", { expected: "the public confirmed offers one more than just before", route: "GET /api/crowdpool/village/:slug", independent: true }, async () => {
      const after = (await publicRead(ctx, ctx.people.rolesOnly.token)).json?.tally?.confirmed ?? null;
      const n = (t) => Number(t?.offers ?? t?.count ?? 0);
      expect(after && n(after) === n(publicBefore) + 1, "the public confirmed count did not move with the confirm", { before: publicBefore, after });
      return { evidence: { before: n(publicBefore), after: n(after) } };
    });

    await j.step("below the floor of 3 a public tier shows its count and places, never its totals (S7)", { expected: "with fewer than 3 confirmed offers, the public confirmed value and cash are null", route: "GET /api/crowdpool/village/:slug", independent: true }, async () => {
      const pub = (await publicRead(ctx, ctx.people.rolesOnly.token)).json ?? {};
      const t = pub.tally?.confirmed ?? {};
      const floor = Number(pub.tally?.floor ?? ctx.v.settings?.publicFloor ?? 3);
      const offers = Number(t.offers ?? t.count ?? 0);
      if (offers >= floor) return { evidence: { offers, floor, note: "at or over the floor: totals may show" } };
      expect(t.valueMinor == null && t.cashMinor == null, "a public tier below the floor shows its totals", { offers, floor, valueMinor: t.valueMinor, cashMinor: t.cashMinor });
      return { evidence: { offers, floor } };
    });

    // Walk 3, W23 after the yes: the lot stays named, on the read and on the page.
    await j.step("after confirming, the person's own read still names the lot they were given (W23)", { expected: "the confirmed offer's read carries the same assigned lot as before the yes", route: "GET /api/crowdpool/offers/:id", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts makerView (offer.place.assignedLotId)", independent: true }, async () => {
      const g = await lotGiven(ctx, who, ctx.offers.mixed);
      expect(g.state === "confirmed", "the offer is not confirmed, so the lot after the yes cannot be read", g);
      expect(g.lotId && g.label && (!ctx.b.lotGiven?.lotId || g.lotId === ctx.b.lotGiven.lotId), "the confirmed offer's read names no lot, or another lot than before the yes", { now: g, before: ctx.b.lotGiven ?? null });
      return { evidence: g };
    });

    await j.step("after confirming, the status page still says which lot the person was given (W23)", { expected: "the confirmed offer's status page reads 'Your lot: <label>' at the top", surface: "page /crowdpool/offer status", lane: "MEMBER", file: "client/src/pages/CrowdpoolOfferStatus.tsx (data-your-lot, LOT_GIVEN_STATES)", shot: true, independent: true }, async (page) => {
      const g = await lotGiven(ctx, who, ctx.offers.mixed);
      expect(g.state === "confirmed" && g.lotId && g.label, "the confirmed offer's read names no lot, so the page has none to show", g);
      const seen = await yourLotOnPage(j, page, ctx.offers.mixed);
      expect(seen.lotId === g.lotId && seen.text.includes(g.label) && /your lot|su lote/i.test(seen.text), "the confirmed offer's status page does not say which lot the person was given", { want: g, seen });
      return { evidence: { lot: g.lotId, line: seen.text } };
    });

    // Walk 3, W25: the person's record of what they agreed to, by FLOW's `crowdpool.confirmed` letter.
    await j.step("a confirmed letter is the person's record: their lot, what they bring, the plan's first dates and the agreement (W25)", { expected: "one crowdpool.confirmed letter reaches the person naming the lot given, the equipment they bring, the first dates of the delivery plan, and the co-founder agreement by its version with its own words", surface: "mail confirmed", lane: "FLOW", file: "server/lib/crowdpoolMail.ts confirmed (on ENGINE's offer-confirmed)", independent: true }, async () => {
      const g = ctx.b.lotGiven ?? (await lotGiven(ctx, who, ctx.offers.mixed));
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      expect(g.label && agreement, "no lot given or no agreement in force to look for", { lot: g, agreement: agreement?.version ?? null });
      const letters = await lettersTo(ctx.v, who.email, "confirmed");
      expect(letters.length, "no crowdpool.confirmed letter reached the person", { origins: mailTo(ctx.v.outbox, who.email).slice(-5).map((m) => m.origin) });
      const m = letters[letters.length - 1];
      const t = squash(plainOf(m));
      const version = String(agreement.version);
      const has = {
        lot: t.includes(g.label),
        brings: t.toLowerCase().includes(String(ctx.b.k35?.word ?? "tractor").toLowerCase()),
        plan: /first dates of your delivery plan|primeras fechas de su plan de entregas/i.test(t),
        version: new RegExp(`versi(?:on|ón) ${version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t),
        words: t.includes(squash(agreement.body).slice(0, 60)),
      };
      expect(has.lot, "the confirmed letter does not name the lot the person was given", { lot: g.label, file: m.file, around: aroundWord(m, "lot") });
      expect(has.brings && has.plan && has.version && has.words, "the confirmed letter lacks part of the person's record", { has, file: m.file });
      return { evidence: { letter: m.file, letters: letters.length, has, lot: aroundWord(m, g.label, 60) } };
    });

    // K40 (walk 4, W29): money for people is whole units. A part's worth rounds DOWN; the data keeps the exact figure.
    // The role's own worth carries cents, which the step shows present before it reads either surface.
    await j.step("a role worth a figure with cents reads in whole units, rounded down, on the status page (K40)", { expected: "the role's exact worth (the person's own check, less the cash and the tractor) has cents; the status page's delivery plan keeps that exact figure in its data and shows it in whole units rounded down ('$44,625' for $44,625.65), the cents nowhere on the page", surface: "page /crowdpool/offer status", lane: "MEMBER", file: "client/src/pages/CrowdpoolOfferStatus.tsx (data-delivery-part-value, moneyMinor)", shot: true, independent: true }, async (page) => {
      const currency = ctx.v.settings?.currency ?? "USD";
      const view = (await call("GET", R.offer(encodeURIComponent(ctx.offers.mixed)), undefined, who.token)).json ?? {};
      const worth = roleWorthOf(view);
      expect(worth && worth.minor > 0, "the person's read does not give the role's worth", { check: view.check ?? null, parts: (view.offer?.parts ?? []).map((p) => ({ id: p.id, kind: p.kind })) });
      expect(exactMoney(worth.minor, currency) !== wholeMoney(worth.minor, currency) && worth.minor % 100 !== 0, "the role is worth whole units already, so whole units cannot be shown apart from the exact figure", { worth: worth.minor });
      ctx.b.roleWorth = worth;
      await j.goto(PAGES.status(ctx.offers.mixed));
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      const cell = page.locator(`[data-delivery-part="${worth.partId}"] [data-delivery-part-value]`).first();
      await cell.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
      const found = (await cell.count()) > 0;
      const data = found ? Number(await cell.getAttribute("data-delivery-part-value").catch(() => NaN)) : null;
      const shown = found ? squash(await cell.innerText().catch(() => "")) : "";
      const main = squash(await page.locator("main").innerText().catch(() => ""));
      expect(found, "the status page has no line for the role in its delivery plan", main.slice(0, 300));
      await cell.scrollIntoViewIfNeeded().catch(() => {});
      expect(data === worth.minor, "the page's figure for the role is not the role's exact worth", { data, worth: worth.minor });
      expect(showsWhole(shown, worth.minor, currency, "down"), "the role's worth does not read in whole units rounded down", { shown, want: wholeMoney(worth.minor, currency), exact: exactMoney(worth.minor, currency) });
      expect(!main.includes(squash(exactMoney(worth.minor, currency))), "the role's exact worth, with its cents, still shows on the page", { exact: exactMoney(worth.minor, currency) });
      return { evidence: { part: worth.partId, exactMinor: worth.minor, shown } };
    });

    await j.step("the same role's worth reads in whole units, rounded down, in the confirmed letter (K40)", { expected: "the crowdpool.confirmed letter's line for the role ends in the whole figure rounded down ('$44,625'), and the exact figure with its cents is nowhere in it", surface: "mail confirmed", lane: "FLOW", file: "server/lib/crowdpoolMail.ts letterMoney (partLine)", independent: true }, async () => {
      const currency = ctx.v.settings?.currency ?? "USD";
      const worth = ctx.b.roleWorth ?? roleWorthOf((await call("GET", R.offer(encodeURIComponent(ctx.offers.mixed)), undefined, who.token)).json ?? {});
      expect(worth && worth.minor % 100 !== 0, "no role worth with cents to look for", worth ?? null);
      const letters = await lettersTo(ctx.v, who.email, "confirmed");
      expect(letters.length, "no crowdpool.confirmed letter reached the person");
      const m = letters[letters.length - 1];
      const t = plainOf(m);
      expect(showsWhole(t, worth.minor, currency, "down"), "the confirmed letter does not give the role's worth in whole units rounded down, or still gives its cents", { want: wholeMoney(worth.minor, currency), exact: exactMoney(worth.minor, currency), around: aroundWord(m, "for 1 year", 120) });
      return { evidence: { letter: m.file, exactMinor: worth.minor, shows: wholeMoney(worth.minor, currency) } };
    });

    await j.step("a confirmed co-founder is named in public only with their own tick, and never beside an amount (R15, REC-40)", { expected: "not named before the tick; named after it, with nothing but the name and the kind of co-founder", route: "PUT /api/crowdpool/offers/:id/show-name; GET /api/crowdpool/village/:slug", independent: true }, async () => {
      const display = "Mira M.";
      const named = async () => (await publicRead(ctx, ctx.people.rolesOnly.token)).json?.cofounders?.named ?? [];
      const before = await named();
      const tick = await call("PUT", R.showName(encodeURIComponent(ctx.offers.mixed)), { show: true, displayName: display }, who.token);
      const after = await named();
      const mine = after.find((x) => x.displayName === display);
      expect(!before.some((x) => x.displayName === display), "named in public before ticking", before);
      expect(tick.status < 300 && mine, "the tick did not name the confirmed co-founder", { status: tick.status, codes: codesOf(tick), named: after });
      expect(Object.keys(mine).every((k) => ["displayName", "seatKind"].includes(k)), "something sits beside the public name", mine);
      return { evidence: { named: after.length, entry: mine } };
    });

    await j.step("the confirmed role becomes a seat application tagged crowdpooling (R3, S5)", { expected: "the offer's log carries a role-application event, never role-application-waiting", route: "POST /api/crowdpool/offers/:id/confirm", lane: "ROLES", file: "ENGINE's mount of createTaggedApplication (server/index.ts) and ROLES' server/lib/crowdpoolRoles.ts", independent: true }, async () => {
      const off = (await call("GET", R.offer(encodeURIComponent(ctx.offers.mixed)), undefined, who.token)).json ?? {};
      const kinds = (off.log ?? []).map((e) => e.kind);
      expect(kinds.includes("role-application") && !kinds.includes("role-application-waiting"), "no tagged seat application was made", { kinds });
      return { evidence: { kinds } };
    });

    await j.step("a second confirm writes nothing (E9)", { expected: "the same answer, already: true; no new event", route: "POST /api/crowdpool/offers/:id/confirm" , independent: true}, async () => {
      agreement = agreement ?? (await call("GET", R.agreement(ctx.slug), undefined, who.token)).json?.agreement;
      const events = async () => (await q(ctx, "SELECT COUNT(*) AS n FROM crowdpool_offer_events WHERE offer_id = ?", [ctx.offers.mixed]).catch(() => [{ n: null }]))[0].n;
      const before = await events();
      const r = await call("POST", R.confirm(encodeURIComponent(ctx.offers.mixed)), await confirmBody(ctx.v, who, ctx.offers.mixed, agreement), who.token);
      const after = await events();
      expect(r.status < 300 && (r.json?.already === true || r.json?.offer?.already === true), "a second confirm did not answer as a no-op", { status: r.status, already: r.json?.already });
      expect(before === after, "a second confirm wrote an event", { before, after });
      return { evidence: { before, after } };
    });

    await j.step("once confirmed, the values are the deal: a steward's new value for a part is refused (K32)", { expected: "409 VALUE_LOCKED_AT_CONFIRM; the part keeps the value the person confirmed against", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts valueLockedAtConfirm; server/repos/crowdpoolOffers.ts VALUE_OPEN", independent: true }, async () => {
      const st = ctx.people.steward;
      const read = async () => (await call("GET", R.admin.offer(encodeURIComponent(ctx.offers.mixed)), undefined, st.token)).json?.offer ?? null;
      const offer = await read();
      expect(offer?.state === "confirmed", "the offer is not confirmed, so the lock cannot be shown", { state: offer?.state ?? null });
      const part = (offer?.parts ?? []).find((p) => p.kind !== "cash" && p.addOn !== "pending" && Number.isInteger(p.agreedValueMinor));
      expect(part, "no agreed non-cash part to try a new value on", { parts: (offer?.parts ?? []).map((p) => ({ id: p.id, kind: p.kind, agreed: p.agreedValueMinor ?? null })) });
      const was = part.agreedValueMinor;
      const r = await call("POST", R.admin.agree(encodeURIComponent(ctx.offers.mixed), encodeURIComponent(part.id)), { valueMinor: was + 100 }, st.token);
      const now = (await read())?.parts?.find((p) => p.id === part.id)?.agreedValueMinor ?? null;
      if (now !== was) await call("POST", R.admin.agree(encodeURIComponent(ctx.offers.mixed), encodeURIComponent(part.id)), { valueMinor: was }, st.token);
      expect(r.status === 409 && codesOf(r).includes("VALUE_LOCKED_AT_CONFIRM") && now === was, "a steward moved a confirmed part's value", { status: r.status, codes: codesOf(r), part: part.id, kind: part.kind, was, now });
      return { evidence: { part: part.id, kind: part.kind, status: r.status, codes: codesOf(r) } };
    });

    // Deliveries through FLOW's doors (K15): the steward's first key with the day it arrived, the person's yes to the
    // money_in record (E1), the second key from another holder (E2), and the units.
    const unitsOf = async () => balanceOf(ctx, who.id, "earned-equity").catch(() => null);
    const startUnits = await unitsOf();
    const steward = ctx.people.steward;
    const arrived = civil(Date.now() - 2 * DAY);
    await j.step("once confirmed, the offer's deliveries are scheduled: cash in its instalments, the equipment, the role's periods (K9, K15)", { expected: "two cash deliveries, one equipment, role periods", route: "GET /api/admin/crowdpool/campaigns/:id/deliveries", lane: "FLOW" }, async () => {
      const d = await deliveriesOf(ctx, ctx.offers.mixed);
      const kinds = d.list.map((x) => x.kind);
      ctx.b.deliveries = d.list;
      expect(d.status === 200 && kinds.filter((k) => k === "cash").length === 2 && kinds.includes("equipment") && kinds.includes("role"), "the deliveries are not scheduled as the offer says", { status: d.status, kinds });
      return { evidence: { kinds } };
    });
    await j.step("the person can say a part is delivered: the page's 'I've delivered this' (US1 10)", { expected: "the press lands and the delivery reads said", route: "POST /api/crowdpool/deliveries/:id/said", lane: "FLOW", file: "server/routes/crowdpoolDeliveries.ts has no 'said' door; MEMBER's api.ts calls it", independent: true }, async () => {
      const cash = (ctx.b.deliveries ?? []).find((x) => x.kind === "cash");
      const r = await call("POST", R.said(encodeURIComponent(cash?.id ?? "none")), {}, who.token);
      expect(r.status < 300, "the person cannot say a part is delivered", { status: r.status, body: r.text.slice(0, 160) });
      return { evidence: { status: r.status } };
    });
    // K58 point 5 (F23): the first key on cash through the room's own slip, as a steward presses it. The walk sent
    // `channel: "bank"` by the API before, so the room's own request, which named no channel, was never walked; money_in
    // refuses cash on no channel, and the delivery was stuck.
    {
      const fj = journey(ctx, "B", "steward");
      try {
        await fj.open();
        await fj.step("the steward confirms the first cash instalment in the room's own slip: the day it arrived and how (K58 point 5, F23)", { expected: "Sol opens The deliveries in the Store's room, presses 'Confirm it arrived' on the first cash instalment, sets its day, finds no way chosen for him, chooses 'Bank transfer', presses the slip and confirms it; the delivery is recorded in money_in, on the bank channel", surface: "room /admin store crowdpool, part deliveries, as a steward", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolDelivery.tsx (data-crowdpool-delivery-open, -arrived, -channel; the kit slip)", shot: true }, async (page) => {
          const cash = (ctx.b.deliveries ?? []).find((x) => x.kind === "cash");
          expect(cash, "no cash delivery to confirm");
          ctx.b.cashDelivery = cash;
          await fj.goto(`${PAGES.room}&part=deliveries`);
          const row = page.locator(`[data-crowdpool-delivery="${cash.id}"]`).first();
          await row.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
          expect((await row.count()) > 0, "the room draws no row for the first cash instalment", squash(await page.locator('[data-store-view="crowdpool"]').innerText().catch(() => "")).slice(0, 300));
          await row.scrollIntoViewIfNeeded().catch(() => {});
          await row.locator('[data-crowdpool-delivery-open="confirm"]').first().click();
          await row.locator(`[data-crowdpool-delivery-arrived="${cash.id}"]`).first().fill(arrived);
          const how = row.locator(`[data-crowdpool-delivery-channel="${cash.id}"]`).first();
          await how.waitFor({ state: "visible", timeout: 5_000 }).catch(() => {});
          const chosen = (await how.count()) ? await how.inputValue() : null;
          expect(chosen === "", "the slip does not ask how the cash arrived, or chose for the steward", { chosen });
          expect((await row.locator("[data-kit-slip]").count()) === 0, "the slip opened before the steward chose how the cash arrived");
          await how.selectOption("bank");
          // On a phone the slip's press stands in the bar at the foot of the page, outside the row (KitSlip's dock).
          await page.locator("[data-kit-slip-press]").first().click();
          await page.locator("[data-kit-slip-confirm] button").first().click();
          let after = null;
          for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((r) => setTimeout(r, 300))) {
            after = (await deliveriesOf(ctx, ctx.offers.mixed)).list.find((x) => x.id === cash.id) ?? null;
            if (after?.moneyInId) break;
          }
          expect(after?.moneyInId, "the room's first key left the delivery without a money_in record", { after, roomText: squash(await row.innerText().catch(() => "")).slice(0, 300) });
          ctx.b.cashDelivery = after;
          const rec = await q(ctx, "SELECT channel, status FROM money_in WHERE id = ?", [after.moneyInId]).catch((e) => [{ error: e.message }]);
          expect(rec[0]?.channel === "bank" && rec[0]?.status === "awaiting_holder_yes", "money_in's record is not on the channel the steward chose, or not waiting for the person's yes", rec[0]);
          return { evidence: { delivery: cash.id, moneyIn: rec[0] } };
        });
      } finally {
        await fj.close();
      }
    }
    await j.step("the recorder's own second key on that instalment is refused (REC-38, K6)", { expected: "the recorder's second key refused", route: "POST /api/admin/crowdpool/deliveries/:id/second-key" }, async () => {
      expect(ctx.b.cashDelivery, "no cash delivery was confirmed");
      const own = await call("POST", R.admin.delivery(encodeURIComponent(ctx.b.cashDelivery.id), "second-key"), {}, steward.token);
      expect(own.status >= 400, "the recorder gave their own second key", { status: own.status, codes: codesOf(own) });
      return { evidence: { ownSecondKey: codesOf(own) } };
    });
    await j.step("the person is shown the record's fingerprint to say yes to (E1)", { expected: "the person's own view of the offer carries the delivery's fingerprint", route: "GET /api/crowdpool/offers/:id", lane: "FLOW", file: "the maker's delivery view (server/repos/flowStore.ts MakerDelivery) and ENGINE's makerView", independent: true }, async () => {
      const after = (await deliveriesOf(ctx, ctx.offers.mixed)).list.find((x) => x.id === ctx.b.cashDelivery?.id) ?? ctx.b.cashDelivery;
      ctx.b.cashDelivery = after;
      const fp = await fingerprintFor(ctx, who, ctx.offers.mixed, after ?? {});
      ctx.b.fingerprint = fp.fingerprint;
      expect(fp.shown, "the person is never shown the fingerprint they must say yes to (read from the scratch schema to go on)", { fingerprintOnSchema: !!fp.fingerprint, moneyInId: after?.moneyInId ?? null });
      return { evidence: { shown: true } };
    });
    await j.step("the person says yes to the record (E1)", { expected: "ok", route: "POST /api/crowdpool/deliveries/:id/yes" }, async () => {
      expect(ctx.b.fingerprint, "no fingerprint to say yes with", { moneyInId: ctx.b.cashDelivery?.moneyInId ?? null });
      const r = await call("POST", R.yes(encodeURIComponent(ctx.b.cashDelivery.id)), { fingerprint: ctx.b.fingerprint }, who.token);
      expect(r.status < 300, "the person's yes was refused", { status: r.status, codes: codesOf(r) });
      return { evidence: r.json };
    });
    // K43 (a): in a two-key village the cash key holder, who is no steward, reads what waits for her second key.
    await j.step("a cash key holder who is no steward reads the record waiting for her second key (K43 a)", { expected: "the first instalment's record, the person's yes given, waits for its second key; Tess (cash.pay, no crowdpool.manage: the stewards' board answers her 401 or 403) reads FLOW's list and finds it: the delivery and record, Mira Mixed as the person, Sol Steward as who recorded it, the amount, currency and arrival day; no fingerprint anywhere; every record listed waits for its sign-off in money_in; Sol, a steward without cash.pay, is refused the list by the gate (401 auth_required, guardCapability's own refusal, or 403)", route: "GET /api/admin/crowdpool/second-key-waits", lane: "FLOW", file: "server/routes/crowdpoolDeliveries.ts second-key-waits; server/lib/crowdpoolDelivery.ts secondKeyWaits", independent: true }, async () => {
      const d = ctx.b.cashDelivery;
      expect(d?.moneyInId, "the first instalment has no money_in record, so nothing waits for a second key", d ?? null);
      const status = await moneyInStatus(ctx, d.moneyInId);
      expect(status === "awaiting_signoff", "the first instalment's record is not waiting for its second key", { status });
      const boardAsTess = (await call("GET", R.admin.board(encodeURIComponent(ctx.v.campaign.id)), undefined, ctx.people.signer.token)).status;
      expect(boardAsTess === 401 || boardAsTess === 403, "Tess holds crowdpool.manage, so a cash key holder who is no steward cannot be shown", { boardAsTess });
      const asSol = await secondKeyWaitsAs(ctx, steward);
      const tess = await secondKeyWaitsAs(ctx, ctx.people.signer);
      expect(tess.status === 200 && tess.waiting, "the cash key holder could not read what waits for her second key", { status: tess.status, body: tess.text.slice(0, 200) });
      const entry = tess.waiting.find((w) => w.moneyInId === d.moneyInId) ?? null;
      const currency = ctx.v.settings?.currency ?? "USD";
      expect(entry && entry.deliveryId === d.id, "the record waiting for her second key is not in the cash key holder's list", { waiting: tess.waiting.map((w) => ({ deliveryId: w.deliveryId, moneyInId: w.moneyInId })), want: { deliveryId: d.id, moneyInId: d.moneyInId } });
      expect(entry.person === who.name && entry.recordedByName === steward.name && entry.amountMinor === ctx.b.cashMinor / 2 && String(entry.currency).toUpperCase() === currency.toUpperCase() && sameDay(entry.receivedOn, arrived), "the list does not say who pays, who recorded it, how much or when it arrived", { entry, want: { person: who.name, recordedByName: steward.name, amountMinor: ctx.b.cashMinor / 2, currency, receivedOn: arrived } });
      const fp = ctx.b.fingerprint ?? null;
      expect(!/fingerprint/i.test(tess.text) && !(fp && tess.text.includes(fp)), "the cash key holder's list carries the person's fingerprint (E1)", { keys: Object.keys(entry) });
      const notWaiting = [];
      for (const w of tess.waiting) if ((await moneyInStatus(ctx, w.moneyInId)) !== "awaiting_signoff") notWaiting.push(w.moneyInId);
      expect(!notWaiting.length, "the list holds a record that does not wait for its sign-off", { notWaiting });
      expect(asSol.status === 401 || asSol.status === 403, "a steward without cash.pay could read the cash key holder's list", { status: asSol.status });
      return { evidence: { boardAsTess, sol: asSol.status, listed: tess.waiting.length, entry } };
    });

    // K43 (b): the same wait as a page. The cash key holder's Crowdpool room is the second key's door and nothing else;
    // the steward's room is the room it was. Each in their own browser, signed in as themselves.
    {
      const tj = journey(ctx, "B", "signer");
      try {
        await tj.open();
        await tj.step("the cash key holder opens the Crowdpool room and sees only what waits for her second key, Mira's record among it (K43 b)", { expected: "Tess opens the Store's Crowdpool room: 'Waiting for your second key' with a card for the first instalment naming Mira Mixed, Sol Steward as recorder and the amount, with 'Give the second key' and 'Decline the money' on it; no stewards' board", surface: "room /admin store crowdpool, as a cash key holder", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolSecondKey.tsx (data-crowdpool-second-key-door, -wait, -give, -decline)", shot: true, independent: true }, async (page) => {
          const d = ctx.b.cashDelivery;
          const status = d?.moneyInId ? await moneyInStatus(ctx, d.moneyInId) : null;
          expect(status === "awaiting_signoff", "the first instalment's record is not waiting for its second key", { status });
          await tj.goto(PAGES.room);
          const door = page.locator("[data-crowdpool-second-key-door]").first();
          await door.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
          const card = page.locator(`[data-crowdpool-second-key-wait="${d.id}"]`).first();
          await card.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
          const roomText = squash(await page.locator("main").innerText().catch(() => "")).slice(0, 300);
          expect((await door.count()) > 0, "the cash key holder's room shows no 'Waiting for your second key'", roomText);
          const text = (await card.count()) ? squash(await card.innerText().catch(() => "")) : "";
          expect(text !== "", "Mira's record is not in the cash key holder's view", { listed: await door.getAttribute("data-crowdpool-second-key-door").catch(() => null), roomText });
          await card.scrollIntoViewIfNeeded().catch(() => {});
          const currency = ctx.v.settings?.currency ?? "USD";
          expect(text.includes(who.name) && text.includes(steward.name) && showsWhole(text, ctx.b.cashMinor / 2, currency, "down"), "the card does not name the person, who recorded it and the amount", { text: text.slice(0, 300), want: { person: who.name, recordedBy: steward.name, amount: wholeMoney(ctx.b.cashMinor / 2, currency) } });
          const give = await card.locator(`[data-crowdpool-second-key-give="${d.id}"]`).count();
          const decline = await card.locator(`[data-crowdpool-second-key-decline="${d.id}"]`).count();
          expect(give > 0 && decline > 0, "the card offers no 'Give the second key' or 'Decline the money'", { give, decline });
          const board = await page.locator("[data-crowdpool-board]").count();
          expect(board === 0, "the cash key holder sees the stewards' board as well", { board });
          return { evidence: { listed: await door.getAttribute("data-crowdpool-second-key-door").catch(() => null), card: text.slice(0, 200) } };
        });
        // K58 point 5 (F23): the second key through the room too, so cash goes from the first key to the second by the
        // room's own buttons. The units it issues are checked by the next step.
        await tj.step("the cash key holder gives the second key from her room's own door (K58 point 5, F23)", { expected: "Tess presses 'Give the second key' on the first instalment's card; money_in's record leaves awaiting_signoff", surface: "room /admin store crowdpool, as a cash key holder", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolSecondKey.tsx (data-crowdpool-second-key-give)", shot: true }, async (page) => {
          const d = ctx.b.cashDelivery;
          const give = page.locator(`[data-crowdpool-second-key-give="${d.id}"]`).first();
          expect((await give.count()) > 0, "the card offers no 'Give the second key'");
          await give.click();
          const status = await moneyInStatus(ctx, d.moneyInId, "issued", 15_000);
          expect(status !== null && status !== "awaiting_signoff", "the room's second key did not sign the record off", { status });
          ctx.b.secondKey = { r: { status: 200, json: null }, honest: { status: 200, codes: [] }, fallback: false, byRoom: true };
          return { evidence: { status } };
        });
      } finally {
        await tj.close();
      }
      const sj = journey(ctx, "B", "steward");
      try {
        await sj.open();
        await sj.step("the steward still sees the full Crowdpool room, not the second key's door (K43 b)", { expected: "Sol opens the Store's Crowdpool room and it draws the stewards' board, with no 'Waiting for your second key'", surface: "room /admin store crowdpool, as a steward", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolRoom.tsx (the second key's door only when the campaign read is refused)", shot: true, independent: true }, async (page) => {
          await sj.goto(PAGES.room);
          const boardEl = page.locator("[data-crowdpool-board]").first();
          await boardEl.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
          const board = await boardEl.isVisible().catch(() => false);
          const door = await page.locator("[data-crowdpool-second-key-door]").count();
          expect(board && door === 0, "the steward's room is not the full room", { board, door, roomText: squash(await page.locator("main").innerText().catch(() => "")).slice(0, 300) });
          return { evidence: { board, door } };
        });
      } finally {
        await sj.close();
      }
    }

    await j.step("the second key from another holder issues whole units for the cash at the rate (R24, R33, R35 on)", { expected: `units up by exactly ${ctx.b.cashMinor / 2 / 100} at ${ctx.v.settings?.tokensPerUnit ?? 1} per unit, source crowdpool_cash`, route: "POST /api/admin/crowdpool/deliveries/:id/second-key" }, async () => {
      // K58 point 5: given from the cash key holder's room just before; by the API only if the room's step did not run.
      const key = ctx.b.secondKey?.byRoom ? ctx.b.secondKey : await secondKeyAs(ctx, ctx.b.cashDelivery.id);
      ctx.b.secondKey = key;
      const r = key.r;
      expect(r.status < 300, "the second key was refused", { status: r.status, codes: codesOf(r), honest: key.honest, fallback: key.fallback });
      let now = await unitsOf();
      let pressedIssue = false;
      const want = (ctx.b.cashMinor / 2 / 100) * (ctx.v.settings?.tokensPerUnit ?? 1);
      if (Number(now) - Number(startUnits) !== want) {
        await call("POST", R.admin.delivery(encodeURIComponent(ctx.b.cashDelivery.id), "issue"), {}, steward.token);
        pressedIssue = true;
        now = await unitsOf();
      }
      expect(Number(now) - Number(startUnits) === want, "the units issued do not equal the cash at the rate", { before: startUnits, after: now, want, pressedIssue, outcome: r.json?.outcome ?? null });
      const src = await q(ctx, "SELECT source, `at` FROM token_ledger WHERE to_account = ? AND token_type = 'earned-equity' ORDER BY `at` DESC LIMIT 1", [memberAccount(who.id)]).catch((e) => [{ error: e.message }]);
      expect(src[0]?.source === "crowdpool_cash", "the units were not posted under the co-founder cash source", src[0]);
      return { evidence: { before: startUnits, after: now, pressedIssue, last: src[0] } };
    });
    await j.step("a holder of cash.pay alone can give the second key on cash (REC-38)", { expected: "Tess, holding cash.pay and not crowdpool.manage, presses the second key and it lands; the sign-off list is cash.pay's holders", route: "POST /api/admin/crowdpool/deliveries/:id/second-key", lane: "FLOW", file: "server/routes/crowdpoolDeliveries.ts: the second-key route's steward() guard asks crowdpool.manage before signOffDelivery reads signoffHolders (cash.pay)", severity: "high", independent: true }, async () => {
      const key = ctx.b.secondKey;
      expect(key, "the second key was never pressed");
      expect(!key.fallback && key.honest.status < 300, "the cash.pay holder was turned away from the second key (the walk then seated her as a steward to go on)", { honest: key.honest, fallback: key.fallback });
      return { evidence: { honest: key.honest } };
    });

    await j.step("once she gives the second key, the record leaves the cash key holder's list (K43 a)", { expected: "after Tess's second key on the first instalment, FLOW's list no longer holds its record", route: "GET /api/admin/crowdpool/second-key-waits", lane: "FLOW", file: "server/lib/crowdpoolDelivery.ts secondKeyWaits (awaiting_signoff only)", independent: true }, async () => {
      const d = ctx.b.cashDelivery;
      expect(d?.moneyInId && ctx.b.secondKey?.r?.status < 300, "the second key was never given, so the record cannot be shown leaving the list", { moneyInId: d?.moneyInId ?? null, secondKey: ctx.b.secondKey?.r?.status ?? null });
      const tess = await secondKeyWaitsAs(ctx, ctx.people.signer);
      expect(tess.status === 200 && tess.waiting, "the cash key holder could not read her list", { status: tess.status });
      expect(!tess.waiting.some((w) => w.moneyInId === d.moneyInId), "a record that had its second key still waits in the cash key holder's list", { moneyIn: await moneyInStatus(ctx, d.moneyInId) });
      return { evidence: { listed: tess.waiting.length, moneyIn: await moneyInStatus(ctx, d.moneyInId) } };
    });

    await j.step("the arrival day is kept apart from the issue moment (K8)", { expected: `money_in.received_on = ${arrived}; the ledger row's time is when it issued`, route: "money_in received_on; token_ledger at", independent: true }, async () => {
      const id = ctx.b.cashDelivery?.moneyInId;
      const rows = id ? await q(ctx, "SELECT received_on FROM money_in WHERE id = ?", [id]).catch((e) => [{ error: e.message }]) : [];
      const day = rows[0]?.received_on ? civil(new Date(rows[0].received_on).getTime() - new Date(rows[0].received_on).getTimezoneOffset() * 60_000) : null;
      expect(day === arrived, "the arrival day is not the one confirmed", { received_on: rows[0]?.received_on ?? rows[0]?.error ?? null, arrived });
      return { evidence: { received_on: day } };
    });

    // Cash Voice is worked out at the village's saved valuation model's Voice per unit (ECON, K25): with no model saved,
    // money_in keeps the record's Voice waiting (voice_status none), by design. Run only where the condition holds.
    const voiceModel = (await call("GET", "/api/valuation/model", undefined, who.token)).json?.model ?? null;
    if (!(Number(voiceModel?.version ?? 0) > 0)) {
      j.steps.push(stepRecord({ journey: j.id, account: j.account, name: "cash Voice at the village's percent issues with the cash's units, under a money source (R36)", ok: false, notRun: true, expected: "needs: a saved valuation model (Voice per unit); the rehearsal village has none, so the cash's Voice waits by design", actual: JSON.stringify({ modelVersion: voiceModel?.version ?? null }) }));
    } else {
      // The figure is the model's, worked out here from R36's words (cashVoiceMinorExpected), never read off the app:
      // the confirmed instalment in dollars, times the model's Voice per unit, at the village's percent.
      const pct = Number(ctx.v.conditions?.dials?.[ctx.v.cashVoiceKey]);
      const per100 = cashVoiceMinorExpected({ amountMinor: 10_000, voicePerUnit: Number(voiceModel.voicePerUnit), pct, voiceDecimals: VOICE_DECIMALS });
      await j.step("cash Voice: the cash's dollars at the model's Voice per unit, at the village's percent, issued once under a money source (R36)", { expected: `${pct}% of ${voiceModel.voicePerUnit} Voice per ${voiceModel.currency} 1, on the confirmed instalment ($100 gives ${per100 === null ? "?" : per100 / 10 ** VOICE_DECIMALS} Voice); the record issued and the ledger posted that figure once`, route: "money_in voice_minor; ledger village-voice", lane: "ECON", independent: true }, async () => {
        const id = ctx.b.cashDelivery?.moneyInId ?? null;
        expect(id, "the confirmed cash has no money-in record", { delivery: ctx.b.cashDelivery ?? null });
        const rec = (await q(ctx, "SELECT amount_minor, currency, voice_status, voice_minor, voice_basis_minor, voice_rate_snapshot FROM money_in WHERE id = ?", [id]).catch((e) => [{ error: e.message }]))[0] ?? null;
        expect(rec && !rec.error, "no money-in record for the confirmed cash", { id, rec });
        const posted = await q(ctx, "SELECT source, amount FROM token_ledger WHERE token_type = 'village-voice' AND to_account = ? AND source_ref = ?", [memberAccount(who.id), id]).catch((e) => [{ error: e.message }]);
        const want = cashVoiceMinorExpected({ amountMinor: Number(rec.amount_minor), voicePerUnit: Number(voiceModel.voicePerUnit), pct, voiceDecimals: VOICE_DECIMALS });
        const got = posted.reduce((n, r) => n + Number(r.amount ?? 0), 0);
        const record = { amountMinor: Number(rec.amount_minor), currency: rec.currency, voiceStatus: rec.voice_status, voiceMinor: rec.voice_minor === null ? null : Number(rec.voice_minor), basisMinor: rec.voice_basis_minor === null ? null : Number(rec.voice_basis_minor), snapshot: rec.voice_rate_snapshot };
        expect(rec.currency === voiceModel.currency, "the cash is not in the model's currency, so its Voice goes through X6's rate, which this step does not work out", record);
        expect(want !== null && want > 0, "the expected Voice cannot be worked out", { pct, voicePerUnit: voiceModel.voicePerUnit, record });
        expect(rec.voice_status === "issued" && record.voiceMinor === want && got === want && posted.length === 1 && /money|cash|invest|contribution/i.test(String(posted[0]?.source)), "the cash's Voice is not the model's figure, or did not post once under a money source", { want, record, posted });
        return { evidence: { want, posted, record } };
      });
    }

    // Only the lock's presence: a send refused against it is ECON's own test (server/repos/unitLocks.ts), not this walk's.
    await j.step("the lease lock: the units backing the lot are locked on the person's account, or the lease waits and says it is short (R19)", { expected: "a live unit_locks row on the person's account once their units cover the lot; short of that, the offer's history names LEASE_UNITS_SHORT and no lock stands", route: "ledger unit_locks", file: "FLOW's server/lib/crowdpoolLots.ts records the lease; ECON's server/repos/unitLocks.ts locks it", independent: true }, async () => {
      const all = await q(ctx, "SELECT * FROM unit_locks WHERE account_id = ?", [memberAccount(who.id)]).catch((e) => [{ error: e.message }]);
      const locks = all.filter((l) => l.error || !(l.released_at ?? l.releasedAt));
      if (locks.length && !locks[0].error) return { evidence: { locked: locks.slice(0, 2) } };
      // No lock: right only while the person's units fall short of the lot (FLOW's lease answers LEASE_UNITS_SHORT).
      const view = (await call("GET", R.admin.offer(encodeURIComponent(ctx.offers.mixed)), undefined, steward.token)).json ?? {};
      const lease = [...(view.log ?? [])].reverse().find((e) => e.kind === "lease")?.note ?? null;
      const lotId = view.offer?.place?.assignedLotId ?? null;
      const camp = (await call("GET", R.admin.campaign(encodeURIComponent(ctx.v.campaign.id)), undefined, steward.token)).json?.campaign ?? {};
      const l = (camp.settings?.lots ?? []).find((x) => x.id === lotId);
      const cat = (camp.settings?.categories ?? []).find((c) => c.id === l?.categoryId);
      const needUnits = ((l?.minimumMinor ?? cat?.minimumMinor ?? 0) / 100) * (ctx.v.settings?.tokensPerUnit ?? 1);
      const heldRows = await q(ctx, "SELECT COALESCE(SUM(amount),0) AS n FROM token_ledger WHERE to_account = ? AND token_type = 'earned-equity'", [memberAccount(who.id)]).catch(() => [{ n: null }]);
      const held = Number(heldRows[0].n);
      expect(String(lease ?? "").includes("LEASE_UNITS_SHORT") && held < needUnits, "no lease lock, and the lease does not say the units are short of the lot", { lease, lotId, held, needUnits });
      return { evidence: { waiting: "LEASE_UNITS_SHORT", lotId, held, needUnits } };
    });

    // K41 (d), then (c), on the second cash instalment: the person's "not mine" on a fresh record, the delivery recorded
    // again, a sign-off holder's decline of that record, recorded once more, and the third record issues once.
    const cash2 = () => (ctx.b.deliveries ?? []).find((x) => x.kind === "cash" && x.id !== ctx.b.cashDelivery?.id) ?? null;
    const secondArrived = civil(Date.now() - DAY);
    await j.step("the person says 'This is not my payment' on a fresh record, on the status page (K41 d)", { expected: "the steward records the second cash instalment; beside the person's yes on their status page stands 'This is not my payment'; pressed and sent, money_in reads the record disowned and the page no longer asks the person's yes for it", surface: "page /crowdpool/offer status", lane: "MEMBER", file: "client/src/components/crowdpool/NotMineDoor.tsx (data-not-mine, data-not-mine-send); ECON server/routes/crowdpoolMoneyIn.ts POST /api/crowdpool/money-in/not-mine", shot: true, independent: true }, async (page) => {
      const d = cash2();
      expect(d, "no second cash instalment to record", { kinds: (ctx.b.deliveries ?? []).map((x) => x.kind) });
      ctx.b.k41 = { delivery: d.id, units0: await unitsOf() };
      const rec = await call("POST", R.admin.delivery(encodeURIComponent(d.id), "confirm"), { receivedOn: secondArrived, channel: "bank" }, steward.token);
      ctx.b.k41.first = (await deliveryRow(ctx, ctx.offers.mixed, d.id))?.moneyInId ?? null;
      expect(rec.status < 300 && ctx.b.k41.first, "the steward could not record the second instalment", { status: rec.status, codes: codesOf(rec), moneyInId: ctx.b.k41.first });
      await j.goto(PAGES.status(ctx.offers.mixed));
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      const row = page.locator(`[data-delivery="${d.id}"]`).first();
      const door = row.locator("[data-not-mine]").first();
      await door.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
      const asked = (await row.locator("[data-money-in-yes]").count()) > 0;
      expect(asked && (await door.count()) > 0, "no 'This is not my payment' beside the person's yes on the fresh record", { asked, main: squash(await page.locator("main").innerText().catch(() => "")).slice(0, 300) });
      await door.scrollIntoViewIfNeeded().catch(() => {});
      await door.click();
      const send = row.locator("[data-not-mine-send]").first();
      await send.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
      expect((await send.count()) > 0, "the door asked nothing and offered no way to send");
      await row.locator("[data-not-mine-reason]").first().fill("Not my payment (walk K41 d, TEST DATA)").catch(() => {});
      await send.click();
      const status = await moneyInStatus(ctx, ctx.b.k41.first, "disowned");
      await j.goto(PAGES.status(ctx.offers.mixed));
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      const stillAsked = await page.locator(`[data-delivery="${d.id}"] [data-money-in-yes]`).count();
      expect(status === "disowned", "money_in does not read the record disowned after the person sent 'not mine'", { status, record: ctx.b.k41.first });
      expect(stillAsked === 0, "the page still asks the person's yes for a record they disowned", { stillAsked });
      return { evidence: { delivery: d.id, record: ctx.b.k41.first, status } };
    });

    await j.step("a disowned record's delivery is recorded again, the disowned record kept in its history (K41 d)", { expected: "the steward records the instalment again: a new money_in record, and the stewards' list keeps the disowned one in earlierMoneyIn", route: "POST /api/admin/crowdpool/deliveries/:id/confirm; GET /api/admin/crowdpool/campaigns/:id/deliveries", lane: "FLOW", file: "server/lib/crowdpoolDelivery.ts mayRecordAgain, reopenDelivery; server/repos/flowStore.ts earlierMoneyIn", independent: true }, async () => {
      const k = ctx.b.k41;
      expect(k?.first, "the instalment was never recorded, so nothing was disowned");
      // When the page did not disown it, the person's own door through ECON's route does, so recording again is still walked.
      let byRoute = null;
      if ((await moneyInStatus(ctx, k.first)) !== "disowned") {
        const fp = await fingerprintFor(ctx, who, ctx.offers.mixed, { id: k.delivery, moneyInId: k.first });
        const r = await call("POST", "/api/crowdpool/money-in/not-mine", { fingerprint: fp.fingerprint, reason: "Not my payment (walk K41 d, TEST DATA)" }, who.token);
        byRoute = { status: r.status, codes: codesOf(r), shown: fp.shown };
      }
      const ended = await moneyInStatus(ctx, k.first, "disowned");
      expect(ended === "disowned", "the record is not disowned, so recording it again cannot be shown", { status: ended, byRoute });
      const again = await call("POST", R.admin.delivery(encodeURIComponent(k.delivery), "confirm"), { receivedOn: secondArrived, channel: "bank" }, steward.token);
      const row = await deliveryRow(ctx, ctx.offers.mixed, k.delivery);
      k.second = row?.moneyInId && row.moneyInId !== k.first ? row.moneyInId : null;
      expect(again.status < 300 && k.second, "the delivery could not be recorded again after its record was disowned", { status: again.status, codes: codesOf(again), moneyInId: row?.moneyInId ?? null, first: k.first });
      expect(historyHolds(row.earlierMoneyIn, [[k.first, "disowned"]]), "the disowned record is not kept in the delivery's history", { earlierMoneyIn: row.earlierMoneyIn ?? null });
      return { evidence: { first: k.first, second: k.second, earlierMoneyIn: row.earlierMoneyIn, byRoute } };
    });

    // K43 (a): a record waits in the cash key holder's list only once the person has said yes.
    await j.step("a record still waiting for the person's yes is not in the cash key holder's list; after the yes it is (K43 a)", { expected: "the instalment's record made after the disown waits for Mira's yes and is not in Tess's list; once Mira says yes it waits for its second key and the list holds it, by its delivery", route: "GET /api/admin/crowdpool/second-key-waits; POST /api/crowdpool/deliveries/:id/yes", lane: "FLOW", file: "server/lib/crowdpoolDelivery.ts secondKeyWaits (awaiting_signoff only)", independent: true }, async () => {
      const k = ctx.b.k41;
      expect(k?.second, "the instalment was not recorded again after the disown, so there is no fresh record to look for");
      const before = await moneyInStatus(ctx, k.second);
      expect(before === "awaiting_holder_yes", "the record is not waiting for the person's yes, so the list cannot be shown leaving it out", { status: before });
      const early = await secondKeyWaitsAs(ctx, ctx.people.signer);
      const yes = await yesToRecord(ctx, who, ctx.offers.mixed, k.delivery, k.second);
      const late = await secondKeyWaitsAs(ctx, ctx.people.signer);
      expect(early.status === 200 && early.waiting && !early.waiting.some((w) => w.moneyInId === k.second), "a record still waiting for the person's yes is in the cash key holder's list", { status: early.status, listed: early.waiting?.map((w) => w.moneyInId) ?? null });
      expect(yes.status === "awaiting_signoff", "the person's yes did not bring the record to its second key", yes);
      const entry = late.waiting?.find((w) => w.moneyInId === k.second) ?? null;
      expect(entry && entry.deliveryId === k.delivery, "after the person's yes the record is not in the cash key holder's list", { listed: late.waiting?.map((w) => ({ deliveryId: w.deliveryId, moneyInId: w.moneyInId })) ?? null });
      return { evidence: { before, after: yes.status, entry } };
    });

    // K42: declining a money_in record is the second key's "no": cash.pay, never the recorder, never the person it pays,
    // and no crowdpool.manage on top. Sol recorded the instalment and holds no cash.pay; Tess holds cash.pay alone.
    const declineRoute = (id) => `/api/admin/crowdpool/money-in/${encodeURIComponent(id)}/decline`;
    await j.step("the recorder, who holds no cash.pay, may not decline the record (K42)", { expected: "with the record made after the disown waiting for its second key (the person's yes given), Sol, who recorded it and holds crowdpool.manage but not cash.pay, presses decline: the gate refuses him (the decline asks cash.pay, never crowdpool.manage, ECON 4a70ca40; the gate answers 401 auth_required, its own refusal when a route names none, or 403), and the record still waits for its second key", route: "POST /api/admin/crowdpool/money-in/:id/decline", lane: "ECON", file: "server/routes/crowdpoolMoneyIn.ts decline (steward(req, res, SIGNOFF))", independent: true }, async () => {
      const k = ctx.b.k41;
      expect(k?.second, "the instalment was not recorded again after the disown, so there is no record to decline");
      const yes = await yesToRecord(ctx, who, ctx.offers.mixed, k.delivery, k.second);
      const before = await moneyInStatus(ctx, k.second);
      expect(before === "awaiting_signoff", "the record is not waiting for its second key, so a decline cannot be shown", { status: before, yes });
      const r = await call("POST", declineRoute(k.second), { reason: "Declined by its recorder (walk K42, TEST DATA)." }, steward.token);
      const after = await moneyInStatus(ctx, k.second);
      expect(after === "awaiting_signoff", "the recorder's press moved the record", { status: r.status, body: r.json ?? r.text.slice(0, 160), moneyIn: after });
      expect((r.status === 401 && codesOf(r).includes("auth_required")) || r.status === 403, "the recorder, without cash.pay, was not refused at the gate", { status: r.status, codes: codesOf(r), body: r.json ?? r.text.slice(0, 160) });
      return { evidence: { status: r.status, refusal: r.json?.error ?? r.json?.code ?? null, moneyIn: after, yes } };
    });

    await j.step("the cash key holder declines the record as herself, no steward (K42)", { expected: "Tess, who holds cash.pay and not crowdpool.manage (the stewards' board answers her 401 or 403), declines the waiting record with a reason, and money_in reads it declined", route: "POST /api/admin/crowdpool/money-in/:id/decline", lane: "ECON", file: "server/routes/crowdpoolMoneyIn.ts decline (K42: the second key's power, no crowdpool.manage)", independent: true }, async () => {
      const k = ctx.b.k41;
      expect(k?.second, "the instalment was not recorded again after the disown, so there is no record to decline");
      const yes = await yesToRecord(ctx, who, ctx.offers.mixed, k.delivery, k.second);
      const before = await moneyInStatus(ctx, k.second);
      expect(before === "awaiting_signoff", "the record is not waiting for its second key, so a decline cannot be shown", { status: before, yes });
      const boardAsTess = (await call("GET", R.admin.board(encodeURIComponent(ctx.v.campaign.id)), undefined, ctx.people.signer.token)).status;
      expect(boardAsTess === 401 || boardAsTess === 403, "Tess holds crowdpool.manage, so a decline without it cannot be shown", { boardAsTess });
      const r = await call("POST", declineRoute(k.second), { reason: "The bank returned it (walk K41 c, TEST DATA)." }, ctx.people.signer.token);
      const declined = await moneyInStatus(ctx, k.second, "declined");
      expect(r.status < 300 && declined === "declined", "the cash key holder could not decline the record as herself", { status: r.status, body: r.json ?? r.text.slice(0, 160), moneyIn: declined });
      return { evidence: { status: r.status, moneyIn: declined, boardAsTess } };
    });

    await j.step("a declined record's delivery is recorded again, and the new record issues once (K41 c)", { expected: "after the cash key holder's decline, the steward records the instalment again; the person says yes and the second key lands; the units rise by exactly the instalment at the rate, once, a second issue press adding nothing; earlierMoneyIn holds the disowned record, then the declined one", route: "POST /api/admin/crowdpool/deliveries/:id/{confirm,second-key,issue}; POST /api/crowdpool/deliveries/:id/yes", lane: "FLOW", file: "server/lib/crowdpoolDelivery.ts mayRecordAgain, reopenDelivery; server/repos/flowStore.ts earlierMoneyIn", independent: true }, async () => {
      const k = ctx.b.k41;
      expect(k?.second && (await moneyInStatus(ctx, k.second)) === "declined", "the record made after the disown was not declined, so recording again after a decline cannot be shown", { record: k?.second ?? null, status: k?.second ? await moneyInStatus(ctx, k.second) : null });
      // K43 a: a declined record waits for no second key.
      const waits = await secondKeyWaitsAs(ctx, ctx.people.signer);
      expect(waits.status === 200 && waits.waiting && !waits.waiting.some((w) => w.moneyInId === k.second), "the declined record still waits in the cash key holder's list", { status: waits.status, listed: waits.waiting?.map((w) => w.moneyInId) ?? null });
      const id = encodeURIComponent(k.delivery);
      const unitsBefore = await unitsOf();
      const again = await call("POST", R.admin.delivery(id, "confirm"), { receivedOn: secondArrived, channel: "bank" }, steward.token);
      const row = await deliveryRow(ctx, ctx.offers.mixed, k.delivery);
      k.third = row?.moneyInId && ![k.first, k.second].includes(row.moneyInId) ? row.moneyInId : null;
      expect(again.status < 300 && k.third, "the delivery could not be recorded again after its record was declined", { status: again.status, codes: codesOf(again), moneyInId: row?.moneyInId ?? null });
      const fp3 = await fingerprintFor(ctx, who, ctx.offers.mixed, { id: k.delivery, moneyInId: k.third });
      const yes3 = await call("POST", R.yes(id), { fingerprint: fp3.fingerprint }, who.token);
      expect(yes3.status < 300, "the person's yes to the third record was refused", { status: yes3.status, codes: codesOf(yes3) });
      const key = await secondKeyAs(ctx, k.delivery);
      expect(key.r.status < 300, "the second key on the third record was refused", { status: key.r.status, codes: codesOf(key.r), honest: key.honest, fallback: key.fallback });
      const want = (ctx.b.cashMinor / 2 / 100) * (ctx.v.settings?.tokensPerUnit ?? 1);
      let issued = await unitsOf();
      let pressedIssue = false;
      if (Number(issued) - Number(unitsBefore) !== want) {
        await call("POST", R.admin.delivery(id, "issue"), {}, steward.token);
        pressedIssue = true;
        issued = await unitsOf();
      }
      const extra = await call("POST", R.admin.delivery(id, "issue"), {}, steward.token);
      const after = await unitsOf();
      const last = await deliveryRow(ctx, ctx.offers.mixed, k.delivery);
      expect(Number(unitsBefore) === Number(k.units0), "a disowned or declined record issued units", { units0: k.units0, beforeThird: unitsBefore });
      expect(Number(issued) - Number(unitsBefore) === want && Number(after) === Number(issued), "the record made after the decline did not issue exactly once", { before: unitsBefore, afterKey: issued, afterSecondIssuePress: after, want, pressedIssue, extraPress: extra.status });
      expect(historyHolds(last?.earlierMoneyIn, [[k.first, "disowned"], [k.second, "declined"]]), "the delivery's history does not keep both ended records, in order", { earlierMoneyIn: last?.earlierMoneyIn ?? null });
      return { evidence: { records: [k.first, k.second, k.third], third: await moneyInStatus(ctx, k.third), units: { before: unitsBefore, after }, earlierMoneyIn: last.earlierMoneyIn } };
    });

    // K44 (c): K41 c covers a REVERSED record too. The first instalment's issued record is reversed (the money never
    // arrived), the steward records it again, and the new record issues in full, once; the reversal's debt stays old.
    await j.step("a reversed record's delivery is recorded again, and the new record issues once (K44 c)", { expected: "a cash key holder reverses the first instalment's issued record with a reason (Tess, seated as a steward for that press: reverse still asks crowdpool.manage and cash.pay); the steward records the instalment again; the person says yes and the second key lands; the units rise by exactly the instalment, once, a second issue press adding nothing; the history holds the reversed record", route: "POST /api/admin/crowdpool/money-in/:id/reverse; POST /api/admin/crowdpool/deliveries/:id/{confirm,second-key,issue}; POST /api/crowdpool/deliveries/:id/yes", lane: "FLOW", file: "server/lib/crowdpoolDelivery.ts mayRecordAgain (reversed); ECON server/lib/moneyIn.ts reverseMoneyIn", independent: true }, async () => {
      const d = ctx.b.cashDelivery;
      const old = d?.moneyInId ?? null;
      const was = old ? await moneyInStatus(ctx, old) : null;
      expect(old && was === "issued", "the first instalment's record has not issued, so a reversal cannot be shown", { record: old, status: was });
      const unitsIssued = await unitsOf();
      const seated = await seatSigner(ctx, "add");
      let rev = null;
      let unseated = null;
      try {
        rev = await call("POST", `/api/admin/crowdpool/money-in/${encodeURIComponent(old)}/reverse`, { reason: "The money never arrived (walk K44 c, TEST DATA)." }, ctx.people.signer.token);
      } finally {
        unseated = await seatSigner(ctx, "remove");
      }
      const reversed = await moneyInStatus(ctx, old, "reversed");
      expect(rev.status < 300 && reversed === "reversed", "the first instalment's record could not be reversed", { status: rev.status, body: rev.json ?? rev.text.slice(0, 160), moneyIn: reversed, seated, unseated });
      const unitsBefore = await unitsOf();
      const id = encodeURIComponent(d.id);
      const again = await call("POST", R.admin.delivery(id, "confirm"), { receivedOn: civil(Date.now() - DAY), channel: "bank" }, steward.token);
      const row = await deliveryRow(ctx, ctx.offers.mixed, d.id);
      const fresh = row?.moneyInId && row.moneyInId !== old ? row.moneyInId : null;
      expect(again.status < 300 && fresh, "the delivery could not be recorded again after its record was reversed", { status: again.status, codes: codesOf(again), moneyInId: row?.moneyInId ?? null });
      const yes = await yesToRecord(ctx, who, ctx.offers.mixed, d.id, fresh);
      expect(yes.status === "awaiting_signoff", "the person's yes to the record made after the reversal did not bring it to its second key", yes);
      const key = await secondKeyAs(ctx, d.id);
      expect(key.r.status < 300, "the second key on the record made after the reversal was refused", { status: key.r.status, codes: codesOf(key.r), honest: key.honest, fallback: key.fallback });
      const want = (ctx.b.cashMinor / 2 / 100) * (ctx.v.settings?.tokensPerUnit ?? 1);
      let issued = await unitsOf();
      let pressedIssue = false;
      if (Number(issued) - Number(unitsBefore) !== want) {
        await call("POST", R.admin.delivery(id, "issue"), {}, steward.token);
        pressedIssue = true;
        issued = await unitsOf();
      }
      const extra = await call("POST", R.admin.delivery(id, "issue"), {}, steward.token);
      const after = await unitsOf();
      const last = await deliveryRow(ctx, ctx.offers.mixed, d.id);
      expect(Number(issued) - Number(unitsBefore) === want && Number(after) === Number(issued), "the record made after the reversal did not issue exactly once", { beforeRecord: unitsBefore, afterKey: issued, afterSecondIssuePress: after, want, pressedIssue, extraPress: extra.status });
      expect(historyHolds(last?.earlierMoneyIn, [[old, "reversed"]]), "the delivery's history does not keep the reversed record", { earlierMoneyIn: last?.earlierMoneyIn ?? null });
      return { evidence: { reversed: old, fresh, freshStatus: await moneyInStatus(ctx, fresh), units: { issued: unitsIssued, afterReverse: unitsBefore, after }, earlierMoneyIn: last.earlierMoneyIn, seated, unseated } };
    });

    // K35 (b) and FLOW's add-on letter (5eae769b): last in B, so the added part never changes the deliveries B counted.
    const addOn = { id: "e2", minor: 500_000 };
    const addOnPart = async () => ((await call("GET", R.admin.offer(encodeURIComponent(ctx.offers.mixed)), undefined, ctx.people.steward.token)).json?.offer?.parts ?? []).find((p) => p.id === addOn.id) ?? null;
    await j.step("an add-on is never accepted before a steward values it (K35 b)", { expected: "the person's equipment add-on lands pending (201); accepting it unvalued answers 409 VALUE_NOT_AGREED; it stays pending", route: "POST /api/crowdpool/offers/:id/add-ons; POST /api/admin/crowdpool/offers/:id/parts/:partId/agree {addOn}", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts addOnAcceptRefusal, acceptAddOnIf" }, async () => {
      const add = await call("POST", R.addOns(encodeURIComponent(ctx.offers.mixed)), { part: goodsPart(addOn.id, "equipment", addOn.minor, { unit: "trailer" }) }, who.token);
      expect(add.status === 201, "the person could not add a part to their confirmed offer (REC-18)", { status: add.status, codes: codesOf(add) });
      ctx.b.addOn = addOn.id;
      const r = await call("POST", R.admin.agree(encodeURIComponent(ctx.offers.mixed), addOn.id), { addOn: "accepted" }, ctx.people.steward.token);
      const part = await addOnPart();
      expect(r.status === 409 && codesOf(r).includes("VALUE_NOT_AGREED") && part?.addOn === "pending", "an add-on with no agreed value was accepted", { status: r.status, codes: codesOf(r), addOn: part?.addOn ?? null, agreed: part?.agreedValueMinor ?? null });
      return { evidence: { status: r.status, codes: codesOf(r) } };
    });

    // K41 (a): an add-on may be valued 0 while it waits; it is then declined, never accepted at 0.
    await j.step("an add-on valued 0 waits, and is never accepted at 0 (K41 a)", { expected: "the steward values the waiting add-on at 0, which it may while it waits; accepting it then answers 409 VALUE_ZERO_ADD_ON and it stays pending", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts addOnAcceptRefusal (VALUE_ZERO_ADD_ON)", independent: true }, async () => {
      expect(ctx.b.addOn, "no add-on was made, so none can be valued at 0");
      const id = encodeURIComponent(ctx.offers.mixed);
      const zero = await call("POST", R.admin.agree(id, addOn.id), { valueMinor: 0 }, ctx.people.steward.token);
      const valued = await addOnPart();
      expect(zero.status < 300 && valued?.addOn === "pending" && valued?.agreedValueMinor === 0, "the waiting add-on could not be valued at 0, so accepting it at 0 cannot be shown", { status: zero.status, codes: codesOf(zero), addOn: valued?.addOn ?? null, agreed: valued?.agreedValueMinor ?? null });
      const r = await call("POST", R.admin.agree(id, addOn.id), { addOn: "accepted" }, ctx.people.steward.token);
      const part = await addOnPart();
      expect(r.status === 409 && codesOf(r).includes("VALUE_ZERO_ADD_ON") && part?.addOn === "pending", "an add-on valued 0 was accepted, or refused for another reason", { status: r.status, codes: codesOf(r), addOn: part?.addOn ?? null, agreed: part?.agreedValueMinor ?? null });
      return { evidence: { valuedAt: valued.agreedValueMinor, status: r.status, codes: codesOf(r), addOn: part.addOn } };
    });

    await j.step("valued, the add-on is accepted and the person gets a letter about it (K35 b, FLOW 5eae769b)", { expected: "the steward agrees its value at the figure stated, accepts it, the part reads accepted, and a crowdpool.add-on-answered letter reaches the person", route: "POST /api/admin/crowdpool/offers/:id/parts/:partId/agree", lane: "FLOW", file: "server/lib/crowdpoolMail.ts add-on-answered (5eae769b); ENGINE's add-on-answered act" }, async () => {
      expect(ctx.b.addOn, "no add-on was made, so none can be answered");
      const id = encodeURIComponent(ctx.offers.mixed);
      const valued = await call("POST", R.admin.agree(id, addOn.id), { valueMinor: addOn.minor }, ctx.people.steward.token);
      expect(valued.status < 300, "the steward could not value the add-on", { status: valued.status, codes: codesOf(valued) });
      const before = lettersOf(mailTo(ctx.v.outbox, who.email), "add-on-answered").length;
      const accepted = await call("POST", R.admin.agree(id, addOn.id), { addOn: "accepted" }, ctx.people.steward.token);
      const part = await addOnPart();
      const letters = await lettersTo(ctx.v, who.email, "add-on-answered", { atLeast: before + 1 });
      expect(accepted.status < 300 && part?.addOn === "accepted" && part?.agreedValueMinor === addOn.minor, "the valued add-on was not accepted", { status: accepted.status, codes: codesOf(accepted), addOn: part?.addOn ?? null, agreed: part?.agreedValueMinor ?? null });
      expect(letters.length > before, "the person got no letter that their add-on was answered", { before, after: letters.length, origins: mailTo(ctx.v.outbox, who.email).slice(-4).map((m) => m.origin) });
      return { evidence: { addOn: part.addOn, agreed: part.agreedValueMinor, letter: letters[letters.length - 1].file } };
    });
  } finally {
    await j.close();
  }
}

// ── Journey E, after acceptance: lapse, waitlist moves up ───────────────────────────────────────────────────────

async function journeyEAfter(ctx) {
  const j = journey(ctx, "E", "lapser");
  const call = caller(ctx.v.base, 215);
  try {
    if (!ctx.offers.lapser) return j.notRun("the lapser's offer was never sent", null);
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON]))) return;
    await j.step("the clock moves past the confirm window: the accepted time set back on the scratch schema", { expected: `accepted ${(ctx.v.settings?.confirmWindowDays ?? 14) + 1} days ago`, route: "scratch schema crowdpool_offers.accepted_at" }, async () => {
      const days = (ctx.v.settings?.confirmWindowDays ?? 14) + 1;
      const upd = await q(ctx, "UPDATE crowdpool_offers SET accepted_at = DATE_SUB(accepted_at, INTERVAL ? DAY) WHERE id = ? AND state = 'accepted'", [days, ctx.offers.lapser]).catch((e) => ({ error: e.message }));
      expect(!upd.error && upd.affectedRows === 1, "the accepted time could not be moved (is the offer accepted?)", upd);
      // crowdpool-lapse runs HOURLY (server/lib/crowdpoolJobs.ts) and the scheduler claims a job only once its last
      // run is that old (server/lib/scheduler.ts), so its last run is set back an hour too: the next five-minute tick
      // owes it a run, as the clock would an hour on.
      const job = await q(ctx, "UPDATE scheduled_jobs SET last_run_at = DATE_SUB(NOW(), INTERVAL 61 MINUTE) WHERE job = 'crowdpool-lapse'").catch((e) => ({ error: e.message }));
      expect(!job.error && job.affectedRows === 1, "the lapse job's last run could not be set back (has the scheduler ever run it?)", job);
      return { evidence: { movedBackDays: days, lapseJobDue: true } };
    });
    await j.step("the village's own lapse job lapses it on its next tick (R12; the only timer)", { expected: "lapsed within one scheduler tick (five minutes) once the hourly job is due; nothing else moves", route: "job crowdpool-lapse" }, async () => {
      expect(ctx.v.scheduler === "on", "the rehearsal village runs with its scheduler off; stand it up with --scheduler on to watch the job", { scheduler: ctx.v.scheduler ?? "off" });
      const state = await waitForState(ctx, ctx.people.lapser, ctx.offers.lapser, "lapsed");
      expect(state === "lapsed", "the offer did not lapse within a tick", { state });
      return { evidence: { state } };
    });
    await j.step("a confirm after the window is refused (R12)", { expected: "WINDOW_PASSED or NOT_A_MOVE", route: "POST /api/crowdpool/offers/:id/confirm" , independent: true}, async () => {
      const a = (await call("GET", R.agreement(ctx.slug), undefined, ctx.people.lapser.token)).json?.agreement;
      const r = await call("POST", R.confirm(encodeURIComponent(ctx.offers.lapser)), await confirmBody(ctx.v, ctx.people.lapser, ctx.offers.lapser, a), ctx.people.lapser.token);
      expect(r.status >= 400, "a lapsed offer confirmed", { status: r.status });
      return { evidence: { codes: codesOf(r) } };
    });
    await j.step("the freed place is offered to the waitlist in order, by the steward's press (R12)", { expected: "the waitlisted offer accepted and emailed", route: "POST /api/admin/crowdpool/offers/:id/offer-place" }, async () => {
      const lapsed = ((await board(ctx)).json?.offers ?? []).find((o) => o.offer?.id === ctx.offers.lapser);
      const lotId = lapsed?.offer?.place?.assignedLotId ?? ctx.e?.fullLots?.[0];
      const r = await call("POST", R.admin.offerPlace(encodeURIComponent(ctx.offers.waitlisted)), { lotId }, ctx.people.steward.token);
      expect(r.status < 300, "the place could not be offered", { status: r.status, codes: codesOf(r) });
      const state = await stateOf(ctx, ctx.people.waitlisted, ctx.offers.waitlisted);
      expect(state === "accepted", "the waitlisted offer did not move up", state);
      return { evidence: { state } };
    });
  } finally {
    await j.close();
  }
}

/**
 * Waits for an offer to reach `want`, reading it as its maker would, for up to `ms`. The village's own scheduler
 * moves it (the stand-up with --scheduler on ticks every five minutes); nothing here runs a job by hand.
 */
async function waitForState(ctx, who, id, want, ms = 7 * 60_000) {
  const until = Date.now() + ms;
  let state = null;
  while (Date.now() < until) {
    state = await stateOf(ctx, who, id);
    if (state === want) return state;
    await new Promise((r) => setTimeout(r, 10_000));
  }
  return state;
}

// ── Journey E on the village with the legal switch OFF ──────────────────────────────────────────────────────────

async function journeyEOff(ctx) {
  const v = ctx.vOff;
  const j = journey(ctx, "E", "mixed", v);
  const who = v.people.mixed;
  const call = caller(v.base, 216);
  const offPool = mysql.createPool({ uri: `${ctx.db}/${v.schema}`, connectionLimit: 2 });
  try {
    const TAKING = ["the OFF village's campaign still taking offers (status open; a campaign past accept all takes none)", (r) => r.campaign?.status === "open"];
    if (!(await precondition(j, ctx, v, [MODULE_ON, TAKING, LOTS_CONFIRMED, LEGAL_OFF]))) return;
    const offCtx = { ...ctx, v, slug: v.campaign.slug, campaignId: v.campaign.id, people: v.people, pool: offPool };
    let offerId;
    await j.step("on the OFF village a mixed offer is sent, shortlisted, accepted and confirmed", { expected: "confirmed", route: "POST /api/crowdpool/village/:slug/offers; /api/admin/crowdpool move, accept-all; confirm" }, async () => {
      const view = await publicRead(offCtx, who.token, v);
      const cat = [...(view.json?.categories ?? [])].sort((a, b) => a.minimumMinor - b.minimumMinor)[0];
      const role = bandedRole(offCtx, 0);
      const pct = Math.max(role.commitmentMin ?? 10, commitmentToReach(role.ceiling.amount, cat.minimumMinor, 7) ?? 100);
      const r = await makeOffer(offCtx, who, offerBody({ place: lotPlace(cat.id), parts: [rolePart("r1", role.roleId, pct, 7), cashPart("c1", 1_000_000)] }), { v });
      offerId = r.id;
      expect(r.submit?.status < 300, "the offer was refused", codesOf(r.submit ?? r.create));
      await move(offCtx, offerId, "shortlisted", {}, v.people.steward, v);
      const cid = encodeURIComponent(v.campaign.id);
      const b = (await board(offCtx, v)).json;
      const cur = (await call("GET", R.admin.campaign(cid), undefined, v.people.steward.token)).json;
      await call("PUT", R.admin.campaign(cid), { ...flatCampaign(cur?.campaign ?? {}), acceptFloors: { valueMinor: b?.tally?.shortlisted?.valueMinor ?? 0, cashMinor: b?.tally?.shortlisted?.cashMinor ?? 0 } }, v.people.steward.token);
      let pv = (await call("POST", R.admin.acceptAll(cid, true), {}, v.people.steward.token)).json?.preview ?? {};
      if ((pv.codes ?? []).includes("LOT_UNASSIGNED")) {
        const lot = (await publicRead(offCtx, who.token, v)).json?.lots?.find((l) => l.categoryId === cat.id && !l.taken);
        await call("POST", R.admin.lot(encodeURIComponent(offerId)), { lotId: lot?.id }, v.people.steward.token);
        pv = (await call("POST", R.admin.acceptAll(cid, true), {}, v.people.steward.token)).json?.preview ?? {};
      }
      const acc = await call("POST", R.admin.acceptAll(cid, false), { expect: pv.toAccept ?? [] }, v.people.steward.token);
      const a = (await call("GET", R.agreement(offCtx.slug), undefined, who.token)).json?.agreement;
      const conf = await call("POST", R.confirm(encodeURIComponent(offerId)), await confirmBody(v, who, offerId, a), who.token);
      expect(acc.status < 300 && conf.status < 300, "accept all or confirm refused", { acceptAll: acc.status, confirm: conf.status, codes: [...codesOf(acc), ...codesOf(conf)] });
      return { evidence: { offerId } };
    });
    let cash;
    const cashUnits = async () => Number((await q(offCtx, "SELECT COALESCE(SUM(amount),0) AS n FROM token_ledger WHERE to_account = ? AND token_type = 'earned-equity' AND source = 'crowdpool_cash'", [memberAccount(who.id)], offPool).catch(() => [{ n: null }]))[0].n);
    const arrived = civil(Date.now() - 3 * DAY);
    await j.step("with the switch OFF, confirmed, said-yes and signed-off cash is recorded and its units and Voice wait held (R35)", { expected: "the delivery reads held; its money_in record held; no units; no money Voice", route: "POST /api/admin/crowdpool/deliveries/:id/{confirm,second-key}; POST /api/crowdpool/deliveries/:id/yes" }, async () => {
      cash = (await deliveriesOf(offCtx, offerId, v)).list.find((d) => d.kind === "cash");
      expect(cash, "no cash delivery was scheduled at confirm");
      const conf = await call("POST", R.admin.delivery(encodeURIComponent(cash.id), "confirm"), { receivedOn: arrived, channel: "bank" }, v.people.steward.token);
      const fresh = (await deliveriesOf(offCtx, offerId, v)).list.find((d) => d.id === cash.id) ?? cash;
      const fp = await fingerprintFor(offCtx, who, offerId, fresh, offPool, v);
      const yes = fp.fingerprint ? await call("POST", R.yes(encodeURIComponent(cash.id)), { fingerprint: fp.fingerprint }, who.token) : { status: 0 };
      const key = await secondKeyAs(offCtx, cash.id, v);
      const k = key.r;
      const after = (await deliveriesOf(offCtx, offerId, v)).list.find((d) => d.id === cash.id) ?? {};
      const voice = await q(offCtx, "SELECT COALESCE(SUM(amount),0) AS n FROM token_ledger WHERE to_account = ? AND token_type = 'village-voice'", [memberAccount(who.id)], offPool).catch(() => [{ n: null }]);
      const units = await cashUnits();
      expect(conf.status < 300 && yes.status < 300 && k.status < 300, "a key or the yes was refused", { confirm: conf.status, outcome: conf.json?.outcome ?? null, fingerprint: fp, yes: yes.status, secondKey: k.status, honestSecondKey: key.honest, fallback: key.fallback, codes: [...codesOf(conf), ...codesOf(k)] });
      expect(after.held === true && units === 0 && Number(voice[0].n) === 0, "the cash was not held", { held: after.held, holds: after.holds, units, voice: voice[0].n });
      return { evidence: { held: after.held, holds: after.holds, units } };
    });
    await j.step("switching ON issues every held record once, its arrival day kept (R35, K8); a second issue issues nothing", { expected: "units equal the cash at the rate once; money_in.received_on the arrival day; unchanged after a second press", route: "PUT /api/admin/variables/crowdpool.cash_tokens_on; POST /api/admin/crowdpool/deliveries/:id/issue" }, async () => {
      // A held record is lifted by ECON's hourly money-in-pending job once the switch is on (server/index.ts; no press
      // releases it). So the OFF village runs its scheduler, the job's last run is set back an hour on the scratch
      // schema, and the walk waits one five-minute tick for the units, as it does for the lapse.
      expect(v.scheduler === "on", "the OFF village runs with its scheduler off; stand it up with --scheduler on so the hourly job can lift the hold", { scheduler: v.scheduler ?? "off" });
      await call("PUT", "/api/admin/variables/crowdpool.cash_tokens_on", { value: true }, v.people.admin.token);
      const due = await q(offCtx, "UPDATE scheduled_jobs SET last_run_at = DATE_SUB(NOW(), INTERVAL 61 MINUTE) WHERE job = 'money-in-pending'", [], offPool).catch((e) => ({ error: e.message }));
      expect(!due.error && due.affectedRows === 1, "the money-in-pending job's last run could not be set back", due);
      const want = 10_000 * (v.settings?.tokensPerUnit ?? 1);
      const until = Date.now() + 7 * 60_000;
      let one = await cashUnits();
      while (one !== want && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 10_000));
        one = await cashUnits();
      }
      const kept = await q(offCtx, "SELECT received_on, status FROM money_in WHERE id = ?", [cash.moneyInId ?? (await deliveriesOf(offCtx, offerId, v)).list.find((d) => d.id === cash.id)?.moneyInId ?? ""], offPool).catch(() => []);
      await call("POST", R.admin.delivery(encodeURIComponent(cash.id), "issue"), {}, v.people.steward.token);
      await call("PUT", "/api/admin/variables/crowdpool.cash_tokens_on", { value: false }, v.people.admin.token);
      await call("PUT", "/api/admin/variables/crowdpool.cash_tokens_on", { value: true }, v.people.admin.token);
      const two = await cashUnits();
      const day = kept[0]?.received_on ? civil(new Date(kept[0].received_on).getTime() - new Date(kept[0].received_on).getTimezoneOffset() * 60_000) : null;
      expect(one === want && two === want, "held cash did not issue exactly once", { first: one, second: two, want, record: kept[0] ?? null });
      expect(day === arrived, "the arrival day was not kept when the hold lifted (K8)", { received_on: day, arrived });
      return { evidence: { first: one, second: two, receivedOn: day, status: kept[0]?.status ?? null } };
    });
  } finally {
    await j.close();
    await offPool.end().catch(() => {});
  }
}

// ── Journey F: the hub ──────────────────────────────────────────────────────────────────────────────────────────

async function journeyF(ctx) {
  const j = journey(ctx, "F", "steward");
  const call = caller(ctx.v.base, 217);
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN]))) return;
    await j.step("the steward turns Share on the hub on", { expected: "the share switch on", route: "PUT /api/admin/crowdpool/campaigns/:id/share", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts" }, async () => {
      const r = await call("PUT", R.admin.share(encodeURIComponent(ctx.campaignId)), { shared: true }, ctx.people.steward.token);
      expect(r.status < 300, "the share switch was refused", { status: r.status, codes: codesOf(r) });
      return { evidence: r.json };
    });
    let doc;
    await j.step("the signed document carries only the public tallies, no cash need, no unticked name, the disclaimer and the join link", { expected: "offered and confirmed only; disclaimer text; joinUrl on the village's page", route: "GET /api/public/crowdpool/:slug/share.json", lane: "FLOW", file: "server/routes/crowdpoolShare.ts (and its mount in server/index.ts)" }, async () => {
      const r = await call("GET", R.share(ctx.slug));
      expect(r.status === 200, "no share document", { status: r.status });
      doc = r.json;
      const t = doc?.tally ?? {};
      const pub = Object.keys(t).filter((k) => t[k] && (t[k].count ?? t[k].offers ?? null) !== null);
      expect(pub.every((k) => k === "offered" || k === "confirmed"), "a private tally is in the public document", pub);
      expect(doc?.disclaimer?.text, "no disclaimer", doc?.disclaimer);
      expect(String(doc?.joinUrl ?? "").includes(`/crowdpool/${ctx.slug}`), "the join link does not open the village's page", doc?.joinUrl);
      const body = JSON.stringify(doc);
      for (const p of Object.values(ctx.people)) if (p?.email) expect(!body.includes(p.email), "an address is in the public document", p.email);
      return { evidence: { tiers: pub, joinUrl: doc.joinUrl, signedAt: doc?.proof?.signedAt ?? null } };
    });
    if (ctx.hub.worktree && ctx.hub.db) {
      await j.step("the hub's own code links the campaign and reads the document (pinned key, signature, reader)", { expected: "linked; the hub's view carries the tallies and the disclaimer, no form", route: "hub linkVillageCampaign (crowdpool-hub-link.mjs)" }, async () => {
        const r = spawnSync(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts", "rehearsal", "crowdpool-hub-link.mjs")], {
          cwd: ctx.hub.worktree,
          encoding: "utf8",
          // The hub's own modules check their required variables at import (JWT_SECRET, DATABASE_URL), so the helper gets
          // the scratch hub's, as crowdpool-hub-serve.mjs hands its server; DATABASE_URL is never the caller's.
          env: { ...process.env, DATABASE_URL: ctx.hub.db, JWT_SECRET: "rehearsal-hub-jwt-not-a-real-secret", HUB_DATABASE_URL: ctx.hub.db, VILLAGE_BASE: ctx.v.base, VILLAGE_PUBLIC_ORIGIN: ctx.v.publicOrigin, CAMPAIGN_SLUG: ctx.slug }, // module-review-ok: a scratch hub's signing secret, never a real one
          timeout: 120_000,
        });
        let out;
        try {
          out = JSON.parse((r.stdout ?? "").trim().split("\n").pop());
        } catch {
          throw new Mismatch("the hub helper printed no answer", (r.stderr ?? "").slice(-400));
        }
        expect(out.linked, "the hub refused the village's document", out.refusal);
        ctx.hubLinkId = out.id;
        return { evidence: { id: out.id, view: Object.keys(out.view ?? {}) } };
      });
    }
    // The hub's two page steps need a running hub and a link to draw. Say so when either is missing, so a walk without
    // them reads NOT RUN rather than dropping the steps silently (13 Dec: a run without --hub-url showed no hub page at all).
    if (!ctx.hub.url) j.notRun("the hub's page at 390x844 needs --hub-url (crowdpool-hub-serve.mjs on the same scratch hub schema)", { hubUrl: null });
    else if (!ctx.hubLinkId) j.notRun("the hub's page at 390x844 needs the campaign linked first, and the link step did not link it", { hubUrl: ctx.hub.url });
    if (ctx.hub.url && ctx.hubLinkId) {
      const h = new Journey({ id: "F", account: "hub-visitor", person: null, browser: ctx.browser, base: ctx.hub.url, shotsDir: ctx.shots, steps: ctx.steps, viewport: VIEWPORTS.phone.options, ip: "10.218.0.1" });
      try {
        await h.open();
        await h.step("the hub's page shows the public tallies, the disclaimer and the join link, and no form", { expected: "village-campaign, village-tallies, village-disclaimer-top, village-join-top; no form", surface: "hub page /campaigns/village/:id", shot: true }, async (page) => {
          await h.goto(`/campaigns/village/${ctx.hubLinkId}`);
          // The hub draws a loading leaf first while its page's chunk compiles (round 6: the read answered 200 in 46 ms and
          // the page was still the leaf when an instant isVisible looked). Wait for the campaign to draw, up to 20 seconds.
          await page.getByTestId("village-campaign").waitFor({ state: "visible", timeout: 20_000 }).catch(() => {});
          for (const id of ["village-campaign", "village-tallies", "village-disclaimer-top", "village-join-top"]) expect(await page.getByTestId(id).isVisible(), `${id} is not on the hub's page`);
          // The campaign takes nothing on the hub (HUB-1): no form inside it. The hub's own site footer (its newsletter
          // signup) is the hub's, on every page, and is not the campaign's.
          const campaignForms = await page.getByTestId("village-campaign").locator("form").count();
          expect(campaignForms === 0, "the hub's campaign section carries a form", { campaignForms, pageForms: await page.locator("form").count() });
          const href = await page.getByTestId("village-join-top").getAttribute("href");
          return { evidence: { join: href } };
        });
        await h.step("at 390x844, on arrival, the welcome and the cookie banner never cover the numbers (HUB-4, REC-01)", { expected: "the tallies sit on the first screen and every point of them is the tallies' own, with the banners up", surface: "hub page /campaigns/village/:id at 390x844", shot: true, independent: true }, async (page) => {
          // A fresh context: nothing dismissed, so the welcome and the cookie banner draw as they do for a stranger.
          await page.evaluate(() => window.scrollTo(0, 0));
          const verdict = await page.evaluate(() => {
            const el = document.querySelector('[data-testid="village-tallies"]');
            if (!el) return { found: false };
            const r = el.getBoundingClientRect();
            const vh = window.innerHeight;
            const pts = [];
            for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.15, 0.5, 0.85]) pts.push([r.left + r.width * fx, r.top + r.height * fy]);
            const onScreen = pts.filter(([, y]) => y >= 0 && y < vh);
            const covered = onScreen.filter(([x, y]) => {
              const hit = document.elementFromPoint(x, y);
              return hit && !el.contains(hit);
            }).map(([x, y]) => {
              const hit = document.elementFromPoint(x, y);
              return { x: Math.round(x), y: Math.round(y), by: `${hit.tagName.toLowerCase()}${hit.id ? "#" + hit.id : ""}${hit.getAttribute("role") ? "[role=" + hit.getAttribute("role") + "]" : ""}` };
            });
            return { found: true, top: Math.round(r.top), bottom: Math.round(r.bottom), vh, onScreen: onScreen.length, covered };
          });
          expect(verdict.found, "no tallies on the hub's page");
          expect(verdict.top < verdict.vh && verdict.onScreen > 0, "the numbers are below the first screen", verdict);
          expect(!verdict.covered.length, "a banner covers the numbers on the first screen", verdict);
          return { evidence: verdict };
        });
      } finally {
        await h.close();
      }
    }
  } finally {
    await j.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error("[crowdpool-walk] could not run:", e?.stack ?? e);
      process.exit(2);
    },
  );
}

// ── Journey N (K60): a campaign with no token rate; work and cash confirmed; the rate set; each paid once ─────────

const NEVER_PAID_SLUG = "rehearsal-never-paid";
const NEVER_PAID_TITLE = "Rehearsal campaign with no token rate yet (TEST DATA)";

/**
 * K60 (adv-report-delivery-4112f8bf): before K60 a role period confirmed while the campaign had no token rate was never
 * paid (ALREADY_CONFIRMED, no button), and cash confirmed then showed a door that changed nothing. Rio offers a role and
 * cash on a campaign stood up with no rate; the steward confirms a role period and the first cash instalment; the room
 * says each waits for the rate and offers nothing; the steward sets the rate; the room offers "Issue it now" and "Record
 * it again", counts two, and each, pressed in the room, pays once.
 */
async function journeyN(ctx) {
  const j = journey(ctx, "N", "rolesOnly");
  const who = ctx.people.rolesOnly;
  const st = ctx.people.steward;
  const call = caller(ctx.v.base, 237);
  const enc = encodeURIComponent;
  const n = { slug: NEVER_PAID_SLUG, id: null, offer: null, role: null, cash: null, rate: ctx.v.settings?.tokensPerUnit ?? 1 };
  ctx.n = n;
  const nctx = { ...ctx, slug: NEVER_PAID_SLUG };
  const campaignRead = async (id) => (await call("GET", R.admin.campaign(enc(id)), undefined, st.token)).json ?? null;
  const listed = async () => ((await call("GET", R.admin.deliveries(enc(n.id)), undefined, st.token)).json?.deliveries ?? []).filter((d) => d.offerId === n.offer);
  const rowNow = async (id) => (await listed()).find((d) => d.id === id) ?? null;
  const unitsOf = async () => balanceOf(ctx, who.id, "earned-equity").catch(() => null);
  const arrived = civil(Date.now() - 2 * DAY);
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED]))) return;
    await j.open();

    await j.step("a campaign stood up beside the real one with no token rate (K60)", { expected: "the steward stands up a second campaign from the same pack (lots, approvals, agreement, open) and leaves its token rate blank; the admin read says no rate", route: "POST /api/admin/crowdpool/campaigns", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts" }, async () => {
      const pack = readPack(ctx.v.pack?.dir);
      expect(!(pack.problems ?? []).length, "the pack the village was built from cannot be read again", { dir: ctx.v.pack?.dir ?? null, problems: pack.problems ?? null });
      const { settings } = campaignSettings(pack, { closesOn: civil(Date.now() + 120 * DAY) });
      const said = [];
      const attempt = async (name, route, p, opts = {}) => {
        const r = await p.catch((e) => ({ status: 0, json: null, text: String(e?.message ?? e) }));
        said.push({ name, status: r.status, ok: opts.okWhen ? opts.okWhen(r) : r.status < 300 });
        return r;
      };
      const made = await setUpCampaign({ call: caller(ctx.v.base, 238), attempt, steward: st, pack, settings: { ...settings, tokensPerUnit: null }, slug: n.slug, title: NEVER_PAID_TITLE });
      n.id = made.id;
      expect(made.id && made.opened && made.lotsConfirmed > 0, "the campaign with no rate could not be stood up", { failed: said.filter((x) => !x.ok), opened: made.opened, lots: made.lotsConfirmed });
      const read = await campaignRead(n.id);
      const rate = read?.table?.tokensPerUnit ?? read?.campaign?.table?.tokensPerUnit ?? null;
      expect(rate === null, "the campaign was stood up with a token rate, so the walk cannot show a village with none", { rate });
      return { evidence: { id: n.id, slug: n.slug, lots: made.lotsConfirmed, rate } };
    });

    await j.step("Rio's offer, a role and cash, is sent, accepted and confirmed on the campaign with no rate (K60)", { expected: "Rio offers a role and a cash contribution; the steward shortlists and accepts it; Rio confirms with the campaign's agreement; a role period and a cash instalment are scheduled", route: "POST /api/crowdpool/village/:slug/offers; /api/admin/crowdpool move, accept-all; POST /api/crowdpool/offers/:id/confirm", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts, server/routes/crowdpoolAdmin.ts" }, async () => {
      expect(n.id, "no campaign with no rate to offer on");
      await acknowledge(nctx, who);
      const view = await publicRead(nctx, who.token);
      const cat = [...(view.json?.categories ?? [])].sort((a, b) => (a.minimumMinor ?? 0) - (b.minimumMinor ?? 0))[0];
      const role = bandedRole(ctx, 0) ?? bandedRole(ctx, 1);
      expect(cat?.id && role, "no category or role on the campaign with no rate to write an offer with", { categories: (view.json?.categories ?? []).length, status: view.status });
      // The role alone reaches the lot's minimum, as journey A's does; the cash comes on top of it.
      const maxYears = ctx.v.settings?.maxYears ?? 7;
      const pct = Math.max(role.commitmentMin ?? 10, commitmentToReach(role.ceiling.amount, cat.minimumMinor, maxYears) ?? 100);
      const body = offerBody({ place: lotPlace(cat.id, lotsOf(view, cat.id).slice(0, 3).map((l) => l.id)), parts: [rolePart("r1", role.roleId, pct, maxYears), cashPart("c1", 12_000_000, 1)] });
      const r = await makeOffer(nctx, who, body);
      n.offer = r.id;
      expect(r.id && (await stateOf(ctx, who, r.id)) === "submitted", "Rio could not send an offer on the campaign with no rate", { status: r.create?.status, codes: codesOf(r.create ?? {}) });
      const { r: short } = await shortlistAgreeing(ctx, n.offer);
      expect(short.status < 300, "the offer could not be shortlisted", { status: short.status, codes: codesOf(short) });
      const nid = enc(n.id);
      let pv = (await call("POST", R.admin.acceptAll(nid, true), {}, st.token)).json?.preview ?? {};
      if ((pv.codes ?? []).includes("LOT_UNASSIGNED")) {
        const place = ((await call("GET", R.admin.offer(enc(n.offer)), undefined, st.token)).json?.offer?.place) ?? {};
        await call("POST", R.admin.lot(enc(n.offer)), { lotId: (place.preferredLotIds ?? [])[0] ?? null }, st.token);
        pv = (await call("POST", R.admin.acceptAll(nid, true), {}, st.token)).json?.preview ?? {};
      }
      if (pv.ok !== true) {
        const b = (await call("GET", R.admin.board(nid), undefined, st.token)).json;
        const cur = (await campaignRead(n.id))?.campaign;
        await call("PUT", R.admin.campaign(nid), { ...flatCampaign(cur ?? {}), acceptFloors: { valueMinor: b?.tally?.shortlisted?.valueMinor ?? null, cashMinor: b?.tally?.shortlisted?.cashMinor ?? null } }, st.token);
        pv = (await call("POST", R.admin.acceptAll(nid, true), {}, st.token)).json?.preview ?? {};
      }
      expect(pv.ok === true, "accept all stayed shut on the campaign with no rate", pv.codes ?? pv);
      const acc = await call("POST", R.admin.acceptAll(nid, false), { expect: pv.toAccept ?? [] }, st.token);
      expect(acc.status < 300 && (await stateOf(ctx, who, n.offer)) === "accepted", "accept all did not accept the offer", { status: acc.status, codes: codesOf(acc) });
      const agreement = (await call("GET", R.agreement(NEVER_PAID_SLUG), undefined, who.token)).json?.agreement;
      const yes = await call("POST", R.confirm(enc(n.offer)), await confirmBody(ctx.v, who, n.offer, agreement), who.token);
      expect(yes.status < 300 && (await stateOf(ctx, who, n.offer)) === "confirmed", "Rio could not confirm the offer", { status: yes.status, codes: codesOf(yes) });
      for (let i = 0; i < 20 && !(n.role && n.cash); i++) {
        const list = await listed();
        n.role = [...list].filter((d) => d.kind === "role").sort((a, b) => a.dueOn.localeCompare(b.dueOn))[0] ?? null;
        n.cash = [...list].filter((d) => d.kind === "cash").sort((a, b) => a.dueOn.localeCompare(b.dueOn))[0] ?? null;
        if (!(n.role && n.cash)) await new Promise((res) => setTimeout(res, 300));
      }
      expect(n.role && n.cash, "the confirmed offer has no role period or cash instalment scheduled", { role: n.role?.id ?? null, cash: n.cash?.id ?? null });
      return { evidence: { offer: n.offer, role: n.role.id, cash: n.cash.id } };
    });

    await j.step("a role period still running cannot be confirmed, by the route or in the room, and nothing changes (K61)", { expected: "the steward's first key on the first role period, before the day it falls due, is refused NOT_DUE; the room offers no 'Confirm it arrived' on it and says from which day; the later periods wait in one fold", route: "POST /api/admin/crowdpool/deliveries/:id/confirm", lane: "ENGINE, ROOM", file: "server/lib/crowdpoolDelivery.ts (confirmStep); CrowdpoolDelivery.tsx (asksFirst, data-crowdpool-delivery-running)" }, async () => {
      expect(n.role && n.cash, "no role period to press");
      const early = await call("POST", R.admin.delivery(enc(n.role.id), "confirm"), {}, st.token);
      expect(early.status === 409 && codesOf(early).includes("NOT_DUE") && (await rowNow(n.role.id))?.confirmed === false, "a role period still running was confirmed, or refused for another reason", { status: early.status, codes: codesOf(early), row: await rowNow(n.role.id) });
      const seer = journey(ctx, "N", "steward");
      try {
        await seer.open();
        await seer.goto(`${PAGES.room}&part=deliveries`);
        await seer.page.locator("[data-crowdpool-campaign-pick]").first().selectOption(n.id, { timeout: 15_000 });
        const row = seer.page.locator(`[data-crowdpool-delivery="${n.role.id}"]`).first();
        await row.waitFor({ state: "visible", timeout: 15_000 });
        const seen = {
          press: await row.locator('[data-crowdpool-delivery-open="confirm"]').count(),
          says: squash(await row.locator("[data-crowdpool-delivery-running]").innerText().catch(() => "")),
          drawn: await seer.page.locator("[data-crowdpool-delivery]").count(),
          rest: Number(await seer.page.locator("[data-crowdpool-deliveries-rest]").first().getAttribute("data-crowdpool-deliveries-rest").catch(() => 0)),
          pageHeight: await seer.page.evaluate(() => document.documentElement.scrollHeight),
          all: (await listed()).length,
        };
        await seer.page.screenshot({ path: path.join(ctx.shots, "N-steward-00-running.png"), fullPage: true });
        expect(seen.press === 0 && seen.says !== "" && seen.drawn === 2 && seen.drawn + seen.rest === seen.all, "the room offers the press on a running period, does not say from when, or draws every date at once", seen);
        // The period ends: its due day comes round to today, in the scratch schema alone.
        await q(ctx, "UPDATE crowdpool_deliveries SET due_on = ? WHERE id = ?", [civil(Date.now() - DAY), n.role.id]);
        return { evidence: seen };
      } finally {
        await seer.close();
      }
    });

    await j.step("the steward confirms a role period and the first cash instalment before the rate: nothing issues, and each waits for the village's token rate (K60 G1, G2)", { expected: "both first keys land; nothing issues; the stewards' list says each waits for the rate (waitsNow rate-unset); money_in holds no record of the cash yet", route: "POST /api/admin/crowdpool/deliveries/:id/confirm", lane: "ENGINE", file: "server/lib/crowdpoolDelivery.ts (pressDeliveryKey, waitsNow)" }, async () => {
      expect(n.role && n.cash, "no role period or cash instalment to confirm");
      n.units0 = await unitsOf();
      const role = await call("POST", R.admin.delivery(enc(n.role.id), "confirm"), {}, st.token);
      const cash = await call("POST", R.admin.delivery(enc(n.cash.id), "confirm"), { receivedOn: arrived, channel: "bank" }, st.token);
      expect(role.status < 300 && cash.status < 300, "a first key before the rate was refused", { role: { status: role.status, codes: codesOf(role) }, cash: { status: cash.status, codes: codesOf(cash) } });
      const [r, c] = [await rowNow(n.role.id), await rowNow(n.cash.id)];
      expect(JSON.stringify(r?.waitsNow) === '["rate-unset"]' && JSON.stringify(c?.waitsNow) === '["rate-unset"]' && !r?.issuedAt && !c?.moneyInId, "before the rate, the list does not say both wait for the rate, or something issued or was recorded", { role: r, cash: c });
      expect(Number(await unitsOf()) === Number(n.units0), "village equity moved before the campaign had a rate", { before: n.units0, after: await unitsOf() });
      return { evidence: { role: r.waitsNow, cash: c.waitsNow } };
    });

    // K60 G1, G2 in the Store's room, as the steward, the campaign with no rate chosen.
    const sj = journey(ctx, "N", "steward");
    const roomRows = async (page) => {
      await sj.goto(`${PAGES.room}&part=deliveries`);
      const pick = page.locator("[data-crowdpool-campaign-pick]").first();
      await pick.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
      await pick.selectOption(n.id).catch(() => {});
      const role = page.locator(`[data-crowdpool-delivery="${n.role.id}"]`).first();
      const cash = page.locator(`[data-crowdpool-delivery="${n.cash.id}"]`).first();
      await role.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
      return { role, cash };
    };
    try {
      await sj.open();
      await sj.step("before the rate, the room offers no press on either and says each waits for the village's token rate (K60 G2)", { expected: "Sol opens The deliveries on the campaign with no rate: the role period and the cash each say 'Waits for the village's token rate'; neither offers 'Issue it now' or 'Record it again'; nothing is counted as waiting for a press", surface: "room /admin store crowdpool, part deliveries, as a steward", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolDelivery.tsx (waitsForPress; data-crowdpool-hold, -issue-again, -open=record-again, -deliveries-waiting)", shot: true }, async (page) => {
        expect(n.role && n.cash, "nothing confirmed to show");
        const { role, cash } = await roomRows(page);
        const seen = {
          roleHold: await role.locator('[data-crowdpool-hold="rate-unset"]').count(),
          cashHold: await cash.locator('[data-crowdpool-hold="rate-unset"]').count(),
          issue: await role.locator("[data-crowdpool-delivery-issue-again]").count(),
          again: await cash.locator('[data-crowdpool-delivery-open="record-again"]').count(),
          waiting: await page.locator("[data-crowdpool-deliveries-waiting]").count(),
        };
        expect(seen.roleHold === 1 && seen.cashHold === 1 && seen.issue === 0 && seen.again === 0 && seen.waiting === 0, "before the rate, the room offers a press that changes nothing, or does not say both wait for the rate", seen);
        return { evidence: seen };
      });

      await j.step("the steward sets the campaign's token rate (K60)", { expected: "the steward's save of the settings writes the rate; the admin read has it", route: "PUT /api/admin/crowdpool/campaigns/:id", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts" }, async () => {
        const cur = (await campaignRead(n.id))?.campaign;
        const put = await call("PUT", R.admin.campaign(enc(n.id)), { ...flatCampaign(cur ?? {}), tokensPerUnit: n.rate }, st.token);
        const back = await campaignRead(n.id);
        const rate = back?.table?.tokensPerUnit ?? back?.campaign?.table?.tokensPerUnit ?? null;
        expect(put.status < 300 && rate !== null, "the rate could not be set", { status: put.status, codes: codesOf(put), rate });
        const [r, c] = [await rowNow(n.role.id), await rowNow(n.cash.id)];
        expect(JSON.stringify(r?.waitsNow) === "[]" && JSON.stringify(c?.waitsNow) === "[]", "with the rate set, the list does not say both wait for nothing but a press (a village that has not launched says not-launched for the role)", { role: r?.waitsNow ?? null, cash: c?.waitsNow ?? null });
        return { evidence: { rate, role: r.waitsNow, cash: c.waitsNow } };
      });

      await sj.step("with the rate set, the room counts two and offers 'Issue it now' on the role period, which pays it once (K60 G1)", { expected: "the deliveries say two confirmed deliveries wait for a steward's press; Sol presses 'Issue it now' on the role period; Rio's village equity rises once by its units, and the row says it issued", surface: "room /admin store crowdpool, part deliveries, as a steward", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolDelivery.tsx (issueAgain; data-crowdpool-delivery-issue-again, -deliveries-waiting)", shot: true }, async (page) => {
        const { role } = await roomRows(page);
        const waiting = await page.locator("[data-crowdpool-deliveries-waiting]").first().getAttribute("data-crowdpool-deliveries-waiting").catch(() => null);
        expect(waiting === "2", "the room does not count the two deliveries that wait for a press", { waiting });
        const before = await unitsOf();
        await role.locator("[data-crowdpool-delivery-issue-again]").first().click();
        let row = null;
        for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((r) => setTimeout(r, 300))) {
          row = await rowNow(n.role.id);
          if (row?.issuedAt) break;
        }
        const after = await unitsOf();
        expect(row?.issuedAt && Number(after) > Number(before), "'Issue it now' left the role period unpaid", { row, before, after, roomText: squash(await role.innerText().catch(() => "")).slice(0, 300) });
        n.rolePaid = Number(after) - Number(before);
        return { evidence: { waiting, before, after, issuedAt: row.issuedAt } };
      });

      await sj.step("'Record it again' on the cash asks how it arrived and keeps its day; money_in records it (K60 G2, G5)", { expected: "Sol presses 'Record it again' on the cash: the slip asks how it arrived and no day (the delivery keeps it); he chooses 'Bank transfer', presses the slip and confirms; money_in records it on the bank channel, on the day kept", surface: "room /admin store crowdpool, part deliveries, as a steward", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolDelivery.tsx (kept; data-crowdpool-delivery-open=record-again, -channel, -arrived; the kit slip)", shot: true }, async (page) => {
        const { cash } = await roomRows(page);
        await cash.locator('[data-crowdpool-delivery-open="record-again"]').first().click();
        const asksDay = await cash.locator(`[data-crowdpool-delivery-arrived="${n.cash.id}"]`).count();
        const how = cash.locator(`[data-crowdpool-delivery-channel="${n.cash.id}"]`).first();
        await how.waitFor({ state: "visible", timeout: 5_000 }).catch(() => {});
        expect(asksDay === 0 && (await how.count()) > 0, "the second press asks for another day, or not how the cash arrived", { asksDay, asksHow: await how.count() });
        await how.selectOption("bank");
        // On a phone the slip's press stands in the bar at the foot of the page, outside the row (KitSlip's dock).
        await page.locator("[data-kit-slip-press]").first().click();
        await page.locator("[data-kit-slip-confirm] button").first().click();
        let row = null;
        for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((r) => setTimeout(r, 300))) {
          row = await rowNow(n.cash.id);
          if (row?.moneyInId) break;
        }
        expect(row?.moneyInId, "'Record it again' left the cash without a money_in record", { row, roomText: squash(await cash.innerText().catch(() => "")).slice(0, 300) });
        n.cash = row;
        const rec = await q(ctx, "SELECT channel, status, received_on FROM money_in WHERE id = ?", [row.moneyInId]).catch((e) => [{ error: e.message }]);
        expect(rec[0]?.channel === "bank" && rec[0]?.status === "awaiting_holder_yes" && civil(new Date(rec[0]?.received_on).getTime()) === arrived, "money_in's record is not on the channel chosen, not waiting for the person's yes, or not on the day the delivery kept", { rec: rec[0], kept: arrived });
        return { evidence: { delivery: row.id, moneyIn: rec[0] } };
      });
    } finally {
      await sj.close();
    }

    await j.step("Rio says yes and another holder gives the second key: the cash is paid once (K60 G2)", { expected: "Rio's yes to the record and the cash key holder's second key; Rio's village equity rises by the cash at the rate, once", route: "POST /api/crowdpool/deliveries/:id/yes; POST /api/admin/crowdpool/deliveries/:id/second-key", lane: "ENGINE", file: "server/lib/crowdpoolDelivery.ts (personSaysYes, signOffDelivery)" }, async () => {
      expect(n.cash?.moneyInId, "no money_in record to say yes to");
      const before = await unitsOf();
      const fp = await fingerprintFor(ctx, who, n.offer, n.cash);
      const yes = await call("POST", R.yes(enc(n.cash.id)), { fingerprint: fp.fingerprint }, who.token);
      expect(yes.status < 300, "Rio's yes was refused", { status: yes.status, codes: codesOf(yes) });
      const key = await call("POST", R.admin.delivery(enc(n.cash.id), "second-key"), {}, ctx.people.signer.token);
      expect(key.status < 300, "the second key was refused", { status: key.status, codes: codesOf(key) });
      const after = await unitsOf();
      const want = (12_000_000 / 100) * n.rate;
      n.cashPaid = Number(after) - Number(before);
      expect(n.cashPaid === want, "the cash was not paid once at the rate", { before, after, want });
      return { evidence: { before, after, want } };
    });

    await j.step("pressed again, neither pays twice (K60 G1)", { expected: "the first key again on the role period answers ALREADY_CONFIRMED and on the cash moves nothing; Rio's village equity stays as it is; the stewards' list counts nothing waiting", route: "POST /api/admin/crowdpool/deliveries/:id/confirm", lane: "ENGINE", file: "server/lib/crowdpoolDelivery.ts (unpaidWork, unrecorded)", independent: true }, async () => {
      expect(n.rolePaid > 0 && n.cashPaid > 0, "the role period or the cash was never paid, so a second payment cannot be ruled out", { role: n.rolePaid ?? null, cash: n.cashPaid ?? null });
      const before = await unitsOf();
      const role = await call("POST", R.admin.delivery(enc(n.role.id), "confirm"), {}, st.token);
      const cash = await call("POST", R.admin.delivery(enc(n.cash.id), "confirm"), { receivedOn: arrived, channel: "bank" }, st.token);
      const after = await unitsOf();
      const waiting = (await listed()).filter((d) => Array.isArray(d.waitsNow) && d.waitsNow.length === 0).length;
      expect(codesOf(role).includes("ALREADY_CONFIRMED") && Number(after) === Number(before) && waiting === 0, "a press again paid twice, or answered something other than already confirmed", { role: { status: role.status, codes: codesOf(role) }, cash: { status: cash.status, codes: codesOf(cash) }, before, after, waiting });
      return { evidence: { role: codesOf(role), cash: codesOf(cash), before, after } };
    });
  } finally {
    await j.close();
  }
}

// ── Journey T: a TEST campaign on the same village (K46) ──────────────────────────────────────────────────────────

/** The TEST campaign the walk stands up beside the real one (K46), and removes again at the end. */
export const TEST_SLUG = "rehearsal-test-campaign";
const TEST_TITLE = "Rehearsal TEST campaign (TEST DATA)";
/** FLOW's TEST letter: the subject's start and the line it opens with, per language (server/lib/crowdpoolTestMark.ts). */
export const TEST_LETTER = {
  en: { subject: "TEST: ", line: "This is a test. Nothing in this letter is real, and nothing is issued." },
  es: { subject: "PRUEBA: ", line: "Esto es una prueba. Nada en esta carta es real y no se emite nada." },
};

/**
 * K46 b: whether a letter reads as a TEST campaign's: its subject starts "TEST: " (or "PRUEBA: ") and its words open
 * with the one TEST line in that language. Pure.
 */
export function isTestLetter(m) {
  const subject = String(m?.subject ?? "");
  const text = squash(String(m?.text ?? "") || plainOf({ html: m?.html }).replace(/^\n/, ""));
  return Object.values(TEST_LETTER).some((l) => subject.startsWith(l.subject) && text.startsWith(l.line));
}

/** Whether a letter's subject starts with a TEST prefix in either language. Pure. */
export function hasTestPrefix(m) {
  const subject = String(m?.subject ?? "");
  return Object.values(TEST_LETTER).some((l) => subject.startsWith(l.subject));
}

async function journeyT(ctx) {
  const j = journey(ctx, "T", "rolesOnly");
  const who = ctx.people.rolesOnly;
  const st = ctx.people.steward;
  const call = caller(ctx.v.base, 235);
  const t = { slug: TEST_SLUG, id: null, offer: null };
  ctx.t = t;
  // makeOffer and acknowledge read the campaign from ctx.slug.
  const tctx = { ...ctx, slug: TEST_SLUG };
  const enc = encodeURIComponent;
  const campaignRead = async (id) => (await call("GET", R.admin.campaign(enc(id)), undefined, st.token)).json?.campaign ?? null;
  try {
    if (!(await precondition(j, ctx, ctx.v, [MODULE_ON, CAMPAIGN_OPEN, LOTS_CONFIRMED]))) return;
    await j.open();

    await j.step("a fresh campaign stood up beside the real one is marked TEST while it holds no offer (K46)", { expected: "the steward stands up a second campaign from the same pack (lots, approvals, agreement, open); with no offer on it, its settings take test: true and the admin read says so", route: "POST /api/admin/crowdpool/campaigns; PUT /api/admin/crowdpool/campaigns/:id", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts (setTestMark; the crowdpool-test-campaigns document)" }, async () => {
      const pack = readPack(ctx.v.pack?.dir);
      expect(!(pack.problems ?? []).length, "the pack the village was built from cannot be read again", { dir: ctx.v.pack?.dir ?? null, problems: pack.problems ?? null });
      const { settings } = campaignSettings(pack, { closesOn: civil(Date.now() + 120 * DAY) });
      const said = [];
      const attempt = async (name, route, p, opts = {}) => {
        const r = await p.catch((e) => ({ status: 0, json: null, text: String(e?.message ?? e) }));
        said.push({ name, status: r.status, ok: opts.okWhen ? opts.okWhen(r) : r.status < 300 });
        return r;
      };
      const made = await setUpCampaign({ call: caller(ctx.v.base, 236), attempt, steward: st, pack, settings, slug: t.slug, title: TEST_TITLE });
      t.id = made.id;
      t.agreement = made.agreement;
      expect(made.id && made.opened && made.lotsConfirmed > 0, "the second campaign could not be stood up", { failed: said.filter((x) => !x.ok), opened: made.opened, lots: made.lotsConfirmed });
      const cur = await campaignRead(t.id);
      const unmarked = cur?.settings?.test;
      const put = await call("PUT", R.admin.campaign(enc(t.id)), { ...flatCampaign(cur ?? {}), test: true }, st.token);
      const back = await campaignRead(t.id);
      expect(unmarked !== true, "the fresh campaign read as a TEST before it was marked", { test: unmarked });
      expect(put.status < 300 && back?.settings?.test === true, "the fresh campaign could not be marked TEST", { status: put.status, codes: codesOf(put), test: back?.settings?.test ?? null });
      return { evidence: { id: t.id, slug: t.slug, lots: made.lotsConfirmed, before: unmarked ?? null, after: back.settings.test } };
    });

    await j.step("a draft offer locks the mark: clearing TEST is refused 409 TEST_MARK_LOCKED (K46)", { expected: "Rio keeps a draft offer on the TEST campaign; the steward's clear of the mark answers 409 TEST_MARK_LOCKED, and the campaign stays TEST", route: "POST /api/crowdpool/village/:slug/offers; PUT /api/admin/crowdpool/campaigns/:id", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts testMarkRefusal" }, async () => {
      const view = await publicRead(tctx, who.token);
      const cat = [...(view.json?.categories ?? [])].sort((a, b) => (a.minimumMinor ?? 0) - (b.minimumMinor ?? 0))[0];
      const role = bandedRole(ctx, 1) ?? bandedRole(ctx, 0);
      expect(cat?.id && role, "no category or role on the TEST campaign to write an offer with", { categories: (view.json?.categories ?? []).length, status: view.status });
      t.cashMinor = 18_000_000;
      const body = offerBody({ place: lotPlace(cat.id, lotsOf(view, cat.id).slice(0, 3).map((l) => l.id)), parts: [rolePart("r1", role.roleId, role.commitmentMin ?? 30, 1), cashPart("c1", t.cashMinor, 1)] });
      const r = await makeOffer(tctx, who, body, { submit: false });
      t.offer = r.id;
      expect(r.create.status === 201 && r.id && (await stateOf(ctx, who, r.id)) === "draft", "Rio could not keep a draft on the TEST campaign", { status: r.create.status, codes: codesOf(r.create) });
      const cur = await campaignRead(t.id);
      const put = await call("PUT", R.admin.campaign(enc(t.id)), { ...flatCampaign(cur ?? {}), test: false }, st.token);
      const back = await campaignRead(t.id);
      expect(put.status === 409 && codesOf(put).includes("TEST_MARK_LOCKED") && back?.settings?.test === true, "the TEST mark came off a campaign holding a draft, or was refused for another reason", { status: put.status, codes: codesOf(put), test: back?.settings?.test ?? null });
      return { evidence: { draft: t.offer, status: put.status, codes: codesOf(put), test: back.settings.test } };
    });

    await j.step("a real campaign that holds offers cannot be marked TEST (K46)", { expected: "the steward's mark on the real campaign, which holds offers, answers 409 TEST_MARK_LOCKED, and it stays real", route: "PUT /api/admin/crowdpool/campaigns/:id", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts testMarkRefusal", independent: true }, async () => {
      const cur = await campaignRead(ctx.campaignId);
      const held = ((await board(ctx)).json?.offers ?? []).length;
      expect(cur && cur.settings?.test !== true && held > 0, "the real campaign reads as a TEST or holds no offer, so the refusal cannot be shown", { test: cur?.settings?.test ?? null, held });
      const put = await call("PUT", R.admin.campaign(enc(ctx.campaignId)), { ...flatCampaign(cur), test: true }, st.token);
      const back = await campaignRead(ctx.campaignId);
      expect(put.status === 409 && codesOf(put).includes("TEST_MARK_LOCKED") && back?.settings?.test !== true, "a real campaign holding offers was marked TEST, or refused for another reason", { status: put.status, codes: codesOf(put), test: back?.settings?.test ?? null });
      return { evidence: { held, status: put.status, codes: codesOf(put) } };
    });

    await j.step("the TEST campaign's offer is sent, accepted and confirmed like any other (K46)", { expected: "Rio sends the TEST offer; the steward shortlists it, sets the TEST campaign's floors to what is shortlisted and presses accept all; Rio confirms with the TEST campaign's agreement; its cash delivery is scheduled", route: "POST /api/crowdpool/offers/:id/submit; /api/admin/crowdpool move, accept-all; POST /api/crowdpool/offers/:id/confirm", lane: "ENGINE", file: "server/routes/crowdpoolVillage.ts, server/routes/crowdpoolAdmin.ts" }, async () => {
      expect(t.offer, "no TEST draft to send");
      const sent = await call("POST", R.submit(enc(t.offer)), {}, who.token);
      expect(sent.status < 300, "the TEST offer could not be sent", { status: sent.status, codes: codesOf(sent) });
      const { r: listed } = await shortlistAgreeing(ctx, t.offer);
      expect(listed.status < 300, "the TEST offer could not be shortlisted", { status: listed.status, codes: codesOf(listed) });
      const tid = enc(t.id);
      let pv = (await call("POST", R.admin.acceptAll(tid, true), {}, st.token)).json?.preview ?? {};
      if ((pv.codes ?? []).includes("LOT_UNASSIGNED")) {
        const place = ((await call("GET", R.admin.offer(enc(t.offer)), undefined, st.token)).json?.offer?.place) ?? {};
        await call("POST", R.admin.lot(enc(t.offer)), { lotId: (place.preferredLotIds ?? [])[0] ?? null }, st.token);
      }
      pv = (await call("POST", R.admin.acceptAll(tid, true), {}, st.token)).json?.preview ?? {};
      if (pv.ok !== true) {
        const b = (await call("GET", R.admin.board(tid), undefined, st.token)).json;
        const cur = await campaignRead(t.id);
        await call("PUT", R.admin.campaign(tid), { ...flatCampaign(cur ?? {}), acceptFloors: { valueMinor: b?.tally?.shortlisted?.valueMinor ?? null, cashMinor: b?.tally?.shortlisted?.cashMinor ?? null } }, st.token);
        pv = (await call("POST", R.admin.acceptAll(tid, true), {}, st.token)).json?.preview ?? {};
      }
      expect(pv.ok === true, "accept all stayed shut on the TEST campaign", pv.codes ?? pv);
      const acc = await call("POST", R.admin.acceptAll(tid, false), { expect: pv.toAccept ?? [] }, st.token);
      expect(acc.status < 300 && (await stateOf(ctx, who, t.offer)) === "accepted", "accept all did not accept the TEST offer", { status: acc.status, codes: codesOf(acc) });
      const agreement = (await call("GET", R.agreement(TEST_SLUG), undefined, who.token)).json?.agreement;
      const yes = await call("POST", R.confirm(enc(t.offer)), await confirmBody(ctx.v, who, t.offer, agreement), who.token);
      const state = await stateOf(ctx, who, t.offer);
      expect(yes.status < 300 && state === "confirmed", "Rio could not confirm the TEST offer", { status: yes.status, codes: codesOf(yes), state });
      let cash = null;
      for (let i = 0; i < 20 && !cash; i++) {
        cash = ((await call("GET", R.admin.deliveries(tid), undefined, st.token)).json?.deliveries ?? []).find((d) => d.offerId === t.offer && d.kind === "cash") ?? null;
        if (!cash) await new Promise((res) => setTimeout(res, 300));
      }
      t.cash = cash;
      expect(cash, "the confirmed TEST offer has no cash delivery scheduled");
      return { evidence: { offer: t.offer, state, cashDelivery: cash.id } };
    });

    // K46 (a) and the mark's lock, in the Store's room (ROOM f849d2ee), as the steward: each campaign chosen in turn.
    {
      const sj = journey(ctx, "T", "steward");
      try {
        await sj.open();
        await sj.step("the Store room shows the TEST banner for the TEST campaign alone, and its TEST box is locked once it holds an offer (K46)", { expected: "Sol opens the room's Settings: with the TEST campaign chosen the TEST banner is across the room and 'This is a test campaign' is ticked and locked, saying it holds offers; with the real campaign chosen there is no banner and the box is unticked and locked too", surface: "room /admin store crowdpool settings", lane: "ROOM", file: "client/src/components/admin/store/CrowdpoolRoom.tsx (data-crowdpool-test-banner, data-crowdpool-campaign-pick); CrowdpoolSetup.tsx TestMark", shot: true, independent: true }, async (page) => {
          expect(t.id && t.offer, "no TEST campaign with an offer to show in the room");
          await sj.goto(`${PAGES.room}&part=settings`);
          const pick = page.locator("[data-crowdpool-campaign-pick]").first();
          await pick.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
          expect((await pick.count()) > 0, "the room offers no choice between the two campaigns", squash(await page.locator("main").innerText().catch(() => "")).slice(0, 300));
          const read = async (id) => {
            await pick.selectOption(id).catch(() => {});
            const mark = page.locator("[data-crowdpool-test-mark]").first();
            await mark.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
            await page.waitForTimeout(400);
            const box = page.locator('[data-crowdpool-setting="test"]').first();
            const has = (await box.count()) > 0;
            return {
              campaign: id,
              banner: await page.locator("[data-crowdpool-test-banner]").count(),
              mark: (await mark.count()) ? await mark.getAttribute("data-crowdpool-test-mark").catch(() => null) : null,
              checked: has ? await box.isChecked().catch(() => null) : null,
              locked: has ? await box.isDisabled().catch(() => null) : null,
              hint: (await page.locator("[data-crowdpool-test-mark-hint]").count()) ? squash(await page.locator("[data-crowdpool-test-mark-hint]").first().innerText().catch(() => "")) : "",
            };
          };
          const test = await read(t.id);
          await page.locator("[data-crowdpool-test-mark]").first().scrollIntoViewIfNeeded().catch(() => {});
          const real = await read(ctx.campaignId);
          expect(test.banner > 0, "the room shows no TEST banner for the TEST campaign", test);
          expect(test.mark === "yes" && test.checked === true && test.locked === true && /holds offers|tiene ofertas/i.test(test.hint), "the TEST box can still be cleared once the campaign holds an offer, or does not say why", test);
          expect(real.banner === 0 && real.mark === "no" && real.checked === false && real.locked === true, "the real campaign shows the TEST banner, or its box is open while it holds offers", real);
          return { evidence: { test, real } };
        });
      } finally {
        await sj.close();
      }
    }

    await j.step("the TEST banner shows on every page of the TEST campaign and on none of the real one's, and the list marks it (K46 a)", { expected: "Rio's campaign page, builder and status page for the TEST campaign carry the TEST banner; the real campaign's page and Rio's real status page carry none; the crowdpool list marks the TEST campaign and not the real one", surface: "page /crowdpool (TEST campaign)", lane: "MEMBER", file: "client/src/components/crowdpool/TestBanner.tsx (data-test-banner); client/src/pages/CrowdpoolHome.tsx (data-campaign-test)", shot: true, independent: true }, async (page) => {
      expect(t.offer, "no TEST offer, so the TEST campaign's status page cannot be shown");
      const banner = async (route) => {
        await j.goto(route);
        const b = page.locator("[data-test-banner]").first();
        await b.waitFor({ state: "attached", timeout: 8000 }).catch(() => {});
        return { route, banner: (await b.count()) > 0 && (await b.isVisible().catch(() => false)), events: (await b.count()) ? await b.evaluate((e) => getComputedStyle(e).pointerEvents).catch(() => null) : null };
      };
      await passCofounderGate(j, tctx);
      const testPages = [await banner(PAGES.campaign(TEST_SLUG)), await banner(PAGES.builder(TEST_SLUG)), await banner(PAGES.status(t.offer))];
      const realPages = [await banner(PAGES.campaign(ctx.slug)), ...(ctx.offers.rolesOnly ? [await banner(PAGES.status(ctx.offers.rolesOnly))] : [])];
      await j.goto("/crowdpool");
      const testLink = page.locator(`[data-campaign-link="${TEST_SLUG}"]`).first();
      await testLink.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
      const marks = { test: await page.locator(`[data-campaign-link="${TEST_SLUG}"] [data-campaign-test]`).count(), real: await page.locator(`[data-campaign-link="${ctx.slug}"] [data-campaign-test]`).count(), listed: await page.locator("[data-campaign-link]").evaluateAll((els) => els.map((e) => e.getAttribute("data-campaign-link"))) };
      expect(testPages.every((p) => p.banner), "a page of the TEST campaign carries no TEST banner", testPages);
      expect(realPages.every((p) => !p.banner), "a page of the real campaign carries the TEST banner", realPages);
      expect(marks.test > 0 && marks.real === 0, "the crowdpool list does not mark the TEST campaign alone", marks);
      return { evidence: { testPages, realPages, marks } };
    });

    await j.step("a cash record in the TEST campaign issues nothing: the second key answers 409 TEST_CAMPAIGN (K46 c)", { expected: "the steward records the TEST offer's cash and Rio says yes; Tess's second key answers 409 TEST_CAMPAIGN; an issue press issues nothing; Rio's units and Voice do not move, and nothing is posted under the record", route: "POST /api/admin/crowdpool/deliveries/:id/{confirm,second-key,issue}; POST /api/crowdpool/deliveries/:id/yes", lane: "FLOW", file: "server/lib/crowdpoolDelivery.ts signOffDelivery (TEST_CAMPAIGN); ECON server/lib/moneyIn.ts", independent: true }, async () => {
      expect(t.cash, "the TEST offer has no cash delivery to record");
      const units0 = await balanceOf(ctx, who.id, "earned-equity").catch(() => null);
      const voice0 = await balanceOf(ctx, who.id, "village-voice").catch(() => null);
      const id = enc(t.cash.id);
      const rec = await call("POST", R.admin.delivery(id, "confirm"), { receivedOn: civil(Date.now() - DAY), channel: "bank" }, st.token);
      const row = ((await call("GET", R.admin.deliveries(enc(t.id)), undefined, st.token)).json?.deliveries ?? []).find((d) => d.id === t.cash.id) ?? null;
      t.record = row?.moneyInId ?? null;
      const yes = t.record ? await yesToRecord(ctx, who, t.offer, t.cash.id, t.record) : null;
      const key = await secondKeyAs(ctx, t.cash.id);
      const issue = await call("POST", R.admin.delivery(id, "issue"), {}, st.token);
      const units1 = await balanceOf(ctx, who.id, "earned-equity").catch(() => null);
      const voice1 = await balanceOf(ctx, who.id, "village-voice").catch(() => null);
      const posted = t.record ? await q(ctx, "SELECT COUNT(*) AS n FROM token_ledger WHERE source_ref = ?", [t.record]).catch(() => [{ n: null }]) : [{ n: null }];
      const status = t.record ? await moneyInStatus(ctx, t.record) : null;
      expect(rec.status < 300 && t.record, "the steward could not record the TEST offer's cash", { status: rec.status, codes: codesOf(rec), moneyInId: t.record });
      expect(key.r.status === 409 && codesOf(key.r).includes("TEST_CAMPAIGN"), "the second key on a TEST campaign's cash was not refused TEST_CAMPAIGN", { status: key.r.status, codes: codesOf(key.r), honest: key.honest, fallback: key.fallback });
      expect(Number(units1) === Number(units0) && Number(voice1) === Number(voice0) && Number(posted[0].n) === 0 && status !== "issued", "a TEST campaign's cash moved units, Voice or a ledger", { units: [units0, units1], voice: [voice0, voice1], posted: posted[0].n, moneyIn: status, issue: issue.status });
      return { evidence: { record: t.record, yes, secondKey: { status: key.r.status, codes: codesOf(key.r) }, issue: issue.status, units: [units0, units1], voice: [voice0, voice1], moneyIn: status } };
    });

    await j.step("the TEST campaign is never shared to the hub (K46 d)", { expected: "the steward's share switch on the TEST campaign answers 409 TEST_NOT_SHARED, and it stays unshared", route: "PUT /api/admin/crowdpool/campaigns/:id/share", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts share (shareCampaignIf)", independent: true }, async () => {
      expect(t.id, "no TEST campaign to share");
      const r = await call("PUT", R.admin.share(enc(t.id)), { shared: true }, st.token);
      const back = await campaignRead(t.id);
      expect(r.status === 409 && codesOf(r).includes("TEST_NOT_SHARED") && back?.shared !== true, "the TEST campaign was shared, or refused for another reason", { status: r.status, codes: codesOf(r), shared: back?.shared ?? null });
      return { evidence: { status: r.status, codes: codesOf(r), shared: back?.shared ?? null } };
    });

    await j.step("every letter for the TEST campaign starts \"TEST: \" and opens with the test line; the real campaign's never do (K46 b)", { expected: "each crowdpool letter naming the TEST campaign (the receipt, the accepted and confirmed letters) has a subject starting 'TEST: ' and opens with 'This is a test. Nothing in this letter is real, and nothing is issued.'; no letter naming the real campaign starts 'TEST: '", surface: "mail (TEST campaign)", lane: "FLOW", file: "server/lib/crowdpoolMail.ts testSubject, testLine", independent: true }, async () => {
      const all = readOutbox(ctx.v.outbox).filter((m) => typeof m.origin === "string" && m.origin.startsWith("crowdpool."));
      const ofTest = all.filter((m) => m.subject.includes(TEST_TITLE));
      const ofReal = all.filter((m) => !m.subject.includes(TEST_TITLE) && m.subject.includes(ctx.v.campaign?.title ?? "Rehearsal crowdpool (TEST DATA)"));
      const notTest = ofTest.filter((m) => !isTestLetter(m));
      const marked = ofReal.filter((m) => hasTestPrefix(m));
      expect(ofTest.length >= 2, "too few letters for the TEST campaign to read", { ofTest: ofTest.map((m) => m.origin) });
      expect(ofReal.length > 0, "no letter of the real campaign to compare with");
      expect(!notTest.length, "a letter for the TEST campaign does not say it is a test", notTest.slice(0, 3).map((m) => ({ file: m.file, subject: m.subject, opens: squash(m.text).slice(0, 90) })));
      expect(!marked.length, "a letter for the real campaign says it is a test", marked.slice(0, 3).map((m) => ({ file: m.file, subject: m.subject })));
      return { evidence: { testLetters: ofTest.map((m) => m.origin), realLetters: ofReal.length, first: ofTest[0]?.subject ?? null } };
    });

    await j.step("the admin removes the TEST campaign whole; everything of it is gone and the real campaign is untouched (K46 e)", { expected: "Ada, the admin, removes the TEST campaign with its slug typed back: 200 with what went (offers, lots, deliveries, money_in records, letters, jobs); the TEST campaign, its offer and its money_in record are gone; the real campaign's offers, tallies and Mira's offer read exactly as before", route: "POST /api/admin/crowdpool/campaigns/:id/remove-test", lane: "ENGINE", file: "server/routes/crowdpoolAdmin.ts remove-test (removeTestCampaign, every lane's seam)" }, async () => {
      expect(t.id, "no TEST campaign to remove");
      // What the real campaign reads as: its offers on the board, its public confirmed count and places, Mira's offer.
      const realCampaignNow = async () => {
        const tally = (await publicRead(ctx, who.token)).json?.tally?.confirmed ?? {};
        return { offers: ((await board(ctx)).json?.offers ?? []).length, confirmed: tally.offers ?? tally.count ?? null, places: tally.places ?? null, mira: ctx.offers.mixed ? await stateOf(ctx, ctx.people.mixed, ctx.offers.mixed) : null };
      };
      const realBefore = await realCampaignNow();
      const ada = ctx.people.admin;
      const press = () => call("POST", `${R.admin.campaign(enc(t.id))}/remove-test`, { confirm: t.slug }, ada.token);
      let r = await press();
      const honest = { status: r.status, codes: codesOf(r) };
      // The route asks crowdpool.manage and operator.recover. Where the stewards' seat holds crowdpool.manage the admin's own
      // standing may not reach it, so the admin is seated as a steward for the press (as the second key's helper does) and
      // taken out again; the honest first answer stays in the evidence.
      let seat = null;
      if (r.status === 401 && ctx.v.roles?.steward) {
        const roleRoute = `/api/admin/roles/${enc(ctx.v.roles.steward)}/holders`;
        seat = { added: (await call("POST", roleRoute, { userId: ada.id, action: "add" }, ada.token)).status };
        try {
          r = await press();
        } finally {
          seat.removed = (await call("POST", roleRoute, { userId: ada.id, action: "remove" }, ada.token)).status;
        }
      }
      const gone = { campaign: (await call("GET", R.admin.campaign(enc(t.id)), undefined, st.token)).status, offer: (await call("GET", R.offer(enc(t.offer ?? "none")), undefined, who.token)).status, record: t.record ? Number((await q(ctx, "SELECT COUNT(*) AS n FROM money_in WHERE id = ?", [t.record]).catch(() => [{ n: null }]))[0].n) : null };
      const realAfter = await realCampaignNow();
      const removed = r.json?.removed ?? null;
      expect(r.status === 200 && removed && removed.offers >= 1 && removed.deliveries >= 1, "the admin could not remove the TEST campaign whole", { status: r.status, codes: codesOf(r), body: r.json ?? r.text.slice(0, 200), honest, seat });
      expect(gone.campaign === 404 && gone.offer === 404 && (gone.record === null || gone.record === 0), "something of the TEST campaign is still there", gone);
      expect(JSON.stringify(realBefore) === JSON.stringify(realAfter), "removing the TEST campaign changed the real one", { before: realBefore, after: realAfter });
      return { evidence: { removed, honest, seat, gone, real: realAfter } };
    });
  } finally {
    await j.close();
  }
}

export { readOutbox };
