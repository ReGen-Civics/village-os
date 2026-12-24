/**
 * PICTURES of the team's page for one proposal (proof only, never merged): the real server, the steward's own sign-in and the
 * real Spanish, with one invented application put in front of them by the browser. Nothing is written: every press on it is
 * answered here.
 */
import fs from "node:fs";
import path from "node:path";
import { isLoopbackUrl } from "../guard.mjs";
import { answersFrom, ONBOARDING_WORDS as O, TO_CIRCLE_WORDS, TALK_FIRST_WORDS, trackOf, DECIDE_WORDS as D, DOOR, consentOf, decisionWords, notInvitedWords, declinedWords, shortDay } from "./fxlib2.mjs";

const ID = "op-0123456789abcdef0123";
const NOW = new Date(), TZ = "America/Costa_Rica";
const owner = { roleId: "people", roleName: "People Steward", userId: null, userName: "Nia", isDefault: true };
const REFS = [
  { id: 1, position: 1, name: "Marisol Test", contact: "marisol@example.test", how: "We ran a school kitchen together.", ally: "Knows every farm on the ridge.", owner, notes: "Calm, exact with stores, and people stay late to cook with her.", notesOn: "2026-12-21", followedUp: true, mine: false },
  { id: 2, position: 2, name: "Tomás Test", contact: "tomas@example.test", how: "She fed our building crew.", ally: "", owner, notes: null, notesOn: null, followedUp: false, mine: false },
];
const row = (key, label, suggested, current, choice, state, changed) => ({ key, label, suggested, current, theirs: { choice, note: choice === "talk" ? "I would like to understand how the share is worked out." : "" }, state, changed });
const FULL = [{ name: "Village Cook", seats: 1, taken: 1 }];
/** Everything that can be left before accepting, as the server names it and in its own English. */
const LEFT = { skipped: ["conversations", "anchor_circle"], skippedWords: [D.skips.conversations, D.skips.anchor_circle], conversations: [{ roleId: "cook-lead", role: "Kitchen Steward", unheld: false, words: D.conversationMissing("Kitchen Steward") }, { roleId: "welcome", role: "Welcome Steward", unheld: true, words: D.conversationUnheld("Welcome Steward") }], seatsFull: FULL, seatsWords: D.seatsFull(FULL) };
/** `folds`: further on, with two references, one followed up, and the first conversation written up, so every fold has something in it. */
function village({ at = "review", full = true, talks = true, folds = false, settle = false, decides = true } = {}) {
  const v = { at, invitedAt: null };
  const track = (lang) => trackOf({ decided: v.at === "adopted" ? "adopted" : v.at === "not_invited" || v.at === "declined" ? "declined" : null, reviewStage: v.at === "review" ? "review" : v.at === "not_invited" ? "not_invited" : "invited", firstReplied: false, shortlist: folds ? "yes" : null, refsAsked: folds, refsGiven: folds, references: folds ? [{ followedUp: true }, { followedUp: false }] : [], interviews: folds ? [{ state: "scored", final: false, role: "Kitchen Steward", booked: true }, { state: "open", final: false, role: "Welcome Steward", booked: false }] : !talks ? [] : [{ state: v.at === "invited" ? "open" : "waiting", final: false, role: "Kitchen Steward", booked: false }, { state: "waiting", final: false, role: "Welcome Steward", booked: false }], sentToCircle: v.at === "with_circle", finalExpected: false, jumpedTo: null }, { welcome: "Welcome Steward", followup: null, finalCall: null, anchorCircle: "Anchor Circle", placing: `Welcome Steward ${lang === "es" ? "o" : "or"} Steward Circle` }, lang);
  const open = () => v.at === "review" || v.at === "invited" || v.at === "with_circle"; const words = { with_circle: TO_CIRCLE_WORDS.status, review: D.review.inReview, invited: D.review.invited, adopted: decisionWords("power", NOW, TZ, "Steward Circle"), not_invited: notInvitedWords(shortDay(NOW, TZ)), declined: declinedWords(shortDay(NOW, TZ)) };
  v.proposal = () => ({
    id: ID, href: `/open-proposals/${ID}`, status: v.at === "adopted" ? "adopted" : open() ? "confirmed" : "declined", statusWords: words[v.at], stands: { with_circle: "with_circle", review: "in_review", invited: "invited", adopted: "accepted", not_invited: "not_invited", declined: "declined" }[v.at], decidedBy: v.at === "adopted" ? "Steward Circle" : null, proposer: "Lucía", season: { id: "s1", name: "Season of Roots", startsOn: "2027-01-08" },
    roles: [{ id: "cook", name: "Village Cook", circle: "Kitchen Circle", note: "I have cooked for sixty with one pan.", commitmentPct: 60 }], card: null, membership: { aligned: true }, pieceSuggestions: null, commitment: null, contractPrice: null,
    why: "I grew up in a kitchen that fed a whole street. I want to cook where people eat together every day.", aim: "One shared meal a day, from what the land gives, by the end of the season.",
    confirmedOn: "2026-12-20", decidedOn: open() ? null : "2026-12-23", decided: v.at === "adopted" ? words.adopted : null, consent: consentOf("open", { closesOn: "2026-12-26", words: "The circle is asked to consent or object by 26 December 2026.", you: { asked: v.at === "invited", answer: null, mayAnswer: v.at === "invited" } }), door: { because: DOOR.aRoleHolds, words: D.door[DOOR.aRoleHolds] },
    invitation: v.at === "adopted" ? { state: "open", sentAt: new Date().toISOString(), emailed: true, askedAt: null } : null, attached: null, faces: { photo: null, socials: [] }, voice: null, writtenIn: "en", aboutYou: null, founding: { knowUs: ["Join a community call"], rampUp: true },
    offer: { revision: 1, rows: [row("allowance", "Allowance", "A small allowance for tools each moon, agreed ahead of time.", "A tools allowance each moon that covers knives and pans, agreed ahead of time.", "talk", "waiting", true), row("bonus", "Bonus", "A share of the moon's value when its goals are met.", "A share of the moon's value when its goals are met.", "talk", "talk", false), row("ending", "Ending", "Either of us can end it with one moon's notice.", "Either of us can end it with one moon's notice and a handover note.", "accept", "accept", true)], theirCommitment: 60, roleCommitment: 100, ourCommitment: 60, history: [{ n: 1, at: "2026-12-22T15:00:00.000Z", by: "Wren", changes: [{ key: "allowance", label: "Allowance", from: "A small allowance for tools each moon.", to: "A tools allowance each moon that covers knives and pans." }] }], openTalks: ["Allowance", "Bonus"] },
    beforeAdopt: v.at === "invited" && decides ? { ...(settle ? LEFT : { skipped: [], skippedWords: [], conversations: [], seatsFull: [], seatsWords: null }), overLimit: full ? { ask: "", roles: [{ roleId: "cook", name: "Village Cook", used: 100, adding: 60, target: 100, words: "" }] } : null } : null, letterLanguage: "es",
    review: { stage: v.at === "review" ? "review" : v.at === "not_invited" ? "not_invited" : "invited", conversations: !talks ? [] : [{ roleId: "cook-lead", role: "Kitchen Steward", holders: ["Ana"], minutes: 60, booking: true }, { roleId: "welcome", role: "Welcome Steward", holders: ["Marco"], minutes: 30, booking: false }, { roleId: "source", role: "Source Steward", holders: ["Wren"], minutes: 30, booking: true, final: true }] },
    you: { mayEditTerms: decides && open(), holdsThePower: decides, own: false, mayAdopt: decides && open(), mayDecline: decides && v.at === "invited", mayReview: decides && v.at === "review", mayReissue: decides && v.at === "adopted", readsTeamNotes: true },
  });
  v.walk = (lang) => ({ walkthrough: { track: track(lang), shortlist: null, references: { asked: folds, given: folds, list: folds ? REFS : [], total: folds ? 2 : 0, mayAssign: false }, roles: [], members: open() ? [{ id: "u2", name: "Ana" }, { id: "u3", name: "Marco" }] : [], scorecards: v.cards().scorecards, roleNames: { followup: null, finalCall: "Source Steward", anchorCircle: "Anchor Circle" }, guide: { items: [{ key: "q:1", kind: "quality", text: "Calm hands in a rush" }, { key: "q:2", kind: "quality", text: "In it for the long run" }], notes: v.at === "review" ? [] : [{ key: "q:1", by: "Ana", note: "Steady at the stove, and kind to the person washing up.", mine: false }] }, conversations: [], reflections: [], proposalVersions: [], proposalEdits: [], changedSinceRead: [], waiting: v.at === "review" ? ["review"] : v.at === "invited" && !folds ? (decides ? ["score", "shortlist"] : ["score"]) : [], yourSteps: v.at === "review" ? ["review"] : v.at === "invited" ? (decides ? ["score", "shortlist"] : ["score"]) : [], scoreRole: v.at === "invited" ? "Kitchen Steward" : null, you: { mayShortlist: decides && v.at === "invited", mayAskReferences: false, mayAddFinal: false, isFinalCall: false, holdsPower: decides, mayStartNow: decides && v.at !== "not_invited" && v.at !== "declined" } }, mail: "ready" });
  v.cards = () => ({ words: null, scorecards: { criteria: [{ id: "c1", text: "Feeds a crowd calmly" }, { id: "c2", text: "Plans a week from what is ripe" }], mayRead: folds, mayScore: v.at === "invited" && !folds ? { interviewId: 7, position: 1, minutes: 60 } : null, interviews: [folds ? { position: 1, roleName: "Kitchen Steward", minutes: 60, final: false, state: "scored", entries: [{ criterionId: "c1", level: "strong", evidence: "Fed eighty at the harvest with two helpers." }, { criterionId: "c2", level: "solid", evidence: "Plans by what the garden sends." }], gut: { answer: "yes", note: "I would eat here every day." } } : { position: 1, roleName: "Kitchen Steward", minutes: 60, final: false, state: v.at === "invited" ? "open" : "waiting", entries: null }, { position: 2, roleName: "Welcome Steward", minutes: 30, final: false, state: "waiting", entries: null }] } });
  v.press = (act) => {
    const went = (stage, ...said) => ({ success: true, emailed: true, ...(stage ? { stage } : {}), ...answered(...said) });
    if (act === "invite") { v.at = talks ? "invited" : "with_circle"; return talks ? went("invited", { says: "review.invitedEmailed" }) : went("agreement", { says: "toCircle.emailed" }); }
    if (act === "adopt") { v.at = "adopted"; return went(null, { says: "adoptedEmailed", days: 14 }, { says: "inviteStartsOn", day: "2027-01-11" }); }
    if (act === "invitation") return went(null, { says: "reissued", days: 14 }, { says: "reissuedEmailed" });
    if (act === "not-invited") { v.at = "not_invited"; return went(null, { says: "review.notInvitedEmailed" }); }
    if (act === "decline") { v.at = "declined"; return went(null, { says: "declinedEmailed" }); }
    if (act === "shortlist") return { success: true, answer: "yes", ...panel({ says: "shortlisted" }) };
    return { success: true, message: "Saved." };
  };
  return v;
}
const SIZES = { 390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, 1440: { viewport: { width: 1440, height: 900 } } };
const said = [], texts = [];
const answered = answersFrom({ ...D, toCircle: TO_CIRCLE_WORDS, talkFirst: TALK_FIRST_WORDS }, (d) => d), panel = answersFrom(O);
const facts = () => {
  const el = (s) => document.querySelector(s); const y = (s) => { const e = el(s); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }; const t = (s) => el(s)?.textContent?.trim().slice(0, 120) ?? null; const box = (e) => { const r = e?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom)] : null; };
  const dock = el("[data-decide-dock]"); const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0; };
  const presses = [...document.querySelectorAll("main a, main button, [data-your-turn] a, [data-decide-dock] button")].filter((e, i, all) => all.indexOf(e) === i && shown(e)).map((e) => e.textContent.trim().slice(0, 60)).filter(Boolean);
  return { sideways: document.documentElement.scrollWidth - innerWidth, person: y("[data-person-header]"), words: y("#op-part-words"), walk: y("[data-walkthrough]"), decide: y("#op-decide-panel"), dock: dock?.dataset.decideDock, dockCard: box(dock?.firstElementChild?.firstElementChild), tabbar: box(el("[data-mobile-tabbar]")), stands: t("[data-person-stands]"), why: t("[data-person-why]"), steps: [...document.querySelectorAll("[data-walk-your-step]")].map((e) => e.textContent.trim().slice(0, 90)), pinned: !!el("[data-your-turn]"), gathered: t("[data-walk-gathered] summary"), order: t("[data-conversation-order] legend"), said: t("[data-decision-said]"), folds: [...document.querySelectorAll("[data-fold-heading]")].map((e) => e.textContent.trim()), firstScreen: presses };
};

async function open(w, ctx, { v, size, mode, lang, to = `/open-proposals/${ID}`, ready, gate = false, patience = 60_000, n = 1 }) {
  const locale = lang === "es" ? "es-CR" : "en-GB";
  const c = await w.browser.newContext({ ...SIZES[size], locale, timezoneId: TZ, reducedMotion: "reduce", serviceWorkers: "block", extraHTTPHeaders: { "Accept-Language": locale, "x-forwarded-for": `10.99.${n}.1` } });
  const js = (r, x, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(x) });
  await c.route("**/*", (r) => {
    const q = r.request(), url = q.url();
    if (url.startsWith("data:") || url.startsWith("blob:")) return r.continue();
    if (!isLoopbackUrl(url)) return r.abort();
    const p = new URL(url).pathname;
    if (p.includes(ID)) {
      if (q.method() !== "GET") return js(r, v.press(p.split("/").at(-1)));
      if (p === `/api/governance/open-proposals/${ID}`) return js(r, { proposal: v.proposal() });
      if (p.endsWith("/walkthrough")) return js(r, v.walk(q.headers()["x-village-locale"] === "es" ? "es" : "en"));
      if (p.endsWith("/scorecards")) return js(r, v.cards());
      if (p.endsWith("/comments")) return js(r, { comments: [{ id: 1, by: "Ana", body: "I ate at her table last year. She remembers what everybody can't eat.", stage: "received", mine: false }] });
      if (p.endsWith("/ai-note")) return js(r, { off: true });
      if (p.startsWith("/api/")) return js(r, { error: "not_in_fixture" }, 404);
      return r.continue();
    }
    if (q.method() !== "GET" && q.method() !== "HEAD") return p.startsWith("/api/") ? js(r, { error: "pictures only read" }, 503) : r.abort();
    if (p === "/api/art/nature") return js(r, { art: [], roles: { cook: "scarlet-macaw" } });
    if (p === "/api/org") return js(r, { people: { visible: true, signedIn: true }, circles: [{ id: "kitchen", name: "Kitchen Circle", status: "active" }], roles: [{ id: "cook", name: "Village Cook", circleId: "kitchen", seats: 1, holderCount: 1, holders: [], state: "filled", accountabilities: ["Meals on time", "Stores counted"], archetypes: [] }] });
    if (gate && p === "/api/admin/open-proposals") return js(r, { proposals: [["op-aaaaaaaaaaaaaaaaaaaa", "Ana"], [ID, "Lucía"], ["op-cccccccccccccccccccc", "Marco"]].map(([id, name], i) => ({ id, name, stage: { key: "review", who: "", next: "" }, roles: [{ roleId: "cook", name: "Village Cook" }], confirmedAt: `2026-12-${19 + i}T10:00:00.000Z` })) });
    if (gate && p === "/api/admin/gate-cards") return js(r, { cards: {} });
    return r.continue();
  });
  // The ten seconds of Undo pass at once here; nothing else on the page waits exactly that long.
  await c.addInitScript(([t, m, l]) => { try { localStorage.setItem("village-auth-token", t); localStorage.setItem("village-mode", m); localStorage.setItem("vos_locale", l); } catch {} const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 10000 ? 700 : ms, ...a); }, [w.token, mode, lang]);
  const pg = await c.newPage(); pg.setDefaultTimeout(patience); pg.on("pageerror", (e) => said.push(`PAGE ERROR ${String(e).slice(0, 240)}`));
  await pg.goto(ctx.base + to, { waitUntil: "domcontentloaded" }); await pg.locator(ready).first().waitFor(); await pg.waitForTimeout(900);
  return { c, pg };
}

async function one(w, ctx, { lang, mode, size, n }) {
  const tag = `${size}-${mode === "dark" ? "night" : "day"}-${lang}`, phone = size === 390;
  const file = (name) => path.join(w.shotsDir, `pic-${name}-${tag}.png`);
  const top = async (pg) => { await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(300); };
  const screen = async (pg, name) => { await top(pg); await pg.screenshot({ path: file(name) }); };
  const full = async (pg, name, max) => { await top(pg); const h = await pg.evaluate(() => document.documentElement.scrollHeight); await pg.screenshot({ path: file(name), fullPage: true, clip: { x: 0, y: 0, width: size, height: Math.min(h, max) } }); };
  const say = async (pg, what) => said.push(`${tag} ${what} ${JSON.stringify(await pg.evaluate(facts))}`);
  /** Every line of text a Spanish reader meets here, folds open, for a check by machine that none is English. */
  const read = async (pg, what) => {
    if (lang !== "es" || !phone || mode !== "light") return;
    const lines = await pg.evaluate(() => {
      const root = document.querySelector("main") ?? document.body, out = new Set(); for (const d of root.querySelectorAll("details")) d.open = true;
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) { const t = n.textContent.replace(/\s+/g, " ").trim(); if (t && !n.parentElement.closest("script,style")) out.add(t); }
      for (const e of root.querySelectorAll("[aria-label], [placeholder], [title]")) for (const a of ["aria-label", "placeholder", "title"]) if (e.getAttribute(a)) out.add(`@${a} ${e.getAttribute(a)}`);
      return [...out];
    });
    texts.push(...lines.map((l) => `${what}\t${l}`));
  };
  const answer = async (pg, name) => { await pg.locator("[data-decision-said]").scrollIntoViewIfNeeded(); await pg.waitForTimeout(300); await pg.screenshot({ path: file(name) }); };
  const part = async (name, fn) => { try { await fn(); w.steps.push({ name: `${name} ${tag}`, ok: true }); } catch (e) { w.steps.push({ name: `${name} ${tag}`, ok: false, error: String(e?.message ?? e).split("\n")[0].slice(0, 300) }); } };
  await part("review, invited and accepted", async () => {
    const v = village(); const { c, pg } = await open(w, ctx, { v, size, mode, lang, ready: "[data-walk-your-step]", n });
    await screen(pg, "1-review"); await say(pg, "REVIEW"); await full(pg, "1-review-page", phone ? 5200 : 2600);
    if (phone) {
      await pg.evaluate(() => scrollTo(0, 420)); await pg.waitForTimeout(300); await pg.screenshot({ path: file("2-reading") });
      await pg.locator("[data-review-not-invite]").click(); await pg.locator("[data-review-not-invite-yes]").waitFor(); await pg.waitForTimeout(500); await pg.screenshot({ path: file("2-asks") }); await pg.locator("[data-review-not-invite-yes] + button").click();
    } else { await top(pg); await pg.locator("[data-conversation-order] input[type=radio]").nth(1).click(); await pg.screenshot({ path: file("2-order") }); }
    await pg.locator("[data-review-invite]").click(); await pg.locator("[data-settle-first]").waitFor(); await pg.waitForTimeout(700); await screen(pg, "3-invited"); await say(pg, "INVITED"); await full(pg, "3-invited-page", phone ? 5200 : 2600);
    for (const box of await pg.locator("[data-settle-first] input[type=checkbox]").all()) await box.check();
    await pg.locator("[data-decide-dock] button").first().click(); await pg.locator('[data-walk-decided="welcome"]').waitFor(); await pg.waitForTimeout(700); await screen(pg, "4-accepted"); await say(pg, "ACCEPTED"); await full(pg, "4-accepted-page", phone ? 4200 : 2600);
    if (lang === "es") {
      await answer(pg, "4-accepted-answer"); await read(pg, "ACCEPTED"); const was = await pg.locator("[data-decision-said]").innerText();
      await pg.locator("[data-invitation] button").click(); await pg.waitForFunction((w0) => { const now = document.querySelector("[data-decision-said]")?.innerText; return !!now && now !== w0; }, was); await answer(pg, "4-new-invitation"); await read(pg, "NEW INVITATION");
    }
    await c.close();
  });
  await part("not invited", async () => {
    const v = village(); const { c, pg } = await open(w, ctx, { v, size, mode, lang, ready: "[data-walk-your-step]", n });
    await pg.locator("[data-review-not-invite]").click(); await pg.locator("[data-review-not-invite-yes]").click(); await pg.locator('[data-walk-decided="none"]').waitFor(); await pg.waitForTimeout(700); await screen(pg, "4-not-invited"); await say(pg, "NOT INVITED"); await read(pg, "NOT INVITED"); await c.close();
  });
  await part("a role that names no conversations", async () => {
    const v = village({ talks: false }); const { c, pg } = await open(w, ctx, { v, size, mode, lang, ready: "[data-walk-your-step]", n });
    await screen(pg, "5-no-talks"); await say(pg, "NO TALKS"); await pg.locator("[data-review-invite]").scrollIntoViewIfNeeded(); await pg.waitForTimeout(400); await pg.screenshot({ path: file("5-no-talks-button") });
    if (lang === "es") { await read(pg, "NO TALKS"); await pg.locator("[data-review-invite]").click(); await pg.locator("[data-decision-said]").waitFor(); await pg.waitForTimeout(700); await screen(pg, "5-no-talks-sent"); await answer(pg, "5-no-talks-answer"); await read(pg, "SENT TO THE CIRCLE"); }
    await c.close();
  });
  await part("the scorecard", async () => {
    const v = village({ at: "invited" }); const { c, pg } = await open(w, ctx, { v, size, mode, lang, ready: "[data-review-panel] form", n });
    const el = pg.locator("[data-review-panel]"); await pg.locator("[data-review-panel] fieldset input[type=radio]").last().check().catch(() => {}); await el.scrollIntoViewIfNeeded(); await pg.waitForTimeout(250); await el.screenshot({ path: file("8-scorecard") }); await read(pg, "INVITED");
    if (lang === "es") { await pg.locator('[data-walk-shortlist="yes"], [data-walk-shortlist-early="yes"]').first().click(); await pg.locator("[data-walkthrough] p[role=status]").first().waitFor(); await pg.locator("[data-walkthrough]").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130)); await pg.waitForTimeout(400); await pg.screenshot({ path: file("9-shortlisted") }); await read(pg, "SHORTLISTED"); }
    await c.close();
  });
  await part("what is left, and somebody who may not decide", async () => {
    { const v = village({ at: "invited", settle: true }); const { c, pg } = await open(w, ctx, { v, size, mode, lang, ready: "[data-before-adopt]", n });
      const el = pg.locator("#op-decide-panel"); await el.scrollIntoViewIfNeeded(); await pg.waitForTimeout(250); if (phone) await el.screenshot({ path: file("10-to-settle") }); else await pg.screenshot({ path: file("10-to-settle") }); await read(pg, "TO SETTLE"); await c.close(); }
    { const v = village({ at: "invited", decides: false }); const { c, pg } = await open(w, ctx, { v, size, mode, lang, ready: "[data-door]", n });
      await screen(pg, "11-interviewer"); if (phone) { await pg.locator("[data-door]").scrollIntoViewIfNeeded(); await pg.waitForTimeout(250); await pg.screenshot({ path: file("11-interviewer-decision") }); } await read(pg, "INTERVIEWER"); await c.close(); }
  });
  await part("every fold", async () => {
    const v = village({ at: "invited", folds: true }); const { c, pg } = await open(w, ctx, { v, size, mode, lang, ready: "[data-walk-gathered]", n });
    const box = async (name) => { const el = pg.locator("[data-walkthrough]"); await el.scrollIntoViewIfNeeded(); await pg.waitForTimeout(250); await el.screenshot({ path: file(name) }); };
    await pg.evaluate(() => { for (const d of document.querySelectorAll("[data-walkthrough] details")) d.open = false; }); await box("7-folds-closed");
    await pg.evaluate(() => { for (const d of document.querySelectorAll("[data-walkthrough] details")) d.open = true; }); await box("7-folds-open"); await say(pg, "FOLDS"); await read(pg, "FOLDS"); await c.close();
  });
  await part("the Gate's own page", async () => {
    const v = village(); const { c, pg } = await open(w, ctx, { v, size, mode, lang, gate: true, to: `/admin?place=gate&view=application&id=${ID}&role=cook`, ready: '[data-gate-view="application"] [data-gate-next-act]', n });
    await screen(pg, "6-gate"); await say(pg, "GATE"); await full(pg, "6-gate-page", phone ? 5200 : 2600); await c.close();
  });
}

const COMBOS = ["en", "es"].flatMap((lang) => ["light", "dark"].flatMap((mode) => [390, 1440].map((size) => ({ lang, mode, size })))).map((c, i) => ({ ...c, n: i + 1 }));
/** Two at a time, so a page is never late because eight others are drawing. */
export const PICTURES = {
  id: "pictures", locale: "en-GB", member: (seed) => seed.founder,
  run: async (w, ctx) => {
    if (w.vp !== "phone") return;
    const left = [...COMBOS]; const worker = async () => { for (let c = left.shift(); c; c = left.shift()) await one(w, ctx, c); };
    await Promise.all([worker(), worker()]);
    fs.writeFileSync(path.join(w.shotsDir, "..", "pictures.txt"), said.join("\n") + "\n"); fs.writeFileSync(path.join(w.shotsDir, "..", "texts.txt"), texts.join("\n") + "\n");
  },
};
