/**
 * /camp/admin: where the team plans an invited gathering (docs/modules/camp.md). Who is coming, the votes and the
 * decision, who reaches out, what was sent, the shape of the week, and what everybody tells guests. The server asks
 * the gate for `camp.desk`, and for `camp.host` on what only a host may do.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_CLEAR_DAYS, CAMP_FORGET_DAYS, CAMP_MODULE, CAMP_PATH, DESK_STEPS, PROPOSALS, inStep, type CampPrivate, type DeskStep, type DeskView } from "@shared/camp";
import Layout from "@/components/Layout";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ModuleGate, { SignInToSee } from "@/components/modules/ModuleGate";
import MicInput from "@/components/form/MicInput";
import { campCall, CampRefused } from "@/components/camp/campApi";
import { span, villageNow } from "@/components/camp/campDates";
import DeskHead from "@/components/camp/desk/DeskHead";
import ForHosts from "@/components/camp/desk/ForHosts";
import PeopleList from "@/components/camp/desk/PeopleList";
import PersonForm from "@/components/camp/desk/PersonForm";
import SettingsForm, { BringIn } from "@/components/camp/desk/SettingsForm";
import Walk from "@/components/camp/desk/Walk";
import { Answers, WeekShape } from "@/components/camp/desk/WeekAndAnswers";
import type { Desk } from "@/components/camp/desk/deskParts";
import { GROUP_ORDER, PROPOSAL_WORDS, STEP_WORDS, say } from "@/components/camp/desk/deskWords";
import type { Act } from "@/components/camp/parts";
import { useLive } from "@/components/camp/useLive";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, EYEBROW, FIELD, H1, HINT, LINK, NOTE, TAB, TAB_ON, WORLD } from "@/components/journey/look";
import { useAuth } from "@/contexts/AuthContext";
import { useModules } from "@/modules/ModuleProvider";

type Panel = "" | "add" | "edit" | "settings" | "import" | "next";

export default function CampDesk() {
  const { t } = useLingui();
  const { user, loading: signingIn } = useAuth();
  const modules = useModules();
  const on = modules.modules.some((m) => m.id === CAMP_MODULE);
  const [view, setView] = useState<DeskView | null>(null);
  const [closed, setClosed] = useState<{ words: string; start: boolean } | null>(null);
  const [step, setStep] = useState<DeskStep>("all");
  const [find, setFind] = useState("");
  const [filter, setFilter] = useState("*");
  const [panel, setPanel] = useState<Panel>("");
  const [walking, setWalking] = useState<{ ids: string[]; id: string } | null>(null);
  const [email, setEmail] = useState("");
  /** Who was here when this step was opened: a name stays in view after its own act moves it on. */
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const userId = user ? String(user.id) : "";

  const load = useCallback(async () => {
    try {
      setView(await campCall<DeskView>("GET", "/desk"));
      setClosed(null);
    } catch (e) {
      const no = e instanceof CampRefused ? e : null;
      if (no?.status === 0) return;
      setView(null);
      setClosed({ words: no?.message ?? "", start: no?.code === "camp.noCamp" && no.host });
    }
  }, []);
  useEffect(() => {
    if (on && userId) void load();
  }, [on, userId, load]);
  const reload = useCallback(() => void load(), [load]);
  useLive(view?.rev ?? null, reload, reload);

  const act: Act = useCallback(
    async (run, said) => {
      try {
        await run();
        if (said) toast.success(said);
        await load();
        return true;
      } catch (e) {
        toast.error(e instanceof CampRefused ? e.message : t({ message: "That did not work. Try again in a moment.", context: "camp" }));
        return false;
      }
    },
    [load, t],
  );

  const desk = useMemo<Desk | null>(() => {
    if (!view) return null;
    const change: Desk["change"] = async (p, patch, said) => {
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (p as unknown as Record<string, unknown>)[k]])) as typeof patch;
      setView((v) => v && { ...v, people: v.people.map((x) => (x.id === p.id ? { ...x, ...patch } : x)) });
      try {
        await campCall("PATCH", `/desk/people/${p.id}`, patch);
        if (said) toast.success(said, { action: { label: t({ message: "Undo", context: "camp desk" }), onClick: () => void change({ ...p, ...patch }, before) } });
        await load();
        return true;
      } catch (e) {
        setView((v) => v && { ...v, people: v.people.map((x) => (x.id === p.id ? { ...x, ...before } : x)) });
        toast.error(e instanceof CampRefused ? e.message : t({ message: "That did not work. Try again in a moment.", context: "camp" }));
        return false;
      }
    };
    return {
      view,
      change,
      act,
      vote: async (p, v) => {
        await act(() => campCall("PUT", `/desk/people/${p.id}/vote`, { vote: view.votes[p.id]?.[view.me] === v ? "" : v }));
      },
    };
  }, [view, act, load, t]);

  const people = useMemo(() => {
    if (!view) return [];
    return [...view.people].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.sort - b.sort || a.name.localeCompare(b.name));
  }, [view]);
  const inThis = useCallback((s: DeskStep) => people.filter((p) => inStep(s, p, view?.votes[p.id]?.[view.me] ?? "")), [people, view]);
  const shown = useMemo(() => {
    const now = new Set(inThis(step).map((p) => p.id));
    const q = find.trim().toLowerCase();
    return people.filter((p) => (now.has(p.id) || kept.has(p.id)) && (filter === "*" || (filter.startsWith("lead:") ? p.lead === filter.slice(5) : p.proposal === filter.slice(9))) && (!q || `${p.name} ${p.role} ${p.note}`.toLowerCase().includes(q)));
  }, [inThis, step, find, filter, people, kept]);
  const openStep = (s: DeskStep) => {
    setStep(s);
    setKept(new Set(inThis(s).map((p) => p.id)));
    setWalking(null);
  };

  const openPerson = async (id: string, mode: Panel) => {
    setEmail("");
    if (view?.host && mode === "edit") {
      const all = await campCall<{ people: CampPrivate[] }>("GET", "/desk/private").catch(() => null);
      setEmail(all?.people.find((x) => x.id === id)?.email ?? "");
    }
    setPanel(mode);
  };

  const title = t({ message: "Camp desk", context: "camp desk, the page's name" });
  if (modules.loaded && !on) return <ModuleGate moduleId="camp" name={title} />;
  if (modules.loaded && !signingIn && !user) return <SignInToSee moduleId="camp" name={title} />;
  if (closed) {
    return (
      <Layout>
        <div className={WORLD}>
          <div className="container py-10 sm:py-14">
            <h1 className={H1}>{title}</h1>
            {closed.start ? <div className="mt-6 max-w-4xl"><SettingsForm act={act} /></div> : <p className={`${NOTE} mt-4 max-w-xl`}>{closed.words || <Trans context="camp desk">This desk is for the people planning the camp.</Trans>}</p>}
          </div>
        </div>
      </Layout>
    );
  }
  if (!view || !desk) {
    return (
      <Layout>
        <div className={WORLD}><div className="flex min-h-[50vh] items-center justify-center"><BreathingLoader label={t({ message: "Opening the camp desk", context: "camp desk" })} /></div></div>
      </Layout>
    );
  }

  /** The camp has ended, on the village's own clock, so a host may start the next one. */
  const over = view.host && villageNow(view.timezone).day > view.endsOn;
  const leads = Array.from(new Set([...view.desk.leads, ...view.people.map((p) => p.lead)].filter(Boolean)));
  const at = walking ? walking.ids.indexOf(walking.id) : -1;
  const person = walking ? view.people.find((p) => p.id === walking.id) : undefined;
  const who = { vote: view.desk.stepVote, decide: view.desk.stepDecide, invite: view.desk.stepInvite, reply: view.desk.stepReply, all: "", kind: "" }[step];
  const walk = (id?: string) => {
    const ids = shown.map((p) => p.id);
    const first = id ?? ids[0];
    if (first) setWalking({ ids: ids.includes(first) ? ids : people.map((p) => p.id), id: first });
    setPanel("");
  };
  return (
    <Layout>
      <div className={WORLD}>
        <div className="container grid gap-6 py-10 sm:py-14">
          <header>
            <p className={EYEBROW}>{span(view.startsOn, view.endsOn, (a, b) => t({ message: `${a} to ${b}`, context: "camp, its first and last day" }))}</p>
            <h1 className={`${H1} mt-2`}>{view.title}</h1>
            <p className={`${NOTE} mt-2`}><Trans context="camp desk">Who we invite, who has been invited, and who is coming. Only the planning team sees this page.</Trans></p>
            {view.desk.notice ? <p className="mt-4 max-w-3xl whitespace-pre-line rounded-xl border-2 border-notice/60 p-4 text-foreground">{view.desk.notice}</p> : null}
            {view.guestsCanOpen ? null : <p className="mt-4 max-w-3xl rounded-xl border border-destructive/60 p-4 text-foreground"><Trans context="camp desk">Guests without an account can't open the camp yet. An admin makes the Camp module public in <Link href="/admin?place=greenhouse&view=shelf&module=camp" className={LINK}>the Greenhouse</Link> when you are ready.</Trans></p>}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" className={BTN_PRIMARY} disabled={!shown.length} onClick={() => walk()}><Trans context="camp desk">Walk the list</Trans></button>
              <button type="button" className={BTN_SECONDARY} onClick={() => { setWalking(null); setPanel(panel === "add" ? "" : "add"); }}><Trans context="camp desk">Add a person</Trans></button>
              {view.host ? <button type="button" className={BTN_SECONDARY} onClick={() => setPanel(panel === "import" ? "" : "import")}><Trans context="camp desk">Bring in a list</Trans></button> : null}
              {view.host ? <button type="button" className={BTN_SECONDARY} onClick={() => setPanel(panel === "settings" ? "" : "settings")}><Trans context="camp desk">Camp settings</Trans></button> : null}
              {over ? <button type="button" className={BTN_SECONDARY} onClick={() => setPanel(panel === "next" ? "" : "next")}><Trans context="camp desk">Start the next camp</Trans></button> : null}
              <Link href={CAMP_PATH} className={BTN_SECONDARY}><Trans context="camp desk">See the guests' page</Trans></Link>
            </div>
          </header>

          {panel === "add" ? <PersonForm view={view} act={act} onDone={() => setPanel("")} /> : null}
          {panel === "import" ? <BringIn act={act} onDone={() => setPanel("")} /> : null}
          {panel === "next" ? <div className="grid gap-3"><p className={NOTE}><Trans context="camp desk">Starting the next camp takes this one off both pages. Copy its harvest first.</Trans></p><SettingsForm act={act} onDone={() => setPanel("")} /></div> : null}
          {panel === "settings" ? <SettingsForm view={view} act={act} onDone={() => setPanel("")} /> : null}

          <DeskHead view={view} />

          <div>
            <div className="flex flex-wrap gap-1 rounded-xl border border-border p-1" role="group" aria-label={t({ message: "Steps", context: "camp desk" })}>
              {DESK_STEPS.map((s) => <button key={s} type="button" aria-pressed={s === step} className={s === step ? TAB_ON : TAB} onClick={() => openStep(s)}>{say(STEP_WORDS[s].name)} <span className="tabular-nums">{inThis(s).length}</span></button>)}
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_auto] lg:items-start">
              <p className={NOTE}>{who ? <strong className="text-foreground">{who}. </strong> : null}{say(STEP_WORDS[step].how)}</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <select className={FIELD} aria-label={t({ message: "Show by role proposal or by who reaches out", context: "camp desk" })} value={filter} onChange={(e) => { setFilter(e.target.value); setWalking(null); }}>
                  <option value="*">{t({ message: "Show all", context: "camp desk" })}</option>
                  <optgroup label={t({ message: "Who reaches out", context: "camp desk" })}>
                    {leads.map((l) => <option key={l} value={`lead:${l}`}>{l}</option>)}
                    <option value="lead:">{t({ message: "Nobody set yet", context: "camp desk, who reaches out" })}</option>
                  </optgroup>
                  <optgroup label={t({ message: "Role proposal", context: "camp desk" })}>{PROPOSALS.map((p) => <option key={p} value={`proposal:${p}`}>{say(PROPOSAL_WORDS[p])}</option>)}</optgroup>
                </select>
                <MicInput type="search" className={FIELD} placeholder={t({ message: "Name or role", context: "camp desk" })} aria-label={t({ message: "Find a name or role", context: "camp desk" })} value={find} onChange={(e) => { setFind(e.target.value); setWalking(null); }} />
              </div>
            </div>
          </div>

          {person && walking ? (
            panel === "edit" ? (
              <PersonForm key={person.id} view={view} person={person} email={email} act={act} onDone={(removed) => { setPanel(""); if (removed) setWalking(null); }} />
            ) : (
              <Walk p={person} at={at} of={walking.ids.length} desk={desk} act={act} onBack={() => setWalking(null)} onEdit={() => void openPerson(person.id, "edit")} onMove={(by) => { const id = walking.ids[at + by]; if (id) setWalking({ ...walking, id }); }} />
            )
          ) : shown.length ? (
            <PeopleList people={shown} step={step} desk={desk} onOpen={(id) => walk(id)} />
          ) : (
            <p className={CARD}>{find || filter !== "*" ? <Trans context="camp desk">Nobody matches that.</Trans> : say(STEP_WORDS[step].empty)}</p>
          )}

          <WeekShape view={view} act={act} />
          <Answers view={view} act={act} />
          {view.host ? <ForHosts view={view} /> : null}
          <p className={HINT}><Trans context="camp desk">Practical answers are cleared {CAMP_FORGET_DAYS} days after the last day. The guest list, its votes and notes, and words to the hosts only are cleared {CAMP_CLEAR_DAYS} days after it.</Trans></p>
        </div>
      </div>
    </Layout>
  );
}
