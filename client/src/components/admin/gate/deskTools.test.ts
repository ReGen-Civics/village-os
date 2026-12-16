/**
 * THE DESK'S LINK AND VOICE TOOLS, READ FROM THE BOARD'S DESK READ (deskTools.ts): only the parts the Links panel and the
 * card's voice box draw, and the desk's own count of recordings waiting to be written down.
 */
import { describe, expect, it } from "vitest";
import { deskToolsOf, recordingsOf, waitingRecordings } from "./deskTools";

const note = (id: string) => ({ id, seconds: 12, href: `/api/admin/open-proposals/op-1/voice/${id}` });
const clip = (id: string, field: string) => ({ id, field, label: `About ${field}`, seconds: 5, words: "", href: `/api/admin/open-proposals/op-1/voice/${id}` });

describe("the desk's link and voice tools (deskTools.ts)", () => {
  it("reads the public link, its term and the one-person links, and nothing for an answer without them", () => {
    const tools = deskToolsOf({ publicLink: true, term: "moon", publicPath: "/propose-a-role", links: [{ id: "l1", label: "For Ana", createdAt: "2026-11-01", on: true }, { broken: true }], proposals: [] });
    expect(tools.links).toEqual({ publicLink: true, term: "moon", publicPath: "/propose-a-role", links: [{ id: "l1", label: "For Ana", createdAt: "2026-11-01", on: true }] });
    expect(deskToolsOf({ proposals: [] }).links).toBeNull();
    expect(deskToolsOf(null)).toEqual({ links: null, voices: new Map(), transcribeOn: false, aiNote: false, readsOnly: false });
    // A reader in by their seat alone (server/lib/gateSeatReaders.ts): said by the desk, never assumed.
    expect(deskToolsOf({ readsOnly: true }).readsOnly).toBe(true);
    expect(deskToolsOf({ readsOnly: "yes" }).readsOnly).toBe(false);
  });

  it("keeps a proposal's voice only when it carries a recording, main recordings before clips", () => {
    const tools = deskToolsOf({
      transcribeOn: true,
      proposals: [
        { id: "op-1", voice: { notes: [note("n1")], clips: [clip("c1", "why")], written: {} } },
        { id: "op-2", voice: { notes: [], clips: [], written: {} } },
        { id: "op-3", voice: null },
      ],
    });
    expect(Array.from(tools.voices.keys())).toEqual(["op-1"]);
    expect(recordingsOf(tools.voices.get("op-1")!.voice).map((r) => r.id)).toEqual(["n1", "c1"]);
    expect(tools.transcribeOn).toBe(true);
  });

  it("counts the recordings waiting for words as the desk does: none written yet, on proposals still waiting", () => {
    const tools = deskToolsOf({
      proposals: [
        { id: "op-1", voice: { notes: [note("n1"), note("n2")], clips: [clip("c1", "aim")], written: { n2: { text: "Hello", by: "ai" } } } },
        { id: "op-4", adopted: true, voice: { notes: [note("n9")], clips: [], written: {} } },
      ],
    });
    expect(waitingRecordings(tools.voices)).toBe(2);
  });
});
