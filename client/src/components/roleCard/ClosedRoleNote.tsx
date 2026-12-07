/**
 * WHERE A CARD TAKES NO APPLICATION, IT SAYS SO, AND SHOWS THE WAY ON (an applicant on 7 Dec 2026, on a held card with
 * an empty slot and "No account needed." under it: "I'm unsure where is the apply or next button").
 *
 * A card a reader may not apply for used to draw nothing in the act's place: the agent's line returns null for a role a
 * person holds, so the slot stood empty. Now the reader hears why, in one line, and gets one door: the open roles.
 *
 *   - held for now by the digital assistant: the assistant's line (ComingSoon.tsx)
 *   - its card still being written, where the village asks for a complete card: the card's own "Being written" line
 *   - held by a person, with no more holders wanted: "Someone holds this role now."
 *
 * An example card (`isExample`) says nothing: it is a sample, and there is nothing to apply for.
 */
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { HeldByAgentLine } from "@/components/ComingSoon";
import { roleCardView } from "@shared/roleCardView";
import { BTN_SECONDARY } from "@/components/journey/look";
import { cardViewWords } from "@/components/power/cardViewWords";

/** The open roles, where every card still taking applications is listed. */
export const OPEN_ROLES_HREF = "/roles";

/** Why this card takes no application now, or null when there is nothing honest to say. */
export function useClosedWhy(seat: Record<string, any>): string | null {
  const { t, i18n } = useLingui();
  if (!seat || seat.isExample) return null;
  if (seat.heldByAgent === true) return null; // HeldByAgentLine says it, in its own words.
  const view = roleCardView(seat, undefined, cardViewWords(i18n));
  if (view.beingWritten) return view.beingWrittenLine ?? null;
  return t({ message: "Someone holds this role now.", context: "role card: a held role that takes no more applications" });
}

/** The door to the open roles, drawn as the card's act or at the end of its last tab. */
export function OpenRolesDoor({ className = "" }: { className?: string }) {
  const { t } = useLingui();
  return (
    <Link href={OPEN_ROLES_HREF} className={`${BTN_SECONDARY} ${className}`} data-open-roles-door="">
      {t({ message: "See the open roles", context: "role card: the way on from a role that takes no application" })}
      <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

export default function ClosedRoleNote({ seat }: { seat: Record<string, any> }) {
  const why = useClosedWhy(seat);
  if (!seat || seat.isExample) return null;
  return (
    <div className="flex flex-col gap-3" data-closed-role="">
      {seat.heldByAgent === true ? <HeldByAgentLine role={seat} /> : why && <p role="status" className="text-sm leading-relaxed text-card-foreground" data-closed-why="">{why}</p>}
      <OpenRolesDoor className="w-full" />
    </div>
  );
}
