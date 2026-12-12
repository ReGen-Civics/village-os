/**
 * THE CROWDPOOL ROOM'S ONE DOOR TO THE SERVER (tasks.md section 4, ROOM; plan.md section 4, the admin routes).
 *
 * Every read and every press of the room goes through this file, so when lane ENGINE pushes its routes the room changes
 * here and nowhere else. The routes are plan.md's; the bodies are the crowdpool contract's own shapes
 * (`shared/crowdpool/`, vendored byte-identical): `CampaignSettings`, `ValueTable`, `Offer`, `CampaignNeed`, `Lot`,
 * `LotCategory`. What the contract does not carry (the steward's private facts about an offer, its log, the delivery
 * records, the updates) is typed here as the room reads it, each field named for the table column plan.md section 3
 * gives it. ENGINE may name them differently: this file is the one place that follows.
 *
 * THE ROOM COMPUTES EVERY FIGURE ITSELF, FROM THE CONTRACT. The board read hands over the offers, the settings and the
 * value table, and the room runs `tallyOf`, `acceptAll`, `checkOffer` and the rest on them (CrowdpoolFigures.ts). The
 * member page runs the same functions on the same rows, so a number in the room equals the member page's number for
 * the same moment. A figure the server sends beside the offers is never drawn.
 *
 * Every route here is behind `requireModule("crowdpool")` and `crowdpool.manage` on the server; the room asks nothing
 * while the module is off (CrowdpoolRoom.tsx).
 */
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { moduleOffOf } from "@/lib/moduleOff";
import type { CampaignNeed, CampaignSettings, Lot, LotCategory, Offer, OfferState, ValueTable } from "@shared/crowdpool/model";
import type { Hold } from "@shared/crowdpool/tokens";

/** plan.md section 4, the steward's routes. */
export const CROWDPOOL_ROUTES = {
  campaigns: "/admin/crowdpool/campaigns",
  campaign: (id: string) => `/admin/crowdpool/campaigns/${encodeURIComponent(id)}`,
  board: (id: string) => `/admin/crowdpool/campaigns/${encodeURIComponent(id)}/board`,
  importLots: (id: string, dryRun: boolean) => `/admin/crowdpool/campaigns/${encodeURIComponent(id)}/lots/import${dryRun ? "?dryRun=1" : ""}`,
  acceptAll: (id: string) => `/admin/crowdpool/campaigns/${encodeURIComponent(id)}/accept-all`,
  share: (id: string) => `/admin/crowdpool/campaigns/${encodeURIComponent(id)}/share`,
  updates: (id: string) => `/admin/crowdpool/campaigns/${encodeURIComponent(id)}/updates`,
  move: (offerId: string) => `/admin/crowdpool/offers/${encodeURIComponent(offerId)}/move`,
  offerPlace: (offerId: string) => `/admin/crowdpool/offers/${encodeURIComponent(offerId)}/offer-place`,
  agree: (partId: string) => `/admin/crowdpool/parts/${encodeURIComponent(partId)}/agree`,
  delivery: (id: string, act: DeliveryAct) => `/admin/crowdpool/deliveries/${encodeURIComponent(id)}/${act}`,
  /** The map's own masterplan (server/routes/mapMasterplan.ts): the room reads what is kept and never uploads a second way. */
  masterplan: "/map/masterplan",
} as const;

/** The three presses on a delivery (plan.md section 4). */
export type DeliveryAct = "confirm" | "second-key" | "pause";

/** A campaign's phase, as `crowdpool_campaigns.status` holds it (plan.md section 3). */
export const CAMPAIGN_PHASES = ["draft", "open", "accepting", "closed"] as const;
export type CampaignPhase = (typeof CAMPAIGN_PHASES)[number];

/** One campaign's head: what the list and the room's heading read. */
export interface CampaignHead {
  id: string;
  slug: string;
  title: string;
  status: CampaignPhase;
  /** Whether "Share on the hub" is on (C2). */
  shared: boolean;
  /** The village's zone, an IANA name: every date and time the room writes is labelled with it (REC-41). */
  timeZone: string;
  /** The village's own disclaimer words (R16), or null for the platform's default. */
  disclaimer: string | null;
}

/** What only the steward reads about one offer: the private side of `crowdpool_offers` and its holders. */
export interface OfferFacts {
  offerId: string;
  /** The names on the offer (`crowdpool_offer_holders.name`). Steward only; never in a public read. */
  names: string[];
  /** When it was sent, ISO; null for a draft. */
  sentAt: string | null;
  /** When it first met its minimum (`completed_at`, Q26's tie-break), ISO, or null. */
  completedAt: string | null;
  /** The steward's reason for its last answer (`state_reason`). */
  stateReason: string | null;
  /** For a decline, the one real alternative offered (research REC-27). */
  alternative: string | null;
  waitlistPosition: number | null;
  waitlistedAt: string | null;
  acceptedAt: string | null;
  confirmedAt: string | null;
  /**
   * R25: value the offer's people already hold in the village's token, counted toward their minimum, in the campaign's
   * minor units. Absent while the read does not carry it; then the room says nothing about holdings.
   */
  heldValueMinor?: number | null;
}

/** One line of an offer's log (`crowdpool_offer_events`, REC-46): by a role, never a stranger's name. */
export interface OfferEvent {
  id: string;
  offerId: string;
  partId: string | null;
  kind: string;
  fromState: OfferState | null;
  toState: OfferState | null;
  /** The role that pressed ("steward", "co-founder", "the village"), never a person's name. */
  actorRole: string | null;
  note: string | null;
  at: string;
}

/** One scheduled delivery of a part (`crowdpool_deliveries`). */
export interface DeliveryRow {
  id: string;
  offerId: string;
  partId: string;
  /** YYYY-MM-DD in the village's zone. */
  dueOn: string;
  /** The scheduled share of the promise, minor units. */
  valueMinor: number;
  /** When the person said it was delivered, ISO. */
  saidAt: string | null;
  confirmedAt: string | null;
  /** Who recorded it, by name and id, for the second key (REC-38). */
  confirmedBy: { id: string; name: string } | null;
  secondKeyBy: { id: string; name: string } | null;
  pausedAt: string | null;
  /** What holds its tokens (`routeFor`): the legal ruling for cash (R5), `money_in` while it is unbuilt (K1). */
  holds: Hold[];
  /** Token minor units owed for it, or null while the village's rate is blank (R13). */
  tokenUnits: number | null;
  issuedAt: string | null;
}

/** One update posted to the co-founders (`crowdpool_updates`, REC-37). */
export interface UpdateRow {
  id: string;
  title: string;
  body: string;
  postedAt: string;
  /** The role that posted it. */
  postedBy: string;
}

/** `GET /api/admin/crowdpool/campaigns/:id/board`: everything the room computes from, in the contract's shapes. */
export interface BoardRead {
  campaign: CampaignHead;
  settings: CampaignSettings;
  table: ValueTable;
  needs: CampaignNeed[];
  offers: Offer[];
  facts: OfferFacts[];
  events: OfferEvent[];
  deliveries: DeliveryRow[];
  updates: UpdateRow[];
  /** The village's day, YYYY-MM-DD in its zone, as the server read it. */
  today: string;
  /** Whether the members' comment window before accept all is still open (REC-45). */
  commentWindowOpen: boolean;
  /** Who is reading, so the room can refuse the recorder's own second key before the press. */
  you: { id: string };
}

/** The lot import's answer, dry run or not (Q19, R23): the contract's own lot shapes, plus each line it could not read. */
export interface LotImport {
  categories: LotCategory[];
  lots: Lot[];
  problems: Array<{ line: number; words: string }>;
  /** False on a dry run; true once the lots were kept. */
  kept: boolean;
}

/** The map's masterplan record, as far as the room reads it (`MasterplanRecord`, shared/mapFromMasterplan.ts). */
export interface MasterplanSeen {
  url: string;
  originalName: string;
  filename: string;
  uploadedAt: string;
}

/** A read, kept with its status, so a refusal, a module that is off and a failure each say what they are. */
export type Got<T> =
  | { phase: "loading" }
  | { phase: "ready"; body: T }
  | { phase: "off"; module: string }
  | { phase: "refused"; status: number; message: string | null }
  | { phase: "failed"; status: number; message: string | null };

/** What a press came back with. A refusal keeps the server's own words. */
export type Pressed<T> = { ok: true; body: T } | { ok: false; status: number; message: string | null };

/** The server's answer read into a `Got`. PURE. */
export function gotOf<T>(status: number, ok: boolean, body: unknown, isShape: (b: unknown) => b is T): Got<T> {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const off = moduleOffOf(typeof b?.error === "string" ? b.error : null, typeof b?.module === "string" ? b.module : null, "crowdpool");
  if (off !== null) return { phase: "off", module: off };
  if (ok && isShape(body)) return { phase: "ready", body };
  const message = b ? refusal(b, "") || null : null;
  if (status === 401 || status === 403) return { phase: "refused", status, message };
  return { phase: "failed", status, message };
}

export async function getJson<T>(path: string, token: string, isShape: (b: unknown) => b is T): Promise<Got<T>> {
  try {
    const r = await fetch(`${API_BASE}${path}`, { headers: authHeaders(token) });
    const body = await r.json().catch(() => null);
    return gotOf(r.status, r.ok, body, isShape);
  } catch {
    return { phase: "failed", status: 0, message: null };
  }
}

export async function send<T>(path: string, token: string, method: "POST" | "PUT", payload: unknown): Promise<Pressed<T>> {
  try {
    const r = await fetch(`${API_BASE}${path}`, {
      method,
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify(payload ?? {}),
    });
    const body = await r.json().catch(() => null);
    if (r.ok) return { ok: true, body: body as T };
    return { ok: false, status: r.status, message: body ? refusal(body, "") || null : null };
  } catch {
    return { ok: false, status: 0, message: null };
  }
}

const isObj = (b: unknown): b is Record<string, unknown> => !!b && typeof b === "object" && !Array.isArray(b);

export const isCampaignList = (b: unknown): b is { campaigns: CampaignHead[] } => isObj(b) && Array.isArray(b.campaigns);
export const isBoard = (b: unknown): b is BoardRead =>
  isObj(b) && isObj(b.campaign) && isObj(b.settings) && isObj(b.table) && Array.isArray(b.offers) && Array.isArray(b.facts) && typeof b.today === "string";
export const isMasterplan = (b: unknown): b is { masterplan: MasterplanSeen | null } => isObj(b) && "masterplan" in b;

// ── The presses ─────────────────────────────────────────────────────────────

/** A steward's answer to an offer: shortlist (with a lot, by lots), waitlist or decline, each with a reason (`canMove`). */
export interface MoveBody {
  to: OfferState;
  reason: string | null;
  /** For a decline: the one real alternative (REC-27). */
  alternative: string | null;
  /** By lots: the lot the steward assigns when shortlisting. */
  lotId: string | null;
}

export const moveOffer = (token: string, offerId: string, body: MoveBody) => send<unknown>(CROWDPOOL_ROUTES.move(offerId), token, "POST", body);
export const offerPlace = (token: string, offerId: string) => send<unknown>(CROWDPOOL_ROUTES.offerPlace(offerId), token, "POST", {});
/** A steward's agreed value for an appraised part, or the answer to an add-on (REC-18). */
export const agreePart = (token: string, partId: string, body: { agreedValueMinor?: number | null; addOn?: "accepted" | "declined" }) => send<unknown>(CROWDPOOL_ROUTES.agree(partId), token, "POST", body);
/**
 * Accept all shortlisted offers (R4). The room sends the ids its preview listed, so a server whose own list differs
 * refuses instead of emailing someone the steward never saw.
 */
export const acceptAllNow = (token: string, campaignId: string, offerIds: readonly string[]) => send<unknown>(CROWDPOOL_ROUTES.acceptAll(campaignId), token, "POST", { offerIds });
export const pressDelivery = (token: string, id: string, act: DeliveryAct) => send<unknown>(CROWDPOOL_ROUTES.delivery(id, act), token, "POST", {});
export const setShared = (token: string, campaignId: string, shared: boolean) => send<unknown>(CROWDPOOL_ROUTES.share(campaignId), token, "PUT", { shared });
export const postUpdate = (token: string, campaignId: string, body: { title: string; body: string }) => send<UpdateRow>(CROWDPOOL_ROUTES.updates(campaignId), token, "POST", body);
export const saveCampaign = (token: string, campaignId: string, body: { settings: CampaignSettings; table: ValueTable; title: string; disclaimer: string | null }) =>
  send<unknown>(CROWDPOOL_ROUTES.campaign(campaignId), token, "PUT", body);
export const startCampaign = (token: string, body: { title: string; slug: string }) => send<CampaignHead>(CROWDPOOL_ROUTES.campaigns, token, "POST", body);
/** The lot CSV, as text, through ENGINE's import: a dry run first, then the same text kept (Q19). */
export const importLots = (token: string, campaignId: string, csv: string, dryRun: boolean) => send<LotImport>(CROWDPOOL_ROUTES.importLots(campaignId, dryRun), token, "POST", { csv });
