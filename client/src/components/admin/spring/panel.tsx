/**
 * WHAT THE SPRING HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 "Release 2"), loaded only when the Spring opens.
 *
 * For now only the Agents section's views (spring/place.ts). This file hands over and holds nothing of its own, so
 * moving the section to a place of its own is a change to this file and place.ts alone.
 *
 * No `Rail` or `Dock` here: each Agents view hands its own rail to its frame, because its filters live in the view's
 * address parameters, which the shell's Rail props do not carry yet.
 */
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import AgentsSection from "@/components/admin/agents/AgentsSection";

export function View({ view, params, token, onOpenView }: PlaceViewProps) {
  return <AgentsSection view={view} params={params} token={token} onOpenView={onOpenView} />;
}
