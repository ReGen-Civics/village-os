/**
 * THE GREENHOUSE'S COPY OF THE LIBRARY'S MODULE WORDS IS THE LIBRARY'S, WORD FOR WORD (moduleNames.ts).
 *
 * The library's file is read as TEXT, never imported (an import would split it into a new file every member fetches).
 * Every module's name, description and promise must be the same `msg({ message, context })` in both files, so they are
 * the same catalog entries and translate alike; a module added, dropped or reworded in the library fails here by name.
 * To bring the copy back in step: node scripts/gen-greenhouse-module-words.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs script, read here for its parser only
import { FIELDS, moduleCalls } from "../../../../../scripts/gen-greenhouse-module-words.mjs";

const ROOT = path.resolve(__dirname, "../../../../..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("the Greenhouse's module words", () => {
  it("are the library's own messages, for every module and every field, and no others", () => {
    const library = moduleCalls(read("client/src/components/modules/moduleWords.ts")) as Map<string, Record<string, { call: string }>>;
    const copy = moduleCalls(read("client/src/components/admin/greenhouse/moduleNames.ts").replace("export const GREENHOUSE_MODULE_WORDS", "export const MODULE_WORDS")) as Map<string, Record<string, { call: string }>>;
    expect(library.size).toBeGreaterThan(0);
    expect([...copy.keys()]).toEqual([...library.keys()]);
    for (const [id, fields] of library) {
      for (const f of FIELDS as string[]) expect(copy.get(id)?.[f]?.call, `${id}.${f}`).toBe(fields[f]?.call);
    }
  });

  it("the library still names every module's name, description and promise this way", () => {
    const library = moduleCalls(read("client/src/components/modules/moduleWords.ts")) as Map<string, Record<string, unknown>>;
    for (const [id, fields] of library) for (const f of FIELDS as string[]) expect(fields[f], `${id}.${f}`).toBeTruthy();
  });
});
