/** The rules of decisions on Hypha that need no chain and no database. */
import { describe, expect, it } from "vitest";
import { SUBJECT_THRESHOLDS, thresholdsForSubject } from "./ballotSubjects";
import {
  HYPHA_TEXT_MAX,
  HYPHA_TITLE_MAX,
  RECORDED_SUBJECTS,
  assistantText,
  bringsDecisionsHome,
  confirmChoiceFrom,
  decisionsHomeFrom,
  newAgreementUrl,
  readProposalInput,
  recordText,
  recordTitle,
  waitsForHypha,
} from "./hyphaDecisions";

describe("where decisions live", () => {
  it("has one truth for Hypha: the voting method, whatever the other dial says", () => {
    for (const stored of ["village", "both", "hypha", ""]) expect(decisionsHomeFrom(stored, "hypha")).toBe("hypha");
    expect(decisionsHomeFrom("both", "custom")).toBe("both");
    // A stored "hypha" cannot claim a vote that is being held here.
    expect(decisionsHomeFrom("hypha", "majority")).toBe("village");
    expect(decisionsHomeFrom("anything", "consent")).toBe("village");
  });

  it("never records a vote that fixes its own method, or one about a person", () => {
    for (const s of RECORDED_SUBJECTS) expect(thresholdsForSubject(s)?.method, s).toBeUndefined();
    const fixed = Object.keys(SUBJECT_THRESHOLDS).filter((s) => SUBJECT_THRESHOLDS[s].method);
    expect(fixed.length).toBeGreaterThan(5);
    for (const s of ["village_launch", "power_return", "power_transfer", "role_seat", "role_unseat", "role_application", "admin_edit", "org_draft", ...fixed]) {
      expect(RECORDED_SUBJECTS, s).not.toContain(s);
    }
  });
});

describe("which changes wait", () => {
  it("follows the choice and the size", () => {
    const dial = ["quests.max_open"];
    expect(["routine", "structural", "constitutional"].map((t) => waitsForHypha("structural", t as never, dial))).toEqual([false, true, true]);
    expect(waitsForHypha("all", "routine", dial)).toBe(true);
    expect(waitsForHypha("none", "constitutional", dial)).toBe(false);
    expect(waitsForHypha("all", "routine", [])).toBe(true);
  });

  it("always lets a village vote its way back, and lets nothing else ride along", () => {
    for (const k of ["hypha.decisions_home", "hypha.decisions_confirm", "governance.default_method", "module:hypha"]) {
      expect(waitsForHypha("all", "constitutional", [k])).toBe(false);
    }
    expect(waitsForHypha("structural", "structural", ["hypha.decisions_home", "governance.unity_pct"])).toBe(true);
  });

  it("reads a choice it does not know as the one that ships", () => {
    expect(confirmChoiceFrom("sometimes")).toBe("structural");
    expect(confirmChoiceFrom("")).toBe("structural");
    expect(confirmChoiceFrom("none")).toBe("none");
  });
});

describe("the vote that brings deciding home", () => {
  const to = (key: string, value: string) => ({ key, to: value });
  it("is the one that moves the voting method off Hypha, alone or with the other dials that say where decisions live", () => {
    for (const m of ["custom", "majority", "consensus", "consent"]) expect(bringsDecisionsHome([to("governance.default_method", m)]), m).toBe(true);
    expect(bringsDecisionsHome([to("governance.default_method", "custom"), to("hypha.decisions_home", "both"), to("hypha.decisions_confirm", "none"), to("module:hypha", "off")])).toBe(true);
  });
  it("carries nothing else with it, and is nothing that leaves deciding on Hypha", () => {
    expect(bringsDecisionsHome([])).toBe(false);
    expect(bringsDecisionsHome([to("governance.default_method", "hypha")])).toBe(false);
    expect(bringsDecisionsHome([{ key: "governance.default_method" }])).toBe(false);
    expect(bringsDecisionsHome([to("hypha.decisions_home", "village")])).toBe(false);
    expect(bringsDecisionsHome([to("module:hypha", "off")])).toBe(false);
    expect(bringsDecisionsHome([to("governance.default_method", "custom"), to("hypha.space_id", "9")])).toBe(false);
    expect(bringsDecisionsHome([to("governance.default_method", "custom"), to("governance.unity_pct", "51")])).toBe(false);
  });
});

describe("the words for Hypha", () => {
  const base = { opening: "We decided this.", title: "A title", url: "https://v.example/d/1", changes: ["Votes: 5 days to 7 days"], code: "VABCDEFG", digest: "d".repeat(64) };

  it("keeps the title inside 50 characters and the code always whole", () => {
    for (const title of ["Short", "x".repeat(50), "  Many   words that go on and on and on well past what Hypha takes  "]) {
      const out = recordTitle(title, "VABCDEFG");
      expect(out.length).toBeLessThanOrEqual(HYPHA_TITLE_MAX);
      expect(out.endsWith(" VABCDEFG")).toBe(true);
    }
  });

  it("keeps the text inside 4000 characters, cutting the reasons first and the digest never", () => {
    const long = recordText({ ...base, why: "because ".repeat(2_000) });
    expect(long.length).toBeLessThanOrEqual(HYPHA_TEXT_MAX);
    expect(long).toContain("Votes: 5 days to 7 days");
    expect(long.endsWith(`SHA-256 of the text the village keeps, with nobody named in it: ${base.digest}`)).toBe(true);
    const many = recordText({ ...base, changes: Array.from({ length: 400 }, (_, i) => `Setting ${i}: 1 to 2`), why: "why" });
    expect(many.length).toBeLessThanOrEqual(HYPHA_TEXT_MAX);
    expect(many.endsWith(base.digest)).toBe(true);
    expect(recordText({ ...base, url: null, changes: [], why: "" })).not.toContain("full decision");
  });

  it("hands an assistant the real tool, the real type and the exact words", () => {
    const out = assistantText({ slug: "our-village", title: "T VABCDEFG", text: 'Say "yes"\nand no' });
    expect(out).toContain("hypha_create_proposal_draft");
    expect(JSON.parse(out.slice(out.indexOf("{")))).toEqual({
      spaceSlug: "our-village", proposalType: "collective-agreement", fields: { title: "T VABCDEFG", description: 'Say "yes"\nand no' },
    });
  });
});

describe("Hypha's addresses", () => {
  it("builds the page for a new agreement from whatever page of the space was pasted", () => {
    const want = "https://app.hypha.earth/en/dho/our-village/agreements/create";
    for (const from of ["https://app.hypha.earth/en/dho/our-village", "https://app.hypha.earth/en/dho/our-village/", "https://app.hypha.earth/dho/our-village/treasury?x=1"]) {
      expect(newAgreementUrl(from)).toBe(want);
    }
    expect(newAgreementUrl("https://app.hypha.earth/es/dho/our-village/agreements")).toBe("https://app.hypha.earth/es/dho/our-village/agreements/create");
  });

  it("offers no button for an address Hypha has no page at", () => {
    for (const bad of ["", "our-village", "https://app.hypha.earth/our-village", "http://app.hypha.earth/en/dho/x", "javascript:alert(1)"]) {
      expect(newAgreementUrl(bad), bad).toBeNull();
    }
  });

  it("reads a number where there is one, and keeps a real address as a link with none", () => {
    expect(readProposalInput(" #41 ")).toEqual({ number: "41", url: null });
    const real = "https://app.hypha.earth/en/dho/2027/agreements/proposal/new-season-1a2b3c4d";
    expect(readProposalInput(real)).toEqual({ number: null, url: real });
    expect(readProposalInput("http://app.hypha.earth/proposal/41")).toEqual({ number: null, url: null });
    for (const none of ["", "0", "41a", "-3", "1e3"]) expect(readProposalInput(none).number, none).toBeNull();
  });
});
