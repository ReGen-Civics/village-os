/**
 * THE HOLD AT THE DOOR OF A PRESS THAT IS A PERSON'S (./agentPersonPresses.ts).
 *
 * The connector refuses each press at every `admin_request` call. Its door refuses as well: a request that came
 * through an agent (the connector's loopback, or an agent token) is answered 403 `person_only` with the press's
 * sentence, before the door asks who it is. A person's own press carries neither mark, so it goes on to the door's
 * own checks.
 *
 * This file holds the one function a door asks, `personPressRefused`. The three doors are the moon's: sending a
 * recap, taking one back, and a member's answer to a change in their token pay each ask it as the first line of
 * their own handler (server/routes/moonRecaps.ts).
 *
 * server/recapPersonOnly.test.ts presses each door both ways.
 */
import type { Response } from "express";
import { cameThroughAnAgent } from "./adminUncapped";

/** Answers a request that came through an agent, and says so. A person's own press reads false and nothing is sent. */
export function personPressRefused(req: unknown, res: Response, words: string): boolean {
  if (!cameThroughAnAgent(req)) return false;
  res.status(403).json({ error: "person_only", message: words });
  return true;
}
