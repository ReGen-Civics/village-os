import { storedText, writeStored } from "@/lib/safeStorage";

/** Bumped only when an old draft can no longer be read. */
export const DRAFT_VERSION = 1;

/** How long this browser keeps an unsent proposal after its words last changed. */
export const DRAFT_DAYS = 30;

/** How every kept proposal's name in this browser starts. In this small file, so a page can look for one cheaply (`keepsAny`). */
export const DRAFT_KEY_START = `apply-draft:v${DRAFT_VERSION}:`;

/** The same for what a sent proposal leaves for the next one (applyCarry.ts). */
export const CARRY_KEY_START = "apply-carried-draft:v1:";

/** A reader we know, by their address however it was typed (useReader.ts); "" for anybody else. */
export const whose = (email: string | null | undefined): string => (email ?? "").trim().toLowerCase();

/** Which sitting this is (`noteReader`): when it began, or nothing at first. Its name says draft, so /reset leaves it as it leaves them (lib/deviceReset.ts). */
const SITTING_KEY = "propose-draft-sitting";
const sitting = () => storedText("local", SITTING_KEY) ?? "";

/**
 * The start of a key, saying whose it is: a reader we know, by their address, or somebody signed out, by the sitting. An
 * encoded address never holds an "@", so the two are never taken for each other.
 */
export const byReader = (reader: string): string => `by:${reader ? encodeURIComponent(reader) : `@${sitting()}`}:`;

/** Where their files and photo wait (applyFiles.ts). */
export const FILES_DB = "village-apply-draft-files";

/** The name of every draft this browser keeps, without what they all start with. Never throws: blocked storage keeps none. */
export function keptNames(start = DRAFT_KEY_START): string[] {
  try {
    return Object.keys(window.localStorage).filter((k) => k.startsWith(start)).map((k) => k.slice(start.length));
  } catch {
    return [];
  }
}

/** Whether this browser keeps any draft at all, whoever wrote it: only then is the list of them fetched (UnfinishedProposals.tsx). */
export const keepsAny = (): boolean => keptNames().length > 0;

/** Whether a name says that somebody we knew wrote it (`byReader`). */
export const bySomebody = (name: string): boolean => /^by:[^@]/.test(name);

/**
 * Whether we have known this address in this browser. Whatever bears it is then for that person alone, as soon as we know
 * them again, and for nobody signed out: a proposal begun before signing in, or before the code of a village's entrance,
 * goes out of the next person's sight with everything else of theirs.
 */
export const knownHere = (email: string): boolean => !!whose(email) && keptNames().some((n) => n.startsWith(byReader(whose(email))));

/**
 * A reader we know was offered what stands under this name. Remember that we have known them here, though nothing may stand
 * under their own name yet. And when somebody signed out wrote it in this sitting, a new sitting begins: whoever writes signed
 * out after them writes under another name, so never over their words and never beside their files.
 */
export function noteReader(reader: string, name: string): void {
  if (!knownHere(reader)) writeStored("local", DRAFT_KEY_START + byReader(reader), "1");
  if (name.startsWith(byReader(""))) writeStored("local", SITTING_KEY, String(Date.now()));
}

