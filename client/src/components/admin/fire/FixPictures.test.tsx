// @vitest-environment jsdom
/**
 * THE BUILDER'S BEFORE AND AFTER PICTURES ON THE CARD (docs/FIX_DESK_SPEC.md 7b), drawn through the real board:
 *
 *   - the board's first draw fetches no picture, and nor does a card that is not Being built;
 *   - an open card Being built asks the admin-only list, then each picture, and draws Before then After with captions
 *     as text; a press opens one larger and Next goes through them;
 *   - Looks right and Not yet (which needs its sentence) send exactly the verdict, and the card says what the server
 *     answered: the kept verdict, or the server's own refusal;
 *   - no picture: nothing is drawn, and no act is offered.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import FixesView from "./FixesView";
import { readPictures, reviewSaid } from "./fixPicturesModel";

const ROW = {
  id: "fb-build-1",
  kind: "bug",
  title: "The wall is empty",
  detail: "Nothing shows after a week.",
  status: "planned",
  work_state: "in_review",
  work_ref: "o/r#12",
  judge_lane: "green",
  accepted_how: "person",
  created_at: "2026-12-01T10:00:00.000Z",
  submitted_by: "m-ana",
  submitter_name: "Ana",
  notes: [],
  answers: [],
};
const WAITING = { ...ROW, id: "fb-wait-1", status: "new", work_state: null, work_ref: null };

type Calls = Array<{ url: string; method: string; body: unknown }>;

function serve(opts: { pictures?: unknown[]; review?: unknown; measure?: unknown; claimedBy?: unknown; answer?: { status: number; body: unknown } } = {}): Calls {
  const calls: Calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const u = String(url);
      calls.push({ url: u, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : null });
      if (u.endsWith("/admin/feedback")) return new Response(JSON.stringify({ items: [ROW, WAITING], totals: { all: 2 }, relayOn: false, relayDialOn: false, hubConfigured: true, desk: { on: true, greenLane: "hold" } }), { status: 200 });
      if (/\/pictures$/.test(u)) return new Response(JSON.stringify({ pictures: opts.pictures ?? [], review: opts.review ?? null, measure: opts.measure ?? null, claimedBy: opts.claimedBy ?? null }), { status: 200 });
      // Bytes with a type header, never a Blob: on Node 22 (CI) a Response refuses this environment's own Blob
      // ("object.stream is not a function"), so every picture read as failed there while Node 25 let it through.
      if (/\/pictures\/[^/]+$/.test(u)) return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "Content-Type": "image/png" } });
      if (u.endsWith("/review")) return new Response(JSON.stringify(opts.answer?.body ?? {}), { status: opts.answer?.status ?? 200 });
      return new Response("{}", { status: 404 });
    }),
  );
  return calls;
}

const TWO = [
  { id: "fdp-2", which: "after", caption: "The wall with three cards", attachedBy: "github:o/r#9", at: "x" },
  { id: "fdp-1", which: "before", caption: "<b>The empty wall</b>", attachedBy: "github:o/r#9", at: "x" },
];

beforeEach(() => {
  let n = 0;
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => `blob:pic-${++n}`, revokeObjectURL: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pictureCalls = (calls: Calls) => calls.filter((c) => c.url.includes("/pictures"));

describe("the builder's pictures on the card", () => {
  it("the board's first draw asks for no picture at all", async () => {
    const calls = serve({ pictures: TWO });
    const { container } = render(<FixesView token="t" open={null} onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-col="building"]')).not.toBeNull());
    expect(pictureCalls(calls)).toEqual([]);
  });

  it("a card that is not Being built asks for none either", async () => {
    const calls = serve({ pictures: TWO });
    const { container } = render(<FixesView token="t" open="fb-wait-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-open="fb-wait-1"]')).not.toBeNull());
    expect(pictureCalls(calls)).toEqual([]);
    expect(container.querySelector("[data-fixes-pictures]")).toBeNull();
  });

  it("an open card Being built draws Before then After with captions as text, and opens one larger on a press", async () => {
    const calls = serve({ pictures: TWO });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelectorAll("[data-fixes-pic]").length).toBe(2));
    expect(pictureCalls(calls).map((c) => c.url.replace(/^.*\/feedback\//, ""))).toEqual(["fb-build-1/pictures", "fb-build-1/pictures/fdp-1", "fb-build-1/pictures/fdp-2"]);
    const items = Array.from(container.querySelectorAll("[data-fixes-strip] > li"));
    expect(items.map((li) => li.getAttribute("data-side"))).toEqual(["before", "after"]);
    expect(items[0].querySelector(".fx-pic-caption")!.textContent).toBe("<b>The empty wall</b>");
    expect(items[0].querySelector("b")).toBeNull();
    fireEvent.click(container.querySelector('[data-fixes-pic="fdp-1"]')!);
    expect(container.querySelector("[data-fixes-pic-large]")!.getAttribute("data-fixes-pic-large")).toBe("fdp-1");
    fireEvent.click(container.querySelector('[data-fixes-pic-step="next"]')!);
    expect(container.querySelector("[data-fixes-pic-large]")!.getAttribute("data-fixes-pic-large")).toBe("fdp-2");
    fireEvent.click(container.querySelector("[data-fixes-pic-close]")!);
    expect(container.querySelector("[data-fixes-pic-large]")).toBeNull();
    expect(container.querySelector("[data-fixes-review-hint]")!.textContent).toContain("This tells the builder what you saw. Landing the work is a separate step.");
  });

  it("the hint under the box says plainly who reads the sentence: the builder, and anyone reading the public issue (decision A)", async () => {
    serve({ pictures: TWO });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fixes-review-hint]")).not.toBeNull());
    const hint = container.querySelector("[data-fixes-review-hint]")!.textContent!;
    expect(hint).toContain("The builder reads it, and so does anyone reading the public issue on GitHub, so leave out anyone's name.");
    // The reporter does not read it (decision B), and the card no longer says so.
    expect(hint).not.toMatch(/person who reported it/);
  });

  it("shows the builder's own measure beside the pictures, in plain words, as the builder's word (fix 6)", async () => {
    serve({ pictures: TWO, measure: { files: 3, lines: 41, migration: false } });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fixes-measure]")).not.toBeNull());
    expect(container.querySelector("[data-fixes-measure]")!.textContent).toBe("The builder says: 3 files, 41 changed lines, no change to the database.");
    cleanup();
    serve({ pictures: TWO, measure: { files: 1, lines: 1, migration: true } });
    const again = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(again.container.querySelector("[data-fixes-measure]")).not.toBeNull());
    expect(again.container.querySelector("[data-fixes-measure]")!.textContent).toBe("The builder says: 1 file, 1 changed line, with a change to the database.");
  });

  it("names the builder who claimed the order beside its pictures, as text (fix 5: one desk key, many builders)", async () => {
    serve({ pictures: TWO, claimedBy: "github:o/r#9 <b>x</b>" });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fixes-claimed]")).not.toBeNull());
    expect(container.querySelector("[data-fixes-claimed]")!.textContent).toBe("The builder who claimed it: github:o/r#9 <b>x</b>");
    expect(container.querySelector("[data-fixes-claimed] b")).toBeNull();
  });

  it("a measure with no pictures is still shown, and no act is offered", async () => {
    serve({ pictures: [], measure: { files: 2, lines: 9, migration: false } });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector("[data-fixes-measure]")).not.toBeNull());
    expect(container.querySelector('[data-fixes-act="looks-right"]')).toBeNull();
    expect(container.querySelector("[data-fixes-strip]")).toBeNull();
  });

  it("Looks right sends that verdict alone, and the card says what the server kept", async () => {
    const calls = serve({ pictures: TWO, answer: { status: 200, body: { success: true, noted: true, review: { verdict: "looks_right", note: null, at: "2026-12-04T10:00:00.000Z" } } } });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-act="looks-right"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-fixes-act="looks-right"]')!);
    await waitFor(() => expect(container.querySelector("[data-fixes-review-said]")).not.toBeNull());
    expect(calls.filter((c) => c.url.endsWith("/review")).map((c) => [c.method, c.body])).toEqual([["POST", { verdict: "looks_right" }]]);
    expect(container.querySelector("[data-fixes-review-said]")!.textContent).toBe("Kept: Looks right. The builder reads it on its order.");
    expect(container.querySelector("[data-fixes-review]")!.getAttribute("data-fixes-review")).toBe("looks_right");
  });

  it("Not yet waits for its sentence, sends it, and a refusal says the server's own words", async () => {
    const calls = serve({ pictures: TWO, answer: { status: 409, body: { error: "This report is not being built right now, so there is nothing to look at. Reload the board.", reason: "not_building" } } });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-fixes-act="not-yet"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-fixes-act="not-yet"]')!);
    const send = container.querySelector('[data-fixes-send="not-yet"]') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(container.querySelector("[data-fixes-not-yet]")!, { target: { value: "The after picture still shows the empty wall." } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(container.querySelector('[data-fixes-review-said="no"]')).not.toBeNull());
    expect(calls.filter((c) => c.url.endsWith("/review")).map((c) => c.body)).toEqual([{ verdict: "not_yet", note: "The after picture still shows the empty wall." }]);
    expect(container.querySelector('[data-fixes-review-said="no"]')!.textContent).toBe("This report is not being built right now, so there is nothing to look at. Reload the board.");
  });

  it("with no picture, nothing is drawn and no act is offered", async () => {
    const calls = serve({ pictures: [] });
    const { container } = render(<FixesView token="t" open="fb-build-1" onOpen={() => {}} />);
    await waitFor(() => expect(pictureCalls(calls).length).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector("[data-fixes-pictures]")).toBeNull();
    expect(container.querySelector('[data-fixes-act="looks-right"]')).toBeNull();
  });

  it("reads only the shapes it knows", () => {
    expect(readPictures({})).toBeNull();
    expect(readPictures({ pictures: [{ id: "a", which: "during" }, { id: 3, which: "before" }, { id: "b", which: "after", caption: " " }], review: { verdict: "ship" } })).toEqual({ pictures: [{ id: "b", which: "after", caption: null }], review: null, measure: null, claimedBy: null });
    expect(readPictures({ pictures: [], measure: { files: 2, lines: 5, migration: true } })!.measure).toEqual({ files: 2, lines: 5, migration: true });
    for (const bad of [{ files: "2", lines: 5, migration: true }, { files: 2, lines: -1, migration: false }, { files: 2, lines: 5 }, "3 files"]) expect(readPictures({ pictures: [], measure: bad })!.measure).toBeNull();
    expect(reviewSaid({ success: false, review: { verdict: "looks_right" } })).toBeNull();
    expect(reviewSaid({ success: true, review: { verdict: "not_yet", note: "x", at: "t" } })).toEqual({ verdict: "not_yet", note: "x", at: "t" });
  });
});
