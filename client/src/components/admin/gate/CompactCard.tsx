/**
 * THE KANBAN'S COMPACT CARD (the lead, 11 Dec 2026: "These cards need a better design in kanban"). A column should
 * hold several cards on one screen, so a card there says only what a glance needs:
 *
 *   - their face and name on one row; the name is the card's door (the whole card opens it too, cardDoor.ts);
 *   - the status line (CardBanner.tsx);
 *   - each role once, as a short chip (its circle in the chip's title);
 *   - what the proposal does not say, folded into one "N missing" marker that opens to the full answers;
 *   - votes, comments, writing to them and the timeline folded into "Votes and more", and the Move to menu beside it.
 *
 * The list view keeps the full card. Nothing here orders or hides a card: the column's order stays people's votes.
 */
import "./gate.css";
import type { MouseEvent, ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { KitFace } from "@/components/kit/KitPieces";
import { useApplicantPhoto } from "@/components/openProposal/ApplicantFaces";
import CardFace, { type CardFaceFacts } from "./CardFace";
import type { Chip } from "./comingInModel";

/** "Operations Steward (Stewards)" reads "Operations Steward"; the circle rides in the chip's title. PURE. */
export const shortRole = (name: string): string => name.replace(/\s*\([^()]*\)\s*$/, "").trim() || name;

/** How many answers the card's face would say are missing: each of the three questions not asked, no photo, no links. PURE. */
export function missingOf(face: CardFaceFacts | null): number {
  if (!face) return 3;
  const asked = [face.location, face.experienceYears, face.wouldLive].filter((x) => x === null).length;
  const faces = face.faces ? (face.faces.photo ? 0 : 1) + (face.faces.socials.length ? 0 : 1) : 0;
  return asked + faces;
}

export default function CompactCard({ chip, door, face, draggable, banner, calendarFlagged, actions, moveMenu }: {
  chip: Chip;
  door: { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void };
  face: CardFaceFacts | null;
  draggable: boolean;
  banner: ReactNode;
  calendarFlagged: boolean;
  actions: ReactNode;
  moveMenu: ReactNode;
}) {
  const { t } = useLingui();
  const first = chip.firstName;
  const src = useApplicantPhoto(face?.faces?.photo ?? null, face?.faces?.headers ?? {});
  const missing = missingOf(face);
  return (
    <>
      <div className="gate-compact-head">
        {/* The grip says the card can be dragged; only whoever may decide sees it (boardModel.ts `draggableCard`). */}
        {draggable ? <span className="gate-grip" aria-hidden="true" data-gate-grip="" /> : null}
        {src ? <img src={src} alt="" width={28} height={28} className="gate-face-mark gate-face-photo gate-face-small" data-gate-photo="" /> : <KitFace name={chip.name} size={28} className="gate-face-mark gate-face-small" />}
        <a className="gate-card-name gate-compact-name" {...door} data-gate-door="" aria-label={t({ message: `Open ${first}'s proposal`, context: "admin gate board, a card's door" })}>
          {chip.name}
        </a>
      </div>
      {banner}
      {/* The roles once, as short chips, and what the proposal does not say folded into one marker beside them. */}
      <div className="gate-role-chips" data-gate-card-roles="">
        {chip.roles.map((r) => (
          <span key={r} className="gate-chip" title={r} data-gate-role-chip="">{shortRole(r)}</span>
        ))}
        <details className="gate-fold" data-gate-missing={missing}>
          <summary className="gate-fold-summary">
            {missing
              ? t({ message: `${missing} missing`, context: "admin gate board, the compact card: how many answers or details the proposal does not give, folded" })
              : t({ message: "Details", context: "admin gate board, the compact card: where they live, years, living here, folded" })}
          </summary>
          <CardFace face={face} />
        </details>
      </div>
      {calendarFlagged ? (
        <p className="gate-card-line gate-card-flag" role="note" data-gate-calendar-flag="">
          <Trans context="admin gate board, a card whose booking from the calendar was flagged">A booking from the calendar needs a look. The timeline says why.</Trans>
        </p>
      ) : null}
      <div className="gate-compact-row">
        <details className="gate-fold" data-gate-more="">
          <summary className="gate-fold-summary">{t({ message: "Votes and more", context: "admin gate board, the compact card: votes, comments, writing to them and the timeline, folded" })}</summary>
          <div className="gate-card-row" role="group" aria-label={t({ message: `What you can do with ${first}'s card`, context: "admin gate board, a card's row of actions" })}>
            {actions}
          </div>
        </details>
        {moveMenu}
      </div>
    </>
  );
}
