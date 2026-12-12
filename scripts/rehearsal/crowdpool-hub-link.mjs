/**
 * JOURNEY F's HUB HALF, part one: link the rehearsal village's shared campaign on a LOCAL hub, through the hub's
 * own linking code, on a scratch hub schema.
 *
 * The hub's fetcher reaches only an https origin on a named public host, and refuses loopback by design (its
 * server/lib/village-share-fetch.ts). A rehearsal village is loopback. So this helper calls the hub's own
 * `linkVillageCampaign` with the two seams that function already takes (`VillageFetchDeps.resolve` and
 * `.request`): `resolve` answers a documentation address (TEST-NET, never dialled) for the village's .test name,
 * and `request` sends the same GET to the loopback village over http. Everything else is the hub's code unchanged:
 * the origin allow-list, the key pinned from /.well-known/village.json, the signature check, the document reader,
 * the row it stores. Nothing here edits the hub.
 *
 * Run it from the HUB's worktree, under the hub's own tsx, so the hub's imports resolve there:
 *
 *   cd <hub worktree>
 *   HUB_DATABASE_URL=mysql://root:pw@127.0.0.1:3307/village_rehearsal_crowdpool_hub \
 *   VILLAGE_BASE=http://127.0.0.1:5874 VILLAGE_PUBLIC_ORIGIN=https://village.example.test CAMPAIGN_SLUG=rehearsal-campaign \
 *   node --import tsx <village-os>/scripts/rehearsal/crowdpool-hub-link.mjs
 *
 * It prints one JSON line: { linked, id, refusal, view } where `view` is the hub's own `getVillageCampaign(id)`.
 * Guards: the hub database must be a loopback scratch schema with the crowdpool rehearsal's prefix; the village
 * base must be loopback; the public origin must be https on the reserved .test domain.
 */
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { assertLocalBase } from "./guard.mjs";

const HUB = process.cwd();
const dbUrl = process.env.HUB_DATABASE_URL ?? "";
const base = process.env.VILLAGE_BASE ?? "";
const origin = process.env.VILLAGE_PUBLIC_ORIGIN ?? "";
const slug = process.env.CAMPAIGN_SLUG ?? "";

function refuse(why) {
  console.log(JSON.stringify({ linked: false, refusal: `guard: ${why}` }));
  process.exit(2);
}

let db;
try {
  db = new URL(dbUrl);
} catch {
  refuse("HUB_DATABASE_URL does not parse");
}
if (db.protocol !== "mysql:" || !["127.0.0.1", "localhost", "::1", "[::1]"].includes(db.hostname)) refuse("the hub database must be a loopback mysql://");
if (!/^\/village_rehearsal_crowdpool(_[a-z0-9]+)*$/.test(db.pathname)) refuse(`the hub schema must start with village_rehearsal_crowdpool, got ${db.pathname}`);
try {
  assertLocalBase(base);
} catch (e) {
  refuse(e.message);
}
if (!/^https:\/\/[a-z0-9.-]+\.test$/.test(origin)) refuse("VILLAGE_PUBLIC_ORIGIN must be https on the reserved .test domain");
if (!slug) refuse("CAMPAIGN_SLUG is empty");

// The hub reads DATABASE_URL lazily (its server/db.ts); set it to the scratch schema before importing anything.
process.env.DATABASE_URL = dbUrl;

const mod = (rel) => import(pathToFileURL(path.join(HUB, rel)).href);
const { linkVillageCampaign, getVillageCampaign } = await mod("server/lib/village-share.ts");
const { shareDocUrl } = await mod("shared/villageShare.ts");

/** 192.0.2.10 is TEST-NET-1 (RFC 5737): public to the hub's private-address check, and never dialled here. */
const resolve = async () => [{ address: "192.0.2.10", family: 4 }];

/** The same GET, sent to the loopback village. The hub decided the URL; this only carries it. */
const request = (url, options, onResponse) => {
  const local = new URL(url.pathname + url.search, base);
  const { lookup: _lookup, agent: _agent, servername: _sn, ...rest } = options ?? {};
  return http.request(local, { ...rest, agent: false }, onResponse);
};

const address = shareDocUrl ? shareDocUrl(origin, slug) : `${origin}/api/public/crowdpool/${slug}/share.json`;
const out = { address };
try {
  const attempt = await linkVillageCampaign(address, 1, { resolve, request });
  out.linked = !!attempt.ok;
  out.id = attempt.ok ? attempt.id : null;
  out.refusal = attempt.ok ? null : attempt.refusal ?? attempt;
  out.view = attempt.ok ? await getVillageCampaign(attempt.id) : null;
} catch (e) {
  out.linked = false;
  out.refusal = `threw: ${String(e?.message ?? e).slice(0, 300)}`;
}
console.log(JSON.stringify(out));
process.exit(out.linked ? 0 : 1);
