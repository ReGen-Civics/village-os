// THROWAWAY: boots one build (root) as a seeded village on loopback, the way the rehearsal does.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import mysql from "mysql2/promise";
import { startMail, startAiStub, MAIL_KEY } from "../scripts/rehearsal/stubs.mjs";
import { seedVillage } from "../scripts/rehearsal/seed.mjs";

export const deps = createRequire(path.join(path.resolve(process.env.REHEARSAL_DEPS), "package.json"));
const SERVER = process.env.REHEARSAL_DB_SERVER;
export const OUT = path.resolve(".proof/out");
fs.mkdirSync(OUT, { recursive: true });

export async function village({ root, port, name }) {
  const schema = `village_rehearsal_${name}`;
  const admin = await mysql.createConnection(`${SERVER}/mysql`);
  await admin.query(`DROP DATABASE IF EXISTS \`${schema}\``); await admin.query(`CREATE DATABASE \`${schema}\``); await admin.end();
  const mail = await startMail(); const ai = await startAiStub(0);
  const data = path.join(OUT, `data-${name}`); fs.mkdirSync(data, { recursive: true });
  const base = `http://localhost:${port}`;
  const child = spawn(process.execPath, [path.join(root, "dist", "index.js")], { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NODE_ENV: "production", PORT: String(port), SCHEDULER_ENABLED: "0", DATA_DIR: data, DATABASE_URL: `${SERVER}/${schema}`, ADMIN_PASSWORD: "rehearsal-admin-not-real", AUTH_TOKEN_SECRET: "rehearsal-token-secret-not-a-real-secret", FRONTEND_URL: base, TRUSTED_PROXY_HOPS: "1", RESEND_API_BASE: mail.url, RESEND_API_KEY: MAIL_KEY, EMAIL_FROM: "Example Village <hello@village.example.test>", ANTHROPIC_API_KEY: "sk-rehearsal-stub", ANTHROPIC_BASE_URL: ai.url, FOUNDER_EMAILS: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", STRIPE_SECRET_KEY: "", FEEDBACK_HUB_URL: "", ERROR_WEBHOOK_URL: "" } });
  const log = fs.createWriteStream(path.join(OUT, `server-${name}.log`)); child.stdout.pipe(log); child.stderr.pipe(log);
  for (const until = Date.now() + 180_000; ; ) {
    if (child.exitCode !== null) throw new Error(`${name}: the server exited with ${child.exitCode}`);
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) break;
    if (Date.now() > until) throw new Error(`${name}: no health`);
    await new Promise((r) => setTimeout(r, 500));
  }
  const seed = await seedVillage({ base, dbUrl: `${SERVER}/${schema}`, adminPassword: "rehearsal-admin-not-real" });
  const api = async (method, route, body, token = seed.founder) => {
    const res = await fetch(base + route, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-forwarded-for": "10.201.0.1" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await res.json().catch(() => null);
    if (res.status >= 400) throw new Error(`${method} ${route} ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
    return json;
  };
  const dial = (key, value) => api("PUT", `/api/admin/variables/${key}`, { value });
  console.log(`PROOF ${name}: up at ${base}`);
  return { name, base, seed, mail, api, dial, stop: async () => { child.kill(); await mail.close().catch(() => {}); await ai.close().catch(() => {}); } };
}

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
let ip = 0;
/** A browser context of its own, with its own address, that can only reach this machine and the proof's media host. */
export async function context(browser, { token = null, locale = "en-GB", media = false, init = null, ...options } = {}) {
  ip++;
  const ctx = await browser.newContext({ ...PHONE, ...options, locale, ignoreHTTPSErrors: true, extraHTTPHeaders: { "Accept-Language": locale, "x-forwarded-for": `10.${90 + (ip >> 16)}.${(ip >> 8) & 255}.${(ip & 255) || 1}` } });
  await ctx.route("**/*", (r) => { const u = new URL(r.request().url()); return /^(data|blob):$/.test(u.protocol) || u.hostname === "localhost" || (media && u.hostname === "media.village.test") ? r.continue() : r.abort(); });
  if (token) await ctx.addInitScript((t) => { try { localStorage.setItem("village-auth-token", t); } catch {} }, token);
  if (init) await ctx.addInitScript(init);
  return ctx;
}
export const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
export const save = (file, data) => fs.writeFileSync(path.join(OUT, file), typeof data === "string" ? data : JSON.stringify(data, null, 1));
