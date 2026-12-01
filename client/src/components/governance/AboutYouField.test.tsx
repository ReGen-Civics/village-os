// @vitest-environment jsdom
/** The member door's About you step says where links and files go: the village's own contact address, and nothing when it has none. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const links = vi.hoisted(() => ({ contactEmail: "hello@example.org" }));

vi.mock("@/lib/gameApi", () => ({ useVillageLinks: () => ({ contactEmail: links.contactEmail, mailTo: () => "" }), useGameConfig: () => ({ project: { name: "Test Village" } }) }));
vi.mock("./pickSources", () => ({ loadOrg: () => Promise.resolve({ roles: [] }) }));

import AboutYouField, { aboutYouStepProblem } from "./AboutYouField";

const show = () => render(<AboutYouField field={{ id: "aboutYou" } as any} value={undefined} onChange={() => {}} answers={{}} />);

afterEach(cleanup);

describe("the member door's About you step", () => {
  it("names the village's contact address for links and files", () => {
    links.contactEmail = "hello@example.org";
    show();
    expect(screen.getByText("Send links, a CV or any other files to hello@example.org with your name in the subject line.")).toBeTruthy();
  });

  it("hides the line when the village has no contact address", () => {
    links.contactEmail = "";
    show();
    expect(screen.queryByText(/Send links, a CV/)).toBeNull();
  });

  it("asks the three questions on a member's seat proposal too, and holds the step until each is answered (the lead, 30 Nov 2026)", () => {
    show();
    expect(screen.getByText("Would you want to live at Test Village yourself?")).toBeTruthy();
    expect(screen.getByRole("slider", { name: "Years of experience in this kind of work" })).toBeTruthy();
    const refs = [{ name: "Ines Vargas", how: "We built a fence", contact: "ines@example.org" }, { name: "Tomas Rey", how: "Neighbour", contact: "tomas@example.org" }];
    const base = { references: refs };
    expect(aboutYouStepProblem(base, {})).toMatch(/^Choose where you live/);
    expect(aboutYouStepProblem({ ...base, location: "nearby" }, {})).toMatch(/^Say how many years/);
    expect(aboutYouStepProblem({ ...base, location: "nearby", experienceYears: 0 }, {})).toMatch(/^Say whether you'd want to live/);
    // CONTROL: all three answered, 0 years included, and the step goes on to its usual checks.
    expect(aboutYouStepProblem({ ...base, location: "nearby", experienceYears: 0, wouldLive: "no" }, {})).toBeNull();
  });
});
