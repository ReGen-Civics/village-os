/**
 * THE LADDERS IN THE READER'S LANGUAGE. The server says them from shared/pathLadders.ts by each line's words and context; the
 * extractor reads the same lines in pathLadderMessages.ts. These hold every line of every ladder to a message, and every
 * message to its Spanish, so a rung added later cannot stand in English on the Spanish page without a test that names it.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { formatter } from "@lingui/format-po";
import { afterEach, describe, expect, it } from "vitest";
import { PATH_LADDERS, type LadderDef, type PathLadder } from "@shared/pathLadders";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";
import { forgetSpeakers, messageId } from "../../../../server/lib/catalogSpeech";
import { LADDER_CONTEXT, sayLadders } from "../../../../server/lib/pathLadderSpeech";
import { PATH_LADDER_MESSAGES } from "./pathLadderMessages";

const lines = Object.values(PATH_LADDERS as Record<string, LadderDef>).flatMap((l) => [
  ...l.rungs.flatMap((r) => [
    { words: r.name, id: messageId(r.name, LADDER_CONTEXT.name) },
    { words: r.meaning, id: messageId(r.meaning, LADDER_CONTEXT.meaning) },
  ]),
  { words: l.empty.mechanic, id: messageId(l.empty.mechanic, LADDER_CONTEXT.mechanic) },
  ...(l.empty.doorLabel ? [{ words: l.empty.doorLabel, id: messageId(l.empty.doorLabel, LADDER_CONTEXT.door) }] : []),
]);
const served = (): PathLadder[] => [
  {
    pathId: "steward",
    rungs: PATH_LADDERS.steward.rungs.map((r) => ({ ...r, lit: true, fell: false, note: null, moon: null })),
    position: 3,
    empty: PATH_LADDERS.steward.empty,
  },
];
let dir = "";
const catalog = (messages: Record<string, string>) => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ladders-"));
  fs.writeFileSync(path.join(dir, "es.json"), JSON.stringify({ messages }));
  return [dir];
};

afterEach(() => {
  forgetSpeakers();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = "";
});

describe("the ladders' words", () => {
  it("are all messages, by the id the server looks them up with, and no message is for a line no ladder has", () => {
    expect(PATH_LADDER_MESSAGES.map((m) => m.id).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  it("all have Spanish", async () => {
    const at = path.resolve(process.cwd(), "client/src/locales");
    const es = (await formatter({ lineNumbers: false }).parse(mergedPoText(at, "es"), { locale: "es", sourceLocale: "en", filename: path.join(at, "es.po") })) as Record<string, { translation?: string }>;
    for (const l of lines) expect(es[l.id]?.translation, l.words).toBeTruthy();
  });

  it("are said in Spanish on the Spanish page, a line without Spanish in English", () => {
    const seated = PATH_LADDERS.steward.rungs[0];
    const said = sayLadders(served(), "es", catalog({ [messageId(seated.name, LADDER_CONTEXT.name)]: "Con rol asignado" }));
    expect(said[0].rungs[0].name).toBe("Con rol asignado");
    expect(said[0].rungs[0].meaning).toBe(seated.meaning);
    expect(said[0].rungs[1].name).toBe("Mandate current");
    expect(said[0].position).toBe(3);
  });

  it("are left as they are for an English reader, and where the language has no catalog", () => {
    expect(sayLadders(served(), null)).toEqual(served());
    expect(sayLadders(served(), "es", [path.join(os.tmpdir(), "no-such-folder")])).toEqual(served());
  });
});
