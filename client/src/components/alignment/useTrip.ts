/**
 * An act's side of the trip to Google (lib/confirmTrip.ts). `ready`: Google confirmed them, and the act's own button is
 * the one press left. That press calls `use`, which spends the confirmation. Loading the page never does.
 */
import { useState } from "react";
import { endTrip, noteTrip, tripFor } from "@/lib/confirmTrip";
import { confirmIdentity } from "./alignmentsApi";

export function useTrip(act: string) {
  const [back, setBack] = useState(() => tripFor(act));
  const use = async (signal?: AbortSignal) => {
    const answer = await confirmIdentity(undefined, signal);
    // Nothing answered: the confirmation is as good as it was, for the next press.
    if (answer.status === 0) return answer;
    if (answer.ok) endTrip();
    else noteTrip(answer.status === 429 ? "rate_limited" : "bad_state");
    setBack(null);
    return answer;
  };
  return { ready: !!back?.ready, refused: !!back?.why, use };
}
