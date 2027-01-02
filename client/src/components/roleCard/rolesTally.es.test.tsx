// @vitest-environment jsdom
/**
 * /roles IN SPANISH (22 Dec 2026): the tally and the org chart's line read "1 ocupados" and "1 abiertos ahora". One role
 * reads in the singular. Read from the catalog the build reads, the fragments folded in.
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import { setupI18n } from "@lingui/core";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
import { formatter } from "@lingui/format-po";
import { compileMessage } from "@lingui/message-utils/compileMessage";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";

const dir = path.resolve(__dirname, "../../locales");

describe("the counts on /roles, in Spanish", () => {
  it("say one role in the singular and more in the plural", async () => {
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const say = (message: string, context: string, values: Record<string, unknown>) => {
      const id = generateMessageId(message, context);
      const es = setupI18n({ locale: "es", messages: { es: { [id]: compileMessage(catalog[id]?.translation as string) } } });
      return es._(id, values);
    };
    const open = (openNow: number) => say("{openNow} open now", "founding team tally: open roles", { openNow });
    const later = (laterCount: number) => say("{laterCount} opening next", "founding team tally: roles opening after the founding team", { laterCount });
    const filled = (filledCount: number) => say("{filledCount} filled", "founding team tally: filled roles", { filledCount });
    expect([open(1), later(1), filled(1)]).toEqual(["1 abierto ahora", "1 se abre después", "1 ocupado"]);
    expect([open(4), later(0), filled(2)]).toEqual(["4 abiertos ahora", "0 se abren después", "2 ocupados"]);
    const chart = (held: number, places: number) => say("{0}: {1} held, {2} open", "roles page org chart: the circle's held and open roles", { 0: "Ancla", 1: held, 2: places });
    expect([chart(1, 4), chart(3, 1)]).toEqual(["Ancla: 1 ocupado, 4 abiertos", "Ancla: 3 ocupados, 1 abierto"]);
    expect(say("Open the circles. {0}: {1} held, {2} open.", "roles page org chart link, read aloud", { 0: "Ancla", 1: 1, 2: 1 })).toBe("Abrir los círculos. Ancla: 1 ocupado, 1 abierto.");
  });
});
