/**
 * The invitation to everybody who is ready for it, on one press by a host (the lead, 31 Dec 2026). The names are read
 * first and any of them can be left out. Each email is still one person's own, sent by the same door as in the walk, one
 * after another, so a page that closes halfway has written to nobody it does not say it has. One press is one run: the
 * next begins by opening this again, so a press too many never starts one.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { cameByLink, fillMessage, hasYes, isAside, type CampPerson, type DeskView } from "@shared/camp";
import { CARD, H2, HINT, NOTE, TILE } from "@/components/journey/look";
import { useVillageName } from "@/hooks/useVillageName";
import { displayLocale } from "@/lib/displayLocale";
import { campCall, CampRefused, whyNot } from "../campApi";
import { Btn, LANDS, ROW, Tick, type Act } from "../parts";

/** The mail provider takes two emails a second. */
const PACE_MS = 600;
/** Signed out, out of reach, the hourly limit, no email here, or other words than the ones read: the next one would fail the same way. */
const endsIt = (e: unknown): boolean => !(e instanceof CampRefused) || [0, 401, 403, 429, 503].includes(e.status) || e.code === "camp.emailMoved";
/** The mail provider gave no answer. One may be another host's press on the same person; two in a row are the provider. */
const unanswered = (e: unknown): boolean => e instanceof CampRefused && e.code === "camp.sendUnsure";
const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** They have a yes, have not answered yet, and no email to them was sent or left in doubt. Who added themselves by the open link has read the page already. */
export const waits = (p: CampPerson): boolean => hasYes(p) && !p.reply && !p.emailed && !p.emailUnsure && !cameByLink(p);
export const readyForEmail = (view: DeskView): CampPerson[] => (view.host && view.mailReady && view.desk.subject && view.desk.message ? view.people.filter((p) => waits(p) && p.hasEmail) : []);

interface Run {
  /** Who it was pressed for. The desk is read again while it runs, and this list stands still. */
  people: CampPerson[];
  going: boolean;
  sent: string[];
  not: { id: string; name: string; why: string }[];
}

export default function SendToAll({ view, act, onDone }: { view: DeskView; act: Act; onDone(): void }) {
  const { t } = useLingui();
  const village = useVillageName();
  /** Who is ticked: everybody ready when this opened. Somebody who joins the list later was not read, and is not ticked. */
  const [picked, setPicked] = useState<readonly string[]>(() => readyForEmail(view).map((p) => p.id));
  const [run, setRun] = useState<Run | null>(null);
  const [stopping, setStopping] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const stop = useRef(false);
  const away = useRef(false);
  const latest = useRef(view);
  latest.current = view;
  useEffect(() => {
    away.current = false;
    return () => { away.current = stop.current = true; };
  }, []);
  const going = !!run?.going;
  useEffect(() => {
    if (!going) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [going]);
  /** The pressed button goes, so the reader's place is kept here, unless they are already somewhere else on the page. At the end the list goes too, and what stands at the top is brought into view. */
  const stay = (atTheEnd = false) => {
    const at = document.activeElement;
    if (at && at !== document.body && !panel.current?.contains(at)) return;
    head.current?.focus({ preventScroll: true });
    if (atTheEnd) requestAnimationFrame(() => head.current?.scrollIntoView?.({ block: "nearest" }));
  };

  const ready = going ? run.people : readyForEmail(view);
  const chosen = ready.filter((p) => picked.includes(p.id));
  const list = (all: readonly CampPerson[]) => new Intl.ListFormat(displayLocale()).format(all.map((p) => p.name));
  const names = (who: (p: CampPerson) => boolean) => list(view.people.filter(who));
  const [bare, unsure, noYes, had, told] = [names((p) => waits(p) && !p.hasEmail), names((p) => p.emailUnsure), names((p) => !hasYes(p) && !p.decision && !isAside(p)), names((p) => p.emailed), names((p) => hasYes(p) && !p.emailed && !p.emailUnsure && (!!p.reply || cameByLink(p)))];
  /** Who it leaves out, and why, so a yes to the list is a yes to what will happen. */
  const others = [
    noYes ? t({ message: `No yes yet: ${noYes}. Choose Invite for them first, and they join this list.`, context: "camp desk" }) : "",
    bare ? t({ message: `No email on file: ${bare}. Hand them their link, from their page in Walk the list.`, context: "camp desk" }) : "",
    unsure ? t({ message: `Started and never confirmed: ${unsure}. Ask them, then tick Email sent or send it again, from Walk the list.`, context: "camp desk, emails" }) : "",
    had ? t({ message: `Already had it: ${had}.`, context: "camp desk, emails" }) : "",
    told ? t({ message: `Already answered, or came by the open link: ${told}.`, context: "camp desk, emails" }) : "",
  ].filter(Boolean);
  /** The email as it stood when this opened, which is the one that is read here and sent. Changed meanwhile, it is refused and nobody gets it. */
  const [{ subject, message }] = useState(view.desk);
  const { replyTo } = view.desk;
  const n = chosen.length;
  const first = chosen[0];
  const firstName = first?.name ?? "";
  const soFar = (r: Run) => {
    const [sent, all] = [r.sent.length, r.people.length];
    return t({ message: `Sent to ${sent} of ${all}`, context: "camp desk, how many emails have gone" });
  };
  /** Told with the desk as it is now: somebody it did reach, by this press or another host's, stands under "Already had it". */
  const missed = run?.not.filter((x) => !view.people.some((p) => p.id === x.id && p.emailed)) ?? [];
  const left = run ? list(readyForEmail(view).filter((p) => run.people.some((x) => x.id === p.id) && !run.sent.includes(p.id) && !missed.some((x) => x.id === p.id))) : "";

  const send = async () => {
    stop.current = false;
    const now: Run = { going: true, people: chosen, sent: [], not: [] };
    setRun({ ...now });
    stay();
    await act(async () => {
      let silent = 0;
      for (const p of chosen) {
        if (stop.current) break;
        // Somebody who answered, or whose yes was taken back, since this was pressed.
        if (!readyForEmail(latest.current).some((x) => x.id === p.id)) continue;
        const [no] = await Promise.all([campCall("POST", `/desk/people/${p.id}/send`, { again: false, subject, message }).then(() => null, (e: unknown) => ({ e })), rest(PACE_MS)]);
        if (!no) now.sent = [...now.sent, p.id];
        else if (!(no.e instanceof CampRefused && no.e.code === "camp.alreadySent")) {
          const lost = !(no.e instanceof CampRefused) || no.e.status === 0;
          now.not = [...now.not, { id: p.id, name: p.name, why: lost ? t({ message: "No answer came back, so we don't know. Read this page again before you send to them.", context: "camp desk, an email that may have gone" }) : whyNot(no.e) }];
        }
        setRun({ ...now });
        silent = no && unanswered(no.e) ? silent + 1 : 0;
        if (no && (endsIt(no.e) || silent === 2)) break;
      }
    });
    // Another form was opened over this one, so nobody saw it stop.
    if (away.current) toast.message(soFar(now));
    setRun({ ...now, going: false });
    stay(true);
  };

  return (
    <section ref={panel} className={`${CARD} grid gap-4`} aria-labelledby="send-all-h">
      <div>
        <h2 id="send-all-h" ref={head} tabIndex={-1} className={`${H2} ${LANDS} outline-none`}>{t({ message: "Send the email to everyone who is ready", context: "camp desk" })}</h2>
        <p className={`${NOTE} mt-1`}>{t({ message: "Each person gets their own, with their name and a big button to their own page. Nobody sees who else got one.", context: "camp desk" })} {replyTo ? t({ message: `Replies go to ${replyTo}.`, context: "camp desk" }) : t({ message: "Replies go to the address the village sends from.", context: "camp desk" })}</p>
      </div>
      <div role="status" className="empty:hidden">
        {run ? <p className="text-lg font-semibold text-foreground">{going ? t({ message: "Keep this page open until it is done.", context: "camp desk" }) : soFar(run)}</p> : null}
        {left && !going ? <p className="mt-1">{t({ message: `Not written to yet: ${left}. Open this again to send to them.`, context: "camp desk, emails" })}</p> : null}
        {missed.length ? (
          <div className="mt-2 rounded-xl border border-destructive/60 p-4">
            <p className="font-semibold text-foreground">{t({ message: "It did not go to:", context: "camp desk, people an email was not sent to" })}</p>
            <ul className="mt-1 grid gap-1">{missed.map((x) => <li key={x.id}><strong>{x.name}</strong>: {x.why}</li>)}</ul>
          </div>
        ) : null}
      </div>
      {run && !going ? null : ready.length ? (
        <>
          <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {ready.map((p) => (
              <li key={p.id}>
                <Tick checked={picked.includes(p.id)} disabled={going} onTick={(on) => setPicked(on ? [...picked, p.id] : picked.filter((id) => id !== p.id))}>
                  <span className="min-w-0 break-words">{p.name}{going && run.sent.includes(p.id) ? <span className="ml-2 text-sm font-semibold text-open">{t({ message: "Sent", context: "camp desk, an email that has gone" })}</span> : null}</span>
                </Tick>
              </li>
            ))}
          </ul>
          {first ? (
            <details open>
              <summary className="cursor-pointer py-3 font-semibold text-foreground">{t({ message: `Read it as ${firstName} will`, context: "camp desk, opens the email" })}</summary>
              <div tabIndex={0} className={`${TILE} max-h-72 overflow-y-auto text-sm text-foreground`}>
                <p className="font-semibold">{subject}</p>
                <p className="mt-3 whitespace-pre-wrap break-words">{fillMessage(message, first, t({ message: "(their own link)", context: "camp desk, stands for a private link in an email" }), village)}</p>
              </div>
            </details>
          ) : null}
        </>
      ) : (
        <p className="text-foreground">{t({ message: "Everyone with a yes and an email address has had it.", context: "camp desk" })}</p>
      )}
      {others.length ? <div className={`${NOTE} grid gap-2`}>{others.map((x) => <p key={x}>{x}</p>)}</div> : null}
      <div className={ROW}>
        {run || !ready.length ? null : <Btn k="main" disabled={!n} onClick={() => void send()}>{t({ message: plural(n, { one: "Send to # person now", other: "Send to # people now" }), context: "camp desk" })}</Btn>}
        {going ? <Btn k="main" disabled>{soFar(run)}</Btn> : null}
        {going ? <Btn disabled={stopping} onClick={() => { stop.current = true; setStopping(true); }}>{stopping ? t({ message: "Stopping", context: "camp desk, no more emails after this one" }) : t({ message: "Stop after this one", context: "camp desk" })}</Btn> : <Btn onClick={onDone}>{run ? t({ message: "Close", context: "camp desk" }) : t({ message: "Not yet", context: "camp desk" })}</Btn>}
      </div>
    </section>
  );
}
