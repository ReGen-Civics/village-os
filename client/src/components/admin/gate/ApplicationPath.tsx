/**
 * ONE APPLICATION, INSIDE THE GATE (GATE.md 2.4, step 2 of 5.3): `/admin?place=gate&view=application&id=op-<id>`.
 *
 * Step 2 opens the application where the work is, with Coming in one press back. The body is the deciders' page's own
 * (`OpenProposalBody`): the same reads, the same acts through the same routes as the person, the same words, and the
 * person's own picture, name and words first. The path's own reorganisation (its trail as the kit's stones,
 * the Next act panel, "what this does" and "who is told" above every press) is step 3.
 *
 * NEVER THE OTHER WAY. The deciders' page is a route people who are not admins open, and the size pass fails the build
 * if a file such a route can reach imports anything under `components/admin/`. So the Gate imports the page's body; the
 * page imports nothing of the Gate (held by applicationPath.test.tsx).
 */
import "./gate.css";
import { useState, type ReactNode } from "react";
import { Trans } from "@lingui/react/macro";
import { OpenProposalBody } from "@/pages/OpenProposal";
import ProposalSteps, { useNeighbours } from "./ProposalSteps";
import NextAct from "./NextAct";
import CardTimeline from "./CardTimeline";
import { underHeader } from "./underHeader";

/** The Gate draws the page itself: no member layout around it. */
const NoLayout = ({ children }: { children: ReactNode }) => <>{children}</>;

/**
 * The proposal's own id out of the Gate's address (`id=op-0f59...`: a proposal's id already starts `op-`). The first
 * addresses of step 2 carried `op-` twice (`id=op-op-0f59...`); that form still lands, so no copied link breaks.
 */
export const opIdOf = (ref: string | undefined): string | null => {
  if (!ref) return null;
  if (ref.startsWith("op-op-")) return ref.length > 6 ? ref.slice(3) : null;
  return ref.startsWith("op-") && ref.length > 3 ? ref : null;
};

export default function ApplicationPath({ appRef, role, onOpenView }: { appRef: string | undefined; role?: string; onOpenView?: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const id = opIdOf(appRef);
  // After every press the page below reloads itself and says so here, and the panel and the row above read again.
  const [version, setVersion] = useState(0);
  // Previous, Next and All proposals for the role, in the board's order (ProposalSteps.tsx), above Next act and under the proposal.
  const steps = useNeighbours(id, role ?? null, version);
  // A member's application (its own id starts `sa-`; the doubled `sa-sa-` form of the first walk still lands): its own page, opened by a link for now (drawn inside the Gate once the pages beside Admin are on this tree).
  // Its path (the call cards, the member's four stones) is the later half of step 5.
  const memberPage = appRef && appRef.startsWith("sa-") && appRef.length > 3 ? `/role-applications/${encodeURIComponent(appRef.startsWith("sa-sa-") ? appRef.slice(3) : appRef)}` : null;
  return (
    <section ref={underHeader} className="gate-path" data-gate-view="application">
      {id ? (
        <>
          <ProposalSteps n={steps} at="top" onOpenView={onOpenView} keys />
          {/* The person first (23 Dec 2026): the body draws who this is, and the Gate's own act and story stand right under it.
              Previous and Next stay above them, at one place under the thumb however long a name runs. */}
          <OpenProposalBody
            id={id}
            Frame={NoLayout}
            back={null}
            bare
            onChanged={() => setVersion((v) => v + 1)}
            underPerson={
              <>
                <NextAct appId={id} version={version} />
                {/* The applicant's whole story, one press away (the lead, 30 Nov 2026); read again after every press below. */}
                <CardTimeline key={`story-${version}`} cardRef={id} first="" />
              </>
            }
          />
          <ProposalSteps n={steps} at="bottom" onOpenView={onOpenView} />
        </>
      ) : memberPage && appRef ? (
        <>
          <p className="gate-note" data-gate-member-application="">
            <Trans context="admin gate, a member's application not drawn here yet">
              A member's proposal opens on its own page for now. <a className="gate-open" href={memberPage}>Open it</a>
            </Trans>
          </p>
          {/* Its story here too, as on its card (the walk of 30 Nov 2026 found this page empty without it). */}
          <CardTimeline cardRef={appRef.startsWith("sa-sa-") ? appRef.slice(3) : appRef} first="" />
        </>
      ) : (
        <p className="gate-note" role="alert"><Trans context="admin gate, an address that names no application">This address names no proposal. Go back to Coming in and open one.</Trans></p>
      )}
    </section>
  );
}
