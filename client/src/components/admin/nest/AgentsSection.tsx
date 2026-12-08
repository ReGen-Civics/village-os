/**
 * THE AGENTS SECTION (design/AGENTS.md; Rye, 28 Nov 2026: "We need a new Section for all agent actions and who
 * directed them in the new "Agent" section in admin"). Its first half, the part that changes no permission and needs
 * no new server work: what agents did, each agent, and what agents may do.
 *
 * WHERE IT LIVES: the Macaw Nest, the eleventh place (key `nest`; Rye, 28 Nov 2026), declared by place.ts and handed
 * to the shell by panel.tsx in this folder.
 *
 * The guide is given none of this: no file outside this folder imports it (agentsViews.test.tsx).
 */
import DidView from "./DidView";
import EachAgentView from "./EachAgentView";
import MayView from "./MayView";
import { useAgentWords } from "./agentWords";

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

/**
 * The button up top on every view (the lead, 7 Dec 2026: "an obvious button up top to 'make your token'"). It opens the
 * members' Nest at /nest, where every member, an admin among them, makes their own token: the admin views read
 * every agent, and a person's own token is made where everybody's is.
 */
function MakeYourToken() {
  const w = useAgentWords();
  return (
    <div className="kit-acts" data-nest-make-token="">
      <a className="kit-press" href="/nest#make-your-token">{w.makeYourToken}</a>
    </div>
  );
}

function TheView({ view, params, token, onOpenView }: AgentsSectionProps) {
  switch (agentView(view)) {
    case "agents":
      return <EachAgentView token={token} onOpenView={onOpenView} />;
    case "may":
      return <MayView token={token} />;
    default:
      return <DidView token={token} params={params} onOpenView={onOpenView} />;
  }
}

export default function AgentsSection(props: AgentsSectionProps) {
  return (
    <>
      <MakeYourToken />
      <TheView {...props} />
    </>
  );
}
