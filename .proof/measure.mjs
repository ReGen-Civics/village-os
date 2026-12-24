// THROWAWAY: Lighthouse, old build and new on the same machine, taking turns.
import { execFile } from "node:child_process"; import { promisify } from "node:util"; import fs from "node:fs"; import path from "node:path";
import { village, context, deps, median, save, OUT } from "./village.mjs"; import { media, backdrop, MAP } from "./media.mjs";
const run = promisify(execFile); const N = Number(process.env.RUNS || 3);
const chrome = deps("playwright").chromium.executablePath(); const cli = path.join(path.resolve(process.env.REHEARSAL_DEPS), "node_modules/lighthouse/cli/index.js");
const m = await media(); const V = {};
const BUILDS = [["before", "../before", 5881], ...(process.env.THEIRS ? [["theirs", "../theirs", 5883]] : []), ["after", ".", 5882]];
for (const [name, root, port] of BUILDS) V[name] = await village({ root, port, name });
// The same count for each build: every request the browser starts, from opening the address until ten seconds later, nobody touching anything.
const { chromium } = deps("playwright"); const SIZE = { "phone 390x844": { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, "desktop 1440x900": { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } };
async function count(at, label) { const b = await chromium.launch({ args: MAP }); for (const [form, size] of Object.entries(SIZE)) for (const v of Object.values(V)) { const ctx = await context(b, { ...size, media: true }); const page = await ctx.newPage(); const by = {}; let n = 0; page.on("request", (r) => { n++; by[r.resourceType()] = (by[r.resourceType()] ?? 0) + 1; }); await page.goto(v.base + at, { waitUntil: "commit" }); await page.waitForTimeout(10_000); console.log(`PROOF count, ${label}, ${form}, ${v.name}: ${n} requests before anyone touches it (${Object.entries(by).sort((x, y) => y[1] - x[1]).map(([k, c]) => `${c} ${k}`).join(", ")})`); await ctx.close(); } await b.close(); }
const all = [];
async function once(name, label, url, form, n) {
  const file = path.join(OUT, `lh-${name}-${label}-${form}-${n}.json`.replace(/[^\w.-]+/g, "_"));
  const flags = ["--headless=new", "--no-sandbox", "--lang=en-GB", ...MAP].map((x) => (x.includes(" ") ? x.replace(/=(.*)$/, '="$1"') : x)).join(" ");
  const file2 = path.join("/tmp", path.basename(file));
  await run(process.execPath, [cli, url, "--quiet", "--only-categories=performance,accessibility,best-practices,seo", ...(form === "desktop" ? ["--preset=desktop"] : []), "--output=json", `--output-path=${file2}`, `--chrome-flags=${flags}`, "--max-wait-for-load=45000"], { env: { ...process.env, CHROME_PATH: chrome }, maxBuffer: 1 << 26, timeout: 150_000 });
  const r = JSON.parse(fs.readFileSync(file2, "utf8")); const a = r.audits; const net = a["network-requests"]?.details?.items ?? [];
  const row = { name, label, form, n, score: Math.round(r.categories.performance.score * 100), fcp: a["first-contentful-paint"].numericValue, lcp: a["largest-contentful-paint"].numericValue, tbt: a["total-blocking-time"].numericValue, cls: a["cumulative-layout-shift"].numericValue, si: a["speed-index"].numericValue, requests: net.length, kb: Math.round(net.reduce((s, x) => s + (x.transferSize || 0), 0) / 1024), a11y: Math.round(r.categories.accessibility.score * 100), bp: Math.round(r.categories["best-practices"].score * 100), seo: Math.round(r.categories.seo.score * 100), warnings: r.runWarnings, final: r.finalDisplayedUrl };
  all.push(row); fs.copyFileSync(file2, file);
}
async function set(label, at, setup) {
  for (const v of Object.values(V)) await setup(v);
  for (const v of Object.values(V)) for (let i = 0; i < 3; i++) await fetch(v.base + at, { headers: { "x-forwarded-for": "10.99.0.1" } }); // warm
  for (const form of ["phone", "desktop"]) {
    for (let n = 1; n <= N; n++) for (const name of n % 2 ? Object.keys(V) : Object.keys(V).reverse()) await once(name, label, V[name].base + at, form, n).catch((e) => console.log(`PROOF ${name} ${label} ${form} ${n} failed: ${String(e.message).slice(0, 300)}`));
    for (const name of Object.keys(V)) { const r = all.filter((x) => x.name === name && x.label === label && x.form === form); if (!r.length) continue; const md = (k) => median(r.map((x) => x[k])); console.log(`PROOF ${label} | ${form} | ${name} | score ${md("score")} (${r.map((x) => x.score).join(", ")}) | first paint ${(md("fcp") / 1000).toFixed(2)} s | largest ${(md("lcp") / 1000).toFixed(2)} s | blocked ${Math.round(md("tbt"))} ms | shift ${md("cls").toFixed(3)} | requests ${md("requests")} | ${md("kb")} KB | a11y ${md("a11y")} bp ${md("bp")} seo ${md("seo")}`); }
  }
}
const door = async (v) => { await backdrop(v); await v.dial("entrance.required", true); };
if (process.env.PART === "wake") {
  await set("entrance with a picture and a film", "/", door); await count("/", "entrance with a picture and a film"); await set("a shared link to one role", "/roles/finance-steward", door);
} else if (process.env.PART === "final") {
  const film = "entrance with a picture and a film", plain = "entrance, plain", link = "a shared link to one role";
  await set(film, "/", door); await count("/", film); await set(link, "/roles/finance-steward", door); await count("/roles/finance-steward", link);
  await set(plain, "/", async (v) => { await v.dial("entrance.background_video", ""); await v.dial("entrance.background_poster", ""); }); await count("/", plain);
  await set("front page, no entrance", "/", async (v) => { await v.dial("entrance.required", false); }); await count("/", "front page, no entrance"); await set("/roles, no entrance", "/roles", async () => {}); await count("/roles", "/roles, no entrance");
} else if (process.env.PART === "shared") {
  await set("a shared link to one role, entrance with a film", "/roles/finance-steward", door);
  await set("a shared link to the quests, entrance with a film", "/quests", door);
  await count("/roles/finance-steward", "a shared link to one role"); await count("/quests", "a shared link to the quests");
} else {
  await set("entrance with a picture and a film", "/", door);
  await count("/", "entrance with a film");
  await set("entrance, plain", "/", async (v) => { await v.dial("entrance.background_video", ""); await v.dial("entrance.background_poster", ""); });
  await count("/", "entrance, plain");
}
save("lighthouse.json", all); for (const v of Object.values(V)) await v.stop(); m.stop(); process.exit(0);
