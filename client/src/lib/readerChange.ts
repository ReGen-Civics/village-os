/**
 * WHAT WAS KEPT FOR ONE READER IS FORGOTTEN WHEN THE READER CHANGES: somebody signs in, signs out, or a session runs out.
 *
 * Signing in changes who is reading with no reload, so a file that keeps an answer for one reader only has to hear of it.
 * It says how to forget when it is loaded (`onReaderChange`), and the sign-in tells them all (`readerChanged`). So the
 * sign-in, which every page carries, carries none of those files (the examples label was on every page for this alone,
 * 23 Dec 2026). A file that is not on this page holds nothing in memory; what it left in the tab's storage is dropped here.
 */
import { removeStored } from "@/lib/safeStorage";

/** The last answer about standing examples, kept for the length of the tab (components/ExamplesBanner.tsx). */
export const EXAMPLES_HINT_KEY = "examples-showing";

const forgets = new Set<() => void>();

/** Called once by a file as it loads. */
export function onReaderChange(forget: () => void): void {
  forgets.add(forget);
}

export function readerChanged(): void {
  removeStored("session", EXAMPLES_HINT_KEY);
  for (const forget of Array.from(forgets)) forget();
}
