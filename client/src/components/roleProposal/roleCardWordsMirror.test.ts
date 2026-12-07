import { describe, it } from "vitest";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { RC_WORDS } from "./roleCardWords";
import { RC_MIRROR } from "./roleCardWordsMirror";

describe("the role card panels' words in the reader's language", () => {
  it("draws exactly RC_WORDS's English, and every entry goes through the catalog", () => {
    expectMirrorMatches(RC_WORDS, RC_MIRROR, {
      keepsNothing: [["Maia"]],
      fallback: [["Maia"]],
      guideReads: [["Sera"]],
      notRead: [["Aim, Goals"]],
      keep: [["Kitchen keeper: Commitment"]],
    });
  });
});
