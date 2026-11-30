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
import { ReadLine, gardenRead, readyData } from "@/components/admin/gardenMount/gardenRead";
import { KitList, KitRow, KitYourMove } from "@/components/kit/KitPieces";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { useOnboardingRoleName } from "./useOnboardingRoleName";
import { arrivedOn, comingInOf, memberYoursOf, yoursOf, type AnyChip, type ComingIn as Model, type DeskApplication, type DeskMember } from "./comingInModel";

/** `refused`: the desk answered this reader 401 or 403, which is "not yours to read", and never "did not load". */
type Read = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; model: Model; membersOk: boolean; mineOk: boolean; refused: boolean };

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
    const h = authHeaders(token);
    const listOf = <K extends string>(key: K) => (b: unknown) => {
      const v = (b as Record<string, unknown> | null)?.[key];
      return Array.isArray(v) ? v : null;
    };
    // Three reads, each ending loading, ready, refused or failed (gardenRead, with its timeout). A desk refused (401 or
    // 403) is "not yours to read", and never "did not load"; a desk that failed fails the page.
    const [desk, mine, members] = await Promise.all([
      gardenRead(`${API_BASE}/admin/open-proposals`, h, listOf("proposals")),
      gardenRead(`${API_BASE}/governance/waiting-on-me`, h, (b) => (b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).length > 0 ? b : null)),
      gardenRead(`${API_BASE}/governance/role-applications`, h, listOf("applications")),
    ]);
    if (desk.phase === "failed") { setRead({ phase: "failed" }); return; }
    const refused = desk.phase === "refused";
    // What waits on this reader is a read of its own: when it did not come back ready, the page says so and never "Nothing waits".
    const mineBody = readyData(mine);
    const membersOk = members.phase === "ready";
    setRead({
      phase: "ready",
      membersOk,
      mineOk: mine.phase === "ready",
      refused,
      model: comingInOf((readyData(desk) ?? []) as DeskApplication[], yoursOf(mineBody), membersOk ? (members.data as DeskMember[]) : [], memberYoursOf(mineBody), mineBody),
    });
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
          {read.refused ? <RefusedNote /> : null}
          {!read.membersOk ? (
            <div className="gate-note" role="alert" data-gate-members-failed="">
              <p><Trans context="admin gate, the members' applications did not load">Applications from members did not load.</Trans></p>
              <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate, retry">Try again</Trans></button>
            </div>
          ) : null}
          <Loaded model={read.model} refused={read.refused} mineOk={read.mineOk} onRetry={() => void load()} stageLabel={(s) => stageWords[s]} chipRow={chipRow} door={door} />
        </>
      )}
    </section>
  );
}

/**
 * What a reader reads when the desk refuses them, saying plainly who may read the whole list: admins, the people who hold
 * the power to work the village's queues, and the people who hold the role that welcomes newcomers, by that role's own name
 * when the page can read it. It asks for the role's name only here, so no other reader's page makes the two reads.
 */
function RefusedNote() {
  const role = useOnboardingRoleName();
  return (
    <p className="gate-note" data-gate-desk-refused="">
      {role ? (
        <Trans context="admin gate, the desk is not this reader's to read, with the welcoming role named">The whole list of people applying from outside is for admins, for people who hold the power to work the village's queues, and for people who hold {role}, the role that welcomes newcomers. You see what waits on you, and the members' applications.</Trans>
      ) : (
        <Trans context="admin gate, the desk is not this reader's to read">The whole list of people applying from outside is for admins, for people who hold the power to work the village's queues, and for people who hold the role that welcomes newcomers. You see what waits on you, and the members' applications.</Trans>
      )}
    </p>
  );
}

function Loaded({ model, refused, mineOk, onRetry, stageLabel, chipRow, door }: { model: Model; refused: boolean; mineOk: boolean; onRetry: () => void; stageLabel: (s: (typeof TRACK)[number]) => string; chipRow: (c: AnyChip) => ReactNode; door: Door }) {
  const { t } = useLingui();
  const mine = model.yourTurn;
  const oldest = model.oldest;
  const name = mine?.name ?? "";
  const roles = mine ? list(mine.roles) : "";
  const first = mine?.firstName ?? "";
  const oldFirst = oldest?.firstName ?? "";
  const oldWho = oldest?.whoShort ?? "";
  const when = mine ? arrivedOn(mine.arrived) : "";

  // A reader the desk refuses sees only part of the list, so "nobody is applying" and "the oldest is..." would be untrue.
  // What waits on this reader did not come back: say so, and never "Nothing waits on you" (QA P4-7, P9-7).
  const mineFailed = <ReadLine read={{ phase: "failed" }} thing={t({ message: "What waits on you", context: "admin gate, the read of what waits on this reader" })} onRetry={onRetry} className="gate-note" retryClassName="gate-retry" />;
  if (!oldest) {
    return refused && !mineOk ? mineFailed : refused ? (
      <p className="gate-note" data-gate-nothing-yours=""><Trans context="admin gate, nothing waits on a reader who may not see the whole list">Nothing waits on you right now.</Trans></p>
    ) : (
      <p className="gate-note"><Trans context="admin gate, nobody is applying">Nobody is applying right now.</Trans></p>
    );
  }
  const askLine = mine?.kind === "waiting"
    ? mine.ask === "consent"
      ? t({ message: "Your circle asks you to consent or object.", context: "admin gate, what a proposal waiting on the reader asks: consent" })
      : t({ message: "You may accept the proposal, or decline it.", context: "admin gate, what a proposal waiting on the reader asks: adopt" })
    : (mine?.next ?? "");

  return (
    <>
      {mine ? (
        <KitYourMove
          level={4}
          title={mine.roles.length ? <Trans context="admin gate, the card's title">{name} for {roles}</Trans> : mine.name}
          facts={<>{mine.kind === "member" ? mine.statusWords : mine.kind === "outside" ? stageLabel(mine.stage) : ""}{mine.arrived ? `${mine.kind === "waiting" ? "" : " · "}${t({ message: `Arrived ${when}`, context: "admin gate, a chip's arrival" })}` : ""}</>}
          body={askLine}
          act={<a className="gate-open" {...door(mine)}><Trans context="admin gate, the card's door">Open {first}'s application</Trans></a>}
        />
      ) : !mineOk ? mineFailed : refused ? (
        <p className="gate-note" data-gate-nothing-yours="">
          <Trans context="admin gate, nothing waits on a reader who may not see the whole list">Nothing waits on you right now.</Trans>
        </p>
      ) : (
        <p className="gate-note" data-gate-nothing-yours="">
          <Trans context="admin gate, nothing waits on this reader">Nothing waits on you right now. The oldest application is {oldFirst}'s, and it waits on {oldWho}.</Trans>
        </p>
      )}

      {model.waiting.length > 0 ? (
        <section className="gate-band" data-gate-band="waiting">
          <h4 className="gate-role"><Trans context="admin gate, what waits on a reader who may not see the whole list">Waiting on you</Trans></h4>
          <KitList label={t({ message: "Waiting on you", context: "admin gate, what waits on a reader who may not see the whole list" })}>{model.waiting.map(chipRow)}</KitList>
        </section>
      ) : null}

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
          <h4 className="gate-role"><Trans context="admin gate, members applying with no role named">Members applying, no role named</Trans></h4>
          <KitList label={t({ message: "Members applying, no role named", context: "admin gate, members applying with no role named" })}>{model.membersWithoutRole.map(chipRow)}</KitList>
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
