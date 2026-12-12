/**
 * THE ONE DOOR between the co-founder's pages and the server (lane MEMBER, crowdpool program).
 *
 * Every crowdpool page reads and writes through this file and nowhere else, so when lane ENGINE pushes its routes
 * (plan.md section 4) the swap is this file alone. Until then the shapes below are the ones this lane builds to;
 * `api.fixtures.ts` holds payloads in exactly these shapes, built from the contract (`shared/crowdpool/`), for the
 * tests and the local preview. Nothing in production imports the fixtures.
 *
 * THE FIGURES. Every amount a page shows is either a contract function's output computed here in the browser
 * (`checkOffer`, `roleValueMinor`, `offerValue`, `placeMinimumMinor`, `confirmBy`, `deliveryState`), or a contract
 * function's output the server computed and sent (`publicTally`, `publicCashPerOpenPlace`, `needFill`). That is why
 * the campaign read carries the whole `CampaignSettings` and `ValueTable`: the builder runs the same `checkOffer`
 * the server runs on submit, so the red line on the page and the server's refusal are one rule.
 *
 * Money is whole minor units of the campaign's currency, as the contract says.
 */
import type {
  CampaignNeed,
  CampaignSettings,
  NeedFill,
  Offer,
  OfferPart,
  OfferPlace,
  OfferState,
  OpenPlaceCash,
  PublicTally,
  RefusalCode,
  SeatKind,
  ValueTable,
} from "@shared/crowdpool";
import type { CampaignStatus } from "@shared/crowdpool";
import type { PayCeiling } from "@shared/roleCardSections";
import { authToken } from "@/lib/gameApi";

// ── What the server sends ────────────────────────────────────────────────────

/** One village campaign in the list at `/crowdpool`. */
export interface CampaignListItem {
  slug: string;
  title: string;
  status: CampaignStatus;
}

/**
 * The campaign as a person past the Portal reads it: `GET /api/crowdpool/village/:slug`. The village keeps its
 * visitor gate (R29 item 6), so this read is for people who came in; strangers read the ask on the hub through the
 * share switch.
 */
export interface CampaignRead {
  campaign: {
    id: string;
    slug: string;
    title: string;
    /** The village's own words about the campaign, or null. */
    story: string | null;
    status: CampaignStatus;
    /** The village's IANA zone: every date on these pages is read and labelled in it (research REC-41). */
    timezone: string;
    /** How many days the stewards take to answer an offer (research REC-29), or null when the village set none. */
    answerWithinDays: number | null;
    /** When the stewards last posted an update (research REC-37), ISO, or null. */
    lastUpdateAt: string | null;
    /**
     * The co-founder line (R16, R28). `text` null means the platform's own words (`words.ts`); the investor route's
     * address null means the platform's own door (`INVESTOR_ROUTE`).
     */
    disclaimer: { text: string | null; investorUrl: string | null };
  };
  /** The whole settings, so the builder runs `checkOffer` exactly as the server does. */
  settings: CampaignSettings;
  table: ValueTable;
  needs: CampaignNeed[];
  /** `publicTally(tallyOf(rows), settings)`, computed by the server. */
  tally: PublicTally;
  /** `publicCashPerOpenPlace(settings, tally)`, computed by the server. */
  cash: OpenPlaceCash;
  /** `needFill(needs, offers, settings.publicBasis)`, computed by the server. */
  needFill: NeedFill[];
  /** When the figures above were read, ISO. */
  updatedAt: string;
}

/** A role a co-founder may take, from the village's role library (lane ROLES' read, `GET .../roles`). */
export interface CrowdpoolRole {
  id: string;
  title: string;
  /** One line about the role, the village's words, or null. */
  summary: string | null;
  /** The role card's listed band at 100%, or null when it lists no price. */
  band: PayCeiling | null;
  /** The role card's least commitment (drizzle 0385), or null when it sets none. */
  commitmentMin: number | null;
}

/**
 * The offer as its maker edits it. The contract's `Offer` holds no names; the names a household or an organisation
 * gives its members live beside it, private to the maker and the stewards, keyed by the holder's ref.
 */
export interface OfferDraft {
  seatKind: SeatKind;
  holders: Offer["holders"];
  place: OfferPlace;
  parts: OfferPart[];
  /** The holder ref to the name the maker gave that person. Never public. */
  holderLabels: Record<string, string>;
  /** Show my name on the public list of co-founders once I confirm (R15). Starts false. */
  showName: boolean;
}

/** One scheduled delivery of a part, as the server records it. */
export interface DeliveryRecord {
  id: string;
  partId: string;
  /** YYYY-MM-DD in the village's zone. */
  dueOn: string;
  saidDelivered: boolean;
  confirmed: boolean;
  paused: boolean;
}

/** An offer as its maker reads it: `GET /api/crowdpool/offers/:id`, or by the private status link. */
export interface OfferRead {
  offer: Offer;
  draft: Pick<OfferDraft, "holderLabels" | "showName">;
  campaign: CampaignRead["campaign"];
  settings: CampaignSettings;
  table: ValueTable;
  /** When "accept all" accepted it, ISO, or null. `confirmBy` works the deadline from it. */
  acceptedAt: string | null;
  /** The co-founder agreement a confirmation accepts (Q20), by version. */
  agreement: { version: string; url: string | null } | null;
  /** For a waitlisted offer, its place in line. */
  waitlistPosition: number | null;
  /** For a waitlisted or declined offer, the stewards' reason. */
  reason: string | null;
  /** For a shortlisted lot offer, which of the person's choices it holds (1 to 3), or null. */
  preferenceRank: number | null;
  deliveries: DeliveryRecord[];
  /** The private status link's token, so the page can show the link to keep. */
  statusToken: string | null;
}

/** A refusal from the server: the contract's own codes, so the page words them with the same table. */
export interface ServerRefusal {
  error: string;
  codes?: RefusalCode[];
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; refusal: ServerRefusal | null };

// ── The routes (plan.md section 4) ───────────────────────────────────────────

const BASE = "/api/crowdpool";

/** The investor route when the village names none: the investor path's own page. */
export const INVESTOR_ROUTE = "/investor";

function headers(json: boolean): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = authToken();
  if (t) h.Authorization = `Bearer ${t}`; // i18n-ok: an HTTP header, not words
  return h;
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: headers(init.body !== undefined),
    credentials: "same-origin",
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) return { ok: false, status: res.status, refusal: (body as ServerRefusal | null) ?? null };
  return { ok: true, data: body as T };
}

const enc = encodeURIComponent;

export const crowdpoolApi = {
  /** `GET /api/crowdpool/village`: the village's own campaigns. */
  campaigns: () => call<{ campaigns: CampaignListItem[] }>(`/village`),
  campaign: (slug: string) => call<CampaignRead>(`/village/${enc(slug)}`),
  roles: (slug: string) => call<{ roles: CrowdpoolRole[] }>(`/village/${enc(slug)}/roles`),
  /** `POST`: the first save makes the offer as a draft; `checkOffer` may still fail on a draft. */
  createOffer: (slug: string, draft: OfferDraft) => call<{ id: string; state: OfferState }>(`/village/${enc(slug)}/offers`, { method: "POST", body: draft }),
  saveOffer: (id: string, draft: OfferDraft) => call<{ id: string; state: OfferState }>(`/offers/${enc(id)}`, { method: "PUT", body: draft }),
  submitOffer: (id: string) => call<{ id: string; state: OfferState; statusToken: string | null }>(`/offers/${enc(id)}/submit`, { method: "POST", body: {} }),
  withdrawOffer: (id: string) => call<{ id: string; state: OfferState }>(`/offers/${enc(id)}/withdraw`, { method: "POST", body: {} }),
  confirmOffer: (id: string, agreementVersion: string) => call<{ id: string; state: OfferState }>(`/offers/${enc(id)}/confirm`, { method: "POST", body: { agreementVersion } }),
  showName: (id: string, show: boolean) => call<{ showName: boolean }>(`/offers/${enc(id)}/show-name`, { method: "PUT", body: { show } }),
  saidDelivered: (deliveryId: string) => call<{ id: string }>(`/deliveries/${enc(deliveryId)}/said`, { method: "POST", body: {} }),
  offer: (id: string) => call<OfferRead>(`/offers/${enc(id)}`),
  offerByToken: (token: string) => call<OfferRead>(`/status/${enc(token)}`),
};

export type CrowdpoolApi = typeof crowdpoolApi;
