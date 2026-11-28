/**
 * THE AGENTS SECTION (design/AGENTS.md; Rye, 28 Nov 2026: "We need a new Section for all agent actions and who
 * directed them in the new "Agent" section in admin"). Its first half, the part that changes no permission and needs
 * no new server work: what agents did, each agent, and what agents may do.
 *
 * WHERE IT LIVES: the founder named it the Macaw Nest, an eleventh place (key `nest`). The shell has no eleventh place
 * yet, so its views are mounted as views of the Spring by two thin files (spring/place.ts and spring/panel.tsx). Moving
 * it is a change to those two files only: nothing in this folder names the place it sits in.
 *
 * The guide is given none of this: no file outside this folder and those two imports it (agentsViews.test.tsx).
 */
import DidView from "./DidView";
import EachAgentView from "./EachAgentView";
import MayView from "./MayView";

/** The section's views, as their addresses name them. */
export const AGENT_VIEW_KEYS = ["did", "agents", "may"] as const;
export type AgentView = (typeof AGENT_VIEW_KEYS)[number];

export function agentView(view: string): AgentView {
  return (AGENT_VIEW_KEYS as readonly string[]).includes(view) ? (view as AgentView) : "did";
}

export interface AgentsSectionProps {
  view: string;
  params: Readonly<Record<string, string>>;
  token: string;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
}

export default function AgentsSection({ view, params, token, onOpenView }: AgentsSectionProps) {
  switch (agentView(view)) {
    case "agents":
      return <EachAgentView token={token} onOpenView={onOpenView} />;
    case "may":
      return <MayView token={token} />;
    default:
      return <DidView token={token} params={params} onOpenView={onOpenView} />;
  }
}
