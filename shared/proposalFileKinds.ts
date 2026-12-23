/**
 * HOW EACH KIND OF FILE IS KNOWN from its own bytes, and what it is served as (the rule in shared/proposalAttachments.ts:
 * a file is what its bytes say; the list of kinds is there too). In a file of its own so the open form's first view
 * never carries it: the server and the file fields read this.
 */
import { OTHER_ENDINGS, PROPOSAL_FILE_KINDS, kindNamed, type ProposalFileKind } from "./proposalAttachments";

/** How a kind is known from its bytes: a family by its first bytes, and for a zip the part it must hold. */
type FileFamily = "pdf" | "zip" | "ole" | "rtf" | "text" | "png" | "jpg" | "webp" | "gif" | "tif" | "heic" | "mpeg" | "mp3" | "wav" | "ogg" | "webm";
interface KindRule {
  type: string;
  family: FileFamily;
  /** A zip is this kind only with these words somewhere in it. */
  holds?: string;
}

const OFFICE = "application/vnd.openxmlformats-officedocument.";
const OPEN = "application/vnd.oasis.opendocument.";

const RULES: Record<ProposalFileKind, KindRule> = {
  pdf: { type: "application/pdf", family: "pdf" },
  docx: { type: `${OFFICE}wordprocessingml.document`, family: "zip", holds: "word/document.xml" },
  xlsx: { type: `${OFFICE}spreadsheetml.sheet`, family: "zip", holds: "xl/workbook.xml" },
  pptx: { type: `${OFFICE}presentationml.presentation`, family: "zip", holds: "ppt/presentation.xml" },
  odt: { type: `${OPEN}text`, family: "zip", holds: `${OPEN}text` },
  ods: { type: `${OPEN}spreadsheet`, family: "zip", holds: `${OPEN}spreadsheet` },
  odp: { type: `${OPEN}presentation`, family: "zip", holds: `${OPEN}presentation` },
  pages: { type: "application/vnd.apple.pages", family: "zip", holds: "Index" },
  numbers: { type: "application/vnd.apple.numbers", family: "zip", holds: "Index" },
  key: { type: "application/vnd.apple.keynote", family: "zip", holds: "Index" },
  doc: { type: "application/msword", family: "ole" },
  xls: { type: "application/vnd.ms-excel", family: "ole" },
  ppt: { type: "application/vnd.ms-powerpoint", family: "ole" },
  rtf: { type: "application/rtf", family: "rtf" },
  txt: { type: "text/plain", family: "text" },
  md: { type: "text/markdown", family: "text" },
  csv: { type: "text/csv", family: "text" },
  png: { type: "image/png", family: "png" },
  jpg: { type: "image/jpeg", family: "jpg" },
  webp: { type: "image/webp", family: "webp" },
  gif: { type: "image/gif", family: "gif" },
  tif: { type: "image/tiff", family: "tif" },
  heic: { type: "image/heic", family: "heic" },
  mp3: { type: "audio/mpeg", family: "mp3" },
  m4a: { type: "audio/mp4", family: "mpeg" },
  wav: { type: "audio/wav", family: "wav" },
  ogg: { type: "audio/ogg", family: "ogg" },
  mp4: { type: "video/mp4", family: "mpeg" },
  mov: { type: "video/quicktime", family: "mpeg" },
  webm: { type: "video/webm", family: "webm" },
  zip: { type: "application/zip", family: "zip" },
};

export const PROPOSAL_FILE_TYPES = Object.fromEntries(PROPOSAL_FILE_KINDS.map((k) => [k, RULES[k].type])) as Record<ProposalFileKind, string>;

/** What a file input offers for these kinds: each ending and each type. The server never trusts it. */
export const acceptOf = (kinds: readonly ProposalFileKind[]): string =>
  [...kinds.map((k) => `.${k}`), ...Object.entries(OTHER_ENDINGS).filter(([, k]) => kinds.includes(k)).map(([e]) => `.${e}`), ...kinds.map((k) => RULES[k].type)].join(",");

export const PROPOSAL_FILE_ACCEPT = acceptOf(PROPOSAL_FILE_KINDS);

/**
 * THE ONE FILE ON THE SHORTER FORMS (Work With Us, Propose a Quest). The same kinds, except HEIC, which this door cannot
 * re-encode to take a photograph's location out of it; a phone hands the picker a JPEG when HEIC is not offered.
 */
export const FORM_FILE_KINDS: readonly ProposalFileKind[] = PROPOSAL_FILE_KINDS.filter((k) => k !== "heic");
export const FORM_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** How long a file nobody sent with a form is kept. */
export const FORM_FILE_GRACE_MS = 2 * 24 * 60 * 60 * 1000;

/** How many of a file's first bytes `readsAs` is handed. */
export const PROPOSAL_FILE_HEAD_BYTES = 4096;

/** The family a file's first bytes put it in, or null. Text is what holds no zero byte. */
function familyOf(head: Uint8Array): FileFamily | null {
  const at = (i: number, ...want: number[]) => head.length >= i + want.length && want.every((b, k) => head[i + k] === b);
  const says = (i: number, words: string) => at(i, ...Array.from(words, (c) => c.charCodeAt(0)));
  if (!head.length) return null;
  if (says(0, "%PDF-")) return "pdf";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (at(0, 0xff, 0xd8, 0xff)) return "jpg";
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) return "zip";
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return "ole";
  if (says(0, "{\\rtf")) return "rtf";
  if (says(0, "GIF8")) return "gif";
  if (says(0, "RIFF") && says(8, "WEBP")) return "webp";
  if (says(0, "RIFF") && says(8, "WAVE")) return "wav";
  if (at(0, 0x49, 0x49, 0x2a, 0x00) || at(0, 0x4d, 0x4d, 0x00, 0x2a)) return "tif";
  if (says(4, "ftyp")) return ["heic", "heix", "heim", "heis", "hevc", "mif1", "msf1"].some((brand) => says(8, brand)) ? "heic" : "mpeg";
  if (["moov", "mdat", "wide", "free"].some((box) => says(4, box))) return "mpeg"; // an older QuickTime film
  if (says(0, "ID3") || (at(0, 0xff) && head.length > 1 && (head[1] & 0xe6) === 0xe2)) return "mp3";
  if (says(0, "OggS")) return "ogg";
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return "webm";
  if (says(0, "MZ") || at(0, 0x7f, 0x45, 0x4c, 0x46) || says(0, "#!")) return null; // a program or a script, whatever its name
  return head.includes(0) ? null : "text";
}

/**
 * What a file reads as, from its name and its first bytes: the kind, and the words the rest of the file still has to
 * hold (an Office file's own part), or null when the two disagree. The caller looks for `holds`, in memory or on disk.
 */
export function readsAs(name: string, head: Uint8Array): { kind: ProposalFileKind; holds: string | null } | null {
  const kind = kindNamed(name);
  if (!kind || familyOf(head) !== RULES[kind].family) return null;
  return { kind, holds: RULES[kind].holds ?? null };
}

function includesAscii(bytes: Uint8Array, needle: string): boolean {
  const n = Array.from(needle, (c) => c.charCodeAt(0));
  outer: for (let i = 0; i + n.length <= bytes.length; i++) {
    for (let k = 0; k < n.length; k++) if (bytes[i + k] !== n[k]) continue outer;
    return true;
  }
  return false;
}

/** The file's kind when its bytes and its name agree, else null. */
export function proposalFileKind(name: string, bytes: Uint8Array): ProposalFileKind | null {
  const read = readsAs(name, bytes.subarray(0, PROPOSAL_FILE_HEAD_BYTES));
  if (!read || (read.holds && !includesAscii(bytes, read.holds))) return null;
  return read.kind;
}
