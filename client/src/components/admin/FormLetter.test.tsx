// @vitest-environment jsdom
/**
 * WRITING BACK FROM A FORM'S CARD (the lead, 24 Dec 2026; shared/formLetter.ts): the box stands only where the server says
 * this person may write, one press sends one letter, and the card says who replied.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FormLetter from "./FormLetter";
import { formLetterSent } from "./useFormLetters";

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
const state = { read: {} as Record<string, unknown>, write: () => json({}) as Response, posts: [] as Array<{ url: string; body: any }> };

beforeEach(() => {
  state.read = { mayWrite: ["f1"], replies: {} };
  state.write = () => json({ success: true, letter: { state: "sent" } });
  state.posts = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      state.posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return state.write();
    }
    return String(url).endsWith("/admin/submissions/letters") ? json(state.read) : json({}, 404);
  });
  act(() => formLetterSent());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const draw = () => render(<FormLetter id="f1" first="Tam" token="t" />).container;
const fill = (c: HTMLElement) => {
  fireEvent.change(c.querySelector("[data-form-write-subject]")!, { target: { value: "Your offer" } });
  fireEvent.change(c.querySelector("[data-form-write-body]")!, { target: { value: "Thank you for writing." } });
};
const press = async (c: HTMLElement) => act(async () => void fireEvent.click(c.querySelector("[data-form-write-send]")!));
const said = (c: HTMLElement) => c.querySelector("[data-form-write-said]")?.textContent;

describe("a form's card, writing back", () => {
  it("sends one letter to that form, empties the box, and then says we replied", async () => {
    const c = draw();
    expect(await screen.findByText("Write to Tam")).toBeTruthy();
    expect((c.querySelector("[data-form-write-send]") as HTMLButtonElement).disabled).toBe(true);
    fill(c);
    state.read = { mayWrite: ["f1"], replies: { f1: { at: "2026-12-24T12:00:00Z", by: "Wren", letter: "sent" } } };
    await press(c);
    expect(state.posts).toHaveLength(1);
    expect(state.posts[0].url).toMatch(/\/admin\/submissions\/f1\/write$/);
    expect(state.posts[0].body).toEqual({ subject: "Your offer", body: "Thank you for writing.", nonce: expect.stringMatching(/^[a-f0-9]{24}$/) });
    expect(said(c)).toBe("Sent to Tam.");
    expect((c.querySelector("[data-form-write-body]") as HTMLTextAreaElement).value).toBe("");
    await waitFor(() => expect(c.querySelector("[data-form-replied]")?.textContent).toBe("We replied on Dec 24. Wren wrote."));
  });

  it("offers no box where the server names no right to write, and still says that somebody replied", async () => {
    state.read = { mayWrite: ["another"], replies: { f1: { at: "2026-12-24T12:00:00Z", by: null, letter: "sent" } } };
    const c = draw();
    await waitFor(() => expect(c.querySelector("[data-form-replied]")?.textContent).toBe("We replied on Dec 24."));
    expect(c.querySelector("[data-form-write]")).toBeNull();
  });

  it("keeps the words when the letter did not go, and the same letter when the answer was lost", async () => {
    const c = draw();
    await screen.findByText("Write to Tam");
    fill(c);
    state.write = () => { throw new Error("offline"); };
    await press(c);
    await press(c);
    // A lost answer may be a letter that went: the second press is the same letter, which the server sends once.
    expect(state.posts[0].body.nonce).toBe(state.posts[1].body.nonce);
    state.write = () => json({ success: true, letter: { state: "not_sent" } });
    await press(c);
    expect(said(c)).toBe("It did not go. Your words are still here, so you can try again.");
    expect((c.querySelector("[data-form-write-body]") as HTMLTextAreaElement).value).toBe("Thank you for writing.");
    await press(c);
    expect(state.posts[3].body.nonce).not.toBe(state.posts[2].body.nonce);
  });

  it("says a refusal in the server's words, and never calls a waiting or failed letter a reply", async () => {
    state.read = { mayWrite: ["f1"], replies: { f1: { at: "2026-12-24T12:00:00Z", by: "Wren", letter: "not_sent" } } };
    const c = draw();
    await waitFor(() => expect(c.querySelector("[data-form-replied]")?.textContent).toBe("Our reply of Dec 24 did not go. Try again."));
    fill(c);
    state.write = () => json({ error: "This form has no address to write to.", code: "form.letterNoAddress" }, 409);
    await press(c);
    expect(said(c)).toBe("This form has no address to write to.");
  });
});
