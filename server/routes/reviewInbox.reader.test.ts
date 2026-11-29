/**
 * A QUEUE WHOSE ANSWER ITS READER CANNOT READ DID NOT LOAD (the Fire's 5c, the second reader's blocker 1): a queue route
 * that answers 200 with a body its reader throws on is "failed", never an empty queue that says "ok". So its place is
 * unknown and its kind is named in `failedSources`, never drawn dark.
 */
import { describe, expect, it } from "vitest";
import { readInbox } from "./reviewInbox";
import { failedSources } from "../../shared/gardenInboxPlaces";
import { INBOX_READS } from "../../shared/reviewInbox";

// A body that throws on any field read: a reader that looks inside it throws; one that first checks its shape does not.
const POISON = new Proxy({}, { get: () => { throw new Error("unreadable"); }, has: () => { throw new Error("unreadable"); } });
const throwsOn = (r: (typeof INBOX_READS)[number]) => { try { r.read(POISON); r.unlisted?.(POISON); return false; } catch { return true; } };

describe("readInbox", () => {
  it("marks every queue whose reader throws on a 200 answer as failed, and names it in failedSources", async () => {
    const throwing = new Set(INBOX_READS.filter(throwsOn).flatMap((r) => r.sources));
    expect(throwing.size).toBeGreaterThan(0);
    const sections = await readInbox(async () => ({ status: 200, body: POISON }), undefined, true);
    for (const s of sections) if (throwing.has(s.source)) expect(s.state, s.source).toBe("failed");
    expect(new Set(failedSources(sections))).toEqual(new Set(sections.filter((s) => throwing.has(s.source)).map((s) => s.source)));
  });
});
