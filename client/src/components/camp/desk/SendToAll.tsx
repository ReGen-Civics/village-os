/**
 * The invitation to everybody who is ready for it, on one press by a host (the lead, 31 Dec 2026). The names are read
 * first and any of them can be left out. Each email is still one person's own, sent by the same door as in the walk, one
 * after another, so a page that closes halfway has written to nobody it does not say it has.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { fillMessage, hasYes, isAside, type CampPerson, type DeskView } from "@shared/camp";
import { CARD, H2, HINT, NOTE, TILE } from "@/components/journey/look";
import { useVillageName } from "@/hooks/useVillageName";
import { displayLocale } from "@/lib/displayLocale";
import { campCall, CampRefused, whyNot } from "../campApi";
import { Btn, ROW, Tick, type Act } from "../parts";

/** The mail provider takes two emails a second. */
const PACE_MS = 600;
/** The page's own way out, the village's email, or its hourly limit: the next one would fail the same way. */
const ENDS_IT = [0, 401, 403, 429, 503];
const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** They have a yes, have not answered yet, and no email to them was sent or left in doubt. */
const waits = (p: CampPerson): boolean => hasYes(p) && !p.reply && !p.emailed && !p.emailUnsure;
export const readyForEmail = (view: DeskView): CampPerson[] => (view.host && view.mailReady && view.desk.subject && view.desk.message ? view.people.filter((p) => waits(p) && p.hasEmail) : []);

interface Run {
  going: boolean;
  /** Who it was pressed for. The desk is read again while it runs, and this list stands still. */
  people: CampPerson[];
  total: number;
  sent: string[];
  not: { name: string; why: string }[];
}

export default function SendToAll({ view, act, onDone }: { view: DeskView; act: Act; onDone(): void }) {
  const { t } = useLingui();
  const village = useVillageName();
  const [out, setOut] = useState<readonly string[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const stop = useRef(false);
  const away = useRef(false);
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

  const ready = going ? run.people : readyForEmail(view);
  const chosen = ready.filter((p) => !out.includes(p.id));
  const names = (who: (p: CampPerson) => boolean) => new Intl.ListFormat(displayLocale()).format(view.people.filter(who).map((p) => p.name));
  const [bare, unsure, noYes, had] = [names((p) => waits(p) && !p.hasEmail), names((p) => p.emailUnsure), names((p) => !hasYes(p) && !p.decision && !isAside(p)), names((p) => p.emailed)];
  /** Who it leaves out, and why, so a yes to the list is a yes to what will happen. */
  const others = [
    noYes ? t({ message: `No yes yet: ${noYes}. Choose Invite for them first, and they join this list.`, context: "camp desk" }) : "",
    bare ? t({ message: `No email on file: ${bare}. Hand them their link, from their page in Walk the list.`, context: "camp desk" }) : "",
    unsure ? t({ message: `Started and never confirmed: ${unsure}. Ask them, then tick Email sent or send it again, from Walk the list.`, context: "camp desk, emails" }) : "",
    had ? t({ message: `Already had it: ${had}.`, context: "camp desk, emails" }) : "",
  ].filter(Boolean);
  const { subject, message, replyTo } = view.desk;
  const n = chosen.length;
  const first = chosen[0];
  const firstName = first?.name ?? "";
  const done = run?.sent.length ?? 0;
  const total = run?.total ?? 0;
  const soFar = (sent: number, all: number) => t({ message: `Sent to ${sent} of ${all}`, context: "camp desk, how many emails have gone" });

  const send = async () => {
    stop.current = false;
    const now: Run = { going: true, people: ready, total: chosen.length, sent: [], not: [] };
    setRun({ ...now });
    head.current?.focus();
    await act(async () => {
      for (const p of chosen) {
        if (stop.current) break;
        const [no] = await Promise.all([campCall("POST", `/desk/people/${p.id}/send`, { again: false }).then(() => null, (e: unknown) => ({ e })), rest(PACE_MS)]);
        if (no) now.not = [...now.not, { name: p.name, why: whyNot(no.e) }];
        else now.sent = [...now.sent, p.id];
        setRun({ ...now });
        if (no && ENDS_IT.includes(no.e instanceof CampRefused ? no.e.status : 0)) break;
      }
    });
    // Another form was opened over this one, so nobody saw it stop.
    if (away.current) toast.message(soFar(now.sent.length, now.total));
    setRun({ ...now, going: false });
    head.current?.focus();
  };

  return (
    <section className={`${CARD} grid gap-4`} aria-labelledby="send-all-h">
      <div>
        <h2 id="send-all-h" ref={head} tabIndex={-1} className={`${H2} outline-none`}>{t({ message: "Send the email to everyone who is ready", context: "camp desk" })}</h2>
        <p className={`${NOTE} mt-1`}>{t({ message: "Each person gets their own, with their own name and link in it. Nobody sees who else got one.", context: "camp desk" })} {replyTo ? t({ message: `Replies go to ${replyTo}.`, context: "camp desk" }) : t({ message: "Replies go to the address the village sends from.", context: "camp desk" })}</p>
      </div>
      {ready.length ? (
        <>
          <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {ready.map((p) => (
              <li key={p.id}>
                <Tick checked={!out.includes(p.id)} disabled={going} onTick={(on) => setOut(on ? out.filter((id) => id !== p.id) : [...out, p.id])}>
                  <span className="min-w-0 break-words">{p.name}{going && run.sent.includes(p.id) ? <span className="ml-2 text-sm font-semibold text-open">{t({ message: "Sent", context: "camp desk, an email that has gone" })}</span> : null}</span>
                </Tick>
              </li>
            ))}
          </ul>
          {first ? (
            <details>
              <summary className="cursor-pointer py-3 font-semibold text-foreground">{t({ message: `Read it as ${firstName} will`, context: "camp desk, opens the email" })}</summary>
              <div className={`${TILE} mt-2 text-sm text-foreground`}>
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
      {/* The buttons stay where they were pressed, so the second half of a double click lands on nothing that acts. */}
      <div className={ROW}>
        {ready.length ? <Btn k="main" disabled={going || !n} onClick={() => void send()}>{going ? soFar(done, total) : t({ message: plural(n, { one: "Send to # person now", other: "Send to # people now" }), context: "camp desk" })}</Btn> : null}
        {going ? <Btn onClick={() => { stop.current = true; }}>{t({ message: "Stop after this one", context: "camp desk" })}</Btn> : <Btn onClick={onDone}>{run ? t({ message: "Close", context: "camp desk" }) : t({ message: "Not yet", context: "camp desk" })}</Btn>}
        {going ? <span className={HINT}>{t({ message: "Keep this page open until it is done.", context: "camp desk" })}</span> : null}
      </div>
      <div role="status">
        {run && !going ? <p className="text-lg font-semibold text-foreground">{soFar(done, total)}</p> : null}
        {run?.not.length ? (
          <div className="mt-2 rounded-xl border border-destructive/60 p-4">
            <p className="font-semibold text-foreground">{t({ message: "It did not go to:", context: "camp desk, people an email was not sent to" })}</p>
            <ul className="mt-1 grid gap-1">{run.not.map((x, i) => <li key={i}><strong>{x.name}</strong>: {x.why}</li>)}</ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
