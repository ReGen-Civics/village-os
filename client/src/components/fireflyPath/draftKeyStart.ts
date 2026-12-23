/** Bumped only when an old draft can no longer be read. */
export const DRAFT_VERSION = 1;

/** How every kept proposal's name in this browser starts. Alone in this file, so a page can look for one cheaply. */
export const DRAFT_KEY_START = `apply-draft:v${DRAFT_VERSION}:`;
