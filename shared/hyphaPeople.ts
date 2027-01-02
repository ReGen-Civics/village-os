/**
 * WHOSE HYPHA ACCOUNT IS WHOSE, and the way a village gets onto Hypha: what
 * both sides of the wire share. Nothing here reads a chain or a database.
 */
import type { WalletProof } from "./hyphaBridge";

export const HYPHA_APP = "https://app.hypha.earth";
/** Hypha's own form for a new space. */
export const HYPHA_NEW_SPACE = `${HYPHA_APP}/en/my-spaces/create`;

/** Why linking is open: a person chose it, or another part of Hypha needs it. */
export type PeopleReason = "chosen" | "tokens" | "decisions";
export interface PeoplePartState {
  on: boolean;
  because: PeopleReason | null;
}

export type LinkRequestState = "waiting" | "confirmed" | "refused";

export interface MyHyphaRequest {
  address: string;
  profileSlug: string | null;
  state: LinkRequestState;
  /** What the steward wrote when they said no. */
  reason: string | null;
  askedAt: string;
}

/** A member's own Hypha account, as the village knows it. */
export interface MyHypha {
  /** Whether a member may link an account now: the module and this part are both on. */
  open: boolean;
  /** Whether "Connect with Hypha" can be offered. */
  signIn: boolean;
  /** `spoken`: they said it is theirs. Until then only a steward has, and nothing goes to it or comes from it by itself. */
  linked: { address: string; profileSlug: string | null; proof: WalletProof; spoken: boolean } | null;
  /** The one that waits, or the last refusal while nothing is linked. */
  request: MyHyphaRequest | null;
  /** A move is on its way, so the account stays as it is for now. */
  moving: boolean;
}

/** How a sign-in to Hypha ended. The profile says each of these in a sentence. */
export const CONNECT_RESULTS = ["linked", "cancelled", "expired", "no-profile", "no-wallet", "not-allowed", "silent", "not-proven", "moving", "another", "taken", "closed"] as const;
export type ConnectResult = (typeof CONNECT_RESULTS)[number];

export interface AdminLinkRequest {
  id: string;
  userId: string;
  name: string;
  address: string;
  profileSlug: string | null;
  askedAt: string;
  /** Somebody else here has this address, or asked for it too. */
  clash: boolean;
}

export interface PersonAtAddress {
  name: string;
  address: string;
}

/** The space's members on the chain beside the accounts linked here. */
export interface SpaceCompared {
  both: PersonAtAddress[];
  /** In the space, and nobody here has said it is theirs. A name when it is a member's earlier wallet. */
  onlyThere: Array<{ address: string; name: string | null }>;
  /** Linked here, and not in the space. */
  onlyHere: PersonAtAddress[];
}

export interface AdminPeople extends PeoplePartState {
  moduleOn: boolean;
  requests: AdminLinkRequest[];
  linked: Array<PersonAtAddress & { userId: string; profileSlug: string | null; proof: WalletProof }>;
  spaceId: string;
  /** Null when Base did not answer, or no space is set. */
  compared: SpaceCompared | null;
  signIn: {
    /** Every setting it needs is there. */
    ready: boolean;
    /** Somebody began to set it up. */
    started: boolean;
    missing: string[];
    /** What Hypha must be given for this village, exactly. Null while the village has no address of its own. */
    redirectUri: string | null;
  };
}

// ── The way onto Hypha ──────────────────────────────────────────────────────

export const LAUNCH_STEPS = ["space", "number", "voting", "entry", "people", "subscription", "token"] as const;
export type LaunchStepId = (typeof LAUNCH_STEPS)[number];
/** `unread` is a chain that did not answer. It is never `todo`. */
export type LaunchStepState = "done" | "todo" | "unread";

export interface HyphaLaunch {
  steps: Record<LaunchStepId, LaunchStepState>;
  orgUrl: string;
  spaceId: string;
  /** The last part of the space's address, or null when the address is not a space's. */
  spaceSlug: string | null;
  /** What to paste into Hypha's form for a new space, already inside its limits. */
  paste: { name: string; purpose: string; slug: string };
  space: { members: number; linked: number; quorum: number; unity: number; oneMemberOneVote: boolean; byInvitation: boolean } | null;
  subscription: { active: boolean; paidUntil: string | null; trialLeft: boolean } | null;
  tokens: { linked: string[]; waiting: string[]; stopped: string[] };
}

/** A space needs this many people before one of them can be away. */
export const LAUNCH_PEOPLE = 3;
/** Half and one: more than half must vote, and more than half of them must say yes. */
export const LAUNCH_PERCENT = 51;

/** Letters and numbers of any script: Hypha makes a handle out of the name a person gave. */
const HANDLE = new RegExp("^[\\p{L}\\p{N}][\\p{L}\\p{N}._'-]{0,79}$", "u");

/**
 * The last part of a Hypha profile address, from a whole link or from the
 * handle alone. Null when it is neither. A link to any other site is neither.
 */
export function cleanProfileSlug(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  const inLink = /^https:\/\/app\.hypha\.earth\/(?:[a-z]{2}\/)?profile\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(s)?.[1];
  let slug = inLink ?? s.replace(/^@/, "");
  if (inLink) {
    try {
      slug = decodeURIComponent(inLink);
    } catch {
      return null;
    }
  }
  return HANDLE.test(slug) ? slug : null;
}

export const hyphaProfileUrl = (slug: string): string => `${HYPHA_APP}/en/profile/${encodeURIComponent(slug)}`;

/** The space's own name in its address, as Hypha writes one: `/en/dho/<slug>`. */
export function spaceSlugOf(orgUrl: string): string | null {
  return /^https:\/\/[^/\s]+\/(?:[a-z]{2}\/)?dho\/([a-z0-9'-]{1,50})(?:[/?#].*)?$/.exec(orgUrl.trim())?.[1] ?? null;
}

/** A space name as Hypha's address rule takes it: lowercase letters, numbers and hyphens, 50 at most. */
export function slugFrom(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50).replace(/^-+|-+$/g, "");
}
