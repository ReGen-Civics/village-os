/**
 * WHAT THE TRACK SAYS, in both languages (23 Dec 2026). The English of each sentence is held by applicantOnboarding.test.ts,
 * where the line is chosen; this holds that the Spanish is chosen by the same facts, says every name, and speaks as usted.
 */
import { describe, expect, it } from "vitest";
import { memberTrackOf, ONBOARDING_WORDS, PLACING_POWER_WORDS, TALK_TURNS, trackOf, type TrackFacts, type TrackRoles } from "./applicantOnboarding";
import { TRACK_SAYS } from "./trackSays";

const base: TrackFacts = {
  decided: null, reviewStage: null, firstReplied: true, shortlist: null, refsAsked: false, refsGiven: false, references: [],
  interviews: [{ state: "open", final: false, role: "Kitchen Steward" }, { state: "waiting", final: true, role: "Source Steward" }],
  sentToCircle: false, finalExpected: true, jumpedTo: null,
};
const roles: TrackRoles = { welcome: "Welcome Steward", followup: "People Steward", finalCall: "Source Steward", anchorCircle: "Anchor Circle", placing: "Operations" };
const wrote = [{ state: "scored", final: false, role: "Kitchen Steward" }];
const refs = { shortlist: "yes" as const, refsAsked: true, refsGiven: true };

/** One case for every place `trackOf` can stand, so no sentence is left out of the comparison. */
const CASES: Array<[string, Partial<TrackFacts>, Partial<TrackRoles>?]> = [
  ["accepted", { decided: "adopted" }],
  ["declined", { decided: "declined" }],
  ["our review", { reviewStage: "review" }],
  ["our review, before it opens", { reviewStage: "review", opensAt: 1 }],
  ["a first reply", { firstReplied: false }],
  ["not shortlisted", { shortlist: "no" }],
  ["shortlist, invited", { reviewStage: "invited", interviews: [] }],
  ["shortlist, the older path", {}],
  ...TALK_TURNS.map((turn): [string, Partial<TrackFacts>] => [`the first conversation, ${turn}`, { shortlist: "yes", interviews: [{ ...base.interviews[0], turn }] }]),
  ["the first conversation, no turn known", { shortlist: "yes" }],
  ["ask for references", { shortlist: "yes", interviews: wrote }],
  ["references being given", { shortlist: "yes", refsAsked: true, interviews: wrote }],
  ["following up", { ...refs, references: [{ followedUp: false }], interviews: wrote }],
  ["references, and a talk to give times for", { shortlist: "yes", refsAsked: true, interviews: [...wrote, { state: "open", final: false, role: "Kitchen Steward", turn: "writes" }] }],
  ["following up beside a talk they book", { ...refs, references: [{ followedUp: false }], interviews: [...wrote, { state: "open", final: false, role: "Kitchen Steward", turn: "books" }] }],
  ["moved on, done offline", { jumpedTo: "agreement" }],
  ["ready for the final one", { ...refs, references: [{ followedUp: true }], interviews: wrote }],
  ["ready, and no role for it", { ...refs, references: [{ followedUp: true }], interviews: wrote }, { finalCall: null }],
  ["the final one", { ...refs, references: [{ followedUp: true }], interviews: [...wrote, { state: "open", final: true, role: "Source Steward" }] }],
  ["the final one written up", { ...refs, references: [{ followedUp: true }], interviews: [...wrote, { state: "scored", final: true, role: "Source Steward" }] }],
  ...(["open", "consented", "objected", "lapsed", "no-other-holders"] as const).map((round): [string, Partial<TrackFacts>] => [`with the circle, ${round}`, { ...refs, sentToCircle: true, interviews: [...wrote, { state: "scored", final: true }], references: [{ followedUp: true }], round }]),
  ["our counter-offer", { ...refs, sentToCircle: true, interviews: [...wrote, { state: "scored", final: true }], references: [{ followedUp: true }], offerWaits: true }],
];
/** Words only "tú" takes, and English a sentence must not keep. */
const NOT_THIS = /(?<!\p{L})(tú|tus?|te|ti|contigo|puedes|tienes|escribe |envía la|lee la|the|applicant|proposal|conversation|references)(?!\p{L})/iu;

describe("what the track says", () => {
  it.each(CASES)("in Spanish: %s", (_what, facts, other) => {
    const en = trackOf({ ...base, ...facts }, { ...roles, ...other });
    const es = trackOf({ ...base, ...facts }, { ...roles, ...other }, "es");
    // The same act, for the same people: only the words are another language's.
    expect({ ...es, who: "", next: "" }).toEqual({ ...en, who: "", next: "" });
    expect(es.next).not.toBe(en.next);
    // Every name the English says, the Spanish says.
    for (const name of Object.values(roles).concat("Kitchen Steward")) if (name && en.next.includes(name)) expect(es.next, name).toContain(name);
    expect(`${es.who} ${es.next}`.replace(/Kitchen Steward|Source Steward|Welcome Steward|People Steward|Anchor Circle/g, "")).not.toMatch(NOT_THIS);
    expect(es.next).not.toMatch(/ a el |undefined|null/);
    // One name for the thing on the page: "propuesta".
    expect(es.next).not.toMatch(/solicitud(?!\p{L})|postulaci/iu);
  });

  it("a member's first role, too", () => {
    const at = (over: object) => [memberTrackOf({ decided: null, refsAsked: false, refsGiven: false, references: [], ...over }), memberTrackOf({ decided: null, refsAsked: false, refsGiven: false, references: [], ...over }, null, "es")];
    for (const over of [{}, { refsAsked: true }, { refsGiven: true, references: [{ followedUp: false }] }, { refsGiven: true, references: [{ followedUp: true }] }, { decided: "adopted" as const }]) {
      const [en, es] = at(over);
      expect({ ...es, who: "", next: "" }).toEqual({ ...en, who: "", next: "" });
      expect([es.who, es.next]).not.toEqual([en.who, en.next]);
      expect(`${es.who} ${es.next}`).not.toMatch(NOT_THIS);
    }
  });

  it("the two lines other pages keep a copy of are the table's own", () => {
    expect([PLACING_POWER_WORDS, ONBOARDING_WORDS.finalNoRole]).toEqual([TRACK_SAYS.en.placers, TRACK_SAYS.en.finalNoRole]);
  });
});
