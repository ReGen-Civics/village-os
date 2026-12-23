/**
 * The way back to an unsent proposal, on the pages around the form (UnfinishedProposals.tsx). A browser that keeps no
 * proposal loads nothing: this looks only at the names of what is stored, and fetches the list when one is there.
 */
import { lazy, Suspense, useState } from "react";
import { DRAFT_KEY_START } from "./draftKeyStart";

/** The list itself, for the form, which already holds what is unfinished. Here so the form and the pages share one file. */
export const UnfinishedList = lazy(() => import("./UnfinishedProposals").then((m) => ({ default: m.UnfinishedList })));
const UnfinishedProposals = lazy(() => import("./UnfinishedProposals"));

/** Whether this browser keeps any proposal draft. Never throws: blocked storage keeps none. */
function keepsOne(): boolean {
  try {
    for (let i = 0; i < window.localStorage.length; i++) if (window.localStorage.key(i)?.startsWith(DRAFT_KEY_START)) return true;
  } catch {
    /* blocked: nothing is kept */
  }
  return false;
}

export default function UnfinishedDoor({ className }: { className?: string }) {
  const [any] = useState(keepsOne);
  return any ? <Suspense fallback={null}><UnfinishedProposals className={className} /></Suspense> : null;
}
