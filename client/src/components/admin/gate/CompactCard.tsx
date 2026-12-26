/**
 * THE KANBAN'S SHORT CARD (the lead, 11 Dec 2026: "These cards need a better design in kanban"; three rows since 23 Dec 2026,
 * when a card was a stack of pills 300 pixels tall and a laptop showed two and a half of them):
 *
 *   1. their face and name, and Move to as a small menu; the name is the card's door (the whole card opens it, cardDoor.ts);
 *   2. the role, and beside it people's votes and comments as small marks. The marks are a button: it opens everything else
 *      a card can do (votes, comments, writing to them, their story) and what their proposal does not say;
 *   3. what happens next (CardBanner.tsx).
 *
 * The list view keeps the full card. Nothing here orders or hides a card: the column's order stays people's votes.
 */
import "./gate.css";
import { useId, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { MessageSquare } from "lucide-react";
import { KitFace } from "@/components/kit/KitPieces";
import { useApplicantPhoto } from "@/components/openProposal/ApplicantFaces";
import { votesAcross, votesForRole, type VoteChoice } from "@shared/gateCards";
import type { VotesProps } from "./BoardCard";
import type { Door } from "./cardDoor";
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

/** A vote as a small mark, keyed by the union so a new choice cannot draw nothing. */
const MARK: Record<VoteChoice, string> = { up: "▲", down: "▼", none: "△" };

/** Their face, small: the photo they gave, else their initials. Said by the name beside it. */
export function SmallFace({ name, face }: { name: string; face: CardFaceFacts | null }) {
  const src = useApplicantPhoto(face?.faces?.photo ?? null, face?.faces?.headers ?? {});
  return src ? <img src={src} alt="" width={28} height={28} className="gate-face-mark gate-face-photo gate-face-small" data-gate-photo="" /> : <KitFace name={name} size={28} className="gate-face-mark gate-face-small" />;
}

export default function CompactCard({ chip, door, face, votes, banner, flagged, actions, menu }: {
  chip: Chip;
  door: Door;
  face: CardFaceFacts | null;
  votes: VotesProps;
  banner: ReactNode;
  flagged: ReactNode;
  actions: ReactNode;
  menu: ReactNode;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const id = useId();
  const first = chip.firstName;
  const missing = missingOf(face);
  const v = votes.served;
  const comments = v?.comments ?? 0;
  // A vote is for one role application, and this card stands for all of its roles: their votes added up, and the reader's
  // own mark while their votes agree. Where they differ no one mark is true, so each role's is drawn, or the counts are.
  const { up, down, mine } = votesAcross(v, chip.roleIds);
  const roles = chip.roleIds.map((id, i) => ({ name: shortRole(chip.roles[i] ?? id), v: votesForRole(v, id) }));
  const marks = votes.totals && (up || down) ? [up ? `▲${up}` : "", down ? `▼${down}` : ""].filter(Boolean).join(" ") : mine ? MARK[mine] : roles.map((r) => MARK[r.v?.mine ?? "none"]).join("");
  const said = (r: (typeof roles)[number]) => {
    const role = r.name;
    const u = r.v?.up ?? 0;
    const d = r.v?.down ?? 0;
    const own = r.v?.mine ?? "none";
    const yours =
      own === "up"
        ? t({ message: `${role}: you voted up`, context: "admin gate board, the kanban's card, the marks' title: the reader's vote on one role" })
        : own === "down"
          ? t({ message: `${role}: you voted down`, context: "admin gate board, the kanban's card, the marks' title: the reader's vote on one role" })
          : t({ message: `${role}: no vote from you`, context: "admin gate board, the kanban's card, the marks' title: the reader's vote on one role" });
    return votes.totals ? `${yours} (${t({ message: `${u} up, ${d} down`, context: "admin gate card, the votes on a card, shown to the onboarding team" })})` : yours;
  };
  return (
    <>
      <div className="gate-compact-head">
        <SmallFace name={chip.name} face={face} />
        <a className="gate-compact-name" {...door} data-gate-door="" aria-label={t({ message: `Open ${first}'s proposal`, context: "admin gate board, a card's door" })}>
          <span className="gate-card-name">{chip.name}</span>
        </a>
        {menu}
      </div>
      {/* The marks follow the role's words, so a narrow column wraps them and never cuts the role short. */}
      <div className="gate-compact-line">
        <span title={chip.roles.join(", ")} data-gate-card-roles="">{chip.roles.map(shortRole).join(", ")}</span>{" "}
        <button type="button" className="gate-marks" data-mine={mine && mine !== "none" ? "" : undefined} title={mine === null ? roles.map(said).join("\n") : undefined} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} aria-label={t({ message: `Votes, comments (${comments}) and more for ${first}`, context: "admin gate board, the kanban's card: opens everything else the card can do" })} data-gate-more="">
          <span>{marks}</span>
          <span><MessageSquare aria-hidden="true" width={12} height={12} /> {comments}</span>
        </button>
      </div>
      {banner}
      {flagged}
      {open ? (
        <div id={id} className="gate-compact-more" data-gate-more-open="">
          {actions}
          {missing ? <p className="gate-card-line" data-gate-missing={missing}>{t({ message: `${missing} missing`, context: "admin gate board, the compact card: how many answers or details the proposal does not give, folded" })}</p> : null}
          <CardFace face={face} />
        </div>
      ) : null}
    </>
  );
}
