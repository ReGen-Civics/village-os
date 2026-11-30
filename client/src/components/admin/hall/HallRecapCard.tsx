/**
 * A MOON RECAP IN THE HALL (the end test's "approve the work in Moon review", 3 presses or fewer from /admin): the
 * list's own row with its door to the Treasury, and under it the recap's own work row from the Moon review queue
 * (myMoon/ReviewQueue.tsx `WorkRow`, unchanged: Open, each item, Approve the work). The queue's read asks the server's
 * gate, so a person who may not approve gets a refusal and sees the row alone, as before.
 */
import { useCallback, useEffect, useState } from "react";
import type { InboxItem } from "@shared/reviewInbox";
import InboxRow from "@/components/reviewInbox/InboxRow";
import { MOON_QUEUE, WorkRow } from "@/components/myMoon/ReviewQueue";
import * as moonApi from "@/components/myMoon/moonApi";
import type { QueueData } from "@/components/myMoon/moonApi";

export default function HallRecapCard({ item, onDone }: { item: InboxItem; onDone: () => void }) {
  const recapId = item.key.slice(item.key.indexOf(":") + 1);
  const [data, setData] = useState<QueueData | null>(null);
  const load = useCallback(async () => {
    const r = await moonApi.fetchQueue(null);
    setData(r.ok ? r.data : null);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const row = data?.rows.find((r) => r.recapId === recapId) ?? null;
  return (
    <>
      <InboxRow item={item} />
      {row && data ? (
        <WorkRow
          row={row}
          noEligible={data.noEligible.some((n) => n.recapId === recapId)}
          look={MOON_QUEUE}
          onDone={async () => { await load(); onDone(); }}
        />
      ) : null}
    </>
  );
}
