import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "./adminTabs";
import { navGroups } from "../client/src/components/admin/adminNavGroups";
import { i18n } from "@lingui/core";
i18n.load("en", {});
i18n.activate("en"); // navGroups() says its words through Lingui

// QA pass 1, item 7 (train 155): the Hall's room read "Her Drafts" and named nobody. The drafts are the guide's,
// written in her studio (POST /api/admin/assistant/studio), so the room says so, in the tab table and the nav alike.
describe("the drafts room says whose drafts they are", () => {
  it("in the tab table", () => {
    const tab = ADMIN_TABS.find((t) => t.key === "drafts")!;
    expect(JSON.stringify(tab)).toMatch(/guide's drafts/i);
    expect(JSON.stringify(tab)).not.toMatch(/\bHer drafts\b/i);
  });

  it("in the admin nav", () => {
    const item = [true, false].flatMap((s) => navGroups(s).flatMap((g) => g.items)).find((i) => i.key === "drafts")!;
    expect(item.label).toMatch(/guide's drafts/i);
  });
});
