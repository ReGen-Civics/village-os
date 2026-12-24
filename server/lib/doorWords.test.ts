/** A visitor outside reads the village's changed sentences that stand at the entrance, and no others (server/lib/doorWords.ts). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { doorWordsReader } from "./doorWords";

const file = (ids: string[] | null) => {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "door-ids-")), "ids.json");
  if (ids) fs.writeFileSync(p, JSON.stringify(ids));
  return p;
};
const changed: Record<string, Record<string, unknown>> = {
  en: { DOOR_1: ["Step inside"], BEHIND: ["The village's own business"] },
  es: { BEHIND: ["Lo propio de la aldea"] },
};
const live = vi.fn(async (locale: string) => ({ messages: changed[locale] ?? {} }));

describe("the village's own sentences at the door", () => {
  it("keeps the entrance's own and leaves out every sentence of the pages inside", async () => {
    const words = await doorWordsReader(file(["DOOR_1", "DOOR_2"]), live, () => ["en", "es", "fr"])();
    expect(words).toEqual({ en: { DOOR_1: ["Step inside"] } });
    expect(JSON.stringify(words)).not.toContain("business");
  });

  it("says nothing when no changed sentence stands there", async () => {
    expect(await doorWordsReader(file(["DOOR_2"]), live, () => ["en", "es"])()).toBeUndefined();
  });

  it("says nothing, and asks nothing, when the build wrote no list", async () => {
    live.mockClear();
    expect(await doorWordsReader(file(null), live, () => ["en"])()).toBeUndefined();
    expect(live).not.toHaveBeenCalled();
  });
});
