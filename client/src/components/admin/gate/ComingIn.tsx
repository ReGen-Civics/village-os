/**
 * COMING IN, for a reader the desk refuses (a steward who is not an admin, an agent account): what waits on them and the
 * members' proposals, with who may read the whole list. The board draws it in the one place (Board.tsx; the lead, 30 Nov
 * 2026). Everybody else reads the board. What this page also drew for them, every proposal by role and by stage, nobody had
 * been able to reach since that day, and it left on 23 Dec 2026.
 *
 * What it reads, and nothing else: what waits on this reader (`GET /api/governance/waiting-on-me`) and the members'
 * applications. It writes nothing; every chip is a door to the application's own page, where each press keeps its own gate.
 *
 * NO NUMBER ABOUT APPLICANTS. There is no total, no count per role or "waiting"; a date ("Arrived 20 Nov") is a date.
 * comingInModel.test.ts holds the model to it and ComingIn.test.tsx holds the page. People do score, in their calls (by the
 * founder's own interview process), so the page says what is true: no software scores, ranks or counts anyone here.
 */
import "./gate.css";
import { useCallback, useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { ReadLine, gardenRead, readyData } from "@/components/admin/gardenMount/gardenRead";
import { KitList, KitRow, KitYourMove } from "@/components/kit/KitPieces";
import { doorTo } from "./cardDoor";
import { useOnboardingRoleName } from "./useOnboardingRoleName";
import { arrivedOn, comingInOf, memberYoursOf, yoursOf, type AnyChip, type ComingIn as Model, type DeskMember } from "./comingInModel";

const list = (names: readonly string[]): string => new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names);

export default function ComingIn({ token, onOpenView }: { token: string; onOpenView?: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const { t } = useLingui();
  /** Null while it reads. Each of the two reads says for itself when it did not come back. */
  const [read, setRead] = useState<{ model: Model; membersOk: boolean; mineOk: boolean } | null>(null);

  const load = useCallback(async () => {
    setRead(null);
    const h = authHeaders(token);
    const [mine, members] = await Promise.all([
      gardenRead(`${API_BASE}/governance/waiting-on-me`, h, (b) => (b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).length > 0 ? b : null)),
      gardenRead(`${API_BASE}/governance/role-applications`, h, (b) => {
        const v = (b as { applications?: unknown } | null)?.applications;
        return Array.isArray(v) ? v : null;
      }),
    ]);
    const body = readyData(mine);
    const membersOk = members.phase === "ready";
    setRead({ membersOk, mineOk: mine.phase === "ready", model: comingInOf([], yoursOf(body), membersOk ? (members.data as DeskMember[]) : [], memberYoursOf(body), body) });
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const door = (c: AnyChip) => doorTo(c.ref, null, onOpenView);
  const chipRow = (c: AnyChip) => {
    const first = c.firstName;
    const when = arrivedOn(c.arrived);
    const name = c.name;
    const roles = list(c.roles);
    return (
      <KitRow
        key={c.ref}
        person={{ name: c.name }}
        title={c.kind === "waiting" && c.roles.length ? <Trans context="admin gate, the card's title">{name} for {roles}</Trans> : c.name}
        current={c.yours}
        line={
          <>
            {c.arrived ? <Trans context="admin gate, a chip's arrival">Arrived {when}</Trans> : null}
            {c.arrived ? " · " : null}
            {c.yours ? <Trans context="admin gate, a chip that waits on this reader">Your move</Trans> : c.kind === "member" ? c.statusWords : null}
          </>
        }
        end={<a className="gate-open" {...door(c)} aria-label={t({ message: `Open ${first}'s proposal`, context: "admin gate, a chip's door" })}><Trans context="admin gate, a chip's door, short">Open</Trans></a>}
      />
    );
  };
  const membersWords = t({ message: "Members proposing", context: "admin gate, a band's members' applications" });

  return (
    <section className="gate-coming" data-gate-view="coming-in" aria-labelledby="gate-coming-title">
      <div>
        <h3 id="gate-coming-title" className="gate-title"><Trans context="admin gate, the first page">Coming in</Trans></h3>
        <p className="gate-lede"><Trans context="admin gate, the page of a reader who may not see the whole list: its lede">What waits on you, and the members proposing for a role, in the order they arrived. No software scores, ranks or counts anyone here; people's scorecards are theirs.</Trans></p>
      </div>
      {!read ? (
        <p className="gate-note" role="status"><Trans context="admin gate, loading">Loading…</Trans></p>
      ) : (
        <>
          <RefusedNote />
          {read.membersOk ? null : (
            <div className="gate-note" role="alert" data-gate-members-failed="">
              <p><Trans context="admin gate, the members' applications did not load">Proposals from members did not load.</Trans></p>
              <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate, retry">Try again</Trans></button>
            </div>
          )}
          <YourMove mine={read.model.yourTurn} mineOk={read.mineOk} onRetry={() => void load()} door={door} />
          {read.model.waiting.length > 0 ? (
            <section className="gate-band" data-gate-band="waiting">
              <h4 className="gate-role"><Trans context="admin gate, what waits on a reader who may not see the whole list">Waiting on you</Trans></h4>
              <KitList label={t({ message: "Waiting on you", context: "admin gate, what waits on a reader who may not see the whole list" })}>{read.model.waiting.map(chipRow)}</KitList>
            </section>
          ) : null}
          {read.model.bands.map((band) => (
            <section key={band.roleId} className="gate-band" aria-label={band.role} data-gate-band={band.roleId} data-gate-members={band.roleId}>
              <h4 className="gate-role">{band.role}</h4>
              <h5 className="gate-stage-name">{membersWords}</h5>
              <KitList label={`${band.role}: ${membersWords}`}>{band.members.map(chipRow)}</KitList>
            </section>
          ))}
          {read.model.membersWithoutRole.length > 0 ? (
            <section className="gate-band" data-gate-band="members-none">
              <h4 className="gate-role"><Trans context="admin gate, members applying with no role named">Members proposing, no role named</Trans></h4>
              <KitList label={t({ message: "Members proposing, no role named", context: "admin gate, members applying with no role named" })}>{read.model.membersWithoutRole.map(chipRow)}</KitList>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * Who may read the whole list, said plainly: admins, the people who hold the power to work the village's queues, and the
 * people who hold the role that welcomes newcomers, by that role's own name when the page can read it. It asks for the
 * role's name only here, so no other reader's page makes the two reads.
 */
function RefusedNote() {
  const role = useOnboardingRoleName();
  return (
    <p className="gate-note" data-gate-desk-refused="">
      {role ? (
        <Trans context="admin gate, the desk is not this reader's to read, with the welcoming role named">The whole list of people proposing from outside is for admins, for people who hold the power to work the village's queues, and for people who hold {role}, the role that welcomes newcomers. You see what waits on you, and the members' proposals.</Trans>
      ) : (
        <Trans context="admin gate, the desk is not this reader's to read">The whole list of people proposing from outside is for admins, for people who hold the power to work the village's queues, and for people who hold the role that welcomes newcomers. You see what waits on you, and the members' proposals.</Trans>
      )}
    </p>
  );
}

/** The oldest thing that waits on this reader, in full. A read that did not come back says so, and never "Nothing waits on you" (QA P4-7, P9-7). */
function YourMove({ mine, mineOk, onRetry, door }: { mine: AnyChip | null; mineOk: boolean; onRetry: () => void; door: (c: AnyChip) => ReturnType<typeof doorTo> }) {
  const { t } = useLingui();
  if (!mine) {
    return mineOk ? (
      <p className="gate-note" data-gate-nothing-yours=""><Trans context="admin gate, nothing waits on a reader who may not see the whole list">Nothing waits on you right now.</Trans></p>
    ) : (
      <ReadLine read={{ phase: "failed" }} thing={t({ message: "What waits on you", context: "admin gate, the read of what waits on this reader" })} onRetry={onRetry} className="gate-note" retryClassName="gate-retry" />
    );
  }
  const name = mine.name;
  const roles = list(mine.roles);
  const first = mine.firstName;
  const when = arrivedOn(mine.arrived);
  return (
    <KitYourMove
      level={4}
      title={mine.roles.length ? <Trans context="admin gate, the card's title">{name} for {roles}</Trans> : mine.name}
      facts={<>{mine.kind === "member" ? mine.statusWords : ""}{mine.arrived ? `${mine.kind === "waiting" ? "" : " · "}${t({ message: `Arrived ${when}`, context: "admin gate, a chip's arrival" })}` : ""}</>}
      body={
        mine.kind !== "waiting"
          ? mine.next
          : mine.ask === "consent"
            ? t({ message: "Your circle asks you to consent or object.", context: "admin gate, what a proposal waiting on the reader asks: consent" })
            : t({ message: "You may accept the proposal, or decline it.", context: "admin gate, what a proposal waiting on the reader asks: adopt" })
      }
      act={<a className="gate-open" {...door(mine)}><Trans context="admin gate, the card's door">Open {first}'s proposal</Trans></a>}
    />
  );
}
