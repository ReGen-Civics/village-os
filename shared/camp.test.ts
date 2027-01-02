import { describe, expect, it } from "vitest";
import { EMPTY_RSVP, EMPTY_WORDS, LIMITS, OPEN_LINK, bestRuns, blockRefusal, cameByLink, clashes, cleanAddress, cleanRsvp, daysOf, fillMessage, inStep, isDay, mergeWords, EMPTY_DESK_WORDS, minutesOf, nextStep, owedKindly, perDay, readImport, runsOf, totalsOf, readCampFile, type CampBlock, type CampPerson } from "./camp";

const DAYS = daysOf("2027-01-25", "2027-01-29");
const [MON, TUE, WED, THU, FRI] = DAYS;

const person = (p: Partial<CampPerson> = {}): CampPerson => ({
  id: "cp-1", name: "Ana Rivers", greet: "", role: "Water", note: "", group: "first", sort: 1, seats: 1, decision: "", decidedBy: null, decidedAt: null, proposal: "", lead: "",
  invited: false, invitedBy: null, invitedAt: null, emailed: false, emailedBy: null, emailedAt: null, emailUnsure: false, kind: false, kindBy: null, kindAt: null, reply: "", days: [], invitedDays: [], hasEmail: false, emailAddedAt: null, openedAt: null, ...p,
});

describe("the camp's days", () => {
  it("are civil dates, from the first to the last", () => {
    expect(DAYS).toEqual(["2027-01-25", "2027-01-26", "2027-01-27", "2027-01-28", "2027-01-29"]);
    expect(daysOf("2027-01-31", "2027-02-01")).toEqual(["2027-01-31", "2027-02-01"]);
    expect(daysOf("2027-01-29", "2027-01-25")).toEqual([]);
    expect(isDay("2027-02-30")).toBe(false);
  });

  it("find the three running that most people can make, counting everybody a yes brings", () => {
    const coming = [{ days: DAYS, seats: 3 }, { days: [TUE, WED, THU], seats: 1 }, { days: [MON, TUE], seats: 1 }];
    const runs = runsOf(DAYS, coming);
    expect(runs.map((r) => [r.from, r.count])).toEqual([[MON, 3], [TUE, 4], [WED, 3]]);
    expect(bestRuns(runs).map((r) => r.from)).toEqual([TUE]);
    expect(perDay(DAYS, coming)).toEqual({ [MON]: 4, [TUE]: 5, [WED]: 4, [THU]: 4, [FRI]: 3 });
  });

  it("name no best while nobody has answered or every run stands level", () => {
    expect(bestRuns(runsOf(DAYS, []))).toEqual([]);
    expect(bestRuns(runsOf(DAYS, [{ days: DAYS, seats: 2 }]))).toEqual([]);
  });

  it("draw a camp shorter than the core as one run", () => {
    expect(runsOf(DAYS.slice(0, 2), [{ days: DAYS, seats: 1 }])).toEqual([{ from: MON, days: [MON, TUE], count: 1 }]);
  });
});

describe("a guest's answer", () => {
  it("is a yes as soon as a day is named, and a no names none", () => {
    expect(cleanRsvp({ days: [WED, TUE, "2027-03-01"] }, DAYS)).toMatchObject({ reply: "coming", days: [TUE, WED] });
    expect(cleanRsvp({ reply: "cant", days: [TUE] }, DAYS)).toMatchObject({ reply: "cant", days: [] });
  });

  it("keeps what this save did not mention, and only the days they are asked for", () => {
    const before = { ...EMPTY_RSVP, reply: "coming" as const, days: DAYS, food: "No nuts" };
    expect(cleanRsvp({ sleeping: "own_tent" }, [THU], before)).toMatchObject({ reply: "coming", days: [THU], food: "No nuts", sleeping: "own_tent" });
    expect(cleanRsvp({ sleeping: "palace", rideSeats: 9000 }, DAYS)).toMatchObject({ sleeping: "", rideSeats: 20 });
  });

  it("takes a few hours as one more line for the hosts, and never as a day or a yes", () => {
    const first = cleanRsvp({ moreForHosts: "  Friday,\n 9 to 12 " }, DAYS);
    expect(first).toEqual({ ...EMPTY_RSVP, forHosts: "Friday, 9 to 12" });
    const said = { ...EMPTY_RSVP, forHosts: "I snore.\n\nLoudly.", food: "No nuts" };
    expect(cleanRsvp({ moreForHosts: "Friday" }, DAYS, said)).toEqual({ ...said, forHosts: "I snore.\n\nLoudly.\nFriday" });
    for (const odd of [undefined, null, "  ", 7, {}]) expect(cleanRsvp({ moreForHosts: odd }, DAYS, said)).toEqual(said);
    expect(cleanRsvp({ moreForHosts: "x".repeat(5000) }, DAYS, said).forHosts.length).toBeLessThanOrEqual(LIMITS.text);
    expect(cleanRsvp({ moreForHosts: "Friday" }, DAYS, { ...EMPTY_RSVP, reply: "cant" }).reply).toBe("cant");
  });
});

describe("the desk", () => {
  it("counts a place for the core team and for a yes, and nobody who is held back or cannot come", () => {
    const t = totalsOf([person({ group: "core" }), person({ decision: "invite", seats: 3 }), person({ decision: "wait" }), person({ decision: "invite", reply: "cant" }), person(), person({ group: "core", reply: "coming" })]);
    expect(t).toEqual({ total: 5, coming: 1, waiting: 0, toInvite: 4, daysOpen: 1 });
  });

  it("says the one next thing for each person", () => {
    expect(nextStep(person())).toBe("decide");
    expect(nextStep(person({ decision: "invite" }))).toBe("invite");
    expect(nextStep(person({ decision: "invite", invited: true }))).toBe("email_next");
    expect(nextStep(person({ decision: "invite", emailed: true }))).toBe("personal_next");
    expect(nextStep(person({ decision: "invite", invited: true, emailed: true }))).toBe("waiting");
    expect(nextStep(person({ invited: true }))).toBe("undecided_sent");
    expect(nextStep(person({ decision: "wait", emailed: true }))).toBe("later_owed");
    for (const heard of [{ invited: true }, { emailed: true }, { emailUnsure: true }, { openedAt: "2027-01-02T00:00:00Z" }, { reply: "coming" as const, days: [] }]) expect(owedKindly(person({ decision: "no", ...heard }))).toBe(true);
    // Nobody is told no to something they never heard of.
    expect([nextStep(person({ decision: "wait" })), nextStep(person({ decision: "no" })), inStep("kind", person({ decision: "no" }), "")]).toEqual(["later_done", "no_done", false]);
    expect(nextStep(person({ decision: "no", kind: true }))).toBe("no_done");
    expect(nextStep(person({ decision: "invite", reply: "coming" }))).toBe("coming_open");
  });

  it("waits on the days of somebody who came by the open link, and asks nobody to invite them", () => {
    const p = person({ group: "suggested", decision: "invite", invited: true, invitedBy: OPEN_LINK });
    expect([cameByLink(p), cameByLink(person({ invitedBy: "u-host" }))]).toEqual([true, false]);
    expect(nextStep(p)).toBe("waiting");
    expect([inStep("invite", p, ""), inStep("reply", p, ""), inStep("vote", p, ""), inStep("decide", p, "")]).toEqual([false, true, false, false]);
    expect(totalsOf([p])).toMatchObject({ waiting: 1, toInvite: 0, coming: 0 });
  });

  it("puts a person in the steps that wait on them", () => {
    expect(inStep("vote", person(), "")).toBe(true);
    expect(inStep("vote", person(), "out")).toBe(false);
    expect(inStep("vote", person({ group: "core" }), "")).toBe(false);
    expect(inStep("invite", person({ decision: "invite", invited: true }), "")).toBe(true);
    expect(inStep("invite", person({ decision: "invite", invited: true, emailed: true }), "")).toBe(false);
    expect(inStep("reply", person({ decision: "invite", emailed: true }), "")).toBe(true);
    expect(inStep("kind", person({ decision: "no", invited: true }), "")).toBe(true);
  });

  it("fills an invitation, and leaves the role line out when there is none to explore", () => {
    const t = "Hi {name},\n\nThe role: {role}.\n\n{from} says come: {link}";
    expect(fillMessage(t, person({ lead: "Jo" }), "https://x.test/camp?k=1", "The village")).toBe("Hi Ana,\n\nThe role: Water.\n\nJo says come: https://x.test/camp?k=1");
    expect(fillMessage(t, person({ proposal: "na", greet: "Anita" }), "L", "The village")).toBe("Hi Anita,\n\nThe village says come: L");
  });

  it("writes a name that looks like a mark as it stands", () => {
    expect(fillMessage("Hi {name}: {link}", person({ greet: "{link}{role}" }), "L", "V")).toBe("Hi {link}{role}: L");
  });

  it("takes only the words it knows", () => {
    const w = mergeWords(EMPTY_DESK_WORDS, { subject: "  Come\n along ", leads: ["Jo", "Jo", "", 4], secret: "x" });
    expect(w.subject).toBe("Come along");
    expect(w.leads).toEqual(["Jo"]);
    expect(w).not.toHaveProperty("secret");
    // The open link's secret stands beside these words in the camp's row, so no form and no file may carry one in.
    for (const words of [EMPTY_DESK_WORDS, EMPTY_WORDS]) expect(mergeWords(words, { join: "x", openLink: "x" })).toEqual(words);
    expect(JSON.stringify(readCampFile(JSON.stringify({ join: "SECRET", openLink: "SECRET", desk: { join: "SECRET" }, words: { join: "SECRET" } }), DAYS))).not.toContain("SECRET");
  });
});

describe("the schedule", () => {
  const block = (p: Partial<CampBlock>): CampBlock => ({ id: "a", day: MON, start: 540, end: 600, title: "Walk", titleEs: "", text: "", textEs: "", place: "", kind: "held", offerId: null, ...p });
  it("refuses a day the camp does not have, a time that ends before it starts, and a block with no name", () => {
    expect(blockRefusal(block({ day: "2027-02-01" }), DAYS)).toBe("day");
    expect(blockRefusal(block({ end: 540 }), DAYS)).toBe("time");
    expect(blockRefusal(block({ title: " " }), DAYS)).toBe("title");
    expect(blockRefusal(block({}), DAYS)).toBeNull();
  });
  it("sees two things in one place at one time, and nothing wrong with two places", () => {
    expect(clashes([block({ id: "a", place: "Rancho" }), block({ id: "b", place: "rancho", start: 570, end: 630 }), block({ id: "c", place: "Cafe", start: 570, end: 630 })])).toEqual([["a", "b"]]);
    expect(clashes([block({ id: "a", place: "Rancho" }), block({ id: "b", place: "Rancho", start: 600, end: 630 })])).toEqual([]);
  });
  it("reads a time field", () => {
    expect(minutesOf("09:30")).toBe(570);
    expect(minutesOf("24:00")).toBe(1440);
    expect(minutesOf("24:01")).toBeNull();
    expect(minutesOf("9.30")).toBeNull();
  });
});

describe("bringing a list in", () => {
  it("reads one person a line, in either order, and drops a line with no name", () => {
    const rows = readImport("Ana Rivers, ANA@Example.test\nben@example.test\tBen\n\nonly@example.test", DAYS);
    expect(rows.map((r) => [r.name, r.email])).toEqual([["Ana Rivers", "ana@example.test"], ["Ben", "ben@example.test"]]);
  });
  it("reads a JSON list with what the desk already knows", () => {
    const [r] = readImport(JSON.stringify({ people: [{ name: "Ana", decision: "invite", group: "core", seats: 3, days: [TUE, "x"], reply: "coming", invited: true, hidden: 1 }] }), DAYS);
    expect(r).toMatchObject({ name: "Ana", decision: "invite", group: "core", seats: 3, days: [TUE], reply: "coming", invited: true, email: "" });
    expect(readImport("[broken", DAYS)).toEqual([]);
  });
  it("reads a camp file, and leaves out what the schedule could not hold", () => {
    const f = readCampFile(JSON.stringify({ words: { purpose: "To meet", secret: "x", host: "" }, desk: { leads: ["Jo"] }, plan: [{ day: TUE, text: "Work" }, { day: "2030-01-01", text: "No" }], answers: [{ text: "Wifi?", answer: "Yes", shown: true }, { answer: "no question" }], blocks: [{ day: TUE, start: "9:00", end: 600, title: "Walk" }, { day: TUE, start: "10:00", end: "9:00", title: "Backwards" }] }), DAYS)!;
    expect(f.words).toEqual({ purpose: "To meet" });
    expect(f.desk).toEqual({ leads: ["Jo"] });
    expect(f.plan.map((p) => p.day)).toEqual([TUE]);
    expect(f.answers).toEqual([{ text: "Wifi?", textEs: "", answer: "Yes", answerEs: "", shown: true }]);
    expect(f.blocks.map((b) => [b.title, b.start, b.end, b.kind])).toEqual([["Walk", 540, 600, "held"]]);
    expect(readCampFile("Ana, ana@example.test", DAYS)).toBeNull();
    expect(readCampFile("{broken", DAYS)).toBeNull();
  });
  it("keeps only an address worth writing to", () => {
    expect(cleanAddress(" Ana@Example.test ")).toBe("ana@example.test");
    expect(cleanAddress("ana@example")).toBe("");
    expect(cleanAddress("a b@example.test")).toBe("");
  });
});
