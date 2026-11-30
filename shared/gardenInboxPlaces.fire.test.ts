/** The inbox answer's two facts for the lanterns (the Fire's 5b and 5c): blocked rows by kind, and the queues that failed. */
import { describe, expect, it } from "vitest";
import { blockedBySource, failedSources } from "./gardenInboxPlaces";
import type { InboxItem } from "./reviewInbox";

const row = (source: string, blocked: boolean) => ({ source, ...(blocked ? { blocked: { reason: "cannot publish" } } : {}) }) as unknown as Pick<InboxItem, "source" | "blocked">;

describe("blockedBySource", () => {
  it("counts only blocked rows, by kind, and never a listed-only kind", () => {
    expect(blockedBySource([row("structure", true), row("structure", true), row("form", false), row("application", true)])).toEqual({ structure: 2 });
  });
});

describe("failedSources", () => {
  it("names each kind whose queue failed, once, and never one refused or off", () => {
    expect(failedSources([
      { source: "form", state: "failed" },
      { source: "form", state: "failed" },
      { source: "claim", state: "refused" },
      { source: "letter", state: "off" },
      { source: "structure", state: "ok" },
    ])).toEqual(["form"]);
  });
});
