// @vitest-environment jsdom
/**
 * wordsApi.ts is the one file the screens import the other lanes through. The rules themselves are tested where they live
 * (shared/uiWords.test.ts); this proves the screens see the REAL ones, with the real box keys, and that each route's
 * answer is read the way the server sends it (server/routes/uiWords.ts): `{ row }` for a save, `{ error, code }` for a refusal.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({ gameFetch: (...a: unknown[]) => net.fetch(...a), authToken: () => "t1" }));

import * as shared from "@shared/uiWords";
import { editable, fromFields, getMessage, saveWords, toFields, publishNow, type Compiled } from "./wordsApi";

const answer = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

const sentence: Compiled = ["You have ", ["count", "plural", { one: ["#", " report"], other: ["#", " reports"] }], " waiting"];

describe("the shared rules, as the screens see them", () => {
  it("is the same function the server runs", () => {
    expect(editable).toBe(shared.editable);
    expect(fromFields).toBe(shared.fromFields);
  });
  it("draws the text before and after a plural as boxes of their own", () => {
    expect(toFields(sentence, sentence).map((f) => f.key)).toEqual(["pre", "b:one", "b:other", "post"]);
  });
  it("keeps a plain message to one box called text", () => {
    expect(toFields(["Send your idea"], ["Send your idea"])).toEqual([{ key: "text", label: "Words", text: "Send your idea" }]);
  });
  it("lets another language arrange the sentence its own way when told the locale", () => {
    const r = fromFields([{ key: "b:other", label: "other", text: "# informes" }, { key: "b:one", label: "one", text: "# informe" }, { key: "pre", label: "Before", text: "Tiene " }], sentence, { locale: "es" });
    expect(r.ok).toBe(true);
  });
});

describe("the routes", () => {
  beforeEach(() => net.fetch.mockReset());
  it("reads a save's answer as { row }", async () => {
    net.fetch.mockResolvedValue(answer(200, { row: { id: "uw-1" } }));
    const r = await saveWords({ id: "aaa111", locale: "en", words: ["Hi"], pagePath: "/" });
    expect(r.ok && r.data.row.id).toBe("uw-1");
  });
  it("reads a refusal as its sentence and its code", async () => {
    net.fetch.mockResolvedValue(answer(422, { error: "Put it back.", code: "missing_fixed" }));
    const r = await saveWords({ id: "aaa111", locale: "en", words: ["Hi"], pagePath: "/" });
    expect(r).toEqual({ ok: false, status: 422, error: "Put it back.", code: "missing_fixed" });
  });
  it("gives a plain sentence when the server cannot be reached", async () => {
    net.fetch.mockImplementationOnce(async () => {
      throw new TypeError("Failed to fetch");
    });
    const r = await publishNow();
    expect(!r.ok && r.code).toBe("no_answer");
    expect(!r.ok && r.error.length > 0).toBe(true);
  });
  it("asks for a message by its id, carried safely in the address", async () => {
    net.fetch.mockResolvedValue(answer(200, { id: "a/b" }));
    await getMessage("a/b");
    expect(net.fetch).toHaveBeenCalledWith("/api/words-desk/message/a%2Fb", {});
  });
});
