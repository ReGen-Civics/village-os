/**
 * THROWAWAY, never for main: the new holder's profile at 390 and 1440, by day and by night, in English and in Spanish.
 * The nightly walk draws her pages in English by day only.
 *
 *   openMoments / liveMoments   the moment her last agreement is aligned with: four pages open before it, each pressing
 *                               Align itself, and no page loaded again before its picture
 *   pictures                    her profile an hour in, and somebody seated in a role nobody has written a word for
 */
import path from "node:path";
import { settle } from "./page.mjs";
import { isLoopbackUrl } from "./guard.mjs";

const SIZE = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const EVERY = [["en", "en-GB"], ["es", "es-CR"]].flatMap(([lang, locale]) => ["light", "dark"].map((mode) => ({ lang, locale, mode })));

async function openAs(w, ctx, token, { lang, locale, mode }) {
  const seen = await w.browser.newContext({ ...SIZE[w.vp], locale, reducedMotion: "reduce", extraHTTPHeaders: { "Accept-Language": locale, "x-forwarded-for": w.ip } });
  await seen.route("**/*", (route) => (/^(data|blob):/.test(route.request().url()) || isLoopbackUrl(route.request().url()) ? route.continue() : route.abort()));
  await seen.addInitScript(([t, m, l]) => {
    localStorage.setItem("village-auth-token", t);
    localStorage.setItem("village-mode", m);
    localStorage.setItem("vos_locale", l);
    document.cookie = `vos_locale=${l}; path=/`;
  }, [token, mode, lang]);
  return seen;
}

/** Everything on the page drawn once, so nothing is still waiting to come into view. */
async function walkDown(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 700) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(400);
}
const whole = async (w, page, name) => {
  await walkDown(page);
  await page.screenshot({ path: path.join(w.shotsDir, `${name}.png`), fullPage: true, animations: "disabled" });
};
/** One part of the page, close up, cut from the whole page so the header that stays on screen never lies over it. */
const part = async (w, page, where, name) => {
  const box = page.locator(where).locator("visible=true").first();
  await box.waitFor({ timeout: 15_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  const at = await box.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const x = Math.max(0, r.left + window.scrollX - 12);
    const y = Math.max(0, r.top + window.scrollY - 12);
    return { x, y, width: Math.min(r.width + 24, document.documentElement.clientWidth - x), height: r.height + 24 };
  });
  await page.screenshot({ path: path.join(w.shotsDir, `${name}.png`), fullPage: true, clip: at, animations: "disabled" });
};

export async function openMoments(w, ctx, from) {
  const token = await from.evaluate(() => localStorage.getItem("village-auth-token"));
  const open = [];
  for (const as of EVERY) {
    const seen = await openAs(w, ctx, token, as);
    const page = await seen.newPage();
    await page.goto(`${ctx.base}/profile`, { waitUntil: "domcontentloaded" });
    await settle(page, 1200);
    await page.locator("[data-next-act]:visible").first().click();
    await page.locator("[data-align-button] button:visible").first().waitFor({ timeout: 15_000 });
    await page.evaluate(() => { window.__sameDocument = true; });
    open.push({ ...as, seen, page });
  }
  return open;
}

export async function liveMoments(w, open, password) {
  const said = [];
  for (const { lang, mode, seen, page } of open) {
    const name = `moment-${w.vp}-${lang}-${mode}`;
    if (lang === "en" && mode === "light") await page.screenshot({ path: path.join(w.shotsDir, `${name}-before.png`), animations: "disabled" });
    await page.locator("[data-align-button] button:visible").first().click();
    // The village asks that it is her, as it did on her own page.
    const field = page.locator("[data-reconfirm] input[type=password]:visible").first();
    if (await field.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
      await field.fill(password);
      await field.press("Enter");
    }
    await page.locator("[data-seat-days]:visible").first().waitFor({ timeout: 20_000 });
    await page.locator("[data-first-fourteen]:visible").first().waitFor({ timeout: 20_000 });
    await page.waitForFunction(() => [...document.querySelectorAll('[role="tab"]')].some((t) => /^Roles\D*1$/.test(t.innerText.replace(/\s+/g, " ").trim())), null, { timeout: 15_000 });
    await settle(page, 600);
    // What is in front of them the moment after the press, before they move.
    await page.screenshot({ path: path.join(w.shotsDir, `${name}-screen.png`), animations: "disabled" });
    await whole(w, page, name);
    if (!(await page.evaluate(() => window.__sameDocument === true))) throw new Error(`${name}: the page was loaded again before its picture`);
    said.push(name);
    await seen.close();
  }
  return said;
}

/** Somebody seated by the village itself: no application behind the role, and not a word written for it. */
async function seatedInAnUnwrittenRole(w, ctx) {
  let n = 0;
  const call = async (method, route, body, token) => {
    const res = await fetch(ctx.base + route, {
      method,
      headers: { "x-forwarded-for": `10.201.${w.vp === "phone" ? 1 : 2}.${++n}`, ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (res.status >= 400) throw new Error(`${method} ${route} answered ${res.status} ${JSON.stringify(json).slice(0, 200)}`);
    return json;
  };
  const F = ctx.seed.founder;
  ctx.carry.unwritten ??= (await call("POST", "/api/admin/org/roles", { name: "Path Keeper", circleId: "land", seats: 2 }, F)).id;
  const who = { email: `linden.${w.vp}@example.test`, name: "Linden Moss", password: "RehearsalMember123!" };
  const inv = await call("POST", "/api/invites", { email: who.email, name: who.name }, F);
  const invite = inv?.token ?? new URLSearchParams(String(inv?.path ?? "").split("?")[1] ?? "").get("invite");
  const reg = await call("POST", "/api/auth/register", { ...who, paths: ["resident"], invite });
  await call("POST", `/api/admin/org/roles/${ctx.carry.unwritten}/holders`, { userId: reg.user.id, action: "add" }, F);
  await call("PUT", "/api/me/companion-welcome", { beat: 0, status: "skipped" }, reg.token);
  return reg.token;
}

export async function pictures(w, ctx) {
  const token = ctx.carry[`holder-${w.vp}`]?.token;
  const roles = async (as, who, name, parts) => {
    const seen = await openAs(w, ctx, who, as);
    const page = await seen.newPage();
    const to = async (hash, picture) => {
      await page.goto(`${ctx.base}/profile${hash}`, { waitUntil: "domcontentloaded" });
      await settle(page, 1500);
      await whole(w, page, picture);
    };
    const at = `${w.vp}-${as.lang}-${as.mode}`;
    if (name === "look") {
      await to("", `look-${at}-today`);
      await to("#road", `look-${at}-road`);
    }
    await to("#roles", name === "look" ? `look-${at}-roles` : `bare-${at}`);
    for (const [where, what] of parts) await part(w, page, where, `${what}-${at}`);
    await seen.close();
  };
  for (const as of EVERY) {
    await w.step(`pictures in ${as.lang}, ${as.mode}`, async () => {
      if (!token) throw new Error("the holder never came this far");
      await roles(as, token, "look", [["[data-commitment-field]", "give-agreed"], ["[data-testid=coverage-role]", "bed"]]);
    });
  }
  let bare = null;
  await w.step("seat somebody in a role with nothing written", async () => {
    bare = await seatedInAnUnwrittenRole(w, ctx);
  });
  for (const as of EVERY) {
    await w.step(`nothing written, in ${as.lang}, ${as.mode}`, () => roles(as, bare, "bare", [["article.pc-rolecard", "bare-card"], ["[data-commitment-field]", "give-unsaid"]]));
  }
}
