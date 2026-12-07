// @vitest-environment jsdom
/**
 * The setup hint: it appears when there is something to say, it never blocks,
 * and it never sends a founder somewhere that cannot answer them yet.
 *
 * The last one is the subtle case. Settings live on the module card and are
 * editable while a module is off, so a dial link works at any lifecycle. But
 * content — a room, a product, a circle — is made on the module's OWN admin
 * screen, which the nav rail hides while the module is off and whose routes
 * answer 404 behind requireModule. A link straight there would land on a
 * screen that cannot help, so an off module gets the card and a sentence
 * saying to turn it on first.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import SetupNeeded, { asSentence } from "./SetupNeeded";

const dial = {
  ready: false,
  hint: "Say which hemisphere this village is in first",
  target: { kind: "setting" as const, key: "calendar.hemisphere", label: "Hemisphere" },
};
const content = {
  ready: false,
  hint: "Post one room and a price first",
  target: { kind: "tab" as const, tab: "stays-admin", label: "Stays" },
};

describe("SetupNeeded", () => {
  it("names the control rather than 'settings'", () => {
    render(<SetupNeeded moduleId="events" setup="required" ready={dial} lifecycle="public" />);
    expect(screen.getByText(/Say which hemisphere/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set Hemisphere" }).getAttribute("href")).toBe(
      "/modules/events#setting-calendar.hemisphere",
    );
  });

  it("says nothing when the module is ready, or declares no setup, or has no answer yet", () => {
    const { container: ready } = render(
      <SetupNeeded moduleId="events" setup="required" ready={{ ...dial, ready: true }} lifecycle="public" />,
    );
    expect(ready).toBeEmptyDOMElement();
    const { container: none } = render(
      <SetupNeeded moduleId="forum" setup="none" ready={null} lifecycle="public" />,
    );
    expect(none).toBeEmptyDOMElement();
    const { container: unknown } = render(
      <SetupNeeded moduleId="events" setup="required" ready={null} lifecycle="public" />,
    );
    expect(unknown).toBeEmptyDOMElement();
  });

  it("sends content to the module's own screen while it is on", () => {
    const { container } = render(<SetupNeeded moduleId="stays" setup="required" ready={content} lifecycle="preview" />);
    expect(screen.getByRole("link", { name: "Open Stays" }).getAttribute("href")).toBe(
      "/admin?tab=stays-admin",
    );
    // CONTROL: on, the sentence is the step alone.
    expect(container.textContent).not.toContain("This starts once the module is on.");
    expect(screen.queryByText(/Turn it on in preview first/)).toBeNull();
  });

  it("while the module is off, says the step as one sentence and offers one door to turn it on (admin phone pass, 7 Dec 2026)", () => {
    const { container } = render(<SetupNeeded moduleId="stays" setup="required" ready={content} lifecycle="off" />);
    // The module's leaf in the Greenhouse, where its switch is.
    expect(screen.getByRole("link", { name: "Turn it on" }).getAttribute("href")).toBe("/admin?tab=modules&module=stays");
    // The step, then why the door is the switch, then the door on its own line.
    expect(container.querySelector("[data-setup-needed] > p")?.textContent).toBe("Post one room and a price first. This starts once the module is on.");
    expect(container.textContent).toMatch(/^Post one room and a price first\. This starts once the module is on\.Turn it on$/);
    expect(screen.queryByText(/Turn it on in preview first/)).toBeNull();
  });

  it("control: with the module's card on this page, the door opens it in place", () => {
    let opened = "";
    render(<SetupNeeded moduleId="stays" setup="required" ready={content} lifecycle="off" onOpen={({ moduleId }) => { opened = moduleId; }} />);
    const door = screen.getByRole("link", { name: "Turn it on" });
    expect(door.getAttribute("href")).toBe("/modules/stays");
    door.click();
    expect(opened).toBe("stays");
  });

  it("makes the hint one sentence, and leaves a hint that already ends alone", () => {
    expect(asSentence("Add one tool card first")).toBe("Add one tool card first.");
    expect(asSentence("Add one tool card first.")).toBe("Add one tool card first.");
  });

  it("says out loud that an optional module can go live anyway", () => {
    // The standing rule is that a warning warns. `required` gates the Go-live
    // card and nothing else; `optional` does not even do that, and saying so
    // is the difference between a nudge and a founder thinking they are stuck.
    render(<SetupNeeded moduleId="tools" setup="optional" ready={content} lifecycle="preview" />);
    expect(screen.getByText(/It can go live without this/)).toBeInTheDocument();
  });
});
