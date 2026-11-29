/**
 * THE ONE LINE TYPED IN FIND WORDS, shared by the Library's rail (where the field is) and its page (where the results
 * are). Both are parts of the same panel.tsx chunk, so they share this one module: no context crosses the shell.
 */
import { useSyncExternalStore } from "react";

let typed = "";
const readers = new Set<() => void>();

export function setFindLine(next: string): void {
  if (next === typed) return;
  typed = next;
  readers.forEach((r) => r());
}

export function findLine(): string {
  return typed;
}

function subscribe(r: () => void): () => void {
  readers.add(r);
  return () => readers.delete(r);
}

export function useFindLine(): string {
  return useSyncExternalStore(subscribe, findLine, findLine);
}
