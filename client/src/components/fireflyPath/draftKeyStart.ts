/** Bumped only when an old draft can no longer be read. */
export const DRAFT_VERSION = 1;

/** How long this browser keeps an unsent proposal after its words last changed. */
export const DRAFT_DAYS = 30;

/** How every kept proposal's name in this browser starts. In this small file, so a page can look for one cheaply (`keepsAny`). */
export const DRAFT_KEY_START = `apply-draft:v${DRAFT_VERSION}:`;

/** A reader we know, by their address however it was typed (useReader.ts); "" for anybody else. */
export const whose = (email: string | null | undefined): string => (email ?? "").trim().toLowerCase();

/** The start of a key kept for one reader. Nothing for a reader we do not know. */
export const byReader = (reader: string): string => (reader ? `by:${encodeURIComponent(reader)}:` : "");

/** Where their files and photo wait (applyFiles.ts). */
export const FILES_DB = "village-apply-draft-files";

/** How the name of every set of Ikigai answers starts (shared/roleDiscover.ts `IKIGAI_KEY`), here so the form carries none of that file. */
export const IKIGAI_KEY_START = "village.roleIkigai.";

/** The name of everything this browser keeps that starts so, without that start. Never throws: blocked storage keeps none. */
export function keptNames(start = DRAFT_KEY_START): string[] {
  try {
    return Object.keys(window.localStorage).filter((k) => k.startsWith(start)).map((k) => k.slice(start.length));
  } catch {
    return [];
  }
}

/** Whether this browser keeps any draft at all, whoever wrote it: only then is the list of them fetched (UnfinishedProposals.tsx). */
export const keepsAny = (): boolean => keptNames().length > 0;

/** Whether somebody who was signed in wrote here. Nobody else is offered it; they are told to sign in for it. */
export const keptForSomebody = (): boolean => keptNames().some((k) => k.startsWith("by:"));
