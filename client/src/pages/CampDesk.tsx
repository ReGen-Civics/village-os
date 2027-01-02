/**
 * /camp/admin: where the team plans an invited gathering (docs/modules/camp.md). Who is coming, the votes and the
 * decision, who reaches out, what was sent, the shape of the week, and what everybody tells guests. The server asks
 * the gate for `camp.desk`, and for `camp.host` on what only a host may do.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_CLEAR_DAYS, CAMP_FORGET_DAYS, CAMP_MODULE, CAMP_PATH, DESK_STEPS, PROPOSALS, hasYes, inStep, type CampPerson, type CampPrivate, type DeskStep, type DeskView } from "@shared/camp";
import Layout from "@/components/Layout";
import SaveBar from "@/components/SaveBar";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ModuleGate, { SignInToSee } from "@/components/modules/ModuleGate";
import MicInput from "@/components/form/MicInput";
import { campCall, CampRefused, whyNot } from "@/components/camp/campApi";
import { span, villageNow } from "@/components/camp/campDates";
import DeskHead from "@/components/camp/desk/DeskHead";
import ForHosts from "@/components/camp/desk/ForHosts";
import OpenLink from "@/components/camp/desk/OpenLink";
import PeopleList from "@/components/camp/desk/PeopleList";
import PersonForm from "@/components/camp/desk/PersonForm";
import SendToAll, { readyForEmail, waits } from "@/components/camp/desk/SendToAll";
import SettingsForm, { BringIn } from "@/components/camp/desk/SettingsForm";
import Walk from "@/components/camp/desk/Walk";
import { Answers, WeekShape } from "@/components/camp/desk/WeekAndAnswers";
import { KeptWords, PANEL, wordsWaiting } from "@/components/camp/desk/DeskForm";
import type { Desk } from "@/components/camp/desk/deskParts";
import { GROUP_ORDER, PROPOSAL_WORDS, STEP_WORDS, say } from "@/components/camp/desk/deskWords";
import { Btn, ROW, type Act } from "@/components/camp/parts";
import { useLive } from "@/components/camp/useLive";
import { BTN_SECONDARY, CARD, EYEBROW, FIELD, H1, HINT, LINK, NOTE, QUIET, TAB, TAB_ON, WORLD } from "@/components/journey/look";
import { useAuth } from "@/contexts/AuthContext";
import { confirmLeave, type SaveChange } from "@/lib/unsavedChanges";
import { useModules } from "@/modules/ModuleProvider";

type Open = "" | "add" | "edit" | "settings" | "import" | "next" | "send";

const World = ({ children }: { children: ReactNode }) => <Layout><div className={WORLD}><div className="container grid gap-6 py-10 sm:py-14">{children}</div></div></Layout>;

export default function CampDesk() {
  const { t } = useLingui();
  const { user, loading: signingIn } = useAuth();
  const modules = useModules();
  const on = modules.modules.some((m) => m.id === CAMP_MODULE);
  const [view, setView] = useState<DeskView | null>(null);
  const [closed, setClosed] = useState<{ words: string; kept: SaveChange[]; start: boolean } | null>(null);
  const [step, setStep] = useState<DeskStep>("all");
  const [find, setFind] = useState("");
  const [filter, setFilter] = useState("*");
  const [panel, setPanel] = useState<Open>("");
  const [walking, setWalking] = useState<{ ids: string[]; id: string } | null>(null);
  const [email, setEmail] = useState("");
  /** Who was here when this step was opened: a name stays in view after its own act moves it on. */
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const userId = user ? String(user.id) : "";

  /** A desk is on the page. */
  const here = useRef(false);
  const lastPerson = useRef<CampPerson | undefined>(undefined);
  here.current = !!view;
  /** What somebody was writing when the desk closed. The first reading that is refused collects it, and the ones behind it find no form left to ask. */
  const card = useRef<SaveChange[]>([]);
  /** How often the desk has closed, so a reading asked for before it closed cannot open it again over the card. */
  const closings = useRef(0);
  const load = useCallback(async () => {
    const at = closings.current;
    try {
      const read = await campCall<DeskView>("GET", "/desk");
      if (closings.current !== at) return;
      card.current = [];
      setView(read);
      setClosed(null);
    } catch (e) {
      const no = e instanceof CampRefused ? e : null;
      // Only a door that closed takes the desk away. A server that stumbled, or was out of reach, leaves it as it is, with whatever is being written on it.
      if (no?.status === 0 || (here.current && ![401, 403, 404, 409].includes(no?.status ?? 0))) return;
      // The door closed: everything about the guests leaves the screen at once, and only what this person was writing stays, to copy.
      closings.current += 1;
      const found = wordsWaiting();
      if (found.length) card.current = found;
      setView(null);
      setClosed({ words: no?.message ?? "", kept: card.current, start: no?.code === "camp.noCamp" && no.host });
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
        toast.error(whyNot(e));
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
        toast.error(whyNot(e));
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

  /** The form for one person, from the walk or from their name under the head. A host's has their address in it, which only a host may read. */
  const edit = async (id: string) => {
    if (!confirmLeave(PANEL)) return;
    const all = view?.host ? await campCall<{ people: CampPrivate[] }>("GET", "/desk/private").catch(() => null) : null;
    // Another form may have been opened and written in while that was read.
    if (!confirmLeave(PANEL)) return;
    setEmail(all?.people.find((x) => x.id === id)?.email ?? "");
    setWalking((now) => (now?.id === id ? now : { ids: people.map((p) => p.id), id }));
    setPanel("edit");
  };

  const title = t({ message: "Camp desk", context: "camp desk, the page's name" });
  if (modules.loaded && !on) return <ModuleGate moduleId="camp" name={title} />;
  if (modules.loaded && !signingIn && !user) return <SignInToSee moduleId="camp" name={title} />;
  if (closed) {
    return (
      <World>
        <h1 className={H1}>{title}</h1>
        {closed.start ? <SettingsForm act={act} /> : <p className={NOTE}>{closed.words || t({ message: "This desk is for the people planning the camp.", context: "camp desk" })}</p>}
        <KeptWords kept={closed.kept} />
      </World>
    );
  }
  if (!view || !desk) return <World><BreathingLoader label={t({ message: "Opening the camp desk", context: "camp desk" })} /></World>;

  /** The camp has ended, on the village's own clock, so a host may start the next one. */
  const over = view.host && villageNow(view.timezone).day > view.endsOn;
  const leads = Array.from(new Set([...view.desk.leads, ...view.people.map((p) => p.lead)].filter(Boolean)));
  const at = walking ? walking.ids.indexOf(walking.id) : -1;
  const found = walking ? view.people.find((p) => p.id === walking.id) : undefined;
  if (found) lastPerson.current = found;
  /** Somebody removed while they are being edited stays in the form, whose Save then says they are gone. */
  const person = found ?? (panel === "edit" && lastPerson.current?.id === walking?.id ? lastPerson.current : undefined);
  const who = { vote: view.desk.stepVote, decide: view.desk.stepDecide, invite: view.desk.stepInvite, reply: view.desk.stepReply, all: "", kind: "" }[step];
  const walk = (id?: string) => {
    if (!confirmLeave(PANEL)) return;
    const ids = shown.map((p) => p.id);
    const first = id ?? ids[0];
    if (first) setWalking({ ids: ids.includes(first) ? ids : people.map((p) => p.id), id: first });
    setPanel("");
  };
  const close = () => setPanel("");
  /** The email can go from here and somebody has a yes, so its door stays: once everybody has had it, it says who did and who was left out. */
  const mail = view.host && view.mailReady && view.desk.subject && view.desk.message && view.people.some(hasYes);
  /** Who would get the email if the desk had an address for them, which only a host can save. */
  const bare = view.host ? view.people.filter((p) => waits(p) && !p.hasEmail) : [];
  /** Leaving the walk closes the person being edited in it, so it asks first. A form under the head stays open. */
  const leaveWalk = () => !(walking && panel === "edit") || confirmLeave(PANEL);
  /** A button that opens its form under the head, and closes it again. */
  const door = (to: Open, words: ReactNode) => <Btn aria-expanded={panel === to} onClick={() => { if (!confirmLeave(PANEL)) return; setPanel(panel === to ? "" : to); if (to === "add") setWalking(null); }}>{words}</Btn>;
  return (
    <World>
      {/* First on the page, so it draws the one Save for every form below and still says "Saved" when that form has closed. */}
      <SaveBar count={0} onSave={async () => ({ ok: true })} onDiscard={() => undefined} />
      <header>
        <p className={EYEBROW}>{span(view.startsOn, view.endsOn, (a, b) => t({ message: `${a} to ${b}`, context: "camp, its first and last day" }))}</p>
        <h1 className={`${H1} mt-2`}>{view.title}</h1>
        <p className={`${NOTE} mt-2`}>{t({ message: "Who we invite, who has been invited, and who is coming. Only the planning team sees this page.", context: "camp desk" })}</p>
        {view.desk.notice ? <p className="mt-4 max-w-3xl whitespace-pre-line rounded-xl border-2 border-notice/60 p-4 text-foreground">{view.desk.notice}</p> : null}
        {view.guestsCanOpen ? null : <p className="mt-4 max-w-3xl rounded-xl border border-destructive/60 p-4 text-foreground"><Trans context="camp desk">Guests without an account can't open the camp yet. An admin makes the Camp module public in <Link href="/admin?place=greenhouse&view=shelf&module=camp" className={LINK}>the Greenhouse</Link> when you are ready.</Trans></p>}
        <div className={`${ROW} mt-5`}>
          <Btn k="main" disabled={!shown.length} onClick={() => walk()}>{t({ message: "Walk the list", context: "camp desk" })}</Btn>
          {panel === "send" || mail ? door("send", readyForEmail(view).length ? t({ message: "Send the email to everyone", context: "camp desk" }) : t({ message: "Who has had the email", context: "camp desk" })) : null}
          {door("add", t({ message: "Add a person", context: "camp desk" }))}
          {view.host ? door("import", t({ message: "Bring in a list", context: "camp desk" })) : null}
          {view.host ? door("settings", t({ message: "Camp settings", context: "camp desk" })) : null}
          {over ? door("next", t({ message: "Start the next camp", context: "camp desk" })) : null}
          <Link href={CAMP_PATH} className={BTN_SECONDARY}>{t({ message: "See the guests' page", context: "camp desk" })}</Link>
        </div>
        {bare.length ? (
          <div role="group" aria-labelledby="bare-h" className={`${QUIET} mt-4`}>
            <div className={ROW}>
              <p id="bare-h" className="font-semibold text-foreground">{t({ message: "No email address yet:", context: "camp desk, then the people's names" })}</p>
              {bare.map((p) => <Btn key={p.id} x="min-w-11 max-w-full" onClick={() => void edit(p.id)}><span className="[overflow-wrap:anywhere]">{p.name}</span></Btn>)}
            </div>
            {mail ? <p className={`${NOTE} mt-2`}>{t({ message: "Press a name to add one. Once it is saved, they join the email.", context: "camp desk" })}</p> : null}
          </div>
        ) : null}
      </header>

      {panel === "add" ? <PersonForm view={view} act={act} onDone={close} /> : null}
      {panel === "send" ? <SendToAll view={view} act={act} onDone={close} /> : null}
      {panel === "import" ? <BringIn act={act} onDone={close} /> : null}
      {panel === "next" ? <div className="grid gap-3"><p className={NOTE}>{t({ message: "Starting the next camp takes this one off both pages. Copy its harvest first.", context: "camp desk" })}</p><SettingsForm act={act} onDone={close} /></div> : null}
      {panel === "settings" ? <SettingsForm view={view} act={act} onDone={close} /> : null}

      <DeskHead view={view} />
      {view.host && !over ? <OpenLink view={view} act={act} /> : null}

      <div>
        <div className="flex flex-wrap gap-1 rounded-xl border border-border p-1" role="group" aria-label={t({ message: "Steps", context: "camp desk" })}>
          {DESK_STEPS.filter((s) => s !== "kind" || s === step || inThis(s).length).map((s) => <button key={s} type="button" aria-pressed={s === step} className={s === step ? TAB_ON : TAB} onClick={() => { if (leaveWalk()) openStep(s); }}>{say(STEP_WORDS[s].name)} <span className="tabular-nums">{inThis(s).length}</span></button>)}
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <p className={NOTE}>{who ? <strong className="text-foreground">{who}. </strong> : null}{say(STEP_WORDS[step].how)}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select className={FIELD} aria-label={t({ message: "Show by role proposal or by who reaches out", context: "camp desk" })} value={filter} onChange={(e) => { if (!leaveWalk()) return; setFilter(e.target.value); setWalking(null); }}>
              <option value="*">{t({ message: "Show all", context: "camp desk" })}</option>
              <optgroup label={t({ message: "Who reaches out", context: "camp desk" })}>
                {leads.map((l) => <option key={l} value={`lead:${l}`}>{l}</option>)}
                <option value="lead:">{t({ message: "Nobody set yet", context: "camp desk, who reaches out" })}</option>
              </optgroup>
              <optgroup label={t({ message: "Role proposal", context: "camp desk" })}>{PROPOSALS.map((p) => <option key={p} value={`proposal:${p}`}>{say(PROPOSAL_WORDS[p])}</option>)}</optgroup>
            </select>
            <MicInput type="search" className={FIELD} placeholder={t({ message: "Name or role", context: "camp desk" })} aria-label={t({ message: "Find a name or role", context: "camp desk" })} value={find} onChange={(e) => { if (!leaveWalk()) return; setFind(e.target.value); setWalking(null); }} />
          </div>
        </div>
      </div>

      {person && walking ? (
        panel === "edit" ? (
          <PersonForm key={person.id} view={view} person={person} email={email} act={act} onDone={(removed) => { setPanel(""); if (removed) setWalking(null); }} />
        ) : (
          <Walk p={person} at={at} of={walking.ids.length} desk={desk} act={act} onBack={() => setWalking(null)} onEdit={() => void edit(person.id)} onMove={(by) => { const id = walking.ids[at + by]; if (id) setWalking({ ...walking, id }); }} />
        )
      ) : shown.length ? (
        <PeopleList people={shown} step={step} desk={desk} onOpen={(id) => walk(id)} />
      ) : (
        <p className={CARD}>{find || filter !== "*" ? t({ message: "Nobody matches that.", context: "camp desk" }) : say(STEP_WORDS[step].empty)}</p>
      )}

      <WeekShape view={view} act={act} />
      <Answers view={view} act={act} />
      {view.host ? <ForHosts view={view} /> : null}
      <p className={HINT}>{t({ message: `Practical answers are cleared ${CAMP_FORGET_DAYS} days after the last day. The guest list, its votes and notes, and words to the hosts only are cleared ${CAMP_CLEAR_DAYS} days after it.`, context: "camp desk" })}</p>
    </World>
  );
}
