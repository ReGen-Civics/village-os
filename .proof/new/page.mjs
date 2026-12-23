/**
 * The browser side of the rehearsal: contexts at 390 and 1280, the per-page
 * checks, and the record each persona walk writes into.
 *
 * Playwright and axe-core are NOT dependencies of this repository. The runner
 * finds them in the folder REHEARSAL_DEPS names (a folder with a node_modules
 * holding `playwright` and `axe-core`), and the nightly workflow installs both
 * there. Without it the runner tries a plain `import("playwright")`.
 *
 * Every context aborts any request that leaves loopback and records it, so a
 * walk can never write to a real site, and a page that reaches out to one
 * says so in the summary.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isLoopbackUrl } from "./guard.mjs";
import { measureTapTargets, tapLine } from "./tapTargets.mjs";

export async function loadBrowserDeps() {
  const dir = process.env.REHEARSAL_DEPS;
  if (dir) {
    const req = createRequire(path.join(path.resolve(dir), "package.json"));
    return { chromium: req("playwright").chromium, axeSource: fs.readFileSync(req.resolve("axe-core/axe.min.js"), "utf8") };
  }
  const pw = await import("playwright");
  const req = createRequire(import.meta.url);
  return { chromium: pw.chromium, axeSource: fs.readFileSync(req.resolve("axe-core/axe.min.js"), "utf8") };
}

export const VIEWPORTS = {
  phone: { width: 390, options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  desktop: { width: 1280, options: { viewport: { width: 1280, height: 860 } } },
};

/** The axe rules the audit used: contrast, names, labels, landmarks and headings. */
const AXE_RULES = ["color-contrast", "button-name", "link-name", "label", "image-alt", "html-has-lang", "document-title", "aria-valid-attr-value", "nested-interactive", "select-name", "heading-order", "region"];

/** A walk takes about a minute. One that is still going after this long is standing still. */
export const WALK_LIMIT_MS = 5 * 60_000;

/**
 * One persona at one viewport. `walk.step(name, fn)` runs one act and records
 * pass or fail; `walk.look(name, opts)` checks the page and takes the shot.
 */
export class Walk {
  constructor({ browser, axeSource, persona, vp, shotsDir, base, locale = "en-GB", token = null, ip }) {
    Object.assign(this, { browser, axeSource, persona, vp, shotsDir, base, locale, token, ip });
    this.steps = [];
    this.pages = [];
    this.console = [];
    this.failedRequests = [];
    this.blockedExternal = [];
    this.stopped = false;
    /** The act or the look this walk is on, for the summary when it stands still. */
    this.doing = "open the browser";
  }

  /**
   * Walks one person's acts to their end, or to `limit`. A call into the page can wait for ever (a page that hangs, a
   * frame that never comes), and one such call used to take the whole night with it: no summary, no pictures, for
   * anybody. Now that person's walk fails, by the name of what it was doing, and the others go on. Answers whether it
   * came to its end.
   */
  async walk(run, ctx, limit = WALK_LIMIT_MS) {
    let clock;
    let late = false;
    const over = new Promise((r) => {
      clock = setTimeout(() => {
        late = true;
        r();
      }, limit);
    });
    const walking = (async () => run(this, ctx))().catch((e) => {
      // What a late walk still says when its browser closes under it is not a second finding.
      if (!late) this.steps.push({ name: "walk", ok: false, error: String(e?.message ?? e).slice(0, 300) });
    });
    await Promise.race([walking, over]);
    clearTimeout(clock);
    if (late) {
      this.stopped = true;
      this.steps.push({ name: this.doing, ok: false, error: `stood still: the walk was not over after ${Math.round(limit / 1000)} s` });
    }
    return !late;
  }

  async open() {
    const ctx = await this.browser.newContext({
      ...VIEWPORTS[this.vp].options,
      locale: this.locale,
      extraHTTPHeaders: { "Accept-Language": this.locale, "x-forwarded-for": this.ip },
    });
    await ctx.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("blob:") || isLoopbackUrl(url)) return route.continue();
      this.blockedExternal.push(`${route.request().method()} ${url.slice(0, 160)}`);
      return route.abort();
    });
    if (this.token) {
      await ctx.addInitScript((t) => {
        try {
          localStorage.setItem("village-auth-token", t);
        } catch {}
      }, this.token);
    }
    ctx.on("page", (p) => this.wire(p));
    this.ctx = ctx;
    this.page = await ctx.newPage();
    this.page.setDefaultTimeout(10_000);
    this.wire(this.page);
    watchForAStandstill(this);
    return this.page;
  }

  wire(page) {
    if (page.__rehearsalWired) return;
    page.__rehearsalWired = true;
    const where = () => {
      try {
        return new URL(page.url()).pathname;
      } catch {
        return page.url();
      }
    };
    page.on("console", (m) => {
      if (m.type() === "error") this.console.push(`${where()} :: ${m.text().slice(0, 240)}`);
    });
    page.on("pageerror", (e) => this.console.push(`${where()} :: page error ${String(e).slice(0, 240)}`));
    page.on("response", (r) => {
      if (r.status() >= 400 && !r.url().includes("favicon")) this.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
    });
    page.on("requestfailed", (r) => {
      const why = r.failure()?.errorText ?? "";
      if (!isLoopbackUrl(r.url())) return; // already recorded as blocked
      if (/ERR_ABORTED/.test(why) && r.method() === "GET") return; // navigation away
      this.failedRequests.push(`FAILED ${r.method()} ${new URL(r.url()).pathname} ${why}`);
    });
  }

  async goto(route) {
    await this.page.goto(this.base + route, { waitUntil: "domcontentloaded" });
    await settle(this.page);
  }

  /**
   * Runs one act. A failed act stops the rest of this walk (they depend on it);
   * the rest are recorded as not reached by `finish`.
   */
  async step(name, fn) {
    if (this.stopped) {
      this.steps.push({ name, ok: false, skipped: true });
      return undefined;
    }
    this.doing = name;
    const started = Date.now();
    try {
      const value = await fn(this.page);
      this.steps.push({ name, ok: true, ms: Date.now() - started });
      return value;
    } catch (e) {
      this.steps.push({ name, ok: false, ms: Date.now() - started, error: String(e?.message ?? e).split("\n")[0].slice(0, 300) });
      this.stopped = true;
      await this.shot(`FAILED-${slug(name)}`).catch(() => {});
      return undefined;
    }
  }

  /**
   * A full-page picture takes the page's touch screen away until the next page load (Playwright 1.63), so a page reached
   * by a link inside the app was drawn, and measured, as with a mouse: /training/steward's breadcrumb read 24px tall.
   */
  async touchAgain() {
    this.cdp ??= await this.ctx.newCDPSession(this.page);
    await this.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await this.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  }

  /** The screenshot name: persona, viewport, then the look's own name. */
  shotName(name) {
    return `${this.persona}-${this.vp}-${slug(name)}`;
  }

  async shot(name, { full = true } = {}) {
    const file = path.join(this.shotsDir, `${this.shotName(name)}.png`);
    await this.page.screenshot({ path: file, fullPage: full, animations: "disabled", caret: "hide" });
    if (full && this.vp === "phone") await this.touchAgain();
    return file;
  }

  /**
   * Checks the page as it stands and takes the screenshot. `next` is a locator
   * for the act this person is about to press, so the phone check can ask
   * whether it sits within thumb reach. `journey` marks a page of the joining
   * journey, where the desktop check asks whether the layout is only the phone
   * column stretched.
   */
  async look(name, { next = null, journey = true, full = true, meets = null } = {}) {
    if (this.stopped) return;
    this.doing = `look at the page "${name}"`;
    const page = this.page;
    await settle(page);
    const rec = { name, shot: this.shotName(name), path: safePath(page.url()) };
    rec.overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
    rec.axe = await this.axe();
    rec.findings = [];
    if (rec.overflow > 1) rec.findings.push({ kind: "sideways-scroll", detail: `the page scrolls sideways by ${rec.overflow}px` });
    if (this.vp === "phone") {
      // A target reported once in this walk (the footer, the menu) is not reported again.
      this.seenSmall ??= new Set();
      const taps = await measureTapTargets(page).catch((e) => {
        rec.findings.push({ kind: "not-measured", fails: true, detail: "the tap targets could not be measured", samples: [String(e?.message ?? e).split("\n")[0].slice(0, 200)] });
        return { measured: 0, small: [], overlaps: [] };
      });
      rec.tapTargets = taps.measured;
      const fresh = (list) => list.map(tapLine).filter((line) => !this.seenSmall.has(line) && this.seenSmall.add(line));
      const small = fresh(taps.small);
      if (small.length) rec.findings.push({ kind: "small-targets", fails: true, detail: `${small.length} tap target(s) give a finger less than 44px`, samples: small });
      const over = fresh(taps.overlaps);
      if (over.length) rec.findings.push({ kind: "tap-overlap", detail: `${over.length} tap target(s) reach over a neighbour`, samples: over });
      // A control this look is here to measure. Gone from the page, it would be passed over without a word.
      if (meets && !(await meets.first().isVisible())) {
        rec.findings.push({ kind: "not-measured", fails: true, detail: "a control to measure is gone", samples: [`${meets} is not on this page any more, so nothing measures it: point the look at where it lives now`] });
      }
      if (next) {
        const reach = await thumbReach(page, next);
        if (reach) rec.findings.push({ kind: "thumb-reach", detail: reach });
      }
    } else if (journey) {
      const col = await columnSpan(page);
      if (col && col.span < 600) rec.findings.push({ kind: "stretched-phone", detail: `the content spans ${col.span}px of ${col.viewport}px with nothing beside it` });
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await this.shot(name, { full });
    this.pages.push(rec);
  }

  async axe() {
    const page = this.page;
    // The village's CSP refuses an inline <script>, so addScriptTag never ran axe and every
    // page read "axe-error" (counted as 0). evaluate() runs outside the page's CSP.
    await page.evaluate(this.axeSource).catch(() => {});
    // Read the page at rest: a card below the fold waits at 40% opacity until it scrolls in (`.m-germ`), and axe, which
    // never scrolls, read that as faint words. Asking for less motion draws every card as a person meets it.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(200);
    const found = await page
      .evaluate(async (rules) => {
        const r = await window.axe.run(document, { runOnly: { type: "rule", values: rules } });
        // The first few nodes' selectors, so a finding names where to look.
        return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
      }, AXE_RULES)
      .catch((e) => [{ id: "axe-error", impact: "unknown", nodes: 0, error: String(e).slice(0, 160) }]);
    await page.emulateMedia({ reducedMotion: null });
    return found;
  }

  async finish() {
    // A browser window that stands still may not close either, and nobody waits for it.
    await Promise.race([this.ctx?.close().catch(() => {}), new Promise((r) => setTimeout(r, 10_000).unref())]);
    return {
      persona: this.persona,
      vp: this.vp,
      width: VIEWPORTS[this.vp].width,
      steps: this.steps,
      pages: this.pages,
      console: this.console,
      failedRequests: this.failedRequests,
      blockedExternal: [...new Set(this.blockedExternal)],
    };
  }
}

export function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

/** The path and query of a URL, with any token in the query cut out. */
function safePath(url) {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/token|invite|key/i.test(k)) u.searchParams.set(k, "…");
    return u.pathname + (u.search ? u.search : "");
  } catch {
    return url;
  }
}

export async function settle(page, ms = 600) {
  try {
    await page.waitForLoadState("networkidle", { timeout: 8000 });
  } catch {}
  await page.waitForTimeout(ms);
}

/**
 * The phone's next act should sit where a thumb reaches: kept on screen
 * (sticky or fixed), or in the lower part of the first screen. Measured from
 * the top of the page, the way a person arrives. Returns a sentence when it is
 * out of reach, or null.
 */
async function thumbReach(page, locator) {
  const el = locator.first();
  if (!(await el.count())) return "the next act was not found on the page";
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  const info = await el.evaluate((node) => {
    let n = node;
    let pinned = false;
    while (n && n !== document.body) {
      const p = getComputedStyle(n).position;
      if (p === "fixed" || p === "sticky") pinned = true;
      n = n.parentElement;
    }
    const r = node.getBoundingClientRect();
    return { pinned, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight };
  });
  if (info.pinned && info.bottom <= info.vh && info.top >= 0) return null;
  if (info.top >= info.vh * 0.4 && info.bottom <= info.vh) return null;
  if (info.top > info.vh) return `the next act starts ${info.top}px down the page, ${Math.round(info.top / info.vh)} screens below where a person arrives, and is not kept on screen`;
  if (info.bottom > info.vh) return `the next act is cut off by the foot of the first screen (y=${info.top}px to ${info.bottom}px of ${info.vh}px)`;
  return `the next act sits at the top of the screen (y=${info.top}px of ${info.vh}px), out of a thumb's reach`;
}

/**
 * How wide the page's content really is at desktop width: the span from the
 * leftmost to the rightmost visible piece of text or control inside <main>.
 * A span under 600px means one narrow column with nothing beside it.
 */
async function columnSpan(page) {
  return page.evaluate(() => {
    const root = document.querySelector("main") || document.body;
    let left = Infinity;
    let right = -Infinity;
    for (const el of root.querySelectorAll("h1,h2,h3,p,li,label,button,a,input,textarea,select,img,svg,figure")) {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.position === "fixed") continue;
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
    }
    if (!Number.isFinite(left)) return null;
    return { span: Math.round(right - left), viewport: document.documentElement.clientWidth };
  });
}

// THROWAWAY: which call never came back, and what the page is doing meanwhile.
function watchForAStandstill(w) {
  const page = w.page; let doing = "", since = Date.now(), told = false; const mark = (x) => { doing = x; since = Date.now(); };
  for (const k of ["goto", "evaluate", "emulateMedia", "screenshot", "waitForTimeout", "waitForLoadState"]) { const f = page[k].bind(page); page[k] = async (...a) => { const what = `page.${k} ${typeof a[0] === "function" ? String(a[0]).replace(/\s+/g, " ").slice(0, 80) : JSON.stringify(a[0] ?? "").slice(0, 60)}`; mark(what); try { return await f(...a); } finally { mark(`after ${what}`); } }; }
  const clock = setInterval(async () => { if (told || Date.now() - since < 45_000) return; told = true; clearInterval(clock);
    console.log(`[rehearsal] PROOF STANDSTILL ${w.persona} at ${w.vp}, pages done ${w.pages.map((p) => p.name)}, at: ${doing}`);
    try { const cdp = await w.ctx.newCDPSession(page); const ask = async (x) => Promise.race([cdp.send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true }).then((r) => JSON.stringify(r.result?.value ?? r.exceptionDetails?.text)), new Promise((r) => setTimeout(() => r("no answer"), 5000))]);
      console.log(`[rehearsal] PROOF   the page answers: ${await ask("1+1")}; it is ${await ask("document.visibilityState")}; a timer fires: ${await ask("new Promise((r) => setTimeout(() => r('yes'), 300))")}; a frame comes: ${await ask("new Promise((r) => requestAnimationFrame(() => r('yes')))")}`);
      await cdp.send("Page.bringToFront").catch(() => {}); console.log(`[rehearsal] PROOF   brought to the front, a frame comes: ${await ask("new Promise((r) => requestAnimationFrame(() => r('yes')))")}`);
      const shot = await Promise.race([cdp.send("Page.captureScreenshot").then(() => "yes"), new Promise((r) => setTimeout(() => r("no answer"), 8000))]); console.log(`[rehearsal] PROOF   a picture can be taken: ${shot}; after it a frame comes: ${await ask("new Promise((r) => requestAnimationFrame(() => r('yes')))")}`);
    } catch (e) { console.log(`[rehearsal] PROOF   could not look: ${String(e.message).split("\n")[0].slice(0, 160)}`); } }, 5000);
  clock.unref?.();
}
