// @vitest-environment jsdom
/**
 * THE FORM'S HOLD ON THE FILES THIS DEVICE KEEPS (KeptFiles.ts): read back once, kept only from the first change by hand,
 * and the newer side wins whole: its files, and its photo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

const db = vi.hoisted(() => ({ kept: new Map<string, { savedAt: number; files: File[]; photo: File | null }>(), wrote: [] as string[], read: [] as string[], silent: false }));
vi.mock("./applyFiles", () => ({
  readFiles: async (key: string) => (db.read.push(key), db.silent ? null : (db.kept.get(key) ?? null)),
  holdsFiles: async (key: string) => (db.silent ? null : db.kept.has(key)),
  keepFiles: async (key: string, files: File[], photo: File | null) => {
    db.wrote.push(key);
    db.kept.set(key, { savedAt: 1, files: [...files], photo });
    return true;
  },
  forgetFiles: async (keys: string[]) => keys.forEach((k) => db.kept.delete(k)),
}));

import { draftKey, toDraft } from "./applyDraft";
import type { Start } from "./applyStart";
import { KeptFiles, type FilesHold } from "./KeptFiles";

const file = (name: string) => new File([name], name);
/** What the form opened on: words this browser keeps, unless a test says otherwise. */
const opened = (over: Partial<Start> & { attached?: string[] } = {}): Start => ({ kind: "unsent", kept: true, ...over, draft: { attached: over.attached } as Start["draft"] });
beforeEach(() => {
  db.kept.clear();
  db.silent = false;
  db.wrote.length = 0;
  db.read.length = 0;
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

/** The page's side: what the piece hands back lands in the props, as state does. */
function open(over: Partial<FilesHold>) {
  const got = { files: undefined as File[] | undefined, photo: undefined as File | null | undefined, missing: [] as string[], fills: 0 };
  const props: FilesHold = { id: "host", start: opened(), changed: false, files: [], photo: null, onFill: () => (got.fills += 1), onFiles: (f) => (got.files = f), onPhoto: (p) => (got.photo = p), onMissing: (n) => (got.missing = n), ...over };
  const page = render(<KeptFiles {...props} />);
  return { got, again: (more: Partial<FilesHold>) => page.rerender(<KeptFiles {...props} {...more} />) };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("files and photo coming back", () => {
  it("a role only looked at leaves no copy, and its first change by hand does", async () => {
    db.kept.set("gate", { savedAt: 1, files: [file("cv.pdf")], photo: file("me.webp") });
    const page = open({ start: opened({ from: { key: "gate" } }) });
    await waitFor(() => expect(page.got.files?.map((f) => f.name)).toEqual(["cv.pdf"]));
    expect(page.got.photo?.name).toBe("me.webp");
    expect(page.got.fills).toBe(1); // the page is told it is being filled in, so this is no change of theirs
    page.again({ files: page.got.files, photo: page.got.photo });
    await settle();
    expect(db.wrote).toEqual([]);
    page.again({ files: page.got.files, photo: page.got.photo, changed: true });
    await waitFor(() => expect(db.wrote).toEqual(["host"]));
    expect(db.kept.get("host")?.files.map((f) => f.name)).toEqual(["cv.pdf"]);
  });

  it("this device's newer copy wins over what a private link brought, photo and files alike", async () => {
    const [newer, older] = [file("newer.webp"), file("older.webp")];
    db.kept.set("host", { savedAt: 1, files: [file("new.pdf")], photo: newer });
    const page = open({ start: opened({ kind: "draft" }), files: [file("old.pdf")], photo: older });
    await waitFor(() => expect(page.got.photo).toBe(newer));
    expect(page.got.files?.map((f) => f.name)).toEqual(["new.pdf"]);
  });

  it("the link's own stand when its words are the newer ones: nothing of this device's is put over them", async () => {
    db.kept.set("host", { savedAt: 1, files: [file("new.pdf")], photo: file("me.webp") });
    const page = open({ start: { kind: "server", draft: {} as Start["draft"] }, files: [], photo: null });
    await settle();
    await settle();
    expect([page.got.files, page.got.photo, db.read]).toEqual([undefined, undefined, []]);
  });

  it("with no words kept there is nothing to read, and with no file nothing to write; the first file is kept", async () => {
    const page = open({ start: null });
    page.again({ start: null, changed: true });
    await settle();
    expect([db.read, db.wrote]).toEqual([[], []]);
    page.again({ start: null, changed: true, files: [file("cv.pdf")] });
    await waitFor(() => expect(db.kept.get("host")?.files.map((f) => f.name)).toEqual(["cv.pdf"]));
    // Taken off again, it is taken out of the store too.
    page.again({ start: null, changed: true, files: [] });
    await waitFor(() => expect(db.kept.get("host")?.files).toEqual([]));
  });

  it("names a file the words speak of that did not come back", async () => {
    const page = open({ start: opened({ attached: ["cv.pdf"] }) });
    await waitFor(() => expect(page.got.missing).toEqual(["cv.pdf"]));
  });
});

describe("files kept before we knew who wrote", () => {
  const ANA = "ana@example.test", BEN = "ben@example.test", BARE = "apply-draft:v1:public:r-gate";
  const words = (why: string, email: string, at = "2026-12-20T09:00:00.000Z") => ({ ...toDraft({ step: 0, reached: 0, knowUs: [], why, name: "", email, about: { based: "", languages: "", story: "" }, selfKnowledge: "", links: [], aim: "", items: [], marks: {}, terms: { answers: {}, commitmentPct: null }, rampUp: false, practical: { timeZone: "", windows: [], earliestStart: "" }, pieceSuggestions: [], attached: ["cv.pdf"] }, new Date(at)) });
  const put = (key: string, d: object) => window.localStorage.setItem(key, JSON.stringify(d));

  it("under a name that does not say who, beside somebody else's proposal for the same role, are handed to nobody and asked for by name", async () => {
    put(BARE, words("Ben's own words", BEN));
    put(draftKey("r-gate", "", ANA), words("Ana's own words", ANA));
    db.kept.set(BARE, { savedAt: 1, files: [file("cv.pdf")], photo: file("ana.webp") });
    const { got } = open({ id: draftKey("r-gate", "", BEN), start: { kind: "draft", kept: true, draft: words("Ben's own words", BEN), from: { key: BARE } } });
    await waitFor(() => expect(got.missing).toEqual(["cv.pdf"]));
    expect(got.files).toBeUndefined();
    expect(got.photo).toBeUndefined();
    expect(db.read).not.toContain(BARE);
    // Control: with nobody else's beside it, they are whoever's words those are.
    window.localStorage.removeItem(draftKey("r-gate", "", ANA));
    cleanup();
    const again = open({ id: draftKey("r-gate", "", BEN), start: { kind: "draft", kept: true, draft: words("Ben's own words", BEN), from: { key: BARE } } });
    await waitFor(() => expect(again.got.files?.map((f) => f.name)).toEqual(["cv.pdf"]));
  });

  it("go under the proposal's own name as soon as they are read, with the words as they stood, and that copy goes", async () => {
    const [old, own] = [draftKey("r-gate", ""), draftKey("r-gate", "", ANA)];
    const began = words("Begun before signing in", ANA);
    put(old, began);
    db.kept.set(old, { savedAt: 1, files: [file("cv.pdf")], photo: file("me.webp") });
    const start: Start = { kind: "draft", kept: true, draft: began, from: { key: old } };
    const page = open({ id: own, start });
    await waitFor(() => expect(page.got.files).toHaveLength(1));
    expect(window.localStorage.getItem(old)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(own) as string)).toEqual(began);
    await waitFor(() => expect(Array.from(db.kept.keys())).toEqual([own]));
    expect([db.kept.get(own)?.files.map((f) => f.name), db.kept.get(own)?.photo?.name]).toEqual([["cv.pdf"], "me.webp"]);
  });

  it("never take the place of words typed since the proposal opened", async () => {
    const [old, own] = [draftKey("r-gate", ""), draftKey("r-gate", "", ANA)];
    const began = words("Begun before signing in", ANA);
    put(old, began);
    put(own, words("Carried on already", ANA, "2026-12-20T09:01:00.000Z"));
    const start: Start = { kind: "draft", kept: true, draft: began, from: { key: old } };
    open({ id: own, start, changed: true });
    await waitFor(() => expect(window.localStorage.getItem(old)).toBeNull());
    expect(window.localStorage.getItem(own)).toContain("Carried on already");
  });

  it("stay where they are while this browser cannot read them, and come along the next time it can", async () => {
    const [old, own] = [draftKey("r-gate", ""), draftKey("r-gate", "", ANA)];
    const began = words("Begun before signing in", ANA);
    const start: Start = { kind: "draft", kept: true, draft: began, from: { key: old } };
    put(old, began);
    db.kept.set(old, { savedAt: 1, files: [file("cv.pdf")], photo: file("me.webp") });
    db.silent = true;
    const page = open({ id: own, start });
    await waitFor(() => expect(page.got.missing).toEqual(["cv.pdf"]));
    expect(window.localStorage.getItem(old)).toContain("Begun before signing in");
    expect(db.kept.has(old)).toBe(true);
    cleanup();
    db.silent = false;
    const next = open({ id: own, start });
    await waitFor(() => expect(next.got.photo?.name).toBe("me.webp"));
    expect(window.localStorage.getItem(old)).toBeNull();
    await waitFor(() => expect(Array.from(db.kept.keys())).toEqual([own]));
  });

  it("stay where they are when the new name could not take them, or the page keeps nothing any more", async () => {
    const [old, own] = [draftKey("r-gate", ""), draftKey("r-gate", "", ANA)];
    const began = words("Begun before signing in", ANA);
    const start: Start = { kind: "draft", kept: true, draft: began, from: { key: old } };
    put(old, began);
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const page = open({ id: own, start });
    await waitFor(() => expect(page.got.missing).toEqual(["cv.pdf"]));
    full.mockRestore();
    expect(window.localStorage.getItem(old)).toContain("Begun before signing in");
    cleanup();
    // "Forget my answers", or signing out, while the files are being read.
    const gone = open({ id: own, start });
    gone.again({ id: null, start });
    await settle();
    await settle();
    expect(window.localStorage.getItem(own)).toBeNull();
    expect(window.localStorage.getItem(old)).toContain("Begun before signing in");
  });
});
