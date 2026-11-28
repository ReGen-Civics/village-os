// @vitest-environment jsdom
/** The kit's one text box import hands out the text box standard's own pieces, and the side panel takes its half rule. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { KitComposer, KitTextBox } from "./textBox";
import ChatComposer from "@/components/chat/ChatComposer";
import GrowingTextField from "@/components/form/GrowingTextField";
import { findPanel } from "@/components/form/growRoom";
import { KitPage } from "./KitPage";

afterEach(cleanup);

describe("kit/textBox", () => {
  it("hands out the standard's growing text box and the app's one chat composer", () => {
    expect(KitTextBox).toBe(GrowingTextField);
    expect(KitComposer).toBe(ChatComposer);
  });

  it("marks the side panel's slot, so a box inside it grows to half the panel", () => {
    const { container } = render(
      <KitPage panel={<KitTextBox aria-label="Ask" value="" onChange={() => {}} />} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything">
        <p>Work</p>
      </KitPage>,
    );
    const box = container.querySelector("[data-text-field]") as HTMLElement;
    expect(findPanel(box)).toBe(container.querySelector("[data-kit-panel-body]"));
  });
});
