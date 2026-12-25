/**
 * THE PROPOSALS THIS DEVICE KEEPS AND NOBODY HAS SENT, read from the drafts alone, so the pages around the form can offer
 * them (UnfinishedProposals.tsx) without loading how a proposal starts (applyStart.ts).
 */
import { readStoredJson, removeStored } from "@/lib/safeStorage";
import { fromDraft, type ApplyDraft } from "./applyDraft";
import { byReader, bySomebody, CARRY_KEY_START, DRAFT_KEY_START, keptNames, knownHere, noteReader, whose } from "./draftKeyStart";

/** Whether somebody wrote anything here. A name, an email and a commitment can arrive without them, so none of those count. */
export function hasWords(d: ApplyDraft): boolean {
  const said = (...v: Array<string | undefined>) => v.some((x) => Boolean(x?.trim()));
  return (
    said(d.why, d.aim, d.selfKnowledge, d.about.based, d.about.languages, d.about.story, d.about.location, d.about.wouldLive, d.practical.earliestStart) ||
    d.about.experienceYears != null ||
    d.knowUs.length > 0 ||
    d.practical.windows.length > 0 ||
    d.pieceSuggestions.length > 0 ||
    d.links.some((l) => said(l.label, l.url)) ||
    (d.socials ?? []).some((s) => said(s)) ||
    (d.attached ?? []).length > 0 ||
    d.items.some((g) => said(g.title, g.doneWhen))
  );
}

/** When a draft was last changed, for telling the newest: 0 for none. */
export const at = (d: { savedAt: string } | null | undefined): number => (d ? Date.parse(d.savedAt) || 0 : 0);

/** One proposal somebody began and has not sent. */
export interface Unfinished {
  /** Where this browser keeps it. */
  key: string;
  /** This browser holds it as it stands. Not set: only the open page does. */
  kept?: boolean;
  roleId: string;
  link: string;
  draft: ApplyDraft;
}

/**
 * WHOSE IS IT? A name with no "by" in it is from before every name said who wrote. Where somebody we know has a proposal of
 * their own for the same role, nobody can say whose that one is: it goes only to a reader whose address is on it, and its
 * files to nobody. It stays where it is, and is never deleted for that. `mine`: how the reader's own names start, or the one
 * for the same role: those leave no doubt. With no name at all: whether somebody else has been known in this browser.
 */
export const unsure = (name: string, mine = ""): boolean => !name.startsWith("by:") && keptNames().some((n) => bySomebody(n) && !(mine && n.startsWith(mine)) && n.endsWith(name));

/**
 * WHOSE WORDS THESE ARE. A reader we know is offered what was written as them, or with their address on it. Anybody else is
 * offered only what was written by nobody we knew and bears no address we have known here, so signing out takes a person's
 * words out of the next one's sight, the ones from before they signed in with them. `asks`: a reader we know, asking for what
 * nobody we knew wrote here (writtenBefore.ts).
 */
const isTheirs = (name: string, email: string, reader: string, asks = ""): boolean =>
  reader ? name.startsWith(byReader(reader)) || whose(email) === reader : !bySomebody(name) && !unsure(name, asks && byReader(asks)) && !knownHere(email);

/** The draft kept under one key, or null. */
export function draftAt(key: string, now: Date, lastStep: number): ApplyDraft | null {
  const read = readStoredJson("local", key);
  return fromDraft(read.status === "value" ? read.value : null, now, lastStep);
}

/** Every draft this browser keeps that this reader may see, newest first, blank ones too. */
function keptFor(reader: string, now: Date, lastStep: number, asks = ""): Unfinished[] {
  const out: Unfinished[] = [];
  for (const k of keptNames()) {
    const [, link = "", roleId] = /^(?:by:[^:]*:)?(?:public|link:([^:]*)):(.+)$/.exec(k) ?? [];
    if (!roleId) continue;
    const key = DRAFT_KEY_START + k;
    const draft = draftAt(key, now, lastStep);
    if (!draft || !isTheirs(k, draft.email, reader, asks)) continue;
    if (reader) noteReader(reader, k);
    out.push({ key, kept: true, link, roleId, draft });
  }
  return out.sort((a, b) => at(b.draft) - at(a.draft));
}

/** Every unfinished proposal this browser keeps for this reader, the newest of each role, newest first. */
export function unfinishedOnDevice(lastStep: number, reader = "", now = new Date(), asks = ""): Unfinished[] {
  return keptFor(reader, now, lastStep, asks)
    .filter((u) => hasWords(u.draft))
    .filter((u, i, all) => all.findIndex((x) => x.roleId === u.roleId && x.link === u.link) === i);
}

/** Forget one proposal in this browser, every copy this reader may see. Answers where its files and photo wait, to forget too (applyFiles.ts). */
export function forgetDraft(roleId: string, link: string, reader: string): string[] {
  const keys = keptFor(reader, new Date(), 0).filter((u) => u.roleId === roleId && u.link === link.slice(0, 100)).map((u) => u.key);
  for (const key of keys) removeStored("local", key);
  return keys;
}

/**
 * Forget this reader's words in this browser: their unsent proposals, what a sent one left for the next, and whatever bears no
 * name and no address, because it may be theirs. What bears somebody else's stays for them. `also`: how the names of another
 * page's words start. The words go at once; answers where files and photos may wait, to forget too (applyFiles.ts).
 */
export function forgetMine(reader: string, ...also: string[]): string[] {
  const keys = [DRAFT_KEY_START, CARRY_KEY_START, ...also].flatMap((start) =>
    keptNames(start)
      .filter((n) => {
        const read = readStoredJson("local", start + n);
        const email = whose(String((read.status === "value" && (read.value as { email?: unknown } | null)?.email) || ""));
        const name = n.replace(/^:/, "");
        return isTheirs(name, email, reader) || !(bySomebody(name) || email);
      })
      .map((n) => start + n),
  );
  for (const key of keys) removeStored("local", key);
  return keys;
}
