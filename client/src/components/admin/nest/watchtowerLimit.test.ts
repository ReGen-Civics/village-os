/**
 * The Sun Watchtower reads the same newest acts the Nest reads, holding the limit itself so it imports nothing from
 * this folder (agentsViews.test, "imported by nothing outside its own folder"). This holds the two equal.
 */
import { describe, expect, it } from "vitest";
import { ACTIONS_READ_LIMIT } from "./agentReads";
import { AGENT_ACTS_READ_LIMIT } from "../watchtower/vitals";

describe("the Watchtower's agent read", () => {
  it("reads as many acts as the Nest", () => {
    expect(AGENT_ACTS_READ_LIMIT).toBe(ACTIONS_READ_LIMIT);
  });
});
