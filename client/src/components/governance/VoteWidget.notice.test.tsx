// @vitest-environment jsdom
/**
 * K49 point 13 (the coordinator's walk of #2542): on the vote that can stop a crowdpool member notice, Yes STOPS a
 * steward's answer to their own offer, so the buttons say what they do. Every other vote keeps Yes and No.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import VoteWidget from "./VoteWidget";
import type { Ballot } from "./governanceApi";

afterEach(() => cleanup());

const ballot = (subjectType: string) => ({ id: "b-1", subjectType, myVote: null, myWeight: 1, status: "open" }) as unknown as Ballot;
const draw = (subjectType: string) => render(<VoteWidget ballot={ballot(subjectType)} onVote={async () => undefined} busy={false} />);

describe("the vote widget's buttons", () => {
  it("on a crowdpool member notice's vote, read Stop it and Let it go ahead", () => {
    draw("crowdpool_notice");
    expect(screen.getByRole("button", { name: /Stop it/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Let it go ahead/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Yes/ })).toBeNull();
  });

  it("on every other vote, read Yes and No", () => {
    draw("mechanics");
    expect(screen.getByRole("button", { name: /^Yes/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Stop it/ })).toBeNull();
  });
});
