/**
 * HOW A ROLE CARD'S ACTS REACH THE SERVER, wherever the one org chart is drawn (the lead, 2 Dec 2026).
 *
 * The chart hands its own sign-in down: a member's token on the Map, the admin's on the Hall's chart. An act posts
 * with it and, when it lands, asks the chart to read the picture again, so the card always shows what the server
 * holds. Outside a chart (a card drawn alone in a test) there is no host, and the acts block draws nothing.
 */
import { createContext, useContext } from "react";
import { t } from "@lingui/core/macro";

export interface ChartHost {
  /** The headers each write sends: the same sign-in the chart reads with. */
  authHeaders: () => Record<string, string>;
  /** Read the picture again after an act lands. */
  reload: () => void;
  /** The address of a role's full page, where its every word is edited (the Hall's); absent where there is none. */
  roleHref?: (roleId: string) => string;
}

export const ChartHostContext = createContext<ChartHost | null>(null);

export function useChartHost(): ChartHost | null {
  return useContext(ChartHostContext);
}

/** A write in the shape the admin's seating and power-group controls expect: the answer, or null after a refusal. */
export function chartCall(host: ChartHost, onRefused: (why: string) => void) {
  return async (path: string, body?: unknown, method = "POST"): Promise<any> => {
    const res = await fetch(`/api${path}`, {
      method,
      headers: { ...host.authHeaders(), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) {
      onRefused(String(d?.message || d?.error || t({ message: "That did not go through", context: "role card acts, refusal when the village gave no reason" })));
      return null;
    }
    return d;
  };
}
