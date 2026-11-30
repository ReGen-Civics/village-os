/**
 * THE INVESTOR DOOR (design STAGE.md 2.7, step 5 of 5.3): everyone who asked to read the investor page, in the order
 * they asked, with nobody scored, ranked or counted.
 *
 * It reads the answers the forms desk already reads (`GET /api/admin/submissions?type=investor-interest`, behind its
 * own gate) and decides through the desk's own route (`PUT /api/admin/submissions/:id/status`, behind
 * `intake.moderate`), as the person. Accepting writes one key to the investor page and nothing else: no account, no
 * invitation, no email (the lead, 27 Nov 2026). Investor wording stays the server's: this shows a reader's own answers
 * and the desk's own sentences, and adds no investor terms, figures or pitch words (Rye, 27 Nov).
 *
 * Letting someone in is a person's alone (Q13): the kit's full panel stands above the press, and nothing here is
 * reachable by a key.
 *
 * WHO HOLDS A KEY is read from the keys themselves (`GET /api/admin/investor-access`, Rye's yes of 30 Nov 2026), so a
 * key whose answer is gone shows and closes (`DELETE /api/admin/investor-access/:key`, behind `intake.moderate`). When
 * that read is not there the holders are read from the accepted answers, as before, and the page says so.
 */
import { useCallback, useEffect, useState } from "react";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_PRIMARY, BTN_SECONDARY, EYEBROW, HINT, TILE } from "@/components/journey/look";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import ShowAsk from "./ShowAsk";
import { INVESTOR_INTEREST, investorGroups, type AccessKeyRow, type Interest, type InterestRow } from "./investorList";
import type { StageWords } from "./stageWords";

export interface InvestorsViewProps {
  token: string;
  words: StageWords;
  /** The investor page's gate, when known. */
  gate: boolean | null;
  /** Whether a visitor can reach the investor page at all now (the story switches). */
  pageServed: boolean | null;
}

type Read = { phase: "reading" } | { phase: "refused" } | { phase: "failed" } | { phase: "ready"; rows: InterestRow[]; keys: AccessKeyRow[] | null };

/** The keys, or null when they could not be read: the view then reads the holders from the answers. */
const readKeys = (token: string): Promise<AccessKeyRow[] | null> =>
  fetch(`${API_BASE}/admin/investor-access`, { headers: authHeaders(token) })
    .then(async (r) => {
      if (!r.ok) return null;
      const body = await r.json().catch(() => null);
      return Array.isArray(body?.keys) ? (body.keys as AccessKeyRow[]) : null;
    })
    .catch(() => null);

export default function InvestorsView({ token, words, gate, pageServed }: InvestorsViewProps) {
  const w = words.investors;
  const [read, setRead] = useState<Read>({ phase: "reading" });
  const [asking, setAsking] = useState<Interest | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ id: string; text: string; alert?: boolean } | null>(null);

  const load = useCallback(() => {
    fetch(`${API_BASE}/admin/submissions?type=${INVESTOR_INTEREST}`, { headers: authHeaders(token) })
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) return setRead({ phase: "refused" });
        if (!r.ok) return setRead({ phase: "failed" });
        const body = await r.json().catch(() => null);
        if (!Array.isArray(body)) return setRead({ phase: "failed" });
        setRead({ phase: "ready", rows: body, keys: await readKeys(token) });
      })
      .catch(() => setRead({ phase: "failed" }));
  }, [token]);
  useEffect(load, [load]);

  const decide = async (one: Interest, status: "accepted" | "declined") => {
    setBusy(true);
    setSaid(null);
    try {
      const res = await fetch(`${API_BASE}/admin/submissions/${encodeURIComponent(one.id)}/status`, {
        method: "PUT",
        headers: authHeaders(token, { "Content-Type": "application/json" }),
        body: JSON.stringify({ status }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(d, w.didNotSave));
      setSaid({ id: one.id, text: status === "accepted" ? w.letIn(one.name) : w.closed(one.name) });
      setAsking(null);
      load();
    } catch (e) {
      setSaid({ id: one.id, text: words.story.refused(e instanceof Error ? e.message : w.didNotSave), alert: true });
    } finally {
      setBusy(false);
    }
  };

  const closeKey = async (k: AccessKeyRow, who: string) => {
    setBusy(true);
    setSaid(null);
    try {
      const res = await fetch(`${API_BASE}/admin/investor-access/${encodeURIComponent(k.key)}`, { method: "DELETE", headers: authHeaders(token) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(d, w.didNotSave));
      setSaid({ id: k.key, text: w.closed(who) });
      load();
    } catch (e) {
      setSaid({ id: k.key, text: words.story.refused(e instanceof Error ? e.message : w.didNotSave), alert: true });
    } finally {
      setBusy(false);
    }
  };

  const keyAlone = (k: AccessKeyRow) => {
    const who = k.name || (k.kind === "account" ? w.keyAloneAccount : k.emailKey || k.key);
    return (
      <li key={k.key} className={`${TILE} flex flex-col gap-2`} data-stage-key={k.key}>
        <p className="min-w-0 text-base text-foreground">{w.keyAloneName(who, k.grantedAt.slice(0, 10))}</p>
        <KitAct kind="lets-in" does={w.closeDoes} told={[w.closeTold]}>
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void closeKey(k, who)} data-stage-close-key={k.key}>
            {w.closeAct(who.split(/\s+/)[0] || who)}
          </button>
        </KitAct>
        {said?.id === k.key ? <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>{said.text}</p> : null}
      </li>
    );
  };

  const reachedLine = (one: Interest) => (one.reached === "account" ? w.byAccount : one.reached === "proven" ? w.byProven : w.byUnproven);

  const person = (one: Interest, act: "let-in" | "close" | "none") => (
    <li key={one.id} className={`${TILE} flex flex-col gap-2`} data-stage-investor={one.id} data-stage-investor-reached={one.reached}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 text-base text-foreground">
          <span className="font-semibold">{one.name}</span> <span className="text-sm text-muted-foreground">{reachedLine(one)} {w.asked(one.asked.slice(0, 10))}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {one.answers.length > 0 ? (
            <button type="button" className={BTN_SECONDARY} aria-expanded={opened === one.id} onClick={() => setOpened((o) => (o === one.id ? null : one.id))}>
              {w.readAnswers}
            </button>
          ) : null}
          {act === "let-in" && one.reached !== "unproven" ? (
            <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => setAsking(one)} data-stage-let-in={one.id}>
              {w.letInAct}
            </button>
          ) : null}
        </div>
      </div>
      {act === "let-in" && one.reached === "unproven" ? <p className={HINT}>{w.unproven}</p> : null}
      {opened === one.id ? (
        <dl className="flex flex-col gap-1" data-stage-investor-answers="">
          {one.answers.map(([k, v]) => (
            <div key={k} className="flex flex-wrap gap-2 text-sm">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {act === "close" ? (
        <KitAct kind="lets-in" does={w.closeDoes} told={[w.closeTold]}>
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void decide(one, "declined")} data-stage-close={one.id}>
            {w.closeAct(one.firstName)}
          </button>
        </KitAct>
      ) : null}
      {said?.id === one.id ? <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>{said.text}</p> : null}
    </li>
  );

  const groups = read.phase === "ready" ? investorGroups(read.rows, read.keys) : null;
  const group = (title: string, list: Interest[], act: "let-in" | "close" | "none", note?: string) =>
    list.length === 0 ? null : (
      <section className="flex flex-col gap-2" data-stage-investor-group={title}>
        <h4 className="text-base font-semibold text-foreground">{title}</h4>
        {note ? <p className={HINT}>{note}</p> : null}
        <ul className="flex flex-col gap-2">{list.map((one) => person(one, act))}</ul>
      </section>
    );

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-6" data-stage-investors="">
      <p className={EYEBROW}>{w.eyebrow}</p>
      <h3 className="font-display text-2xl leading-tight text-foreground">{w.heading}</h3>
      <p className="text-base leading-relaxed text-muted-foreground">{w.lede}</p>
      {gate !== null ? <p className={HINT} data-stage-gate={gate ? "on" : "off"}>{gate ? w.gateOn : w.gateOff}</p> : null}
      {pageServed === false ? <p className="text-base text-foreground" data-stage-investor-unreachable="">{w.unreachable}</p> : null}

      {read.phase === "reading" ? <p className={HINT}>{words.story.reading}</p> : null}
      {read.phase === "refused" ? <p className="text-base text-foreground">{w.refused}</p> : null}
      {read.phase === "failed" ? <p role="alert" className="text-base text-destructive">{w.failed}</p> : null}
      {groups ? (
        <>
          {groups.asking.length === 0 ? <p className="text-base text-foreground">{w.quiet}</p> : null}
          {group(w.groups.asking, groups.asking, "let-in")}
          {groups.holding.length === 0 && groups.keysAlone.length === 0 ? (
            <p className={HINT}>{w.noKeys}</p>
          ) : (
            group(w.groups.holding, groups.holding, "close", groups.fromKeys ? w.readFromKeys : w.readFromAnswers)
          )}
          {groups.keysAlone.length === 0 ? null : (
            <section className="flex flex-col gap-2" data-stage-investor-group={w.groups.keysAlone}>
              <h4 className="text-base font-semibold text-foreground">{w.groups.keysAlone}</h4>
              <p className={HINT}>{w.keysAloneNote}</p>
              <ul className="flex flex-col gap-2">{groups.keysAlone.map(keyAlone)}</ul>
            </section>
          )}
          {group(w.groups.keyClosed, groups.keyClosed, "none", w.keyClosedNote)}
          {group(w.groups.acceptedNobody, groups.acceptedNobody, "none", w.unproven)}
          {group(w.groups.declined, groups.declined, "let-in")}
        </>
      ) : null}

      {asking ? (
        <ShowAsk
          title={w.ask.title(asking.name)}
          lines={[w.ask.sees, w.ask.how(asking.reached === "account" ? w.ask.byAccount : w.ask.byProven), w.ask.nothingElse]}
          after={said?.id === asking.id && said.alert ? <p role="alert" className="text-destructive">{said.text}</p> : undefined}
          told={[w.ask.told(asking.firstName)]}
          yes={w.ask.yes}
          no={w.ask.no}
          busy={busy}
          onYes={() => void decide(asking, "accepted")}
          onNo={() => setAsking(null)}
        />
      ) : null}
    </section>
  );
}
