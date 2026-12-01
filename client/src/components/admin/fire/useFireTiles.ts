/**
 * THE READS BEHIND THE FIRE'S "Waiting on others" AND "Decided this week" (6B item 5). Each is a read the member already
 * makes on their own pages, made as them: their Governance read, and the village's record of votes. The counting is
 * shared/fireTiles.ts. A read refused to this person (not a member yet) draws no tile; a read that failed says so,
 * never a nought.
 */
import { useEffect, useState } from "react";
import { inboxHeaders } from "@/components/reviewInbox/useReviewInbox";
import { BALLOTS_READ, decidedThisWeek, waitingOnOthers } from "@shared/fireTiles";

export type TileRead = { state: "loading" } | { state: "refused" } | { state: "failed" } | { state: "ok"; n: number };

async function readCount(path: string, count: (body: unknown) => number | null): Promise<TileRead> {
  try {
    const r = await fetch(path, { headers: inboxHeaders() });
    if (r.status === 401 || r.status === 403 || r.status === 404) return { state: "refused" };
    if (!r.ok) return { state: "failed" };
    const n = count(await r.json());
    return n === null ? { state: "failed" } : { state: "ok", n };
  } catch {
    return { state: "failed" };
  }
}

export function useFireTiles(): { others: TileRead; decided: TileRead } {
  const [others, setOthers] = useState<TileRead>({ state: "loading" });
  const [decided, setDecided] = useState<TileRead>({ state: "loading" });
  useEffect(() => {
    let live = true;
    void readCount("/api/governance/now", waitingOnOthers).then((x) => live && setOthers(x));
    void readCount(`/api/governance/ballots?limit=${BALLOTS_READ}`, (b) => decidedThisWeek(b, Date.now())).then((x) => live && setDecided(x));
    return () => {
      live = false;
    };
  }, []);
  return { others, decided };
}
