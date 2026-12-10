/**
 * READ A VILLAGE'S PUBLIC ROLES INTO A SNAPSHOT FILE, FOR THE ROLES REHEARSAL VILLAGE (scripts/rehearsal/roles-village.mjs).
 *
 *   node scripts/rehearsal/roles-snapshot.mjs --source https://village.example --out roles-snapshot.json
 *
 * READS ONLY. Every request this file makes is a GET, built in one place (`get` below), and nothing else is ever sent:
 * no form, no entry, no sign-in. The reads are the ones any visitor's browser makes on /roles and a role's page:
 *
 *   GET /api/org                       the circles and the roles list, with each role's card parameters
 *   GET /api/org/founding-team         the founding team's roles, their sections and the village's pay words
 *   GET /api/org/role-card/:id         each listed role's full card (sections, shared words, pay words)
 *   GET /api/open-proposals/form       the application form's roles, ways to get to know us, first cycle and goals
 *
 * each once in English and once in Spanish (the `x-village-locale` header the client sends), so the rehearsal village
 * can lay the village's approved Spanish over its copy by matching English to Spanish (roles-village.mjs).
 *
 * A village that keeps a portal entrance answers these reads 401 to a stranger. Entering the portal would write a
 * visitor record on that village, so this script never does it. Give it one of:
 *   ROLES_SOURCE_PASS    the village's own entrance pass (Admin, Integrations), sent as `x-entrance-pass`
 *   ROLES_SOURCE_COOKIE  a `vos_portal=...` cookie from a browser that has already entered
 * or snapshot the four reads some other read-only way and hand roles-village.mjs the file.
 */
import fs from "node:fs";

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};

const SOURCE = String(opt("source", "") || "").replace(/\/+$/, "");
const OUT = opt("out", "roles-snapshot.json");
const LOCALES = ["en", "es"];

export async function get(base, route, locale, headers = {}) {
  const res = await fetch(base + route, {
    method: "GET",
    headers: {
      accept: "application/json",
      ...(locale && locale !== "en" ? { "x-village-locale": locale } : {}),
      ...(process.env.ROLES_SOURCE_PASS ? { "x-entrance-pass": process.env.ROLES_SOURCE_PASS } : {}),
      ...(process.env.ROLES_SOURCE_COOKIE ? { cookie: process.env.ROLES_SOURCE_COOKIE } : {}),
      ...headers,
    },
    redirect: "error",
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new Error(`GET ${route} (${locale}) answered ${res.status}: ${text.slice(0, 200)}`);
  return json;
}

export async function snapshot(base) {
  const out = { source: base, fetchedAt: new Date().toISOString(), org: {}, foundingTeam: {}, form: {}, cards: {} };
  for (const l of LOCALES) {
    out.org[l] = await get(base, "/api/org", l);
    out.foundingTeam[l] = await get(base, "/api/org/founding-team", l);
    out.form[l] = await get(base, "/api/open-proposals/form", l).catch((e) => ({ error: String(e.message) }));
  }
  const roles = (out.org.en?.roles ?? []).filter((r) => !r.isExample);
  for (const r of roles) {
    out.cards[r.id] = {};
    for (const l of LOCALES) {
      out.cards[r.id][l] = await get(base, `/api/org/role-card/${encodeURIComponent(r.id)}`, l).catch((e) => ({ error: String(e.message) }));
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/").replace(/^\/?/, "/")}` || process.argv[1]?.endsWith("roles-snapshot.mjs")) {
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(SOURCE)) {
    console.error("roles-snapshot: give --source https://<village host>");
    process.exit(2);
  }
  snapshot(SOURCE).then(
    (s) => {
      fs.writeFileSync(OUT, JSON.stringify(s, null, 1));
      console.log(`roles-snapshot: ${Object.keys(s.cards).length} roles from ${SOURCE} written to ${OUT}`);
    },
    (e) => {
      console.error("roles-snapshot:", e.message);
      process.exit(1);
    },
  );
}
