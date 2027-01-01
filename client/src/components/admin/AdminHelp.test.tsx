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

  it("opens the sentence for the tab that is open", async () => {
    render(<AdminHelp tab="submissions" />);
    await userEvent.click(screen.getByRole("button", { name: "What is this?" }));
    expect(screen.getByText(/Requests people sent/)).toBeTruthy();
  });

  it("in the garden it is one quiet line: one button, no tour, and the same answer", async () => {
    render(<AdminHelp tab="submissions" quiet />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Show the tour" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "What is this room?" }));
    expect(screen.getByText(/Requests people sent/)).toBeTruthy();
  });

  it("outside the garden it keeps both buttons (the control)", () => {
    render(<AdminHelp tab="submissions" />);
    expect(screen.getByRole("button", { name: "What is this?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show the tour" })).toBeTruthy();
  });
});
