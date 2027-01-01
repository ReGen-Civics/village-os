// @vitest-environment jsdom
/**
 * THE FORM'S HOLD ON THE FILES THIS DEVICE KEEPS (KeptFiles.ts): read back once, kept only from the first change by hand,
 * and the newer side wins whole: its files, and its photo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

const db = vi.hoisted(() => ({ kept: new Map<string, { savedAt: number; files: File[]; photo: File | null }>(), wrote: [] as string[], read: [] as string[] }));
vi.mock("./applyFiles", () => ({
  readFiles: async (key: string) => (db.read.push(key), db.kept.get(key) ?? null),
  keepFiles: async (key: string, files: File[], photo: File | null) => {
    db.wrote.push(key);
    db.kept.set(key, { savedAt: 1, files: [...files], photo });
    return true;
  },
}));

import type { Start } from "./applyStart";
import { KeptFiles, type FilesHold } from "./KeptFiles";

const file = (name: string) => new File([name], name);
/** What the form opened on: words this browser keeps, unless a test says otherwise. */
const opened = (over: Partial<Start> & { attached?: string[] } = {}): Start => ({ kind: "unsent", kept: true, ...over, draft: { attached: over.attached } as Start["draft"] });
beforeEach(() => {
  db.kept.clear();
  db.wrote.length = 0;
  db.read.length = 0;
});
afterEach(cleanup);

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
