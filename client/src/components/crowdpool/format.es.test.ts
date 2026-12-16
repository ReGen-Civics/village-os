/**
 * Walk 3 W27: a Spanish page writes the weekday in full. Its short form for Tuesday is "mar", which reads as "the sea".
 * The reader's language is Spanish here, so `displayLocale` gives the reader's tag.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n/i18n", () => ({ getFormattingLocale: () => "es-CR" }));

import { villageDay, villageMoment } from "./format";

describe("dates on a Spanish page (walk 3 W27)", () => {
  it("a day names its weekday in full", () => {
    expect(villageDay("2027-04-13")).toBe("martes, 13 de abril de 2027");
    expect(villageDay("2027-04-13")).not.toMatch(/\bmar\b/);
  });

  it("a moment does too", () => {
    expect(villageMoment("2027-04-13T15:00:00Z", "UTC")).toMatch(/^martes, 13 de abril de 2027/);
  });
});
