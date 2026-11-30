/**
 * ONE READ OF WHAT WAITS, SHARED BY THE HALL'S PIECES (its count line and its rail), so a place drawn from two parts
 * still asks the server once. The same read and the same parsing as the plaques (gardenMount/useLanterns.ts).
 */
import { useEffect, useState } from "react";
import { inboxHeaders } from "@/components/reviewInbox/useReviewInbox";
import { lanternsFrom, type Lanterns } from "@/components/admin/gardenMount/useLanterns";

let inFlight: { at: number; read: Promise<Lanterns> } | null = null;
/** A read younger than this is shared; an older one is asked again. */
const SHARE_MS = 3000;

function readOnce(): Promise<Lanterns> {
  if (inFlight && Date.now() - inFlight.at < SHARE_MS) return inFlight.read;
  const read = fetch("/api/admin/review/inbox", { headers: inboxHeaders() })
    .then((r) => (r.ok ? r.json() : null))
    .then((body) => lanternsFrom(body))
    .catch((): Lanterns => ({ phase: "failed" }));
  inFlight = { at: Date.now(), read };
  return read;
}

export function useHallRead(): Lanterns {
  const [state, setState] = useState<Lanterns>({ phase: "loading" });
  useEffect(() => {
    let live = true;
    void readOnce().then((r) => { if (live) setState(r); });
    return () => { live = false; };
  }, []);
  return state;
}
