// @vitest-environment jsdom
/**
 * ONE ROOM THAT CANNOT BE DRAWN (gardenRead.tsx): its name, one sentence and Try again stand where it would be, and what is
 * round it stays. Every room of Admin is opened with its reads refused in pages/Admin.arrival.test.tsx.
 */
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const told = vi.hoisted(() => vi.fn());
vi.mock("@/lib/crashReport", () => ({ reportCrash: told }));
import { RoomCatch } from "./gardenRead";

let breaks = true;
let draws = 0;
function Room() {
  draws += 1;
  if (breaks) throw new TypeError("Cannot read properties of undefined (reading 'map')");
  return <p>Four things here</p>;
}
/** The site's own catch, over everything. */
class Site extends Component<{ children: ReactNode }, { gone: boolean }> {
  state = { gone: false };
  static getDerivedStateFromError() { return { gone: true }; }
  render() { return this.state.gone ? <p>This page didn't load</p> : this.props.children; }
}
const page = (of = "library|investor-summary", room: ReactNode = <Room />) => (
  <Site>
    <h1>The Library</h1>
    <RoomCatch name="Investor summary" of={of}>{room}</RoomCatch>
  </Site>
);

beforeEach(() => { breaks = true; draws = 0; told.mockClear(); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("a room that cannot be drawn", () => {
  it("says its own name and one sentence where it would be, and everything round it stays", () => {
    render(page());
    const line = screen.getByRole("alert");
    expect(line.textContent).toBe("Investor summaryThis room did not load. Everything else in Admin is still here.Try again");
    expect(screen.getByRole("heading", { name: "The Library" })).toBeTruthy();
    expect(screen.queryByText("This page didn't load")).toBeNull();
    // Told to the server, as the site's own catch tells it.
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][1]).toBe("boundary");
  });

  it("is drawn afresh by Try again, and the button keeps the keyboard when it fails again", () => {
    render(page());
    const before = draws;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(draws).toBeGreaterThan(before);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Try again" }));
    breaks = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Four things here")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("never takes the keyboard as it arrives, and never follows a person to the next room", () => {
    const { rerender } = render(page());
    expect(document.activeElement).toBe(document.body);
    rerender(page("library|faqs", <p>Questions</p>));
    expect(screen.getByText("Questions")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves a page file that a new version replaced to the site's own catch, which reloads", () => {
    const Gone = () => { throw new TypeError("Failed to fetch dynamically imported module: https://v.example/assets/panel-1.js"); };
    render(page("tower|desk", <Gone />));
    expect(screen.getByText("This page didn't load")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(told).not.toHaveBeenCalled();
  });

  it("says it of a part beside a room in its own words", () => {
    render(<RoomCatch part name="Side tools" of="x"><Room /></RoomCatch>);
    expect(screen.getByRole("alert").textContent).toBe("Side toolsThis part did not load. Everything else is still here.Try again");
  });
});
