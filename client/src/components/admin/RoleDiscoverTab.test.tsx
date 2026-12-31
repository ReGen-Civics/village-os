// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
import RoleDiscoverTab from "./RoleDiscoverTab";

let puts: Array<{ auth: string; body: any }> = [];
function serve(putStatus = 200) {
  puts = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (init?.method === "PUT") {
      puts.push({ auth: String((init.headers as Record<string, string>).Authorization), body: JSON.parse(String(init.body)) });
      return putStatus === 200 ? json({ mapping: puts[0].body.mapping }) : json({ error: "You do not hold the power to do this." }, putStatus);
    }
    if (String(url).includes("/archetypes")) return json([{ key: "building", name: "The Builder" }, { key: "catalyzing", name: "The Catalyst" }]);
    return json({ mapping: { humanDesign: {}, lines: {} } });
  }));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the discover mapping in Admin", () => {
  it("saves the ticked characters for a type and a line", async () => {
    serve();
    render(<RoleDiscoverTab password="tok" />);
    const projector = (await screen.findAllByText("Projector"))[0].closest("fieldset") as HTMLElement;
    fireEvent.click(projector.querySelector("input[type=checkbox]")!);
    fireEvent.click(await screen.findByRole("button", { name: /^Save( all)?$/ }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].auth).toBe("Bearer tok");
    expect(puts[0].body.mapping.humanDesign).toEqual({ Projector: ["building"] });
  });
  it("says the server's refusal and keeps the ticks", async () => {
    serve(403);
    render(<RoleDiscoverTab password="tok" />);
    fireEvent.click(((await screen.findAllByText("Projector"))[0].closest("fieldset") as HTMLElement).querySelector("input[type=checkbox]")!);
    fireEvent.click(await screen.findByRole("button", { name: /^Save( all)?$/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("You do not hold the power to do this.");
    expect(((await screen.findAllByText("Projector"))[0].closest("fieldset") as HTMLElement).querySelector<HTMLInputElement>("input[type=checkbox]")!.checked).toBe(true);
  });
});

function screenWidth(px: number) {
  window.matchMedia = ((q: string) => {
    const max = /max-width:\s*(\d+)px/.exec(q);
    return { matches: max ? px <= Number(max[1]) : false, media: q, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

describe("each type and line folds (admin phone pass, 7 Dec 2026)", () => {
  afterEach(() => {
    // @ts-expect-error jsdom has no matchMedia; each test sets its own.
    delete window.matchMedia;
  });
  it("starts every row shut on a phone, and a shut row names what is ticked under it", async () => {
    screenWidth(390);
    serve();
    const { container } = render(<RoleDiscoverTab password="tok" />);
    await screen.findAllByText("Projector");
    const rows = Array.from(container.querySelectorAll("details[data-rd-row]")) as HTMLDetailsElement[];
    expect(rows.length).toBe(11);
    expect(rows.every((d) => !d.open)).toBe(true);
    const projector = container.querySelector('details[data-rd-row="Projector"]') as HTMLElement;
    fireEvent.click(projector.querySelector("input[type=checkbox]")!);
    expect(projector.querySelector("summary")?.textContent).toContain("The Builder");
  });
  it("control: a wide screen opens every row", async () => {
    screenWidth(1280);
    serve();
    const { container } = render(<RoleDiscoverTab password="tok" />);
    await screen.findAllByText("Projector");
    expect((Array.from(container.querySelectorAll("details[data-rd-row]")) as HTMLDetailsElement[]).every((d) => d.open)).toBe(true);
  });
});
