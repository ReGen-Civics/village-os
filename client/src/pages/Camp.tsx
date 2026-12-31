/**
 * /camp: the guests' page of an invited gathering (docs/modules/camp.md). Nobody needs an account. A guest comes in by
 * their private link, by a code sent to the address they were invited at, or by being signed in as the member the list
 * names. The server decides what reaches this page, so what a guest may not see never arrives.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { CAMP_JOIN_PARAM, CAMP_KEY_PARAM, CAMP_MODULE, CAMP_PATH, type GuestView } from "@shared/camp";
import Layout from "@/components/Layout";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ModuleGate from "@/components/modules/ModuleGate";
import Around from "@/components/camp/Around";
import Board from "@/components/camp/Board";
import CampDoorPanel from "@/components/camp/CampDoorPanel";
import Practical from "@/components/camp/Practical";
import Schedule from "@/components/camp/Schedule";
import Talk from "@/components/camp/Talk";
import Welcome from "@/components/camp/Welcome";
import YourDays from "@/components/camp/YourDays";
import YourEmail from "@/components/camp/YourEmail";
import { campCall, CampRefused, whyNot, type DoorView } from "@/components/camp/campApi";
import { Panel, Photos, Said, type Act } from "@/components/camp/parts";
import { useLive } from "@/components/camp/useLive";
import { DOOR, HINT, WORLD } from "@/components/journey/look";
import { useAuth } from "@/contexts/AuthContext";
import { useModules } from "@/modules/ModuleProvider";

/** What a link carries, read once: a guest's own key, or the camp's open link. It leaves the address bar when the page is drawn, so it is never copied on by accident. */
const readLink = () => {
  const after = new URLSearchParams(window.location.hash.slice(1));
  return { key: after.get(CAMP_KEY_PARAM) ?? "", join: after.get(CAMP_JOIN_PARAM) ?? "" };
};

export default function Camp() {
  const { t } = useLingui();
  const { user, loading: signingIn } = useAuth();
  const modules = useModules();
  const on = modules.modules.some((m) => m.id === CAMP_MODULE);
  /** The link this page was opened with. Opening one is a new try each time, the same link included. */
  const [link, setLink] = useState(readLink);
  // A link opened in a tab that is already here changes only what follows the #, and draws no new page.
  useEffect(() => {
    const opened = () => {
      const now = readLink();
      if (now.key || now.join) setLink(now);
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
    if (link.key || link.join) window.history.replaceState(null, "", CAMP_PATH);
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
        <div className={WORLD}><CampDoorPanel door={door} link={link.join} notice={notice} onNotice={setNotice} signedIn={!!user} onIn={() => void load()} /></div>
      </Layout>
    );
  }

  const w = view.words;
  const coming = view.me.rsvp.reply === "coming";
  return (
    <Layout headerScrollsOnPhone>
      <div className={WORLD}>
        <Welcome view={view} film={door.film} />
        <div className={`container relative z-10 grid grid-cols-1 gap-6 pb-16 ${door.film ? "" : "pt-8"}`}>
          {view.desk ? (
            <div className="rounded-2xl border border-border bg-card p-3" data-on-film="">
              <Link href="/camp/admin" className={DOOR}><span>{t({ message: "Open the planning desk", context: "camp" })}</span><span aria-hidden="true">→</span></Link>
              {view.host ? <p className={`${HINT} p-2 pb-0`}>{t({ message: "You host this camp, so you can change the schedule and place offers right here. Guests don't see those buttons.", context: "camp" })}</p> : null}
            </div>
          ) : null}
          {view.onList ? <YourDays view={view} act={act} /> : null}
          {view.onList && !view.me.hasEmail && door.mail && view.me.rsvp.reply !== "cant" ? <YourEmail next={coming} act={act} /> : null}

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="grid min-w-0 grid-cols-1 gap-6">
              {view.onList && (coming || view.me.rsvp.forHosts) ? <Practical view={view} act={act} /> : null}
              {w.about || w.expect || view.pictures.some((p) => !p.day) ? (
                <Panel id="about" title={t({ message: "What to expect", context: "camp" })}>
                  <Photos all={view.pictures} day="" />
                  <Said en={w.about} es={w.aboutEs} x="mt-3 max-w-prose leading-relaxed" />
                  <Said en={w.expect} es={w.expectEs} x="mt-6 max-w-prose leading-relaxed" />
                </Panel>
              ) : null}
              {view.answers.length ? (
                <Panel id="know" title={t({ message: "Good to know", context: "camp" })}>
                  <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                    {view.answers.map((a) => (
                      <div key={a.id}>
                        <dt className="font-semibold"><Said en={a.text} es={a.textEs} /></dt>
                        <dd><Said en={a.answer} es={a.answerEs} quiet x="mt-1" /></dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
              ) : null}
              <Schedule view={view} act={act} />
              <Board view={view} act={act} />
              <Talk view={view} act={act} />
            </div>
            <aside className="grid min-w-0 grid-cols-1 gap-6 lg:sticky lg:top-28">
              <Around view={view} />
              {view.onList && !user ? (
                <button type="button" className={`${HINT} min-h-11 justify-self-start underline underline-offset-2 hover:text-foreground`} onClick={() => void campCall("POST", "/leave").then(load, () => undefined)}>{t({ message: "Close the camp on this device", context: "camp" })}</button>
              ) : null}
            </aside>
          </div>
        </div>
      </div>
    </Layout>
  );
}
