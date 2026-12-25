/**
 * THE DESK'S LINK AND VOICE TOOLS, READ FROM THE BOARD'S OWN DESK READ (the coordinator's audit, 2 Dec 2026: the public
 * link's switch and term, the links made for one person, playing a recording and writing one down were reachable only
 * through Fire, More rooms, All forms; OpenProposalsPanel.tsx).
 *
 * The board already reads `GET /api/admin/open-proposals`, the desk's own list. That answer also carries the public
 * link, its term, the one-person links, every proposal's recordings (as far as this reader may hear them; the server
 * decides) and whether a recording can be written down now (an admin's alone). This reads those parts and nothing else.
 *
 * Pure.
 */
import type { ServedClip, ServedVoice } from "@/components/voice/VoiceHeard";

export interface DeskLink {
  id: string;
  label: string;
  createdAt: string;
  on: boolean;
}

export interface DeskLinks {
  publicLink: boolean;
  /** What public proposals are for: next season (the default) or this moon (shared/openProposalTerm.ts). */
  term: "season" | "moon";
  publicPath: string;
  links: DeskLink[];
}

/** One proposal's recordings: its main recordings and the clips beside its answers. */
export interface DeskVoice {
  voice: ServedVoice;
  /** Accepted and in its first week: never counted as waiting to be written down. */
  adopted: boolean;
}

export interface DeskTools {
  links: DeskLinks | null;
  voices: ReadonlyMap<string, DeskVoice>;
  /** Whether a recording can be written down now (the server says so to an admin alone). */
  transcribeOn: boolean;
  /** Whether the neutral AI note is on for this reader (the server says so to a person reviewing alone; CardNote.tsx). */
  aiNote: boolean;
  /**
   * A reader in by their seat alone (the lead, 14 Dec 2026; server/lib/gateSeatReaders.ts): they read, vote and comment,
   * and the board offers them no move, no letter and no decision, which the server would refuse.
   */
  readsOnly?: boolean;
}

const isLink = (l: unknown): l is DeskLink => {
  const x = (l ?? {}) as Record<string, unknown>;
  return typeof x.id === "string" && typeof x.label === "string" && typeof x.on === "boolean";
};

/** The recordings on one served voice, main recordings first, then every clip. */
export const recordingsOf = (v: ServedVoice): Array<{ id: string; href: string; seconds: number; clip: ServedClip | null }> => [
  ...(v.notes ?? []).map((n) => ({ id: n.id, href: n.href, seconds: n.seconds, clip: null })),
  ...(v.clips ?? []).map((c) => ({ id: c.id, href: c.href, seconds: c.seconds, clip: c })),
];

export function deskToolsOf(body: unknown): DeskTools {
  const b = (body ?? {}) as Record<string, unknown>;
  const links: DeskLinks | null = Array.isArray(b.links) && typeof b.publicLink === "boolean"
    ? { publicLink: b.publicLink, term: b.term === "moon" ? "moon" : "season", publicPath: typeof b.publicPath === "string" ? b.publicPath : "/propose-a-role", links: (b.links as unknown[]).filter(isLink) }
    : null;
  const voices = new Map<string, DeskVoice>();
  for (const p of Array.isArray(b.proposals) ? (b.proposals as unknown[]) : []) {
    const row = (p ?? {}) as Record<string, unknown>;
    const v = row.voice as ServedVoice | null | undefined;
    if (typeof row.id !== "string" || !v || typeof v !== "object") continue;
    const voice: ServedVoice = { notes: Array.isArray(v.notes) ? v.notes : [], transcript: "", clips: Array.isArray(v.clips) ? v.clips : [], written: v.written && typeof v.written === "object" ? v.written : {} };
    if (recordingsOf(voice).length) voices.set(row.id, { voice, adopted: row.adopted === true });
  }
  return { links, voices, transcribeOn: b.transcribeOn === true, aiNote: b.aiNote === true, readsOnly: b.readsOnly === true };
}

/** Recordings with no AI transcript yet, on proposals still waiting for a decision: the desk's own count. */
export function waitingRecordings(voices: ReadonlyMap<string, DeskVoice>): number {
  let n = 0;
  for (const { voice, adopted } of Array.from(voices.values())) if (!adopted) n += recordingsOf(voice).filter((r) => !voice.written?.[r.id]).length;
  return n;
}
