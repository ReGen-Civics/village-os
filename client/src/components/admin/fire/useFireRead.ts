/**
 * THE FIRE'S ONE READ: the review list's own answer (`GET /api/admin/review/inbox`, the route every count reads), read
 * as the signed-in person, once when Today opens and again on "Read again". The plaques' result and the rows are both
 * taken from this one body (fireList.ts), with the shell's own parsers (`lanternsFrom`, `readAnswer`), so the list
 * cannot count its own way. A read that failed is said as failed, never as a quiet Fire.
 */
import { useCallback, useEffect, useState } from "react";
import { lanternsFrom, type Lanterns } from "@/components/admin/gardenMount/useLanterns";
import { inboxHeaders, readAnswer, type InboxAnswer } from "@/components/reviewInbox/useReviewInbox";

export interface FireRead {
  lanterns: Lanterns;
  answer: InboxAnswer | null;
}

export function fireReadFrom(body: unknown): FireRead {
  return { lanterns: lanternsFrom(body), answer: readAnswer(body) };
}

export function useFireRead(): { read: FireRead; again: () => void } {
  const [read, setRead] = useState<FireRead>({ lanterns: { phase: "loading" }, answer: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/review/inbox", { headers: inboxHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (live) setRead(fireReadFrom(body)); })
      .catch(() => { if (live) setRead({ lanterns: { phase: "failed" }, answer: null }); });
    return () => { live = false; };
  }, [turn]);
  const again = useCallback(() => {
    setRead({ lanterns: { phase: "loading" }, answer: null });
    setTurn((n) => n + 1);
  }, []);
  return { read, again };
}
