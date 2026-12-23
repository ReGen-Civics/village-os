// @vitest-environment jsdom
/**
 * THE APPLICANT'S EDITS ON THE WALKTHROUGH (the lead, 8 Dec 2026: "any edits are noted"): the reader is told once, near
 * the top, which answers changed since they last read it, and the record lists every save newest first with what
 * each answer said before. Nothing shows when nothing changed.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import ProposalEdits, { ChangedSinceRead } from "./ProposalEdits";
import type { ProposalEdit } from "@shared/proposalEdits";

i18n.load("en", {});
i18n.activate("en");
afterEach(cleanup);

const wrap = (node: React.ReactNode) => render(<I18nProvider i18n={i18n}>{node}</I18nProvider>);

describe("changed since you last read it", () => {
  it("names each changed answer in words", () => {
    wrap(<ChangedSinceRead keys={["why", "files"]} />);
    const box = document.querySelector("[data-walk-changed-since]");
    expect(box?.textContent).toContain("Changed since you last read it");
    expect(box?.textContent).toContain("Why them, Files");
  });

  it("says nothing when nothing changed", () => {
    wrap(<ChangedSinceRead keys={[]} />);
    expect(document.querySelector("[data-walk-changed-since]")).toBeNull();
  });
});

describe("the record of edits", () => {
  const edits: ProposalEdit[] = [
    { at: "2026-12-01T10:00:00.000Z", keys: ["why"], before: { why: "My first why." } },
    {
      at: "2026-12-05T10:00:00.000Z",
      keys: ["files", "voice", "aim"],
      before: { files: [{ name: "plan.pdf" }], voice: { voiceNote: true }, aim: { long: true } },
    },
  ];

  it("lists every save newest first, with what each answer said before", () => {
    wrap(<ProposalEdits edits={edits} />);
    const items = Array.from(document.querySelectorAll("[data-proposal-edit]"));
    expect(items.map((li) => li.getAttribute("data-proposal-edit"))).toEqual(["2026-12-05T10:00:00.000Z", "2026-12-01T10:00:00.000Z"]);
    expect(items[0].textContent).toContain("Files, Voice note, Their aim in the role");
    expect(items[0].textContent).toContain("plan.pdf");
    expect(items[0].textContent).toContain("A voice note, since replaced or taken off");
    expect(items[0].textContent).toContain("Too long to keep here");
    expect(items[1].textContent).toContain("My first why.");
  });

  it("adds the time when two saves share a day, on the same UTC clock as the versions", () => {
    wrap(<ProposalEdits edits={[{ at: "2026-12-08T09:05:00.000Z", keys: ["why"], before: {} }, { at: "2026-12-08T17:40:00.000Z", keys: ["aim"], before: {} }]} />);
    const labels = Array.from(document.querySelectorAll("[data-proposal-edit] p:first-child")).map((p) => p.textContent ?? "");
    expect(labels[0]).toMatch(/5:40\sPM UTC/);
    expect(labels[1]).toMatch(/9:05\sAM UTC/);
  });

  it("says \"you\" to the applicant reading their own record, and keeps the third person for the people reviewing it", () => {
    const mine: ProposalEdit[] = [{ at: "2026-12-14T10:00:00.000Z", keys: ["roles", "card", "photo", "files"], before: { roles: [{ note: "Two mornings a week." }] } }];
    wrap(<ProposalEdits edits={mine} own />);
    const own = document.querySelector("[data-proposal-edit]")?.textContent ?? "";
    expect(own).toContain("What you bring to each role, Your role card, Your photo, Files");
    expect(own).toContain("What you bring to each role, before:");
    expect(own).not.toMatch(/Their |they bring/);
    cleanup();
    wrap(<ProposalEdits edits={mine} />);
    const theirs = document.querySelector("[data-proposal-edit]")?.textContent ?? "";
    expect(theirs).toContain("What they bring to each role, Their role card, Their photo, Files");
    expect(theirs).not.toMatch(/Your |you bring/);
  });

  it("draws nothing with no edits", () => {
    wrap(<ProposalEdits edits={[]} />);
    expect(document.querySelector("[data-walk-proposal-edits]")).toBeNull();
  });
});
