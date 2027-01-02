// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminHeader from "./AdminHeader";
import { readAdminLook } from "./adminLook";
import { announceHandled } from "./handledToday";
import { NO_FILTER, PlayersFilters } from "./PlayerCard";
import { ADMIN_FILTERS_ID, tabHasFilters } from "./adminFilters";
import { adminNavRailClass } from "@/lib/adminNav";
import { describeFailures, measureText, nightOverlay } from "@/test/tokenContrast";

/** Whether this person may edit words (words/wordsSwitch.ts asks the server). */
const session = vi.hoisted(() => ({ may: false }));
vi.mock("@/components/words/wordsSwitch", async (load) => ({ ...(await load<typeof import("@/components/words/wordsSwitch")>()), useCanEditWords: () => session.may }));

beforeEach(() => {
  localStorage.clear();
  session.may = false;
});

function header({ tab = "tokens", onSignOut = vi.fn() } = {}) {
  return render(
    <AdminHeader
      villageName="North Wind"
      siteUrl="https://north.example"
      tab={tab}
      userName="Rye Ashby"
      onSignOut={onSignOut}
    />,
  );
}

async function openYou() {
  await userEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
  return screen.getByRole("group", { name: "Your settings" });
}

describe("admin header", () => {
  it("carries the language selector at every width, not inside the phone-hidden extras (spec i18n US2)", () => {
    header();
    const trigger = screen.getByRole("button", { name: /^Language: English \(EN\)/ });
    expect(trigger.closest(".hidden")).toBeNull();
  });

  it("on the garden's home, a title handed in (the Desk lens) wins over \"The grounds\"", () => {
    render(<AdminHeader villageName="North Wind" siteUrl="" tab={null as never} userName="Rye" onSignOut={vi.fn()} grounds title={{ name: "The Desk", help: "Every place as a list." }} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("The Desk");
  });

  it("on the garden's home with no title, it says the grounds", () => {
    render(<AdminHeader villageName="North Wind" siteUrl="" tab={null as never} userName="Rye" onSignOut={vi.fn()} grounds />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("The grounds");
  });

  it("names the room by its own name, under its place", () => {
    render(<AdminHeader villageName="North Wind" siteUrl="" tab="faqs" userName="Rye" onSignOut={vi.fn()} title={{ place: "The Library", name: "FAQs", help: "Answers people can read before they ask.", tab: "faqs" }} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("The Library: FAQs");
  });

  it("on a phone is one row: the way back, the room's name under its place's, the language and the You menu, its line read aloud", async () => {
    session.may = true;
    const { container } = render(
      <AdminHeader villageName="North Wind" siteUrl="north.example" tab="faqs" userName="Rye Ashby" onSignOut={vi.fn()} title={{ place: "The Library", name: "FAQs", help: "Answers people can read before they ask.", tab: "faqs" }} phone={{ back: <button type="button">Back to the grounds</button> }} />,
    );
    const bar = container.querySelector("header")!;
    expect(bar.hasAttribute("data-header-phone")).toBe(true);
    // The way back is the first thing in the header, for the thumb and for the keyboard.
    expect(bar.querySelector("button")!.textContent).toBe("Back to the grounds");
    const name = screen.getByRole("heading", { level: 1 });
    expect(name.textContent).toBe("FAQs");
    expect(name.previousElementSibling!.textContent).toBe("The Library");
    // Its line takes no height: it is the heading's description.
    const line = screen.getByText("Answers people can read before they ask.");
    expect(line.classList.contains("sr-only")).toBe(true);
    expect(name.getAttribute("aria-describedby")).toBe(line.id);
    expect(screen.getByRole("button", { name: /^Language: English \(EN\)/ })).toBeTruthy();
    // Edit words is a row of the You menu there, and nowhere else in the header.
    expect(screen.queryByRole("switch", { name: "Edit words" })).toBeNull();
    const menu = await openYou();
    expect(within(menu).getByRole("switch", { name: "Edit words" })).toBeTruthy();
  });

  it("on a phone names the building alone while the room's own button is lit under it, and still says the room aloud", () => {
    render(<AdminHeader villageName="North Wind" siteUrl="" tab="home" userName="Rye" onSignOut={vi.fn()} title={{ place: "The Library", name: "The village's words", help: "", lit: true }} phone={{ back: null }} />);
    const name = screen.getByRole("heading", { level: 1, name: "The Library: The village's words" });
    expect(name.querySelector(".sr-only")!.textContent).toBe(": The village's words");
    // The building's name is all a person sees, in the full size, with nothing over it.
    expect(name.className.split(/\s+/)).toContain("text-lg");
    expect(name.previousElementSibling).toBeNull();
    // On a computer there is room for both, and both are drawn.
    cleanup();
    render(<AdminHeader villageName="North Wind" siteUrl="" tab="home" userName="Rye" onSignOut={vi.fn()} title={{ place: "The Library", name: "The village's words", help: "", lit: true }} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("The Library: The village's words");
    expect(screen.getByRole("heading", { level: 1 }).querySelector(".sr-only")).toBeNull();
  });

  it("on a phone draws a long room's name whole, in the smaller size, and never the village's in its place", () => {
    render(<AdminHeader villageName="North Wind" siteUrl="" tab="legal" userName="Rye" onSignOut={vi.fn()} title={{ place: "The Library", name: "Legal & Jurisdiction Notices", help: "", tab: "legal" }} phone={{ back: null }} />);
    const name = screen.getByRole("heading", { level: 1 });
    expect(name.className.split(/\s+/)).toEqual(expect.arrayContaining(["text-sm", "line-clamp-2"]));
    expect(name.getAttribute("title")).toBeNull();
    expect(screen.queryByText(/North Wind admin/)).toBeNull();
  });

  it("names the open page and its one-line purpose, under the village", () => {
    header({ tab: "tokens" });
    expect(screen.getByRole("heading", { level: 1, name: "Tokens" })).toBeTruthy();
    expect(screen.getByText("The tokens this village uses.")).toBeTruthy();
    expect(screen.getByText(/North Wind admin/)).toBeTruthy();
    expect(screen.getByText("north.example")).toBeTruthy();
  });

  it("offers no filters link on a page that has no filters, and never points at the library", () => {
    expect(tabHasFilters("tokens")).toBe(false);
    header({ tab: "tokens" });
    expect(screen.queryByRole("link", { name: "Change the filters" })).toBeNull();
    expect(document.querySelector('header a[href="/modules"]')).toBeNull();
  });

  it("sends 'Change the filters' to the open page's own filters and puts the cursor in them", async () => {
    expect(tabHasFilters("players")).toBe(true);
    render(
      <>
        <AdminHeader villageName="North Wind" siteUrl="" tab="players" userName="Rye" onSignOut={vi.fn()} />
        <PlayersFilters value={NO_FILTER} onChange={vi.fn()} stages={[]} paths={[]} shown={0} total={0} />
      </>,
    );
    const link = screen.getByRole("link", { name: "Change the filters" });
    expect(link.getAttribute("href")).toBe(`#${ADMIN_FILTERS_ID}`);
    expect(document.getElementById(ADMIN_FILTERS_ID)).toBeTruthy();
    await userEvent.click(link);
    expect(document.activeElement).toBe(screen.getByPlaceholderText("Name, handle or email"));
  });

  it("keeps the light look, today's count and sign out together in one menu", async () => {
    const onSignOut = vi.fn();
    header({ onSignOut });
    // Closed, the banner carries none of them loose.
    expect(screen.queryByRole("switch", { name: "Light look" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    const menu = await openYou();
    expect(within(menu).getByText("Rye Ashby")).toBeTruthy();
    expect(within(menu).getByText(/Handled today on this device: 0/)).toBeTruthy();
    // Night until this person asks: off, and what it does and where it is kept is read with it.
    const light = within(menu).getByRole("switch", { name: "Light look" });
    expect(light.getAttribute("aria-checked")).toBe("false");
    expect(light).toHaveAccessibleDescription("Admin in daylight, on this device only. Off, it is night.");
    await userEvent.click(light);
    expect(light.getAttribute("aria-checked")).toBe("true");
    expect(readAdminLook()).toBe("day");
    await userEvent.click(light);
    expect(readAdminLook()).toBe("night");
    // Nothing sends a person to an admin that is not there.
    expect(within(menu).queryByText(/old admin/i)).toBeNull();
    await userEvent.click(within(menu).getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it("closes the menu on Escape and hands focus back to its button", async () => {
    header();
    await openYou();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Your settings" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Your settings/ }));
  });

  it("counts a handled item without asking the server", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    header();
    await openYou();
    announceHandled();
    expect(await screen.findByText(/Handled today on this device: 1/)).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps readable text in day and night", async () => {
    const day = header();
    await openYou();
    expect(describeFailures(measureText(day.container, "light"))).toEqual([]);
    day.unmount();
    const night = header();
    await openYou();
    expect(describeFailures(measureText(night.container, "light", nightOverlay()))).toEqual([]);
  });
});

describe("the docked admin rail", () => {
  // A flex item honours z-index even when static. The docked rail carried
  // z-40, above the sticky header's z-30, so scrolling slid the menu over the
  // header and cut its title off (Rye, 2026-11-09).
  it("draws no layer above the sticky header once docked", () => {
    expect(adminNavRailClass(true)).toContain("lg:z-auto");
    expect(adminNavRailClass(false)).not.toMatch(/(^|\s)z-\d/);
  });
});
