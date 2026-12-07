/**
 * THE GUIDE'S QUESTIONS (spec 2.2 step 3, 5.1): its reply is read only when it has the right shape, at most two
 * questions are kept, and anything else (a refusal, an error, a strange body, a network failure, silence) is null:
 * the fallback, today's form.
 */
import { describe, expect, it, vi } from "vitest";
import { askGuide, readGuideReply, UNDERSTAND_PATH } from "./askGuide";

const res = (status: number, body: unknown) => ({ status, ok: status === 200, json: async () => body }) as Response;
const good = { kind: "bug", title: " Map blank ", understood: "The map draws nothing.", questions: ["One?", "", 3, "Two?", "Three?"] };

describe("readGuideReply", () => {
  it("keeps a reply of the right shape, trimmed, with at most two questions", () => {
    expect(readGuideReply(good)).toEqual({ kind: "bug", title: "Map blank", understood: "The map draws nothing.", questions: ["One?", "Two?"] });
  });
  it.each([
    ["the fallback", { fallback: true }],
    ["an unknown kind", { ...good, kind: "rant" }],
    ["no title", { ...good, title: "  " }],
    ["no read-back", { ...good, understood: 4 }],
    ["nothing", null],
    ["a string", "hello"],
  ])("returns null for %s", (_, body) => {
    expect(readGuideReply(body)).toBeNull();
  });
  it("reads missing questions as none", () => {
    expect(readGuideReply({ kind: "idea", title: "t", understood: "u" })?.questions).toEqual([]);
  });
});

describe("askGuide", () => {
  it("posts the words, the page and the answers, and returns the reply", async () => {
    const fetcher = vi.fn(async () => res(200, good));
    const r = await askGuide({ words: "w", pagePath: "/p", answers: [{ q: "a", a: "b" }] }, { fetcher });
    expect(r?.title).toBe("Map blank");
    const [path, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe(UNDERSTAND_PATH);
    expect(JSON.parse(String(init.body))).toEqual({ words: "w", pagePath: "/p", answers: [{ q: "a", a: "b" }] });
  });
  it.each([401, 429, 500, 201])("treats a %s as the fallback", async (status) => {
    expect(await askGuide({ words: "w", pagePath: "/" }, { fetcher: async () => res(status, good) })).toBeNull();
  });
  it("treats a body that is not JSON as the fallback", async () => {
    const fetcher = async () => ({ status: 200, ok: true, json: async () => { throw new Error("no"); } }) as unknown as Response;
    expect(await askGuide({ words: "w", pagePath: "/" }, { fetcher })).toBeNull();
  });
  it("treats a network failure as the fallback", async () => {
    expect(await askGuide({ words: "w", pagePath: "/" }, { fetcher: async () => { throw new TypeError("Failed to fetch"); } })).toBeNull();
  });
  it("gives up after the wait and aborts the request", async () => {
    let signal: AbortSignal | undefined;
    const fetcher = vi.fn((_: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    expect(await askGuide({ words: "w", pagePath: "/" }, { fetcher, wait: 20 })).toBeNull();
    expect(signal?.aborted).toBe(true);
  });
});
