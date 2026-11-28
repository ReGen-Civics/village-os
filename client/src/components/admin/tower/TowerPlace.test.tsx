// @vitest-environment jsdom
/**
 * THE DESK, ready to type into (design/TOWER.md 2.4).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TowerPlace from "./TowerPlace";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the desk on the Tower's arrival", () => {
  it("is open, its fields are empty, and the cursor is in the subject", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
    const subject = screen.getByLabelText("Subject") as HTMLInputElement;
    expect(subject.value).toBe("");
    expect(document.activeElement).toBe(subject);
    expect((screen.getByLabelText("The letter") as HTMLTextAreaElement).value).toBe("");
  });

  it("saves nothing until a person presses", async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ letter: { id: "ltr_aaaaaaaaaaaaaaaaaaaaaaaa", state: "draft" } }), { status: 201 }));
    vi.stubGlobal("fetch", fetchSpy);
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Harvest supper" } });
    fireEvent.change(screen.getByLabelText("The letter"), { target: { value: "Friday at six." } });
    const writes = () => fetchSpy.mock.calls.filter(([, init]) => !!init?.method && init.method !== "GET");
    expect(writes()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Save the draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toContain("/admin/comms/letters");
    expect(JSON.parse(String(init?.body))).toMatchObject({ subject: "Harvest supper", bodyMd: "Friday at six." });
  });
});
