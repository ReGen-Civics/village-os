// @vitest-environment jsdom
/** A small count whose file is lost is a missing count: the menu entry it stands beside, and the page, stay (countBadges.ts). */
import fs from "node:fs";
import path from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const lost = () => {
  throw new TypeError("Failed to fetch dynamically imported module");
};
vi.mock("@/components/tasks/TaskCountBadge", lost);
vi.mock("@/components/messages/MessageCountBadge", lost);
vi.mock("@/components/nav/WaitingCount", lost);

import AccountCount from "./AccountCount";

afterEach(() => cleanup());

it.each(["tasks", "messages", "waiting"] as const)("the entry stands without its %s count", async (count) => {
  render(
    <main>
      <a href="/tasks">
        My tasks <AccountCount count={count} who="u1" />
      </a>
    </main>,
  );
  await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  expect(document.querySelector("main")!.textContent!.trim()).toBe("My tasks");
});

it("the shell draws nothing by itself that can take the page with it", () => {
  const shell = fs.readFileSync(path.resolve(__dirname, "../Layout.tsx"), "utf8");
  // The menu and the paths answer a press, and the refresh card is the right answer to one whose file is gone.
  expect([...shell.matchAll(/const (\w+) = lazy\(/g)].map((m) => m[1])).toEqual(["MoreSheet", "PathsSheet"]);
});
