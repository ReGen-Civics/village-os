/**
 * THE SETUP GAME, `/setup-game` (Rye, 2026-10-31: "let's get this shipped and
 * I want to be able to play this game right now for setting up amora's
 * settings like resend").
 *
 * The approved prototype, built on the village's real state:
 *   Journey      every platform layer and every switched-on guild, each seed
 *                with where it really stands (journeyModel.ts)
 *   Spring plot  the email guild, played step by step against the real comms
 *                setup (SpringPlot.tsx)
 *   Field notes  the same state as a plain table
 *
 * For founders and admins. The server refuses everyone else on every route
 * this page calls, so the check below only decides what to draw.
 *
 * Its own route and its own world (forest.css): a theme-frozen game surface
 * like the profile and the map, outside the light-only Admin shell.
 */
import { useCallback, useEffect, useState } from "react";
import Layout from "@/components/Layout";
import { useAuth } from "@/contexts/AuthContext";
import { useOldDoor } from "@/lib/roadDoor";
import { Redirect } from "wouter";
import { hasAdminAccess } from "@/lib/adminAccess";
import type { DomainPanel, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import FieldNotes from "@/components/setupGame/FieldNotes";
import JourneyView from "@/components/setupGame/JourneyView";
import SpringPlot from "@/components/setupGame/SpringPlot";
import WaitingKeys from "@/components/setupGame/WaitingKeys";
import { LAYER_WORD, layerEstablished, orderedLayers, seedLight } from "@/components/setupGame/journeyModel";
import { readComms, readDomain, readLaunch, readMap, said, type LaunchItem, type SetupGameMap } from "@/components/setupGame/setupGameApi";
import "@/components/setupGame/forest.css";
import { Trans, useLingui } from "@lingui/react/macro";

type View = "journey" | "spring" | "notes";
const VIEW_KEY = "setup-game:view";

function firstView(): View {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    if (v === "journey" || v === "spring" || v === "notes") return v;
  } catch {
    /* the Journey it is */
  }
  return "journey";
}

export default function SetupGame() {
  const { t } = useLingui();
  const { user, loading } = useAuth();
  // With the village's dial on, this page sends an admin to the road, each view to its stone (shared/roadDoors.ts).
  const roadDoor = useOldDoor(user, loading);
  const isFounder = hasAdminAccess(user);
  const [view, setView] = useState<View>(firstView);
  const [map, setMap] = useState<SetupGameMap | null>(null);
  const [launch, setLaunch] = useState<LaunchItem[]>([]);
  const [comms, setComms] = useState<SettingsPayload | null>(null);
  const [domain, setDomain] = useState<DomainPanel | null>(null);
  const [guide, setGuide] = useState("Your guide");
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    const [m, l, c, d] = await Promise.all([readMap(), readLaunch(), readComms(), readDomain()]);
    if (!m.ok) {
      setProblem(said(m.data, t({ message: "The forest could not be read. Sign in as a founder and try again.", context: "setup game, error when the forest map would not load" })));
      return;
    }
    setProblem("");
    setMap(m.data);
    if (l.ok) setLaunch(l.data.items ?? []);
    if (c.ok) setComms(c.data);
    if (d.ok) setDomain(d.data);
  }, []);

  useEffect(() => {
    if (isFounder) void load();
  }, [isFounder, load]);

  useEffect(() => {
    fetch("/api/work-with-us-config")
      .then((r) => r.json())
      .then((w) => {
        if (typeof w?.assistantName === "string" && w.assistantName.trim()) setGuide(w.assistantName.trim());
      })
      .catch(() => {
        /* "Your guide" stands */
      });
  }, []);

  function choose(v: View) {
    setView(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* remembered for this visit only */
    }
    if (v !== "spring" && isFounder) void load();
    window.scrollTo({ top: 0 });
  }

  if (roadDoor) return <Redirect to={roadDoor} replace />;
  if (loading) {
    return (
      <Layout>
        <div className="sg-world">
          <div className="sg-wrap">
            <p className="sg-note"><Trans context="SetupGame, p">Checking your access.</Trans></p>
          </div>
        </div>
      </Layout>
    );
  }

  if (!isFounder) {
    return (
      <Layout>
        <div className="sg-world">
          <div className="sg-wrap">
            <div className="sg-title">
              <h1><Trans context="SetupGame, h1">The Setup Game</Trans></h1>
              <span className="sg-where"><Trans context="SetupGame, span">for the village's founders</Trans></span>
            </div>
            <div className="sg-card">
              <p style={{ margin: 0 }}>
                {user ? t({ message: "This is where a village's founders plant its keys and accounts. It opens for a founder's or an admin's account.", context: "setup game, intro line for a signed-in reader without access" }) : t({ message: "Sign in with a founder's account to play.", context: "setup game, intro line for a visitor" })}
              </p>
              {!user ? (
                <p style={{ margin: "10px 0 0" }}>
                  <a className="sg-hbtn" href="/login">
                    <Trans context="SetupGame, a">Sign in
                  </Trans></a>
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  const rows = new Map(launch.map((i) => [i.id, i]));
  const layers = map ? orderedLayers(map) : [];
  const established = map ? layers.filter((l) => layerEstablished(l.seeds, map, (s) => seedLight(s, rows, comms))).length : 0;

  return (
    <Layout>
      <div className="sg-world">
        <div className="sg-wrap">
          <div className="sg-hud">
            <div className="sg-hud-l">
              <span className="sg-hbtn" style={{ cursor: "default" }}>
                <Trans context="SetupGame, span">⚘ Setup game
              </Trans></span>
              <div className="sg-toggle" role="group" aria-label={t({ message: "View", context: "SetupGame, aria-label" })}>
                <button type="button" aria-pressed={view === "journey"} onClick={() => choose("journey")}>
                  <Trans context="SetupGame, button">Journey
                </Trans></button>
                <button type="button" aria-pressed={view === "spring"} onClick={() => choose("spring")}>
                  <Trans context="SetupGame, button">Spring plot
                </Trans></button>
                <button type="button" aria-pressed={view === "notes"} onClick={() => choose("notes")}>
                  <Trans context="SetupGame, button">Field notes
                </Trans></button>
              </div>
            </div>
            <div className="sg-hud-r">
              <a className="sg-hbtn" href="/journey-to-launch">
                <Trans context="SetupGame, a">Journey to Launch
              </Trans></a>
            </div>
          </div>

          <div className="sg-title">
            <h1>{view === "spring" ? t({ message: "The Spring", context: "setup game, title of the spring view" }) : t({ message: "Your Village's Journey", context: "setup game, title of the whole-village view" })}</h1>
            <span className="sg-where">{view === "spring" ? t({ message: "water layer · email guild", context: "setup game, subtitle of the spring view" }) : t({ message: "every layer · every guild · one game", context: "setup game, subtitle of the whole-village view" })}</span>
            <span className="sg-note">
              {map?.phase === "after-launch"
                ? t({ message: "Your village has launched. Keystones now need a second founder's yes.", context: "setup game, note after launch" })
                : t({ message: "Before launch, any founder can plant anything alone. Everything here is your village's real setup.", context: "setup game, note before launch" })}
            </span>
          </div>

          {map ? (
            <div className="sg-stats sg-wood" aria-label={t({ message: "Forest layers", context: "SetupGame, aria-label" })}>
              <div className="sg-layers">
                {layers.map((l) => {
                  const est = layerEstablished(l.seeds, map, (s) => seedLight(s, rows, comms));
                  const here = view === "spring" && l.layer === "water";
                  return (
                    <span key={l.id} className={`sg-layer${est ? " est" : here ? " here" : ""}`}>
                      <i className="ic" />
                      <span className="n">{LAYER_WORD[l.layer] ?? l.title}</span>
                      <span className="s">{est ? t({ message: "established", context: "setup game, a layer of the village stack, already established" }) : here ? t({ message: "this plot", context: "setup game, a layer of the village stack, the one this view is about" }) : t({ message: "to grow", context: "setup game, a layer of the village stack, not yet grown" })}</span>
                    </span>
                  );
                })}
              </div>
              <div className="sg-rewild">
                <span className="sg-sc"><Trans context="SetupGame, span">ready to rewild</Trans></span>
                <b>
                  <Trans context="SetupGame, b">{established} of {layers.length}</Trans>
                </b>
              </div>
            </div>
          ) : null}

          {problem ? <div className="sg-card">{problem}</div> : null}
          <WaitingKeys />
          {!map && !problem ? <p className="sg-note"><Trans context="SetupGame, p">Reading the forest.</Trans></p> : null}

          {map && view === "journey" ? <JourneyView map={map} launch={launch} comms={comms} onPlaySpring={() => choose("spring")} /> : null}
          {map && view === "spring" ? (
            <SpringPlot
              comms={comms}
              domain={domain}
              seeds={map.seeds}
              village={map.village}
              guide={guide}
              phase={map.phase}
              setComms={setComms}
              setDomain={setDomain}
            />
          ) : null}
          {map && view === "notes" ? <FieldNotes map={map} launch={launch} comms={comms} /> : null}
        </div>
      </div>
    </Layout>
  );
}
