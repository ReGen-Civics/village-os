// @vitest-environment jsdom
/** The sealed books and the signals as people meet them: what a result may claim, and what a press sends. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NO_SEAL_BEFORE, accountCode, headerText, leavesOf, lineOf, pathsFor, rootOf, sealOf } from "@shared/hyphaSeal";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "tok" }));

import MyLinesCheck from "../MyLinesCheck";
import BooksPart from "./BooksPart";
import SignalsPart from "./SignalsPart";

let sent: Array<{ url: string; method: string; body: any; auth: string }>;
function serve(answers: Record<string, unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    sent.push({ url: u, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null, auth: new Headers(init?.headers).get("authorization") ?? "" });
    const body = u in answers ? answers[u] : {};
    return { ok: body !== null, status: body === null ? 500 : 200, json: async () => body };
  }));
}
beforeEach(() => { sent = []; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const seal = { id: "s1", moon: "lunar-7", until: "2026-12-01T00:00:00.000Z", rows: 4, seal: "a".repeat(64), words: `Village books, lunar-7. Seal: ${"a".repeat(64)}`, publishedRef: null };

describe("the sealed books, for stewards", () => {
  const books = { on: true, moduleOn: true, seals: [seal] };

  it("claims nothing about the ledger until it was checked, and names what is wrong", async () => {
    serve({ "/api/admin/hypha/books": books, "/api/admin/hypha/books/check": { ok: false, waiting: 2, moons: [{ id: "s1", moon: "lunar-7", file: [], changed: ["led-1"], missing: ["led-2"] }] } });
    render(<BooksPart />);
    await screen.findByText(/lunar-7, up to/);
    expect(screen.queryByText(/still what it was/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Check every seal" }));
    await screen.findByText("lunar-7: 1 changed, 1 gone (led-1, led-2)");
    expect(screen.queryByText(/still what it was/)).toBeNull();
    expect(screen.getByText(/go in the next seal: 2/)).toBeInTheDocument();
    expect(sent.every((s) => s.auth === "Bearer tok")).toBe(true);
  });

  it("saves which agreement carries a seal, and only when something was typed", async () => {
    serve({ "/api/admin/hypha/books": books });
    render(<BooksPart />);
    const field = await screen.findByLabelText("The agreement on Hypha that carries it");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(field, "512");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toContainEqual({ url: "/api/admin/hypha/books/s1/published", method: "POST", body: { ref: "512" }, auth: "Bearer tok" }));
  });

  it("offers no sealing while it is off, and keeps what is sealed in reach", async () => {
    serve({ "/api/admin/hypha/books": { ...books, on: false } });
    render(<BooksPart />);
    await screen.findByText(/This is off/);
    expect(screen.queryByRole("button", { name: "Seal closed moons now" })).toBeNull();
    expect(screen.getByRole("button", { name: "Download the file" })).toBeEnabled();
  });
});

describe("the signals, for stewards", () => {
  const view = { on: true, moduleOn: true, space: null, hasKey: false, kinds: { decision: true, season: false, moon: false, quest: false }, signals: [
    { id: "g1", kind: "decision", state: "gave_up", title: "A decision passed", attempts: 9, lastError: "status:401", url: null, createdAt: "2026-12-01T00:00:00.000Z" },
  ] };

  it("says what is missing, why one did not go, and switches a kind through its own dial", async () => {
    serve({ "/api/admin/hypha/signals": view });
    render(<SignalsPart />);
    await screen.findByText(/Set your Hypha address first/);
    expect(screen.getByText(/Hypha gives your space a key/)).toBeInTheDocument();
    expect(screen.getByText(/Hypha refused the key/)).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("A moon closed"));
    await waitFor(() => expect(sent).toContainEqual({ url: "/api/admin/variables/hypha.signal_moons", method: "PUT", body: { value: "true" }, auth: "Bearer tok" }));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(sent.some((s) => s.url === "/api/admin/hypha/signals/g1/again" && s.method === "POST")).toBe(true));
  });
});

describe("check my lines", () => {
  async function lines(amount = "250") {
    const account = "mem:me";
    const code = await accountCode("salt", account);
    const row = lineOf({ id: "led-1", at: "2026-11-02T00:00:00.000Z", from: "sys:mint", to: code, token: "beans", amount: "250", key: "k" });
    const leaves = await leavesOf([["s", row]]);
    const header = headerText({ moon: "lunar-7", until: "2026-12-01T00:00:00.000Z", rows: 1, root: await rootOf(leaves), previous: NO_SEAL_BEFORE });
    return { moons: [{ moon: "lunar-7", header, seal: await sealOf(header), publishedRef: "https://app.hypha.earth/x", account, codeSalt: "salt", lines: [{ salt: "s", line: row.replace('"250"', `"${amount}"`), path: (await pathsFor(leaves, [0]))[0] }] }], tokens: { beans: { name: "Beans", decimals: 2 } } };
  }

  it("draws nothing for a member no seal holds a line of", async () => {
    serve({ "/api/hypha/books/me": { moons: 0 } });
    const { container } = render(<MyLinesCheck />);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });

  it("works it out in the browser and shows the lines", async () => {
    serve({ "/api/hypha/books/me": { moons: 1 }, "/api/hypha/books/me/lines": await lines() });
    render(<MyLinesCheck />);
    await userEvent.click(await screen.findByRole("button", { name: "Check my lines" }));
    await screen.findByText("All 1 of your lines are in the sealed books, unchanged.");
    expect(screen.getByText(/2\.50? Beans came to you/)).toBeInTheDocument();
    expect(screen.getByText("Compare it on Hypha")).toHaveAttribute("href", "https://app.hypha.earth/x");
  });

  it("does not take the server's word for a line that was altered", async () => {
    serve({ "/api/hypha/books/me": { moons: 1 }, "/api/hypha/books/me/lines": await lines("900") });
    render(<MyLinesCheck />);
    await userEvent.click(await screen.findByRole("button", { name: "Check my lines" }));
    await screen.findByText(/1 of your 1 lines do not match the seal/);
  });
});
