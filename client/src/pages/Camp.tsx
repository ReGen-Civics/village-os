/**
 * /camp: the guests' page of an invited gathering (docs/modules/camp.md). Nobody needs an account. A guest comes in by
 * their private link, by a code sent to the address they were invited at, or by being signed in as the member the list
 * names. The server decides what reaches this page, so what a guest may not see never arrives.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { CAMP_KEY_PARAM, CAMP_MODULE, CAMP_PATH, type GuestView } from "@shared/camp";
import Layout from "@/components/Layout";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ModuleGate from "@/components/modules/ModuleGate";
import Board from "@/components/camp/Board";
import CampDoorPanel from "@/components/camp/CampDoorPanel";
import Practical from "@/components/camp/Practical";
import Schedule from "@/components/camp/Schedule";
import Talk from "@/components/camp/Talk";
import YourDays from "@/components/camp/YourDays";
import { campCall, CampRefused, whyNot, type DoorView } from "@/components/camp/campApi";
import { dayList, span } from "@/components/camp/campDates";
import { Btn, Panel, Said, type Act } from "@/components/camp/parts";
import { useLive } from "@/components/camp/useLive";
import { DOOR, EYEBROW, H1, HINT, NOTE, WORLD } from "@/components/journey/look";
import { useAuth } from "@/contexts/AuthContext";
import { useModules } from "@/modules/ModuleProvider";

/** The key a private link carries, read once. It leaves the address bar when the page is drawn, so it is never copied on by accident. */
const readKey = (): string => new URLSearchParams(window.location.hash.slice(1)).get(CAMP_KEY_PARAM) ?? "";

export default function Camp() {
  const { t } = useLingui();
  const { user, loading: signingIn } = useAuth();
  const modules = useModules();
  const on = modules.modules.some((m) => m.id === CAMP_MODULE);
  /** The private link this page was opened with. Opening one is a new try each time, the same link included. */
  const [link, setLink] = useState(() => ({ key: readKey() }));
  // A private link opened in a tab that is already here changes only what follows the #, and draws no new page.
  useEffect(() => {
    const opened = () => {
      const key = readKey();
      if (key) setLink({ key });
    };
    window.addEventListener("hashchange", opened);
    return () => window.removeEventListener("hashchange", opened);
  }, []);
  const used = useRef<unknown>(null);
  const [door, setDoor] = useState<DoorView | null>(null);
  const [view, setView] = useState<GuestView | null>(null);
  const [notice, setNotice] = useState("");
  const userId = user ? String(user.id) : "";

  const load = useCallback(async () => {
    try {
      const d = await campCall<DoorView>("GET", "/door");
      setView(d.inside ? await campCall<GuestView>("GET", "/me") : null);
      setDoor(d);
    } catch (e) {
      if (e instanceof CampRefused && e.status === 401) setView(null);
      setNotice(e instanceof CampRefused ? e.message : "");
      setDoor((d) => d ?? { title: "", line: "", inside: false, desk: false, camp: true, mail: true });
    }
  }, []);

  useEffect(() => {
    if (link.key) window.history.replaceState(null, "", CAMP_PATH);
  }, [link]);

  useEffect(() => {
    if (!on || signingIn) return;
    const mine = link === used.current ? "" : link.key;
    used.current = link;
    void (async () => {
      if (mine) {
        try {
          await campCall("POST", "/enter", { key: mine });
        } catch (e) {
          setNotice(e instanceof CampRefused ? e.message : "");
        }
      }
      await load();
    })();
  }, [on, signingIn, userId, link, load]);

  const reload = useCallback(() => {
    campCall<GuestView>("GET", "/me").then(setView, () => undefined);
  }, []);
  useLive(view?.rev ?? null, reload, () => void load());

  const act: Act = async (run, said) => {
    try {
      await run();
      if (said) toast.success(said);
      setView(await campCall<GuestView>("GET", "/me"));
      return true;
    } catch (e) {
      if (e instanceof CampRefused && e.status === 401) await load();
      toast.error(whyNot(e));
      return false;
    }
  };

  if (modules.loaded && !on) return <ModuleGate moduleId="camp" name={t({ message: "Camp", context: "camp" })} />;
  if (!modules.loaded || !door) {
    return (
      <Layout>
        <div className={WORLD}><div className="flex min-h-[50vh] items-center justify-center"><BreathingLoader label={t({ message: "Opening the camp", context: "camp" })} /></div></div>
      </Layout>
    );
  }
  if (!view) {
    return (
      <Layout>
        <div className={WORLD}><div className="container"><CampDoorPanel door={door} notice={notice} onNotice={setNotice} signedIn={!!user} onIn={() => void load()} /></div></div>
      </Layout>
    );
  }

  const w = view.words;
  const coming = view.me.rsvp.reply === "coming";
  return (
    <Layout>
      <div className={WORLD}>
        <div className="container py-10 sm:py-14">
          <header className="max-w-3xl">
            <p className={EYEBROW}>{span(view.startsOn, view.endsOn, (a, b) => t({ message: `${a} to ${b}`, context: "camp, its first and last day" }))}</p>
            <h1 className={`${H1} mt-2`}>{view.title}</h1>
            {w.place ? <p className={`${NOTE} mt-2`}>{w.place}</p> : null}
            <Said en={w.purpose} es={w.purposeEs} x="mt-4 max-w-2xl text-lg leading-relaxed" />
            <Said en={w.host} es={w.hostEs} quiet x="mt-3" />
          </header>
          {view.desk ? (
            <div className="mt-6 max-w-3xl">
              <Link href="/camp/admin" className={DOOR}><span>{t({ message: "Open the planning desk", context: "camp" })}</span><span aria-hidden="true">→</span></Link>
              {view.host ? <p className={`${HINT} mt-2`}>{t({ message: "You host this camp, so you can change the schedule and place offers right here. Guests don't see those buttons.", context: "camp" })}</p> : null}
            </div>
          ) : null}

          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="grid min-w-0 gap-6">
              {view.onList ? <YourDays view={view} act={act} /> : null}
              {view.onList && coming ? <Practical view={view} act={act} /> : null}
              {w.about || w.expect ? (
                <Panel id="about" title={t({ message: "What to expect", context: "camp" })}>
                  <Said en={w.about} es={w.aboutEs} x="mt-3" />
                  <Said en={w.expect} es={w.expectEs} x="mt-3" />
                </Panel>
              ) : null}
              <Schedule view={view} act={act} />
              <Board view={view} act={act} />
              <Talk view={view} act={act} />
            </div>
            <aside className="grid min-w-0 gap-6 lg:sticky lg:top-24">
              {view.answers.length ? (
                <Panel id="know" title={t({ message: "Good to know", context: "camp" })}>
                  <dl className="mt-3 grid gap-4">
                    {view.answers.map((a) => (
                      <div key={a.id}>
                        <dt className="font-semibold text-foreground"><Said en={a.text} es={a.textEs} /></dt>
                        <dd><Said en={a.answer} es={a.answerEs} quiet /></dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
              ) : null}
              <Panel id="who" title={t({ message: "Who's coming", context: "camp" })}>
                {view.guests.length ? (
                  <ul className="mt-3 grid gap-2">
                    {view.guests.map((g, i) => <li key={`${g.name}-${i}`} className="text-foreground"><span className="font-semibold">{g.name}</span>{g.days.length ? <span className={HINT}> {dayList(g.days)}</span> : null}</li>)}
                  </ul>
                ) : null}
                <p className={`${HINT} mt-3`}>{t({ message: "Only people who chose to share their name are shown.", context: "camp" })}</p>
              </Panel>
              {w.contact ? (
                <Panel id="contact" title={t({ message: "Talk to a person", context: "camp" })}><Said en={w.contact} x="mt-3" /></Panel>
              ) : null}
              {view.onList && !user ? (
                <Btn x="justify-self-start" onClick={() => void campCall("POST", "/leave").then(load, () => undefined)}>{t({ message: "Close the camp on this device", context: "camp" })}</Btn>
              ) : null}
            </aside>
          </div>
        </div>
      </div>
    </Layout>
  );
}
