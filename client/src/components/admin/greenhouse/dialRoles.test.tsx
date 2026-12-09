// @vitest-environment jsdom
/**
 * A SETTING THAT HOLDS ROLE IDS NAMES ITS ROLES on the settings page (the lead, 8 Dec 2026: "need this to provide human
 * readable help"). The card's line and its "now" sentence name the roles, and the open card lists them by name, an
 * unknown id flagged, the ids kept behind a disclosure.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { DialCards, useDials } from "./DialsView";
import { useGreenhouseWords } from "./greenhouseWords";
import type { VariablesAnswer } from "./dials";
import { forgetRoleNames } from "@/lib/roleNames";

const KEY = "org.role_proposal_consent_roles";
const answer: VariablesAnswer = {
  categories: [
    {
      name: "Governance",
      variables: [
        { key: KEY, label: "The roles that consent to a member's role proposal", category: "Governance", type: "text", valueKind: "roleIds", value: "r-source, r-garden, r-gone", default: "", isDefault: false, ring: "open", applyTiming: "immediate" } as any,
      ],
    },
  ],
  moduleSettings: [],
};

function Harness({ open }: { open: boolean }) {
  const words = useGreenhouseWords();
  const state = useDials("tok");
  return <DialCards list={state.dials} state={state} words={words} launched={false} openKey={open ? KEY : null} setOpenKey={() => {}} />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  forgetRoleNames();
});

const serve = () =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    String(url) === "/api/org"
      ? new Response(JSON.stringify({ roles: [{ id: "r-source", name: "Source Steward" }, { id: "r-garden", name: "Gardener" }] }), { status: 200 })
      : new Response(JSON.stringify(answer), { status: 200 }),
  ));

describe("a role-id setting's card", () => {
  it("names the roles on its line, folded", async () => {
    serve();
    const { container } = render(<Harness open={false} />);
    await screen.findByText("the Source Steward and 2 more");
    expect(container.textContent).not.toContain("r-source");
  });

  it("opens to the roles by name, an unknown id flagged, and the ids behind a disclosure", async () => {
    serve();
    const { container } = render(<Harness open />);
    const box = await screen.findByText(/The roles this names, from the org chart:|Roles named:/);
    const list = box.closest(`[data-greenhouse-dial-roles="${KEY}"]`) as HTMLElement;
    expect(list).toBeTruthy();
    expect(within(list).getByText("Source Steward")).toBeTruthy();
    expect(within(list).getByText("Gardener")).toBeTruthy();
    expect(list.querySelector('[data-unknown-role="r-gone"]')).toBeTruthy();
    expect((list.querySelector("details") as HTMLDetailsElement).open).toBe(false);
    // The "now" sentence names the roles too, never the ids.
    expect(container.textContent).toMatch(/Now the Source Steward and 2 more/);
  });
});
