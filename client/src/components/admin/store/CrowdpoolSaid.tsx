/**
 * What a press says back in the room, and K49 point 14: a press that waits on a member notice is information, never in
 * the alarm colour. When the press needs a notice, the notice's one panel opens below it.
 *
 * The panel is imported statically, into the Store's own chunk, which /admin already fetches only behind the garden's
 * door (placeKit's lazy panel). Its own lazy chunk, tried first, reached back into that chunk for the room's shared code,
 * which left the Store's chunk with no facade: check-dist-budget then read it as no door and counted all of it as
 * garden code /admin fetches with the dial off. One chunk fewer is also four block-charged KB off the total.
 */
import { useLingui } from "@lingui/react/macro";
import type { BoardRead } from "./CrowdpoolApi";
import { whenText, type CrowdpoolWords } from "./CrowdpoolWords";
import NoticePanel from "./CrowdpoolNoticePanel";

export type Said = { text: string; alert?: boolean; code?: string | null } | null;

/** A refused press as the room says it: a wait on a member notice reads as information. */
export const refusedSaid = (text: string, code: string | null): Said => ({ text, alert: !(code ?? "").startsWith("NOTICE_"), code });

export function SaidLine({ said, panel }: { said: Said; panel?: { token: string; offerId: string; w: CrowdpoolWords; zone: string; reload: () => void } }) {
  if (!said) return null;
  return (
    <>
      <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"} data-crowdpool-said={said.code ?? ""}>
        {said.text}
      </p>
      {said.code === "NOTICE_NEEDED" && panel ? <NoticePanel token={panel.token} offerId={panel.offerId} w={panel.w} zone={panel.zone} reload={panel.reload} /> : null}
    </>
  );
}

/**
 * K49 point 14: one line for each state of an offer's member notice, with its date and the way to its vote. Never in the
 * alarm colour: a notice is information.
 */
export function NoticeLine({ notice, zone, w }: { notice: NonNullable<BoardRead["facts"][number]["notice"]>; zone: string; w: CrowdpoolWords }) {
  const { t } = useLingui();
  const lot = notice.lotId ? t({ message: ` on lot ${notice.lotId}`, context: "the Store, Crowdpool: the lot a member notice names, at the end of its line (K49)" }) : "";
  const line =
    notice.state === "open"
      ? t({ message: `A member notice runs on this offer. Its vote closes ${whenText(notice.endsAt, zone, w.locale)}.`, context: "the Store, Crowdpool: a member notice whose vote runs (K49)" })
      : notice.state === "passed" && notice.coversUntil
        ? t({ message: `The village did not stop it. Until ${whenText(notice.coversUntil, zone, w.locale)} you may agree its values at or under the person's own, shortlist it and accept it${lot}.`, context: "the Store, Crowdpool: a member notice that passed (K49)" })
        : notice.state === "stopped" && notice.stoppedAt
          ? t({ message: `The village stopped your answers to your own offers in this campaign on ${whenText(notice.stoppedAt, zone, w.locale)}. Somebody else who holds the power answers them.`, context: "the Store, Crowdpool: a member notice the village stopped (K49)" })
          : notice.state === "expired"
            ? t({ message: "The member notice's time to act has ended. A press asks for a fresh one.", context: "the Store, Crowdpool: a member notice that expired (K49)" })
            : notice.voteStillCounts
              ? t({ message: `The member notice ended: nothing goes ahead on it now, and its vote still counts until ${whenText(notice.endsAt, zone, w.locale)}.`, context: "the Store, Crowdpool: a member notice that ended while its vote runs (K51)" })
              : t({ message: "The member notice ended without a decision: the offer changed or ended, or members could no longer vote.", context: "the Store, Crowdpool: a member notice that ended (K49)" });
  return (
    <p className="text-sm text-foreground" data-crowdpool-offer-notice={notice.state}>
      {line}{" "}
      {notice.ballotId ? (
        <a className="underline" href={`/decisions/${encodeURIComponent(notice.ballotId)}`}>
          {t({ message: "See the vote", context: "the Store, Crowdpool: the link from a member notice to its vote (K49)" })}
        </a>
      ) : null}
    </p>
  );
}
