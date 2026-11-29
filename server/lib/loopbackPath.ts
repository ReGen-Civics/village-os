/**
 * WHETHER A STORED OR AGENT-NAMED CALL MAY BE RUN OVER THE LOOPBACK (security fix, 28 Nov 2026).
 *
 * Three places run a route on a person's behalf by calling this same server: the connector's tool dispatch
 * (server/routes/agentMcp.ts), the approval inbox (server/routes/approvalInbox.ts) and an accepted proposal
 * (server/routes/proposedChanges.ts). Each may call only a route under /api/, and never the agent API under
 * /api/agent/. Express matches a route's words without regard to case, so this does too: "/api/AGENT/v1/..." reaches
 * the agent API exactly as the lowercase path does, and is refused the same way.
 */
export function loopbackPathRefused(path: string): boolean {
  const p = String(path ?? "").toLowerCase();
  return !p.startsWith("/api/") || p.startsWith("/api/agent/");
}
