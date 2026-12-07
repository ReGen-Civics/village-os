/**
 * THE APPLICANT'S JOURNEY, END TO END, IN REAL BROWSERS (the lead, 30 Nov 2026: "do a suite of whole e2e tests of the
 * application onboarding flow").
 *
 * scripts/browser-smoke-local.mjs runs this after the release smoke, on the same built server, scratch schema and fake
 * mail provider. Where the smoke sends one TEST application that the server judges and throws away, this walks the
 * applicant's whole side as a person does, so what happens after Send is drawn and pressed too:
 *
 *   - the application, every step filled by hand (scripts/lib/applyWalker.mjs), a refresh in the middle (the draft),
 *     Continue on an empty step (the gaps it names), Spanish (?lang=es), the keyboard alone, and a voice note from a
 *     fake microphone with the consent box;
 *   - the letter that asks the address to confirm, captured by the fake provider and opened on a FRESH browser, the
 *     way a person opens it from their mail on another device; the confirmed screen and the status letter;
 *   - the applicant's own page from that letter, and withdrawing from it;
 *   - Work with us, and the resident and investor pages a visitor can reach.
 *
 * Each profile: Chromium at 1440 and at 390, WebKit as an iPhone, and Firefox when it is installed. Every applicant is
 * a TEST: "Test Applicant N", an @example.com address, words that say so, and every letter stays in the fake provider.
 * Nothing here selects, ranks or judges an applicant; it only checks that the pages and letters do what they say.
 *
 * A check that fails is a finding. A check marked `known` is a finding already reported and waiting on a ruling: it is
 * printed and never turns the run red.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { enterPortal } from "./browser-smoke.mjs";
import { fillStep, gapsShown, stepNow, walkAndSend, pressNext, tapMissed } from "./lib/applyWalker.mjs";

const STEP_MS = 30_000;

/**
 * A browser's own notice that is no fault of the page: WebKit raises "ResizeObserver loop completed with undelivered
 * notifications" as an error event when a layout settles over two frames, which every engine treats as benign.
 */
const BENIGN = /ResizeObserver loop/;

/** A WAV of a voice-like tone (or silence): what the fake microphone hears. Written once into a temp folder. */
export function writeWav(file, { seconds = 4, silent = false } = {}) {
  const rate = 16000;
  const n = rate * seconds;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n && !silent; i++) {
    // A rising and falling tone with a syllable-like envelope, loud enough for a level meter.
    const env = 0.5 + 0.5 * Math.sin(i / 700);
    buf.writeInt16LE(Math.round(9000 * env * Math.sin((2 * Math.PI * (180 + 60 * Math.sin(i / 4000)) * i) / rate)), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
  return file;
}

/** The letters the fake provider took for one address, oldest first. */
function lettersTo(mail, address) {
  return mail()
    .map((m) => m.body)
    .filter((b) => (Array.isArray(b?.to) ? b.to : [b?.to]).some((t) => String(t).toLowerCase().includes(address.toLowerCase())));
}

// One pass, so an entity that a replacement produces is never decoded a second time.
const ENTITIES = { "&amp;": "&", "&#x3D;": "=", "&#61;": "=" };
const decode = (s) => String(s ?? "").replace(/&amp;|&#x3D;|&#61;/g, (m) => ENTITIES[m]);

/** The first link in a letter whose path starts with `prefix`, from its text or its html. */
export function linkIn(letter, prefix) {
  const hay = `${decode(letter?.text)}\n${decode(letter?.html)}`;
  const m = hay.match(new RegExp(`https?://[^\\s"'<>]*${prefix.replace(/[/?]/g, (c) => `\\${c}`)}[^\\s"'<>]*`));
  return m ? m[0] : null;
}

async function waitForLetter(mail, address, has, ms = 20000) {
  const until = Date.now() + ms;
  for (;;) {
    const hit = lettersTo(mail, address).find(has);
    if (hit || Date.now() > until) return hit ?? null;
    await new Promise((r) => setTimeout(r, 300));
  }
}

/** Where a page stands for a person: its first heading, whether the entrance is drawn, and the first lines of text. */
async function whatIsDrawn(page) {
  return page
    .evaluate(() => ({
      entrance: !!document.querySelector("[data-entrance] form"),
      h1: document.querySelector("h1")?.textContent?.trim() ?? "",
      lang: document.documentElement.lang,
      text: (document.querySelector("main") ?? document.body).innerText.replace(/\s+/g, " ").slice(0, 300),
    }))
    .catch((e) => ({ entrance: false, h1: "", lang: "", text: `(could not read the page: ${String(e?.message ?? e).slice(0, 120)})` }));
}

/**
 * OPEN A LINK AS A PERSON DOES, AND SAY WHAT IS STILL LOADING (2 Dec 2026). Firefox twice hung for the whole 30 s on
 * the first page of a fresh browser opened from an emailed link (train 180's run 46772598634 on the confirm link, #2194
 * on the status link), where every other open takes about a second, and the crash said only "page.goto: Timeout". A
 * person needs the page drawn, not the browser's "load" event: so the open waits for the document
 * (domcontentloaded), and the caller then waits for the element it needs, as it already does. "load" is still asked
 * for, briefly, and when it does not come the requests still in flight are returned by address, type and age, so the
 * line names what held it. A document that never arrives at all is still a failure, with the same list.
 */
export async function openLink(page, url, { timeout = 30_000, loadMs = 10_000, base = "", expect = null, quiet = null } = {}) {
  const inFlight = new Map();
  const started = (r) => inFlight.set(r, Date.now());
  const ended = (r) => inFlight.delete(r);
  page.on("request", started);
  page.on("requestfinished", ended);
  page.on("requestfailed", ended);
  const still = () => [...inFlight.entries()].map(([r, t]) => `${r.resourceType()} ${r.method()} ${r.url().replace(base, "").slice(0, 160)} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  const t0 = Date.now();
  // What the page itself did, in order, for a document that never arrives: each document request and its answer, each
  // navigation, the page's own lines and errors. A hang with nothing in flight is named by these.
  const story = [];
  const at = () => `+${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const docReq = (r) => r.resourceType() === "document" && story.push(`${at()} asks ${r.url().replace(base, "").slice(0, 80)}`);
  const docRes = (r) => r.request().resourceType() === "document" && story.push(`${at()} ${r.status()} for ${r.url().replace(base, "").slice(0, 80)}`);
  const docFail = (r) => r.resourceType() === "document" && story.push(`${at()} failed ${r.url().replace(base, "").slice(0, 80)}: ${r.failure()?.errorText ?? "?"}`);
  const nav = (f) => f === page.mainFrame() && story.push(`${at()} at ${f.url().replace(base, "").slice(0, 80)}`);
  const said = (m) => (m.type() === "error" || m.type() === "warning") && story.push(`${at()} console ${m.type()}: ${m.text().slice(0, 120)}`);
  const threw = (e) => story.push(`${at()} page error: ${String(e?.message ?? e).slice(0, 120)}`);
  const dcl = () => story.push(`${at()} domcontentloaded`);
  page.on("request", docReq);
  page.on("response", docRes);
  page.on("requestfailed", docFail);
  page.on("framenavigated", nav);
  page.on("console", said);
  page.on("pageerror", threw);
  page.on("domcontentloaded", dcl);
  try {
    let response;
    // A new tab starts on about:blank. In Firefox, a navigation sent before that blank page has settled can have its
    // own lifecycle lost: the document arrives whole and the browser never reports it (traced 2 Dec 2026, run 6 of a
    // local loop: "domcontentloaded" at +0.0s, before the request, then 200 at +0.1s and nothing more).
    if (page.url() === "about:blank") {
      await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
      // And not while another tab is still loading: wait until no request is in flight anywhere in the browser.
      if (quiet) await quiet();
    }
    try {
      response = await page.goto(url, { waitUntil: "domcontentloaded", timeout });
    } catch (e) {
      // The page may be there although the browser never said so. Accepted only when the page itself says it is at
      // the address asked for AND the element the caller needs is drawn: a blank page, or another address, never is.
      const here = await page.evaluate(() => location.href).catch(() => null);
      const drawn = !!expect && here === url && (await page.locator(expect).first().waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false));
      if (drawn) return { response: null, documentMs: Date.now() - t0, loadMs: null, held: [], unreported: true };
      const state = await page.evaluate(() => `readyState ${document.readyState}, ${document.querySelectorAll("script").length} script(s), body ${document.body ? document.body.innerText.length : "none"} chars${document.body ? `, reading "${document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 160)}"` : ""}`).catch((x) => `the page could not be read (${String(x?.message ?? x).split("\n")[0].slice(0, 80)})`);
      // Why the page was not accepted as arrived: the two things the check above needs, each said.
      const why = `not accepted as arrived: it says it is at ${here === null ? "an address that could not be read" : here === url ? "the address asked for" : here.replace(base, "").replace(/token=[^&]+/, "token=…").slice(0, 120)}, and ${expect ? `${expect} was ${drawn ? "drawn" : "not drawn within 10s"}` : "no element was named to look for"}`;
      throw new Error(`${String(e?.message ?? e).split("\n")[0]} opening ${url.replace(base, "").slice(0, 120)}; still loading: ${still().join(" | ") || "nothing"}; the page: ${state}; ${why}; what happened: ${story.slice(0, 14).join(" > ") || "nothing"}`);
    }
    const documentMs = Date.now() - t0;
    const loaded = await page.waitForLoadState("load", { timeout: loadMs }).then(() => true, () => false);
    return { response, documentMs, loadMs: loaded ? Date.now() - t0 : null, held: loaded ? [] : still() };
  } finally {
    page.off("request", started);
    page.off("requestfinished", ended);
    page.off("requestfailed", ended);
    page.off("request", docReq);
    page.off("response", docRes);
    page.off("requestfailed", docFail);
    page.off("framenavigated", nav);
    page.off("console", said);
    page.off("pageerror", threw);
    page.off("domcontentloaded", dcl);
  }
}

export async function applicantJourney({ pw, baseUrl, mail, token, roleId, adminToken = null, log = console.log, only = null }) {
  const results = [];
  /** openLink, and a line when "load" did not come: what was still loading, so a hang names its cause. */
  /*
   * A page or a context the journey is done with is closed only once the NEXT page has loaded (closeRetired, below).
   * In Firefox, a fresh tab that navigates while the browser is still busy with a tab that was just closed can lose its
   * navigation: the server answers at once, the page draws whole, and Playwright never sees it commit, so page.goto
   * times out and no locator ever matches (train 192, run 47615957265, on the confirm link). Measured on 7 Dec 2026,
   * the form opened in 300 fresh tabs under CPU load: 15, 16 and 18 lost when each tab was closed and the next opened
   * at once, and 3 when the next one loaded before the last was closed.
   */
  /** Every request still in flight in this browser, by context (a stream that never ends is not counted). */
  const inFlight = new Map();
  const watchInFlight = (ctx) => {
    const streaming = (r) => r.resourceType() === "eventsource" || r.resourceType() === "websocket";
    const pageOf = (r) => { try { return r.frame().page(); } catch { return null; } };
    ctx.on("request", (r) => streaming(r) || inFlight.set(r, { at: Date.now(), ctx, page: pageOf(r) }));
    const settled = () => {
      if (!inFlight.size) for (const wake of quietWaiters.splice(0)) wake();
    };
    const done = (r) => {
      inFlight.delete(r);
      settled();
    };
    ctx.on("requestfinished", done);
    ctx.on("requestfailed", done);
    // A closed page, or a closed context, reports nothing more about what it had in flight.
    ctx.on("page", (pg) => pg.on("close", () => {
      for (const [r, v] of [...inFlight]) if (v.page === pg) inFlight.delete(r);
      settled();
    }));
    ctx.on("close", () => {
      for (const [r, v] of [...inFlight]) if (v.ctx === ctx) inFlight.delete(r);
      settled();
    });
  };
  const quietWaiters = [];
  /** Wait until nothing is in flight in the browser; bounded, and says what held it when the bound is reached. */
  const quiet = async (label) => {
    if (inFlight.size) {
      let bound;
      await Promise.race([new Promise((wake) => quietWaiters.push(wake)), new Promise((r) => (bound = setTimeout(r, 15_000)))]);
      clearTimeout(bound);
    }
    if (inFlight.size) record(label, "busy browser", "info", `a fresh tab navigated with ${inFlight.size} request(s) still in flight after 15s: ${[...inFlight.entries()].slice(0, 4).map(([r, v]) => `${r.resourceType()} ${r.url().replace(baseUrl, "").slice(0, 80)} (${((Date.now() - v.at) / 1000).toFixed(1)}s)`).join(" | ")}`);
  };
  const retiring = [];
  const retire = (x) => retiring.push(x);
  const closeRetired = async () => {
    while (retiring.length) await retiring.shift().close().catch(() => {});
  };
  const openPage = async (pg, url, label, expect = null) => {
    const r = await openLink(pg, url, { timeout: STEP_MS, base: baseUrl, expect, quiet: process.env.OPEN_QUIET === "0" ? null : () => quiet(label) });
    await closeRetired();
    if (r.unreported) record(label, "navigation unreported", "info", `${url.replace(baseUrl, "").replace(/token=[^&]+/, "token=…").slice(0, 100)}: the page arrived whole, and the browser never reported the navigation`);
    if (r.held.length) record(label, "load held", "info", `${url.replace(baseUrl, "").replace(/token=[^&]+/, "token=…").slice(0, 100)}: the page was drawn after ${(r.documentMs / 1000).toFixed(1)}s, and "load" had not fired 10s later; still loading: ${r.held.join(" | ")}`);
    return r.response;
  };
  const record = (profile, check, status, detail) => {
    results.push({ profile, check, status, detail });
    log(`applicant-journey: ${status.toUpperCase().padEnd(7)} ${profile}: ${check}: ${detail}`);
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "applicant-journey-"));
  const toneWav = writeWav(path.join(tmp, "voice.wav"));
  const silentWav = writeWav(path.join(tmp, "silence.wav"), { silent: true });
  const stamp = Date.now().toString(36);

  const profiles = [
    { label: "chromium 1440", engine: "chromium", context: { viewport: { width: 1440, height: 900 } }, ip: "192.0.2.11", voice: toneWav, keyboard: true, workWithUs: true, doors: true },
    { label: "chromium 390", engine: "chromium", context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, ip: "198.51.100.12", voice: silentWav, saveLater: true },
    { label: "webkit iPhone 13", engine: "webkit", context: { ...(pw.devices["iPhone 13"] ?? {}) }, ip: "203.0.113.13", spanish: true, workWithUs: true, doors: true },
    { label: "firefox 1280", engine: "firefox", context: { viewport: { width: 1280, height: 800 } }, ip: "192.0.2.14", optional: true },
  ].filter((p) => !only || only.includes(p.engine));

  let n = 0;
  for (const p of profiles) {
    n++;
    const args = p.engine === "chromium" && p.voice ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${p.voice}`] : [];
    let browser;
    try {
      browser = await pw[p.engine].launch({ args });
    } catch (e) {
      record(p.label, "launch", p.optional ? "skipped" : "failed", `the browser would not start: ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}`);
      continue;
    }
    const contextFor = async (locale = "en-US") => {
      const ctx = await browser.newContext({ ...p.context, extraHTTPHeaders: { "x-forwarded-for": p.ip }, locale });
      watchInFlight(ctx);
      if (p.engine === "chromium") await ctx.grantPermissions(["microphone"], { origin: baseUrl }).catch(() => {});
      return ctx;
    };
    try {
      await journeyFor(p, n);
    } catch (e) {
      record(p.label, "journey", "failed", `crashed: ${String(e?.message ?? e).split("\n").slice(0, 2).join(" | ").slice(0, 1500)}`);
    } finally {
      await closeRetired();
      await browser.close().catch(() => {});
    }

    async function journeyFor(p, n) {
      const opts = { baseUrl, timeoutMs: STEP_MS, token, entrancePass: null };
      const who = { name: `Test Applicant ${n}`, email: `test-applicant-${n}-${stamp}@example.com` };
      const ctx = await contextFor();
      const errors = [];
      ctx.on("page", (pg) => pg.on("pageerror", (e) => BENIGN.test(String(e?.message ?? e)) || errors.push(`${pg.url().replace(baseUrl, "")}: ${String(e?.message ?? e).slice(0, 200)}`)));
      const entered = await enterPortal(ctx, opts, `${p.engine}-${n}`);
      if (entered.status === "failed") record(p.label, "entrance", "failed", entered.detail);

      // OPEN_LOOP (temporary, not committed): the form in fresh tabs, as the journey now opens and retires them.
      if (process.env.OPEN_LOOP) {
        let lost = 0; const T0 = Date.now();
        for (let k = 0; k < Number(process.env.OPEN_LOOP); k++) {
          const tk = Date.now() - T0;
          const vp = await ctx.newPage();
          try { await openPage(vp, `${baseUrl}/propose-a-role?role=${encodeURIComponent(roleId)}&k=${k}`, p.label, "[data-open-proposal]"); }
          catch (e) { lost++; log(`OLOOP LOST ${k} at ${(tk / 1000).toFixed(1)}s: ${String(e?.message ?? e).slice(0, 300)}`); }
          retire(vp);
        }
        log(`OLOOP done: ${lost} lost in ${process.env.OPEN_LOOP}`);
        return;
      }
      // 1. Continue on an empty step names what is missing and takes the cursor there.
      {
        const page = await ctx.newPage();
        await openPage(page, `${baseUrl}/propose-a-role?role=${encodeURIComponent(roleId)}`, p.label, "[data-open-proposal]");
        const formUp = await page.locator("[data-open-proposal]").first().waitFor({ timeout: STEP_MS }).then(() => true, () => false);
        if (!formUp) {
          record(p.label, "apply page", "failed", `no application form was drawn: ${JSON.stringify(await whatIsDrawn(page))}`);
          return;
        }
        // The draft of an earlier walk in this context would fill the step: this page is fresh.
        await pressNext(page);
        await pressNext(page);
        const gaps = await gapsShown(page);
        const focus = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || "");
        if ((await stepNow(page)) === "about" && gaps.length) record(p.label, "validation", "passed", `Continue on an empty About you stayed and listed: ${gaps.slice(0, 4).join(" / ")}; the cursor is on ${focus}`);
        else record(p.label, "validation", "failed", `Continue on an empty About you went to ${await stepNow(page)} with ${gaps.length} gap line(s)`);
        retire(page);
      }

      // 2. Keyboard alone: Continue is reachable with Tab, and Enter on it walks on.
      if (p.keyboard) {
        const page = await ctx.newPage();
        await openPage(page, `${baseUrl}/propose-a-role?role=${encodeURIComponent(roleId)}`, p.label, "[data-open-proposal]");
        await page.locator("[data-open-proposal]").first().waitFor({ timeout: STEP_MS });
        let tabs = 0;
        for (; tabs < 80; tabs++) {
          await page.keyboard.press("Tab");
          if (await page.evaluate(() => document.activeElement?.hasAttribute("data-stone-next") ?? false)) break;
        }
        if (tabs >= 80) record(p.label, "keyboard", "failed", "80 presses of Tab never reached Continue");
        else {
          await page.keyboard.press("Enter");
          await page.waitForTimeout(300);
          const now = await stepNow(page);
          record(p.label, "keyboard", now === "about" ? "passed" : "failed", `Continue reached in ${tabs + 1} Tab presses; Enter on it went to ${now}`);
        }
        retire(page);
      }

      // 3. The application, walked and sent, with a refresh in the middle and a voice note where there is a microphone.
      const page = await ctx.newPage();
      await openPage(page, `${baseUrl}/propose-a-role?role=${encodeURIComponent(roleId)}`, p.label, "[data-open-proposal]");
      await page.locator("[data-open-proposal]").first().waitFor({ timeout: STEP_MS });
      let refreshed = false;
      let voiced = false;
      const walked = await walkAndSend(page, who, {
        onStep: async (step) => {
          if (step === "about" && p.voice && !voiced) {
            voiced = true;
            await voiceNote(page, p);
          }
          if (step === "value" && !refreshed) {
            refreshed = true;
            await page.reload({ waitUntil: "load" });
            await page.locator("[data-open-proposal]").first().waitFor({ timeout: STEP_MS });
            const back = await stepNow(page);
            const name = await page.locator("#propose-name").inputValue().catch(() => "");
            record(p.label, "draft", back === "value" && name === who.name ? "passed" : "failed", `after a refresh on Your value the page stood on ${back} with the name ${JSON.stringify(name)}`);
          }
        },
      });
      if (walked.ended !== "sent") {
        record(p.label, "apply", "failed", `the walk ended ${walked.ended} after ${walked.walked.join(", ")}; the page listed: ${walked.gaps.slice(0, 6).join(" / ") || "nothing"}; ${walked.why ?? ""}; drawn: ${JSON.stringify(await whatIsDrawn(page))}`);
        return;
      }
      if (walked.heldAtReview?.length) record(p.label, "after the refresh", "info", `Review held the send until: ${walked.heldAtReview.join(" / ")}`);
      const sentText = await page.locator("[data-threshold]").first().innerText();
      record(p.label, "apply", sentText.includes(who.email) ? "passed" : "failed", `sent after ${walked.walked.join(" > ")}; the screen says: ${sentText.replace(/\s+/g, " ").slice(0, 160)}`);
      retire(page);

      // 4. The confirm letter, opened on a fresh browser as from a phone's mail.
      const confirmLetter = await waitForLetter(mail, who.email, (l) => !!linkIn(l, "/propose-a-role/confirm"));
      if (!confirmLetter) {
        record(p.label, "confirm letter", "failed", `no letter with a confirm link reached ${who.email}; letters to it: ${lettersTo(mail, who.email).map((l) => l.subject).join(" | ") || "none"}`);
        return;
      }
      record(p.label, "confirm letter", "passed", `"${confirmLetter.subject}"`);
      const confirmUrl = linkIn(confirmLetter, "/propose-a-role/confirm").replace(/^https?:\/\/[^/]+/, baseUrl);
      const fresh = await contextFor();
      fresh.on("page", (pg) => pg.on("pageerror", (e) => BENIGN.test(String(e?.message ?? e)) || errors.push(`${pg.url().replace(baseUrl, "")}: ${String(e?.message ?? e).slice(0, 200)}`)));
      try {
        const cp = await fresh.newPage();
        await openPage(cp, confirmUrl, p.label, "[data-threshold]");
        const confirmed = await cp.locator("[data-threshold]").first().waitFor({ timeout: STEP_MS }).then(() => true, () => false);
        const drawn = await whatIsDrawn(cp);
        if (!confirmed) {
          record(p.label, "confirm", "failed", `the confirm link on a fresh browser drew no confirmation: ${JSON.stringify(drawn)}`);
          return;
        }
        const statusHref = await cp.locator("[data-status-link]").first().getAttribute("href").catch(() => null);
        // The three questions reach the reviewers' desk read (the Gate's card reads it), as the walker answered them.
        if (adminToken) {
          const desk = await fetch(`${baseUrl}/api/admin/open-proposals`, { headers: { Authorization: `Bearer ${adminToken}` } }).then((r) => r.json()).catch(() => null);
          const row = (desk?.proposals ?? []).find((x) => x && x.name === who.name);
          const ok = !!row && row.location?.choice === "nearby" && typeof row.experienceYears === "number" && row.wouldLive === "yes";
          record(p.label, "desk shows the three answers", ok ? "passed" : "failed", row ? `location ${JSON.stringify(row.location)}, years ${row.experienceYears}, would live ${row.wouldLive}` : "the proposal is not on the desk");
        }
        record(p.label, "confirm", "passed", `"${drawn.h1}"; a status link ${statusHref ? "is" : "is NOT"} on the screen`);
        // The same link opened again, as a person does from their mail a day later to find where things stand.
        {
          const again = await fresh.newPage();
          await openPage(again, confirmUrl, p.label, "h1");
          await again.waitForTimeout(2500);
          const d = await whatIsDrawn(again);
          // Since #2060 the words say the application may already be in; before it they only said to send again.
          const saysIn = /already with us|ya est[aá] con nosotros/i.test(d.text);
          const sendsOnly = !saysIn && /send your application again|env[ií]e su solicitud de nuevo/i.test(d.text);
          record(p.label, "confirm link twice", saysIn ? "passed" : sendsOnly ? "known" : "failed", `the second open says: "${d.h1}": ${d.text.slice(0, 260)}`);
          retire(again);
        }

        // 5. The status letter, and the applicant's own page from it, on a fresh browser too.
        const statusLetter = await waitForLetter(mail, who.email, (l) => !!linkIn(l, "/application-status/"));
        if (!statusLetter) record(p.label, "status letter", "failed", `no letter with a status link reached ${who.email}`);
        else record(p.label, "status letter", "passed", `"${statusLetter.subject}"`);
        const statusUrl = statusLetter ? linkIn(statusLetter, "/application-status/").replace(/^https?:\/\/[^/]+/, baseUrl) : statusHref ? baseUrl + statusHref : null;
        if (!statusUrl) return;
        const fresh2 = await contextFor();
        fresh2.on("page", (pg) => pg.on("pageerror", (e) => BENIGN.test(String(e?.message ?? e)) || errors.push(`${pg.url().replace(baseUrl, "")}: ${String(e?.message ?? e).slice(0, 200)}`)));
        try {
          const sp = await fresh2.newPage();
          await openPage(sp, statusUrl, p.label, "[data-withdraw], [data-application-step], [data-path-step]");
          const up = await sp.locator("[data-withdraw], [data-application-step], [data-path-step]").first().waitFor({ timeout: STEP_MS }).then(() => true, () => false);
          const sDrawn = await whatIsDrawn(sp);
          if (!up) {
            record(p.label, "status page", "failed", `the status link on a fresh browser drew: ${JSON.stringify(sDrawn)}`);
            return;
          }
          record(p.label, "status page", "passed", `"${sDrawn.h1}": ${sDrawn.text.slice(0, 160)}`);
          // A status link with its token cut short (a mail client that wraps the line): a plain word, never a crash.
          {
            const bad = await fresh2.newPage();
            await openPage(bad, statusUrl.replace(/token=([^&]{6})[^&]*/, "token=$1"), p.label, "input[type=email]");
            await bad.waitForTimeout(2500);
            const d = await whatIsDrawn(bad);
            record(p.label, "status link cut short", d.text.trim().length > 20 ? "passed" : "failed", `draws: "${d.h1}": ${d.text.slice(0, 200)}`);
            retire(bad);
          }

          // 6. Withdrawing, from the applicant's own page: asked once, then done, and still done after a reload.
          const open = sp.locator("[data-withdraw-open]").first();
          if (!(await open.count())) {
            record(p.label, "withdraw", "failed", "the status page offers no way to withdraw");
            return;
          }
          await open.click();
          await sp.locator("[data-withdraw-yes]").first().click();
          await sp.waitForTimeout(1500);
          const lettersBefore = lettersTo(mail, who.email).length;
          await sp.reload({ waitUntil: "load" });
          await sp.waitForTimeout(1500);
          const after = await whatIsDrawn(sp);
          const stillOffered = (await sp.locator("[data-withdraw-open]").count()) > 0;
          record(p.label, "withdraw", stillOffered ? "failed" : "passed", `after withdrawing and a reload: "${after.h1}": ${after.text.slice(0, 200)}${stillOffered ? " (Withdraw is still offered)" : ""}`);
          const withdrawLetter = await waitForLetter(mail, who.email, (l) => /withdr|retir/i.test(`${l.subject}`), 4000);
          // One receipt (the lead, 30 Nov 2026).
          record(p.label, "withdraw letter", withdrawLetter ? "passed" : "failed", withdrawLetter ? `"${withdrawLetter.subject}"` : `no letter says the withdrawal was received (${lettersBefore} letter(s) to the address in all)`);
          // Erasing their details (the lead, 30 Nov 2026): asked once, and then the link reads as closed and cleared.
          const erase = sp.locator("[data-erase-open]").first();
          if (!(await erase.count())) record(p.label, "erase", "failed", "the status page offers no way to erase the details");
          else {
            await erase.click();
            await sp.locator("[data-erase-yes]").first().click();
            const cleared = await sp.locator("[data-closed-link]").first().waitFor({ timeout: STEP_MS }).then(() => true, () => false);
            const now = await whatIsDrawn(sp);
            // Then the link opens nothing of theirs: the review keeps no link hash once cleared (clearReviewOf), so the
            // letter's link reads as one that matches nothing, and a signed link as closed. Either way, no step and no act.
            await sp.reload({ waitUntil: "load" });
            await sp.waitForTimeout(1500);
            const left = await sp.locator("[data-application-step], [data-withdraw-open], [data-erase-open]").count();
            const after = await whatIsDrawn(sp);
            record(p.label, "erase", cleared && left === 0 ? "passed" : "failed", `at once: ${now.text.slice(0, 120)}; after a reload: ${after.text.slice(0, 120)}${left ? ` (still drawn: ${left} of their steps or acts)` : ""}`);
          }
        } finally {
          retire(fresh2);
        }
      } finally {
        retire(fresh);
      }

      // 7. Spanish: the application in Spanish, walked to Review and sent, and its letter.
      if (p.spanish) {
        const es = { name: `Test Applicant ${n}b`, email: `test-applicant-${n}b-${stamp}@example.com` };
        // A browser set to Spanish, fresh, as a Spanish speaker's phone: the village has no ?lang= address, so the
        // language comes from the browser (client/src/i18n/LocaleProvider.tsx). Fresh, too, so nothing of the first
        // application is carried over into this one.
        const esCtx = await contextFor("es-CR");
        await enterPortal(esCtx, opts, `${p.engine}-${n}-es`);
        const ep = await esCtx.newPage();
        await openPage(ep, `${baseUrl}/propose-a-role?role=${encodeURIComponent(roleId)}`, p.label, "[data-open-proposal]");
        await ep.locator("[data-open-proposal]").first().waitFor({ timeout: STEP_MS });
        await ep.waitForTimeout(500);
        const h2 = (await ep.locator("[data-open-proposal] h2").first().innerText().catch(() => "")).replace(/\s+/g, " ");
        const lang = await ep.evaluate(() => document.documentElement.lang);
        record(p.label, "spanish page", /Paso 1 de 6/i.test(h2) ? "passed" : "failed", `html lang=${lang}; the first step reads "${h2}"`);
        const w = await walkAndSend(ep, es);
        if (w.ended !== "sent") record(p.label, "spanish apply", "failed", `the walk ended ${w.ended} after ${w.walked.join(", ")}: ${w.gaps.slice(0, 4).join(" / ")}`);
        else {
          const t = (await ep.locator("[data-threshold]").first().innerText()).replace(/\s+/g, " ").slice(0, 160);
          record(p.label, "spanish apply", /correo|Revisa/i.test(t) ? "passed" : "failed", `the sent screen says: ${t}`);
          const l = await waitForLetter(mail, es.email, (x) => !!linkIn(x, "/propose-a-role/confirm"));
          record(p.label, "spanish letter", !l ? "failed" : /^Confirm your/i.test(String(l.subject)) ? "failed" : "passed", l ? `"${l.subject}"` : "no confirm letter reached the address");
        }
        retire(esCtx);
      }

      // 7b. Save and finish later: the resume link on the screen and in a letter, opened on a fresh browser.
      if (p.saveLater) await saveLater(p, n);

      // 8. Work with us: the form filled and sent, and what the person sees after.
      if (p.workWithUs) await workWithUs(ctx, p, n);

      // 9. The other doors a visitor reaches: each draws without an error.
      for (const door of p.doors ? ["/resident", "/investor", "/roles", "/join", "/apply"] : []) {
        const dp = await ctx.newPage();
        const before = errors.length;
        const res = await openPage(dp, `${baseUrl}${door}`, p.label, "h1").catch(() => null);
        await dp.waitForTimeout(1200);
        const d = await whatIsDrawn(dp);
        const bad = !res || res.status() >= 400 || errors.length > before || d.h1 === "Off the trail";
        record(p.label, `door ${door}`, bad ? "failed" : "passed", `${res?.status() ?? "no answer"} at ${dp.url().replace(baseUrl, "")}: "${d.h1}"${errors.length > before ? `; errors: ${errors.slice(before).join(" | ")}` : ""}`);
        retire(dp);
      }

      record(p.label, "page errors", errors.length ? "failed" : "passed", errors.length ? errors.slice(0, 6).join(" | ") : "none on any page");
      retire(ctx);
    }

    /** A voice note on About you: record, stop, and read what the card says, the consent box among it. */
    async function voiceNote(page, p) {
      const rec = page.locator("[data-voice-record]:visible").first();
      if (!(await rec.count())) {
        record(p.label, "voice", "failed", "About you drew no Record on the voice card");
        return;
      }
      await rec.click();
      await page.waitForTimeout(3500);
      const stop = page.locator("[data-voice-stop]:visible").first();
      if (await stop.count()) await stop.click();
      await page.waitForTimeout(2000);
      const box = page.locator("[data-voice-consent] input[type=checkbox], input[type=checkbox][data-voice-consent]").first();
      const ticked = (await box.count()) ? await box.isChecked() : null;
      const takes = await page.locator("[data-voice-takes] li, [data-voice-takes] > *").count();
      const card = (await page.locator("[data-voice-invite]").first().innerText().catch(() => "")).replace(/\s+/g, " ");
      const heardNothing = (await page.locator("[data-voice-heard-nothing]:visible, [data-voice-no-words]:visible").count()) > 0;
      record(p.label, "voice", takes > 0 ? "passed" : "failed", `${takes} recording(s) listed after Stop; the consent box starts ${ticked === null ? "absent" : ticked ? "ticked" : "unticked"}; ${heardNothing ? "it says no words were heard" : "words or a field for them shown"}`);
      if (ticked === false) record(p.label, "voice consent", "info", `the box starts unticked on this base (PR #2052 would start it ticked); the card says: ${card.slice(card.indexOf("Keep my voice"), card.indexOf("Keep my voice") + 200)}`);
      // Clip one answer too, where the field offers it: the small record beside an answer.
      const clip = page.locator("[data-voice-clip-record]:visible").first();
      if (await clip.count()) {
        await clip.click();
        await page.waitForTimeout(2500);
        const cs = page.locator("[data-voice-clip-stop]:visible").first();
        if (await cs.count()) await cs.click();
        await page.waitForTimeout(1500);
        const clips = await page.locator("[data-voice-clip-take]").count();
        record(p.label, "answer clip", clips > 0 ? "passed" : "failed", `${clips} clip(s) beside the answer after Stop`);
      }
    }

    async function saveLater(p, n) {
      const who = { name: `Test Applicant ${n}s`, email: `test-applicant-${n}s-${stamp}@example.com` };
      const ctx = await contextFor();
      try {
        await enterPortal(ctx, { baseUrl, timeoutMs: STEP_MS, token, entrancePass: null }, `${p.engine}-${n}-save`);
        const page = await ctx.newPage();
        await openPage(page, `${baseUrl}/propose-a-role?role=${encodeURIComponent(roleId)}`, p.label, "[data-open-proposal]");
        await page.locator("[data-open-proposal]").first().waitFor({ timeout: STEP_MS });
        await pressNext(page);
        await fillStep(page, who);
        const button = page.locator("[data-save-later-button]:visible").first();
        if (!(await button.count())) {
          record(p.label, "save later", "failed", "About you offers no Save and finish later");
          return;
        }
        await button.click();
        const saved = await page.locator("[data-save-later-saved]:visible, [data-save-later-problem]:visible").first().waitFor({ timeout: STEP_MS }).then(() => true, () => false);
        const problem = (await page.locator("[data-save-later-problem]:visible").first().innerText().catch(() => "")).trim();
        const url = await page.locator("[data-resume-link]:visible").first().inputValue().catch(() => "");
        if (!saved || problem || !url) {
          record(p.label, "save later", "failed", `no resume link: ${problem || "nothing drawn after Save"}`);
          return;
        }
        const panel = (await page.locator("[data-save-later-saved]").first().innerText()).replace(/\s+/g, " ");
        record(p.label, "save later", "passed", `saved; the panel says: ${panel.slice(0, 200)}`);
        const letter = await waitForLetter(mail, who.email, (l) => /resume|propose-a-role|draft/i.test(`${l.text ?? ""}${l.html ?? ""}`), 8000);
        record(p.label, "save later letter", letter ? "passed" : "failed", letter ? `"${letter.subject}"` : "no letter with the resume link reached the address");
        const fresh = await contextFor();
        try {
          const rp = await fresh.newPage();
          const resume = url.replace(/^https?:\/\/[^/]+/, baseUrl);
          await openPage(rp, resume, p.label, "[data-open-proposal]");
          let up = await rp.locator("[data-open-proposal], [data-entrance] form").first().waitFor({ timeout: STEP_MS }).then(() => true, () => false);
          if (up && (await rp.locator("[data-entrance] form").count())) {
            // Since the lead's ruling of 30 Nov 2026 the link passes the entrance by its token (/api/entrance/resume-pass).
            record(p.label, "resume link meets the entrance", "failed", "a fresh browser opening the emailed resume link is asked to enter the portal first");
            const passed = await enterPortal(fresh, { baseUrl, timeoutMs: STEP_MS, token, entrancePass: null }, `${p.engine}-${n}-resume`);
            if (passed.status === "failed") record(p.label, "entrance", "failed", passed.detail);
            // The same address with only its fragment would not load again, so leave the page first.
            await rp.goto("about:blank");
            await openPage(rp, resume, p.label, "[data-open-proposal]");
          } else if (up) record(p.label, "resume link meets the entrance", "passed", "the emailed resume link opened the form on a fresh browser with no entrance");
          up = await rp.locator("[data-open-proposal]").first().waitFor({ timeout: STEP_MS }).then(() => true, () => false);
          // The words come back from the server a moment after the form draws.
          if (up) await rp.waitForFunction(() => (document.querySelector("#propose-name")?.value ?? "") !== "", null, { timeout: 10000 }).catch(() => {});
          const name = up ? await rp.locator("#propose-name").inputValue().catch(() => "") : "";
          const d = await whatIsDrawn(rp);
          record(p.label, "resume on a fresh browser", name === who.name ? "passed" : "failed", up ? `the form stands on ${await stepNow(rp)} with the name ${JSON.stringify(name)}` : `no form: ${JSON.stringify(d)}`);
        } finally {
          retire(fresh);
        }
      } finally {
        retire(ctx);
      }
    }

    async function workWithUs(ctx, p, n) {
      const wp = await ctx.newPage();
      await openPage(wp, `${baseUrl}/work-with-us`, p.label, "form:has(#work-name)");
      const form = wp.locator("form:has(#work-name)").first();
      const up = await form.waitFor({ timeout: STEP_MS }).then(() => true, () => false);
      if (!up) {
        record(p.label, "work with us", "failed", `no form drawn: ${JSON.stringify(await whatIsDrawn(wp))}`);
        retire(wp);
        return;
      }
      const email = `test-applicant-${n}w-${stamp}@example.com`;
      await wp.locator("#work-name").fill(`Test Applicant ${n}w`);
      await wp.locator("#work-email").fill(email);
      for (const t of await form.locator("textarea:visible, input[type=text]:visible").all()) {
        if (!(await t.inputValue().catch(() => "x"))) await t.fill("Test answer from the applicant journey suite. Never a real offer.").catch(() => {});
      }
      for (const c of await form.locator("input[type=checkbox]:visible").all()) await c.check().catch(() => {});
      // The three questions on every proposal: the first choice of each, and the years slider moved by its own input
      // event. Never a forced press or a page-level key: on the iPhone WebKit profile both land somewhere else (the
      // walker's tick() in scripts/lib/applyWalker.mjs says why).
      for (const q of ["location", "wouldLive"]) {
        const r = form.locator(`[data-place-question="${q}"] input[type=radio]`).first();
        const plain = await r.check({ timeout: 3000 }).then(() => true, () => false);
        if (!plain && !(await r.isChecked().catch(() => false))) await r.evaluate((el) => el.click()).catch(() => {});
      }
      const years = form.locator('[data-place-question="experienceYears"] input[type=range]').first();
      if (await years.count()) {
        await years
          .evaluate((el) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, "1");
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
          })
          .catch(() => {});
      }
      // The forms of reciprocity are toggles drawn as buttons in a grid: the first one, as a person would choose one.
      // A choice is a button with its title and its description; the microphone buttons beside the fields are not.
      const choice = form.locator("button[type=button]:has(span.font-semibold):has(p)").first();
      // A tap that cannot land is a defect for a person too, so its reason is kept (#2142 went red here with it thrown away).
      const missed = await choice.click({ timeout: 15000 }).then(() => "", (e) => tapMissed(choice, e));
      // Since #2073 each choice says whether it is pressed; before it, a screen reader heard nothing.
      const pressed = await choice.getAttribute("aria-pressed").catch(() => null);
      record(p.label, "work with us choice", pressed === "true" ? "passed" : pressed === null ? "known" : "failed", `the chosen form of reciprocity reads aria-pressed=${pressed}${missed ? `; the tap did not land: ${missed}` : ""}`);
      await form.locator("button[type=submit]").first().click();
      await wp.waitForTimeout(2500);
      const still = (await wp.locator("#work-name").count()) > 0;
      const d = await whatIsDrawn(wp);
      const err = (await wp.locator("form [role=alert], form .text-destructive:visible").allInnerTexts().catch(() => [])).join(" ").replace(/\s+/g, " ").slice(0, 200);
      record(p.label, "work with us", still ? "failed" : "passed", still ? `the form is still drawn after Send: ${err || d.text.slice(0, 160)}` : `after Send: "${d.h1}": ${d.text.slice(0, 160)}`);
      const l = await waitForLetter(mail, email, () => true, 4000);
      record(p.label, "work with us letter", "info", l ? `"${l.subject}"` : "no letter to the address");
      retire(wp);
    }
  }

  // Every letter in the whole run went to a test address and nowhere else.
  const stray = mail().filter((m) => (Array.isArray(m.body?.to) ? m.body.to : [m.body?.to]).some((t) => !/@example\.(com|test)\b|\.invalid\b/i.test(String(t))));
  record("all", "letters", stray.length ? "failed" : "passed", stray.length ? `a letter went to a non-test address: ${stray.map((m) => JSON.stringify(m.body.to)).join(", ")}` : `${mail().length} letter(s), every one to a test address`);
  fs.rmSync(tmp, { recursive: true, force: true });
  return results;
}
