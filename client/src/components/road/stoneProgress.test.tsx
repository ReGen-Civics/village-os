// @vitest-environment jsdom
/**
 * ONE PROGRESS ON THE ROAD (the one setup road, item 40): a stone's Make this yours block says how many of its steps
 * are done, counted from the road's own items, and says nothing it was not told.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";

vi.mock("@/components/admin/SetupWizard", () => ({ SetupWizard: () => <p>the wizard</p> }));
vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));

import StoneControls from "./StoneControls";

i18n.loadAndActivate({ locale: "en", messages: {} });
afterEach(cleanup);

const item = (id: string, state: string) => ({ source: "wizard", id, stone: "purpose", state, blocks: false, weight: "optional" });
const view = (items: unknown[]) => ({ vote: { carried: false }, stones: [{ id: "purpose", items }] }) as any;
const show = (v: any) => render(<I18nProvider i18n={i18n}><StoneControls stone="purpose" token="t" view={v} isFounder onChanged={() => {}} /></I18nProvider>);

describe("a stone's Make this yours block", () => {
  it("counts this stone's steps the road measured", () => {
    show(view([item("guide", "done"), item("needs", "open"), item("map", "unknown")]));
    expect(screen.getByRole("heading", { name: "Make this yours: 1 of 3 done here" })).toBeTruthy();
  });

  it("claims no count when the road measured nothing", () => {
    show(view([item("guide", "door"), item("needs", "door")]));
    expect(screen.getByRole("heading", { name: "Make this yours" })).toBeTruthy();
    cleanup();
    show({ vote: { carried: false } });
    expect(screen.getByRole("heading", { name: "Make this yours" })).toBeTruthy();
  });
});
