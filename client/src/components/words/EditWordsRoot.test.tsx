// @vitest-environment jsdom
/**
 * THE SWITCH (spec 2.1): the row in the menus shows only when the server says this person may edit words, it is
 * remembered on the device, and everything else loads only when it is on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const lazy = vi.hoisted(() => ({ loaded: 0 }));
vi.mock("./EditWords", () => {
  lazy.loaded++;
  return { default: () => <div data-testid="edit-words-chunk">the bar</div> };
});

const who = vi.hoisted(() => ({
  auth: { user: { id: "u1" }, token: "t1" } as {
    user: { id: string } | null;
    token: string | null;
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => who.auth }));

const asked = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: (...a: unknown[]) => asked.fetch(...a),
  authToken: () => who.auth?.token ?? null,
}));

import EditWordsRoot from "./EditWordsRoot";
import EditWordsRow from "./EditWordsMenuRow";
import { forgetWordsSwitch } from "./wordsSwitch";

const answer = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

function Page({ variant = "menu" }: { variant?: "menu" | "drawer" | "sheet" }) {
  return (
    <>
      <EditWordsRow variant={variant} />
      <EditWordsRoot />
    </>
  );
}

beforeEach(() => {
  forgetWordsSwitch();
  who.auth = { user: { id: "u1" }, token: "t1" };
  asked.fetch.mockReset();
  window.localStorage.clear();
  lazy.loaded = 0;
});
afterEach(() => cleanup());

describe("who sees the switch", () => {
  it("shows the row when the server says the desk is on", async () => {
    asked.fetch.mockResolvedValue(answer(200, { on: true }));
    render(<Page />);
    expect(
      await screen.findByRole("switch", { name: /edit words/i })
    ).toBeInTheDocument();
    expect(asked.fetch).toHaveBeenCalledWith("/api/words-desk");
  });

  it("shows nothing to a person the server refuses (403)", async () => {
    asked.fetch.mockResolvedValue(
      answer(403, { error: "no", code: "forbidden" })
    );
    render(<Page />);
    await waitFor(() => expect(asked.fetch).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows nothing when the desk is off, even for a holder", async () => {
    asked.fetch.mockResolvedValue(answer(200, { on: false, why: "off" }));
    render(<Page />);
    await waitFor(() => expect(asked.fetch).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("never asks, and shows nothing, when nobody is signed in", async () => {
    who.auth = { user: null, token: null };
    render(<Page />);
    await act(async () => {});
    expect(asked.fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows nothing when the request fails to reach the server", async () => {
    asked.fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<Page />);
    await act(async () => {});
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("turning it on", () => {
  it("loads nothing until the switch is on, then loads the chunk and draws it", async () => {
    asked.fetch.mockResolvedValue(answer(200, { on: true }));
    render(<Page />);
    const row = await screen.findByRole("switch", { name: /edit words/i });
    expect(row).toHaveAttribute("aria-checked", "false");
    expect(lazy.loaded).toBe(0);
    expect(screen.queryByTestId("edit-words-chunk")).toBeNull();
    fireEvent.click(row);
    expect(await screen.findByTestId("edit-words-chunk")).toBeInTheDocument();
    expect(lazy.loaded).toBe(1);
    expect(screen.getByRole("switch", { name: /edit words/i })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  it("is remembered on this device, and turns off with the same press", async () => {
    asked.fetch.mockResolvedValue(answer(200, { on: true }));
    const first = render(<Page />);
    fireEvent.click(await screen.findByRole("switch", { name: /edit words/i }));
    await screen.findByTestId("edit-words-chunk");
    first.unmount();
    forgetWordsSwitch({ keepDevice: true });
    render(<Page />);
    expect(await screen.findByTestId("edit-words-chunk")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: /edit words/i }));
    await waitFor(() =>
      expect(screen.queryByTestId("edit-words-chunk")).toBeNull()
    );
  });

  it("draws nothing for a person who was on but is no longer allowed", async () => {
    window.localStorage.setItem("village:edit-words", "1");
    asked.fetch.mockResolvedValue(
      answer(403, { error: "no", code: "forbidden" })
    );
    render(<Page />);
    await act(async () => {});
    expect(screen.queryByTestId("edit-words-chunk")).toBeNull();
    expect(lazy.loaded).toBe(0);
  });

  it("closes the menu it sits in when pressed", async () => {
    asked.fetch.mockResolvedValue(answer(200, { on: true }));
    const done = vi.fn();
    render(
      <>
        <EditWordsRow variant="sheet" onDone={done} />
        <EditWordsRoot />
      </>
    );
    fireEvent.click(await screen.findByRole("switch", { name: /edit words/i }));
    expect(done).toHaveBeenCalledTimes(1);
  });
});
