/**
 * ROOM RIGHTS LIVE IN THE ONE GATE (the lead, 8 Dec 2026, QA finding 38). Who runs a live session's room, who keeps its
 * notes and who may resolve or dismiss an agenda item from it are read in shared/capabilities.ts and nowhere else. The
 * matrix is the rule as it stood in the sessions code, so no member sees a change; the second case holds the sessions
 * code to asking the gate rather than comparing a room's hosts to a person itself.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mayResolveOrDismissRoomItem, maySettleRoomItem, roomRights } from "./capabilities";

const room = { facilitatorNo: 7, secretaryNo: 8 };

describe("room rights, in the one gate", () => {
  it("names who runs the room, who keeps its notes and who may settle an item, as the sessions code did", () => {
    const cases: Array<[string, { no: number | null; admin: boolean }, boolean, { runs: boolean; notes: boolean; settles: boolean }]> = [
      ["the facilitator", { no: 7, admin: false }, false, { runs: true, notes: true, settles: true }],
      ["the secretary", { no: 8, admin: false }, false, { runs: false, notes: true, settles: true }],
      ["an admin", { no: 9, admin: true }, false, { runs: true, notes: true, settles: true }],
      ["whoever brought the item", { no: 9, admin: false }, true, { runs: false, notes: false, settles: true }],
      ["anybody else in the room", { no: 9, admin: false }, false, { runs: false, notes: false, settles: false }],
      ["somebody with no number yet", { no: null, admin: false }, false, { runs: false, notes: false, settles: false }],
      ["number 0 never matches a room with no secretary", { no: 0, admin: false }, false, { runs: false, notes: false, settles: false }],
    ];
    for (const [who, viewer, brought, want] of cases) {
      const r = roomRights(who.startsWith("number 0") ? { facilitatorNo: 7, secretaryNo: null } : room, viewer);
      expect({ runs: r.runs, notes: r.notes, settles: maySettleRoomItem(r, brought) }, who).toEqual(want);
    }
  });

  it("the sessions code asks the gate, and compares no room's hosts to a person itself", () => {
    const root = path.resolve(__dirname, "..");
    for (const file of ["shared/sessionLibrary.ts", "server/lib/liveSessions.ts"]) {
      const src = fs.readFileSync(path.join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(src, file).not.toMatch(/(facilitatorNo|secretaryNo)\s*===\s*(no|who\.no|viewer\.no|actor\.no)\b/);
      expect(src, file).not.toMatch(/(no|who\.no|viewer\.no|actor\.no)\s*===\s*\w+\.(facilitatorNo|secretaryNo)\b/);
    }
  });

  // The lead, 8 Dec 2026 (QA finding 39): an item for no circle is dismissed only by whoever added it, or a host of a
  // session that has it on its agenda. An item for a circle is dismissed as it is settled.
  it("lets only whoever added an item for no circle dismiss it, or a host of a session with it on its agenda", () => {
    const host = roomRights(room, { no: 7, admin: false });
    const admin = roomRights(room, { no: 9, admin: true });
    const adder = roomRights(room, { no: 9, admin: false });
    expect(mayResolveOrDismissRoomItem(host, { broughtIt: false, hasCircle: true, onThisAgenda: false })).toBe(true);
    expect(mayResolveOrDismissRoomItem(admin, { broughtIt: false, hasCircle: true, onThisAgenda: false })).toBe(true);
    expect(mayResolveOrDismissRoomItem(host, { broughtIt: false, hasCircle: false, onThisAgenda: false })).toBe(false);
    expect(mayResolveOrDismissRoomItem(admin, { broughtIt: false, hasCircle: false, onThisAgenda: false })).toBe(false);
    expect(mayResolveOrDismissRoomItem(adder, { broughtIt: true, hasCircle: false, onThisAgenda: false })).toBe(true);
    expect(mayResolveOrDismissRoomItem(host, { broughtIt: false, hasCircle: false, onThisAgenda: true })).toBe(true);
    expect(mayResolveOrDismissRoomItem(roomRights(room, { no: 8, admin: false }), { broughtIt: false, hasCircle: false, onThisAgenda: true })).toBe(true);
    expect(mayResolveOrDismissRoomItem(admin, { broughtIt: false, hasCircle: false, onThisAgenda: true })).toBe(false);
  });
});
