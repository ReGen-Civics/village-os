// @vitest-environment jsdom
/**
 * Walk 3 W28: ENGINE serves its platform co-founder line in English whenever the village wrote none, so the page shows
 * it in the reader's language (`disclaimerIn`, keyed by ENGINE's English); a village's own line reads as written.
 * Rendered in Spanish with the catalog the build reads, the fragments folded in.
 */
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
      "El fondo colectivo es para quienes se unen como cofundadores, para ayudar a que la aldea suceda. Usted aporta valor de todo tipo, y cada cofundador da parte de su propio tiempo a través de un rol. Si quiere invertir, use la ruta para inversionistas.",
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
