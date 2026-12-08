// @vitest-environment jsdom
/**
 * THE DOWNLOAD ICON BESIDE A BUTTON (Rye, 7-8 Dec 2026): a small link to the village's own how-to PDF, drawn only while
 * that guide is set, a link of its own and never inside the button it stands beside, 44 by 44 to press.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const config = vi.hoisted(() => ({ images: {} as Record<string, string> }));
const words = vi.hoisted(() => ({ may: true, on: false }));

vi.mock("@/lib/gameApi", () => ({ useGameConfig: () => ({ images: config.images }) }));
vi.mock("@/components/words/wordsSwitch", () => ({
  useCanEditWords: () => words.may,
  useEditing: () => words.on,
  setEditing: vi.fn(),
}));

import { GuideDownloadLink } from "./GuideDownload";
import { FooterFixes } from "./FooterFixes";
import EditWordsRow from "@/components/words/EditWordsMenuRow";

const FIXES = "/api/uploads/brand-1733600000000-ab12c.pdf";
const WORDS = "/api/uploads/brand-1733600000001-cd34e.pdf";

afterEach(() => {
  cleanup();
  config.images = {};
  words.may = true;
  words.on = false;
});

describe("the guide's download link", () => {
  it("draws nothing while the village has set no PDF", () => {
    const { container } = render(<GuideDownloadLink guide="fixes" />);
    expect(container.innerHTML).toBe("");
    config.images = { fixesGuidePdf: "" };
    cleanup();
    const again = render(<GuideDownloadLink guide="fixes" />);
    expect(again.container.innerHTML).toBe("");
  });

  it("is a link to the uploaded PDF that downloads it, named for the guide, with a tooltip, 44 by 44 to press", () => {
    config.images = { fixesGuidePdf: FIXES, editWordsGuidePdf: WORDS };
    render(
      <>
        <GuideDownloadLink guide="fixes" />
        <GuideDownloadLink guide="editWords" />
      </>,
    );
    const fixes = screen.getByLabelText("Download the Fixes & features guide (PDF)");
    expect(fixes.tagName).toBe("A");
    expect(fixes).toHaveAttribute("href", FIXES);
    expect(fixes).toHaveAttribute("download");
    expect(fixes).toHaveAttribute("title", "Download the Fixes & features guide (PDF)");
    expect(fixes.className).toMatch(/\bh-11\b/);
    expect(fixes.className).toMatch(/\bw-11\b/);
    expect(fixes.querySelector("svg[data-guide-download-mark]")).not.toBeNull();
    const edit = screen.getByLabelText("Download the Edit words guide (PDF)");
    expect(edit).toHaveAttribute("href", WORDS);
    expect(edit).toHaveAttribute("download");
  });
});

describe("beside the footer's Fixes & features button", () => {
  it("appears only when that guide is set, and stands next to the button rather than in it", () => {
    render(<FooterFixes />);
    expect(screen.queryByLabelText(/Download the Fixes & features guide/)).toBeNull();
    cleanup();
    config.images = { fixesGuidePdf: FIXES };
    render(<FooterFixes />);
    const link = screen.getByLabelText("Download the Fixes & features guide (PDF)");
    const button = document.querySelector<HTMLButtonElement>("[data-footer-fixes]")!;
    expect(link.closest("button")).toBeNull();
    expect(button.contains(link)).toBe(false);
    expect(link.parentElement).toBe(button.parentElement);
  });

  it("does not show the Edit words guide there", () => {
    config.images = { editWordsGuidePdf: WORDS };
    render(<FooterFixes />);
    expect(screen.queryByLabelText(/Download the/)).toBeNull();
  });
});

describe("beside the Edit words switch in the menus", () => {
  for (const variant of ["menu", "drawer", "sheet"] as const) {
    it(`appears only when that guide is set, outside the switch (${variant})`, () => {
      render(<EditWordsRow variant={variant} />);
      expect(screen.queryByLabelText(/Download the Edit words guide/)).toBeNull();
      cleanup();
      config.images = { editWordsGuidePdf: WORDS };
      render(<EditWordsRow variant={variant} />);
      const link = screen.getByLabelText("Download the Edit words guide (PDF)");
      const row = screen.getByRole("switch", { name: /edit words/i });
      expect(link).toHaveAttribute("href", WORDS);
      expect(link).toHaveAttribute("download");
      expect(row.contains(link)).toBe(false);
      expect(link.closest("button")).toBeNull();
      expect(row.querySelector("svg[data-edit-words-mark]")).not.toBeNull();
    });
  }

  it("draws neither the switch nor its download link for a person who may not edit words", () => {
    words.may = false;
    config.images = { editWordsGuidePdf: WORDS };
    render(<EditWordsRow variant="menu" />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByLabelText(/Download the/)).toBeNull();
  });
});
