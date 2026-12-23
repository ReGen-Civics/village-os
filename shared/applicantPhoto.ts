/**
 * AN APPLICANT'S PHOTO AND SOCIAL LINKS (the lead, 8 Dec 2026, item 2.1: "the application asks for a photo the
 * applicant uploads, and for social media links; both show on the applicant board and inside the card").
 *
 * Both are optional, and leaving either out never touches the review: the board and the card say "not given", and
 * nothing filters, orders or hides an application on them.
 *
 * THE PHOTO is one picture the applicant chose and uploaded. The page shrinks it in the browser first
 * (client/src/lib/imagePrep.ts) and sends it as a part ahead of the application, as the files go. It is kept beside
 * the proposal's files in the proposal's private folder (server/lib/proposalFiles.ts), served only by two doors for
 * the people reviewing, and goes when the proposal is deleted or anonymised, exactly as the files do. Nobody fetches
 * a photo from anywhere: the village has only the picture the applicant sent.
 *
 * THE SOCIAL LINKS are up to four https addresses, checked for shape and never fetched, previewed or followed, as the
 * links to their work are (shared/proposalAttachments.ts).
 *
 * NO AI SEES EITHER. Neither reaches an assistant, an agent, the connector or a drafting prompt: the board's read
 * leaves both out for anything that came through an agent, and the guide's allow-list
 * (server/lib/guideApplications.ts GUIDE_APPLICATION_SHAPE) names neither.
 *
 * A PHOTO IS WHAT ITS BYTES SAY: WebP, PNG or JPEG, read from the first bytes, never from the name.
 *
 * Pure, so the page and the server import it alike.
 */
import { FILE_MAX_BYTES } from "./applyLimits";
import { safeHttpsUrl, PROPOSAL_LINK_URL_MAX } from "./proposalAttachments";

export const APPLICANT_PHOTO_KINDS = ["webp", "png", "jpg"] as const;
export type ApplicantPhotoKind = (typeof APPLICANT_PHOTO_KINDS)[number];

/** The largest photo kept. The page shrinks a photo well under this; a browser that cannot sends the original. */
export const APPLICANT_PHOTO_MAX_BYTES = FILE_MAX_BYTES;

/** The longest edge the page shrinks a photo to before it is sent. */
export const APPLICANT_PHOTO_MAX_EDGE = 1024;

/** What the photo picker offers. The server never trusts it. */
export const APPLICANT_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";

export const APPLICANT_PHOTO_TYPES: Record<ApplicantPhotoKind, string> = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
};

/** A kept photo. The bytes are `<id>.<kind>` in the proposal's private folder. */
export interface ApplicantPhoto {
  id: string;
  kind: ApplicantPhotoKind;
  size: number;
  sha256: string;
}

/** A photo id: `ph-` and sixteen hex characters. */
export const APPLICANT_PHOTO_ID = /^ph-[0-9a-f]{16}$/;

/** How many social links an application keeps. */
export const APPLICANT_SOCIALS_MAX = 4;

export const PHOTO_WORDS = {
  // Refusals, each with what to do. The form's own words are in its page (client/src/components/openProposal/ApplicantFaces.tsx).
  photoWrongType: "Choose a photo saved as JPG, PNG or WebP.",
  photoTooBig: `Choose a photo of ${APPLICANT_PHOTO_MAX_BYTES / 1024 / 1024} MB or less.`,
  photoUnreadable: "We couldn't read that photo. Try choosing it again.",
  tooManySocials: `Add up to ${APPLICANT_SOCIALS_MAX} social links.`,
  socialNotHttps: "Each social link has to be a full web address starting with https://.",
  sameSocialTwice: "You added the same social link twice.",
} as const;

/** What a photo's first bytes say it is, or null when it is none of the three. */
export function sniffApplicantPhoto(bytes: Uint8Array): ApplicantPhotoKind | null {
  const at = (i: number, ...want: number[]) => want.every((b, k) => bytes[i + k] === b);
  if (bytes.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (bytes.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "jpg";
  // RIFF....WEBP
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  return null;
}

/** A stored photo, read back safely, or null. Never throws. */
export function applicantPhotoOf(raw: unknown): ApplicantPhoto | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o) return null;
  const id = typeof o.id === "string" && APPLICANT_PHOTO_ID.test(o.id) ? o.id : null;
  const kind = (APPLICANT_PHOTO_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as ApplicantPhotoKind) : null;
  const sha256 = typeof o.sha256 === "string" && /^[0-9a-f]{64}$/.test(o.sha256) ? o.sha256 : null;
  const size = typeof o.size === "number" && Number.isFinite(o.size) && o.size > 0 && o.size <= APPLICANT_PHOTO_MAX_BYTES ? Math.floor(o.size) : 0;
  return id && kind && sha256 && size ? { id, kind, sha256, size } : null;
}

/** The social links a form sent, checked. Blank rows are dropped; anything else wrong is refused. Never fetches. */
export function parseSocials(raw: unknown): { ok: true; socials: string[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, socials: [] };
  if (!Array.isArray(raw)) return { ok: false, error: PHOTO_WORDS.socialNotHttps };
  const rows = raw.map((r) => (typeof r === "string" ? r.trim() : "")).filter(Boolean);
  if (rows.length > APPLICANT_SOCIALS_MAX) return { ok: false, error: PHOTO_WORDS.tooManySocials };
  const out: string[] = [];
  for (const r of rows) {
    const safe = r.length <= PROPOSAL_LINK_URL_MAX ? safeHttpsUrl(r) : null;
    if (!safe) return { ok: false, error: PHOTO_WORDS.socialNotHttps };
    if (out.includes(safe)) return { ok: false, error: PHOTO_WORDS.sameSocialTwice };
    out.push(safe);
  }
  return { ok: true, socials: out };
}

/** "instagram.com/ana", as people type it, given the https:// it needs. A handle or a bare word is left as typed, for the form to ask about. */
const fullAddress = (typed: string): string => (/^[a-z\d-]+(\.[a-z\d-]+)+(?=[/?#:]|$)/i.test(typed) ? `https://${typed}` : typed.replace(/^http:\/\//i, "https://"));

/** The social links worth sending: blank rows dropped, and each a full web address. */
export const socialsToSend = (socials: readonly string[]): string[] => socials.map((s) => fullAddress(s.trim())).filter(Boolean);

/** Stored social links, read back safely: anything that is not one is dropped. Never throws. */
export function socialsOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const r of raw.slice(0, APPLICANT_SOCIALS_MAX)) {
    const safe = typeof r === "string" ? safeHttpsUrl(r) : null;
    if (safe && !out.includes(safe)) out.push(safe);
  }
  return out;
}

const PLACES: ReadonlyArray<[RegExp, string]> = [
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$/, "Facebook"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)x\.com$|(^|\.)twitter\.com$/, "X"],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)threads\.net$|(^|\.)threads\.com$/, "Threads"],
  [/(^|\.)bsky\.app$/, "Bluesky"],
  [/(^|\.)substack\.com$/, "Substack"],
  [/(^|\.)medium\.com$/, "Medium"],
  [/(^|\.)github\.com$/, "GitHub"],
];

/** The name a social link is shown by: the site's own name for the common ones, else its address's host. */
export function socialName(url: string): string {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return url;
  }
  for (const [re, name] of PLACES) if (re.test(host)) return name;
  return host;
}

/** Where the deciders' page reads the photo. */
export const proposalPhotoHref = (proposalId: string): string => `/api/governance/open-proposals/${encodeURIComponent(proposalId)}/photo`;

/** Where the Gate board reads the photo. */
export const adminPhotoHref = (proposalId: string): string => `/api/admin/open-proposals/${encodeURIComponent(proposalId)}/photo`;

/**
 * ASKING AN APPLICANT WHO SENT NEITHER (the lead, 8 Dec 2026: "ask for socials first and then ask for a headshot photo").
 * Applications sent before the form asked are asked on their own status page: the social links first, and once those
 * are in or declined, a headshot. Either may be declined, and a decline is kept only so the page stops asking; it never
 * reaches review, where the card says "not given" whichever it was. Nothing is sent to anybody by this: a letter asking
 * is written and sent by a person, from the Gate. A proposal sent since then met both fields in the form, so leaving
 * them empty was the answer and nothing asks again (23 Dec 2026).
 */
export type FacesAsk = "socials" | "photo" | null;

/** When each ask was declined, as ISO times. Removed with the rest when the proposal is anonymised. */
export interface FacesDeclined {
  socials?: string;
  photo?: string;
}

/** What a stored decline reads as. Never throws. */
export function facesDeclinedOf(raw: unknown): FacesDeclined {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const at = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined);
  const socials = at(o.socials);
  const photo = at(o.photo);
  return { ...(socials ? { socials } : {}), ...(photo ? { photo } : {}) };
}

/** The day after the first release whose form asks for both (1.4.80, 9 Dec 2026). */
export const FORM_ASKS_FACES_SINCE = Date.UTC(2026, 11, 10);

/** The one thing to ask now of a proposal sent at `sentAt`, in order: the social links, then a headshot, then nothing. */
export function facesAskOf(body: { socials?: readonly string[]; photo?: unknown; facesDeclined?: FacesDeclined }, sentAt: Date): FacesAsk {
  if (sentAt.getTime() >= FORM_ASKS_FACES_SINCE) return null;
  const declined = body.facesDeclined ?? {};
  if (!(body.socials?.length) && !declined.socials) return "socials";
  if (!body.photo && !declined.photo) return "photo";
  return null;
}

