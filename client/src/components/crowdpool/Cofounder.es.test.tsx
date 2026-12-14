// @vitest-environment jsdom
/**
 * Walk 3 W28: ENGINE serves its platform co-founder line in English whenever the village wrote none, so the page shows
 * it in the reader's language (`disclaimerIn`, keyed by ENGINE's English); a village's own line reads as written.
 * Rendered in Spanish with the catalog the build reads, the fragments folded in.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { formatter } from "@lingui/format-po";
import { compileMessage } from "@lingui/message-utils/compileMessage";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";
import { CofounderLine } from "./Cofounder";
import { ENGINE_DISCLAIMER } from "./api.fixtures";
import { PLATFORM_ACKNOWLEDGEMENT, PLATFORM_DISCLAIMER, ROUTE_CODES } from "./routeCodes";
import { PLATFORM_DISCLAIMER_TEXTS, PLATFORM_GATE_TEXTS, gateTextIn } from "./words";

/** ENGINE's `PLATFORM_DISCLAIMER` as it serves it at 9546d8fe (shared/crowdpoolRoutes.ts), written out here, never read off the table under test. */
const ENGINE_LINE = "Crowdpooling is for people joining as co-founders, to help make the village happen. You bring all kinds of value, and every co-founder gives some of their own time through a role. If you want to invest, please use the investor route."; // i18n-ok: ENGINE's served English, test data

afterEach(cleanup);

async function spanish() {
  const dir = path.resolve(__dirname, "../../locales");
  const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
  const es = setupI18n({ locale: "es", messages: { es: Object.fromEntries(Object.entries(catalog).filter(([, m]) => m.translation).map(([id, m]) => [id, compileMessage(m.translation as string)])) } });
  es.activate("es");
  return es;
}

describe("the co-founder line on a Spanish page (walk 3 W28)", () => {
  it("shows ENGINE's platform line in Spanish", async () => {
    const es = await spanish();
    const { container } = render(
      <I18nProvider i18n={es}>
        <CofounderLine text={ENGINE_LINE} investorUrl={null} />
      </I18nProvider>,
    );
    expect(container.querySelector('[data-cofounder-line="page"]')?.textContent).toBe(
      "El fondo colectivo es para quienes se unen como cofundadores, para ayudar a que la aldea suceda. Usted aporta todo tipo de valor, y cada cofundador da parte de su propio tiempo a través de un rol. Si quiere invertir, use la ruta para inversionistas.",
    );
  });

  it("shows the shorter line ENGINE served before in Spanish too", async () => {
    const es = await spanish();
    const { container } = render(
      <I18nProvider i18n={es}>
        <CofounderLine text={ENGINE_DISCLAIMER} investorUrl={null} />
      </I18nProvider>,
    );
    expect(container.querySelector('[data-cofounder-line="page"]')?.textContent).toBe("El fondo colectivo es para quienes se unen como cofundadores, para ayudar a que la aldea suceda. Si quiere invertir, use la ruta para inversionistas.");
  });

  it("shows a village's own line as the village wrote it", async () => {
    const es = await spanish();
    const { container } = render(
      <I18nProvider i18n={es}>
        <CofounderLine text="Our own words for co-founders." investorUrl={null} />
      </I18nProvider>,
    );
    expect(container.querySelector('[data-cofounder-line="page"]')?.textContent).toBe("Our own words for co-founders.");
  });
});

/** ENGINE's own file, present in any tree that carries ENGINE's branch (the composed one), absent on this lane alone. */
const ENGINE_ROUTES = path.resolve(__dirname, "../../../../shared/crowdpoolRoutes.ts");

describe("ENGINE's platform texts are pinned to the words the page translates (walk 3 W28)", () => {
  it("the mirror is ENGINE's line as it serves it, and each table is keyed by the mirror", () => {
    expect(PLATFORM_DISCLAIMER).toBe(ENGINE_LINE);
    expect(PLATFORM_DISCLAIMER_TEXTS[PLATFORM_DISCLAIMER]).toBeDefined();
    expect(PLATFORM_GATE_TEXTS[PLATFORM_ACKNOWLEDGEMENT]).toBeDefined();
  });

  it("each key's English message is the key itself, so the Spanish is found by the words ENGINE serves", () => {
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    en.activate("en");
    for (const table of [PLATFORM_DISCLAIMER_TEXTS, PLATFORM_GATE_TEXTS]) {
      for (const [served, words] of Object.entries(table)) expect(en._(words), served).toBe(served);
    }
  });

  it.runIf(fs.existsSync(ENGINE_ROUTES))("the mirror equals ENGINE's own constants, wherever ENGINE's file is in the tree", () => {
    // Read as text, never imported by a computed path: each constant is one double-quoted string. A form this does not
    // read fails here, out loud.
    const source = fs.readFileSync(ENGINE_ROUTES, "utf8");
    const constant = (name: string) => {
      const found = new RegExp(`export const ${name} =\\s*("(?:[^"\\\\]|\\\\.)*");`).exec(source);
      expect(found, name).not.toBeNull();
      return JSON.parse((found as RegExpExecArray)[1] as string) as string;
    };
    expect(constant("PLATFORM_DISCLAIMER")).toBe(PLATFORM_DISCLAIMER);
    expect(constant("PLATFORM_ACKNOWLEDGEMENT")).toBe(PLATFORM_ACKNOWLEDGEMENT);
  });

  it.runIf(fs.existsSync(ENGINE_ROUTES))("the route codes are ENGINE's, in ENGINE's order, wherever ENGINE's file is in the tree (K44 a)", () => {
    const source = fs.readFileSync(ENGINE_ROUTES, "utf8");
    const list = /export const CROWDPOOL_ROUTE_CODES = \[([\s\S]*?)\] as const;/.exec(source);
    expect(list, "CROWDPOOL_ROUTE_CODES").not.toBeNull();
    const codes = Array.from(((list as RegExpExecArray)[1] as string).matchAll(/^\s*"([A-Z_]+)",?\s*$/gm), (m) => m[1]);
    expect(codes).toEqual([...ROUTE_CODES]);
  });

  it("the gate's platform words read in Spanish too", async () => {
    const es = await spanish();
    const said = gateTextIn(es, PLATFORM_ACKNOWLEDGEMENT);
    expect(said).not.toBe(PLATFORM_ACKNOWLEDGEMENT);
    expect(said).toMatch(/^Me uno a esta aldea como parte de quienes la cofundan\./);
    for (const served of Object.keys(PLATFORM_GATE_TEXTS)) expect(gateTextIn(es, served), served).not.toBe(served);
  });
});
