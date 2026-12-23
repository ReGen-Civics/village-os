// THROWAWAY: the entrance as a visitor meets it, and how it fills in during the first two seconds on a slow phone.
import fs from "node:fs"; import path from "node:path"; import { village, context, deps, OUT } from "./village.mjs"; import { media, backdrop, MAP } from "./media.mjs";
const { chromium } = deps("playwright"); const m = await media(); const b = await chromium.launch({ args: MAP }); const dir = path.join(OUT, "entrance"); fs.mkdirSync(dir, { recursive: true });
const SMALL = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const SIZES = { 390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 1440: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } };
for (const [name, root, port] of [["before", "../before", 5881], ["after", ".", 5882]]) {
  const v = await village({ root, port, name }); await v.dial("entrance.required", true);
  for (const behind of ["plain", "picture"]) {
    if (behind === "picture") await backdrop(v);
    for (const [w, size] of Object.entries(SIZES)) for (const mode of ["day", "night"]) for (const [lang, locale] of [["en", "en-GB"], ["es", "es-CR"]]) {
      const ctx = await context(b, { ...size, locale, media: true, colorScheme: mode === "night" ? "dark" : "light", init: mode === "night" ? `try{localStorage.setItem("village-mode","dark")}catch{}` : null });
      const page = await ctx.newPage(); await page.goto(`${v.base}/`); await page.locator("section[data-entrance] form").waitFor(); await page.waitForTimeout(3500);
      await page.screenshot({ path: path.join(dir, `${name}-${behind}-${w}-${mode}-${lang}.png`) });
      if (behind === "plain") await page.screenshot({ path: path.join(dir, `${name}-${behind}-${w}-${mode}-${lang}-full.png`), fullPage: true });
      await ctx.close();
    }
    // A small phone, on the front page and on a link to one role: the whole first screen, tab bar and all.
    for (const at of ["/", "/quests", "/roles/finance-steward"]) for (const mode of ["day", "night"]) for (const [lang, locale] of [["en", "en-GB"], ["es", "es-CR"]]) {
      const ctx = await context(b, { ...SMALL, locale, media: true, colorScheme: mode === "night" ? "dark" : "light", init: mode === "night" ? `try{localStorage.setItem("village-mode","dark")}catch{}` : null });
      const page = await ctx.newPage(); await page.goto(v.base + at); await page.locator("section[data-entrance] form").waitFor(); await page.waitForTimeout(2500); await page.screenshot({ path: path.join(dir, `${name}-${behind}-small${at.replace(/\W+/g, "-")}-${mode}-${lang}.png`) }); await ctx.close();
    }
    // The first seconds on a slow phone, one picture every 400 ms.
    const ctx = await context(b, { ...SIZES[390], media: true }); const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page); await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1638.4 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 }); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const frames = []; cdp.on("Page.screencastFrame", (f) => { frames.push([f.metadata.timestamp, f.data]); void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); }); await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, maxWidth: 195, maxHeight: 422, everyNthFrame: 1 });
    const t0 = Date.now() / 1000; await page.goto(`${v.base}/`, { waitUntil: "commit" }).catch(() => {}); await page.waitForTimeout(9000); await cdp.send("Page.stopScreencast").catch(() => {});
    for (let i = 0; i <= 16; i++) { const at = t0 + i * 0.5; const f = frames.filter(([t]) => t <= at).pop(); if (f) fs.writeFileSync(path.join(dir, `strip-${name}-${behind}-${String(i * 500).padStart(4, "0")}.jpg`), Buffer.from(f[1], "base64")); }
    const seen = await page.evaluate(() => ({ paint: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1), files: performance.getEntriesByType("resource").length })); console.log(`PROOF ${name} ${behind}, slow phone: first paint ${seen.paint} ms, ${seen.files} files asked for in 9 s untouched`); await ctx.close();
  }
  await v.stop();
}
await b.close(); m.stop(); process.exit(0);
