// @vitest-environment jsdom
/**
 * THE SWITCH (spec 2.1) AND THE ONE PATH TO THE DESK: the row in the menus shows only when the server says this person may
 * edit words AND is an admin; a person who may not causes no request to the words desk at all; the desk is read once and
 * shared; the switch is remembered for this visit only, so a new visit starts off; everything else loads only when it is on;
 * the shortcut and `?words=on` turn it on; and `/?words=list` opens the list for a holder and does nothing for anybody else.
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
import { useEffect } from "react";

const lazy = vi.hoisted(() => ({ loaded: 0, sheets: 0 }));
vi.mock("./EditWords", () => {
  lazy.loaded++;
  return { default: () => <div data-testid="edit-words-chunk">the bar</div> };
});
vi.mock("./WordsWaiting", () => {
  lazy.sheets++;
  return { default: () => <div data-testid="words-sheet">the list</div> };
});

const who = vi.hoisted(() => ({
  auth: { user: { id: "u1", role: "admin" }, token: "t1" } as {
    user: { id: string; role?: string } | null;
    token: string | null;
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => who.auth }));

const asked = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({
  gameFetch: (...a: unknown[]) => asked.fetch(...a),
  authToken: () => who.auth?.token ?? null,
  useGameConfig: () => null, // the how-to guide's download link reads the village's config (feedback/GuideDownload.tsx)
}));

import EditWordsRoot from "./EditWordsRoot";
import EditWordsRow from "./EditWordsMenuRow";
import { forgetWordsSwitch } from "./wordsSwitch";
import { forgetHolder, loadMyWords, refreshDesk } from "@/i18n/holderWords";
import { forgetCapabilities } from "@/lib/myCapabilities";

const answer = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/** What the server answers: the viewer's own keys, and the desk. */
function server(opts: { keys: string[]; desk?: { status: number; body: unknown } }) {
  asked.fetch.mockImplementation(async (path: string) => {
    if (path === "/api/me/capabilities")
      return answer(200, { capabilities: opts.keys });
    if (path === "/api/words-desk") {
      const d = opts.desk ?? { status: 200, body: { on: true, mine: {} } };
      return answer(d.status, d.body);
    }
    return answer(404, {});
  });
}
const deskCalls = () =>
  asked.fetch.mock.calls.filter(c => String(c[0]).includes("/api/words-desk"))
    .length;

/** The app's own wiring (LocaleRoot): once after sign-in, the holder's words are loaded. */
function Wiring() {
  useEffect(() => {
    if (who.auth.user) void loadMyWords();
    else forgetHolder();
  }, []);
  return null;
}

function Page({ variant = "menu" }: { variant?: "menu" | "drawer" | "sheet" }) {
  return (
    <>
      <Wiring />
      <EditWordsRow variant={variant} />
      <EditWordsRow variant="drawer" />
      <EditWordsRoot />
    </>
  );
}

beforeEach(() => {
  forgetHolder();
  forgetCapabilities();
  forgetWordsSwitch();
  who.auth = { user: { id: "u1", role: "admin" }, token: "t1" };
  asked.fetch.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/quests");
  lazy.loaded = 0;
  lazy.sheets = 0;
});
afterEach(() => cleanup());

describe("who sees the switch, and who is asked", () => {
  it("shows the row to a holder, and reads the desk exactly once for every row and the bar", async () => {
    server({ keys: ["story.tell"] });
    render(<Page />);
    const rows = await screen.findAllByRole("switch", { name: /edit words/i });
    expect(rows).toHaveLength(2);
    await act(async () => {});
    expect(deskCalls()).toBe(1);
    expect(
      asked.fetch.mock.calls.filter(c => c[0] === "/api/me/capabilities")
    ).toHaveLength(1);
  });

  it("causes a member without the power no request to the words desk, and shows nothing", async () => {
    server({ keys: ["quest.claim"] });
    render(<Page />);
    await waitFor(() =>
      expect(asked.fetch).toHaveBeenCalledWith("/api/me/capabilities")
    );
    await act(async () => {});
    expect(deskCalls()).toBe(0);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("makes no request at all for a visitor", async () => {
    who.auth = { user: null, token: null };
    render(<Page />);
    await act(async () => {});
    expect(asked.fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows nothing to a holder the server refuses (403)", async () => {
    server({
      keys: ["story.tell"],
      desk: { status: 403, body: { error: "no", code: "forbidden" } },
    });
    render(<Page />);
    await waitFor(() => expect(deskCalls()).toBe(1));
    await act(async () => {});
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows nothing when the desk is off, even for a holder", async () => {
    server({
      keys: ["story.tell"],
      desk: { status: 200, body: { on: false, why: "off" } },
    });
    render(<Page />);
    await waitFor(() => expect(deskCalls()).toBe(1));
    await act(async () => {});
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("shows nothing when the request fails to reach the server", async () => {
    asked.fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<Page />);
    await act(async () => {});
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("reads the desk again, and shows the new answer, after a save asks for it", async () => {
    server({ keys: ["story.tell"] });
    render(<Page />);
    await screen.findAllByRole("switch", { name: /edit words/i });
    await act(async () => {
      await refreshDesk();
    });
    expect(deskCalls()).toBe(2);
  });
});

describe("turning it on", () => {
  it("loads nothing until the switch is on, then loads the chunk and draws it", async () => {
    server({ keys: ["story.tell"] });
    render(<Page />);
    const [row] = await screen.findAllByRole("switch", { name: /edit words/i });
    expect(row).toHaveAttribute("aria-checked", "false");
    expect(lazy.loaded).toBe(0);
    expect(screen.queryByTestId("edit-words-chunk")).toBeNull();
    fireEvent.click(row!);
    expect(await screen.findByTestId("edit-words-chunk")).toBeInTheDocument();
    expect(lazy.loaded).toBe(1);
    expect(
      screen.getAllByRole("switch", { name: /edit words/i })[0]
    ).toHaveAttribute("aria-checked", "true");
  });

  it("is remembered for this visit (a reload in the same tab), and turns off with the same press", async () => {
    server({ keys: ["story.tell"] });
    const first = render(<Page />);
    fireEvent.click((await screen.findAllByRole("switch", { name: /edit words/i }))[0]!);
    await screen.findByTestId("edit-words-chunk");
    first.unmount();
    forgetWordsSwitch({ keepDevice: true });
    forgetHolder();
    forgetCapabilities();
    render(<Page />);
    expect(await screen.findByTestId("edit-words-chunk")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("switch", { name: /edit words/i })[0]!);
    await waitFor(() =>
      expect(screen.queryByTestId("edit-words-chunk")).toBeNull()
    );
  });

  it("starts off on a new visit: the switch is not kept on the device", async () => {
    server({ keys: ["story.tell"] });
    render(<Page />);
    fireEvent.click((await screen.findAllByRole("switch", { name: /edit words/i }))[0]!);
    await screen.findByTestId("edit-words-chunk");
    expect(window.localStorage.getItem("village:edit-words")).toBeNull();
    expect(window.sessionStorage.getItem("village:edit-words")).toBe("1");
  });

  it("draws nothing for a person who was on but is no longer allowed", async () => {
    window.sessionStorage.setItem("village:edit-words", "1");
    server({
      keys: ["story.tell"],
      desk: { status: 403, body: { error: "no", code: "forbidden" } },
    });
    render(<Page />);
    await act(async () => {});
    expect(screen.queryByTestId("edit-words-chunk")).toBeNull();
    expect(lazy.loaded).toBe(0);
  });

  it("closes the menu it sits in when pressed", async () => {
    server({ keys: ["story.tell"] });
    const done = vi.fn();
    render(
      <>
        <Wiring />
        <EditWordsRow variant="sheet" onDone={done} />
        <EditWordsRoot />
      </>
    );
    fireEvent.click(await screen.findByRole("switch", { name: /edit words/i }));
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe("admins only (Rye, 9 Dec 2026)", () => {
  it("shows a holder of the power who is not an admin nothing, and the shortcut does nothing for them", async () => {
    who.auth = { user: { id: "u1", role: "member" }, token: "t1" };
    server({ keys: ["story.tell"] });
    render(<Page />);
    await waitFor(() => expect(deskCalls()).toBe(1));
    await act(async () => {});
    expect(screen.queryByRole("switch")).toBeNull();
    fireEvent.keyDown(window, { code: "KeyE", key: "E", ctrlKey: true, shiftKey: true });
    await act(async () => {});
    expect(screen.queryByTestId("edit-words-chunk")).toBeNull();
  });
});

describe("the easy ways on: the shortcut and ?words=on", () => {
  it("turns on and off with Ctrl Shift E, and with Cmd Shift E", async () => {
    server({ keys: ["story.tell"] });
    render(<Page />);
    await screen.findAllByRole("switch", { name: /edit words/i });
    fireEvent.keyDown(window, { code: "KeyE", key: "E", ctrlKey: true, shiftKey: true });
    expect(await screen.findByTestId("edit-words-chunk")).toBeInTheDocument();
    fireEvent.keyDown(window, { code: "KeyE", key: "E", metaKey: true, shiftKey: true });
    await waitFor(() => expect(screen.queryByTestId("edit-words-chunk")).toBeNull());
    // Ctrl E alone, or with Alt (AltGr on a Spanish keyboard), is somebody else's key.
    fireEvent.keyDown(window, { code: "KeyE", key: "e", ctrlKey: true });
    fireEvent.keyDown(window, { code: "KeyE", key: "€", ctrlKey: true, altKey: true, shiftKey: true });
    await act(async () => {});
    expect(screen.queryByTestId("edit-words-chunk")).toBeNull();
  });

  it("turns on from ?words=on, which Admin's search lands on, and cleans the address", async () => {
    server({ keys: ["story.tell"] });
    window.history.replaceState(null, "", "/admin?tab=home&words=on");
    render(<Page />);
    expect(await screen.findByTestId("edit-words-chunk")).toBeInTheDocument();
    expect(window.location.search).toBe("?tab=home");
  });
});

describe("the address /?words=list, which the notice links to", () => {
  it("opens the list for a person who may edit words, even with the switch off, and cleans the address", async () => {
    server({ keys: ["story.tell"] });
    window.history.replaceState(null, "", "/?words=list&x=1");
    render(<Page />);
    expect(await screen.findByTestId("words-sheet")).toBeInTheDocument();
    expect(lazy.loaded).toBe(0);
    expect(window.location.search).toBe("?x=1");
  });

  it("does nothing at all for a member who may not: no sheet, no request to the desk, the address left alone", async () => {
    server({ keys: ["quest.claim"] });
    window.history.replaceState(null, "", "/?words=list");
    render(<Page />);
    await act(async () => {});
    await act(async () => {});
    expect(screen.queryByTestId("words-sheet")).toBeNull();
    expect(lazy.sheets).toBe(0);
    expect(deskCalls()).toBe(0);
    expect(window.location.search).toBe("?words=list");
  });

  it("does nothing for a visitor", async () => {
    who.auth = { user: null, token: null };
    window.history.replaceState(null, "", "/?words=list");
    render(<Page />);
    await act(async () => {});
    expect(screen.queryByTestId("words-sheet")).toBeNull();
    expect(asked.fetch).not.toHaveBeenCalled();
  });
});
