/**
 * The share publisher (tasks.md ENGINE-12): the served document passes the contract's own reader, verifies against
 * the village's key as a hub pins it, a withdrawn document when sharing is off, 404 for a slug never shared, and
 * `village.json` names `crowdpool-share/1` only while something is shared.
 *
 * Signed with a real ed25519 key through the real `signDocument`, and verified the way share-contract.md section 5
 * says a hub must: from the PINNED raw key (`publicKeyBase64url`), never a PEM the document offers.
 */
import crypto from "node:crypto";
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pemFromRawPublicKey, publicKeyBlock, signDocument, verifyDocument, type SigningKey } from "../lib/villageExport";
import { canonicalJson } from "../../shared/canonicalJson";
import { readShareDoc, signingBody, type CofounderEntry, type Offer } from "../../shared/crowdpool";
import { EUR, lotOffer, lotSettings, role, table } from "../../shared/crowdpool/__fixtures__/campaign";
import { DEFAULT_CROWDPOOL_DISCLAIMER } from "../lib/crowdpoolMail";
import { CROWDPOOL_SHARE_PROTOCOL, crowdpoolShareDiscovery, publicOrigin, register, type Lifecycle, type ShareSourceCampaign } from "./crowdpoolShare";

function makeKey(): SigningKey {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    kid: "k-test",
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    createdAt: "2027-01-01T00:00:00.000Z",
  };
}

const KEY = makeKey();
/** What a hub pins from village.json: the raw 32 bytes, base64url. */
const PINNED = publicKeyBlock(KEY).publicKeyBase64url;
const PRIVATE_EMAIL = "co-founder@examples.invalid";

const confirmed = (id: string, lot: string, state: Offer["state"] = "confirmed"): Offer =>
  lotOffer([role({ id: `r-${id}`, holderRef: `holder-${id}` })], "cat-a", lot, { id, holders: [{ ref: `holder-${id}` }], state });

const cofounders: CofounderEntry[] = [
  { displayName: "Named Person", seatKind: "person", showName: true, confirmed: true },
  { displayName: "Ticked Not Confirmed", seatKind: "household", showName: true, confirmed: false },
  { displayName: "Did Not Tick", seatKind: "person", showName: false, confirmed: true },
  { displayName: PRIVATE_EMAIL, seatKind: "person", showName: true, confirmed: true },
];

function campaign(over: Partial<ShareSourceCampaign> = {}): ShareSourceCampaign {
  return {
    id: "camp-1",
    slug: "founding",
    title: "Founding",
    summary: "Join us",
    status: "open",
    shared: true,
    everShared: true,
    settings: lotSettings(),
    table: table({ tokensPerUnit: 1 }),
    needs: [
      { id: "n-role", kind: "role", label: "Gardener", wanted: 2 },
      { id: "n-cash", kind: "cash", label: "Money", wanted: EUR(100_000) },
    ],
    offers: [confirmed("o1", "a1"), confirmed("o2", "a2"), confirmed("o3", "b1"), confirmed("o4", "c1")],
    cofounders,
    disclaimer: "Crowdpooling here is for co-founders. Investors use the investor route.",
    investorUrl: "https://village.example/invest",
    test: false,
    ...over,
  };
}

let lifecycle: Lifecycle = "members";
let canSign = true;
let origin = "https://village.example";
const campaigns = new Map<string, ShareSourceCampaign>();

let server: http.Server;
let base = "";

beforeAll(async () => {
  const app = express();
  register(app, {
    lifecycle: () => lifecycle,
    campaignBySlug: async (slug) => campaigns.get(slug) ?? null,
    sharedSlugs: async () => Array.from(campaigns.values()).filter((c) => c.shared).map((c) => c.slug),
    instanceId: () => "inst-1",
    villageName: () => "Test Village",
    origin: () => origin,
    canSign: () => canSign,
    sign: (doc, signedAt) => signDocument(doc, KEY, signedAt),
    now: () => new Date("2027-01-01T00:00:00.000Z"),
  });
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address() as { port: number };
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

const get = (p: string) => fetch(`${base}${p}`); // module-review-ok: a test calling its own local server, never an outside host

function reset(): void {
  lifecycle = "members";
  canSign = true;
  origin = "https://village.example";
  campaigns.clear();
}

describe("the shared document", () => {
  it("passes the contract's own reader and verifies against the village's pinned key, and a changed figure does not", async () => {
    reset();
    campaigns.set("founding", campaign());
    const res = await get("/api/public/crowdpool/founding/share.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    const doc = await res.json();
    expect(readShareDoc(doc)).toMatchObject({ ok: true });
    const pinnedPem = pemFromRawPublicKey(PINNED);
    expect(pinnedPem).not.toBeNull();
    expect(verifyDocument(doc, pinnedPem as string)).toBe(true);
    // The bytes signed are exactly what the contract's `signingBody` rebuilds.
    const { proof, ...rest } = doc;
    expect(signingBody(doc)).toBe(canonicalJson({ ...rest, signedAt: proof.signedAt }));
    expect(crypto.verify(null, Buffer.from(signingBody(doc)), pinnedPem as string, Buffer.from(proof.signature, "base64url"))).toBe(true);
    // One figure changed, and it no longer verifies.
    const tampered = structuredClone(doc);
    tampered.targets.cashMinor += 1;
    expect(verifyDocument(tampered, pinnedPem as string)).toBe(false);
    // A key the document did not come from never verifies it.
    expect(verifyDocument(doc, makeKey().publicKeyPem)).toBe(false);
  });

  it("names only people who ticked and are confirmed, and never an address, a holder or an amount beside a name", async () => {
    reset();
    campaigns.set("founding", campaign());
    const doc = await (await get("/api/public/crowdpool/founding/share.json")).json();
    expect(doc.cofounders.named).toEqual([{ displayName: "Named Person", seatKind: "person" }]);
    const body = JSON.stringify(doc);
    for (const secret of [PRIVATE_EMAIL, "Did Not Tick", "Ticked Not Confirmed", "holder-o1", "r-o1"]) expect(body).not.toContain(secret);
    // No cash need ever travels.
    expect(doc.needs.map((n: { kind: string }) => n.kind)).toEqual(["role"]);
    // Four confirmed offers clear the floor of three, so the totals show.
    expect(doc.tally.confirmed.offers).toBe(4);
    expect(doc.tally.confirmed.valueMinor).toBe(4 * EUR(90_000));
    expect(doc.joinUrl).toBe("https://village.example/crowdpool/founding?from=hub");
  });

  it("below the floor shows the count and never a total", async () => {
    reset();
    campaigns.set("founding", campaign({ offers: [confirmed("o1", "a1"), confirmed("o2", "a2")] }));
    const doc = await (await get("/api/public/crowdpool/founding/share.json")).json();
    expect(doc.tally.confirmed).toMatchObject({ offers: 2, valueMinor: null, cashMinor: null });
    expect(readShareDoc(doc).ok).toBe(true);
  });

  it("carries the disclaimer always: the village's words, or the platform's when it wrote none, and only an https investor route", async () => {
    reset();
    campaigns.set("founding", campaign({ disclaimer: "   ", investorUrl: "http://plain.example/invest" }));
    const doc = await (await get("/api/public/crowdpool/founding/share.json")).json();
    expect(doc.disclaimer).toEqual({ text: DEFAULT_CROWDPOOL_DISCLAIMER, investorUrl: null });
  });
});

describe("K46 d: a TEST campaign is never served to the hub", () => {
  it("shared and switched on, it answers withdrawn, with no title, figure or name; never shared, 404; unmarked, its document", async () => {
    reset();
    campaigns.set("founding", campaign({ test: true }));
    const res = await get("/api/public/crowdpool/founding/share.json");
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc).toMatchObject({ shared: false, campaign: { id: "camp-1", slug: "founding" } });
    expect(Object.keys(doc).sort()).toEqual(["campaign", "contract", "generatedAt", "instanceId", "proof", "shared", "type", "v"]);
    expect(JSON.stringify(doc)).not.toContain("Founding");
    expect(JSON.stringify(doc)).not.toContain("Named Person");
    campaigns.set("quiet", campaign({ slug: "quiet", test: true, everShared: false }));
    expect((await get("/api/public/crowdpool/quiet/share.json")).status).toBe(404);
    // The control: the same campaign, unmarked, serves its whole document.
    campaigns.set("founding", campaign({ test: false }));
    expect(await (await get("/api/public/crowdpool/founding/share.json")).json()).toMatchObject({ shared: true, campaign: { title: "Founding" } });
  });
});

describe("withdrawn, missing and refused", () => {
  it("serves a signed withdrawn document once sharing is switched off, with no names and no figures", async () => {
    reset();
    campaigns.set("founding", campaign({ shared: false }));
    const res = await get("/api/public/crowdpool/founding/share.json");
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc).toMatchObject({ type: "crowdpool-campaign", v: 1, shared: false, instanceId: "inst-1", campaign: { id: "camp-1", slug: "founding" } });
    expect(Object.keys(doc).sort()).toEqual(["campaign", "contract", "generatedAt", "instanceId", "proof", "shared", "type", "v"]);
    expect(readShareDoc(doc).ok).toBe(true);
    expect(verifyDocument(doc, pemFromRawPublicKey(PINNED) as string)).toBe(true);
  });

  it("answers 404 for a slug never shared, an unknown slug and a malformed one", async () => {
    reset();
    campaigns.set("quiet", campaign({ slug: "quiet", shared: false, everShared: false }));
    for (const p of ["quiet", "nobody", "Bad_Slug", "x".repeat(81)]) {
      expect((await get(`/api/public/crowdpool/${p}/share.json`)).status, p).toBe(404);
    }
  });

  it("answers 404 with the module off or in preview, and serves at members with no sign-in (the hub is always signed out)", async () => {
    reset();
    campaigns.set("founding", campaign());
    for (const lc of ["off", "preview"] as Lifecycle[]) {
      lifecycle = lc;
      expect((await get("/api/public/crowdpool/founding/share.json")).status, lc).toBe(404);
      expect((await get("/api/public/crowdpool/shares.json")).status, lc).toBe(404);
    }
    for (const lc of ["members", "public"] as Lifecycle[]) {
      lifecycle = lc;
      expect((await get("/api/public/crowdpool/founding/share.json")).status, lc).toBe(200);
    }
  });

  it("answers 503 when the village cannot sign or has no https origin, never an unsigned or off-origin document", async () => {
    reset();
    campaigns.set("founding", campaign());
    canSign = false;
    expect((await get("/api/public/crowdpool/founding/share.json")).status).toBe(503);
    expect((await get("/api/public/crowdpool/shares.json")).status).toBe(503);
    canSign = true;
    origin = "http://localhost:5000";
    const plain = await get("/api/public/crowdpool/founding/share.json");
    expect(plain.status).toBe(503);
    // Refused by the origin check itself, before the village's read-back would also refuse the join link.
    expect(await plain.json()).toEqual({ error: "share_unavailable", reason: "no_https_origin" });
    expect(publicOrigin("https://village.example/some/path")).toBe("https://village.example");
    expect(publicOrigin("not a url")).toBeNull();
  });
});

describe("finding the campaigns", () => {
  it("lists only the campaigns shared now, signed", async () => {
    reset();
    campaigns.set("founding", campaign());
    campaigns.set("old", campaign({ id: "camp-2", slug: "old", shared: false }));
    const doc = await (await get("/api/public/crowdpool/shares.json")).json();
    expect(doc).toMatchObject({ type: "crowdpool-shares", v: 1, instanceId: "inst-1", campaigns: [{ slug: "founding", href: "/api/public/crowdpool/founding/share.json" }] });
    expect(verifyDocument(doc, pemFromRawPublicKey(PINNED) as string)).toBe(true);
  });

  it("village.json names crowdpool-share/1 only while something is shared and the module is served", async () => {
    let shared: string[] = ["founding"];
    let lc: Lifecycle = "members";
    const d = { lifecycle: () => lc, sharedSlugs: async () => shared };
    expect(await crowdpoolShareDiscovery(d)).toEqual({ supports: [CROWDPOOL_SHARE_PROTOCOL], links: { crowdpoolShares: "/api/public/crowdpool/shares.json" } });
    shared = [];
    expect(await crowdpoolShareDiscovery(d)).toEqual({ supports: [], links: {} });
    shared = ["founding"];
    lc = "off";
    expect(await crowdpoolShareDiscovery(d)).toEqual({ supports: [], links: {} });
  });
});
