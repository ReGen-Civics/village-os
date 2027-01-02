// @vitest-environment jsdom
/**
 * CONFIRMED WITH GOOGLE, AND BACK AT THE ACT.
 *
 * A member with no password leaves the page to show it is them. They come back to the page and the act they left, whatever
 * screen the server returns to; the act stands ready, and only their press sends it. A page that loads sends nothing, so
 * neither a reload nor the Back button does it again. When Google says no, or they turn round, the page says so and the
 * act is still there. A member with a password sees what they always saw.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";

vi.mock("@/lib/gameApi", () => ({ useSeason: () => null, authToken: () => "a-member" }));

import AlignButton from "./AlignButton";
import { call } from "./alignmentsApi";
import { backFromGoogle, broughtOutAgain, endTrip, googleServer, json, leaveForGoogle, settle, standsReady } from "@/test/googleTrip";

i18n.load("en", {});
i18n.activate("en");

const PAGE = "/role-applications/sa-1?from=desk#decide";
const LABEL = "Align for the village";
const CONFIRM = "POST /api/profile/alignments/confirm";
const ACT = "POST /api/adopt/sa-1";
const ASKED = "These terms carry money, so the village asks you to confirm it is you before you align.";
const YOU = "It's you. One press left.";
const JUST_YOU = "It's you.";

let server: ReturnType<typeof googleServer>;
let landed: unknown[];

const Door = ({ act = "sa-1", disabled = false, askFirst = false }: { act?: string; disabled?: boolean; askFirst?: boolean }) => (
  <AlignButton
    act={act}
    label={act === "sa-1" ? LABEL : "Align"}
    sentence="I align with these terms for the village."
    disabled={disabled}
    askFirst={askFirst}
    onAlign={() => call(`/api/adopt/${act}`, "POST")}
    onDone={(d) => landed.push(d)}
  />
);

const serve = (confirmWith?: "google" | "password") => {
  server = googleServer(confirmWith);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => (await server.answer(url, init)) ?? server.guarded(() => json({ adopted: url }))),
  );
};

/** They press the act, are asked who they are, and leave for Google. The page goes with them. */
const outToGoogle = async () => {
  window.history.replaceState(null, "", PAGE);
  render(<Door />);
  fireEvent.click(await screen.findByRole("button", { name: LABEL }));
  await screen.findByText(ASKED);
  await leaveForGoogle();
  cleanup();
  server.sent.length = 0;
};

beforeEach(() => {
  landed = [];
  serve();
});
afterEach(() => {
  cleanup();
  endTrip();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("back from Google at the act", () => {
  it("comes back to the page they left, where the act stands ready with the focus on it, and nothing has gone", async () => {
    await outToGoogle();
    server.cookie = true;
    expect(backFromGoogle("yes")).toBe(PAGE);
    render(<Door />);
    const button = await standsReady(LABEL);
    expect(screen.getByRole("status").textContent).toBe(YOU);
    expect(button.getAttribute("aria-describedby")).toBe(screen.getByRole("status").id);
    expect(screen.queryByText(ASKED)).toBeNull();
    await settle();
    expect(server.sent).toEqual([]);
    expect(landed).toEqual([]);
  });

  it("goes on the press, which uses the confirmation and then does the act, once each", async () => {
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    render(<Door />);
    fireEvent.click(await standsReady(LABEL));
    await waitFor(() => expect(landed).toEqual([{ adopted: "/api/adopt/sa-1" }]));
    expect(server.sent).toEqual([CONFIRM, ACT]);
    expect(screen.queryByText(YOU)).toBeNull();
  });

  it("sends nothing on a reload, and still stands ready", async () => {
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    for (let i = 0; i < 2; i++) {
      render(<Door />);
      await standsReady(LABEL);
      await settle();
      cleanup();
    }
    expect(server.sent).toEqual([]);
  });

  it("is not offered again once it has gone, by a reload or by the Back button", async () => {
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    render(<Door />);
    fireEvent.click(await standsReady(LABEL));
    await waitFor(() => expect(landed).toHaveLength(1));
    cleanup();
    server.sent.length = 0;
    render(<Door />);
    await settle();
    expect(screen.queryByText(YOU)).toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect(server.sent).toEqual([]);
  });

  it("is ready only for the act they left, not for another on the same page", async () => {
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    render(
      <>
        <Door act="sa-2" />
        <Door />
        <Door act="sa-3" />
      </>,
    );
    await standsReady(LABEL);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("says it is them, and promises no last press, while something else on the page holds the button back", async () => {
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    const { rerender } = render(<Door disabled />);
    await settle();
    expect(screen.getByRole("status").textContent).toBe(JUST_YOU);
    rerender(<Door />);
    expect(screen.getByRole("status").textContent).toBe(YOU);
  });

  it("goes in one press where the page asks who they are before the act", async () => {
    window.history.replaceState(null, "", PAGE);
    render(<Door askFirst />);
    fireEvent.click(await screen.findByRole("button", { name: LABEL }));
    await leaveForGoogle();
    cleanup();
    server.cookie = true;
    backFromGoogle("yes");
    render(<Door askFirst />);
    fireEvent.click(await standsReady(LABEL));
    await waitFor(() => expect(landed).toHaveLength(1));
    expect(server.sent).toEqual([CONFIRM, ACT]);
  });

  it("asks again with the reason when the confirmation no longer holds, and nothing has gone", async () => {
    await outToGoogle();
    backFromGoogle("yes");
    render(<Door />);
    fireEvent.click(await standsReady(LABEL));
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation took too long to finish. Start again.");
    expect(await screen.findByRole("link", { name: "Confirm with Google" })).toBeTruthy();
    expect(screen.queryByText(YOU)).toBeNull();
    expect(landed).toEqual([]);
  });

  it("keeps the confirmation for the next press when nothing answered", async () => {
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    render(<Door />);
    const button = await standsReady(LABEL);
    server.down = true;
    fireEvent.click(button);
    expect((await screen.findByRole("alert")).textContent).toBe("Nothing answered. Check your connection and try again");
    server.down = false;
    fireEvent.click(button);
    await waitFor(() => expect(landed).toHaveLength(1));
  });
});

describe("back without a yes", () => {
  it.each([
    ["cancelled", "The Google confirmation was cancelled. Nothing has changed."],
    ["not_linked", "That Google account is not the one connected to your account here. Confirm with the Google account you sign in with."],
  ] as const)("says why where they were, with the act still there: %s", async (reason, words) => {
    await outToGoogle();
    expect(backFromGoogle(reason)).toBe(PAGE);
    render(<Door />);
    expect((await screen.findByRole("alert")).textContent).toBe(words);
    expect(screen.getByRole("button", { name: LABEL })).toBeTruthy();
    const again = await screen.findByRole("link", { name: "Confirm with Google" });
    await waitFor(() => expect(document.activeElement).toBe(again));
    expect(server.sent).toEqual([]);
    // Said once: a reload is the page as it always is.
    cleanup();
    render(<Door />);
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(ASKED)).toBeNull();
  });

  it("says so when they turned round at Google and the page loads anew", async () => {
    await outToGoogle();
    render(<Door />);
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation was cancelled. Nothing has changed.");
    expect(await screen.findByRole("link", { name: "Confirm with Google" })).toBeTruthy();
  });

  it("says so when they turned round and the browser kept the page, and leaves the page as it was", async () => {
    const reload = vi.fn();
    window.history.replaceState(null, "", PAGE);
    render(<Door />);
    fireEvent.click(await screen.findByRole("button", { name: LABEL }));
    await leaveForGoogle();
    vi.stubGlobal("location", { ...window.location, href: window.location.href, origin: window.location.origin, pathname: window.location.pathname, reload });
    await broughtOutAgain();
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation was cancelled. Nothing has changed.");
    expect(reload).not.toHaveBeenCalled();
  });

  it("loads a kept page afresh when the act has gone since, so it is not offered again", async () => {
    const reload = vi.fn();
    window.history.replaceState(null, "", PAGE);
    render(<Door />);
    fireEvent.click(await screen.findByRole("button", { name: LABEL }));
    await leaveForGoogle();
    // The act goes on the page they came back to, which is another document. This one is brought out by the Back button.
    endTrip();
    vi.stubGlobal("location", { ...window.location, href: window.location.href, origin: window.location.origin, pathname: window.location.pathname, reload });
    await broughtOutAgain();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("a member with a password", () => {
  it("sees what they always saw: the act, the password, and the act goes on by itself", async () => {
    serve("password");
    window.history.replaceState(null, "", PAGE);
    render(<Door />);
    fireEvent.click(await screen.findByRole("button", { name: LABEL }));
    fireEvent.change(await screen.findByLabelText("Your password"), { target: { value: "right horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm it is you" }));
    await waitFor(() => expect(landed).toHaveLength(1));
    expect(server.sent).toEqual([ACT, CONFIRM, ACT]);
    expect(screen.queryByText(YOU)).toBeNull();
    expect(screen.queryByRole("link", { name: "Confirm with Google" })).toBeNull();
  });
});
