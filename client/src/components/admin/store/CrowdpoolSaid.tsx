/**
 * What a press says back in the room, and K49 point 14: a press that waits on a member notice is information, never in
 * the alarm colour. When the press needs a notice, the notice's one panel opens below it.
 *
 * The panel is imported statically, into the Store's own chunk, which /admin already fetches only behind the garden's
 * door (placeKit's lazy panel). Its own lazy chunk, tried first, reached back into that chunk for the room's shared code,
 * which left the Store's chunk with no facade: check-dist-budget then read it as no door and counted all of it as
 * garden code /admin fetches with the dial off. One chunk fewer is also four block-charged KB off the total.
 */
import type { CrowdpoolWords } from "./CrowdpoolWords";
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
