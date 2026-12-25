/** One person at a time: who voted what, the decision, and every way to reach them. The arrow keys move between people. */
import { useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { fillMessage, hasYes, isCore, type CampPerson } from "@shared/camp";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, HINT, LABEL, NOTE, TILE } from "@/components/journey/look";
import { useVillageName } from "@/hooks/useVillageName";
import { displayLocale } from "@/lib/displayLocale";
import { copyText } from "@/lib/secretCopy";
import { toast } from "sonner";
import { campCall } from "../campApi";
import { AskTwice, type Act } from "../parts";
import { DaysPick, DecisionPick, LeadPick, Mark, NextLine, ProposalPick, Votes, type Desk } from "./deskParts";

function Stage({ name, children }: { name: string; children: React.ReactNode }) {
  return <div className="grid gap-2 border-t border-border pt-4 sm:grid-cols-[12rem_1fr] sm:gap-6"><h3 className={LABEL}>{name}</h3><div className="min-w-0">{children}</div></div>;
}

/** The invitation: read it, copy it, or send it. A host's press sends to this one person. */
function Reach({ p, desk, act }: { p: CampPerson; desk: Desk; act: Act }) {
  const { t } = useLingui();
  const village = useVillageName();
  const { view } = desk;
  const [shown, setShown] = useState("");
  const [asking, setAsking] = useState(false);
  const name = p.name;
  const hand = async (text: string, said: string) => {
    setShown(text);
    if (await copyText(text)) toast.success(said);
    else toast.warning(t({ message: "Copy the text shown below. Nothing has been sent.", context: "camp desk" }));
  };
  const withLink = async (make: (link: string) => string, said: string) => {
    let link = "";
    if (view.host && hasYes(p)) {
      try {
        link = (await campCall<{ link: string }>("POST", `/desk/people/${p.id}/link`)).link;
      } catch {
        link = "";
      }
    }
    await hand(make(link || `${window.location.origin}/camp`), said);
  };
  if (!hasYes(p)) return <p className={HINT}><Trans context="camp desk">There is nothing to send until they have a yes.</Trans></p>;
  const said = t({ message: "Copied. Nothing has been sent.", context: "camp desk" });
  const { message, shortText, subject } = view.desk;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {shortText ? <button type="button" className={BTN_SECONDARY} onClick={() => void withLink((l) => fillMessage(shortText, p, l, village), said)}><Trans context="camp desk">Copy a short text</Trans></button> : null}
        {message ? <button type="button" className={BTN_SECONDARY} onClick={() => void withLink((l) => fillMessage(message, p, l, village), said)}><Trans context="camp desk">Copy the email</Trans></button> : null}
        {view.host ? <button type="button" className={BTN_SECONDARY} onClick={() => void withLink((l) => l, said)}><Trans context="camp desk">Copy their link</Trans></button> : null}
        {view.host && message && subject && p.hasEmail && view.mailReady ? <button type="button" className={BTN_NOTICE} onClick={() => setAsking(true)}>{p.emailed ? <Trans context="camp desk">Send the email again</Trans> : <Trans context="camp desk">Send the email</Trans>}</button> : null}
      </div>
      {view.host && !p.hasEmail ? <p className={`${HINT} mt-2`}><Trans context="camp desk">No email on file. Add one in Edit details, or hand them their link.</Trans></p> : null}
      {view.host ? null : <p className={`${HINT} mt-2`}><Trans context="camp desk">A host can copy their private link and send the email. The texts here open the page where they type their email.</Trans></p>}
      {asking ? (
        <div role="alertdialog" aria-label={t({ message: "Send the email", context: "camp desk" })} className="mt-3 rounded-xl border-2 border-notice/60 p-4">
          <p className="text-foreground"><Trans context="camp desk">This sends "{subject}" to {name} now, with their own link in it. Nobody else gets it.</Trans> {view.desk.replyTo ? <Trans context="camp desk">Replies go to {view.desk.replyTo}.</Trans> : <Trans context="camp desk">Replies go to the address the village sends from.</Trans>}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} onClick={async () => { setAsking(false); await act(() => campCall("POST", `/desk/people/${p.id}/send`, { again: p.emailed }), t({ message: `Sent to ${name}.`, context: "camp desk" })); }}><Trans context="camp desk">Yes, send it</Trans></button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(false)}><Trans context="camp desk">Not yet</Trans></button>
          </div>
        </div>
      ) : null}
      {shown ? <p className={`${TILE} mt-3 whitespace-pre-wrap break-words text-sm text-foreground`}>{shown}</p> : null}
    </div>
  );
}

export default function Walk({ p, at, of, desk, act, onMove, onBack, onEdit }: { p: CampPerson; at: number; of: number; desk: Desk; act: Act; onMove(by: number): void; onBack(): void; onEdit(): void }) {
  const { t } = useLingui();
  const head = useRef<HTMLHeadingElement>(null);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    head.current?.focus();
    setFresh(false);
  }, [p.id]);
  const keys = useRef({ onMove, onBack });
  keys.current = { onMove, onBack };
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName))) return;
      if (e.key === "ArrowRight") keys.current.onMove(1);
      if (e.key === "ArrowLeft") keys.current.onMove(-1);
      if (e.key === "Escape") keys.current.onBack();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  const { view } = desk;
  const name = p.name;
  const by = (id: string | null, when: string | null) => {
    if (!id) return null;
    const who = id === view.me ? t({ message: "you", context: "camp desk, among the names of who voted" }) : view.names[id] || t({ message: "somebody", context: "camp desk, among the names of who voted" });
    const day = when ? new Intl.DateTimeFormat(displayLocale(), { day: "numeric", month: "short" }).format(new Date(when)) : "";
    return <p className={`${HINT} mt-1`}>{day ? <Trans context="camp desk, who marked something and when">By {who}, {day}</Trans> : <Trans context="camp desk, who marked something">By {who}</Trans>}</p>;
  };
  const aside = !isCore(p) && (p.decision === "no" || p.decision === "wait");
  return (
    <section aria-labelledby="camp-walk">
      <div className="mb-3 flex flex-wrap justify-between gap-2">
        <button type="button" className={BTN_SECONDARY} onClick={onBack}><Trans context="camp desk">Back to the list</Trans></button>
        <button type="button" className={BTN_SECONDARY} onClick={onEdit}><Trans context="camp desk">Edit details</Trans></button>
      </div>
      <article className={`${CARD} grid gap-5`}>
        <header>
          <h2 id="camp-walk" ref={head} tabIndex={-1} className="break-words font-display text-3xl leading-tight text-foreground outline-none sm:text-4xl">{p.name}{p.seats > 1 ? <span className={HINT}> <Trans context="camp desk, how many come with one name">({p.seats} people)</Trans></span> : null}</h2>
          <p className="mt-1 text-lg text-foreground">{p.role || <Trans context="camp desk">Role to confirm</Trans>}</p>
          {p.note ? <p className={`${NOTE} mt-1 whitespace-pre-line`}>{p.note}</p> : null}
          <NextLine p={p} view={view} />
        </header>
        <Stage name={t({ message: "Going to the camp?", context: "camp desk" })}><Votes p={p} desk={desk} named /></Stage>
        {isCore(p) ? null : <Stage name={t({ message: "Decision", context: "camp desk" })}><DecisionPick p={p} desk={desk} />{by(p.decidedBy, p.decidedAt)}{view.host ? null : <p className={`${HINT} mt-1`}><Trans context="camp desk">The people who host the camp decide.</Trans></p>}</Stage>}
        <Stage name={t({ message: "Role proposal", context: "camp desk" })}><ProposalPick p={p} desk={desk} /></Stage>
        {aside ? (
          <Stage name={t({ message: "Kind reply", context: "camp desk" })}><Mark p={p} desk={desk} what="kind" />{by(p.kindBy, p.kindAt)}</Stage>
        ) : (
          <>
            <Stage name={t({ message: "Who reaches out", context: "camp desk" })}><LeadPick p={p} desk={desk} /></Stage>
            <Stage name={t({ message: "Invite", context: "camp desk" })}>
              <Reach key={p.id} p={p} desk={desk} act={act} />
              <div className="mt-2 grid gap-1 sm:grid-cols-2"><div><Mark p={p} desk={desk} what="invited" />{by(p.invitedBy, p.invitedAt)}</div><div><Mark p={p} desk={desk} what="emailed" />{by(p.emailedBy, p.emailedAt)}</div></div>
              {p.openedAt ? <p className={`${HINT} mt-1`}><Trans context="camp desk">They have opened the camp's page.</Trans></p> : null}
              {view.host && hasYes(p) ? (
                <>
                  <button type="button" className="mt-1 inline-flex min-h-11 items-center font-medium text-notice underline underline-offset-2" onClick={() => setFresh(true)}><Trans context="camp desk">Replace their link</Trans></button>
                  <AskTwice open={fresh} ask={t({ message: `Give ${name} a new link? The old one stops working on every device.`, context: "camp desk" })} yes={t({ message: "Replace it", context: "camp desk" })} onNo={() => setFresh(false)} onYes={() => { setFresh(false); void act(() => campCall("POST", `/desk/people/${p.id}/link`, { fresh: true }), t({ message: "Replaced. Copy their new link to hand it over.", context: "camp desk" })); }} />
                </>
              ) : null}
            </Stage>
            <Stage name={t({ message: "Days they can come", context: "camp desk" })}><DaysPick p={p} desk={desk} /></Stage>
          </>
        )}
      </article>
      <div className="sticky bottom-0 mt-3 flex items-center justify-between gap-3 bg-background py-3">
        <button type="button" className={BTN_SECONDARY} disabled={at <= 0} onClick={() => onMove(-1)}><Trans context="camp desk">Previous</Trans></button>
        <span className={`${HINT} tabular-nums`}><Trans context="camp desk, which person of how many">{at + 1} of {of}</Trans></span>
        <button type="button" className={BTN_PRIMARY} disabled={at >= of - 1} onClick={() => onMove(1)}><Trans context="camp desk">Next</Trans></button>
      </div>
    </section>
  );
}
