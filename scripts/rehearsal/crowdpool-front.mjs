/**
 * THE FRONT DOOR OF A WALKABLE REHEARSAL VILLAGE (R46: a person walks the rehearsal in their own browser).
 *
 * The village has no sign-in link for a member: a member signs in with a password, and the session lives in the
 * browser's storage under the village's own address. So a link printed in a terminal cannot sign anybody in by
 * itself. The front door can: it stands on a fixed loopback port in front of the village server, passes every
 * request through unchanged, and adds a few pages of its own under FRONT_PREFIX:
 *
 *   /__rehearsal/                 who to walk as, with one link each, and where the captured letters are
 *   /__rehearsal/as/<key>         signs this browser in as that test account (a fresh sign-in through the village's
 *                                 own /api/auth/login), then opens the page that account starts on
 *   /__rehearsal/out              signs this browser out (clears this address's storage)
 *   /__rehearsal/outbox/          every letter the village sent, captured and never sent (outbox.mjs writes them)
 *
 * Because those pages share the village's address, the session they write is the one the app reads, and the letters'
 * own links (FRONTEND_URL is the front door's address) come back through the same door.
 *
 * WHAT IT CHANGES. Nothing in the app: no product file is touched, and every other path is proxied as it came, with
 * the browser's Host kept (the server compares an Origin with FRONTEND_URL, which is this address) and the caller's
 * address added to X-Forwarded-For (the village runs with TRUSTED_PROXY_HOPS=1, as it does live behind its host).
 *
 * THE GUARDS. It listens on 127.0.0.1 only, its target must be loopback, the accounts are the rehearsal's own TEST
 * DATA on a scratch schema, and the outbox is served only by a plain file name from its own folder.
 */
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { assertLocalBase } from "./guard.mjs";

export const FRONT_PREFIX = "/__rehearsal";

/** Where the app keeps a member's session (client/src/lib/gameApi.ts TOKEN_KEY). */
export const TOKEN_KEY = "village-auth-token";

/** The Store's Crowdpool room, where the steward and the second key work. */
export const ROOM_PATH = "/admin?place=store&view=crowdpool";

/**
 * Who to walk as. The first three are Rye's three journeys, in his words and order: just cash; cash, roles,
 * equipment and more; just roles. Then the people who answer them.
 */
export const WALK_ACCOUNTS = [
  { key: "cashOnly", journey: "1. Giving just cash", lands: "campaign" },
  { key: "mixed", journey: "2. Giving cash, roles, equipment and more", lands: "campaign" },
  { key: "rolesOnly", journey: "3. Giving just roles", lands: "campaign" },
  { key: "steward", journey: "The steward: shortlist, accept, deliveries (the Store's Crowdpool room)", lands: "room" },
  { key: "signer", journey: "The second key on cash (the Store's Crowdpool room)", lands: "room" },
  { key: "admin", journey: "The village's founder and admin", lands: "admin" },
];

/** The page an account starts on. */
export function landingFor(lands, slug) {
  if (lands === "room") return ROOM_PATH;
  if (lands === "admin") return "/admin";
  return `/crowdpool/${encodeURIComponent(slug)}`;
}

/** A path on this site and nothing else: one leading slash, no scheme, no second slash or backslash after it. */
export function sameSitePath(next, fallback = "/") {
  const s = typeof next === "string" ? next : "";
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || /[\u0000-\u001f]/.test(s)) return fallback;
  return s;
}

/** One row per account the village has, in WALK_ACCOUNTS' order, each with its sign-in link. */
export function walkLinks(origin, people, slug) {
  return WALK_ACCOUNTS.filter((a) => people?.[a.key]).map((a) => ({
    key: a.key,
    journey: a.journey,
    name: people[a.key].name ?? a.key,
    email: people[a.key].email ?? null,
    signIn: `${origin}${FRONT_PREFIX}/as/${a.key}`,
    lands: `${origin}${landingFor(a.lands, slug)}`,
  }));
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** A value as a script literal that can never close its script element. */
const lit = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

/**
 * The page that signs this browser in. It clears what the last account left on this address first, because each
 * account is a different person arriving on their own device, then writes the session and opens `next`.
 */
export function signInPage({ token, next, name }) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Signing in as ${esc(name)}</title></head><body style="font:16px system-ui,sans-serif;padding:24px"><p>Signing in as ${esc(name)} (TEST DATA)...</p><script>try{localStorage.clear();sessionStorage.clear();}catch(e){}localStorage.setItem(${lit(TOKEN_KEY)},${lit(token)});location.replace(${lit(next)});</script></body></html>`;
}

/** The front door's own index: who to walk as, and where the letters are. */
export function indexPage({ links, facts = {} }) {
  const rows = links.map((l) => `<tr><td>${esc(l.journey)}</td><td>${esc(l.name)}<br><small>${esc(l.email)}</small></td><td><a href="${esc(l.signIn)}">Sign in as ${esc(l.name)}</a></td></tr>`).join("");
  const fact = Object.entries(facts).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `<li>${esc(k)}: ${esc(v)}</li>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Rehearsal village (TEST DATA)</title></head><body style="font:15px system-ui,sans-serif;padding:24px;max-width:960px">
<h1>Rehearsal village (TEST DATA)</h1>
<p>Every account here is a test account on a scratch database. No letter leaves this machine: each one is captured in the <a href="${FRONT_PREFIX}/outbox/">outbox</a>, and its links come back here.</p>
<table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>Walk</th><th>Account</th><th>Link</th></tr>${rows}</table>
<p><a href="${FRONT_PREFIX}/out">Sign this browser out</a> &middot; <a href="${FRONT_PREFIX}/outbox/">Letters sent</a></p>
<ul>${fact}</ul></body></html>`;
}

/** A file the outbox wrote, by its plain name, or null. Never a path: no slash, no dot-dot, no hidden file. */
export function outboxFile(dir, name) {
  const n = name === "" ? "index.html" : name;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.(html|json)$/.test(n) || n.includes("..")) return null;
  const p = path.resolve(dir, n);
  return path.dirname(p) === path.resolve(dir) && fs.existsSync(p) ? p : null;
}

async function freshToken(target, cred) {
  try {
    const res = await fetch(`${target}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: cred.email, password: cred.password }) });
    const body = await res.json().catch(() => null);
    return res.ok && typeof body?.token === "string" ? body.token : null;
  } catch {
    return null;
  }
}

function send(res, status, type, body) {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
}

function forwardedFor(req) {
  const prior = req.headers["x-forwarded-for"];
  const me = req.socket.remoteAddress ?? "127.0.0.1";
  return prior ? `${prior}, ${me}` : me;
}

function proxy(req, res, t) {
  const headers = { ...req.headers, "x-forwarded-for": forwardedFor(req), "x-forwarded-proto": "http" };
  const up = http.request({ hostname: t.hostname, port: t.port, method: req.method, path: req.url, headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on("error", (e) => {
    if (!res.headersSent) send(res, 502, "text/plain; charset=utf-8", `the rehearsal village did not answer: ${e.message}`);
    else res.destroy();
  });
  req.pipe(up);
}

function tunnel(req, socket, head, t) {
  const up = net.connect(Number(t.port), t.hostname, () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    up.write(`${lines.join("\r\n")}\r\nX-Forwarded-For: ${forwardedFor(req)}\r\n\r\n`);
    if (head?.length) up.write(head);
    socket.pipe(up).pipe(socket);
  });
  up.on("error", () => socket.destroy());
  socket.on("error", () => up.destroy());
}

/**
 * Starts the front door. `accounts` maps a WALK_ACCOUNTS key to { name, email, password, token }: the password signs
 * in fresh on each click (a session the app signed out stays dead), the token is the fallback when that is refused.
 * Resolves to { url, close }.
 */
export function startFront({ port, target, accounts, slug, outboxDir, facts = {}, log = () => {} }) {
  assertLocalBase(target);
  const t = new URL(target);
  let origin = `http://127.0.0.1:${port}`;
  let links = walkLinks(origin, accounts, slug);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", origin);
    if (!url.pathname.startsWith(FRONT_PREFIX)) return proxy(req, res, t);
    const rest = url.pathname.slice(FRONT_PREFIX.length).replace(/^\/+/, "");
    if (rest === "") return send(res, 200, "text/html; charset=utf-8", indexPage({ links, facts }));
    if (rest === "out") return send(res, 200, "text/html; charset=utf-8", `<!doctype html><meta charset="utf-8"><script>try{localStorage.clear();sessionStorage.clear();}catch(e){}location.replace(${lit(`${FRONT_PREFIX}/`)});</script>`);
    if (rest.startsWith("as/")) {
      const key = rest.slice(3);
      const who = Object.hasOwn(accounts ?? {}, key) ? accounts[key] : null;
      if (!who) return send(res, 404, "text/plain; charset=utf-8", `no test account "${key}"`);
      const token = (await freshToken(target, who)) ?? who.token ?? null;
      if (!token) return send(res, 502, "text/plain; charset=utf-8", `could not sign in as ${who.name ?? key}: the village refused the sign-in and the stand-up holds no session for them`);
      const spec = WALK_ACCOUNTS.find((a) => a.key === key);
      const next = sameSitePath(url.searchParams.get("next"), landingFor(spec?.lands ?? "campaign", slug));
      log(`[front] signed in as ${who.name ?? key}, to ${next}`);
      return send(res, 200, "text/html; charset=utf-8", signInPage({ token, next, name: who.name ?? key }));
    }
    if (rest === "outbox") {
      res.writeHead(302, { location: `${FRONT_PREFIX}/outbox/` });
      return res.end();
    }
    if (rest.startsWith("outbox/")) {
      const file = outboxDir ? outboxFile(outboxDir, decodeURIComponent(rest.slice(7))) : null;
      if (!file) return send(res, 404, "text/plain; charset=utf-8", rest === "outbox/" ? "no letter has been sent yet" : "no such letter");
      return send(res, 200, file.endsWith(".json") ? "application/json; charset=utf-8" : "text/html; charset=utf-8", fs.readFileSync(file));
    }
    return send(res, 404, "text/plain; charset=utf-8", "not a rehearsal page");
  });
  server.on("upgrade", (req, socket, head) => tunnel(req, socket, head, t));
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    const close = () =>
      new Promise((r) => {
        server.close(() => r());
        server.closeAllConnections?.();
      });
    server.listen(port, "127.0.0.1", () => {
      // Port 0 (the self-test) takes whatever port the system gives; the links name the real one.
      origin = `http://127.0.0.1:${server.address().port}`;
      links = walkLinks(origin, accounts, slug);
      resolve({ url: origin, links, close });
    });
  });
}
