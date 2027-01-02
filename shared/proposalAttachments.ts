/**
 * A PROPOSAL'S LINKS AND FILES (Rye, 10 Nov 2026).
 *
 * Somebody proposing for a role can point the village at their work: up to
 * five labelled https links, and up to six files (documents, sheets, slides,
 * pictures, sound, video or a zip, shared/applyLimits.ts for the sizes). Both are for the people who decide the proposal and nobody
 * else, and both follow the proposal's own retention:
 *
 *   - never confirmed in 48 hours: deleted with the proposal;
 *   - 90 days after the decision (or 90 days undecided): removed with the
 *     name and address;
 *   - kept nowhere else: the bytes live in a private folder outside the
 *     uploads volume, which `/api/uploads/:filename` would answer anybody
 *     from, as the confidentiality agreement's document does (#1088).
 *
 * LINKS ARE NEVER FETCHED. The server checks their shape and keeps their
 * words. It never opens one, previews one or follows one, so a link cannot
 * make the village call anybody. The page draws each one as plain text the
 * decider chooses to open.
 *
 * NO AI READS THEM. Neither the links nor the files reach any assistant,
 * agent tool or drafting prompt: they appear in exactly one members-only
 * response and one file door, both for the deciders.
 *
 * A FILE IS WHAT ITS BYTES SAY. The bytes have to be the kind the name claims
 * (its magic number, and for an Office or OpenDocument file the part inside the
 * zip), never the browser's word for it. A name that disagrees is refused, and
 * so is every kind outside the list: programs, scripts, web pages and SVG. What
 * is kept is only ever downloaded, never opened as this site.
 *
 * Pure, so the page and the server import it alike.
 */
import { APPLY_COUNTS, APPLY_TEXT, FILES_MAX, FILE_MAX_BYTES } from "./applyLimits";

export const PROPOSAL_LINKS_MAX = APPLY_COUNTS.links;
export const PROPOSAL_LINK_LABEL_MAX = APPLY_TEXT.linkLabel;
export const PROPOSAL_LINK_URL_MAX = APPLY_TEXT.linkUrl;
export const PROPOSAL_FILES_MAX = FILES_MAX;
export const PROPOSAL_FILE_MAX_BYTES = FILE_MAX_BYTES;
export const PROPOSAL_FILE_NAME_MAX = APPLY_TEXT.fileName;

/** Every kind a file may be (the ops request of 23 Dec 2026: "pdfs and all types"). The kind is also the kept file's ending. */
export const PROPOSAL_FILE_KINDS = [
  "pdf", "docx", "xlsx", "pptx", "odt", "ods", "odp", "pages", "numbers", "key", "doc", "xls", "ppt", "rtf", "txt", "md", "csv",
  "png", "jpg", "webp", "gif", "tif", "heic", "mp3", "m4a", "wav", "ogg", "mp4", "mov", "webm", "zip",
] as const;
export type ProposalFileKind = (typeof PROPOSAL_FILE_KINDS)[number];

/** Other endings a name carries, and the kind each is. */
export const OTHER_ENDINGS: Record<string, ProposalFileKind> = { jpeg: "jpg", markdown: "md", tiff: "tif", heif: "heic", m4v: "mp4" };

/** The kind a file's name claims, or null when it claims none we take. Its bytes are read by shared/proposalFileKinds.ts. */
export function kindNamed(name: string): ProposalFileKind | null {
  const ext = (name.match(/\.([A-Za-z0-9]+)$/)?.[1] ?? "").toLowerCase();
  return PROPOSAL_FILE_KINDS.find((k) => k === ext) ?? Object.entries(OTHER_ENDINGS).find(([other]) => other === ext)?.[1] ?? null;
}

export interface ProposalLink {
  label: string;
  url: string;
}

/** A kept file: what the deciders' page lists. The bytes are `<id>.<kind>` in the proposal's private folder. */
export interface ProposalFile {
  id: string;
  kind: ProposalFileKind;
  name: string;
  size: number;
  sha256: string;
}

export const ATTACHMENT_WORDS = {
  linksHeading: "Links to your work (optional)",
  linksNote: `Up to ${PROPOSAL_LINKS_MAX} links, each starting with https://. We never open them for you.`,
  filesHeading: "Files (optional)",
  filesNote: `Up to ${PROPOSAL_FILES_MAX} files, ${PROPOSAL_FILE_MAX_BYTES / 1024 / 1024} MB each: PDF, Word, Excel, PowerPoint, text, pictures, sound, video or a zip.`,
  /** The data promise, in one line on the form. */
  promise: "Only the people who decide your proposal can see your links and files. No AI reads them. We delete them when we delete your proposal, or when we remove your name and email.",
  // Refusals, each with what to do.
  /** The whole post, files and recordings together, is over the upload's total. */
  uploadTooBig: "Your files and recordings together are too large to send. Send fewer files, or record shorter answers.",
  /** Too many uploads in flight on this server at once. */
  uploadBusy: "We're receiving a lot of uploads right now. Please try again in a minute.",
  /** A part sent ahead is no longer here (swept after hours unsent, or never arrived). */
  uploadGone: "Something you attached did not reach us whole. Please send again.",
  tooManyLinks: `Add up to ${PROPOSAL_LINKS_MAX} links.`,
  linkNeedsLabel: "Give each link a few words saying what it is.",
  linkLabelTooLong: `Keep each link's label under ${PROPOSAL_LINK_LABEL_MAX} characters.`,
  linkNotHttps: "Each link has to be a full web address starting with https://.",
  linkTooLong: `Each link has to be under ${PROPOSAL_LINK_URL_MAX} characters.`,
  sameLinkTwice: "You added the same link twice.",
  tooManyFiles: `Attach up to ${PROPOSAL_FILES_MAX} files.`,
  fileTooBig: `Each file has to be ${PROPOSAL_FILE_MAX_BYTES / 1024 / 1024} MB or less.`,
  fileWrongType: "One of those files is a kind we can't take. Save it as a PDF and attach that. Its contents have to match its name.",
  fileUnreadable: "We couldn't read one of those files. Try attaching it again.",
  // The deciders' page.
  shownHeading: "Links and files",
  shownNote: "Only the people who decide this proposal see these. Open links with care: they lead off this site.",
} as const;

/** A link as typed, checked. The first problem is answered. Never fetches anything. */
function linkOf(raw: unknown): { ok: true; link: ProposalLink } | { ok: false; error: string } {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const label = String(typeof o.label === "string" ? o.label : "").replace(/\s+/g, " ").trim();
  const url = withoutTrailingEncodedSpace(String(typeof o.url === "string" ? o.url : "").trim());
  if (!label) return { ok: false, error: ATTACHMENT_WORDS.linkNeedsLabel };
  if (label.length > PROPOSAL_LINK_LABEL_MAX) return { ok: false, error: ATTACHMENT_WORDS.linkLabelTooLong };
  if (url.length > PROPOSAL_LINK_URL_MAX) return { ok: false, error: ATTACHMENT_WORDS.linkTooLong };
  const safe = safeHttpsUrl(url);
  if (!safe) return { ok: false, error: ATTACHMENT_WORDS.linkNotHttps };
  return { ok: true, link: { label, url: safe } };
}

/**
 * AN ADDRESS WITH AN ENCODED LINE BREAK PASTED ON ITS END (the lead, 11 Dec 2026: a decider's link read
 * `https://drive.google.com/drive/folders/…%0A` and Google answered 400). The paste already held the break as the text
 * "%0A", so the whitespace and control-character checks below never saw it. Every run of encoded whitespace or control
 * characters at the very END (%00 to %1F, %20, %7F, any case, repeated) comes off, and nothing anywhere else in the
 * address: a mid-path %20 is a real part of it. Used on save and on every stored link read back (`linksOf`), so a link
 * kept before this works without any data change.
 */
export function withoutTrailingEncodedSpace(url: string): string {
  return url.trim().replace(/(?:%(?:[01][0-9a-f]|20|7f))+$/i, "").trim();
}

/**
 * The address as the page may draw it, or null. https only, a host with a dot
 * in it, no user name or password in it (`https://bank.example@evil.example`
 * reads as one place and goes to another), and no whitespace or control
 * characters. Returned as the URL parser writes it.
 */
export function safeHttpsUrl(raw: string): string | null {
  if (!raw || /[\s\u0000-\u001f\u007f]/.test(raw)) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  if (!u.hostname.includes(".") || u.hostname.endsWith(".")) return null;
  const out = u.toString();
  return out.length <= PROPOSAL_LINK_URL_MAX ? out : null;
}

/** The links a form sent, checked. Blank rows are dropped; anything else wrong is refused. */
export function parseProposalLinks(raw: unknown): { ok: true; links: ProposalLink[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, links: [] };
  if (!Array.isArray(raw)) return { ok: false, error: ATTACHMENT_WORDS.linkNotHttps };
  const rows = raw.filter((r) => {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    return String(o.label ?? "").trim() || String(o.url ?? "").trim();
  });
  if (rows.length > PROPOSAL_LINKS_MAX) return { ok: false, error: ATTACHMENT_WORDS.tooManyLinks };
  const links: ProposalLink[] = [];
  for (const r of rows) {
    const one = linkOf(r);
    if (!one.ok) return one;
    if (links.some((l) => l.url === one.link.url)) return { ok: false, error: ATTACHMENT_WORDS.sameLinkTwice };
    links.push(one.link);
  }
  return { ok: true, links };
}

/** The links worth sending: blank rows dropped. */
export const linksToSend = (links: readonly ProposalLink[]): ProposalLink[] =>
  links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })).filter((l) => l.label || l.url);

/** Stored links, read back safely: anything that is not one is dropped. Never throws. */
export function linksOf(raw: unknown): ProposalLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposalLink[] = [];
  for (const r of raw.slice(0, PROPOSAL_LINKS_MAX)) {
    const one = linkOf(r);
    if (one.ok) out.push(one.link);
  }
  return out;
}

/** A file's name as the page may show it: no path, no control characters, capped. */
export function safeFileName(raw: string, kind: ProposalFileKind): string {
  const base = String(raw ?? "").split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "").replace(/\s+/g, " ").trim();
  const name = clean.slice(0, PROPOSAL_FILE_NAME_MAX);
  return name || `file.${kind}`;
}

/** A file id: `pf-` and sixteen hex characters. The only thing the file door takes from the address bar. */
export const PROPOSAL_FILE_ID = /^pf-[0-9a-f]{16}$/;

/** Stored files, read back safely: anything that is not one is dropped. Never throws. */
export function filesOf(raw: unknown): ProposalFile[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposalFile[] = [];
  for (const r of raw.slice(0, PROPOSAL_FILES_MAX)) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const id = typeof o.id === "string" && PROPOSAL_FILE_ID.test(o.id) ? o.id : null;
    const kind = (PROPOSAL_FILE_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as ProposalFileKind) : null;
    const sha256 = typeof o.sha256 === "string" && /^[0-9a-f]{64}$/.test(o.sha256) ? o.sha256 : null;
    const size = typeof o.size === "number" && Number.isFinite(o.size) && o.size > 0 && o.size <= PROPOSAL_FILE_MAX_BYTES ? Math.floor(o.size) : 0;
    if (!id || !kind || !sha256 || !size) continue;
    out.push({ id, kind, sha256, size, name: safeFileName(String(o.name ?? ""), kind) });
  }
  return out;
}

/** Where the deciders' page opens one file. */
export const proposalFileHref = (proposalId: string, fileId: string): string =>
  `/api/governance/open-proposals/${encodeURIComponent(proposalId)}/files/${encodeURIComponent(fileId)}`;

/** "12 KB", "3.4 MB". */
export function fileSizeWords(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
