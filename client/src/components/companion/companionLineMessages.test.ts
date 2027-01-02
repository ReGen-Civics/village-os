/**
 * The canvas companion's lines about Sera: the server's plain copy and the extractor's `msg()` copy are one message
 * each, and every one has Spanish.
 */
import path from "node:path";
import { formatter } from "@lingui/format-po";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
import { describe, expect, it } from "vitest";
import { COMPANION_LINES, type CompanionLineKey } from "@shared/companionLineMessages";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";
import { COMPANION_LINE_MESSAGES } from "./companionLineMessages";

const keys = Object.keys(COMPANION_LINES) as CompanionLineKey[];

describe("the canvas companion's lines about Sera", () => {
  it("are the same messages on both sides", () => {
    expect(Object.keys(COMPANION_LINE_MESSAGES)).toEqual(keys);
    for (const k of keys) expect(COMPANION_LINE_MESSAGES[k].id, k).toBe(generateMessageId(COMPANION_LINES[k].message, COMPANION_LINES[k].context));
  });

  it("have Spanish", async () => {
    const dir = path.resolve(import.meta.dirname, "..", "..", "locales");
    const es = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    for (const k of keys) expect(es[COMPANION_LINE_MESSAGES[k].id!]?.translation, k).toContain("{guide}");
  });
});
