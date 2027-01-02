// @vitest-environment jsdom
/**
 * Admin search (PR 3): the lead's sentence as a test. Type "mail settings",
 * press Enter, and the address is Mail settings with Send me a test named as
 * the control to focus. Also: the keys that open it, that it never acts, and
 * that it offers only what the gate let through.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CONTROL_ENTRIES, OUTSIDE_ENTRIES } from "@shared/adminSearch";
import { navGroups } from "../adminNavGroups";
import AdminSearch from "./AdminSearch";
import { RECENT_KEY } from "./adminSearchModel";

const GROUPS = navGroups(true);
let served: unknown[];
let calls: Array<{ url: string; method: string }>;
let pops: number;

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/admin?tab=home");
  served = [...CONTROL_ENTRIES, ...OUTSIDE_ENTRIES];
  calls = [];
  pops = 0;
  window.addEventListener("popstate", countPop);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any, init?: any) => {
      calls.push({ url: String(url), method: String(init?.method ?? "GET") });
      return { ok: true, status: 200, json: async () => ({ entries: served }) };
    }),
  );
});
afterEach(() => {
  cleanup();
  window.removeEventListener("popstate", countPop);
  vi.unstubAllGlobals();
});
function countPop() {
  pops += 1;
}

const open = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Search Admin" }));
  return screen.getByRole("dialog", { name: "Search Admin" });
};

describe("Admin search", () => {
  it("as a field (the garden's side panel), shows its words at every width; the header's button keeps them for sm and up (mobile audit, 7 Dec 2026)", () => {
    const { container, unmount } = render(<AdminSearch password="pw" groups={GROUPS} field />);
    const button = screen.getByRole("button", { name: "Search Admin" });
    expect(button.hasAttribute("data-admin-search-field")).toBe(true);
    expect(button.className).toContain("w-full");
    const words = Array.from(button.querySelectorAll("span")).find((el) => el.textContent === "Search Admin")!;
    expect(words.className.split(/\s+/)).not.toContain("hidden");
    unmount();
    // CONTROL: the header's button, where a phone draws the magnifier alone.
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const plain = screen.getByRole("button", { name: "Search Admin" });
    expect(plain.hasAttribute("data-admin-search-field")).toBe(false);
    expect(Array.from(plain.querySelectorAll("span")).find((el) => el.textContent === "Search Admin")!.className.split(/\s+/)).toContain("hidden");
    expect(container).toBeTruthy();
  });

  it("'mail settings' then Enter lands on Mail settings with Send me a test as the control to focus", async () => {
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "mail settings");
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Mail settings"));
    await userEvent.keyboard("{Enter}");
    expect(window.location.pathname + window.location.search).toBe("/admin?tab=comms-settings&setting=comms.test-email");
    expect(pops).toBe(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("'send me a test' finds the button itself first", async () => {
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "send me a test");
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Send me a test email"));
  });

  it("shows no keyboard marks in the garden: its field is pressed, by hand or by thumb", () => {
    render(<AdminSearch password="pw" groups={GROUPS} field />);
    expect(document.querySelector("[aria-haspopup='dialog']")!.textContent).toBe("Search Admin");
    expect(document.querySelector("kbd")).toBeNull();
  });

  it("keeps the old dashboard's marks on its button, for the eye only, and none on a phone", () => {
    render(<AdminSearch password="pw" groups={GROUPS} />);
    expect(Array.from(document.querySelectorAll("kbd")).map((k) => k.textContent)).toEqual(["/", expect.stringMatching(/^(Ctrl K|⌘K)$/)]);
    const marks = document.querySelector("kbd")!.parentElement!;
    expect([marks.getAttribute("aria-hidden"), marks.className.includes("hidden") && marks.className.includes("sm:inline-flex")]).toEqual(["true", true]);
  });

  it("opens on / and on Ctrl K, and not on / typed into a field", async () => {
    render(
      <>
        <input aria-label="elsewhere" />
        <AdminSearch password="pw" groups={GROUPS} />
      </>,
    );
    await userEvent.type(screen.getByLabelText("elsewhere"), "/");
    expect(screen.queryByRole("dialog")).toBeNull();
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("/");
    expect(screen.getByRole("dialog", { name: "Search Admin" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("dialog", { name: "Search Admin" })).toBeTruthy();
  });

  it("never acts: the only request it makes is the index read", async () => {
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "pause email");
    await waitFor(() => expect(within(dialog).getAllByRole("option").length).toBeGreaterThan(0));
    await userEvent.keyboard("{Enter}");
    expect(calls.every((c) => c.method === "GET" && /\/admin\/(search-index|players)$/.test(c.url))).toBe(true);
    expect(window.location.search).toBe("?tab=comms-settings&setting=comms.pause-all");
  });

  it("offers nothing the gate did not let through", async () => {
    served = OUTSIDE_ENTRIES.filter((e) => e.id !== "page.mint");
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "test email");
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/admin/search-index")).length).toBe(1));
    expect(within(dialog).queryByText("Send me a test email")).toBeNull();
    await userEvent.clear(within(dialog).getByRole("combobox"));
    await userEvent.type(within(dialog).getByRole("combobox"), "mint");
    expect(within(dialog).queryByText("Mint desk")).toBeNull();
  });

  it("leaves out a control whose page the menu does not show", async () => {
    const noComms = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.key.startsWith("comms-")) }));
    render(<AdminSearch password="pw" groups={noComms} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "send me a test");
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/admin/search-index")).length).toBe(1));
    expect(within(dialog).queryByText("Send me a test email")).toBeNull();
  });

  it("moves with the arrows and remembers where you went, on this device", async () => {
    render(<AdminSearch password="pw" groups={GROUPS} />);
    let dialog = await open();
    const box = within(dialog).getByRole("combobox");
    await userEvent.type(box, "sent mail");
    await waitFor(() => expect(within(dialog).getAllByRole("option").length).toBeGreaterThan(1));
    await userEvent.keyboard("{ArrowDown}");
    expect(within(dialog).getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
    await userEvent.keyboard("{ArrowUp}{Enter}");
    expect(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")[0].title).toBe("Sent mail");
    dialog = await open();
    expect(within(within(dialog).getByRole("group", { name: "Recent places" })).getByRole("option").textContent).toBe("Sent mail");
  });

  it("says plainly when nothing matches, and offers the guide with the same words", async () => {
    const onHelper = vi.fn();
    render(<AdminSearch password="pw" groups={GROUPS} onHelper={onHelper} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "zzqx");
    expect(await within(dialog).findByRole("status")).toBeTruthy();
    expect(within(dialog).getByRole("status").textContent).toContain("Nothing in Admin matches");
    await userEvent.click(within(dialog).getByRole("option", { name: /Ask your guide about/ }));
    expect(onHelper).toHaveBeenCalledTimes(1);
  });
});


describe("Admin search finds people, roles and circles (QA pass 8, P8-1)", () => {
  const ROSTER = [
    { id: "u1", name: "Wren Welcomer", email: "wren@village.test", handle: "wren" },
    { id: "u2", name: "Omar Okafor", email: null, handle: null },
  ];
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: any, init?: any) => {
        calls.push({ url: String(url), method: String(init?.method ?? "GET") });
        if (String(url).endsWith("/admin/players")) return { ok: true, status: 200, json: async () => ROSTER };
        return { ok: true, status: 200, json: async () => ({ entries: served }) };
      }),
    );
  });

  it("a member's name lands on the Players page, filtered to that person", async () => {
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "Wren Welcomer");
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Wren Welcomer"));
    expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Person");
    await userEvent.keyboard("{Enter}");
    expect(window.location.pathname + window.location.search).toBe("/admin?tab=players&player=Wren%20Welcomer");
  });

  it("a person is found by email address and by handle too", async () => {
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "wren@village.test");
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Wren Welcomer"));
  });

  it("a roster the door refuses leaves no people, and the rest of search stands", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: any) => (String(url).endsWith("/admin/players") ? { ok: false, status: 401, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ entries: served }) })));
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "Wren");
    await waitFor(() => expect(within(dialog).getByRole("status").textContent).toContain("Nothing in Admin matches"));
    await userEvent.clear(within(dialog).getByRole("combobox"));
    await userEvent.type(within(dialog).getByRole("combobox"), "mail settings");
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Mail settings"));
  });

  it("a role and a circle land in the Org Chart, where an admin acts on them", async () => {
    served = [
      { id: "circle.c1", kind: "outside", tab: "org-chart", path: "/admin?tab=org-chart&circle=c1", title: "Stewardship Circle", help: "Circle, in the Org Chart", synonyms: ["circle"] },
      { id: "role.r1", kind: "outside", tab: "org-chart", path: "/admin?tab=org-chart&circle=c1&role=r1", title: "Treasurer", help: "Role, in the Org Chart", synonyms: ["role"] },
    ];
    render(<AdminSearch password="pw" groups={GROUPS} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "Treasurer");
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Treasurer"));
    await userEvent.keyboard("{Enter}");
    expect(window.location.search).toBe("?tab=org-chart&circle=c1&role=r1");
  });
});
