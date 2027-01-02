/**
 * WHOSE HYPHA ACCOUNT IS WHOSE, against a scratch schema, a made up space and a
 * login server of our own that answers in Hypha's shapes (its token claims, its
 * error bodies, its one JWKS address, its `iss` on the way back).
 *
 *   1. A member asks, a steward says yes or no, and the wallet rules are the
 *      bridge's own: one member for an address, and nothing while a move is out.
 *   2. The door never tells one member whose wallet an address is.
 *   3. A sign-in to Hypha links only in the browser that began it, only once,
 *      and only on a token that holds in every part. Nothing of it is kept.
 *   4. A silent Base is "unread" on every screen, never "nobody" and never "no".
 */
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { VARIABLES_BY_KEY } from "../shared/gameVariables";
import { cleanProfileSlug, slugFrom, spaceSlugOf } from "../shared/hyphaPeople";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { MINT_FAUCET, loadTokenRegistry, memberAccount, postTransfer, registerToken } from "./lib/ledger";
import { forgetHyphaBridgeFor, linkWallet, requestMove, cancelMove, type BridgeCtx } from "./lib/hypha/bridge";
import type { BridgeChain } from "./lib/hypha/bridgePort";
import { exportHyphaBridge } from "./lib/hypha/bridgeViews";
import { personInToken } from "./lib/hypha/connect";
import { findSpaceNumber, hyphaLaunch } from "./lib/hypha/launch";
import { askToLink, compareSpace, confirmAsk, linkSignedIn, myHypha, peoplePart, refuseAsk, takeBackAsk, unlinkMine } from "./lib/hypha/people";
import type { SpaceChain, SpaceFacts, SpaceSubscription } from "./lib/hypha/spaceChain";
import { loadModuleSettings } from "./lib/modules";
import { setVariable } from "./lib/variables";
import { usersRepo } from "./repos/users";
import { register } from "./routes/hyphaPeople";

const hex = (n: number) => "0x" + n.toString(16).padStart(40, "0");
const sha = (s: string, as: "hex" | "base64url") => createHash("sha256").update(s).digest(as);

// ── What needs no database ──────────────────────────────────────────────────

describe("the small readers", () => {
  it("takes a Hypha profile as a link or a handle, and nothing that is neither", () => {
    expect(cleanProfileSlug("https://app.hypha.earth/en/profile/ana-luz")).toBe("ana-luz");
    expect(cleanProfileSlug(" https://app.hypha.earth/es/profile/ana-luz/?tab=x#y ")).toBe("ana-luz");
    expect(cleanProfileSlug("https://app.hypha.earth/profile/jos%C3%A9")).toBe("josé");
    expect(cleanProfileSlug("@ana")).toBe("ana");
    for (const bad of ["", "https://evil.example/en/profile/ana", "https://app.hypha.earth.evil.example/en/profile/ana", "http://app.hypha.earth/en/profile/ana", "https://app.hypha.earth/en/dho/ana", "javascript:alert(1)", "a/b", "ana luz", "https://app.hypha.earth/en/profile/%E0%A4%A", "x".repeat(81)]) {
      expect(cleanProfileSlug(bad), bad).toBeNull();
    }
  });

  it("reads a space's own name out of its address, and writes one Hypha would take", () => {
    expect(spaceSlugOf("https://app.hypha.earth/en/dho/our-place/agreements")).toBe("our-place");
    expect(spaceSlugOf("https://app.hypha.earth/dho/our-place")).toBe("our-place");
    for (const bad of ["", "https://app.hypha.earth/our-place", "http://app.hypha.earth/en/dho/x", "https://app.hypha.earth/en/dho/"]) expect(spaceSlugOf(bad), bad).toBeNull();
    expect(slugFrom("  El Río & Más! ")).toBe("el-rio-mas");
    expect(slugFrom("a".repeat(70))).toHaveLength(50);
  });

  it("sets the space's members beside the accounts here, and never counts the space itself as a person", () => {
    const [treasury, ana, ben, old, stranger] = [1, 2, 3, 4, 5].map(hex);
    const r = compareSpace([treasury, ana.toUpperCase().replace("0X", "0x"), old, stranger], treasury, [
      { address: ana, name: "Ana", active: true }, { address: ben, name: "Ben", active: true }, { address: old, name: "Cy", active: false },
    ]);
    expect(r).toEqual({
      both: [{ name: "Ana", address: ana }],
      onlyThere: [{ address: old, name: "Cy" }, { address: stranger, name: null }],
      onlyHere: [{ name: "Ben", address: ben }],
    });
  });

  it("finds a space's number only in an answer about that space", async () => {
    const says = (v: unknown) => async () => v;
    expect(await findSpaceNumber("a", says({ slug: "a", web3SpaceId: 876 }))).toEqual({ spaceId: "876" });
    expect(await findSpaceNumber("a", says(null))).toEqual({ spaceId: null });
    expect(await findSpaceNumber("a", says({ slug: "a", web3SpaceId: null }))).toEqual({ spaceId: null });
    expect(await findSpaceNumber("a", says({ slug: "b", web3SpaceId: 1 }))).toBeNull();
    expect(await findSpaceNumber("a", async () => { throw new Error("no"); })).toBeNull();
  });
});

// ── A login server in Hypha's shapes ────────────────────────────────────────

const CLIENT = "village-test";
const SUB = "did:privy:abc123";

class FakeHypha {
  base = "";
  server!: http.Server;
  keys = [this.key("k1")];
  /** What a test changes. Everything else behaves. */
  over: { meta?: object; claims?: object; header?: object; tokenStatus?: number; tokenBody?: object; me?: object; meStatus?: number; noIss?: boolean; signWith?: KeyObject; down?: Set<string> } = {};
  codes = new Map<string, { challenge: string; redirect: string; resource: string }>();
  seen: Array<{ path: string; form?: URLSearchParams; auth?: string; query?: string }> = [];
  address: string | null = hex(0xabc);
  sub = SUB;

  key(kid: string) {
    const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
    return { kid, pair, jwk: { ...pair.publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "ES256" } };
  }
  get issuer() { return this.base; }
  get resource() { return `${this.base}/api/v2`; }

  jwt(claims: object = {}, header: object = {}, key: KeyObject = this.keys[0].pair.privateKey) {
    const now = Math.floor(Date.now() / 1000);
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const head = `${part({ alg: "ES256", kid: this.keys[0].kid, typ: "at+jwt", ...header })}.${part({
      iss: this.issuer, aud: this.resource, sub: this.sub, client_id: CLIENT, azp: CLIENT, scope: "spaces:read", caller: "person", space_grants: "all", iat: now, exp: now + 600, ...claims,
    })}`;
    return `${head}.${sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  }

  /** What the person's own browser does there: sign in, agree, and be sent back. */
  agree(url: string): URL {
    const q = new URL(url).searchParams;
    const code = randomBytes(8).toString("hex");
    this.codes.set(code, { challenge: q.get("code_challenge")!, redirect: q.get("redirect_uri")!, resource: q.get("resource")! });
    const back = new URL(q.get("redirect_uri")!);
    back.searchParams.set("code", code);
    back.searchParams.set("state", q.get("state")!);
    if (!this.over.noIss) back.searchParams.set("iss", this.issuer);
    return back;
  }

  async start() {
    const app = express();
    app.use(express.urlencoded({ extended: false }));
    app.use((req, res, next) => {
      this.seen.push({ path: req.path, auth: req.headers.authorization, query: req.url.split("?")[1], form: req.method === "POST" ? new URLSearchParams(req.body) : undefined });
      if (this.over.down?.has(req.path)) return void res.status(503).json({ error: "temporarily_unavailable" });
      next();
    });
    app.get("/.well-known/oauth-authorization-server", (_q, res) => void res.json({
      issuer: this.issuer, authorization_endpoint: `${this.base}/api/auth/oauth2/authorize`, token_endpoint: `${this.base}/api/auth/oauth2/token`,
      revocation_endpoint: `${this.base}/api/auth/oauth2/revoke`, jwks_uri: `${this.base}/api/auth/jwks.json`, code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true, ...this.over.meta,
    }));
    app.get("/api/auth/jwks.json", (_q, res) => void res.json({ keys: this.keys.map((k) => k.jwk) }));
    app.post("/api/auth/oauth2/token", (req, res) => {
      const b = req.body;
      const c = this.codes.get(b.code);
      this.codes.delete(b.code);
      if (this.over.tokenStatus) return void res.status(this.over.tokenStatus).json(this.over.tokenBody ?? { error: "server_error" });
      if (!c || b.grant_type !== "authorization_code" || b.client_id !== CLIENT || b.redirect_uri !== c.redirect || sha(String(b.code_verifier), "base64url") !== c.challenge) {
        return void res.status(400).json({ error: "invalid_grant" });
      }
      if (b.resource !== c.resource || c.resource !== this.resource) return void res.status(400).json({ error: "invalid_target" });
      res.json({ access_token: this.jwt(this.over.claims, this.over.header, this.over.signWith), token_type: "Bearer", expires_in: 600, refresh_token: "the-long-one", scope: "spaces:read offline_access" });
    });
    app.post("/api/auth/oauth2/revoke", (_q, res) => void res.json({}));
    app.get("/api/v2/people/me", (_q, res) => void res.status(this.over.meStatus ?? 200).json({
      sub: this.sub, displayName: "Ana", name: "Ana", surname: null, nickname: null, slug: "ana-there", avatarUrl: null, address: this.address, ...this.over.me,
    }));
    this.server = app.listen(0, "127.0.0.1");
    await new Promise((r) => this.server.once("listening", r));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
}

describe("the token that says who somebody is on Hypha", () => {
  const h = new FakeHypha();
  h.base = "https://login.example.test";
  const want = { issuer: h.issuer, resource: h.resource, clientId: CLIENT, nowMs: Date.now() };
  const jwks = { keys: h.keys.map((k) => k.jwk) };
  const now = Math.floor(want.nowMs / 1000);

  it("holds when every part does", () => {
    expect(personInToken(h.jwt(), jwks, want)).toBe(SUB);
    expect(personInToken(h.jwt({ aud: ["x", h.resource] }), jwks, want)).toBe(SUB);
    expect(personInToken(h.jwt({ client_id: undefined }), jwks, want)).toBe(SUB);
  });

  it("does not hold when any one of them is wrong", () => {
    const stranger = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const [head, , tail] = h.jwt().split(".");
    const cases: Record<string, string> = {
      "another signer": h.jwt({}, {}, stranger.privateKey),
      "an unknown key id": h.jwt({}, { kid: "k9" }),
      "no signature at all": `${Buffer.from('{"alg":"none"}').toString("base64url")}.${h.jwt().split(".")[1]}.`,
      "an algorithm of its own choosing": h.jwt({}, { alg: "HS256" }),
      "a part we do not know but must": h.jwt({}, { crit: ["x"] }),
      "claims swapped under a good signature": `${head}.${Buffer.from(JSON.stringify({ sub: "x" })).toString("base64url")}.${tail}`,
      "another issuer": h.jwt({ iss: "https://evil.example.test" }),
      "another resource": h.jwt({ aud: `${h.resource}/more` }),
      "another client": h.jwt({ client_id: "somebody-else", azp: "somebody-else" }),
      "out of date": h.jwt({ exp: now - 120 }),
      "no end": h.jwt({ exp: undefined }),
      "from the future": h.jwt({ iat: now + 3_600 }),
      "not yet": h.jwt({ nbf: now + 3_600 }),
      "bound to another's key": h.jwt({ cnf: { jkt: "x" } }),
      "a service": h.jwt({ caller: "service" }),
      "nobody says who is calling": h.jwt({ caller: undefined }),
      "nobody": h.jwt({ sub: " " }),
      "not a token": "x.y.z",
      "empty": "",
    };
    for (const [what, token] of Object.entries(cases)) expect(personInToken(token, jwks, want), what).toBeNull();
    for (const keys of [null, {}, { keys: [] }, { keys: [{ ...h.keys[0].jwk, use: "enc" }] }]) expect(personInToken(h.jwt(), keys, want)).toBeNull();
  });
});

// ── With a database ─────────────────────────────────────────────────────────

const configured = testDbConfigured();
if (!configured) {
  // eslint-disable-next-line no-console
  console.warn("[hyphaPeople.db.test] TEST_DATABASE_URL not set. Linking Hypha accounts is UNCHECKED here.");
}

describe.skipIf(!configured)("people's Hypha accounts", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let n = 0;
  const on = () => ({ pool, moduleOn: true });

  const person = async (name = "Ana") => {
    const id = `p${++n}`;
    await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [id, name, `${id}@example.test`, "h"]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    return { id, at: hex(0xb0000 + n), other: hex(0xd0000 + n) };
  };
  /** A move that has left the member and not arrived: the state every change waits for. */
  const openMove = async (userId: string) => {
    const chain = {} as BridgeChain;
    const ctx: BridgeCtx = { pool, chain, moduleOn: true };
    const slug = `pc-${++n}`;
    await registerToken(pool, { slug, name: slug, kind: "credit", governance: "platform", transferable: true, decimals: 2 });
    await postTransfer(pool, { from: MINT_FAUCET, to: memberAccount(userId), tokenType: slug, amount: 500, source: "stay_comp", idempotencyKey: `fund:${slug}` });
    await pool.query("INSERT INTO hypha_links (token_slug, contract_address, chain_id, space_id, bridge_address, can_move, state) VALUES (?,?,1,'7',?,1,'linked')", [slug, hex(0xc0000 + n), hex(0xe0000 + n)]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    const before = await variable("hypha.bridge_mode");
    await setVariable(pool, "hypha.bridge_mode", "live");
    const moved = await requestMove(ctx, { userId, slug, units: 100, nonce: `nonce-${slug}` });
    await setVariable(pool, "hypha.bridge_mode", before);
    if (!moved.ok) throw new Error(moved.error);
    return { slug, treasury: hex(0xe0000 + n), contract: hex(0xc0000 + n), cancel: () => cancelMove(ctx, { userId, id: moved.move.id }) };
  };
  const variable = async (key: string) => (await import("./lib/variables")).stringVar(key);
  const waitingId = async (userId: string) => {
    const [rows] = await pool.query<any[]>("SELECT id FROM hypha_link_requests WHERE user_id = ? AND state = 'waiting'", [userId]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
    return rows.map((r) => String(r.id));
  };

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 }); // module-review-ok: the S5 scratch-schema harness pool
    await loadTokenRegistry(pool);
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    for (const [k, v] of Object.entries({ "hypha.people": "on", "hypha.tokens_home": "village", "hypha.bridge_mode": "off", "hypha.treasury_address": "" })) await setVariable(pool, k, v);
  });

  it("is off until somebody chooses it, and on by itself when tokens need it, and says which", async () => {
    await setVariable(pool, "hypha.people", "off");
    expect(peoplePart()).toEqual({ on: false, because: null });
    await setVariable(pool, "hypha.tokens_home", VARIABLES_BY_KEY["hypha.tokens_home"].default);
    expect(peoplePart(), "a village that changed nothing links accounts with the module").toEqual({ on: true, because: "tokens" });
    await setVariable(pool, "hypha.tokens_home", "village");
    const ana = await person();
    expect(await askToLink(on(), { userId: ana.id, address: ana.at, profile: "" })).toMatchObject({ ok: false, code: "hypha.peopleClosed" });
    expect(await myHypha(on(), ana.id, true)).toMatchObject({ open: false, signIn: false, linked: null, request: null });
    await setVariable(pool, "hypha.bridge_mode", "live");
    expect(peoplePart()).toEqual({ on: true, because: "tokens" });
    await setVariable(pool, "hypha.people", "on");
    expect(peoplePart()).toEqual({ on: true, because: "chosen" });
    // The part being on is not the module being on.
    expect(await askToLink({ pool, moduleOn: false }, { userId: ana.id, address: ana.at, profile: "" })).toMatchObject({ ok: false, code: "hypha.peopleClosed" });
  });

  it("goes from an ask to a linked wallet, with the profile the member gave", async () => {
    const ana = await person();
    expect(await askToLink(on(), { userId: ana.id, address: ana.at.toUpperCase().replace("0X", "0x"), profile: "https://app.hypha.earth/en/profile/ana-luz" })).toMatchObject({ ok: true });
    expect(await myHypha(on(), ana.id, false)).toMatchObject({ linked: null, request: { address: ana.at, profileSlug: "ana-luz", state: "waiting" } });
    const [id] = await waitingId(ana.id);
    expect(await confirmAsk(on(), { id, address: ana.at, by: "steward" })).toMatchObject({ ok: true, userId: ana.id });
    expect(await myHypha(on(), ana.id, false)).toMatchObject({ linked: { address: ana.at, profileSlug: "ana-luz", proof: "steward-checked" }, request: null });
    expect(await confirmAsk(on(), { id, address: ana.at, by: "steward" })).toMatchObject({ ok: false, code: "hypha.askMovedOn" });
    expect(await askToLink(on(), { userId: ana.id, address: ana.at, profile: "" })).toMatchObject({ ok: false, code: "hypha.alreadyMine" });
  });

  it("takes one ask at a time, even from two presses at once, and lets it be taken back with everything off", async () => {
    const ana = await person();
    const both = await Promise.all([ana.at, ana.other].map((address) => askToLink(on(), { userId: ana.id, address, profile: "" })));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ code: "hypha.askWaiting" });
    await setVariable(pool, "hypha.people", "off");
    expect(await takeBackAsk({ pool, moduleOn: false }, ana.id)).toMatchObject({ ok: true });
    expect(await takeBackAsk({ pool, moduleOn: false }, ana.id)).toMatchObject({ ok: false, code: "hypha.nothingAsked" });
    expect(await waitingId(ana.id)).toEqual([]);
  });

  it("will not confirm an address the steward was not looking at", async () => {
    const ana = await person();
    await askToLink(on(), { userId: ana.id, address: ana.at, profile: "" });
    const [id] = await waitingId(ana.id);
    for (const address of [ana.other, "", undefined]) expect(await confirmAsk(on(), { id, address, by: "s" })).toMatchObject({ ok: false, code: "hypha.askMovedOn" });
    expect((await myHypha(on(), ana.id, false)).linked).toBeNull();
    await takeBackAsk(on(), ana.id);
    expect(await confirmAsk(on(), { id, address: ana.at, by: "s" })).toMatchObject({ ok: false, status: 404 });
  });

  it("keeps a refusal and its reason on the member's page until something is linked", async () => {
    const ana = await person();
    await askToLink(on(), { userId: ana.id, address: ana.at, profile: "" });
    const [id] = await waitingId(ana.id);
    expect(await refuseAsk(on(), { id, reason: " ", by: "s" })).toMatchObject({ ok: false, code: "hypha.sayWhyNot" });
    expect(await refuseAsk({ pool, moduleOn: false }, { id, reason: "That is the exchange's address", by: "s" })).toMatchObject({ ok: true });
    expect(await refuseAsk(on(), { id, reason: "again", by: "s" })).toMatchObject({ ok: false, code: "hypha.askMovedOn" });
    expect((await myHypha(on(), ana.id, false)).request).toMatchObject({ state: "refused", reason: "That is the exchange's address" });
    expect(await askToLink(on(), { userId: ana.id, address: ana.other, profile: "" })).toMatchObject({ ok: true });
    expect((await myHypha(on(), ana.id, false)).request).toMatchObject({ state: "waiting", address: ana.other });
    await confirmAsk(on(), { id: (await waitingId(ana.id))[0], address: ana.other, by: "s" });
    expect((await myHypha(on(), ana.id, false)).request).toBeNull();
  });

  it("answers somebody else's address, the village's own and a bad one without saying whose it is", async () => {
    const [ana, ben] = [await person(), await person("Ben")];
    await linkWallet({ ...on(), chain: {} as BridgeChain }, { userId: ben.id, address: ben.at, confirmAddress: ben.at, by: "s" });
    const t = await openMove(ben.id);
    await setVariable(pool, "hypha.treasury_address", hex(0xfeed));
    const answers = await Promise.all([ben.at, t.treasury, t.contract, hex(0xfeed)].map((address) => askToLink(on(), { userId: ana.id, address, profile: "" })));
    for (const a of answers) expect(a).toMatchObject({ ok: false, status: 409, code: "hypha.askASteward" });
    expect(new Set(answers.map((a) => (a.ok ? "" : a.error))).size).toBe(1);
    for (const address of ["", "0x12", "0x" + "0".repeat(40), null, {}]) expect(await askToLink(on(), { userId: ana.id, address, profile: "" })).toMatchObject({ ok: false, code: "hypha.walletShape" });
    expect(await askToLink(on(), { userId: ana.id, address: ana.at, profile: "https://evil.example/x" })).toMatchObject({ ok: false, code: "hypha.profileShape" });
    await t.cancel();
  });

  it("gives one address to one of two people who asked for it, and leaves the other waiting", async () => {
    const [ana, ben] = [await person(), await person("Ben")];
    for (const p of [ana, ben]) expect(await askToLink(on(), { userId: p.id, address: ana.at, profile: "" })).toMatchObject({ ok: true });
    const ids = [(await waitingId(ana.id))[0], (await waitingId(ben.id))[0]];
    const both = await Promise.all(ids.map((id) => confirmAsk(on(), { id, address: ana.at, by: "s" })));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ code: "hypha.walletTaken" });
    expect((await waitingId(ana.id)).length + (await waitingId(ben.id)).length).toBe(1);
  });

  it("changes nothing while a move is on its way, and unlinks with everything off once it is not", async () => {
    const ana = await person();
    await linkWallet({ ...on(), chain: {} as BridgeChain }, { userId: ana.id, address: ana.at, confirmAddress: ana.at, by: "s" });
    await askToLink(on(), { userId: ana.id, address: ana.other, profile: "" });
    const [id] = await waitingId(ana.id);
    const t = await openMove(ana.id);
    expect(await myHypha(on(), ana.id, false)).toMatchObject({ moving: true });
    expect(await unlinkMine(on(), ana.id)).toMatchObject({ ok: false, code: "hypha.myWalletBusy" });
    expect(await confirmAsk(on(), { id, address: ana.other, by: "s" })).toMatchObject({ ok: false, code: "hypha.walletBusy" });
    expect(await waitingId(ana.id)).toEqual([id]);
    await takeBackAsk(on(), ana.id);
    expect(await askToLink(on(), { userId: ana.id, address: ana.other, profile: "" })).toMatchObject({ ok: false, code: "hypha.myWalletBusy" });
    expect(await linkSignedIn(on(), { userId: ana.id, address: ana.other, hyphaId: `id-${ana.id}`, profileSlug: null })).toEqual({ ok: false, result: "moving" });
    expect(await t.cancel()).toMatchObject({ ok: true });
    await setVariable(pool, "hypha.people", "off");
    expect(await unlinkMine({ pool, moduleOn: false }, ana.id)).toMatchObject({ ok: true });
    expect(await unlinkMine({ pool, moduleOn: false }, ana.id)).toMatchObject({ ok: false, code: "hypha.nothingLinked" });
    // The address stays hers: nobody else can be given it.
    const ben = await person("Ben");
    await setVariable(pool, "hypha.people", "on");
    expect(await askToLink(on(), { userId: ben.id, address: ana.at, profile: "" })).toMatchObject({ ok: false, code: "hypha.askASteward" });
  });

  it("closes an ask when a steward links that same address themselves", async () => {
    const ana = await person();
    await askToLink(on(), { userId: ana.id, address: ana.at, profile: "" });
    await linkWallet({ ...on(), chain: {} as BridgeChain }, { userId: ana.id, address: ana.at, confirmAddress: ana.at, by: "s" });
    expect(await waitingId(ana.id)).toEqual([]);
    expect(await askToLink(on(), { userId: ana.id, address: ana.other, profile: "" })).toMatchObject({ ok: true });
  });

  it("lets one Hypha account belong to one member here", async () => {
    const [ana, ben] = [await person(), await person("Ben")];
    expect(await linkSignedIn(on(), { userId: ana.id, address: ana.at, hyphaId: "one", profileSlug: "ana" })).toEqual({ ok: true, freed: null });
    expect(await linkSignedIn(on(), { userId: ben.id, address: ben.at, hyphaId: "one", profileSlug: "ana" })).toEqual({ ok: false, result: "taken" });
    expect(await linkSignedIn(on(), { userId: ben.id, address: ana.at, hyphaId: "two", profileSlug: null })).toEqual({ ok: false, result: "taken" });
    expect((await myHypha(on(), ben.id, false)).linked).toBeNull();
    // Another answer never takes the place of the wallet she has. She unlinks that one herself, and both stay hers.
    expect(await linkSignedIn(on(), { userId: ana.id, address: ana.other, hyphaId: "one", profileSlug: "ana" })).toEqual({ ok: false, result: "another" });
    expect((await myHypha(on(), ana.id, false)).linked).toMatchObject({ address: ana.at });
    expect(await unlinkMine(on(), ana.id)).toMatchObject({ ok: true });
    expect(await linkSignedIn(on(), { userId: ana.id, address: ana.other, hyphaId: "one", profileSlug: "ana" })).toEqual({ ok: true, freed: null });
    expect((await myHypha(on(), ana.id, false)).linked).toMatchObject({ address: ana.other, proof: "hypha-signin" });
  });

  it("puts it all in a member's own copy, and leaves nothing when they go", async () => {
    const ana = await person();
    await linkSignedIn(on(), { userId: ana.id, address: ana.at, hyphaId: "gone", profileSlug: "ana" });
    await askToLink(on(), { userId: ana.id, address: ana.other, profile: "ana" });
    const copy = await exportHyphaBridge(pool, ana.id);
    expect(copy.accounts).toMatchObject([{ address: ana.at, hypha_id: "gone", profile_slug: "ana" }]);
    expect(copy.linkRequests).toMatchObject([{ address: ana.other, state: "waiting" }]);
    await forgetHyphaBridgeFor(pool, ana.id);
    expect(await exportHyphaBridge(pool, ana.id)).toMatchObject({ wallets: [], accounts: [], linkRequests: [] });
  });

  // ── The way onto Hypha ─────────────────────────────────────────────────────

  describe("the launch list", () => {
    const facts = (over: Partial<SpaceFacts> = {}): SpaceFacts => ({ members: [hex(1), hex(2), hex(3)], quorum: 51, unity: 51, votingPowerSource: 2, joinMethod: 2, executor: hex(9), creator: hex(1), ...over });
    const paid: SpaceSubscription = { active: true, paidUntil: "2027-06-01T00:00:00.000Z", trialLeft: false };
    const space = (f: SpaceFacts | null, s: SpaceSubscription | null): SpaceChain => ({ spaceFacts: async () => f, subscription: async () => s });
    const look = (c: SpaceChain) => hyphaLaunch(pool, c, { name: "The Long Name Of A Place By The River And The Two Hills", purpose: "To live well here. ".repeat(40) });

    beforeEach(async () => {
      await setVariable(pool, "hypha.org_url", "https://app.hypha.earth/en/dho/our-place");
      await setVariable(pool, "hypha.space_id", "42");
    });

    it("starts with everything to do, and with words that fit Hypha's form", async () => {
      await setVariable(pool, "hypha.org_url", "");
      await setVariable(pool, "hypha.space_id", "");
      const never = { spaceFacts: async () => { throw new Error("asked"); }, subscription: async () => { throw new Error("asked"); } } as SpaceChain;
      const r = await look(never);
      expect(Object.entries(r.steps).filter(([k]) => k !== "token").every(([, v]) => v === "todo")).toBe(true);
      expect(r.paste.name.length).toBeLessThanOrEqual(50);
      expect(r.paste.purpose.length).toBeLessThanOrEqual(300);
      expect(r.paste.slug).toMatch(/^[a-z0-9-]{1,50}$/);
    });

    it("turns green on what the chain says, and never counts the space as a member of itself", async () => {
      expect((await look(space(facts(), paid))).steps).toMatchObject({ space: "done", number: "done", voting: "done", entry: "done", people: "done", subscription: "done" });
      expect((await look(space(facts({ members: [hex(1), hex(2), hex(9)] }), paid))).steps.people).toBe("todo");
      expect((await look(space(facts({ quorum: 50, unity: 80 }), paid))).steps.voting).toBe("todo");
      expect((await look(space(facts({ votingPowerSource: 1 }), paid))).steps.voting).toBe("todo");
      expect((await look(space(facts({ joinMethod: 0 }), paid))).steps.entry).toBe("todo");
      expect((await look(space(facts(), { active: false, paidUntil: null, trialLeft: true }))).steps.subscription).toBe("done");
      expect((await look(space(facts(), { active: false, paidUntil: "2026-01-01T00:00:00.000Z", trialLeft: false }))).steps.subscription).toBe("todo");
    });

    it("says a silent chain is unread, and never undoes a step", async () => {
      const r = await look(space(null, null));
      expect(r.steps).toMatchObject({ space: "done", number: "unread", voting: "unread", entry: "unread", people: "unread", subscription: "unread" });
      expect(r.space).toBeNull();
    });
  });

  // ── The doors, with a sign-in all the way through ──────────────────────────

  describe("over http", () => {
    const hypha = new FakeHypha();
    const told: string[] = [];
    const stewards = new Set(["steward"]);
    let server: http.Server;
    let base = "";
    let members: string[] | null = [];
    let env: string | undefined;

    const call = async (as: string, method: string, path: string, body?: object, cookie?: string) => {
      const res = await fetch(base + path, { // module-review-ok: the test's own server on loopback
        method, redirect: "manual",
        headers: { ...(as ? { "x-as": as } : {}), ...(cookie ? { cookie } : {}), "content-type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      let json: any = null;
      try { json = JSON.parse(text); } catch { /* a redirect has no body worth reading */ }
      return { status: res.status, body: json, cookie: res.headers.get("set-cookie") ?? "", to: res.headers.get("location") ?? "" };
    };
    const begin = async (as: string) => {
      const r = await call(as, "POST", "/api/hypha/people/connect", {});
      if (r.status !== 200) throw new Error(JSON.stringify(r.body));
      return { url: r.body.url as string, jar: r.cookie.split(";")[0], cookie: r.cookie };
    };
    const comeBack = async (at: URL, jar?: string) => {
      const r = await call("", "GET", at.pathname + at.search, undefined, jar);
      expect(r.status).toBe(302);
      return /^\/profile\?hypha=([a-z-]+)#hypha$/.exec(r.to)?.[1] ?? r.to;
    };

    beforeAll(async () => {
      await hypha.start();
      const app = express();
      app.use(express.json());
      const users = usersRepo(pool);
      const may = async (req: any) => stewards.has(String(req.headers["x-as"]));
      register(app, {
        authedUser: async (req: any) => (req.headers["x-as"] ? users.byId(String(req.headers["x-as"])) : null),
        getPool: () => pool,
        members: users,
        overLimit: async () => false,
        isAdmin: async () => false,
        mayStillSee: may,
        guardCapability: async (req: any, res: any) => (await may(req)) || (res.status(401).json({ error: "auth_required" }), false),
        notify: async (x: any) => { told.push(`${x.userId}: ${x.title}`); },
        notifyAdmins: async (_t: string, title: string) => { told.push(title); },
        village: () => ({ name: "Here", purpose: "To live well" }),
        space: { spaceFacts: async () => (members ? { members, quorum: 51, unity: 51, votingPowerSource: 2, joinMethod: 2, executor: hex(9), creator: hex(1) } : null), subscription: async () => null },
      } as any);
      server = app.listen(0, "127.0.0.1");
      await new Promise((r) => server.once("listening", r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      env = process.env.FRONTEND_URL;
      process.env.FRONTEND_URL = base;
      await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES ('steward','Sol','sol@example.test','h')"); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      await pool.query("INSERT INTO `module_settings` (`module_id`, `lifecycle`) VALUES ('hypha', 'members')"); // module-review-ok: turns Hypha on in the scratch schema this suite provisioned
      await loadModuleSettings(pool);
    });
    afterAll(async () => {
      if (env === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = env;
      await new Promise((r) => server.close(r));
      await new Promise((r) => hypha.server.close(r));
    });
    beforeEach(async () => {
      hypha.over = {};
      hypha.seen.length = 0;
      hypha.sub = `did:privy:${++n}`;
      hypha.address = hex(0xf00000 + n);
      await setVariable(pool, "hypha.space_id", "42");
      await setVariable(pool, "hypha.oauth_issuer", hypha.issuer);
      await setVariable(pool, "hypha.oauth_client_id", CLIENT);
      await setVariable(pool, "hypha.oauth_resource", hypha.resource);
    });

    it("lets a member ask and a steward answer, and nobody else", async () => {
      const ana = await person();
      expect((await call("", "GET", "/api/hypha/people/me")).status).toBe(401);
      expect((await call(ana.id, "POST", "/api/hypha/people/ask", { address: ana.at, profile: "ana" })).status).toBe(201);
      expect(told.at(-1)).toBe("Ana asked to link their Hypha account");
      expect((await call(ana.id, "GET", "/api/admin/hypha/people")).status).toBe(401);
      members = [hex(9), ana.at, hex(0x777)];
      const page = (await call("steward", "GET", "/api/admin/hypha/people")).body;
      const ask = page.requests.find((r: any) => r.userId === ana.id);
      expect(ask).toMatchObject({ name: "Ana", address: ana.at, profileSlug: "ana", clash: false });
      expect((await call(ana.id, "POST", `/api/admin/hypha/people/asks/${ask.id}/confirm`, { address: ana.at })).status).toBe(401);
      expect((await call("steward", "POST", `/api/admin/hypha/people/asks/${ask.id}/confirm`, { address: ana.at })).status).toBe(200);
      expect(told.at(-1)).toBe(`${ana.id}: Your Hypha account is linked`);
      const after = (await call("steward", "GET", "/api/admin/hypha/people")).body;
      expect(after.compared.both).toContainEqual({ name: "Ana", address: ana.at });
      expect(after.compared.onlyThere).toEqual([{ address: hex(0x777), name: null }]);
      members = null;
      expect((await call("steward", "GET", "/api/admin/hypha/people")).body.compared).toBeNull();
    });

    it("links through Hypha, asks for the least, and keeps nothing but the address, the id and the name", async () => {
      const ana = await person();
      expect((await call(ana.id, "GET", "/api/hypha/people/me")).body.signIn).toBe(true);
      const b = await begin(ana.id);
      const q = new URL(b.url).searchParams;
      expect(Object.fromEntries(q)).toMatchObject({ response_type: "code", client_id: CLIENT, scope: "spaces:read", resource: hypha.resource, code_challenge_method: "S256", redirect_uri: `${base}/api/hypha/people/connected` });
      expect(b.cookie).toMatch(/HttpOnly/);
      expect(b.cookie).toMatch(/SameSite=Lax/);
      // The browser's secret is in its cookie and nowhere a passer-by could read it.
      expect(b.url).not.toContain(b.jar.split("=")[1]);
      expect(await comeBack(hypha.agree(b.url), b.jar)).toBe("linked");
      expect(told.at(-1)).toBe(`${ana.id}: Your Hypha account is linked`);
      expect((await call(ana.id, "GET", "/api/hypha/people/me")).body.linked).toEqual({ address: hypha.address, profileSlug: "ana-there", proof: "hypha-signin", spoken: true });
      expect(hypha.seen.filter((s) => s.path.startsWith("/api/v2"))).toMatchObject([{ path: "/api/v2/people/me", query: "include=address" }]);
      expect(hypha.seen.find((s) => s.path.endsWith("/revoke"))?.form?.get("token")).toBe("the-long-one");
      const [rows] = await pool.query<any[]>("SELECT * FROM hypha_wallets WHERE user_id = ?", [ana.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      const [left] = await pool.query<any[]>("SELECT * FROM hypha_connects WHERE user_id = ?", [ana.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect(rows).toMatchObject([{ hypha_id: hypha.sub, added_by: ana.id }]);
      expect(JSON.stringify(rows)).not.toMatch(/ey[A-Z]|long-one/);
      expect(left).toEqual([]);
    });

    it("links nobody in another browser, on a second use, too late, or after the settings changed", async () => {
      const ana = await person();
      const b = await begin(ana.id);
      const back = hypha.agree(b.url);
      expect(await comeBack(back)).toBe("expired");
      const mallory = await person("Mallory");
      const m = await begin(mallory.id);
      // Somebody else's own sign-in cannot carry this answer, nor theirs this browser.
      expect(await comeBack(back, m.jar)).toBe("expired");
      expect(hypha.seen.filter((s) => s.path.endsWith("/token"))).toEqual([]);
      expect(await comeBack(back, b.jar)).toBe("linked");
      expect(await comeBack(back, b.jar)).toBe("expired");

      const late = await begin(ana.id);
      await pool.query("UPDATE hypha_connects SET expires_ms = ? WHERE user_id = ?", [Date.now() - 1, ana.id]); // module-review-ok: fixture SQL against the S5 scratch schema, never a production table
      expect(await comeBack(hypha.agree(late.url), late.jar)).toBe("expired");

      const moved = await begin(ana.id);
      await setVariable(pool, "hypha.oauth_issuer", "http://127.0.0.1:1");
      expect(await comeBack(hypha.agree(moved.url), moved.jar)).toBe("expired");
      await setVariable(pool, "hypha.oauth_issuer", hypha.issuer);
    });

    it("never takes the place of a linked wallet because a sign-in named another", async () => {
      const ana = await person();
      const first = await begin(ana.id);
      const mine = hypha.address;
      expect(await comeBack(hypha.agree(first.url), first.jar)).toBe("linked");
      hypha.address = hex(0xbad000 + ++n);
      const second = await begin(ana.id);
      expect(await comeBack(hypha.agree(second.url), second.jar)).toBe("another");
      expect((await call(ana.id, "GET", "/api/hypha/people/me")).body.linked.address).toBe(mine);
    });

    it("takes a member's word for a wallet a steward linked, and only for the one they were looking at", async () => {
      const ana = await person();
      expect(await linkWallet({ pool, chain: {} as BridgeChain, moduleOn: true }, { userId: ana.id, address: ana.at, confirmAddress: ana.at, by: "steward" })).toMatchObject({ ok: true });
      const mine = async () => (await call(ana.id, "GET", "/api/hypha/people/me")).body.linked;
      expect(await mine()).toMatchObject({ address: ana.at, spoken: false });
      expect((await call("", "POST", "/api/hypha/people/mine", { address: ana.at })).status).toBe(401);
      expect((await call(ana.id, "POST", "/api/hypha/people/mine", { address: ana.other })).status).toBe(409);
      expect((await call(ana.id, "POST", "/api/hypha/people/mine", { address: ana.at })).status).toBe(200);
      expect(await mine()).toMatchObject({ spoken: true });
    });

    it("gives an address back to whoever signs in with it, when a steward had linked it to somebody else and nothing crossed", async () => {
      const [ana, ben] = [await person(), await person("Ben")];
      const ctx: BridgeCtx = { pool, chain: {} as BridgeChain, moduleOn: true };
      expect(await linkWallet(ctx, { userId: ben.id, address: hypha.address, confirmAddress: hypha.address, by: "steward" })).toMatchObject({ ok: true });
      const b = await begin(ana.id);
      expect(await comeBack(hypha.agree(b.url), b.jar)).toBe("linked");
      expect((await call(ana.id, "GET", "/api/hypha/people/me")).body.linked).toMatchObject({ address: hypha.address, spoken: true });
      expect((await call(ben.id, "GET", "/api/hypha/people/me")).body.linked).toBeNull();
      expect(told).toContain(`${ben.id}: The Hypha wallet linked to you here has changed`);
      // Once something has crossed through it, the sign-in alone takes it from nobody.
      hypha.address = hex(0xfee000 + ++n);
      hypha.sub = `did:privy:${n}`;
      expect(await linkWallet(ctx, { userId: ben.id, address: hypha.address, confirmAddress: hypha.address, by: "steward" })).toMatchObject({ ok: true });
      await openMove(ben.id);
      const cleo = await person("Cleo");
      const c = await begin(cleo.id);
      expect(await comeBack(hypha.agree(c.url), c.jar)).toBe("taken");
    });

    it("says what went wrong, and links nothing, for every answer Hypha can give", async () => {
      const ana = await person();
      const run = async (over: FakeHypha["over"], change: (back: URL) => void = () => undefined) => {
        hypha.over = {};
        const b = await begin(ana.id);
        hypha.over = over;
        const back = hypha.agree(b.url);
        change(back);
        const said = await comeBack(back, b.jar);
        expect((await call(ana.id, "GET", "/api/hypha/people/me")).body.linked).toBeNull();
        return said;
      };
      const error = (e: string) => (back: URL) => { back.searchParams.delete("code"); back.searchParams.set("error", e); };
      expect(await run({}, error("access_denied"))).toBe("cancelled");
      expect(await run({}, error("temporarily_unavailable"))).toBe("silent");
      expect(await run({}, error("invalid_scope"))).toBe("not-allowed");
      expect(await run({}, (b) => b.searchParams.delete("code"))).toBe("not-proven");
      expect(await run({}, (b) => b.searchParams.set("iss", "https://evil.example.test"))).toBe("not-proven");
      expect(await run({ noIss: true })).toBe("not-proven");
      // A login server that does not promise to name itself may still not name somebody else.
      expect(await run({ meta: { authorization_response_iss_parameter_supported: false } }, (b) => b.searchParams.set("iss", "https://evil.example.test"))).toBe("not-proven");
      expect(await run({}, (b) => b.searchParams.set("code", "made-up"))).toBe("not-proven");
      expect(await run({}, (b) => b.searchParams.append("state", "twice"))).toBe("expired");
      expect(await run({ tokenStatus: 500 })).toBe("silent");
      expect(await run({ tokenStatus: 400, tokenBody: { error: "invalid_target" } })).toBe("not-proven");
      expect(await run({ claims: { aud: "https://elsewhere.example.test" } })).toBe("not-proven");
      expect(await run({ signWith: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey })).toBe("not-proven");
      expect(await run({ me: { sub: "did:privy:somebody-else" } })).toBe("not-proven");
      expect(await run({ me: { address: null } })).toBe("no-wallet");
      expect(await run({ me: { address: "0x12" } })).toBe("no-wallet");
      expect(await run({ meStatus: 403, me: { error: "A Hypha profile is required", code: "no_profile" } })).toBe("no-profile");
      expect(await run({ meStatus: 403, me: { error: "access_denied", code: "access_denied" } })).toBe("not-allowed");
      expect(await run({ meStatus: 429 })).toBe("silent");
      expect(await run({ meta: { token_endpoint: "https://evil.example.test/token" } })).toBe("not-proven");
      expect(await run({ meta: { issuer: "https://evil.example.test" } })).toBe("not-proven");
      expect(await run({ down: new Set(["/api/auth/jwks.json"]) })).toBe("silent");
      // A Hypha that will not cancel the long token has still said who this is.
      hypha.over = { down: new Set(["/api/auth/oauth2/revoke"]) };
      const b = await begin(ana.id);
      expect(await comeBack(hypha.agree(b.url), b.jar)).toBe("linked");
    });

    it("offers no button until every setting is there, and names what is missing", async () => {
      const ana = await person();
      const shown = async () => (await call("steward", "GET", "/api/admin/hypha/people")).body.signIn;
      expect(await shown()).toEqual({ ready: true, started: true, missing: [], redirectUri: `${base}/api/hypha/people/connected` });
      await setVariable(pool, "hypha.oauth_issuer", "ftp://hypha");
      await setVariable(pool, "hypha.oauth_resource", "");
      expect(await shown()).toMatchObject({ ready: false, started: true, missing: ["hypha.oauth_issuer", "hypha.oauth_resource"] });
      expect((await call(ana.id, "GET", "/api/hypha/people/me")).body.signIn).toBe(false);
      expect((await call(ana.id, "POST", "/api/hypha/people/connect", {})).body.code).toBe("hypha.signInClosed");
      await setVariable(pool, "hypha.oauth_client_id", "");
      await setVariable(pool, "hypha.oauth_issuer", "");
      delete process.env.FRONTEND_URL;
      expect(await shown()).toMatchObject({ ready: false, started: false, redirectUri: null });
      process.env.FRONTEND_URL = base;
    });

    it("answers a silent Hypha without starting anything, and a closed part at the last step too", async () => {
      const ana = await person();
      hypha.over = { down: new Set(["/.well-known/oauth-authorization-server"]) };
      expect((await call(ana.id, "POST", "/api/hypha/people/connect", {})).status).toBe(503);
      hypha.over = {};
      const b = await begin(ana.id);
      await setVariable(pool, "hypha.people", "off");
      expect(await comeBack(hypha.agree(b.url), b.jar)).toBe("closed");
      expect((await call(ana.id, "GET", "/api/hypha/people/me")).body.linked).toBeNull();
    });
  });
});
