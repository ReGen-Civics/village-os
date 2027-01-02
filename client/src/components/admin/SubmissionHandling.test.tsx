// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SubmissionHandling from "./SubmissionHandling";
import { setUndoWaitMs } from "./adminUndo";
import { act, cleanup } from "@testing-library/react";
import { isSnoozed, nextWeek, snoozeUntil } from "./adminSnooze";

const fetchMock = vi.fn();

async function flushUndo() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

afterEach(cleanup);
beforeEach(() => {
  setUndoWaitMs(0);
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/feedback") && (!init || init.method === undefined)) return { ok: true, json: async () => ({ on: true }) };
    if (String(url).endsWith("/hand-targets")) return { ok: true, json: async () => ({ people: [{ id: "u2", name: "Nia" }], roles: [] }) };
    if (String(url).endsWith("/handling")) return { ok: true, json: async () => ({ ok: true, toldSera: true, sentence: "Saved here, and the reason was sent on to Sera." }) };
    if (init?.method === "DELETE") return { ok: true, json: async () => ({}) };
    if (String(url).endsWith("/status")) return { ok: true, json: async () => ({}) };
    return { ok: true, json: async () => ({}) };
  });
});

const row = { id: "sub-1", type: "contact", data: { name: "Ada", seraTaskId: "task-9" } };

describe("Put back to new, in the one status system", () => {
  const draw = (status?: string, onChanged = vi.fn()) => {
    render(<SubmissionHandling password="tok" submission={{ ...row, status }} onChanged={onChanged} oneSystem />);
    return onChanged;
  };
  const back = () => screen.queryByRole("button", { name: "Put back to new" });

  it("is offered on a form that has moved, and never on a new one", () => {
    draw();
    expect(back()).toBeNull();
    cleanup();
    draw("reviewing");
    expect(back()).toBeTruthy();
  });

  it("sets the status back, ends the wait that hid the form here, and keeps no reason", async () => {
    snoozeUntil("sub-1", nextWeek());
    const onChanged = draw("reviewing");
    await userEvent.click(back()!);
    const put = fetchMock.mock.calls.find((c) => c[1]?.method === "PUT");
    expect(String(put?.[0])).toMatch(/\/admin\/submissions\/sub-1\/status$/);
    expect(JSON.parse(String(put?.[1].body))).toEqual({ status: "new" });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).endsWith("/handling"))).toBe(false);
    expect(isSnoozed("sub-1")).toBe(false);
    expect(onChanged).toHaveBeenCalled();
  });

  it("says what it leaves as it is, on a form that was answered", () => {
    draw("accepted");
    expect(screen.getByText(/A message already sent, a membership or a welcome already given stays\./)).toBeTruthy();
  });

  it("is not in the old admin, which keeps its own picker", () => {
    render(<SubmissionHandling password="tok" submission={{ ...row, status: "accepted" }} onChanged={vi.fn()} />);
    expect(back()).toBeNull();
  });
});

describe("submission reasons", () => {
  it("asks why before removing, then keeps the reason and removes the request", async () => {
    const onChanged = vi.fn();
    render(<SubmissionHandling password="tok" submission={row} onChanged={onChanged} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByText("Why remove it?")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Remove it" }));
    await flushUndo();
    const handling = fetchMock.mock.calls.find((c) => String(c[0]).endsWith("/handling"));
    expect(handling).toBeTruthy();
    const sent = JSON.parse(String(handling?.[1].body));
    expect(sent.action).toBe("remove");
    expect(sent.reason).toBe("already_done");
    expect(sent.share).toBe(true);
    expect(fetchMock.mock.calls.some((c) => c[1]?.method === "DELETE")).toBe(true);
    expect(onChanged).toHaveBeenCalled();
    expect(localStorage.getItem("admin.handledToday")).toContain("count");
  });

  it("hands a request on without deleting it", async () => {
    render(<SubmissionHandling password="tok" submission={row} onChanged={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Redirect" }));
    expect(await screen.findByRole("option", { name: "Nia" })).toBeTruthy();
    await userEvent.selectOptions(screen.getByRole("combobox"), "p:u2");
    await userEvent.click(screen.getByRole("button", { name: "Hand it on" }));
    await flushUndo();
    const handling = fetchMock.mock.calls.find((c) => String(c[0]).endsWith("/handling") && c[1]?.method === "POST");
    const sent = JSON.parse(String(handling?.[1].body));
    expect(sent.action).toBe("redirect");
    expect(sent.toUserId).toBe("u2");
    expect(fetchMock.mock.calls.some((c) => c[1]?.method === "DELETE")).toBe(false);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).endsWith("/status"))).toBe(true);
  });
});
