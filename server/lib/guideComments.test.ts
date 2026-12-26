/**
 * THE MEMBERS' COMMENTS THE GUIDE MAY READ (Rye, 11 Dec 2026; server/lib/guideComments.ts). The controls: a comment
 * the person cannot open never reaches her, and the strips (no voice, transcript, recording, score, vote, pay or a
 * reference's contact) hold on every read.
 */
import { describe, expect, it } from "vitest";
import { inventedCall, LAST_LINE } from "../../shared/wholeCall.fixture";
import { actContextOf, chooseRefs, commentsOf, COMMENTS_ROOM, fitComments, readGuideComments, refsOf, type GuideApplicationComments } from "./guideComments";
import { guideApplicationsOf, type Read } from "./guideApplications";

const REF = "op-0123456789abcdef0123";
const REF2 = "op-aaaaaaaaaaaaaaaaaaaa";
const APP = { ref: REF, name: "Ana", language: "es", stage: "review" };

const comments = { status: 200, body: { comments: [{ id: 1, by: "Bea", body: "Rye will send Ana the booking link by Friday.", at: "2026-12-09T10:00:00.000Z", mine: false, stage: "review" }] } };
const timeline = {
  status: 200,
  body: { timeline: { ref: REF, first: "Ana", entries: [{ at: "2026-12-08T10:00:00.000Z", event: "submitted", actor: "applicant", by: null }, { at: "2026-12-09T10:00:00.000Z", event: "voted", actor: "person", by: "Bea", vote: "down" }] } },
};
const walkthrough = {
  status: 200,
  body: {
    walkthrough: {
      conversations: [
        {
          label: "Conversation with Human Ops",
          notes: [
            { id: 1, kind: "text", body: "Eli owns the follow-up call about housing.", author: "Cy", on: "2026-12-10", mine: false },
            { id: 2, kind: "transcript", body: "TRANSCRIPT WORDS", fileName: "call.txt", author: "Cy", on: "2026-12-10" },
            { id: 3, kind: "recording", body: null, fileName: "call.m4a", fileHref: "/x", author: "Cy", on: "2026-12-10" },
          ],
        },
      ],
      reflections: [{ interviewId: 1, role: "Ops", notes: [{ kind: "recording", body: "REFLECTION WORDS" }] }],
      scorecards: { mine: { score: 4, gut: "yes" } },
      references: {
        list: [{ id: 7, position: 1, name: "Rosa Reference", contact: "rosa@example.test", how: "phone", ally: "x", owner: { roleId: "r", roleName: "Ops", userId: "u-9", userName: "Dee" }, notes: "Dee will call Rosa again Monday.", notesOn: "2026-12-10", followedUp: true, mine: false }],
      },
      guide: { items: [], notes: [{ key: "care", by: "Fen", note: "Ask about the farm schedule next time.", mine: false }] },
      you: { mayShortlist: true, mayAskReferences: false, mayFirstReply: false, mayWrite: true },
    },
  },
};
const detail = { status: 200, body: { proposal: { id: REF, decided: null, decidedOn: null, settings: { pay: 900 }, you: { mayReview: true, mayDecline: false } } } };

describe("commentsOf", () => {
  it("reads team notes, written conversation notes, follow-up notes and guide notes, with who and when", () => {
    const got = commentsOf(APP, { comments, timeline, walkthrough, detail });
    expect(got.comments.map((c) => [c.kind, c.by, c.text])).toEqual([
      ["team", "Bea", "Rye will send Ana the booking link by Friday."],
      ["conversation", "Cy", "Eli owns the follow-up call about housing."],
      ["followup", "Dee", "Dee will call Rosa again Monday."],
      ["guide", "Fen", "Ask about the farm schedule next time."],
    ]);
    expect(got.comments.map((c) => c.id)).toEqual([`${REF}#1`, `${REF}#2`, `${REF}#3`, `${REF}#4`]);
    expect(got.youMay).toEqual({ mayReview: true, mayDecline: false, mayShortlist: true, mayAskReferences: false, mayWrite: true, mayNote: true });
  });

  it("never carries a transcript, a recording, a reflection, a score, a vote's direction, pay or a reference's contact", () => {
    const raw = JSON.stringify(commentsOf(APP, { comments, timeline, walkthrough, detail }));
    for (const gone of ["TRANSCRIPT WORDS", "call.m4a", "REFLECTION WORDS", "rosa@example.test", "Rosa Reference", "phone", '"down"', '"vote"', "900", '"gut"', '"score"']) expect(raw).not.toContain(gone);
  });

  it("a read the Gate refuses gives nothing: a comment the person could not open never reaches her", () => {
    const refused = { status: 403, body: { comments: [{ id: 9, by: "Gus", body: "SECRET TEAM NOTE", at: "2026-12-09T10:00:00.000Z" }] } };
    const walkRefused = { status: 404, body: walkthrough.body };
    const got = commentsOf(APP, { comments: refused, timeline: { status: 403, body: timeline.body }, walkthrough: walkRefused, detail: { status: 403, body: detail.body } });
    expect(JSON.stringify(got)).not.toContain("SECRET TEAM NOTE");
    expect(got.comments).toEqual([]);
    expect(got.story).toEqual([]);
    // And with nothing read, nothing may be done there.
    expect(Object.values(got.youMay).every((v) => v === false)).toBe(true);
  });

  it("gives the act builder the comments by id", () => {
    const ctx = actContextOf(commentsOf(APP, { comments, timeline, walkthrough, detail }));
    expect(ctx.comments.get(`${REF}#1`)?.by).toBe("Bea");
    expect(ctx.comments.size).toBe(4);
  });
});

describe("chooseRefs", () => {
  const all = [{ name: "Ana" }, { name: "Bo" }, { name: "Cara" }];
  it("reads the applicants the words name, else the first in arrival order", () => {
    expect(chooseRefs(all, "what did we promise Cara?").chosen).toEqual([{ name: "Cara" }]);
    expect(chooseRefs(all, "what follow-ups are open?", 2)).toEqual({ chosen: [{ name: "Ana" }, { name: "Bo" }], more: 1 });
  });
});

describe("readGuideComments", () => {
  const desk = { status: 200, body: { proposals: [{ id: REF, name: "Ana Lopez", language: "es", stage: { key: "review" } }, { id: REF2, name: "Bo", stage: { key: "received" } }] } };
  const apps = guideApplicationsOf(desk, { status: 200, body: { applications: [] } });

  it("reads each application through the Gate's routes as the person, and nothing else", async () => {
    const paths: string[] = [];
    const read: Read = async (path) => {
      paths.push(path);
      if (path.includes("/comments")) return comments;
      return { status: 404, body: null };
    };
    const got = await readGuideComments(read, apps, "follow-ups?");
    expect(got.ok).toBe(true);
    expect(paths.every((p) => p.startsWith("/api/admin/gate-cards/") || p.startsWith("/api/governance/"))).toBe(true);
    // A page is sent a long note's opening; she asks the same two doors for every word.
    expect(paths.filter((p) => p.endsWith("?text=whole"))).toEqual([REF, REF2].flatMap((ref) => [`/api/admin/gate-cards/${ref}/comments?text=whole`, `/api/governance/applications/${ref}/walkthrough?text=whole`]));
    // Every word came, so nothing says that part of it was read.
    expect(got.ok && got.inPart).toBeUndefined();
    expect(refsOf(apps).map((a) => [a.ref, a.name, a.language])).toEqual([
      [REF, "Ana", "es"],
      [REF2, "Bo", null],
    ]);
  });

  it("a person the desk refuses reads no comment at all", async () => {
    const refusedApps = guideApplicationsOf({ status: 403, body: null }, { status: 403, body: null });
    let reads = 0;
    const got = await readGuideComments(async () => (reads++, comments), refusedApps, "anything");
    expect(got.ok).toBe(false);
    expect(reads).toBe(0);
  });
});

/** A 45 minute call with the speakers' names, near the longest the lead's own ran to. */
const CALL = 70_000;

describe("a whole conversation in one note (the lead, 23 Dec 2026)", () => {
  const app = (name: string, texts: string[]): GuideApplicationComments => ({
    ref: `op-${name}`,
    name,
    language: "en",
    stage: "review",
    comments: texts.map((text, i) => ({ id: `op-${name}#${i + 1}`, kind: "conversation" as const, by: "Cy", at: "2026-12-20", text })),
    story: [],
    youMay: { mayReview: false, mayDecline: false, mayShortlist: false, mayAskReferences: false, mayWrite: false, mayNote: true },
  });
  const size = (apps: GuideApplicationComments[]) => apps.flatMap((a) => a.comments).reduce((n, c) => n + c.text.length, 0);

  it("one applicant's three whole calls and the notes around them reach her word for word", () => {
    const apps = [app("Ana", [inventedCall(CALL), "Eli owns the housing call.", inventedCall(CALL), inventedCall(CALL), "Warm and clear."])];
    const fitted = fitComments(apps);
    expect(fitted.applications).toEqual(apps);
    expect(fitted.inPart).toEqual([]);
  });

  it("when they do not all fit, short notes stay whole and each long one keeps its beginning and its end, and says so", () => {
    const apps = ["Ana", "Bo", "Cara", "Dov"].map((name) => app(name, [inventedCall(CALL), "Eli owns the housing call.", inventedCall(CALL)]));
    const fitted = fitComments(apps);
    expect(size(apps)).toBeGreaterThan(2 * COMMENTS_ROOM);
    // Inside the room, but for the line in each that says something is missing.
    expect(size(fitted.applications)).toBeLessThan(COMMENTS_ROOM + 8 * 40);
    expect(size(fitted.applications)).toBeGreaterThan(COMMENTS_ROOM * 0.98);
    for (const a of fitted.applications) {
      expect(a.comments[1]).toEqual({ id: `${a.ref}#2`, kind: "conversation", by: "Cy", at: "2026-12-20", text: "Eli owns the housing call." });
      for (const c of [a.comments[0]!, a.comments[2]!]) {
        expect(c.text.startsWith(inventedCall(CALL).slice(0, 14_000))).toBe(true);
        // The end is where people agree on what happens next: it is never what goes.
        expect(c.text.endsWith(LAST_LINE.en)).toBe(true);
        expect(c.text).toContain("[the middle is left out here]");
        expect(c.part).toBe("Only its beginning and its end, about 29 of 67 minutes of talk. The middle was left out and you have not read it.");
      }
    }
    expect(fitted.inPart).toHaveLength(8);
    expect(fitted.inPart[0]).toEqual({ name: "Ana", by: "Cy", read: 29, of: 67 });
  });

  it("a long note that needs less than its share comes whole and leaves the rest of it to the others", () => {
    const { applications, inPart } = fitComments([app("Ana", [inventedCall(5_000), inventedCall(CALL), inventedCall(CALL)])], 100_000);
    expect(applications[0]!.comments[0]!.text).toBe(inventedCall(5_000));
    expect(applications[0]!.comments[0]!.part).toBeUndefined();
    expect(inPart).toHaveLength(2);
    // The two calls share the 95,000 that are left, evenly.
    for (const c of applications[0]!.comments.slice(1)) expect(Math.abs(c.text.length - 47_500)).toBeLessThan(40);
  });

  it("the read itself hands on what was shortened, for the answer's own line", async () => {
    const apps = guideApplicationsOf({ status: 200, body: { proposals: ["Ana", "Bo", "Cara", "Dov"].map((name, i) => ({ id: `op-${String(i).repeat(20)}`, name, language: "en", stage: { key: "review" } })) } }, { status: 200, body: { applications: [] } });
    const long = { status: 200, body: { comments: [{ id: 1, by: "Bea", body: inventedCall(CALL), at: "2026-12-20T10:00:00.000Z", mine: false, stage: "review" }] } };
    const got = await readGuideComments(async (path) => (path.includes("/comments") ? long : { status: 404, body: null }), apps, "follow-ups?");
    expect(got.ok && got.inPart?.map((p) => [p.name, p.by])).toEqual([["Ana", "Bea"], ["Bo", "Bea"], ["Cara", "Bea"], ["Dov", "Bea"]]);
  });
});
