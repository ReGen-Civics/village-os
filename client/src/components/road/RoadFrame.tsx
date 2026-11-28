/**
 * THE ROAD'S FRAME: the garden's own (the band across the top, what you see,
 * the guide's slot on the right), holding the road or one stone of it.
 *
 * It draws inside a <Garden>, so the night look, the dock's place and this
 * person's brief-and-quiet setting are the garden's. It reads one thing, the
 * requirement view (`useRoad`), and every number on these pages comes from it.
 *
 * THE BAND says where the village stands, in the words the admin garden's band
 * uses (`useLaunchBanner`), with the two ways out a person needs while the old
 * pages still exist: the old launch page and the old setup game.
 *
 * THE GUIDE'S SLOT is `RoadDock`: the one thing to do now, and the door to the
 * guide's own conversation. The guide's dock from the frame lane takes this
 * slot when it lands, and reads the same one thing.
 */
import { useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { GARDEN_EXIT, SeedOfLife, StatusBand } from "@/components/admin/garden";
import { KitList, KitRow, type KitStone } from "@/components/kit/KitPieces";
import { useLaunchBanner } from "@/components/admin/launchBanner";
import { H2, HINT, LABEL, LEDE, LINK, TAB, TAB_ON, TILE } from "@/components/journey/look";
import { useVillageName } from "@/hooks/useVillageName";
import { OLD_LAUNCH_PATH, OLD_SETUP_PATH, ROAD_LIST_VIEW, oldPageHref } from "@shared/roadDoors";
import { ROAD_PATH, roadStonePath, type RoadStoneId } from "@shared/roadStones";
import type { RoadView } from "@shared/roadView";
import RoadDock from "./RoadDock";
import { RoadKitFrame } from "./frame";
import { WaitingKeysHere } from "./StoneControls";
import StonePage from "./StonePage";
import { useRoad } from "./roadData";
import { useRoadWords, type RoadWords } from "./roadWords";

export interface RoadFrameProps {
  /** This person's own token. They may read the launch page, or they would not be here. */
  token: string;
  /** The stone to draw, or null for the road itself. */
  stone: RoadStoneId | null;
  isFounder: boolean;
}

/** The road's own view, kept in the address so a reload and a shared link land on it. */
function listAsked(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("view") === ROAD_LIST_VIEW;
  } catch {
    return false;
  }
}

export default function RoadFrame({ token, stone, isFounder }: RoadFrameProps) {
  const { t, i18n } = useLingui();
  const road = useRoad(token, i18n.locale);
  const words = useRoadWords();
  const village = useVillageName("");
  const launch = useLaunchBanner(token);
  const villageName = village || t({ message: "The village", context: "road to launch, where the village has no name of its own yet" });

  const band = (
    <StatusBand
      label={launch ? launch.short : villageName}
      sentence={launch ? launch.full : undefined}
      exit={
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <a href={oldPageHref(OLD_LAUNCH_PATH)} className={GARDEN_EXIT} data-road-old="launch">
            <Trans context="road to launch, the way to the old launch page">See the old launch page</Trans>
          </a>
          <a href={oldPageHref(OLD_SETUP_PATH)} className={GARDEN_EXIT} data-road-old="setup">
            <Trans context="road to launch, the way to the old setup game">See the old setup game</Trans>
          </a>
        </span>
      }
    />
  );

  const view = road.view;
  // The trail of fourteen stones, on the kit page's rail on every page of the road.
  const trail: KitStone[] = view
    ? view.stones.map((s) => ({ key: s.id, label: words.name(s.id), state: s.state, note: words.detail(s, view) || undefined }))
    : [];
  return (
    <div className="min-h-screen" data-road="">
      {band}
      <RoadKitFrame trail={trail}>
        <RoadDock view={view} words={words} />
        {road.failed && !view ? (
          <p role="alert" className="p-4 text-sm text-destructive sm:p-6">
            <Trans context="road to launch, the read failed">The road did not load. Reload to try again.</Trans>
          </p>
        ) : !view ? (
          <p className={`p-4 sm:p-6 ${HINT}`} aria-busy="true">
            <Trans context="road to launch, while the road is being read">Reading the road.</Trans>
          </p>
        ) : stone ? (
          <StonePage token={token} view={view} stone={stone} words={words} village={villageName} isFounder={isFounder} onChanged={road.reload} />
        ) : (
          <RoadHome view={view} words={words} village={villageName} />
        )}
      </RoadKitFrame>
    </div>
  );
}

function RoadHome({ view, words, village }: { view: RoadView; words: RoadWords; village: string }) {
  const { t } = useLingui();
  const [list, setList] = useState<boolean>(listAsked);
  const choose = (next: boolean) => {
    setList(next);
    try {
      const url = new URL(window.location.href);
      if (next) url.searchParams.set("view", ROAD_LIST_VIEW);
      else url.searchParams.delete("view");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // The address is a convenience. The view has already changed.
    }
  };

  const label = t({ message: "The road to launch", context: "road to launch, the page's name" });

  return (
    <section aria-labelledby="road-name" className="flex flex-col gap-4 p-4 sm:p-6" data-road-home={list ? "list" : "stones"} data-road-walked={view.walked}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SeedOfLife walked={view.walked} total={view.total} words bloom={view.vote.carried} />
        <div className="min-w-0 flex-1">
          <h1 id="road-name" className={H2}>
            {label}
          </h1>
          <p className={LEDE} role="status">
            {view.vote.carried ? words.begun(village) : words.toGo(view.total - view.walked)}
          </p>
        </div>
      </header>

      <WaitingKeysHere />

      <div role="group" aria-label={t({ message: "How the road is shown", context: "road to launch, the view switch" })} className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={!list} onClick={() => choose(false)} className={list ? TAB : TAB_ON}>
          <Trans context="road to launch, the view switch">Stones</Trans>
        </button>
        <button type="button" aria-pressed={list} onClick={() => choose(true)} className={list ? TAB_ON : TAB}>
          <Trans context="road to launch, the view switch">Every item</Trans>
        </button>
      </div>

      {list ? (
        <EveryItem view={view} words={words} />
      ) : (
        <KitList label={label}>
          {view.stones.map((s) => (
            <KitRow
              key={s.id}
              current={s.state === "current"}
              title={`${s.n}. ${words.name(s.id)}`}
              line={[words.state(s.state === "walked" ? "done" : "open"), words.detail(s, view)].filter(Boolean).join(" · ")}
              end={
                <Link href={roadStonePath(s.id)} className={LINK} data-road-open={s.id}>
                  {t({ message: "Open", context: "road to launch, open a stone from the road" })}
                </Link>
              }
            />
          ))}
        </KitList>
      )}
    </section>
  );
}

/** The road as one plain list: every item of the four sources, under its stone, with where it stands. */
function EveryItem({ view, words }: { view: RoadView; words: RoadWords }) {
  const { t } = useLingui();
  const from = (source: string): string => {
    switch (source) {
      case "launch":
        return t({ message: "Launch requirement", context: "road to launch, where an item comes from" });
      case "seed":
        return t({ message: "Key or account", context: "road to launch, where an item comes from" });
      case "need":
        return t({ message: "Module need", context: "road to launch, where an item comes from" });
      default:
        return t({ message: "Setup step", context: "road to launch, where an item comes from" });
    }
  };
  return (
    <div className="flex flex-col gap-4" data-road-list="">
      {view.stones.map((s) => (
        <section key={s.id} aria-labelledby={`road-list-${s.id}`} className={TILE}>
          <h2 id={`road-list-${s.id}`} className={LABEL}>
            <Link href={roadStonePath(s.id)} className="underline underline-offset-4 hover:no-underline">
              {s.n}. {words.name(s.id)}
            </Link>
          </h2>
          {s.items.length === 0 ? (
            <p className={HINT}>
              <Trans context="road to launch, a stone with no item in the list view">Nothing is listed here yet.</Trans>
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {s.items.map((it) => (
                <li key={`${it.source}:${it.id}`} className="text-sm" data-road-item={`${it.source}:${it.id}`}>
                  <span className="font-medium text-foreground">{it.title}</span>
                  <span className="text-muted-foreground">
                    {" · "}
                    {from(it.source)}
                    {" · "}
                    {words.state(it.state)}
                    {it.blocks ? ` · ${t({ message: "holds the vote back", context: "road to launch, an item that blocks" })}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className={HINT}>
        <Link href={ROAD_PATH} className="underline underline-offset-4 hover:no-underline" onClick={() => undefined}>
          <Trans context="road to launch, under the list view">Each stone's own page holds the controls for what is listed under it.</Trans>
        </Link>
      </p>
    </div>
  );
}
