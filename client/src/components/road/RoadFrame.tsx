/**
 * THE ROAD'S FRAME, inside the Ceiba (client/src/components/admin/ceiba/panel.tsx): the road or one stone of it,
 * on the kit's page with the trail of stones on its rail and the guide's slot beside the work.
 *
 * It draws inside the garden's shell, so the header, the band, the night look and this person's brief-and-quiet
 * setting are the garden's. It reads one thing, the requirement view (`useRoad`), and every number on these pages
 * comes from it. Every move between its pages goes through `go`, the Ceiba's views (./roadNav.tsx).
 *
 * THE GUIDE'S SLOT is `RoadDock`: the one thing to do now, and the door to the guide's own conversation.
 */
import { useCallback, useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { GARDEN_EXIT, SeedOfLife } from "@/components/admin/garden";
import { KitList, KitRow, type KitStone } from "@/components/kit/KitPieces";
import { H2, HINT, LABEL, LEDE, LINK_DOOR, TAB, TILE } from "@/components/journey/look";
import { useVillageName } from "@/hooks/useVillageName";
import { OLD_LAUNCH_PATH, OLD_SETUP_PATH, ROAD_LIST_VIEW, oldPageHref } from "@shared/roadDoors";
import { BACKUP_DRILL_ROW, type RoadStoneId } from "@shared/roadStones";
import type { RoadView } from "@shared/roadView";
import RoadDock from "./RoadDock";
import { RoadKitFrame } from "./frame";
import { WaitingKeysHere } from "./StoneControls";
import StonePage from "./StonePage";
import { useRoad } from "./roadData";
import { RoadNav, StoneLink, type RoadGo } from "./roadNav";
import { useRoadWords, type RoadWords } from "./roadWords";
import { cameThroughSetupDoor, doorStone, paramsPastDoor, rememberStone, rememberedStone } from "./roadDoor";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { subscribeUnsaved, unsavedCount } from "@/lib/unsavedChanges";

export interface RoadFrameProps {
  /** This person's own token. They may read the launch page, or they would not be here. */
  token: string;
  /** The stone to draw, or null for the road itself. */
  stone: RoadStoneId | null;
  /** The rest of the view's address: `show=list` for every item, `item=<row>` for a row to open in view. */
  params: Readonly<Record<string, string>>;
  /** Opens a stone, or the road for null, as a Ceiba view. */
  go: RoadGo;
  isFounder: boolean;
}

/**
 * The chosen view, drawn with an edge (mobile pass, 7 Dec 2026): gold fill belongs to the one main act on a page, and
 * a view switch is not one. TAB's shape, so the pair keeps its size.
 */
const TAB_PICKED =
  "jw-btn inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-notice bg-card px-3 text-sm font-semibold text-foreground sm:flex-none sm:px-5";

export default function RoadFrame({ token, stone, params, go, isFounder }: RoadFrameProps) {
  const { t, i18n } = useLingui();
  const road = useRoad(token, i18n.locale);
  const words = useRoadWords();
  const village = useVillageName("");
  const villageName = village || t({ message: "The village", context: "road to launch, where the village has no name of its own yet" });

  const view = road.view;
  // THE ONE DOOR (./roadDoor.ts): an address that came through the old Setup tab opens a stone once the road is read,
  // in place, so Back never returns to the door and bounces forward again. Admin follows the address it is given.
  const atDoor = !stone && cameThroughSetupDoor(params);
  useEffect(() => {
    if (!atDoor || !view) return;
    const at = doorStone({ setting: params.setting ?? null, current: view.current, launched: view.vote.carried, remembered: rememberedStone() });
    window.history.replaceState(window.history.state, "", viewAddress("ceiba", at ?? "road", paramsPastDoor(params)));
  }, [atDoor, view, params]);
  // The stone this person last worked on, for the door after launch: a change begun on a stone, or a row answered.
  useEffect(() => {
    if (!stone) return;
    if (unsavedCount() > 0) rememberStone(stone);
    return subscribeUnsaved(() => { if (unsavedCount() > 0) rememberStone(stone); });
  }, [stone]);
  const changed = useCallback(() => {
    if (stone) rememberStone(stone);
    road.reload();
  }, [stone, road.reload]);
  // The trail of fourteen stones, on the kit page's rail on every page of the road.
  const trail: KitStone[] = view
    ? view.stones.map((s) => ({ key: s.id, label: words.name(s.id), state: s.state, note: words.detail(s, view) || undefined }))
    : [];
  return (
    <RoadNav go={go}>
    <div data-road="">
      <RoadKitFrame trail={trail}>
        <RoadDock view={view} words={words} />
        {road.failed && !view ? (
          <p role="alert" className="p-4 text-sm text-destructive sm:p-6">
            <Trans context="road to launch, the read failed">The road did not load. Reload to try again.</Trans>
          </p>
        ) : !view || atDoor ? (
          <p className={`p-4 sm:p-6 ${HINT}`} aria-busy="true">
            <Trans context="road to launch, while the road is being read">Reading the road.</Trans>
          </p>
        ) : stone ? (
          <StonePage token={token} view={view} stone={stone} words={words} village={villageName} isFounder={isFounder} onChanged={changed} focus={params.item ?? null} />
        ) : (
          <RoadHome view={view} words={words} village={villageName} listed={params.show === ROAD_LIST_VIEW} go={go} />
        )}
      </RoadKitFrame>
    </div>
    </RoadNav>
  );
}

function RoadHome({ view, words, village, listed, go }: { view: RoadView; words: RoadWords; village: string; listed: boolean; go: RoadGo }) {
  const { t } = useLingui();
  const [list, setList] = useState<boolean>(listed);
  // The view is kept in the address (`show=list`), so a reload and a shared link land on it.
  const choose = (next: boolean) => {
    setList(next);
    go(null, next ? { show: ROAD_LIST_VIEW } : {});
  };
  const host = view.stones.find((s) => s.id === "host");
  const drill = host?.items.find((it) => it.source === "launch" && it.id === BACKUP_DRILL_ROW);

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
        <button type="button" aria-pressed={!list} onClick={() => choose(false)} className={list ? TAB : TAB_PICKED}>
          <Trans context="road to launch, the view switch">Stones</Trans>
        </button>
        <button type="button" aria-pressed={list} onClick={() => choose(true)} className={list ? TAB_PICKED : TAB}>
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
                <span className="flex flex-wrap items-center gap-3">
                  {s.id === "host" && drill && drill.state !== "done" ? (
                    // The backup drill, one press from the list: the Host stone opens with its row in view.
                    <StoneLink stone="host" params={{ item: BACKUP_DRILL_ROW }} className={LINK_DOOR} data-road-drill="">
                      {t({ message: "Do the backup drill", context: "road to launch, from the stone list to the backup drill on the Host stone" })}
                    </StoneLink>
                  ) : null}
                  <StoneLink stone={s.id} className={LINK_DOOR} data-road-open={s.id}>
                    {t({ message: "Open", context: "road to launch, open a stone from the road" })}
                  </StoneLink>
                </span>
              }
            />
          ))}
        </KitList>
      )}

      {/* THE OLD PAGES, AT THE ROAD'S FOOT (the coordinator, 23 Dec 2026): the fourteen stones come first. The exits carry their own inner padding; the row steps back by it, so their words line up with the page's. */}
      <p className="-ml-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href={oldPageHref(OLD_LAUNCH_PATH)} className={GARDEN_EXIT} data-road-old="launch">
          <Trans context="road to launch, the way to the old launch page">See the old launch page</Trans>
        </a>
        <a href={oldPageHref(OLD_SETUP_PATH)} className={GARDEN_EXIT} data-road-old="setup">
          <Trans context="road to launch, the way to the old setup game">See the old setup game</Trans>
        </a>
      </p>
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
            <StoneLink stone={s.id} className="underline underline-offset-4 hover:no-underline">
              {s.n}. {words.name(s.id)}
            </StoneLink>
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
        <Trans context="road to launch, under the list view">Each stone's own page holds the controls for what is listed under it.</Trans>
      </p>
    </div>
  );
}
