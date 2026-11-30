/**
 * A FAKE OF A PERSON'S YES, for the connector's tests (shared/agentWriteConfirm.ts; `ToolContext.personYes`).
 *
 * `pressed: "yes"` stands for a holder who presses Yes as soon as they are asked, so a test written before the press
 * existed walks its two calls exactly as it did. `"no"` presses No, and `"waiting"` never presses. Every ask is kept,
 * and `press` decides a waiting one by hand, for the tests that walk the yes itself.
 */
import type { ToolContext } from "../lib/agentMcp";
import type { AgentConfirmation, ConfirmState } from "../../shared/agentWriteConfirm";

type Asked = Parameters<NonNullable<ToolContext["personYes"]>["ask"]>[0];

export function fakePersonYes(pressed: "yes" | "no" | "waiting" = "yes", holderId = "u-holder") {
  const rows: Array<{ id: string; tool: string; echoHash: string; status: ConfirmState; asked: Asked; decidedBy: string | null; decidedAt: string | null }> = [];
  const decide = (status: ConfirmState) => (status === "waiting" ? { decidedBy: null, decidedAt: null } : { decidedBy: holderId, decidedAt: "2026-11-30T12:00:00.000Z" });
  const live = (tool: string, hash: string) => [...rows].reverse().find((r) => r.tool === tool && r.echoHash === hash && r.status !== "spent");
  const personYes: NonNullable<ToolContext["personYes"]> = {
    ask: async (a) => {
      const found = live(a.tool, a.echoHash);
      if (found && found.status !== "declined") return { id: found.id, status: found.status, expiresAt: "2026-11-30T12:10:00.000Z" };
      const status: ConfirmState = pressed === "yes" ? "confirmed" : pressed === "no" ? "declined" : "waiting";
      const row = { id: `awc_${rows.length + 1}`, tool: a.tool, echoHash: a.echoHash, status, asked: a, ...decide(status) };
      rows.push(row);
      return { id: row.id, status: row.status, expiresAt: "2026-11-30T12:10:00.000Z" };
    },
    find: async (tool, hash) => {
      const r = live(tool, hash);
      return r ? { id: r.id, status: r.status, decidedBy: r.decidedBy, decidedAt: r.decidedAt } : null;
    },
    spend: async (id) => {
      const r = rows.find((x) => x.id === id);
      if (!r || r.status !== "confirmed") return false;
      r.status = "spent";
      return true;
    },
  };
  /** The holder presses Yes or No on a waiting ask. */
  const press = (id: string, yes: boolean) => {
    const r = rows.find((x) => x.id === id);
    if (!r || r.status !== "waiting") return false;
    r.status = yes ? "confirmed" : "declined";
    Object.assign(r, decide(r.status));
    return true;
  };
  return { personYes, rows, press, detailOf: (id: string): AgentConfirmation["detail"] => rows.find((r) => r.id === id)?.asked.detail ?? null };
}
