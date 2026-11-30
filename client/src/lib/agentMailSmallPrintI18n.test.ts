import { setupI18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { AGENT_MAIL_SMALL_PRINT } from "@shared/agentMailSmallPrint";
import { AGENT_MAIL_SMALL_PRINT_MSG } from "./agentMailSmallPrintI18n";

describe("the small print on an agent's email", () => {
  it("says the shared words, so the catalog's Spanish is the server's Spanish", () => {
    const en = setupI18n({ locale: "en", messages: { en: {} } });
    expect(en._({ ...AGENT_MAIL_SMALL_PRINT_MSG, values: { name: "Ana" } })).toBe(AGENT_MAIL_SMALL_PRINT.message.replace("{name}", "Ana"));
  });
});
