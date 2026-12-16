/**
 * THE SHARE PUBLISHER: what a village serves when "Share on the hub" is on (tasks.md ENGINE-12, lane FLOW;
 * share-contract.md sections 2 to 4; the coordinator's reading C2).
 *
 *   GET /api/public/crowdpool/shares.json         signed list of the campaigns shared now
 *   GET /api/public/crowdpool/:slug/share.json    the signed campaign document, shared or withdrawn
 *
 * WHAT IT SERVES IS THE CONTRACT'S OWN DOCUMENT. `buildShareDoc` and `withdrawnShareDoc` (shared/crowdpool/share.ts)
 * build it from the tally and the campaign; this file only gathers the inputs, signs with the village's existing
 * ed25519 key (`signDocument`, server/lib/villageExport.ts) and answers. Before it answers, it reads its own
 * document back through `readShareDoc`, the reader the hub ports, and refuses to serve one that reader refuses:
 * the village never publishes a document the hub would have to throw away.
 *
 * THE ANSWERS (share-contract section 3).
 *   200 shared     the signed document.
 *   200 withdrawn  the signed withdrawn document, once a campaign that was shared has been switched off, so the hub
 *                  tells "switched off" from "the village is down".
 *   404            a slug never shared, or unknown, or the module off (or in preview).
 *   TEST (K46 d)   a campaign marked TEST is never in the list, and its slug answers as one switched off: withdrawn if it
 *                  was ever shared, else 404. Its own document is never built.
 *   503            the village cannot sign (`NO_SIGNING_KEY_SENTENCE`), or its own document failed the reader, or
 *                  its public origin is not https (the join link must be https on the village's origin).
 *
 * WHY NOT `requireModule`. The contract says the routes mount behind the crowdpool module, so a village with the
 * module off answers 404. But `requireModule` answers 401 to a signed-out caller when the module is at `members`,
 * and the hub is always signed out: a village that keeps its visitor gate (R29 item 6) would refuse the very hub it
 * switched sharing on for. So this route reads the lifecycle itself: off and preview answer 404 as `requireModule`
 * does, members and public serve, and the share switch is the village's explicit word that this one document is
 * public. Reported to the coordinator as a correction to share-contract.md section 3.
 *
 * PRIVACY IS THE CONTRACT'S (share.ts): no field can hold one person's amount, totals obey the public floor, a
 * name appears only with its owner's tick and only once confirmed, never beside a role, lot, part or amount.
 */
import type { Express, Request, Response } from "express";
import {
  buildShareDoc,
  needFill,
  readShareDoc,
  tallyOf,
  toTallyRow,
  withdrawnShareDoc,
  type CampaignNeed,
  type CampaignSettings,
  type CampaignStatus,
  type CofounderEntry,
  type Offer,
  type ShareDoc,
  type ValueTable,
} from "../../shared/crowdpool";
import { DEFAULT_CROWDPOOL_DISCLAIMER } from "../lib/crowdpoolMail";

/** The protocol name `/.well-known/village.json` announces while a campaign is shared (share-contract section 2). */
export const CROWDPOOL_SHARE_PROTOCOL = "crowdpool-share/1";
export const SHARES_PATH = "/api/public/crowdpool/shares.json";

/** One campaign as the publisher needs it, read through ENGINE's repos. */
export interface ShareSourceCampaign {
  id: string;
  slug: string;
  title: string;
  summary: string;
  status: CampaignStatus;
  /** The share switch now. */
  shared: boolean;
  /** Whether it was ever shared: a withdrawn document for those, a 404 for the rest. */
  everShared: boolean;
  settings: CampaignSettings;
  table: ValueTable;
  needs: CampaignNeed[];
  /** Every offer with its parts' `deliveredMinor` filled from the delivery records. */
  offers: Offer[];
  /** Everyone who could be named, with their tick and whether their offer is confirmed. */
  cofounders: CofounderEntry[];
  disclaimer: string | null;
  investorUrl: string | null;
  /**
   * K46 (d): the campaign is marked TEST, so its document is never served to the hub. One shared before the mark (the
   * mark is set before any offer, so it held nothing) answers withdrawn, and the hub drops it; one never shared, 404.
   */
  test: boolean;
}

export type Lifecycle = "off" | "preview" | "members" | "public";

export interface ShareDeps {
  lifecycle(): Lifecycle;
  campaignBySlug(slug: string): Promise<ShareSourceCampaign | null>;
  sharedSlugs(): Promise<string[]>;
  instanceId(): string;
  villageName(): string;
  /** The village's public origin. */
  origin(): string;
  canSign(): boolean;
  /** `signDocument(doc, signingKey(), signedAt)`, bound by the server. */
  sign<T extends Record<string, any>>(doc: T, signedAt: string): T & { proof: unknown };
  now(): Date;
}

/** The module is served to the hub at members and public; off and preview are hidden, as `requireModule` hides them. */
export function sharingServed(lc: Lifecycle): boolean {
  return lc === "members" || lc === "public";
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** An https origin with no path and no trailing slash, or null when the village has none. */
export function publicOrigin(raw: string): string | null {
  try {
    const u = new URL(String(raw ?? "").trim());
    return u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** Only an https link travels as the investor route. */
const httpsOrNull = (raw: string | null): string | null => {
  const s = String(raw ?? "").trim();
  return /^https:\/\/[^\s]+$/.test(s) ? s : null;
};

/**
 * The document for one campaign, or null when it was never shared. Pure apart from what it is handed: the same
 * campaign and moment always build the same document.
 */
export function shareDocFor(c: ShareSourceCampaign, v: { instanceId: string; villageName: string; origin: string }, generatedAt: string): ShareDoc | null {
  if (!c.shared || c.test === true) return c.everShared ? withdrawnShareDoc({ instanceId: v.instanceId, campaign: { id: c.id, slug: c.slug }, generatedAt }) : null;
  const rows = c.offers.map((o) => toTallyRow(o, c.settings, c.table));
  return buildShareDoc({
    instanceId: v.instanceId,
    village: { name: v.villageName, origin: v.origin },
    campaign: { id: c.id, slug: c.slug, title: c.title, summary: c.summary, status: c.status },
    settings: c.settings,
    tally: tallyOf(rows),
    needs: c.needs,
    fills: needFill(c.needs, c.offers, c.settings.publicBasis),
    cofounders: c.cofounders,
    disclaimer: { text: String(c.disclaimer ?? "").trim() || DEFAULT_CROWDPOOL_DISCLAIMER, investorUrl: httpsOrNull(c.investorUrl) },
    generatedAt,
  });
}

/** What `/.well-known/village.json` adds while any campaign is shared and the module is served. */
export async function crowdpoolShareDiscovery(deps: Pick<ShareDeps, "lifecycle" | "sharedSlugs">): Promise<{ supports: string[]; links: Record<string, string> }> {
  if (!sharingServed(deps.lifecycle())) return { supports: [], links: {} };
  const slugs = await deps.sharedSlugs();
  return slugs.length ? { supports: [CROWDPOOL_SHARE_PROTOCOL], links: { crowdpoolShares: SHARES_PATH } } : { supports: [], links: {} };
}

const notFound = (res: Response) => res.status(404).json({ error: "not_found" });
const unavailable = (res: Response, reason: string) => res.status(503).json({ error: "share_unavailable", reason });

function cachePublic(res: Response): void {
  res.setHeader("Cache-Control", "public, max-age=300");
}

export function register(app: Express, deps: ShareDeps): void {
  /** The campaigns shared now, signed, so a hub can find them without a pasted link. */
  app.get(SHARES_PATH, async (_req: Request, res: Response) => {
    if (!sharingServed(deps.lifecycle())) return notFound(res);
    if (!deps.canSign()) return unavailable(res, "cannot_sign");
    const origin = publicOrigin(deps.origin());
    if (!origin) return unavailable(res, "no_https_origin");
    const slugs = (await deps.sharedSlugs()).filter((s) => SLUG.test(s)).sort();
    const generatedAt = deps.now().toISOString();
    const doc = {
      type: "crowdpool-shares",
      v: 1,
      instanceId: deps.instanceId(),
      campaigns: slugs.map((slug) => ({ slug, href: `/api/public/crowdpool/${slug}/share.json` })),
      generatedAt,
    };
    cachePublic(res);
    res.json(deps.sign(doc, generatedAt));
  });

  /** One campaign's document: shared, withdrawn, or nothing. */
  app.get("/api/public/crowdpool/:slug/share.json", async (req: Request, res: Response) => {
    if (!sharingServed(deps.lifecycle())) return notFound(res);
    const slug = String(req.params.slug ?? "");
    if (!SLUG.test(slug)) return notFound(res);
    const c = await deps.campaignBySlug(slug);
    if (!c) return notFound(res);
    if (!deps.canSign()) return unavailable(res, "cannot_sign");
    const origin = publicOrigin(deps.origin());
    if (!origin) return unavailable(res, "no_https_origin");
    const generatedAt = deps.now().toISOString();
    const doc = shareDocFor(c, { instanceId: deps.instanceId(), villageName: deps.villageName(), origin }, generatedAt);
    if (!doc) return notFound(res);
    // The village reads its own document as the hub will, and never serves one the hub must refuse.
    const read = readShareDoc(doc);
    if (!read.ok) return unavailable(res, `own_document_refused:${read.problem}`);
    cachePublic(res);
    res.json(deps.sign(doc as unknown as Record<string, any>, generatedAt));
  });
}
