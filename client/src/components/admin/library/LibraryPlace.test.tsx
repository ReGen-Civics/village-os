// @vitest-environment jsdom
/**
 * THE LIBRARY'S FIRST STEPS, drawn (design LIBRARY.md 5.4, library.a.find-change, in jsdom): the door's page reads the
 * village's words through Admin's own route, a typed line that one piece of words holds opens that piece as its card at
 * once, what the save does is said before any press, nothing is written until a person presses Save, the save sends
 * the page's one document with only that key changed and the fingerprint of the words it was opened on, and Put back is
 * one press with an Undo. A refused save because the words moved says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HOME_PAGE } from "@shared/pageContent/home";
import { contentVersion } from "@shared/pageContent/resolve";
import LibraryPlace from "./LibraryPlace";
import { Rail } from "./panel";
import { setFindLine } from "./findStore";

const section = HOME_PAGE.sections[0];
const field = section.fields.find((f) => f.kind !== "link" && f.default.split(" ").length >= 3)!;
const other = section.fields.find((f) => f !== field && f.kind !== "link")!;
const OURS = "A village that grows its own bread and keeps its own words";

type Put = { url: string; body: unknown; was: string | null };

function server(content: Record<string, unknown>, opts: { putStatus?: number } = {}) {
  const puts: Put[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.endsWith("/admin/content") && method === "GET") return reply(content);
      if (url.endsWith("/admin/page-specs/kept")) return reply({ specs: [] });
      if (url.includes("/admin/content/") && method === "PUT") {
        const headers = new Headers(init?.headers);
        puts.push({ url, body: JSON.parse(String(init?.body)), was: headers.get("x-content-was") });
        return opts.putStatus ? reply({ error: "moved" }, opts.putStatus) : reply({ success: true });
      }
      return reply({}, 404);
    }),
  );
  return puts;
}

const draw = () => render(<LibraryPlace view="words" params={{}} token="pw" onOpenTab={() => {}} onOpenView={() => {}} />);

beforeEach(() => {
  setFindLine("");
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Library's words", () => {
  it("draws the six shelves as doors to today's rooms, and how many words are the village's own", async () => {
    server({ [`page-${HOME_PAGE.id}`]: { [section.id]: { [field.key]: OURS } } });
    const opened: string[] = [];
    render(<LibraryPlace view="words" params={{}} token="pw" onOpenTab={(t) => opened.push(t)} onOpenView={() => {}} />);
    expect(await screen.findByText("1 page word is the village's own.")).toBeTruthy();
    for (const name of ["Words", "Languages", "Documents", "Pictures and look", "What the guide is told", "Files"]) expect(screen.getByRole("heading", { name })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confidentiality agreement" }));
    expect(opened).toEqual(["confidentiality"]);
  });

  it("opens the one piece that holds the typed line, says what Save does first, and writes only on the press", async () => {
    const stored = { [section.id]: { [other.key]: "kept as it was" } };
    const puts = server({ [`page-${HOME_PAGE.id}`]: stored, "page-site": {} });
    draw();
    await screen.findByText("1 page word is the village's own.");
    act(() => setFindLine(field.default));
    const card = await screen.findByRole("article");
    expect(card.textContent).toContain(`Live on the ${HOME_PAGE.label} page at once. Nobody is told.`);
    expect(card.textContent).toContain("Who changed these words is not recorded yet.");
    const box = screen.getByLabelText("The village's words") as HTMLTextAreaElement;
    expect(box.value).toBe(field.default);
    const save = screen.getByRole("button", { name: "Save these words" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(box, { target: { value: OURS } });
    expect(puts).toHaveLength(0);
    fireEvent.click(save);
    await screen.findByText(`Thanks. The ${HOME_PAGE.label} page says it now.`);
    expect(puts).toHaveLength(1);
    expect(puts[0].url).toMatch(new RegExp(`/admin/content/page-${HOME_PAGE.id}$`));
    expect(puts[0].was).toBe(contentVersion(stored));
    expect(puts[0].body).toEqual({ [section.id]: { [other.key]: "kept as it was", [field.key]: OURS } });
  });

  it("puts the platform's words back in one press, with an Undo", async () => {
    const puts = server({ [`page-${HOME_PAGE.id}`]: { [section.id]: { [field.key]: OURS } } });
    draw();
    await screen.findByText("1 page word is the village's own.");
    act(() => setFindLine(OURS));
    await screen.findByRole("article");
    fireEvent.click(screen.getByRole("button", { name: "Put back the platform's words" }));
    await screen.findByText(`Thanks. The ${HOME_PAGE.label} page has the platform's words again.`);
    expect(puts[0].body).toEqual({});
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1].body).toEqual({ [section.id]: { [field.key]: OURS } });
    expect(puts[1].was).toBe(contentVersion({}));
  });

  it("says so when the words moved since they were read", async () => {
    server({}, { putStatus: 409 });
    draw();
    await screen.findByText("0 page words are the village's own.");
    act(() => setFindLine(field.default));
    fireEvent.change(await screen.findByLabelText("The village's words"), { target: { value: OURS } });
    fireEvent.click(screen.getByRole("button", { name: "Save these words" }));
    expect((await screen.findByRole("alert")).textContent).toContain("These words changed since you opened them.");
  });

  it("names a line nothing the village can change says", async () => {
    server({});
    draw();
    await screen.findByText("0 page words are the village's own.");
    act(() => setFindLine("zzqx nothing says this"));
    expect(await screen.findByText(/Nothing the village can change says "zzqx nothing says this"/)).toBeTruthy();
  });

  it("says the read failed, and never reads a failure as nothing changed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    draw();
    expect((await screen.findByRole("alert")).textContent).toContain("The village's words didn't load.");
    expect(screen.queryByText(/page words? (is|are) the village's own/)).toBeNull();
  });
});

describe("the Library's rail", () => {
  it("types into Find words and opens the words page from another Library page", () => {
    const views: string[] = [];
    render(<Rail tab="pages" view={null} onOpenTab={() => {}} onOpenView={(v) => views.push(v)} />);
    fireEvent.change(screen.getByLabelText("Find words"), { target: { value: "ask to join" } });
    expect(views).toEqual(["words"]);
  });
});
