// @vitest-environment jsdom
/**
 * THE TOWER IN THE MEMBER GARDEN (the lead, 17 Dec 2026): a member who runs the mail and is not an admin sees the Tower
 * lit with its door, the desk. Its row holds the four views their key reaches, never Connection (the mail provider's
 * key, its domain, the delivery reports' secret), and Connection's own address draws the desk for them.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLACE_OPENS_TO } from "@shared/gardenOpensTo";
import MemberGarden, { MemberPlaceViews, memberViewOf } from "./MemberGarden";

i18n.loadAndActivate({ locale: "en", messages: {} });
const DOOR = PLACE_OPENS_TO.tower!.door;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the member garden draws the Tower for a member who runs the mail", () => {
  it("lights the Tower with its door, the desk, when the server opens it to them", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    render(
      <I18nProvider i18n={i18n}>
        <MemberGarden personKey="u-via" villageName="Test Village" places={["tower"]} doors={{ tower: DOOR }} onSignIn={() => undefined} token="t" />
      </I18nProvider>,
    );
    expect(DOOR).toBe("/admin?place=tower&view=desk");
    const doors = Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(doors).toContain(DOOR);
  });

  it("draws no door to the Tower when the server leaves it closed", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    render(
      <I18nProvider i18n={i18n}>
        <MemberGarden personKey="u-none" villageName="Test Village" places={["fire"]} doors={{ fire: "/admin?place=fire&view=today" }} onSignIn={() => undefined} token="t" />
      </I18nProvider>,
    );
    const doors = Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(doors).not.toContain(DOOR);
  });

  it("its row of pages holds the desk, This week, Automatic and Record, and never Connection", () => {
    render(<I18nProvider i18n={i18n}><MemberPlaceViews view={{ place: "tower", view: "desk", params: {} }} /></I18nProvider>);
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("data-place-view"))).toEqual(["desk", "week", "automatic", "record"]);
    expect(document.querySelector('[data-place-view="connection"]')).toBeNull();
  });

  it("Connection's own address draws the desk for them; every other view draws as asked", () => {
    const doors = { tower: DOOR };
    expect(memberViewOf({ place: "tower", view: "connection", params: {} }, doors)).toEqual({ place: "tower", view: "desk", params: {} });
    expect(memberViewOf({ place: "tower", view: "record", params: { origin: "journey" } }, doors)).toEqual({ place: "tower", view: "record", params: { origin: "journey" } });
    expect(memberViewOf({ place: "store", view: "crowdpool", params: {} }, { store: "/admin?place=store&view=crowdpool" })?.view).toBe("crowdpool");
    expect(memberViewOf(null, doors)).toBeNull();
  });
});
