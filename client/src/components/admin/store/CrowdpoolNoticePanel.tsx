/**
 * K49 point 1: the room's ONE panel for an offer that names the steward, with nobody else to answer it. It shows what
 * members will read, word for word (ENGINE's `GET /admin/crowdpool/offers/:id/notice`), and one button that opens the
 * notice: the steward's consent to show those figures. The press carries the words' hash, so what opens is what was read.
 *
 * In the Store's own chunk (CrowdpoolSaid.tsx says why it is not a lazy chunk of its own), which /admin fetches only
 * behind the garden's door.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, CARD, FIELD, HINT, LABEL } from "@/components/journey/look";
import { CROWDPOOL_ROUTES, getJson, isNoticePanel, send, type NoticePanelRead } from "./CrowdpoolApi";
import { whenText, type CrowdpoolWords } from "./CrowdpoolWords";
import { NOTICE_RULES } from "@shared/crowdpoolNotice";

export default function CrowdpoolNoticePanel({ token, offerId, w, zone, reload }: { token: string; offerId: string; w: CrowdpoolWords; zone: string; reload: () => void }) {
  const { t } = useLingui();
  const [read, setRead] = useState<NoticePanelRead | null>(null);
  const [lotId, setLotId] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const path = `${CROWDPOOL_ROUTES.notice(offerId)}${lotId ? `?lotId=${encodeURIComponent(lotId)}` : ""}`;
    void getJson(path, token, isNoticePanel).then((got) => {
      if (live && got.phase === "ready") setRead(got.body);
    });
    return () => {
      live = false;
    };
  }, [token, offerId, lotId]);

  if (!read || !read.needed) return null;
  if (read.notice && (read.notice.state === "open" || read.notice.state === "passed")) return null;
  const open = async () => {
    if (!read.wordsHash) return;
    setBusy(true);
    setSaid(null);
    const r = await send<{ notice: { endsAt: string } }>(CROWDPOOL_ROUTES.notice(offerId), token, "POST", { lotId: read.lotId ?? null, wordsHash: read.wordsHash });
    setBusy(false);
    if (r.ok) {
      setSaid(t({ message: `The notice is open. Its vote runs until ${whenText(r.body.notice.endsAt, zone, w.locale)}.`, context: "the Store, Crowdpool: a member notice opened (K49)" }));
      reload();
      return;
    }
    if (r.code === "NOTICE_WORDS_CHANGED" && r.extra.words && typeof r.extra.wordsHash === "string") {
      setRead({ ...read, words: r.extra.words as { title: string; doc: string }, wordsHash: r.extra.wordsHash });
    } else if (r.code === "NOTICE_WORDS_CHANGED" || r.code === "NOTICE_ENDED") {
      // K50 finding 4: the offer changed under the lock; the words are read again from the server. K52 point 5: a notice
      // that ended while members were told shows as ended.
      reload();
    }
    setSaid(w.pressRefused(r.code, r.message));
  };
  const rule = read.rule?.rollSize !== null && read.rule?.rollSize !== undefined ? read.rule : null;
  const voteDays = NOTICE_RULES.voteDays;
  return (
    <section className={`${CARD} space-y-3`} data-crowdpool-notice-panel={offerId}>
      <p className={LABEL}>{t({ message: "What members will read", context: "the Store, Crowdpool: the member notice's panel heading (K49)" })}</p>
      <p className={HINT}>
        {t({ message: "Opening the notice shows these words and figures to every member who may vote. Members named on the offer, you among them, are not on its roll.", context: "the Store, Crowdpool: what opening the member notice shows (K49)" })}
      </p>
      {read.lots && read.lots.length > 1 ? (
        <label className="block space-y-1">
          <span className={LABEL}>{t({ message: "The lot the notice names", context: "the Store, Crowdpool: choosing the lot a member notice names (K49)" })}</span>
          <select className={FIELD} value={read.lotId ?? ""} onChange={(e) => setLotId(e.target.value)}>
            {read.lots.map((l) => (
              <option key={l.id} value={l.id}>{`${l.id}: ${l.label}`}</option>
            ))}
          </select>
        </label>
      ) : null}
      {read.words ? (
        <div className="rounded-lg border border-border p-3" data-crowdpool-notice-words="">
          <p className="font-display font-bold">{read.words.title}</p>
          <p className="mt-2 whitespace-pre-line text-sm text-foreground">{read.words.doc}</p>
        </div>
      ) : null}
      {rule ? (
        <p className={HINT}>{t({ message: `${rule.rollSize} members can vote. The vote runs ${voteDays} days.`, context: "the Store, Crowdpool: the member notice's roll (K49)" })}</p>
      ) : null}
      {read.blocked ? (
        <p className={HINT} data-crowdpool-notice-blocked={read.blocked}>
          {read.blocked === "STOPPED"
            ? t({ message: "No notice can open: a village vote stopped you, this offer, or somebody it names in this campaign. Somebody who holds the power and is named on none of them answers it.", context: "the Store, Crowdpool: why the member notice cannot open (K51)" })
            : read.blocked === "VOTE_STILL_COUNTS"
              ? t({ message: "No notice can open yet: a member vote on this offer, or about you, still runs. Press again once it has closed.", context: "the Store, Crowdpool: why the member notice cannot open (K51)" })
              : read.blocked === "NO_LOT_IN_REACH"
                ? t({ message: "No notice can open: none of the lots this offer asks for can be given to it, even at the values the person stated. Somebody else who holds the power answers it.", context: "the Store, Crowdpool: why the member notice cannot open (K51)" })
                : t({ message: "No notice can open: nobody who is not named on the offer can vote in this village now. Somebody else who holds the power answers it.", context: "the Store, Crowdpool: why the member notice cannot open (K51)" })}
        </p>
      ) : (
        <button type="button" className={BTN_PRIMARY} disabled={busy || !read.canOpen} onClick={open} data-crowdpool-notice-open="">
          {t({ message: "Open the notice", context: "the Store, Crowdpool: the button that opens a member notice (K49)" })}
        </button>
      )}
      {said ? (
        <p role="status" className="text-sm text-foreground">
          {said}
        </p>
      ) : null}
    </section>
  );
}
