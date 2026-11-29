/**
 * THE NEXT ACT PANEL (GATE.md 2.4 and 2.5, step 3 of 5.3): above one application's path, whose move it is, the walkthrough's
 * own sentence for it, and, for the act a person may press next, "What this does" and "Who is told" with the letter's
 * subject, said BEFORE the press. The press itself is the deciders' page's own control below (through its own route, as
 * the person); this panel never presses, and says where it is.
 *
 * It reads two things the page already reads: the walkthrough (`/api/governance/applications/:ref/walkthrough`: the stage,
 * whose move, the next sentence, `you`) and the proposal (`/api/governance/open-proposals/:id`: the first name, the roles,
 * `you.mayAdopt`). After every press the page below reloads and this panel reads again (`version`), then says in one
 * polite live line what is now true and who was told.
 *
 * NO SCORE, LEVEL OR TOTAL is read here: neither read serves one to this panel, and nothing here sorts anyone.
 */
import "./gate.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { PrimaryAction } from "@shared/applicantOnboarding";
import { KitTells } from "@/components/kit/KitAct";
import { useOnboardingWords } from "@/components/openProposal/onboardingWords";
import { gameFetch, useGameConfig } from "@/lib/gameApi";
import { actForPrimary, mayPress, type ActFacts, type ActPower, type GateAct } from "./gateActs";

interface Served {
  now: string;
  primary: PrimaryAction;
  who: string;
  next: string;
  facts: ActFacts;
  flags: Partial<Record<ActPower, boolean>>;
}

/** A refusal (403 or 404: "not here for you") is its own answer, never a failed read (QA P4-11). */
const REFUSED = Symbol("refused");

async function read(path: string): Promise<any | null | typeof REFUSED> {
  try {
    const res = await gameFetch(path, { method: "GET", cache: "no-store" });
    if (res.ok) return await res.json();
    return res.status === 403 || res.status === 404 ? REFUSED : null;
  } catch {
    return null;
  }
}

export default function NextAct({ appId, version }: { appId: string; version: number }) {
  const { t } = useLingui();
  // The words are made here, where the macro reads them, and handed to the effects through a ref, so that reading the page
  // again never depends on the translator's identity.
  const words = {
    aRole: t({ message: "a role", context: "admin gate, a role not named" }),
    theApplicant: t({ message: "the applicant", context: "admin gate, the applicant when their name is not known" }),
    done: (first: string, subject: string, next: string) => t({ message: `Done. ${first} has been told by email: “${subject}”. Next: ${next}`, context: "admin gate, the line said after a press that sent a letter" }),
    doneNoLetter: (next: string) => t({ message: `Done. Next: ${next}`, context: "admin gate, the line said after a press" }),
  };
  const wr = useRef(words);
  wr.current = words;
  const OW = useOnboardingWords();
  const cfg = useGameConfig();
  const village = String(cfg?.project?.name ?? "").trim() || t({ message: "the village", context: "admin gate, the village's name when it is not known" });
  const [served, setServed] = useState<Served | null | "failed" | "not-yours">(null);
  const [live, setLive] = useState("");
  const before = useRef<{ act: GateAct | null; facts: ActFacts } | null>(null);
  const head = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    const [wtRead, prRead] = await Promise.all([
      read(`/api/governance/applications/${encodeURIComponent(appId)}/walkthrough`),
      read(`/api/governance/open-proposals/${encodeURIComponent(appId)}`),
    ]);
    if (wtRead === REFUSED) return setServed("not-yours");
    const wt = wtRead;
    const pr = prRead === REFUSED ? null : prRead;
    const track = wt?.walkthrough?.track;
    if (!track) return setServed("failed");
    const p = pr?.proposal;
    const names = Array.isArray(p?.roles) ? (p.roles as Array<{ name?: string | null }>).map((r) => r?.name).filter((n): n is string => !!n) : [];
    const roles = names.length ? new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names) : wr.current.aRole;
    const rn = wt.walkthrough.roleNames ?? {};
    const facts: ActFacts = {
      village,
      first: (typeof p?.proposer === "string" && p.proposer.trim()) || wr.current.theApplicant,
      roles,
      circle: rn.anchorCircle ?? null,
      finalCallRole: rn.finalCall ?? null,
    };
    const you = wt.walkthrough.you ?? {};
    const flags: Partial<Record<ActPower, boolean>> = {
      mayFirstReply: you.mayFirstReply,
      mayShortlist: you.mayShortlist,
      mayAskReferences: you.mayAskReferences,
      mayAddFinal: you.mayAddFinal,
      maySendToCircle: you.maySendToCircle,
      mayAdopt: p?.you?.mayAdopt,
      mayDecline: p?.you?.mayDecline,
      mayReview: p?.you?.mayReview,
    };
    setServed({ now: track.now, primary: track.primary, who: track.who, next: track.next, facts, flags });
  }, [appId, village]);

  useEffect(() => { void load(); }, [load, version]);

  // After a press: one polite line saying what is now true and who was told, and focus on the panel.
  useEffect(() => {
    if (!served || served === "failed" || served === "not-yours") return;
    const act = actForPrimary(served.primary);
    const prev = before.current;
    if (prev && prev.act && prev.act.key !== act?.key) {
      // A letter that goes only at a stage is said as sent only when the application reached it (QA P4-4).
      const reached = !prev.act.letterAt || served.now === prev.act.letterAt;
      const subject = reached ? prev.act.subject(prev.facts) : null;
      const first = prev.facts.first;
      const next = served.next;
      setLive(subject ? wr.current.done(first, subject, next) : wr.current.doneNoLetter(next));
      head.current?.focus();
    }
    before.current = { act, facts: served.facts };
  }, [served]);

  if (served === null) return null;
  if (served === "failed") {
    return (
      <section className="gate-next" data-gate-next-act="failed" role="alert">
        <p><Trans context="admin gate, the next act did not load">What comes next did not load. The page below still works.</Trans></p>
      </section>
    );
  }
  if (served === "not-yours") {
    return (
      <section className="gate-next" data-gate-next-act="not-yours">
        <p><Trans context="admin gate, the next act is for the application's own team (the server answered: not here for you)">What comes next is with this application's own team.</Trans></p>
      </section>
    );
  }

  const act = actForPrimary(served.primary);
  const may = !!act && mayPress(act, served.flags);
  const who = served.who;
  const name = OW.primary[served.primary];
  return (
    <section className="gate-next" data-gate-next-act={act?.key ?? "none"} aria-labelledby="gate-next-title">
      <p className="gate-eyebrow"><Trans context="admin gate, the next act panel's kicker">Next act</Trans></p>
      <h4 id="gate-next-title" ref={head} tabIndex={-1} className="gate-role">{name}</h4>
      <p className="gate-lede" data-gate-whose-move="">
        <Trans context="admin gate, whose move it is">Whose move: {who}.</Trans> {served.next}
      </p>
      {act && may ? (
        <>
          <KitTells does={act.does(served.facts)} told={act.told(served.facts)} />
          <p className="gate-small"><a className="gate-open" href="#walkthrough"><Trans context="admin gate, the door to the control below the panel">Go to the act below</Trans></a></p>
        </>
      ) : act ? (
        <p className="gate-note" data-gate-not-yours=""><Trans context="admin gate, an act this reader may not press">This is for {who}.</Trans></p>
      ) : null}
      <p className="gate-live" role="status" aria-live="polite" data-gate-live="">{live}</p>
    </section>
  );
}
