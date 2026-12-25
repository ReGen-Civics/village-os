import { describe, expect, it } from "vitest";
import { savedFileName } from "./savedFileName";

describe("savedFileName: a file somebody sent, saved under a name that says what it is", () => {
  it.each([
    // The sender's own name, when it ends as the file we kept does.
    ["proposal-1-ab.pdf", "Business plan.pdf", "Business plan.pdf"],
    ["proposal-1-ab.pdf", " Business plan.PDF ", "Business plan.PDF"],
    // Any other ending is only words: the real one follows it.
    ["proposal-1-ab.txt", "plan.html", "plan.html.txt"],
    ["proposal-1-ab.txt", "plan.bat", "plan.bat.txt"],
    ["proposal-1-ab.txt", "plan", "plan.txt"],
    // No name of theirs: the name it is kept under.
    ["proposal-1-ab.jpg", "", "proposal-1-ab.jpg"],
    ["proposal-1-ab.jpg", undefined, "proposal-1-ab.jpg"],
  ])("%s, sent as %s, is saved as %s", (kept, sent, name) => {
    expect(savedFileName(kept, sent)).toBe(name);
  });
});
