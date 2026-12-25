/**
 * /camp: the guests' page of an invited gathering (docs/modules/camp.md). Nobody needs an account. A guest comes in by
 * their private link, by a code sent to the address they were invited at, or by being signed in as the member the list
 * names. The server decides what reaches this page, so what a guest may not see never arrives.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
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
import { campCall, CampRefused, type DoorView } from "@/components/camp/campApi";
import { dayList, span } from "@/components/camp/campDates";
import { Said, type Act } from "@/components/camp/parts";
import { useLive } from "@/components/camp/useLive";
import { BTN_SECONDARY, CARD, DOOR, EYEBROW, H1, H2, HINT, LEDE, NOTE, WORLD } from "@/components/journey/look";
import { useAuth } from "@/contexts/AuthContext";
import { useModules } from "@/modules/ModuleProvider";

/** The key a private link carries, read once. It leaves the address bar when the page is drawn, so it is never copied on by accident. */
const readKey = (): string => new URLSearchParams(window.location.hash.slice(1)).get(CAMP_KEY_PARAM) ?? "";

export default function Camp() {
  const { t } = useLingui();
  const { user, loading: signingIn } = useAuth();
  const modules = useModules();
  const on = modules.modules.some((m) => m.id === CAMP_MODULE);
  const [linkKey, setLinkKey] = useState(readKey);
  // A private link opened in a tab that is already here changes only what follows the #, and draws no new page.
  useEffect(() => {
    const opened = () => {
      const now = readKey();
      if (!now) return;
      setLinkKey(now);
      window.history.replaceState(null, "", CAMP_PATH);
    };
    window.addEventListener("hashchange", opened);
    return () => window.removeEventListener("hashchange", opened);
  }, []);
  const used = useRef("");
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
    if (linkKey) window.history.replaceState(null, "", CAMP_PATH);
  }, [linkKey]);

  useEffect(() => {
    if (!on || signingIn) return;
    const mine = linkKey === used.current ? "" : linkKey;
    used.current = linkKey;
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
  }, [on, signingIn, userId, linkKey, load]);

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
      toast.error(e instanceof CampRefused ? e.message : t({ message: "That did not work. Try again in a moment.", context: "camp" }));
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
        <div className={WORLD}><div className="container"><CampDoorPanel door={door} notice={notice} signedIn={!!user} onIn={() => { setNotice(""); void load(); }} /></div></div>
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
            <Said en={w.purpose} es={w.purposeEs} className={`${LEDE} mt-4 text-lg text-foreground`} />
            <Said en={w.host} es={w.hostEs} className={`${NOTE} mt-3`} />
          </header>
          {view.desk ? (
            <div className="mt-6 max-w-3xl">
              <Link href="/camp/admin" className={DOOR}><span><Trans context="camp">Open the planning desk</Trans></span><span aria-hidden="true">→</span></Link>
              {view.host ? <p className={`${HINT} mt-2`}><Trans context="camp">You host this camp, so you can change the schedule and place offers right here. Guests don't see those buttons.</Trans></p> : null}
            </div>
          ) : null}

          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="grid min-w-0 gap-6">
              {view.onList ? <YourDays view={view} act={act} /> : null}
              {view.onList && coming ? <Practical view={view} act={act} /> : null}
              {w.about || w.expect ? (
                <section className={CARD} aria-labelledby="camp-about">
                  <h2 id="camp-about" className={H2}><Trans context="camp">What to expect</Trans></h2>
                  <Said en={w.about} es={w.aboutEs} className="mt-3 text-foreground" />
                  <Said en={w.expect} es={w.expectEs} className="mt-3 text-foreground" />
                </section>
              ) : null}
              <Schedule view={view} act={act} />
              <Board view={view} act={act} />
              <Talk view={view} act={act} />
            </div>
            <aside className="grid min-w-0 gap-6 lg:sticky lg:top-24">
              {view.answers.length ? (
                <section className={CARD} aria-labelledby="camp-answers">
                  <h2 id="camp-answers" className={H2}><Trans context="camp">Good to know</Trans></h2>
                  <dl className="mt-3 grid gap-4">
                    {view.answers.map((a) => (
                      <div key={a.id}>
                        <dt className="font-semibold text-foreground"><Said en={a.text} es={a.textEs} /></dt>
                        <dd><Said en={a.answer} es={a.answerEs} className={NOTE} /></dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}
              <section className={CARD} aria-labelledby="camp-who">
                <h2 id="camp-who" className={H2}><Trans context="camp">Who's coming</Trans></h2>
                {view.guests.length ? (
                  <ul className="mt-3 grid gap-2">
                    {view.guests.map((g, i) => <li key={`${g.name}-${i}`} className="text-foreground"><span className="font-semibold">{g.name}</span>{g.days.length ? <span className={HINT}> {dayList(g.days)}</span> : null}</li>)}
                  </ul>
                ) : null}
                <p className={`${HINT} mt-3`}><Trans context="camp">Only people who chose to share their name are shown.</Trans></p>
              </section>
              {w.contact ? (
                <section className={CARD} aria-labelledby="camp-contact">
                  <h2 id="camp-contact" className={H2}><Trans context="camp">Talk to a person</Trans></h2>
                  <p className="mt-3 break-words text-foreground">{w.contact}</p>
                </section>
              ) : null}
              {view.onList && !user ? (
                <button type="button" className={`${BTN_SECONDARY} justify-self-start`} onClick={() => void campCall("POST", "/leave").then(load, () => undefined)}><Trans context="camp">Close the camp on this device</Trans></button>
              ) : null}
            </aside>
          </div>
        </div>
      </div>
    </Layout>
  );
}
