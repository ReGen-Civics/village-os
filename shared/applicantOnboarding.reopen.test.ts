/** A shortlist "no" reopened (the lead, 30 Nov 2026): the latest of the shortlist's answers and its reopenings decides. PURE. */
import { describe, expect, it } from "vitest";
import { mayBookOf, shortlistOf, shortlistRoundOf } from "./applicantOnboarding";

const yes = { kind: "shortlist", detail: { answer: "yes" } };
const no = { kind: "shortlist", detail: { answer: "no" } };
const reopened = { kind: "reopened" };

describe("shortlistOf, with reopenings", () => {
  it("a reopening clears a no, and the next answer stands", () => {
    expect(shortlistOf([no])).toBe("no");
    expect(shortlistOf([no, reopened])).toBeNull();
    expect(shortlistOf([no, reopened, yes])).toBe("yes");
    expect(shortlistOf([no, reopened, no, reopened, yes])).toBe("yes");
    expect(shortlistRoundOf([no, reopened, no, reopened])).toBe(2);
  });

  it("booking follows the answer that stands", () => {
    const confirmed = { kind: "confirmed", detail: {} };
    expect(mayBookOf([confirmed, no])).toBe(false);
    expect(mayBookOf([confirmed, no, reopened])).toBe(false);
    expect(mayBookOf([confirmed, no, reopened, yes])).toBe(true);
  });
});
