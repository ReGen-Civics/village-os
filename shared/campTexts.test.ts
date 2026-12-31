import { describe, expect, it } from "vitest";
import { EMPTY_DESK_WORDS, EMPTY_WORDS, type CampAnswer, type CampBlock } from "./camp";
import { campTexts, otherLanguageLeft, readTextChanges, TEXTS_AT_ONCE } from "./campTexts";

const block = (id: string, day: string, start: number, title: string): CampBlock => ({ id, day, start, end: start + 60, title, titleEs: "", text: "", textEs: "", place: "", kind: "meal", offerId: null });
const answer = (id: string, text: string, shown = true): CampAnswer => ({ id, text, textEs: "", answer: `${text} yes`, answerEs: "", shown, sort: 1 });
const camp = {
  title: "Fireside Camp",
  words: { ...EMPTY_WORDS, about: "Five days.", contact: "Nia +000 0000 0000" },
  desk: { ...EMPTY_DESK_WORDS, message: "Hi {name},\n\nCome: {link}", notice: "SECRET NOTICE", stepDecide: "The hosts", replyTo: "hosts@example.test", leads: ["Nia"] },
  days: ["2027-01-25", "2027-01-26"],
  plan: [{ day: "2027-01-25", text: "Arrive.", textEs: "" }],
  blocks: [block("a", "2027-01-26", 480, "Breakfast"), block("b", "2027-01-26", 750, "Lunch"), block("c", "2027-01-26", 750, "Another at the same time")],
  answers: [answer("q", "Is there food?"), answer("r", "What does it cost us?", false), answer("s", "Twice?"), answer("t", "Twice?")],
};
const texts = campTexts(camp);
const at = (where: string) => texts.find((x) => x.where === where);
const read = (changes: unknown) => readTextChanges(changes, texts);

describe("the camp's words, one by one (the lead, 31 Dec 2026)", () => {
  it("names what guests read and the invitation, and nothing else", () => {
    for (const where of ["title", "page.about", "page.expectEs", "invitation.message", "day 2027-01-25.text", "time 2027-01-26 8:00.title", "answer Is there food?.answer"]) expect(at(where), where).toBeTruthy();
    const all = JSON.stringify(texts.map((x) => [x.where, x.value]));
    expect(all).not.toMatch(/SECRET|hosts@|\+000|cost us|Nia|stepDecide|contact|replyTo|leads|start|end"/);
  });

  it("is a closed list: every field left out is named here, and a new one is out until somebody opens it", () => {
    const out = (group: string, base: object) => Object.keys(base).filter((k) => !at(`${group}.${k}`)).sort();
    expect(out("page", EMPTY_WORDS)).toEqual(["contact", "place"]);
    expect(out("invitation", EMPTY_DESK_WORDS)).toEqual(["leads", "notice", "replyTo", "stepDecide", "stepInvite", "stepReply", "stepVote"]);
    expect(out("time 2027-01-26 8:00", camp.blocks[0]!)).toEqual(["day", "end", "id", "kind", "offerId", "place", "start"]);
    expect(out("answer Is there food?", camp.answers[0]!)).toEqual(["id", "shown", "sort", "text"]);
    expect(out("day 2027-01-25", camp.plan[0]!)).toEqual(["day"]);
  });

  it("names the other language's text when it holds words and was left as it was", () => {
    const both = campTexts({ ...camp, words: { ...camp.words, aboutEs: "Cinco días." } });
    expect(otherLanguageLeft([{ where: "page.about" }], both)).toEqual(["page.aboutEs"]);
    expect(otherLanguageLeft([{ where: "page.aboutEs" }], both)).toEqual(["page.about"]);
    expect(otherLanguageLeft([{ where: "page.about" }, { where: "page.aboutEs" }], both)).toEqual([]);
    expect(otherLanguageLeft([{ where: "page.about" }, { where: "title" }, { where: "invitation.message" }], texts), "nothing stands in the other language").toEqual([]);
  });

  it("gives no name to two times or two questions that share one", () => {
    expect(texts.filter((x) => /12:30|Twice/.test(x.where))).toEqual([]);
  });

  it("takes a change only from what stands there, whole or not at all", () => {
    const good = { where: "page.about", was: "Five days.", now: "Hello, beautiful humans!" };
    expect(read([good])).toEqual({ ok: true, changes: [{ where: "page.about", home: { in: "words", key: "about" }, now: "Hello, beautiful humans!" }] });
    expect(read([{ where: "page.about", was: "  Five days. \r\n", now: "x" }]).ok, "white space is no difference").toBe(true);
    const no = (changes: unknown, code: string) => expect(read(changes), JSON.stringify(changes)?.slice(0, 80)).toMatchObject({ ok: false, refusal: { code } });
    no([good, { where: "invitation.message", was: "Something older", now: "New" }], "moved");
    no([{ where: "page.about", now: "x" }], "moved");
    no([{ ...good, now: "   " }], "empty");
    no([{ ...good, now: 7 }], "empty");
    no([{ ...good, now: "x".repeat(6001) }], "long");
    no([good, good], "unknown");
    no([{ ...good, shown: true }], "unknown");
    for (const where of ["page.contact", "invitation.replyTo", "desk.notice", "answer What does it cost us?.answer", "time 2027-01-26 8:00.start", "__proto__", ""]) no([{ where, was: "", now: "x" }], "unknown");
    for (const odd of [undefined, null, {}, [], "x", Array.from({ length: TEXTS_AT_ONCE + 1 }, () => good)]) no(odd, "none");
  });

  it("fills a text that is empty now, and holds a one-line text to one line", () => {
    expect(read([{ where: "page.expect", was: "", now: "Two meals a day.\n\n\n\nTravel is yours." }])).toMatchObject({ ok: true, changes: [{ now: "Two meals a day.\n\nTravel is yours." }] });
    expect(read([{ where: "time 2027-01-26 8:00.title", was: "Breakfast", now: "Fruit\nand coffee" }])).toMatchObject({ ok: true, changes: [{ now: "Fruit and coffee" }] });
  });
});
