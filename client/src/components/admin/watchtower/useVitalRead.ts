/**
 * ONE OF THE WATCHTOWER'S READS: an existing route, read as the person with the headers its own building sends, and
 * nothing new on the server. It keeps the status and, for an answer that is not OK, the body, so a refusal (401, 403)
 * and a module that is off (404 `module_disabled`) are each told apart from a read that failed. A read that never
 * arrived stays unreached: the tile says it is not known, never zero.
 */
import { useEffect, useState } from "react";
import type { VitalRead } from "./vitals";

export function useVitalRead(url: string, headers: Record<string, string>, round: number): VitalRead {
  const [state, setState] = useState<VitalRead>({ phase: "loading" });
  // The headers are built fresh each render; the token in them is what changes.
  const auth = headers.Authorization ?? "";
  useEffect(() => {
    let live = true;
    setState({ phase: "loading" });
    fetch(url, { headers: auth ? { Authorization: auth } : {}, cache: "no-store" })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (live) setState({ phase: "answered", status: r.status, ok: r.ok, body, at: Date.now() });
      })
      .catch(() => {
        if (live) setState({ phase: "unreached", at: Date.now() });
      });
    return () => {
      live = false;
    };
  }, [url, auth, round]);
  return state;
}
