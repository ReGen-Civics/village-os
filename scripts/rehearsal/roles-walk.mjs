/**
 * THE HIRING JOURNEY, WALKED FROM BOTH SIDES WITH SCREENSHOTS, IN THE ROLES REHEARSAL VILLAGE (roles-village.mjs).
 *
 *   node --import tsx scripts/rehearsal/roles-village.mjs --snapshot roles-snapshot.json      (leave it up)
 *   REHEARSAL_DEPS=../rehearsal-deps node --import tsx scripts/rehearsal/roles-walk.mjs <village folder> [--lang en|es] [--role <id>]
 *
 * For each language it walks ONE applicant from the first screen to a seated member, and at every step photographs
 * what the APPLICANT sees and what the REVIEWERS see, at 1440 (desktop) and 390 (phone):
 *
 *   applicant  the portal entrance and its keep-in-touch step, /roles, the role's card with every part open, the
 *              six-step form (each step), the conversation form, sent, the confirm link, the status page and its
 *              letters, the visitor profile, changing the application, booking, the decision, the invitation, the
 *              new account and the seated member's profile
 *   reviewers  the admin board, the proposal's page as each interviewer and the Anchor Circle read it, after each
 *              vote, comment, conversation, the circle's consent and the decision
 *
 * Actions a reviewer takes are made through the same routes the board's buttons call, as that reviewer, so the
 * pictures show what each person then sees; the applicant's own acts are pressed in the page where a page has the
 * button. Every step is written to <out>/walk/walk.json with the page's heading, its console errors and failed
 * requests, and <out>/walk/index.html lays the pictures out by step.
 *
 * Only loopback (guard.mjs): every browser request that leaves this machine is aborted and listed.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { assertLocalBase } from "./guard.mjs";
import { caller } from "./roles-village.mjs";
import { folderOutbox } from "./letters.mjs";
import { walkAndSend } from "../lib/applyWalker.mjs";
import { roleSlug } from "../../shared/roleSlug.ts";

const args = process.argv.slice(2);
const DIR = path.resolve(args.find((a) => !a.startsWith("--")) ?? ".rehearsal/roles-village");
const LANGS = args.includes("--lang") ? [args[args.indexOf("--lang") + 1]] : ["en", "es"];
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };
const TOKEN_KEY = "village-auth-token";

const village = JSON.parse(fs.readFileSync(path.join(DIR, "village.json"), "utf8"));
const BASE = village.base;
assertLocalBase(BASE);
const OUT = path.join(DIR, "walk");
fs.mkdirSync(OUT, { recursive: true });
const call = caller(BASE);
const outbox = folderOutbox(village.outbox);
const log = (...m) => console.log("[walk]", ...m);

const ENT = { "&amp;": "&", "&#x3D;": "=", "&#61;": "=" };
const decode = (s) => String(s ?? "").replace(/&amp;|&#x3D;|&#61;/g, (m) => ENT[m]);
async function letterTo(email, re) {
  const list = (await outbox.letters()).filter((l) => [].concat(l.to).some((t) => String(t).includes(email)) && (!re || re.test(l.subject)));
  const l = list.pop();
  return l ? { ...l, ...JSON.parse(fs.readFileSync(path.join(village.outbox, `${l.name}.json`), "utf8")) } : null;
}
function linkIn(letter, part) {
  const hay = `${decode(letter?.body?.text)}\n${decode(letter?.body?.html)}`;
  return hay.match(new RegExp(`https?://[^\\s"'<>]*${part.replace(/[/?]/g, (c) => `\\${c}`)}[^\\s"'<>]*`))?.[0] ?? null;
}
async function waitLetter(email, re, ms = 15000) {
  const until = Date.now() + ms;
  for (;;) {
    const l = await letterTo(email, re);
    if (l || Date.now() > until) return l;
    await new Promise((r) => setTimeout(r, 400));
  }
}

const record = [];
let n = 0;

/** Photograph `page` as one step of one side, with what it says about itself. */
async function shot(page, { side, step, vp, lang, note = "" }) {
  n++;
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(500);
  // Open every collapsed part, so the picture shows what a person can open.
  await page.evaluate(() => document.querySelectorAll("details:not([open])").forEach((d) => d.setAttribute("open", ""))).catch(() => {});
  const file = `${String(n).padStart(3, "0")}-${lang}-${side}-${step.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${vp}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage: true }).catch((e) => log(`  screenshot failed: ${e.message}`));
  const drawn = await page
    .evaluate(() => ({
      url: location.pathname + location.search,
      lang: document.documentElement.lang,
      h1: document.querySelector("h1")?.textContent?.trim() ?? "",
      text: (document.querySelector("main") ?? document.body).innerText.replace(/\s+/g, " ").slice(0, 1200),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    }))
    .catch(() => ({}));
  const errs = page.__errs.splice(0);
  const failed = page.__failed.splice(0);
  record.push({ n, side, step, vp, lang, file, note, ...drawn, consoleErrors: errs, failedRequests: failed });
  log(`${file}  h1="${drawn.h1 ?? ""}"${errs.length ? `  ${errs.length} console errors` : ""}${failed.length ? `  ${failed.length} failed requests` : ""}${drawn.overflowX ? "  SIDEWAYS SCROLL" : ""}`);
}

async function context(browser, vp, { token = null, locale = "en", ip }) {
  const ctx = await browser.newContext({ ...VIEWPORTS[vp], locale: locale === "es" ? "es-CR" : "en-US", extraHTTPHeaders: { "x-forwarded-for": ip } });
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (["127.0.0.1", "localhost"].includes(u.hostname) || u.protocol === "data:" || u.protocol === "blob:") return r.continue();
    record.push({ n, offsite: r.request().url().slice(0, 200) });
    return r.abort();
  });
  if (token) await ctx.addInitScript(([k, t]) => localStorage.setItem(k, t), [TOKEN_KEY, token]);
  if (locale === "es") await ctx.addInitScript(() => localStorage.setItem("village-locale", "es"));
  return ctx;
}
async function pageOf(ctx) {
  const page = await ctx.newPage();
  page.__errs = [];
  page.__failed = [];
  page.on("console", (m) => m.type() === "error" && page.__errs.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => page.__errs.push(`pageerror: ${String(e.message).slice(0, 300)}`));
  page.on("response", (r) => r.status() >= 400 && page.__failed.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, "")}`.slice(0, 200)));
  return page;
}
/**
 * Open a page as a person does. When the portal's short look is over, the page asks for the 6-digit code it emailed:
 * photograph that step once, read the code from the outbox and type it, as the visitor would from their mail.
 */
async function go(page, route, lang) {
  await page.goto(`${BASE}${route}${lang === "es" ? `${route.includes("?") ? "&" : "?"}lang=es` : ""}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!page.__email) return;
  const box = page.locator("[data-entrance-code] input[autocomplete=one-time-code]").first();
  if (!(await box.waitFor({ state: "visible", timeout: 2500 }).then(() => true, () => false))) return;
  if (!page.__codeShot) {
    page.__codeShot = true;
    await shot(page, { side: "applicant", step: `code step (met on ${route.split("?")[0]})`, vp: page.__vp, lang });
  }
  // The newest code letter to this address (the post office names it entrance.code).
  const codes = (await outbox.letters()).filter((l) => l.origin === "entrance.code" && [].concat(l.to).some((t) => String(t).includes(page.__email)));
  const last = codes.pop();
  const letter = last ? JSON.parse(fs.readFileSync(path.join(village.outbox, `${last.name}.json`), "utf8")) : null;
  const m = `${decode(letter?.body?.subject)} ${decode(letter?.body?.text)}`.match(/(\d{3})\s?(\d{3})/);
  const code = m ? m[1] + m[2] : null;
  if (!code) return;
  await box.fill(code);
  await page.locator("[data-entrance-code] button[type=submit]").first().click();
  await page.waitForTimeout(1500);
  if (page.url().split("?")[0] !== `${BASE}${route.split("?")[0]}`) await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
}

async function main() {
  const req = createRequire(path.join(path.resolve(process.env.REHEARSAL_DEPS ?? "../rehearsal-deps"), "package.json"));
  const { chromium } = req("playwright");
  const browser = await chromium.launch();
  const admin = village.people.admin;
  const people = Object.values(village.people);
  const holder = (re) => people.find((p) => (p.holds ?? []).some((h) => re.test(h)));
  const H = holder(/human operations|onboarding/i) ?? admin;
  // The village's door as live keeps it: the portal entrance on.
  await call("PUT", "/api/admin/variables/entrance.required", { value: true }, admin.token);
  const chart = (await call("GET", "/api/org", undefined, admin.token)).json?.roles ?? [];
  const isSoon = (r) => !!(r.comingSoon ?? r.card?.comingSoon);
  // --role <id> walks that role; else the first open role with conversations.
  const roleArg = args.includes("--role") ? args[args.indexOf("--role") + 1] : null;
  const open = (roleArg && chart.find((r) => r.id === roleArg)) || chart.find((r) => r.recruiting && !isSoon(r) && (r.card?.conversations ?? []).length) || chart.find((r) => r.recruiting);
  const soon = chart.find((r) => isSoon(r) && !(r.futureVenture ?? r.card?.futureVenture));
  const slugOf = (r) => roleSlug(r, chart);
  let ip = 20;

  for (const lang of LANGS) {
    const run = Date.now().toString(36).slice(-4);
    const who = { name0: lang === "es" ? `Prueba Postulante ${run}` : `Test Applicant ${run}`, email: `walk.${lang}.${run}@example.test` };
    log(`── ${lang}: ${who.email} applies for ${open?.name}`);
    const ctxs = {};
    for (const vp of Object.keys(VIEWPORTS)) ctxs[vp] = await context(browser, vp, { locale: lang, ip: `198.18.${ip}.${vp === "phone" ? 2 : 1}` });
    ip++;
    const A = {};
    for (const vp of Object.keys(VIEWPORTS)) {
      A[vp] = await pageOf(ctxs[vp]);
      A[vp].__vp = vp;
      A[vp].__email = vp === "phone" ? who.email.replace("@", "+phone@") : who.email;
    }

    // 1. The first screen: the portal entrance in front of /roles, and entering it as a person does.
    for (const vp of Object.keys(A)) {
      await go(A[vp], "/roles", lang);
      await shot(A[vp], { side: "applicant", step: "entrance", vp, lang });
      const entered = await A[vp].evaluate(async ({ name, email, lang }) => {
        const r = await fetch("/api/entrance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, email, next: "/roles", locale: lang, website: "", shownAt: Date.now() - 10000 }) });
        return r.status;
      }, { name: who.name0, email: A[vp].__email, lang });
      if (entered !== 201) record.push({ n, side: "applicant", step: "entrance", vp, lang, note: `entrance answered ${entered}` });
      await A[vp].reload({ waitUntil: "domcontentloaded" });
      await shot(A[vp], { side: "applicant", step: "keep-in-touch", vp, lang });
      await A[vp].evaluate(() => fetch("/api/entrance/updates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: "no", words: "rehearsal" }) }));
      await go(A[vp], "/roles", lang);
      await shot(A[vp], { side: "applicant", step: "roles list", vp, lang });
      await go(A[vp], `/roles/${slugOf(open)}`, lang);
      await shot(A[vp], { side: "applicant", step: "role card", vp, lang });
      if (soon) {
        await go(A[vp], `/roles/${slugOf(soon)}`, lang);
        await shot(A[vp], { side: "applicant", step: "role opening later (early proposal, waitlist)", vp, lang });
      }
      await go(A[vp], `/propose-a-role?role=${encodeURIComponent(open.id)}&way=talk`, lang);
      await shot(A[vp], { side: "applicant", step: "conversation form", vp, lang });
    }

    // 2. The six-step form, every step photographed, sent from the desktop.
    const form = A.desktop;
    await go(form, `/propose-a-role?role=${encodeURIComponent(open.id)}`, lang);
    const sent = await walkAndSend(form, who, { onStep: (s) => shot(form, { side: "applicant", step: `form step ${s}`, vp: "desktop", lang }) }).catch((e) => ({ ended: "crashed", error: String(e.message).slice(0, 300) }));
    await shot(form, { side: "applicant", step: `form ${sent.ended}`, vp: "desktop", lang, note: JSON.stringify(sent).slice(0, 400) });
    // The phone walks the same form to the review step without sending (one application per person).
    await go(A.phone, `/propose-a-role?role=${encodeURIComponent(open.id)}`, lang);
    await walkAndSend(A.phone, { ...who, email: who.email.replace("@", "+phone@") }, { send: false, onStep: (s) => shot(A.phone, { side: "applicant", step: `form step ${s}`, vp: "phone", lang }) }).catch(() => {});

    // 3. The letters and the pages they open.
    const confirm = await waitLetter(who.email, /./);
    const confirmLink = linkIn(confirm, "/propose-a-role/confirm");
    for (const vp of Object.keys(A)) {
      if (!confirmLink) break;
      await A[vp].goto(confirmLink, { waitUntil: "domcontentloaded" });
      await shot(A[vp], { side: "applicant", step: "confirm link", vp, lang, note: confirm?.subject });
      if (vp === "desktop") await new Promise((r) => setTimeout(r, 1500));
    }
    const desk = (await call("GET", "/api/admin/open-proposals", undefined, admin.token)).json;
    const P = (desk?.proposals ?? []).find((p) => p.email === who.email);
    if (!P) {
      log(`  no proposal for ${who.email}; stopping this language`);
      continue;
    }
    const statusLetter = await waitLetter(who.email, lang === "es" ? /Dónde|página/i : /Where|page/i);
    const statusLink = linkIn(statusLetter, `/application-status/${P.id}`);
    const status = async (step) => {
      for (const vp of Object.keys(A)) {
        if (!statusLink) return;
        await A[vp].goto(statusLink, { waitUntil: "domcontentloaded" });
        await shot(A[vp], { side: "applicant", step: `status: ${step}`, vp, lang });
      }
    };
    await status("received");
    for (const vp of Object.keys(A)) {
      await go(A[vp], "/visitor", lang);
      await shot(A[vp], { side: "applicant", step: "visitor profile", vp, lang });
    }

    // 4. The reviewers' side: the board and the proposal's page as each of them.
    const R = {};
    for (const p of [admin, ...people.filter((x) => x !== admin)]) R[p.key] = { desktop: await pageOf(await context(browser, "desktop", { token: p.token, ip: `198.19.${ip}.${p.key.length}` })), phone: null };
    const review = async (step, list = [admin, H]) => {
      for (const p of list) {
        const pg = R[p.key].desktop;
        await go(pg, `/open-proposals/${P.id}`, "en");
        await shot(pg, { side: `reviewer ${p.holds?.[0] ?? "admin"}`, step, vp: "desktop", lang });
      }
    };
    const adminPage = R.admin.desktop;
    await go(adminPage, "/admin", "en");
    await shot(adminPage, { side: "reviewer admin", step: "admin home", vp: "desktop", lang });
    await go(adminPage, "/admin/review", "en");
    await shot(adminPage, { side: "reviewer admin", step: "review inbox", vp: "desktop", lang });
    await review("proposal arrived", people);
    // A reviewer's phone, once.
    const hp = await pageOf(await context(browser, "phone", { token: H.token, ip: `198.19.${ip}.99` }));
    await go(hp, `/open-proposals/${P.id}`, "en");
    await shot(hp, { side: `reviewer ${H.holds?.[0] ?? "admin"}`, step: "proposal arrived", vp: "phone", lang });

    const roleId = open.id;
    for (const p of people) {
      await call("POST", `/api/admin/gate-cards/${P.id}/vote`, { vote: "up", role: roleId }, p.token);
      await call("POST", `/api/admin/gate-cards/${P.id}/comments`, { body: `TEST comment by ${p.name}: clear and kind.` }, p.token);
    }
    await review("after votes and comments", [admin, H]);
    await go(adminPage, "/admin/review", "en");
    await shot(adminPage, { side: "reviewer admin", step: "board after votes", vp: "desktop", lang });

    // 5. Changing the application from the status page (the applicant's own act).
    await status("before a change");
    await call("POST", `/api/governance/applications/${P.id}/first-reply`, {}, H.token);
    await status("first reply");
    await call("POST", `/api/governance/open-proposals/${P.id}/invite`, { note: "" }, H.token);
    await review("invited to the conversations", [H]);
    await status("invited (book the conversations)");

    // 6. The conversations, each booked and written up by its interviewer, the shortlist, references, the final one.
    const converse = async () => {
      for (const p of people) {
        const card = (await call("GET", `/api/governance/applications/${P.id}/scorecards`, undefined, p.token)).json?.scorecards;
        const iv = card?.mayScore?.interviewId;
        if (!iv) continue;
        await call("POST", `/api/governance/applications/${P.id}/interviews/${iv}/booked`, { at: new Date(Date.now() + 2 * 86_400_000).toISOString() }, p.token);
        await review(`conversation booked (${p.holds?.[0]})`, [p]);
        await status(`conversation booked with ${p.holds?.[0]}`);
        const entries = (card.criteria ?? []).map((c) => ({ criterionId: c.id, level: "strong", evidence: "TEST evidence." }));
        await call("POST", `/api/governance/applications/${P.id}/interviews/${iv}/score`, { entries, gut: { answer: "yes", note: "" } }, p.token);
        await review(`conversation scored (${p.holds?.[0]})`, [p]);
        return true;
      }
      return false;
    };
    await converse();
    await call("POST", `/api/governance/applications/${P.id}/shortlist`, { answer: "yes" }, H.token);
    await call("POST", `/api/governance/applications/${P.id}/references/ask`, {}, H.token);
    await status("references asked");
    while (await converse());
    const refs = await waitLetter(who.email, lang === "es" ? /referencias/i : /references/i);
    const rt = new URL(linkIn(refs, `/application-status/${P.id}`) ?? `${BASE}/x`).searchParams.get("token");
    await call("POST", `/api/application-status/${P.id}/references?token=${encodeURIComponent(rt ?? "")}`, { references: [
      { name: "Test Reference A", email: `ref.a.${run}@example.test`, how: "Worked together", signal: "+15555550101" },
      { name: "Test Reference B", email: `ref.b.${run}@example.test`, how: "Neighbour", signal: "+15555550102" },
    ] });
    for (const r of (await call("GET", `/api/governance/applications/${P.id}/walkthrough`, undefined, H.token)).json?.walkthrough?.references?.list ?? []) {
      await call("POST", `/api/governance/applications/${P.id}/references/${r.id}/claim`, {}, H.token);
      await call("POST", `/api/governance/applications/${P.id}/references/${r.id}/notes`, { notes: "TEST follow-up.", followedUp: true }, H.token);
    }
    await call("POST", `/api/governance/applications/${P.id}/final-conversation`, {}, H.token);
    while (await converse());
    await status("conversations done");

    // 7. To the Anchor Circle, its consent, different terms, the decision.
    await call("POST", `/api/governance/applications/${P.id}/to-circle`, {}, H.token);
    await review("with the Anchor Circle", people);
    await status("with the circle");
    for (const p of people) await call("POST", `/api/governance/open-proposals/${P.id}/consent`, { answer: "consent", comment: "" }, p.token);
    await review("after the circle's consent", [admin, H]);
    const read = (await call("GET", `/api/governance/open-proposals/${P.id}`, undefined, H.token)).json;
    await call("POST", `/api/governance/open-proposals/${P.id}/terms`, { expectedRevision: read?.proposal?.offer?.revision ?? 0, words: { allowance: lang === "es" ? "Una asignación pequeña para herramientas." : "A small allowance for tools." } }, H.token);
    await status("different terms offered");
    // The applicant answers the changed term from their page: accept it.
    const st = statusLink ? new URL(statusLink).searchParams.get("token") : "";
    const replied = await call("POST", `/api/application-status/${P.id}/terms?token=${encodeURIComponent(st ?? "")}`, { replies: { allowance: { choice: "accept", note: "" } } });
    if (replied.status >= 300) record.push({ n, side: "applicant", step: "answer the terms", lang, note: `answered ${replied.status}: ${replied.text.slice(0, 200)}` });
    await status("terms accepted");
    await review("terms accepted by the applicant", [H]);
    const adopt = await call("POST", `/api/governance/open-proposals/${P.id}/adopt`, {}, H.token);
    if (adopt.status >= 300) record.push({ n, side: "reviewer", step: "adopt", lang, note: `adopt answered ${adopt.status}: ${adopt.text.slice(0, 300)}` });
    await review("decided: yes", [H]);
    await status("decided: yes");

    // 8. The invitation, the new account, and the seated member.
    const invite = await waitLetter(who.email, lang === "es" ? /sí|si a su/i : /said yes/i);
    const inviteLink = linkIn(invite, "/register") ?? linkIn(invite, "invite=");
    if (inviteLink) {
      const m = await pageOf(await context(browser, "desktop", { locale: lang, ip: `198.18.${ip}.77` }));
      await m.goto(inviteLink, { waitUntil: "domcontentloaded" });
      await shot(m, { side: "applicant", step: "invitation link", vp: "desktop", lang, note: invite?.subject });
      const token = new URL(inviteLink).searchParams.get("invite");
      const reg = await call("POST", "/api/auth/register", { name: who.name0, email: who.email, password: "RehearsalPerson123!", paths: ["steward"], invite: token });
      if (reg.json?.token) {
        for (const vp of Object.keys(VIEWPORTS)) {
          const mp = await pageOf(await context(browser, vp, { token: reg.json.token, locale: lang, ip: `198.18.${ip}.${vp === "phone" ? 79 : 78}` }));
          for (const route of ["/profile", "/aboard", "/welcome"]) {
            await go(mp, route, lang);
            await shot(mp, { side: "applicant", step: `member ${route}`, vp, lang });
          }
        }
      } else record.push({ n, side: "applicant", step: "register", lang, note: `register answered ${reg.status}: ${reg.text.slice(0, 200)}` });
    } else record.push({ n, side: "applicant", step: "invitation", lang, note: "no invitation letter with a register link" });
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT, "walk.json"), JSON.stringify(record, null, 1));
  const rows = record.filter((r) => r.file).map((r) => `<figure style="display:inline-block;vertical-align:top;margin:6px;width:${r.vp === "phone" ? 200 : 420}px"><a href="${r.file}"><img src="${r.file}" style="width:100%;max-height:520px;object-fit:cover;object-position:top;border:1px solid #ccc"></a><figcaption style="font:12px system-ui"><b>${r.n} ${r.lang} ${r.side}</b><br>${r.step} (${r.vp})${r.consoleErrors?.length ? `<br><span style="color:#b91c1c">${r.consoleErrors.length} console errors</span>` : ""}${r.overflowX ? '<br><span style="color:#b91c1c">sideways scroll</span>' : ""}</figcaption></figure>`);
  fs.writeFileSync(path.join(OUT, "index.html"), `<!doctype html><meta charset="utf-8"><title>Hiring journey walk</title><body style="font:14px system-ui"><h1>The hiring journey, both sides</h1>${rows.join("")}`);
  log(`${record.filter((r) => r.file).length} screenshots; ${path.join(OUT, "index.html")}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error("[walk] crashed", e?.stack ?? e);
    fs.writeFileSync(path.join(OUT, "walk.json"), JSON.stringify(record, null, 1));
    process.exit(2);
  },
);
