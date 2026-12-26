// @vitest-environment jsdom
/**
 * Home offers no start page (/admin opens the grounds), and lists "Mail settings" once (27 Nov 2026).
 * A file of its own, so it holds whatever else Home's own suite is testing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { NavGroup } from "./adminNavGroups";

vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ loading: false, user: { id: "u1" } }) }));

import HomeBase from "./HomeBase";

const icon = (() => null) as unknown as NavGroup["items"][number]["icon"];
const groups = [{ title: "Day to day", items: [{ key: "submissions", label: "All Forms", icon }] }] as NavGroup[];

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("home: no start page to choose, and Mail settings listed once", () => {
  it("offers no start page to choose: /admin opens the grounds, whatever a browser saved before", () => {
    localStorage.setItem("admin.homeBase", "0");
    render(<HomeBase password="tok" onOpenTab={vi.fn()} groups={groups} />);
    expect(screen.queryByRole("checkbox", { name: "Start on the form list instead" })).toBeNull();
  });

  it("lists Mail settings once, with the mail tabs in the menu", async () => {
    const mail = [{ title: "Comms", items: [{ key: "comms-sent", label: "Sent mail", icon }, { key: "comms-settings", label: "Settings", icon }] }] as NavGroup[];
    const onOpenTab = vi.fn();
    render(<HomeBase password="tok" onOpenTab={onOpenTab} groups={mail} />);
    await userEvent.click(screen.getByRole("button", { name: /Events and messages/ }));
    const rows = screen.getAllByRole("button", { name: /Mail settings/ });
    expect(rows).toHaveLength(1);
    await userEvent.click(rows[0]);
    expect(onOpenTab).toHaveBeenCalledWith("comms-settings");
  });
});
