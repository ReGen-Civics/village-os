import { describe, it } from "vitest";
import { DECIDE_WORDS, TALK_FIRST_WORDS, TO_CIRCLE_WORDS } from "@shared/openProposalDecide";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { DECIDE_MIRROR, NO_TALKS_MIRROR } from "./decideWords";

const WHY = [["not_set_up"], ["bad_address"], ["no_address"], ["failed"]] as const;

describe("the door's words in the reader's language (lane ES-A)", () => {
  it("draws exactly the shared English, and every entry goes through the catalog", () => {
    expectMirrorMatches(DECIDE_WORDS, DECIDE_MIRROR, {
      heading: [
        ["Ana", ["Treasurer"], true],
        ["", ["Treasurer", " Cook ", "Gardener"], false],
        ["Ana", [], false],
        ["", [], true],
        ["Ana", ["Treasurer", "Cook"], true],
        ["", ["Treasurer"], false],
      ],
      applies: [
        ["Ana", ["Treasurer"]],
        ["", ["Treasurer", "Cook"]],
        ["Ana", []],
        ["", []],
      ],
      fromOutsideMoon: [["3 Nov", "1 Dec"]],
      adoptedEmailed: [[14]],
      adoptedAccountOn: [["Monday 5 January 2037"]],
      inviteStartsOn: [["Monday 5 January 2037"]],
      adoptedNotEmailed: WHY,
      accountNotTold: WHY,
      declinedNotEmailed: WHY,
      reissued: [[14]],
      reissuedNotEmailed: WHY,
      newInvitationAskedNotice: [["Treasurer"]],
      invitationSent: [
        ["on 3 November", true],
        ["today at 11:57", false],
      ],
      seatsFull: [
        [[{ name: "Treasurer", seats: 1, taken: 1 }]],
        [
          [
            { name: "Cook", seats: 0, taken: 0 },
            { name: "Gardener", seats: 2, taken: 2 },
            { name: "Guide", seats: 4, taken: 4 },
          ],
        ],
      ],
      conversationMissing: [["Treasurer"]],
      conversationUnheld: [["Treasurer"]],
      "review.invitedNotEmailed": WHY,
      "review.notInvitedNotEmailed": WHY,
    });
  });

  it("holds the answers to a yes that opens no conversation the same way", () => {
    expectMirrorMatches({ toCircle: TO_CIRCLE_WORDS, talkFirst: TALK_FIRST_WORDS }, NO_TALKS_MIRROR, { "toCircle.notEmailed": WHY, "talkFirst.notEmailed": WHY });
  });
});
