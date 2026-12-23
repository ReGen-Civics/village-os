// THROWAWAY: Lighthouse, old build and new on the same machine, taking turns.
import { execFile } from "node:child_process"; import { promisify } from "node:util"; import fs from "node:fs"; import path from "node:path";
import { village, deps, median, save, OUT } from "./village.mjs"; import { media, backdrop, MAP } from "./media.mjs";
const run = promisify(execFile); const N = Number(process.env.RUNS || 3);
const chrome = deps("playwright").chromium.executablePath(); const cli = path.join(path.resolve(process.env.REHEARSAL_DEPS), "node_modules/lighthouse/cli/index.js");
const m = await media(); const V = {};
for (const [name, root, port] of [["before", "../before", 5881], ["after", ".", 5882]]) V[name] = await village({ root, port, name });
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
    for (let n = 1; n <= N; n++) for (const name of n % 2 ? ["before", "after"] : ["after", "before"]) await once(name, label, V[name].base + at, form, n).catch((e) => console.log(`PROOF ${name} ${label} ${form} ${n} failed: ${String(e.message).slice(0, 300)}`));
    for (const name of ["before", "after"]) { const r = all.filter((x) => x.name === name && x.label === label && x.form === form); if (!r.length) continue; const md = (k) => median(r.map((x) => x[k])); console.log(`PROOF ${label} | ${form} | ${name} | score ${md("score")} (${r.map((x) => x.score).join(", ")}) | first paint ${(md("fcp") / 1000).toFixed(2)} s | largest ${(md("lcp") / 1000).toFixed(2)} s | blocked ${Math.round(md("tbt"))} ms | shift ${md("cls").toFixed(3)} | requests ${md("requests")} | ${md("kb")} KB | a11y ${md("a11y")} bp ${md("bp")} seo ${md("seo")}`); }
  }
}
await set("entrance with a picture and a film", "/", async (v) => { await backdrop(v); await v.dial("entrance.required", true); });
await set("entrance, plain", "/", async (v) => { await v.dial("entrance.background_video", ""); await v.dial("entrance.background_poster", ""); });
await set("no entrance, front page", "/", async (v) => { await v.dial("entrance.required", false); });
await set("no entrance, /roles", "/roles", async () => {});
save("lighthouse.json", all); for (const v of Object.values(V)) await v.stop(); m.stop(); process.exit(0);
