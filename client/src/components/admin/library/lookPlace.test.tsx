// @vitest-environment jsdom
/**
 * LOOK AND NAMES (the Library's `look` view): the panels that change how the village looks and what it calls things have
 * a home, and every link that means one of them opens that very panel. Until now each of those links opened the road to
 * launch on whichever stone launch progress picked.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { ADMIN_ACT_ENTRIES } from "@shared/adminActs";
import { adminSearchHref, rankAdminSearch } from "@shared/adminSearch";
import { CONTENT_DOCUMENTS } from "@shared/contentDocuments";
import { LAUNCH_REQUIREMENTS } from "@shared/launchRequirements";
import { stepOfSetting } from "@shared/roadStones";
import { viewAddress, viewForTab, viewFromSearch } from "@/components/admin/gardenMount/placeKit";
import { resetUnsavedForTests } from "@/lib/unsavedChanges";
import LibraryPlace from "./LibraryPlace";
import { Rail } from "./panel";
import { LOOK_PARTS, LOOK_SETTINGS } from "./place";
import { LOOK_WAIT_MS } from "./LookPlace";

/** Where an address on the old Setup tab opens in the garden, as `place:view[:part]`. */
function opens(href: string): string {
  const search = href.slice(href.indexOf("?"));
  const at = viewForTab("setup", search);
  if (!at) return "nowhere";
  return [at.place, at.view, at.params.part].filter(Boolean).join(":");
}

describe("every link to a panel of the village's look opens that panel", () => {
  it("each search result and act on the old Setup tab lands on its own panel, or on the stone that holds its step", () => {
    const onSetup = ADMIN_ACT_ENTRIES.filter((e) => e.tab === "setup" && e.kind !== "page");
    const where = Object.fromEntries(onSetup.map((e) => [e.id, opens(adminSearchHref(e))]));
    expect(where).toEqual({
      "look.name": "library:look:name",
      "look.guides": "library:look:guides",
      "look.pack": "library:look:pack",
      "menu.module-name": "library:look:menu",
      "menu.module-place": "library:look:menu",
      "library.words.vocabulary": "library:look:words",
      "library.words.menu": "library:look:menu",
      "library.words.notices": "library:look:notices",
      "library.look.save": "library:look:colours",
      "library.home.headline": "library:look:name",
      "library.pictures.upload": "library:look:pictures",
      "library.type.upload-font": "library:look:fonts",
      "library.sounds.upload": "library:look:sounds",
      "library.sounds.remove": "library:look:sounds",
      "library.sounds.volume": "library:look:sounds",
      "library.archetypes.add": "library:look:characters",
      "library.archetypes.edit": "library:look:characters",
      "library.archetypes.order": "library:look:characters",
      "library.archetypes.face": "library:look:characters",
      "gate.power-affinity.set": "library:look:characters",
      "ceiba.import.door": "library:look:name",
      // The road's own: the currency on its stone, the purpose statement on its step.
      "project.fiatCurrency": "ceiba:road",
      "ceiba.purpose.save": "ceiba:road",
    });
  });

  it("a control inside a panel keeps its own setting, so it still takes focus there", () => {
    expect(viewForTab("setup", "?tab=setup&setting=menu.module-place")).toEqual({ place: "library", view: "look", params: { part: "menu", setting: "menu.module-place" } });
    // The control takes its setting back out of the address once it has the focus; the panel stays open.
    expect(viewFromSearch("?place=library&view=look&part=menu")).toEqual({ place: "library", view: "look", params: { part: "menu" } });
  });

  it("the review page's documents and the launch rows name their panel or their step", () => {
    expect(CONTENT_DOCUMENTS.map((d) => opens(d.where.href))).toEqual(["library:look:words", "library:look:menu", "library:look:notices"]);
    const row = (id: string) => LAUNCH_REQUIREMENTS.find((r) => r.id === id)!.fixAt;
    expect(opens(row("brand-basics"))).toBe("library:look:name");
    expect(stepOfSetting(new URL(row("gps-written"), "http://v.test").searchParams.get("setting")!)).toBe("needs");
  });

  it("the tab with nothing named still opens the road to launch, and so does a setting nobody declared", () => {
    expect(opens("/admin?tab=setup")).toBe("ceiba:road");
    expect(opens("/admin?tab=setup&setting=look.nothing")).toBe("ceiba:road");
    expect(opens("/admin?tab=setup&setting=constructor")).toBe("ceiba:road");
  });

  it("no link in the code opens the Setup tab without saying what for", () => {
    const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../../../../..");
    const bare: string[] = [];
    const walk = (dir: string) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const at = path.join(dir, f.name);
        if (f.isDirectory()) walk(at);
        else if (/\.tsx?$/.test(f.name) && !/\.test\./.test(f.name)) {
          fs.readFileSync(at, "utf8").split("\n").forEach((line, i) => {
            if (/["'`]\/admin\?tab=setup["'`]/.test(line) && !/^\s*(\*|\/\/)/.test(line)) bare.push(`${path.relative(root, at)}:${i + 1}`);
          });
        }
      }
    };
    for (const top of ["client/src", "server", "shared"]) walk(path.join(root, top));
    expect(bare, "say which panel or step it means: &setting=look.<part> or &setting=step.<step>").toEqual([]);
  });

  it("a person who types the thing's own name finds its panel first", () => {
    const first = (q: string) => {
      const top = rankAdminSearch(q, ADMIN_ACT_ENTRIES)[0];
      return top ? adminSearchHref(top) : null;
    };
    for (const [q, part] of [["logo", "pictures"], ["colours", "colours"], ["fonts", "fonts"], ["sounds", "sounds"], ["notices", "notices"], ["characters", "characters"], ["village name", "name"], ["how-to guides", "guides"], ["identity pack", "pack"], ["vocabulary", "words"]]) {
      expect(first(q), q).toBe(`/admin?tab=setup&setting=look.${part}`);
    }
  });
});

type Call = { url: string; method: string; body: any };
let calls: Call[];
let brandStatus: number;
const BRAND = { project: { name: "Riverbend", tagline: "" }, images: {}, setup: {}, currency: {} };

beforeEach(() => {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  calls = [];
  brandStatus = 200;
  vi.stubGlobal("fetch", vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    const method = String(init?.method ?? "GET");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ url: u, method, body });
    const reply = (json: unknown, status = 200) => new Response(JSON.stringify(json), { status });
    if (u.endsWith("/admin/brand") && method === "PUT") return reply({ brand: { ...BRAND, ...body } });
    if (u.endsWith("/admin/brand")) return reply({ brand: BRAND, defaults: { project: {}, images: {}, currency: {} } }, brandStatus);
    if (u.endsWith("/brand/sounds")) return brandStatus === 200 ? reply({ volume: 0.5, files: {} }) : reply({}, 500);
    if (u.includes("/content/")) return reply({});
    return reply({}, 404);
  }));
});
afterEach(() => {
  cleanup();
  resetUnsavedForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const look = (params: Record<string, string>, onOpenView: (v: string, p?: Readonly<Record<string, string>>) => void = () => {}) =>
  render(
    <I18nProvider i18n={i18n}>
      <LibraryPlace view="look" params={params} token="pw" onOpenTab={() => {}} onOpenView={onOpenView} />
    </I18nProvider>,
  );

describe("the page", () => {
  it("lists every part with what it changes, and each opens by one press", () => {
    const opened: unknown[] = [];
    const { container } = look({}, (v, p) => opened.push([v, p]));
    const doors = Array.from(container.querySelectorAll<HTMLElement>("[data-look-door]"));
    expect(doors.map((d) => d.dataset.lookDoor)).toEqual([...LOOK_PARTS]);
    fireEvent.click(screen.getByRole("button", { name: /^Menu/ }));
    expect(opened).toEqual([["look", { part: "menu" }]]);
  });

  it("the Library's shelves open the panel itself, with no stop on the way", () => {
    const opened: unknown[] = [];
    render(<LibraryPlace view="words" params={{}} token="pw" onOpenTab={() => {}} onOpenView={(v, p) => opened.push([v, p])} />);
    fireEvent.click(screen.getByRole("button", { name: "Pictures and logo" }));
    fireEvent.click(screen.getByRole("button", { name: "Notices" }));
    expect(opened).toEqual([["look", { part: "pictures" }], ["look", { part: "notices" }]]);
  });

  it("draws the name's own boxes, without the setup journey's numbered step, and saves them through the same route", async () => {
    look({ part: "name" });
    const name = (await screen.findByDisplayValue("Riverbend")) as HTMLInputElement;
    expect(screen.getByRole("heading", { name: "Name and contact" })).toBeTruthy();
    expect(screen.queryByText(/filled in/)).toBeNull();
    expect(screen.queryByText("Homepage hero")).toBeNull();
    fireEvent.change(name, { target: { value: "Riverbend Commons" } });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Save" })); });
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.url).toMatch(/\/admin\/brand$/);
    expect(put.body.project.name).toBe("Riverbend Commons");
  });

  it("draws the pictures alone, and the sounds alone", async () => {
    look({ part: "pictures" });
    expect(await screen.findByText("Homepage hero")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Sounds" })).toBeNull();
    cleanup();
    look({ part: "sounds" });
    expect(await screen.findByRole("heading", { name: "Sounds" })).toBeTruthy();
    expect(screen.queryByText("Homepage hero")).toBeNull();
  });

  it("the words and notices panels show the marks a person may type, braces and all", async () => {
    look({ part: "words" });
    expect(await screen.findByText(/Page words can use them as \{circle\}, \{circles\} and so on/)).toBeTruthy();
    cleanup();
    look({ part: "notices" });
    expect(await screen.findByText(/Write \{default\} to keep the platform's title/)).toBeTruthy();
  });

  it("a panel that never arrives says so, with a retry that reads again", async () => {
    brandStatus = 500;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    look({ part: "sounds" });
    expect(screen.getByRole("status").textContent).toBe("Opening.");
    await act(async () => { await vi.advanceTimersByTimeAsync(LOOK_WAIT_MS + 10); });
    expect(screen.getByRole("alert").textContent).toContain("Sounds didn't load. Nothing was changed.");
    brandStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sounds" })).toBeTruthy());
  });
});

describe("the rail inside a part", () => {
  it("lists the parts beside the open one, so the next is one press", () => {
    const opened: unknown[] = [];
    render(<Rail tab={null} view="look" params={{ part: "menu" }} onOpenTab={() => {}} onOpenView={(v, p) => opened.push([v, p])} />);
    expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Sounds" }));
    fireEvent.click(screen.getByRole("button", { name: /All parts/ }));
    expect(opened).toEqual([["look", { part: "sounds" }], ["look", undefined]]);
  });

  it("every setting's address is one the shell reads back", () => {
    for (const params of Object.values(LOOK_SETTINGS)) {
      expect(viewFromSearch(viewAddress("library", "look", params).slice("/admin".length))).toEqual({ place: "library", view: "look", params });
    }
  });
});
