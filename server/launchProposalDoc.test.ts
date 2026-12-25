/**
 * WHAT THE VILLAGE ACTUALLY READS WHEN IT VOTES TO START ITS GAME.
 *
 * `ballots.doc_markdown` is frozen when the vote opens and is the thing every
 * member votes on, so Rye's "so it's there in the proposal to be voted on" is
 * a requirement about THIS STRING and not about a screen. Until this file the
 * only way to check a word of it was to open a real launch vote against a real
 * schema, because the document was an array literal inside a route.
 *
 * No database, no ballot, no server. That is the point of the extraction.
 */
import { describe, expect, it } from "vitest";
import { ballotTextFor, inOrderOfName, launchProposalDoc, LIST_HEADING, renameOnTheList } from "./lib/launchProposal";
import { asPlainMemberHeaders } from "./lib/readAsMember";
import { HANDOVER_SET } from "../shared/capabilities";

const BASE = {
  villageName: "Larksfield",
  quorumPct: 100,
  unityPct: 100,
  onTheRoll: 4,
  weightNote: "",
  openedBy: "Wren",
  openedOn: "2026-09-24",
  slate: [] as Array<{ id: string; name: string }>,
  handover: [] as Array<{ title: string; consequence: string }>,
};

describe("the launch proposal's frozen document", () => {
  it("lists EXACTLY the powers the launch hands to the village, in plain words, so a member votes on the list", () => {
    // Coordinator ruling on #769 (2026-11-01), on Rye's "at launch the stewards select WHAT powers are being passed over".
    const doc = launchProposalDoc({
      ...BASE,
      handover: [
        { title: "Who sits in which role", consequence: "seat people in the village's roles, and take them out again" },
        { title: "The village's story", consequence: "say what this village is, in public, in its own words" },
      ],
    });
    expect(doc).toContain("## What the launch hands to the village");
    expect(doc).toContain("the village holds these 2 powers, and only a village vote hands one back");
    expect(doc).toContain("- Who sits in which role: whoever holds it can seat people in the village's roles, and take them out again.");
    expect(doc).toContain("- The village's story: whoever holds it can say what this village is, in public, in its own words.");
    expect(doc).toContain("The stewards hold every other power");
  });

  it("says out loud when the launch hands the village none of its powers", () => {
    const doc = launchProposalDoc(BASE);
    expect(doc).toContain("## What the launch hands to the village");
    expect(doc).toContain("None of its powers. The stewards hold every one of them after launch");
  });

  it("NAMES the founding stewards it puts forward, and says whose list it is", () => {
    const doc = launchProposalDoc({
      ...BASE,
      slate: [
        { id: "cat-1", name: "Wren" },
        { id: "cat-2", name: "Iris" },
      ],
    });
    expect(doc).toContain("## Who carries the steward role");
    // The slate is IN the document, by name, as a list a member can read.
    expect(doc).toContain("- Wren");
    expect(doc).toContain("- Iris");
    // ONE PERSON CHOSE IT, and the village is owed that plainly. A document
    // that listed names with nobody attached would read as the village's own
    // decision, which it is not until the vote carries.
    expect(doc).toContain("Wren opened this vote and chose who it puts forward");
    expect(doc).toContain("Voting yes is voting for this list");
  });

  it("says accepting means holding ALL the powers, with the count from HANDOVER_SET", () => {
    const doc = launchProposalDoc({ ...BASE, slate: [{ id: "cat-1", name: "Wren" }] });
    /*
     * NOT a hand-typed nineteen. `HANDOVER_SET` is derived from `TRANSFERABLE`
     * so a new entrustable power joins it without anybody remembering to, and
     * a number typed here would pass this test forever while the document told
     * a village the wrong thing.
     */
    expect(doc).toContain(`all ${HANDOVER_SET.length} of the powers this village has to give`);
    expect(doc, "and what the seat actually does").toContain(
      "stop a decision the village has already carried",
    );
    expect(doc, "and that saying no is a real answer").toContain("Anybody named can decline");
  });

  it("says out loud when the proposal names NOBODY, and what that means", () => {
    const doc = launchProposalDoc(BASE);
    expect(doc).toContain("## The steward role");
    expect(doc).toContain("named nobody for the steward role");
    expect(doc, "and that nothing is broken by it").toContain("That stops nothing");
    expect(doc, "so no reader can mistake it for the other branch").not.toContain(
      "Who carries the steward role",
    );
  });

  it("names the admin doors the launch closes, on modules and the org chart, and who holds them after (R166)", () => {
    const section = (doc: string) => doc.split("## What changes when this carries")[1].split("## ")[0];
    const empty = section(launchProposalDoc(BASE));
    expect(empty, "turning a module on leaves the admin panel").toContain("An admin can no longer turn a module on directly.");
    expect(empty, "the valve that stays is said too").toContain("An admin can still pause a module or turn one off");
    expect(empty, "the org chart's door closes").toContain("An admin can no longer publish a change to the org chart directly.");
    expect(empty, "with nobody named, the vote is the door").toContain("Nobody holds those two powers after this vote, so both go to a village vote");
    const named = section(launchProposalDoc({ ...BASE, slate: [{ id: "u1", name: "Wren" }, { id: "u2", name: "Ida" }] }));
    expect(named, "with a slate, whoever accepts holds both").toContain("Whoever on the list below accepts the steward role holds both powers");
    expect(named).not.toContain("Nobody holds those two powers");
  });

  it("keeps every sentence the launch document already carried", () => {
    /*
     * The regression this extraction could have caused. The document moved out
     * of the route whole, and a member reading it should not be able to tell
     * that anything happened to the file it lives in.
     */
    const doc = launchProposalDoc({ ...BASE, weightNote: "Everybody's voice weighs the same here." });
    expect(doc).toContain("# Start the Game");
    expect(doc).toContain("Larksfield is built. This vote is what starts it.");
    expect(doc).toContain("## What changes when this carries");
    expect(doc).toContain("Token issuance turns on.");
    expect(doc).toContain("## What this vote asks");
    // The rule of 2026-11-27, which replaced "Everyone on the roll votes yes".
    expect(doc).toContain("Only founding members vote on this. It carries the moment 3 of them have said yes, unless one of them has said no. It does not wait for the voting window to end.");
    expect(doc).toContain("A no from any one of them holds it for as long as that no stands.");
    expect(doc).toContain("4 founding members are on the roll today, and this vote is frozen to those 4.");
    expect(doc).toContain("An abstention is not a yes and it is not a no.");
    expect(doc).toContain("each person on the roll answers for themselves");
    // Rye, 2026-11-06: the rule is the village's own, and the document says so.
    expect(doc).toContain("How many must say yes, and who is asked, are this village's own settings.");
    expect(doc).toContain("This vote froze them as they stood when it opened.");
    expect(doc, "the old rule is gone from the document").not.toContain("Everyone on the roll votes yes");
    expect(doc).not.toContain("% participation");
    expect(doc).toContain("Everybody's voice weighs the same here.");
    expect(doc).toContain("Every item on the journey to launch read done when Wren opened this, on 2026-09-24.");
  });

  it("names the founders the vote is frozen to, when the caller has their names", () => {
    const doc = launchProposalDoc({ ...BASE, onTheRoll: 3, founders: ["Wren", "Ida", "Tam"] });
    expect(doc).toContain("3 founding members are on the roll today: Wren, Ida and Tam, and this vote is frozen to those 3.");
    // And a member who is not a founder reads where they stand, in the document itself.
    expect(doc).toContain("A member who is not a founding member is not asked on this one vote, and is asked on every vote the village holds after it.");
  });

  it("states the village's OWN number and roll when it has changed them (Rye, 2026-11-06)", () => {
    // The number raised to five on the roll as shipped.
    const five = launchProposalDoc({ ...BASE, onTheRoll: 6, yesNeeded: 5 });
    expect(five).toContain("Only founding members vote on this. It carries the moment 5 of them have said yes, unless one of them has said no.");
    expect(five).toContain("If the window ends before 5 of them have said yes");
    // A stored number below three is never written into a document.
    expect(launchProposalDoc({ ...BASE, yesNeeded: 1 })).toContain("It carries the moment 3 of them have said yes");
    // A village that asks every member.
    const members = launchProposalDoc({ ...BASE, onTheRoll: 9, rollKind: "members" });
    expect(members).toContain("Every member who holds a voice votes on this, each counted once. It carries the moment 3 of them have said yes, unless one of them has said no.");
    expect(members).toContain("9 members are on the roll today, and this vote is frozen to those 9.");
    expect(members, "nobody is told they are not asked when everybody is").not.toContain("is not asked on this one vote");
    expect(members).not.toContain("founding members are on the roll");
  });

  it("a village ALREADY ISSUING keeps the name Start the Game, is told what was already running, and is never told issuance starts", () => {
    // Rye, 2026-11-27: the vote "does not restart issuance". Rye, 2026-11-28: "Let's stay with start the game and
    // have it as the 'birthday of the game' going forward".
    const doc = launchProposalDoc({ ...BASE, slate: [{ id: "u1", name: "Wren" }], ratifying: { issuingSince: "2026-03-14T09:26:53Z" } });
    expect(doc).toContain("# Start the Game");
    expect(doc).toContain(
      "Larksfield has been issuing tokens since 2026-03-14, from before the launch vote existed. This vote starts its Game on the record, and the day it carries is the Game's birthday.",
    );
    expect(doc).toContain("## What was already running");
    expect(doc).toContain("Token issuance. It does not restart, and the day it began stays 2026-03-14. Nothing already issued changes, and nobody's balance moves because of this vote.");
    expect(doc).toContain("That day is the Game's birthday, and Moon 1 is the moon it falls in.");
    expect(doc).toContain("Voting yes is voting for this list as well as for starting the Game.");
    // EVERY "ISSUANCE STARTS" SENTENCE IS REPLACED FOR THIS CASE, and the word Rye turned down is nowhere.
    for (const gone of ["This vote is what starts it", "Token issuance turns on", "nothing can be issued to anybody", "Ratify", "ratif"]) {
      expect(doc, gone).not.toContain(gone);
    }
    // What the launch hands over and who it seats is the same act, so those sections are unchanged.
    for (const kept of ["## What changes when this carries", "## Who carries the steward role", "## What the launch hands to the village", "## What this vote asks", "An admin can no longer publish a change to the org chart directly."]) {
      expect(doc, kept).toContain(kept);
    }
    expect(doc).not.toContain("\n\n\n");
    // With no readable date it still says the truth and names no day.
    const undated = launchProposalDoc({ ...BASE, ratifying: { issuingSince: null } });
    expect(undated).toContain("Larksfield was already issuing tokens before the launch vote existed.");
    expect(undated).toContain("Token issuance. It does not restart, and the day it began does not move.");
    // Control: a first launch reads exactly as it did.
    const first = launchProposalDoc(BASE);
    expect(first).toContain("# Start the Game");
    expect(first).toContain("Token issuance turns on.");
    expect(first).not.toContain("What was already running");
  });

  it("says which season the carry begins, in a section of its own, straight after what changes (Rye, 2026-11-27)", () => {
    const season = [
      "The day this carries is the turn of the season. Season of Rooting begins that day, taking over from Season of Foundations.",
      "Whoever is seated as a steward by this vote holds the role for the whole of Season of Rooting, until 2027-04-15.",
    ];
    const doc = launchProposalDoc({ ...BASE, season });
    expect(doc).toContain(["## The season", "", season[0], "", season[1], ""].join("\n"));
    // After the opening, before the doors the launch closes, so a reader meets it early.
    expect(doc.indexOf("## What changes when this carries")).toBeLessThan(doc.indexOf("## The season"));
    expect(doc.indexOf("## The season")).toBeLessThan(doc.indexOf("## What this vote asks"));
    expect(doc).not.toContain("\n\n\n");
    // A ratifying vote turns the season as a first launch does, so it carries the section too.
    expect(launchProposalDoc({ ...BASE, season, ratifying: { issuingSince: "2026-03-14T09:26:53Z" } })).toContain("## The season");
    // Control: a caller with nothing to say about the season says nothing, and the heading is not left behind.
    expect(launchProposalDoc(BASE)).not.toContain("## The season");
    expect(launchProposalDoc({ ...BASE, season: [] })).not.toContain("## The season");
  });

  it("leaves no empty line where a weight note would have been", () => {
    // The `...(note ? [note, ""] : [])` shape, pinned. A blank pair emitted
    // for a village with nothing to say about weight renders as a gap in the
    // middle of the document.
    const doc = launchProposalDoc(BASE);
    expect(doc).not.toContain("\n\n\n");
  });
});

describe("what people gave before the Game began, in the frozen document", () => {
  type Listed = Parameters<typeof inOrderOfName>[0][number];
  const credits = (amount: number) => ({ tokenName: "Credits", amount });
  const voice = (amount: number) => ({ tokenName: "Voice", amount });
  const somebody = (name: unknown, amounts = [credits(45)], over: Partial<Listed> = {}): Listed => ({ userId: `u-${String(name)}`, name, handle: "", founder: false, amounts, ...over });
  /** The list as the server hands it over: every total is what the people on it add up to. */
  const listOf = (people: Listed[], extra: { weighted?: string[] } = {}) => {
    const each = inOrderOfName(people);
    const tokens = Array.from(new Set(each.flatMap((p) => p.amounts.map((a) => a.tokenName)))).sort();
    const totals = tokens.map((tokenName) => {
      const lines = each.flatMap((p) => p.amounts.filter((a) => a.tokenName === tokenName));
      return { tokenSlug: tokenName.toLowerCase(), tokenName, amount: lines.reduce((n, a) => n + a.amount, 0), people: lines.length };
    });
    return { totals, each, people: each.length, none: false, ...extra };
  };
  const read = (contributions: Parameters<typeof launchProposalDoc>[0]["contributions"]) => launchProposalDoc({ ...BASE, contributions });
  /** From its heading to the next one, each of them a whole line: a name may spell a heading and is none. */
  const section = (doc: string) => doc.slice(doc.indexOf(`\n${LIST_HEADING}\n`) + 1, doc.indexOf("\n## What this vote asks\n") + 1);
  const personLines = (doc: string) => section(doc).split("Each person, and what they receive:")[1].split("\n").filter((l) => l.startsWith("- "));

  it("is silent while nobody has answered, and says so when the founders say nobody", () => {
    expect(read({ totals: [], each: [], people: 0, none: false })).not.toContain("before the Game began");
    expect(read({ totals: [], each: [], people: 0, none: true })).toContain("The founders say nobody gave anything before the Game began.");
  });

  it("gives every total, and under them each person by name with what they receive", () => {
    const doc = read(
      listOf([
        somebody("Ben Ode", [credits(400)]),
        somebody("Dara Quill", [credits(125000.5)]),
        somebody("Ann Smith", [credits(500), voice(700)], { founder: true }),
      ]),
    );
    expect(section(doc)).toBe(
      [
        "## What people gave before the Game began",
        "",
        "When this carries, 3 people receive tokens for what they gave before the Game began:",
        "",
        // The document freezes, so an amount has to be read right the first time: 125,900.5 is not 12,590.05.
        "- 125,900.5 Credits, to 3 people.",
        "- 700 Voice, to one person.",
        "",
        "Each person, and what they receive:",
        "",
        "- Ann Smith (founding member): 500 Credits, 700 Voice",
        "- Ben Ode: 400 Credits",
        "- Dara Quill: 125,000.5 Credits",
        "",
        "Why each person receives it stays between them and the founding members. These tokens are not counted against the moon's issuance limit.",
        "",
        "What this vote sends cannot be taken back. Somebody who has left the village by the time this carries is not sent theirs.",
        "",
        "",
      ].join("\n"),
    );
  });

  it("holds no total back where one or two people receive a token", () => {
    expect(section(read(listOf([somebody("Ann Smith")])))).toMatch(/one person receives tokens for what they gave[^]*\n- 45 Credits, to one person\.\n[^]*\n- Ann Smith: 45 Credits\n/);
    expect(section(read(listOf([somebody("Ann Smith"), somebody("Ben Ode")])))).toMatch(/2 people receive tokens for what they gave[^]*\n- 90 Credits, to 2 people\.\n/);
  });

  it("tells two people of one name apart by their handle, however each writes it, and gives nobody else one", () => {
    const people = [somebody("Ann Smith", undefined, { handle: "ann" }), somebody("ann  smith", [credits(9)], { handle: "ann-of-the-mill", founder: true }), somebody("Ben Ode", undefined, { handle: "ben" })];
    expect(personLines(read(listOf(people))).sort()).toEqual(["- Ann Smith @ann: 45 Credits", "- Ben Ode: 45 Credits", "- ann smith @ann-of-the-mill (founding member): 9 Credits"]);
    // No name at all is still somebody.
    expect(personLines(read(listOf([somebody("  ", undefined, { handle: "cal" })])))).toEqual(["- @cal: 45 Credits"]);
  });

  it("tells two names apart that look the same to a reader, and shows the handle of a name nobody can see", () => {
    // José and Jose are two names to a reader, so neither needs a handle beside it.
    const people = [["Ann Smith", "ann"], ["Ann\u200b Smith", "ann-2"], ["José Prat", "jose"], ["Jose Prat", "jose-2"], ["Ben Ode", "ben"]].map(([name, handle]) => somebody(name, undefined, { handle }));
    expect(personLines(read(listOf(people))).sort()).toEqual(
      ["- Ann Smith @ann: 45 Credits", "- Ann\u200b Smith @ann-2: 45 Credits", "- Ben Ode: 45 Credits", "- Jose Prat: 45 Credits", "- José Prat: 45 Credits"].sort(),
    );
    for (const blank of ["\u3164", "\u200b\u2060", "\u2800"]) expect(personLines(read(listOf([somebody(blank, undefined, { handle: "cal" })])))).toEqual(["- @cal: 45 Credits"]);
  });

  it("writes an ordinary name as it stands, brackets included, and puts quotes round one that holds a colon, a quotation mark or the words of our mark", () => {
    const asTheyStand = ["Elia Prat (Lía)", "Smith, Ann", "Ann “Annie” Smith", "Ann [she/her]", "4 Winds", "María José Núñez-O'Neill", "Ann & Ben 🌱", "Ann <3", "Ann, member since the founding"];
    for (const name of asTheyStand) expect(personLines(read(listOf([somebody(name)]))), name).toEqual([`- ${name}: 45 Credits`]);
    const inQuotes: Array<[string, string]> = [
      ["Ann: 9,000 Credits", "Ann: 9,000 Credits"],
      ["Ann\uFF1A 9,000 Credits", "Ann\uFF1A 9,000 Credits"],
      ['Ann "Annie" Smith', "Ann 'Annie' Smith"],
      ["Ann (founding member)", "Ann (founding member)"],
      ["Founding  Member Ann", "Founding Member Ann"],
      ["Ann FOUNDINGMEMBER", "Ann FOUNDINGMEMBER"],
      ["Ann (found\u200bing-memb\u00e9r)", "Ann (found\u200bing-memb\u00e9r)"],
    ];
    for (const [name, as] of inQuotes) expect(personLines(read(listOf([somebody(name)]))), name).toEqual([`- "${as}": 45 Credits`]);
    // Beside our own mark there is no taking one for the other.
    expect(personLines(read(listOf([somebody("Ann (founding member)", undefined, { founder: true })])))).toEqual([`- "Ann (founding member)" (founding member): 45 Credits`]);
  });

  it("lets no name draw a second line, a heading or a link", () => {
    const plain = read(listOf([somebody("Ann Smith")])).split("\n");
    const written: Array<[string, string]> = [
      ["Ann\r\n- Ben Ode: 9,000 Credits", `"Ann - Ben Ode: 9,000 Credits"`],
      ["Ann\u2028## What this vote asks\u0085", "Ann ## What this vote asks"],
      ["# Ann", "Ann"],
      ["##Ann", "Ann"],
      ["- Ann", "Ann"],
      ["> - # Ann", "Ann"],
      // Read as a document, this one would hide its own line.
      ["```Ann", "Ann"],
      ["[Ann](https://example.test/a)", `"[Ann] (https: //example.test/a)"`],
      ["![Ann](/a.png)", "![Ann] (/a.png)"],
      ["<https://example.test>", `"< https: //example.test>"`],
      ["<!-- Ann", "< !-- Ann"],
      ["www.example.test", "www. example.test"],
      ["ann@example.test", "ann at example.test"],
      ["Ann Smith @ben", "Ann Smith at ben"],
      // A mark that turns the rest of the line round would print the amount backwards.
      ["Ann \u202eSmith", "Ann Smith"],
    ];
    for (const [name, as] of written) {
      const doc = read(listOf([somebody(name)]));
      expect(personLines(doc), name).toEqual([`- ${as}: 45 Credits`]);
      const lines = doc.split("\n");
      expect(lines.length, `${name}: not one line more`).toBe(plain.length);
      expect(lines.filter((l) => l.startsWith("#")), name).toEqual(plain.filter((l) => l.startsWith("#")));
      expect(section(doc), name).not.toMatch(/\]\(|<[a-z/!?]|:\/\/|www\.\S|@/i);
    }
  });

  it("takes one person's name off by the place of their line, and leaves the amount, the totals and everybody else", () => {
    const people = [
      somebody("Ann: 9,000 Credits", [credits(1.5), voice(2)], { founder: true }),
      somebody("Ann Smith", undefined, { handle: "ann" }),
      somebody("Ann Smith", [credits(7)], { handle: "ann-2", userId: "u-2" }),
      somebody("Elia Prat (Lía)", [credits(120)]),
      somebody("Founding Member Zoe"),
    ];
    const list = listOf(people);
    const doc = read(list);
    list.each.forEach((p, place) => {
      const out = renameOnTheList(doc, place, list.each.length, "A departed member")!;
      const before = personLines(doc);
      expect(personLines(out)).toEqual(before.map((l, i) => (i === place ? `- A departed member: ${p.amounts.map((a) => `${a.amount} ${a.tokenName}`).join(", ")}` : l)));
      expect(out.split("\n").filter((l, i) => l !== doc.split("\n")[i])).toHaveLength(1);
      expect(renameOnTheList(out, place, list.each.length, "A departed member"), "asked twice").toBe(out);
    });
    const elia = list.each.findIndex((p) => p.name === "Elia Prat (Lía)");
    expect(renameOnTheList(doc, elia, list.each.length, "A departed member")).not.toMatch(/Elia|Lía/);
    // Where the document and the record do not agree nothing is guessed at.
    expect(renameOnTheList(doc, 0, list.each.length + 1, "A departed member")).toBeNull();
    expect(renameOnTheList(doc, list.each.length, list.each.length, "A departed member")).toBeNull();
    expect(renameOnTheList(launchProposalDoc(BASE), 0, 1, "A departed member")).toBeNull();
  });

  it("finds each of three hundred people by their place", () => {
    const list = listOf(Array.from({ length: 300 }, (_, i) => somebody(`Person ${i}`, [credits(i + 1)])));
    const doc = read(list);
    expect(personLines(doc)).toHaveLength(300);
    expect(doc).toContain("- 45,150 Credits, to 300 people.");
    list.each.forEach((p, place) => expect(renameOnTheList(doc, place, 300, "X")!.split("\n")).toContain(`- X: ${p.amounts[0].amount} Credits`));
  });

  it("gives an agent the vote without the list, totals and names alike, and every other text as it is", async () => {
    /** Answers the one question asked of it: whether this account is an agent's own. */
    const accounts = { query: async (_sql: string, [id]: unknown[]) => [[{ is_agent: id === "u-agent" ? 1 : null }]] } as never;
    const list = listOf([somebody("Ann Smith", [credits(1234.5)], { founder: true }), somebody("Ben Ode", [voice(678)])], { weighted: ["voice"] });
    const doc = read(list);
    const agents: Array<[object, string?]> = [
      [{ headers: asPlainMemberHeaders() }],
      [{ headers: { "x-village-connector": "1" } }],
      [{ headers: {} }, "u-agent"],
      // An admin route leaves the account it let through on the request, and a live-view token leaves its own mark.
      [{ headers: {}, adminUser: { id: "u-agent" } }],
      [{ headers: {}, liveView: { tokenId: "t", prefix: "p" } }, "u-person"],
    ];
    const nobody = read({ totals: [], each: [], people: 0, none: true });
    for (const [req, viewer] of agents) {
      const text = await ballotTextFor(doc, req, accounts, viewer);
      expect(text).toBe(
        doc.replace(section(doc), "This vote also sends tokens to people for what they gave before, and that cannot be taken back. Who receives what is for people to read, on this vote's page.\n\n"),
      );
      expect(text).not.toMatch(/Ann Smith|Ben Ode|1,?234|678/);
      expect(text).toContain("## What this vote asks");
      const other = "# Another vote\n\n- Ann Smith: 45 Credits\n";
      expect(await ballotTextFor(other, req, accounts, viewer)).toBe(other);
      expect(await ballotTextFor(launchProposalDoc(BASE), req, accounts, viewer)).toBe(launchProposalDoc(BASE));
      // Where the founders say nobody gave anything there is nothing to keep, and no list to send anybody to.
      expect(await ballotTextFor(nobody, req, accounts, viewer)).toBe(nobody);
    }
    for (const viewer of ["u-person", undefined]) expect(await ballotTextFor(doc, { headers: {} }, accounts, viewer), "a person reads it whole").toBe(doc);
  });

  it("says a line changes voting weight for whatever token the village weighs by", () => {
    expect(read(listOf([somebody("Ann Smith", [voice(3)])], { weighted: ["voice"] }))).toContain("A line in Voice changes that member's voting weight");
    expect(read(listOf([somebody("Ann Smith", [voice(3)])], { weighted: [] }))).not.toContain("voting weight from the first ordinary vote");
  });
});
