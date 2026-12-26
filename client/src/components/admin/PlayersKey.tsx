/**
 * How to read the Players page: what access and stages mean, and how many hold each. Folded after the people
 * (PlayersTab.tsx) and loaded when that fold opens. The words of a card itself are PlayerCard.tsx.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@lingui/core";
import { useGameConfig } from "@/lib/gameApi";
import { ACCESS, ACCESS_ORDER, accessOf, isGranted, ladderLabel, type Access, type LadderStage, type Player } from "./PlayerCard";

/** The key: what the two panels on a card mean. */
export default function PlayersKey({
  players,
  stages,
  gameStarted,
  founderRoleOpen,
}: {
  players: Player[];
  stages: LadderStage[];
  gameStarted: boolean;
  /** A founder may still give the founder role: true until a launch vote has carried. Absent reads as "until issuance". */
  founderRoleOpen?: boolean;
}) {
  const { t } = useLingui();
  // Issuing, with the launch vote still ahead: admins set access, and the founder role is still a founder's to give.
  const founderWindow = gameStarted && founderRoleOpen === true;
  const count = (a: Access) => players.filter((p) => accessOf(p.role) === a).length;
  const ceremony = stages.filter(isGranted);
  const ladderTitle = useGameConfig()?.ladder?.title;
  return (
      <div className="grid gap-6 md:grid-cols-2">
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trans context="PlayerCard, h3">Access</Trans></h3>
          <p className="mt-1 text-sm text-muted-foreground"><Trans context="PlayerCard, p">What their account may do on this site.</Trans></p>
          <ul className="mt-3 space-y-2">
            {ACCESS_ORDER.map((a) => (
              <li key={a} className="flex flex-wrap items-start gap-x-3 gap-y-1 text-sm">
                <span className={`mt-0.5 shrink-0 max-w-full rounded-full border px-2 py-0.5 text-xs font-medium ${ACCESS[a].pill}`}>
                  {i18n._(ACCESS[a].label)} · {count(a)}
                </span>
                <span className="text-muted-foreground">{i18n._(ACCESS[a].does)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            {founderWindow
              ? t({ message: "Admins set access. A founder can still give the Founder access, until the village's launch vote has carried. Specific powers on top of this come from Power groups.", context: "PlayerCard, who sets access while the launch vote is still ahead" })
              : gameStarted
              ? t({ message: "The founder role ended when the village started its Game. Admins now set access, and nobody new can be made a founder. Specific powers on top of this come from Power groups.", context: "PlayerCard, who sets access after the Game has started" })
              : t({ message: "Until the village starts its Game, only a founder can change access. The founder role ends at launch, and admins take it over. Specific powers on top of this come from Power groups.", context: "PlayerCard, who sets access before the Game has started" })}</p>
        </section>
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{ladderLabel(stages, ladderTitle)}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            <Trans context="PlayerCard, p">Where they stand in village life. Most stages arrive on their own from real acts. The ceremony stages are granted here.
          </Trans></p>
          <ol className="mt-3 flex flex-wrap gap-1.5">
            {stages.map((s) => (
              <li
                key={s.id}
                title={s.description}
                className={`rounded-full px-2 py-0.5 text-xs ${isGranted(s) ? "border border-notice/60 bg-notice/10 text-notice" : "bg-muted text-muted-foreground"}`}
              >
                {s.name}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            {ceremony.length > 0 && <><Trans context="player card, note under the ladder">Outlined stages are ceremonies an admin grants.</Trans>{" "}</>}
            <Trans context="player card, note under the ladder">A grant is a floor: they stand at least there, with every stage below it, and their own acts can still lift them higher.</Trans>
          </p>
        </section>
      </div>
  );
}
