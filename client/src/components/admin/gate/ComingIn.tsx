/**
 * COMING IN, the Gate's first page (GATE.md 2.3, step 1 of 5.3): every application from a person with no account, by
 * role and by stage, in the order they arrived. Nobody here is scored, ranked or counted.
 *
 * What it reads, and nothing else: the desk (`GET /api/admin/open-proposals`, asks `intake.moderate`) and what waits on
 * this reader (`GET /api/governance/waiting-on-me`). It writes nothing; every chip is a door to the application's own
 * page, where each press keeps its own gate. The shell draws the place's name and its one lantern; this page draws none.
 *
 * NO NUMBER ABOUT APPLICANTS. There is no total, no count per role, per stage or "waiting"; a date ("Arrived 20 Nov")
 * is a date. comingInModel.test.ts holds the model to it and ComingIn.test.tsx holds the page. People do score, in their calls (by the founder's own interview process), so the page says what is true: no software scores, ranks or counts anyone here.
 */
import "./gate.css";
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { TRACK } from "@shared/applicantOnboarding";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { KitList, KitRow, KitYourMove } from "@/components/kit/KitPieces";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { arrivedOn, comingInOf, memberYoursOf, yoursOf, type AnyChip, type ComingIn as Model, type DeskApplication, type DeskMember } from "./comingInModel";

type Read = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; model: Model; membersOk: boolean };

const list = (names: readonly string[]): string => new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names);

/** The address of one application's path in the Gate (step 2): a link a person can copy and share. */
const doorOf = (c: AnyChip): string => viewAddress("gate", "application", { id: c.ref });

type OpenView = (view: string, params?: Readonly<Record<string, string>>) => void;
/** A door that opens the path in place, and still works as a link (a new tab, a copied address). */
type Door = (c: AnyChip) => { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void };

export default function ComingIn({ token, onOpenView }: { token: string; onOpenView?: OpenView }) {
  const { t } = useLingui();
  const stageWords = useTrackStageWords();
  const [read, setRead] = useState<Read>({ phase: "loading" });

  const load = useCallback(async () => {
    setRead({ phase: "loading" });
    try {
      const res = await fetch(`${API_BASE}/admin/open-proposals`, { headers: authHeaders(token) });
      if (!res.ok) throw new Error(String(res.status));
      const desk = (await res.json()) as { proposals?: DeskApplication[] };
      // What waits on this reader is a second read: if it fails, nothing is marked "Your move" and the page still draws.
      const mine = await fetch(`${API_BASE}/governance/waiting-on-me`, { headers: authHeaders(token) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      // Members' applications are a third read, and a read that fails says so: it never draws as "none".
      const members = await fetch(`${API_BASE}/governance/role-applications`, { headers: authHeaders(token) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      const membersOk = !!members && Array.isArray(members.applications);
      setRead({
        phase: "ready",
        membersOk,
        model: comingInOf(Array.isArray(desk.proposals) ? desk.proposals : [], yoursOf(mine), membersOk ? (members.applications as DeskMember[]) : [], memberYoursOf(mine)),
      });
    } catch {
      setRead({ phase: "failed" });
    }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const door: Door = (c) => ({
    href: doorOf(c),
    onClick: (e) => {
      if (!onOpenView || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      onOpenView("application", { id: c.ref });
    },
  });

  const chipRow = (c: AnyChip) => {
    const first = c.firstName;
    const when = arrivedOn(c.arrived);
    const who = c.whoShort;
    return (
    <KitRow
      key={c.ref}
      person={{ name: c.name }}
      title={c.name}
      current={c.yours}
      line={
        <>
          {c.arrived ? <Trans context="admin gate, a chip's arrival">Arrived {when}</Trans> : null}
          {c.arrived ? " · " : null}
          {c.yours ? <Trans context="admin gate, a chip that waits on this reader">Your move</Trans> : c.kind === "member" ? c.statusWords : <Trans context="admin gate, a chip that waits on someone else">Waiting on {who}</Trans>}
        </>
      }
      end={<a className="gate-open" {...door(c)} aria-label={t({ message: `Open ${first}'s application`, context: "admin gate, a chip's door" })}><Trans context="admin gate, a chip's door, short">Open</Trans></a>}
    />
    );
  };

  return (
    <section className="gate-coming" data-gate-view="coming-in" aria-labelledby="gate-coming-title">
      <div>
        <h3 id="gate-coming-title" className="gate-title"><Trans context="admin gate, the first page">Coming in</Trans></h3>
        <p className="gate-lede"><Trans context="admin gate, the first page's lede">Everyone applying for a role, by role and by stage, in the order they arrived. No software scores, ranks or counts anyone here; people's scorecards are theirs.</Trans></p>
      </div>

      {read.phase === "loading" ? (
        <p className="gate-note" role="status"><Trans context="admin gate, loading">Loading…</Trans></p>
      ) : read.phase === "failed" ? (
        <div className="gate-note" role="alert">
          <p><Trans context="admin gate, the desk did not load">The list of people applying did not load. Try again.</Trans></p>
          <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate, retry">Try again</Trans></button>
        </div>
      ) : (
        <>
          {!read.membersOk ? (
            <div className="gate-note" role="alert" data-gate-members-failed="">
              <p><Trans context="admin gate, the members' applications did not load">Applications from members did not load. What is below is only the people applying from outside.</Trans></p>
              <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate, retry">Try again</Trans></button>
            </div>
          ) : null}
          <Loaded model={read.model} stageLabel={(s) => stageWords[s]} chipRow={chipRow} door={door} />
        </>
      )}
    </section>
  );
}

function Loaded({ model, stageLabel, chipRow, door }: { model: Model; stageLabel: (s: (typeof TRACK)[number]) => string; chipRow: (c: AnyChip) => ReactNode; door: Door }) {
  const { t } = useLingui();
  const mine = model.yourTurn;
  const oldest = model.oldest;
  const name = mine?.name ?? "";
  const roles = mine ? list(mine.roles) : "";
  const first = mine?.firstName ?? "";
  const oldFirst = oldest?.firstName ?? "";
  const oldWho = oldest?.whoShort ?? "";
  const when = mine ? arrivedOn(mine.arrived) : "";

  if (!oldest) {
    return <p className="gate-note"><Trans context="admin gate, nobody is applying">Nobody is applying right now.</Trans></p>;
  }

  return (
    <>
      {mine ? (
        <KitYourMove
          level={4}
          title={mine.roles.length ? <Trans context="admin gate, the card's title">{name} for {roles}</Trans> : mine.name}
          facts={<>{mine.kind === "member" ? mine.statusWords : stageLabel(mine.stage)}{mine.arrived ? ` · ${t({ message: `Arrived ${when}`, context: "admin gate, a chip's arrival" })}` : ""}</>}
          body={mine.next}
          act={<a className="gate-open" {...door(mine)}><Trans context="admin gate, the card's door">Open {first}'s application</Trans></a>}
        />
      ) : (
        <p className="gate-note" data-gate-nothing-yours="">
          <Trans context="admin gate, nothing waits on this reader">Nothing waits on you right now. The oldest application is {oldFirst}'s, and it waits on {oldWho}.</Trans>
        </p>
      )}

      {model.bands.map((band) => (
        <section key={band.roleId} className="gate-band" aria-label={band.role} data-gate-band={band.roleId}>
          <h4 className="gate-role">{band.role}</h4>
          {TRACK.filter((s) => band.byStage[s].length > 0).map((s) => (
            <div key={s} className="gate-stage" data-gate-stage={s}>
              <h5 className="gate-stage-name">{stageLabel(s)}</h5>
              <KitList label={`${band.role}: ${stageLabel(s)}`}>{band.byStage[s].map(chipRow)}</KitList>
            </div>
          ))}
          {band.members.length > 0 ? (
            <div className="gate-stage" data-gate-members={band.roleId}>
              <h5 className="gate-stage-name"><Trans context="admin gate, a band's members' applications">Members applying</Trans></h5>
              <KitList label={`${band.role}: ${t({ message: "Members applying", context: "admin gate, a band's members' applications" })}`}>{band.members.map(chipRow)}</KitList>
            </div>
          ) : null}
        </section>
      ))}

      {model.membersWithoutRole.length > 0 ? (
        <section className="gate-band" data-gate-band="members-none">
          <h4 className="gate-role"><Trans context="admin gate, members applying with no seat named">Members applying, no seat named</Trans></h4>
          <KitList label={t({ message: "Members applying, no seat named", context: "admin gate, members applying with no seat named" })}>{model.membersWithoutRole.map(chipRow)}</KitList>
        </section>
      ) : null}

      {model.withoutRole.length > 0 ? (
        <section className="gate-band" data-gate-band="none">
          <h4 className="gate-role"><Trans context="admin gate, applications that name no role">Talking with us, no role named</Trans></h4>
          <KitList label={t({ message: "Applications that name no role", context: "admin gate, a list's name" })}>{model.withoutRole.map(chipRow)}</KitList>
        </section>
      ) : null}
    </>
  );
}
