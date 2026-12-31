/** One person at a time: who voted what, the decision, and every way to reach them. The arrow keys move between people. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { CAMP_PATH, fillMessage, hasYes, isCore, type CampPerson } from "@shared/camp";
import { CARD, HINT, LABEL, TILE } from "@/components/journey/look";
import { useVillageName } from "@/hooks/useVillageName";
import { displayLocale } from "@/lib/displayLocale";
import { copyText } from "@/lib/secretCopy";
import { campCall } from "../campApi";
import { AskTwice, Btn, ROW, TWO, type Act } from "../parts";
import { About, Mark, heldBack, useNames, usePart, type Desk, type Part } from "./deskParts";

const Stage = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="grid gap-2 border-t border-border pt-4 sm:grid-cols-[12rem_1fr] sm:gap-6"><h3 className={LABEL}>{name}</h3><div className="min-w-0">{children}</div></div>
);

/** The invitation: read it, copy it, or send it. A host's press sends to this one person. */
function Reach({ p, desk, act }: { p: CampPerson; desk: Desk; act: Act }) {
  const { t } = useLingui();
  const village = useVillageName();
  const { view } = desk;
  const [shown, setShown] = useState("");
  const name = p.name;
  /** Copy words with a link in them: their own when a host may read it, else the page where they type their email. */
  const copy = async (words: (link: string) => string) => {
    const own = view.host ? await campCall<{ link: string }>("POST", `/desk/people/${p.id}/link`).catch(() => null) : null;
    const text = words(own?.link || `${window.location.origin}${CAMP_PATH}`);
    setShown(text);
    if (await copyText(text)) toast.success(t({ message: "Copied. Nothing has been sent.", context: "camp desk" }));
    else toast.warning(t({ message: "Copy the text shown below. Nothing has been sent.", context: "camp desk" }));
  };
  if (!hasYes(p)) return <p className={HINT}>{t({ message: "There is nothing to send until they have a yes.", context: "camp desk" })}</p>;
  const { message, shortText, subject, replyTo } = view.desk;
  return (
    <div>
      <div className={ROW}>
        {shortText ? <Btn onClick={() => void copy((l) => fillMessage(shortText, p, l, village))}>{t({ message: "Copy a short text", context: "camp desk" })}</Btn> : null}
        {message ? <Btn onClick={() => void copy((l) => fillMessage(message, p, l, village))}>{t({ message: "Copy the email", context: "camp desk" })}</Btn> : null}
        {view.host ? <Btn onClick={() => void copy((l) => l)}>{t({ message: "Copy their link", context: "camp desk" })}</Btn> : null}
        {view.host && message && subject && p.hasEmail && view.mailReady ? (
          <AskTwice
            k="notice"
            ask={<>{t({ message: `This sends "${subject}" to ${name} now, with their own link in it. Nobody else gets it.`, context: "camp desk" })} {replyTo ? t({ message: `Replies go to ${replyTo}.`, context: "camp desk" }) : t({ message: "Replies go to the address the village sends from.", context: "camp desk" })}</>}
            yes={t({ message: "Yes, send it", context: "camp desk" })}
            no={t({ message: "Not yet", context: "camp desk" })}
            onYes={() => void act(() => campCall("POST", `/desk/people/${p.id}/send`, { again: p.emailed || p.emailUnsure }), t({ message: `Sent to ${name}.`, context: "camp desk" }))}
          >
            {p.emailed ? t({ message: "Send the email again", context: "camp desk" }) : t({ message: "Send the email", context: "camp desk" })}
          </AskTwice>
        ) : null}
      </div>
      {view.host && p.hasEmail ? null : (
        <p className={`${HINT} mt-2`}>{view.host ? t({ message: "No email on file. Add one in Edit details, or hand them their link.", context: "camp desk" }) : t({ message: "A host can copy their private link and send the email. The texts here open the page where they type their email.", context: "camp desk" })}</p>
      )}
      {shown ? <p className={`${TILE} mt-3 whitespace-pre-wrap break-words text-sm text-foreground`}>{shown}</p> : null}
    </div>
  );
}

export default function Walk({ p, at, of, desk, act, onMove, onBack, onEdit }: { p: CampPerson; at: number; of: number; desk: Desk; act: Act; onMove(by: number): void; onBack(): void; onEdit(): void }) {
  const { t } = useLingui();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), [p.id]);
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
  const names = useNames(view);
  const part = usePart(desk, true);
  const on = (when: string) => new Intl.DateTimeFormat(displayLocale(), { day: "numeric", month: "short" }).format(new Date(when));
  const by = (id: string | null, when: string | null) => {
    if (!id) return null;
    const who = names([id]);
    const day = when ? on(when) : "";
    return <p className={`${HINT} mt-1`}>{day ? t({ message: `By ${who}, ${day}`, context: "camp desk, who marked something and when" }) : t({ message: `By ${who}`, context: "camp desk, who marked something" })}</p>;
  };
  const added = p.emailAddedAt ? on(p.emailAddedAt) : "";
  const stage = (k: Part, more?: ReactNode) => {
    const { label, control } = part(p, k);
    return <Stage name={label}>{control}{more}</Stage>;
  };
  return (
    <section aria-labelledby="walk-h">
      <div className={`${ROW} mb-3 justify-between`}>
        <Btn onClick={onBack}>{t({ message: "Back to the list", context: "camp desk" })}</Btn>
        <Btn onClick={onEdit}>{t({ message: "Edit details", context: "camp desk" })}</Btn>
      </div>
      <article className={`${CARD} grid gap-5`}>
        <About p={p} view={view}><h2 id="walk-h" ref={head} tabIndex={-1} className="break-words font-display text-3xl leading-tight text-foreground outline-none sm:text-4xl">{name}</h2></About>
        {stage("vote")}
        {isCore(p) ? null : stage("decision", <>{by(p.decidedBy, p.decidedAt)}{view.host ? null : <p className={`${HINT} mt-1`}>{t({ message: "The people who host the camp decide.", context: "camp desk" })}</p>}</>)}
        {stage("proposal")}
        {heldBack(p) ? (
          <Stage name={t({ message: "Kind reply", context: "camp desk" })}><Mark p={p} desk={desk} what="kind" />{by(p.kindBy, p.kindAt)}</Stage>
        ) : (
          <>
            {stage("lead")}
            <Stage name={t({ message: "Invite", context: "camp desk" })}>
              <Reach key={p.id} p={p} desk={desk} act={act} />
              <div className={`${TWO} mt-2`}><div><Mark p={p} desk={desk} what="invited" />{by(p.invitedBy, p.invitedAt)}</div><div><Mark p={p} desk={desk} what="emailed" />{by(p.emailedBy, p.emailedAt)}</div></div>
              {p.openedAt ? <p className={`${HINT} mt-1`}>{t({ message: "They have opened the camp's page.", context: "camp desk" })}</p> : null}
              {added ? <p className={`${HINT} mt-1`}>{t({ message: `They added their own email on ${added}.`, context: "camp desk" })} {view.host ? t({ message: "Not theirs? Replace their link. This email goes with the old one.", context: "camp desk" }) : null}</p> : null}
              {view.host && hasYes(p) ? (
                <div className="mt-2">
                  <AskTwice key={p.id} ask={p.emailAddedAt ? t({ message: `Give ${name} a new link? The old one stops working on every device, and the email they added goes with it.`, context: "camp desk" }) : t({ message: `Give ${name} a new link? The old one stops working on every device.`, context: "camp desk" })} yes={t({ message: "Replace it", context: "camp desk" })} onYes={() => void act(() => campCall("POST", `/desk/people/${p.id}/link`, { fresh: true }), t({ message: "Replaced. Copy their new link to hand it over.", context: "camp desk" }))}>
                    {t({ message: "Replace their link", context: "camp desk" })}
                  </AskTwice>
                </div>
              ) : null}
            </Stage>
            {stage("days")}
          </>
        )}
      </article>
      <div className="sticky bottom-0 mt-3 flex items-center justify-between gap-3 bg-background py-3">
        <Btn disabled={at <= 0} onClick={() => onMove(-1)}>{t({ message: "Previous", context: "camp desk" })}</Btn>
        <span className={`${HINT} tabular-nums`}>{t({ message: `${at + 1} of ${of}`, context: "camp desk, which person of how many" })}</span>
        <Btn k="main" disabled={at >= of - 1} onClick={() => onMove(1)}>{t({ message: "Next", context: "camp desk" })}</Btn>
      </div>
    </section>
  );
}
