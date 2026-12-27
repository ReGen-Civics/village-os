/**
 * THE DOOR FROM THE NEST TO AN AGENT'S PANEL ON PLAYERS (the coordinator's audit of old and new screens, 2 Dec 2026).
 *
 * The Macaw Nest's agent views are read only by design (client/src/components/admin/nest/). Changing what an agent may
 * do (marking an account as an agent's, its allowed paths and who confirms each write, the full-access seat) lives on
 * the Players tab (AgentsPanel.tsx, AgentFullAccessPanel.tsx). This is only the address between the two: a link, no new
 * power, nothing either panel allows changes. The Players tab still asks its own admin gate.
 *
 * The address names the agent in the query (`?tab=players&agent=<id>`), never the hash: Admin rewrites its address on
 * a tab change and keeps the query's other keys (`settleTabAddress`), so the name survives the landing.
 */

/** The query key that names the agent a Players visit is for. */
export const AGENT_DOOR_PARAM = "agent";

/** The value that names the full-access seat, beside the agent accounts. */
export const FULL_ACCESS_DOOR = "full-access";

/** The value that names the drafted letters waiting there, for the lists that point a person at one. */
export const LETTERS_DOOR = "letters";

/** The Players tab, opened at one agent account's row, or at the full-access seat. */
export function playersAgentHref(agent: string): string {
  return `/admin?${new URLSearchParams({ tab: "players", [AGENT_DOOR_PARAM]: agent }).toString()}`;
}

/** The element id an agent account's row carries on Players. Any character an id may not hold becomes `_`. */
export function agentRowId(agent: string): string {
  return agent === FULL_ACCESS_DOOR ? "agent-full-access" : `agent-account-${String(agent).replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

/** The agent this visit to Players was opened for, or null. */
export function agentNamedInAddress(search: string = typeof window === "undefined" ? "" : window.location.search): string | null {
  const v = new URLSearchParams(search).get(AGENT_DOOR_PARAM);
  return v && v.length <= 120 ? v : null;
}
