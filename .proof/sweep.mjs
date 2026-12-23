// THROWAWAY: every route of the app, before and after, signed out and in, with the entrance off and on. Nobody touches anything.
import fs from "node:fs";
import { village, context, deps, median, save } from "./village.mjs";
const { chromium } = deps("playwright");
const app = fs.readFileSync("client/src/App.tsx", "utf8");
const PATHS = [...new Set([...app.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]))].map((p) => p.replace("/roles/:slug", "/roles/finance-steward").replace("/profile/:handle", "/profile/wren-alder").replace(/:[A-Za-z]+/g, "x")).sort();
const b = await chromium.launch();
const rows = {};
async function one(v, ids, who, token, path) {
  const ctx = await context(b, { token }); const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));
  const t0 = Date.now(); let row;
  try {
    await page.goto(v.base + path, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const corner = await page.waitForSelector("[data-mobile-fab]", { state: "attached", timeout: 12_000 }).then(() => Date.now() - t0, () => null);
    await page.waitForTimeout(700);
    const read = await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const odd = []; while (w.nextNode()) { const s = w.currentNode.data.trim(); if (/^[\w+/-]{6}$/.test(s)) odd.push(s); } return { at: location.pathname, title: document.title, h1: document.querySelector("h1")?.innerText.trim().slice(0, 80) ?? "", door: !!document.querySelector("section[data-entrance]"), words: (document.querySelector("main") ?? document.body).innerText.length, odd }; });
    row = { corner, ...read, raw: read.odd.filter((s) => ids.has(s)), errors }; delete row.odd;
  } catch (e) { row = { failed: String(e.message).split("\n")[0].slice(0, 160), errors }; }
  await ctx.close(); return row;
}
async function sweep(v, label, ids) {
  for (const [who, token] of [["visitor", null], ["member", v.seed.memberPhone]]) {
    const key = `${label} ${who}`; rows[key] = {}; const queue = [...PATHS];
    await Promise.all(Array.from({ length: 5 }, async () => { for (let p; (p = queue.shift()); ) rows[key][p] = await one(v, ids, who, token, p); }));
    const got = Object.values(rows[key]); const t = got.map((r) => r.corner).filter((x) => x !== null && x !== undefined);
    console.log(`PROOF ${key}: ${got.length} pages, corner on ${t.length}, median ${median(t)} ms, slowest ${Math.max(...t)} ms, entrance on ${got.filter((r) => r.door).length}, raw ids ${got.reduce((n, r) => n + (r.raw?.length ?? 0), 0)}, page errors ${got.reduce((n, r) => n + r.errors.length, 0)}, failed ${got.filter((r) => r.failed).length}`);
  }
}
for (const [name, root, port] of [["before", "../before", 5881], ["after", ".", 5882]]) {
  const v = await village({ root, port, name });
  const ids = new Set(Object.keys((await (await fetch(`${v.base}/api/i18n/catalog/es`)).json()).messages));
  await sweep(v, `${name}, no entrance,`, ids);
  await v.dial("entrance.required", true);
  await sweep(v, `${name}, entrance on,`, ids);
  await v.stop();
}
save("sweep.json", rows);
let odd = 0;
for (const mode of ["no entrance", "entrance on"]) for (const who of ["visitor", "member"]) for (const p of PATHS) {
  const x = rows[`before, ${mode}, ${who}`][p], y = rows[`after, ${mode}, ${who}`][p];
  const d = ["at", "title", "h1", "door"].filter((k) => x[k] !== y[k]).map((k) => `${k}: ${JSON.stringify(x[k])} > ${JSON.stringify(y[k])}`);
  if ((x.corner === null) !== (y.corner === null)) d.push(`corner: ${x.corner} > ${y.corner}`);
  if (y.raw?.length) d.push(`raw ids ${y.raw}`); if (y.errors.length > x.errors.length) d.push(`errors ${y.errors.join(" | ")}`); if (y.failed) d.push(y.failed);
  if (d.length) { odd++; console.log(`PROOF differs, ${mode}, ${who}, ${p}: ${d.join("; ")}`.slice(0, 420)); }
}
console.log(`PROOF ${PATHS.length} routes x 4 ways compared: ${odd} differ`);
const slow = Object.entries(rows["after, no entrance, visitor"]).concat(Object.entries(rows["after, no entrance, member"])).filter(([, r]) => r.corner > 4500).map(([p, r]) => `${p} ${r.corner}`);
console.log(`PROOF after, corner later than 4.5 s: ${slow.length} ${slow.join(", ")}`.slice(0, 1500));
await b.close(); process.exit(0);
