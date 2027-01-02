/**
 * CONNECT WITH HYPHA: a member signs in on Hypha, and Hypha tells this village
 * which wallet is theirs. Hypha's own login server and its API v2 do the work;
 * this file is the village's half of an OAuth code exchange.
 *
 * What holds it up, each part on its own:
 *
 *   PKCE (S256)    the answer is useless without a secret only one browser has.
 *   ONE BROWSER    that secret lives in a cookie of the browser that pressed the
 *                  button, and this server keeps only its hash, beside who
 *                  pressed it. A link somebody else started ends here.
 *   ONCE           the row is deleted before the code is exchanged.
 *   ONE SERVER     every address comes from the issuer's own document, on the
 *                  issuer's own host, and the answer must name that issuer.
 *   THE TOKEN      an ES256 signature from the issuer's own keys, for our
 *                  resource, for our client, for a person, in date.
 *   ONE CALL       `people/me`, whose person must be the token's person.
 *
 * NOTHING IS KEPT but the wallet address, the account's id, its profile name
 * and the fact that Hypha said so. The tokens live in this function's memory,
 * and the one that would last is handed back to Hypha to be cancelled.
 *
 * Nothing here logs an address, a code, a token or a body.
 */
import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify as verifySignature } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { cleanAddress } from "../../../shared/hyphaBridge";
import { cleanProfileSlug, type AdminPeople, type ConnectResult } from "../../../shared/hyphaPeople";
import * as repo from "../../repos/hyphaPeople";
import { loopbackRpcAllowed } from "../base-reads";
import { villageOrigin } from "../fixDeskLink";
import { stringVar } from "../variables";

export const CONNECT_TTL_MS = 10 * 60 * 1000;
export const CONNECT_COOKIE = "village_hypha_connect";
export const CONNECT_CALLBACK = "/api/hypha/people/connected";
/** The least Hypha will give, and all this asks. It reads one thing with it: the person's own record. */
const SCOPE = "spaces:read";
const WAIT_MS = 10_000;
const MOST_BYTES = 256 * 1024;
/** Two clocks are never the same clock. */
const LEEWAY_S = 60;

/** The shape of `fetch`. The server passes the guarded one (toolcheck.ts), a test its own. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface ConnectConfig {
  issuer: string;
  clientId: string;
  resource: string;
  redirectUri: string;
}

/** An address this village may talk to: https, or a test's own machine. */
function outward(raw: string, pathAllowed: boolean): string | null {
  try {
    const u = new URL(raw.trim());
    const local = u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname) && loopbackRpcAllowed();
    if ((u.protocol !== "https:" && !local) || u.username || u.password || u.search || u.hash) return null;
    if (!pathAllowed && u.pathname !== "/") return null;
    return (u.origin + u.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** The settings, and what is missing from them in words a founder can act on. */
export function connectSettings(env: Record<string, string | undefined> = process.env): { config: ConnectConfig | null; shown: AdminPeople["signIn"] } {
  const typed = { issuer: stringVar("hypha.oauth_issuer").trim(), clientId: stringVar("hypha.oauth_client_id").trim(), resource: stringVar("hypha.oauth_resource").trim() };
  const origin = villageOrigin(env);
  const redirectUri = origin ? origin + CONNECT_CALLBACK : null;
  const issuer = outward(typed.issuer, false);
  const resource = outward(typed.resource, true);
  const missing: string[] = [];
  if (!issuer) missing.push("hypha.oauth_issuer");
  if (!typed.clientId || typed.clientId.length > 2048) missing.push("hypha.oauth_client_id");
  if (!resource) missing.push("hypha.oauth_resource");
  if (!redirectUri) missing.push("FRONTEND_URL");
  const ready = missing.length === 0;
  return {
    config: ready ? { issuer: issuer!, clientId: typed.clientId, resource: resource!, redirectUri: redirectUri! } : null,
    shown: { ready, started: !!(typed.issuer || typed.clientId || typed.resource), missing, redirectUri },
  };
}

const sha = (s: string, as: "hex" | "base64url") => createHash("sha256").update(s).digest(as);
const secret = () => randomBytes(32).toString("base64url");

/** How a sign-in stops: thrown inside this file, and handed to the page as a word. */
class Stopped extends Error {
  constructor(readonly result: ConnectResult, readonly why: string) {
    super(why);
  }
}

interface Answered { status: number; body: any }

async function ask(get: Fetch, url: string, init: RequestInit = {}): Promise<Answered> {
  let res: Response;
  let text = "";
  try {
    res = await get(url, { ...init, redirect: "error", signal: AbortSignal.timeout(WAIT_MS) });
    const reader = res.body?.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (let r = await reader?.read(); r && !r.done; r = await reader!.read()) {
      size += r.value.length;
      if (size > MOST_BYTES) {
        await reader!.cancel().catch(() => undefined);
        throw new Error("too long");
      }
      parts.push(r.value);
    }
    text = Buffer.concat(parts).toString("utf8");
  } catch {
    throw new Stopped("silent", "no answer");
  }
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: null };
  }
}

interface Server { authorize: string; token: string; keys: string; revoke: string | null; namesItself: boolean }

/** The issuer's own document. Every address in it has to be on the issuer's own host. */
async function discover(get: Fetch, issuer: string): Promise<Server> {
  const { status, body } = await ask(get, `${issuer}/.well-known/oauth-authorization-server`);
  if (status >= 500 || status === 404 || status === 429) throw new Stopped("silent", `discovery answered ${status}`);
  if (status !== 200 || body?.issuer !== issuer) throw new Stopped("not-proven", "the document names another issuer");
  const methods = body.code_challenge_methods_supported;
  if (Array.isArray(methods) && !methods.includes("S256")) throw new Stopped("not-proven", "no S256");
  const at = (v: unknown): string | null => {
    const s = typeof v === "string" ? v : "";
    try {
      return new URL(s).origin === new URL(issuer).origin ? s : null;
    } catch {
      return null;
    }
  };
  const authorize = at(body.authorization_endpoint);
  const token = at(body.token_endpoint);
  const keys = at(body.jwks_uri);
  if (!authorize || !token || !keys) throw new Stopped("not-proven", "an address is missing or on another host");
  return { authorize, token, keys, revoke: at(body.revocation_endpoint), namesItself: body.authorization_response_iss_parameter_supported === true };
}

/**
 * Begin: who pressed it, and where to send them. `browser` goes into that
 * browser's cookie and nowhere else.
 */
export async function beginConnect(
  pool: Pool,
  cfg: ConnectConfig,
  get: Fetch,
  userId: string,
  nowMs: number = Date.now(),
): Promise<{ ok: true; url: string; browser: string } | { ok: false; result: ConnectResult }> {
  try {
    const server = await discover(get, cfg.issuer);
    const state = secret();
    const browser = secret();
    await repo.saveConnect(pool, sha(state, "hex"), { browserHash: sha(browser, "hex"), userId, issuer: cfg.issuer, expiresMs: nowMs + CONNECT_TTL_MS }, nowMs);
    const url = new URL(server.authorize);
    for (const [k, v] of Object.entries({
      response_type: "code", client_id: cfg.clientId, redirect_uri: cfg.redirectUri, scope: SCOPE, resource: cfg.resource,
      state, code_challenge: sha(browser, "base64url"), code_challenge_method: "S256",
    })) url.searchParams.set(k, v);
    return { ok: true, url: url.toString(), browser };
  } catch (e) {
    return { ok: false, result: stopped(e) };
  }
}

function stopped(e: unknown): ConnectResult {
  if (!(e instanceof Stopped)) throw e;
  if (e.result !== "cancelled" && e.result !== "expired") console.warn(`[hypha] a sign-in to Hypha stopped: ${e.result}, ${e.why}`);
  return e.result;
}

const same = (a: string, b: string): boolean => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

const word = (v: unknown, most = 4096): string => (typeof v === "string" && v.length <= most ? v : "");

/**
 * The access token is from this issuer, for us, about a person. Answers the
 * person's id on Hypha, or null. Pure, and it says no more than that.
 */
export function personInToken(token: string, keys: unknown, want: { issuer: string; resource: string; clientId: string; nowMs: number }): string | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const read = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
    const header = read(parts[0]);
    // The algorithm is ours to say. A token does not choose how it is checked.
    if (header.alg !== "ES256" || header.crit !== undefined) return null;
    const list = (Array.isArray((keys as any)?.keys) ? (keys as any).keys : []) as Array<Record<"kty" | "crv" | "x" | "y" | "kid" | "use" | "alg", string | undefined>>;
    const usable = list.filter((k) => k?.kty === "EC" && k.crv === "P-256" && (k.use ?? "sig") === "sig" && (k.alg ?? "ES256") === "ES256");
    const key = header.kid === undefined ? (usable.length === 1 ? usable[0] : undefined) : usable.find((k) => k.kid === header.kid);
    if (!key) return null;
    const signature = Buffer.from(parts[2], "base64url");
    const publicKey = createPublicKey({ key: { kty: key.kty, crv: key.crv, x: key.x, y: key.y }, format: "jwk" });
    if (signature.length !== 64 || !verifySignature("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, signature)) return null;

    const c = read(parts[1]);
    const now = Math.floor(want.nowMs / 1000);
    const audience: unknown[] = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (c.iss !== want.issuer || !audience.includes(want.resource)) return null;
    if (typeof c.exp !== "number" || c.exp <= now - LEEWAY_S) return null;
    if (typeof c.iat !== "number" || c.iat > now + LEEWAY_S) return null;
    if (c.nbf !== undefined && !(typeof c.nbf === "number" && c.nbf <= now + LEEWAY_S)) return null;
    if ((c.client_id ?? c.azp) !== want.clientId) return null;
    // Bound to a key we do not hold, or acting for a service and not a person: neither is ours to use.
    if (c.cnf !== undefined || c.caller !== "person") return null;
    return typeof c.sub === "string" && c.sub.trim() && c.sub.length <= 160 ? c.sub : null;
  } catch {
    return null;
  }
}

export interface ConnectedPerson {
  userId: string;
  address: string;
  hyphaId: string;
  profileSlug: string | null;
}

/**
 * Finish: the browser is back. Answers who this is on Hypha and the wallet
 * Hypha says is theirs, or the word for why not.
 */
export async function finishConnect(
  pool: Pool,
  cfg: ConnectConfig,
  get: Fetch,
  back: { query: Record<string, unknown>; browser: string | null },
  nowMs: number = Date.now(),
): Promise<{ ok: true; person: ConnectedPerson } | { ok: false; result: ConnectResult }> {
  try {
    const state = word(back.query.state, 200);
    const browser = word(back.browser, 200);
    const stateHash = sha(state, "hex");
    const row = state && browser ? await repo.connectAt(pool, stateHash) : null;
    // Not ours, not this browser's, too late, or begun with another login server: one answer for all four.
    if (!row || !same(row.browserHash, sha(browser, "hex")) || row.expiresMs < nowMs || row.issuer !== cfg.issuer) throw new Stopped("expired", "no such sign-in");
    if (!(await repo.spendConnect(pool, stateHash))) throw new Stopped("expired", "already used");

    const iss = back.query.iss;
    if (iss !== undefined && iss !== cfg.issuer) throw new Stopped("not-proven", "the answer names another issuer");
    if (back.query.error !== undefined) {
      throw new Stopped(back.query.error === "access_denied" ? "cancelled" : back.query.error === "temporarily_unavailable" || back.query.error === "server_error" ? "silent" : "not-allowed", "Hypha said no");
    }
    const code = word(back.query.code);
    if (!code) throw new Stopped("not-proven", "no code came back");

    const server = await discover(get, cfg.issuer);
    if (server.namesItself && iss !== cfg.issuer) throw new Stopped("not-proven", "the answer does not name its issuer");

    const form = (fields: Record<string, string>): RequestInit => ({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams(fields).toString(),
    });
    const got = await ask(get, server.token, form({
      grant_type: "authorization_code", code, redirect_uri: cfg.redirectUri, client_id: cfg.clientId, code_verifier: browser, resource: cfg.resource,
    }));
    if (got.status >= 500 || got.status === 429) throw new Stopped("silent", `the token address answered ${got.status}`);
    const access = word(got.body?.access_token, 16_384);
    const refresh = word(got.body?.refresh_token, 16_384);
    if (got.status !== 200 || !access || String(got.body?.token_type).toLowerCase() !== "bearer") {
      throw new Stopped(got.body?.error === "access_denied" ? "not-allowed" : "not-proven", `the token address answered ${got.status}`);
    }
    try {
      const keys = await ask(get, server.keys);
      if (keys.status !== 200) throw new Stopped("silent", `the keys answered ${keys.status}`);
      const hyphaId = personInToken(access, keys.body, { issuer: cfg.issuer, resource: cfg.resource, clientId: cfg.clientId, nowMs });
      if (!hyphaId) throw new Stopped("not-proven", "the token did not hold");

      const me = await ask(get, `${cfg.resource}/people/me?include=address`, { headers: { authorization: `Bearer ${access}`, accept: "application/json" } });
      if (me.status >= 500 || me.status === 429 || me.status === 404) throw new Stopped("silent", `people/me answered ${me.status}`);
      if (me.status !== 200) throw new Stopped(me.body?.code === "no_profile" ? "no-profile" : "not-allowed", `people/me answered ${me.status}`);
      if (me.body?.sub !== hyphaId) throw new Stopped("not-proven", "people/me answered about somebody else");
      const address = cleanAddress(me.body.address);
      if (!address) throw new Stopped("no-wallet", "no wallet on that profile");
      return { ok: true, person: { userId: row.userId, address, hyphaId, profileSlug: cleanProfileSlug(me.body.slug) } };
    } finally {
      // The short one runs out in minutes. The long one is cancelled, and a Hypha that does not answer changes nothing here.
      if (refresh && server.revoke) await ask(get, server.revoke, form({ token: refresh, token_type_hint: "refresh_token", client_id: cfg.clientId })).catch(() => undefined);
    }
  } catch (e) {
    return { ok: false, result: stopped(e) };
  }
}
