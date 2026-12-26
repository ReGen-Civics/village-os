// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "./adminAreas";
import { whatIsThis } from "./adminWords";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminHelp from "./AdminHelp";

describe("what is this", () => {
  it("has a sentence for every tab", () => {
    for (const tab of ADMIN_TABS) {
      const words = whatIsThis(tab.key);
      expect(words.help.length, tab.key).toBeGreaterThan(8);
    }
  });

  it("is one quiet line: one button that opens the sentence for the tab that is open", async () => {
    render(<AdminHelp tab="submissions" />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Show the tour" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "What is this room?" }));
    expect(screen.getByText(/Requests people sent/)).toBeTruthy();
  });
});
