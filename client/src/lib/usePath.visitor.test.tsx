// @vitest-environment jsdom
/**
 * THE PATH LINE ASKS FOR A VISITOR'S APPLICATIONS ONLY WHEN THERE IS A PROFILE TO READ (QA, 9 Dec 2026; the lead,
 * 10 Dec 2026). Signed out, the path line (RootLine) asked GET /api/visitor/me on every page, and every reader
 * without a proved address was answered 401: the live probe of /roles and a role page, signed out, logged it on
 * both. It is now asked only when the entrance says this device is a verified visitor.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: session.user, loading: false }) }));
vi.mock("@/lib/gameApi", () => ({ fetchGameMe: vi.fn(async () => ({ path: null })) }));
// The read waits for the first view (lib/afterFirstView.ts). Here that moment is the test's to give.
const firstView = vi.hoisted(() => ({ done: Promise.resolve() as Promise<void> }));
vi.mock("@/lib/afterFirstView", () => ({ firstViewDone: () => firstView.done }));

let entrance: unknown;
let asked: string[];

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await new Promise((done) => setTimeout(done, 0));
  });
}

/**
 * A fresh copy of the hook and the status it reads, since both remember their answers for the page load. The visitor's read
 * is a file of its own that the hook fetches once it is drawn: it is waited for here, so on a busy machine it can never
 * arrive, and ask, while the next test is counting.
 */
async function freshHook() {
  vi.resetModules();
  const { usePathState } = await import("./usePath");
  const hook = renderHook(() => usePathState());
  await act(async () => void (await import("./visitorPathRead")));
  return hook;
}

// The hook loads its reader lazily, and the first load of a run takes longer than `settle` waits: without this the
// first test's read was still on its way when the second began, and asked the second test's server.
beforeAll(async () => {
  await import("./visitorPathRead");
});

beforeEach(() => {
  firstView.done = Promise.resolve();
  session.user = null;
  asked = [];
  entrance = { required: true, entered: false, verifiedVisitor: false };
  document.cookie = "vos_gate=1; path=/";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      asked.push(String(url));
      if (url === "/api/entrance") return new Response(JSON.stringify(entrance), { status: 200 });
      if (url === "/api/visitor/me") return new Response(JSON.stringify({ profile: { applications: [{ id: "a1", status: "confirmed" }] } }), { status: 200 });
      return new Response("{}", { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = "vos_gate=; path=/; max-age=0";
});

describe("the path line, signed out", () => {
  it("does not ask for a visitor profile in front of the entrance, and still shows the visitor's path", async () => {
    const { result } = await freshHook();
    await settle();
    expect(asked).not.toContain("/api/visitor/me");
    expect(result.current.known).toBe(true);
    expect(result.current.path?.visitor).toBe(true);
  });

  it("asks nothing until the first view is done, and shows the visitor's path meanwhile (page speed, 18 Dec 2026)", async () => {
    entrance = { required: true, entered: true, verifiedVisitor: true };
    let drawn!: () => void;
    firstView.done = new Promise<void>((r) => (drawn = r));
    const { result } = await freshHook();
    await settle();
    expect(asked).toEqual([]);
    expect(result.current.known).toBe(true);
    expect(result.current.path?.visitor).toBe(true);
    drawn();
    await settle();
    expect(asked).toEqual(["/api/entrance", "/api/visitor/me"]);
  });

  it("does not ask for an entered visitor whose address is not proved", async () => {
    entrance = { required: true, entered: true, verifiedVisitor: false };
    await freshHook();
    await settle();
    expect(asked).toEqual(["/api/entrance"]);
  });

  it("does not ask where the village keeps no entrance: no visitor profile exists there", async () => {
    document.cookie = "vos_gate=; path=/; max-age=0";
    await freshHook();
    await settle();
    expect(asked).toEqual([]);
  });

  it("CONTROL: asks a verified visitor, whose confirmed application then reaches the path", async () => {
    entrance = { required: true, entered: true, verifiedVisitor: true };
    await freshHook();
    await settle();
    expect(asked).toEqual(["/api/entrance", "/api/visitor/me"]);
  });
});

describe("the path line, signed in", () => {
  it("never asks for a visitor profile or the entrance", async () => {
    session.user = { id: "u1" };
    await freshHook();
    await settle();
    expect(asked).toEqual([]);
  });
});
