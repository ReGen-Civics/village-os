// @vitest-environment jsdom
/**
 * A PRIVATE LINK BELONGS TO ITS ROLE (useSaveLater.ts, applySaveLater.ts): another role starts with none, coming back finds
 * the first, a send takes only its own copy with it, and every new link is sent all of its files.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useSaveLater } from "./useSaveLater";

let calls: Array<{ url: string; body: any }> = [];
let drafts = 0;
let refuse = false;
beforeEach(() => {
  calls = [];
  drafts = 0;
  refuse = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      const body = init?.body instanceof FormData ? Object.fromEntries(init.body.entries()) : JSON.parse(String(init?.body));
      calls.push({ url, body });
      if (url === "/api/open-proposals/parts") return json({ id: `up-${calls.length}`, size: 3 });
      if (url === "/api/application-drafts") {
        if (refuse) return json({ error: "gone" }, 404);
        const token = body.token ?? String.fromCharCode(65 + drafts++).repeat(43);
        const files = [...body.files.keep, ...body.files.parts].map((id: string) => ({ id: id.startsWith("df-") ? id : `df-${token[0]}`, name: "cv.pdf", size: 3 }));
        return json({ token, savedAt: "2026-12-20T09:00:00.000Z", files, emailed: "none" });
      }
      return json({ ok: true });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const cv = new File(["cv"], "cv.pdf", { type: "application/pdf" });
const saving = (roleId: string) => ({ roleId, step: 1, draft: {}, email: "", name: "", locale: "en", files: [cv] });
const saves = () => calls.filter((c) => c.url === "/api/application-drafts").map((c) => c.body);
const [A, B] = ["A".repeat(43), "B".repeat(43)];
const openPage = () => renderHook(({ role }) => useSaveLater("", role), { initialProps: { role: "r-gate" as string | null } });

describe("one private link for each role", () => {
  it("a second role has no link and no Saved line until it is saved, then a link of its own with every file; the first keeps its own", async () => {
    const page = openPage();
    await act(async () => void (await page.result.current.save(saving("r-gate"))));
    expect(page.result.current.stateOf("r-gate").saved?.token).toBe(A);
    expect(window.location.hash).toBe(`#resume=${A}`);

    page.rerender({ role: "r-host" });
    act(() => page.result.current.show("r-host"));
    expect(page.result.current.stateOf("r-host")).toMatchObject({ saved: null, url: null });
    expect(window.location.hash).toBe("");

    await act(async () => void (await page.result.current.save(saving("r-host"))));
    // A new link, not the first one written over, and the file was sent again for it.
    expect(saves()[1]).toMatchObject({ roleId: "r-host", files: { keep: [] } });
    expect(saves()[1].token).toBeUndefined();
    expect(saves()[1].files.parts).toHaveLength(1);
    expect(page.result.current.stateOf("r-host").saved?.token).toBe(B);

    page.rerender({ role: "r-gate" });
    act(() => page.result.current.show("r-gate"));
    expect(window.location.hash).toBe(`#resume=${A}`);
    // Saving the first again names its own draft and the file that draft already holds.
    await act(async () => void (await page.result.current.save(saving("r-gate"))));
    expect(saves()[2]).toMatchObject({ token: A, files: { keep: ["df-A"], parts: [] } });
  });

  it("a send takes only its own role's copy, and its link out of the address", async () => {
    const page = openPage();
    await act(async () => void (await page.result.current.save(saving("r-gate"))));
    page.rerender({ role: "r-host" });
    await act(async () => void (await page.result.current.save(saving("r-host"))));
    act(() => page.result.current.discard("r-host"));
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/application-drafts/discard").map((c) => c.body.token)).toEqual([B]));
    expect(window.location.hash).toBe("");
    expect(page.result.current.stateOf("r-host").saved).toBeNull();
    expect(page.result.current.stateOf("r-gate").saved?.token).toBe(A);
  });

  it("forgetting takes the link out of the address and keeps it out, on every role, until they save again", async () => {
    const page = openPage();
    await act(async () => void (await page.result.current.save(saving("r-gate"))));
    act(() => page.result.current.leaveAddress());
    expect(window.location.hash).toBe("");
    act(() => page.result.current.show("r-gate"));
    expect(window.location.hash).toBe("");
    await act(async () => void (await page.result.current.save(saving("r-gate"))));
    expect(window.location.hash).toBe(`#resume=${A}`);
  });

  it("a save that ends after they went on to another role leaves the address alone", async () => {
    const page = openPage();
    let saved: Promise<boolean> | undefined;
    act(() => void (saved = page.result.current.save(saving("r-gate"))));
    page.rerender({ role: "r-host" });
    await act(async () => expect(await saved).toBe(true));
    expect(window.location.hash).toBe("");
    expect(page.result.current.stateOf("r-gate").saved?.token).toBe(A);
  });

  it("a copy the server no longer keeps says so on its own role, and the next save starts a new link with its files", async () => {
    const page = openPage();
    await act(async () => void (await page.result.current.save(saving("r-gate"))));
    refuse = true;
    await act(async () => expect(await page.result.current.save(saving("r-gate"))).toBe(false));
    expect(page.result.current.stateOf("r-gate").problem).toMatchObject({ ok: false, error: "gone" });
    expect(page.result.current.stateOf("r-host").problem).toBeNull();
    refuse = false;
    await act(async () => expect(await page.result.current.save(saving("r-gate"))).toBe(true));
    expect(saves()[2].token).toBeUndefined();
    expect(saves()[2].files.parts).toHaveLength(1);
  });
});
