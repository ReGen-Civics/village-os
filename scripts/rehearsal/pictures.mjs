/**
 * THROWAWAY, never for main: the new holder's profile an hour in, at 390 and 1440, by day and by night, in English and
 * in Spanish. The nightly walk draws her pages in English by day only.
 */
import path from "node:path";
import { settle } from "./page.mjs";
import { isLoopbackUrl } from "./guard.mjs";

const SIZE = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1440, height: 900 } },
};

export async function pictures(w, ctx) {
  const token = ctx.carry[`holder-${w.vp}`]?.token;
  for (const [lang, locale] of [["en", "en-GB"], ["es", "es-CR"]]) {
    for (const mode of ["light", "dark"]) {
      await w.step(`pictures in ${lang}, ${mode}`, async () => {
        if (!token) throw new Error("the holder never came this far");
        const seen = await w.browser.newContext({ ...SIZE[w.vp], locale, reducedMotion: "reduce", extraHTTPHeaders: { "Accept-Language": locale, "x-forwarded-for": w.ip } });
        await seen.route("**/*", (route) => (/^(data|blob):/.test(route.request().url()) || isLoopbackUrl(route.request().url()) ? route.continue() : route.abort()));
        await seen.addInitScript(([t, m, l]) => {
          localStorage.setItem("village-auth-token", t);
          localStorage.setItem("village-mode", m);
          localStorage.setItem("vos_locale", l);
          document.cookie = `vos_locale=${l}; path=/`;
        }, [token, mode, lang]);
        const page = await seen.newPage();
        for (const [name, hash] of [["today", ""], ["road", "#road"], ["roles", "#roles"]]) {
          await page.goto(`${ctx.base}/profile${hash}`, { waitUntil: "domcontentloaded" });
          await settle(page, 1500);
          await page.evaluate(async () => {
            for (let y = 0; y < document.body.scrollHeight; y += 700) {
              window.scrollTo(0, y);
              await new Promise((r) => setTimeout(r, 50));
            }
            window.scrollTo(0, 0);
          });
          await page.waitForTimeout(400);
          await page.screenshot({ path: path.join(w.shotsDir, `look-${w.vp}-${lang}-${mode}-${name}.png`), fullPage: true, animations: "disabled" });
        }
        await seen.close();
      });
    }
  }
}
