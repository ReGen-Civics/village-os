/**
 * HOW EACH KIND OF FILE IS KNOWN from its own bytes, and what it is served as (the rule in shared/proposalAttachments.ts:
 * a file is what its bytes say; the list of kinds is there too). In a file of its own so the open form's first view
 * never carries it: the server and the file fields read this.
 */
import { OTHER_ENDINGS, PROPOSAL_FILE_KINDS, kindNamed, type ProposalFileKind } from "./proposalAttachments";

const OFFICE = "application/vnd.openxmlformats-officedocument.";
const OPEN = "application/vnd.oasis.opendocument.";

/** What each kind is served as. */
export const PROPOSAL_FILE_TYPES: Record<ProposalFileKind, string> = {
  pdf: "application/pdf",
  docx: `${OFFICE}wordprocessingml.document`,
  xlsx: `${OFFICE}spreadsheetml.sheet`,
  pptx: `${OFFICE}presentationml.presentation`,
  odt: `${OPEN}text`,
  ods: `${OPEN}spreadsheet`,
  odp: `${OPEN}presentation`,
  pages: "application/vnd.apple.pages",
  numbers: "application/vnd.apple.numbers",
  key: "application/vnd.apple.keynote",
  doc: "application/msword",
  xls: "application/vnd.ms-excel",
  ppt: "application/vnd.ms-powerpoint",
  rtf: "application/rtf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  tif: "image/tiff",
  heic: "image/heic",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  zip: "application/zip",
};

/** A kind's family, by its first bytes. */
type FileFamily = "pdf" | "zip" | "ole" | "rtf" | "text" | "png" | "jpg" | "webp" | "gif" | "tif" | "heic" | "mpeg" | "mp3" | "wav" | "ogg" | "webm";

/**
 * How each kind is known from its bytes: its family, and for a zip the words it must hold somewhere to be this kind. Apart
 * from the types, so a page that only offers kinds carries none of it.
 */
const KNOWN_BY: Record<ProposalFileKind, readonly [family: FileFamily, holds?: string]> = {
  pdf: ["pdf"],
  docx: ["zip", "word/document.xml"],
  xlsx: ["zip", "xl/workbook.xml"],
  pptx: ["zip", "ppt/presentation.xml"],
  odt: ["zip", `${OPEN}text`],
  ods: ["zip", `${OPEN}spreadsheet`],
  odp: ["zip", `${OPEN}presentation`],
  pages: ["zip", "Index"],
  numbers: ["zip", "Index"],
  key: ["zip", "Index"],
  doc: ["ole"],
  xls: ["ole"],
  ppt: ["ole"],
  rtf: ["rtf"],
  txt: ["text"],
  md: ["text"],
  csv: ["text"],
  png: ["png"],
  jpg: ["jpg"],
  webp: ["webp"],
  gif: ["gif"],
  tif: ["tif"],
  heic: ["heic"],
  mp3: ["mp3"],
  m4a: ["mpeg"],
  wav: ["wav"],
  ogg: ["ogg"],
  mp4: ["mpeg"],
  mov: ["mpeg"],
  webm: ["webm"],
  zip: ["zip"],
};

/** What a file input offers for these kinds: each ending and each type. The server never trusts it. */
export const acceptOf = (kinds: readonly ProposalFileKind[]): string =>
  [...kinds.map((k) => `.${k}`), ...Object.entries(OTHER_ENDINGS).filter(([, k]) => kinds.includes(k)).map(([e]) => `.${e}`), ...kinds.map((k) => PROPOSAL_FILE_TYPES[k])].join(",");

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
  if (!kind) return null;
  const [family, holds] = KNOWN_BY[kind];
  return familyOf(head) === family ? { kind, holds: holds ?? null } : null;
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
