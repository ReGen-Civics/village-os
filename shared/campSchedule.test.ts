import { describe, expect, it } from "vitest";
import type { CampBlock } from "./camp";
import { campSchedule, readSchedule, timeName, TIMES_AT_ONCE, type CampTime, type StandingTime } from "./campSchedule";

const [MON, TUE] = ["2027-01-25", "2027-01-26"];
const DAYS = [MON, TUE];
const block = (id: string, day: string, start: number, title: string, more: Partial<CampBlock> = {}): CampBlock => ({ id, day, start, end: start + 60, title, titleEs: "", text: "", textEs: "", place: "", kind: "held", offerId: null, ...more });
const BLOCKS = [
  block("lunch", TUE, 750, "Lunch", { kind: "meal", place: "Gate code 4711", text: "Beans.", textEs: "Frijoles." }),
  block("walk", MON, 450, "Land walk"),
  block("song", TUE, 900, "Open time", { kind: "open", offerId: "co-1" }),
  block("old", "2027-02-20", 480, "Another month"),
];
const time = (day: string, start: string, end: string, title: string, more: Partial<CampTime> = {}): CampTime => ({ day, start, end, kind: "held", title, titleEs: "", text: "", textEs: "", ...more });
/** Another mark for another place, as the server's keyed one is (`placeMark`, server/lib/camp.ts). */
const markOf = (b: CampBlock): string => `m${[...b.place].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7)}`;
/** What an agent sends back as `was`: the list as read. A new week says each time without the two things it can't set. */
const STOOD = campSchedule(BLOCKS, DAYS, markOf);
const bare = (all: readonly StandingTime[]): CampTime[] => all.map(({ hasOffer: _o, placeMark: _p, ...t }) => t);
const WAS = bare(STOOD);
const [WALK, LUNCH, SONG] = WAS as [CampTime, CampTime, CampTime];
const read = (now: unknown, was: unknown = STOOD, hung: string[] = [], blocks = BLOCKS) => readSchedule({ was, now }, blocks, DAYS, new Set(hung), markOf);
const no = (r: ReturnType<typeof read>, code: string, when?: string) => expect(r).toMatchObject({ ok: false, refusal: { code, ...(when === undefined ? {} : { when }) } });

describe("the camp's week as one list (the lead, 31 Dec 2026)", () => {
  it("lists what guests read of each time, in order, with no place, no id and nothing of a guest's", () => {
    expect(STOOD).toEqual([
      { day: MON, start: "07:30", end: "08:30", kind: "held", title: "Land walk", titleEs: "", text: "", textEs: "", hasOffer: false, placeMark: "" },
      { day: TUE, start: "12:30", end: "13:30", kind: "meal", title: "Lunch", titleEs: "", text: "Beans.", textEs: "Frijoles.", hasOffer: false, placeMark: expect.stringMatching(/^m\d+$/) },
      { day: TUE, start: "15:00", end: "16:00", kind: "open", title: "Open time", titleEs: "", text: "", textEs: "", hasOffer: true, placeMark: "" },
    ]);
    expect(JSON.stringify(STOOD)).not.toMatch(/4711|co-1|"id"|Another month/);
  });

  it("keeps a time that stays on its day, its start and its title, makes the others new, and drops what is left over", () => {
    const longer = { ...LUNCH, end: "14:00", text: "Beans and rice." };
    const r = read([SONG, longer, time(MON, "8:00", "9:00", "Land walk"), time(TUE, "7:30", "8:30", " Morning \n movement ", { kind: "open", titleEs: "Movimiento" })]);
    expect(r.ok && r.plan.kept).toBe(1);
    expect(r.ok && r.plan.save.map((x) => [x.before?.id ?? null, x.time.day, x.time.start, x.time.end, x.time.title, x.time.text])).toEqual([
      ["lunch", TUE, 750, 840, "Lunch", "Beans and rice."],
      [null, MON, 480, 540, "Land walk", ""],
      [null, TUE, 450, 510, "Morning movement", ""],
    ]);
    // A walk half an hour later is another time: the one that stood goes, with whatever hung on its start.
    expect(r.ok && r.plan.drop.map((b) => b.id)).toEqual(["walk"]);
    expect(timeName(BLOCKS[1]!)).toBe(`${MON} 7:30 Land walk`);
  });

  it("goes on only from the week as it stands, in any order", () => {
    expect(read(WAS, [...STOOD].reverse())).toMatchObject({ ok: true, plan: { kept: 3, save: [], drop: [] } });
    const [walk, lunch, song] = STOOD as [StandingTime, StandingTime, StandingTime];
    for (const was of [STOOD.slice(1), [...STOOD, walk], [walk, walk, song], [], ...(["end", "kind", "title", "titleEs", "text", "textEs"] as const).map((k) => [walk, { ...lunch, [k]: k === "end" ? "13:00" : k === "kind" ? "open" : "Another" }, song])]) no(read(WAS, was), "moved");
    // A place somebody wrote, changed or took away since the list was read, and a session placed or taken out: another week.
    for (const place of ["", "The upper gate, code 99"]) no(read(WAS, STOOD, [], BLOCKS.map((b) => (b.id === "lunch" ? { ...b, place } : b))), "moved");
    no(read(WAS, STOOD, [], BLOCKS.map((b) => (b.id === "walk" ? { ...b, place: "Rancho" } : b))), "moved");
    no(read(WAS, STOOD, [], BLOCKS.map((b) => (b.id === "song" ? { ...b, offerId: null } : b))), "moved");
    expect(read([WALK], [], [], []).ok, "a camp with no times yet").toBe(true);
  });

  it("takes two lists and their eight fields, and nothing more or less", () => {
    for (const odd of [undefined, null, [], "x", {}, { now: WAS }, { was: STOOD }, { was: STOOD, now: WAS, force: true }, { was: "x", now: WAS }, { was: STOOD, now: [] }]) no(readSchedule(odd, BLOCKS, DAYS, new Set(), markOf) as ReturnType<typeof read>, "shape");
    const { textEs: _gone, ...short } = WALK;
    for (const odd of [null, 7, [], short, { ...WALK, place: "Rancho" }, { ...WALK, hasOffer: false }, { ...WALK, text: 7 }, { ...WALK, kind: "party" }, { ...WALK, day: { toString: 1 } }, JSON.parse(`{"__proto__":1,${JSON.stringify(WALK).slice(1)}`)]) no(read([SONG, odd]), "field", "now 2");
    for (const odd of [{ ...STOOD[1], id: "lunch" }, WALK, { ...STOOD[1], hasOffer: "no" }, { ...STOOD[1], placeMark: true }]) no(read(WAS, [STOOD[0], odd]), "field", "was 2");
    no(read(Array.from({ length: TIMES_AT_ONCE + 1 }, () => WALK)), "many");
  });

  it("holds each time to the schedule's own rule, and says the day and the hour", () => {
    no(read([...WAS, time("2027-01-27", "9:00", "10:00", "Late")]), "day", "2027-01-27 9:00");
    for (const [from, to] of [["10:00", "9:00"], ["9:00", "9:00"], ["23:00", "24:30"]] as const) no(read([...WAS, time(MON, from, to, "Backwards")]), "time", `${MON} ${from}`);
    no(read([...WAS, time(MON, "nine", "10:00", "Unread")]), "time", MON);
    for (const blank of ["", "  ", "\u200b", "\u2800 \u3164"]) no(read([...WAS, time(MON, "9:00", "10:00", blank)]), "title", `${MON} 9:00`);
  });

  it("measures a text whole: one that just fits is taken, and one too long is never cut", () => {
    const fits = time(MON, "9:00", "10:00", "a".repeat(140), { titleEs: "b".repeat(140), text: "c".repeat(1200), textEs: "d".repeat(1200) });
    expect(read([...WAS, fits])).toMatchObject({ ok: true, plan: { save: [{ time: { title: fits.title, titleEs: fits.titleEs, text: fits.text, textEs: fits.textEs } }] } });
    for (const k of ["title", "titleEs", "text", "textEs"] as const) no(read([...WAS, { ...fits, [k]: `${fits[k]}x` }]), "long", `${MON} 9:00`);
  });

  it("leaves a time guests have put something in to a person: a session, words about it or a harvest", () => {
    no(read([WALK, LUNCH]), "held", `${TUE} 15:00`);
    no(read([WALK, LUNCH, { ...SONG, start: "15:30" }]), "held", `${TUE} 15:00`);
    no(read([WALK, LUNCH, { ...SONG, title: "Song" }]), "held", `${TUE} 15:00`);
    no(read([WALK, LUNCH, { ...SONG, kind: "held" }]), "held", `${TUE} 15:00`);
    no(read([LUNCH, SONG], STOOD, ["walk"]), "held", `${MON} 7:30`);
    expect(read([WALK, LUNCH, { ...SONG, end: "16:30", text: "Bring a cushion." }], STOOD, ["walk", "camp"]).ok, "its words and its end may change").toBe(true);
  });

  it("never guesses between two times that share a day, a start and a title", () => {
    no(read([...WAS, WALK]), "twice", `${MON} 7:30`);
    no(read([...WAS, { ...WALK, end: "9:00" }]), "twice", `${MON} 7:30`);
    const twins = [block("a", MON, 600, "Workshop", { text: "Clay." }), block("b", MON, 600, "Workshop", { text: "Seeds." })];
    const stood = campSchedule(twins, DAYS, markOf);
    const was = bare(stood);
    const tea = time(MON, "11:00", "12:00", "Tea");
    expect(read([...was, tea], stood, [], twins), "both left as they are").toMatchObject({ ok: true, plan: { kept: 2, drop: [] } });
    expect(read([tea], stood, [], twins), "both gone").toMatchObject({ ok: true, plan: { kept: 0, drop: [{ id: "a" }, { id: "b" }] } });
    no(read([was[0], tea], stood, [], twins), "twice");
    // Two open times side by side read the same to a guest: what tells them apart is their places.
    const open = [block("a", MON, 600, "Open time", { kind: "open", place: "Rancho" }), block("b", MON, 600, "Open time", { kind: "open", place: "The creek", offerId: "co-1" })];
    const side = campSchedule(open, DAYS, markOf);
    const both = bare(side);
    expect(read([...both, tea], side, [], open)).toMatchObject({ ok: true, plan: { kept: 2, save: [{ before: null }], drop: [] } });
    for (const now of [[both[0], tea], [...both, both[0]], [both[0], { ...both[1], end: "11:30" }]]) no(read(now, side, [], open), "twice", `${MON} 10:00`);
    no(read([tea], side, [], open), "held", `${MON} 10:00`);
    no(read([tea, tea], [], [], []), "twice", `${MON} 11:00`);
    no(read([was[0], { ...was[1], text: "Bread." }], stood, [], twins), "twice");
  });
});
