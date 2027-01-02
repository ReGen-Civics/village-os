/**
 * THE TOWER, the garden's place for everything the village sends (design/TOWER.md). Its pages are the place's own
 * views (place.ts), drawn by the shell through panel.tsx at `/admin?place=tower&view=<view>`. With the garden's switch
 * off they are never drawn and never fetched.
 *
 * LAYOUT (Settled since the first round: the layout standard). Every Tower page stands in `TowerFrame` (frame.tsx),
 * the kit's page skeleton: the work in two thirds, with the rail (Needs you, from panel.tsx) on its left and the
 * reading column beside it; the right third is the shared side panel's, which the shell mounts. In the reading
 * column: the connection line, then the page (the desk, or Connection). On a phone one column, and the desk's main
 * act sits in the thumb dock.
 *
 * The eight rooms (Calendar and the seven comms tabs) stay today's pages, whole, and open inside the Tower as they did.
 */
import ConnectionLine from "./ConnectionLine";
import ConnectionPage from "./ConnectionPage";
import { blockOfRead } from "./deskBlock";
import TowerRefused from "./TowerRefused";
import { TowerFrame } from "./frame";
import { Rail } from "./panel";
import { mailAroundThePress, refusedRead, useLettersRead, useMailSettingsRead } from "./towerReads";
import type { TowerView } from "./place";
import { useTowerWords } from "./towerWords";
import ThisWeek from "./ThisWeek";
import Automatic from "./Automatic";
import RecordView from "./Record";
import WriteDesk, { type WriteDeskProps } from "./WriteDesk";
import { audienceValue, DEFAULT_AUDIENCE } from "./deskAudience";
import { pickedOf } from "@shared/comms/letters";
import DeskDrafts from "./DeskDrafts";

export interface TowerPlaceProps {
  password: string;
  /** The page to draw. */
  view: TowerView;
  /** Opens one of Admin's tabs: a room, or another place's page. */
  onOpenTab: (tab: string) => void;
  /** Opens another of the Tower's own pages, with its address's parameters. */
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
  /** The view's own parameters: on the desk, `letter` names a draft or a letter taken off the schedule to change. */
  params?: Readonly<Record<string, string>>;
  /**
   * Whether this viewer may open Connection (the mail provider's key, its domain, the delivery reports' secret). False
   * for a member who runs the mail without an admin sign-in (shared/gardenOpensTo.ts): no door leads there, and the
   * page itself draws the desk.
   */
  connection?: boolean;
}

export default function TowerPlace({ password, view: asked, onOpenTab, onOpenView, params = {}, connection = true }: TowerPlaceProps) {
  const view: TowerView = asked === "connection" && !connection ? "desk" : asked;
  const words = useTowerWords();
  const [letters, reloadLetters] = useLettersRead(password);
  const [settings, reloadSettings, applySettings] = useMailSettingsRead(password);
  const readBlock = letters.phase === "failed" ? blockOfRead(letters.status) : null;
  const openConnection = connection ? () => onOpenView("connection") : null;
  const settingsBody = settings.phase === "ready" ? settings.body : null;
  // A letter named in the desk's address (`&letter=<id>`): a draft, or one taken off the schedule to change it
  // (This week, Change it). It opens on the desk with its words, so the link can be passed on. A letter that has gone
  // or is scheduled is not editable, and the desk opens empty.
  const named = params.letter ?? "";
  const found = named && letters.phase === "ready" ? letters.body.letters.find((x) => x.id === named && (x.state === "draft" || x.state === "cancelled")) : undefined;
  const changing: WriteDeskProps["initial"] = found
    ? {
        id: found.id,
        fields: { subject: found.subject, preheader: found.preheader ?? "", bodyMd: found.bodyMd },
        audience: found.audience ? audienceValue(found.audience) : DEFAULT_AUDIENCE,
        // A letter to applicants opens with the roles, people and stages it was written to.
        ...(found.audience?.kind === "applicants" ? { picked: pickedOf(found.audience) } : {}),
        note: found.state === "cancelled" ? words.changing : "",
      }
    : null;
  const changeLetter = (id: string) => {
    reloadLetters();
    onOpenView("desk", { letter: id });
  };
  const alert = "rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive";

  return (
    <TowerFrame rail={connection ? undefined : <Rail connection={false} />}>
      <div className="space-y-6" data-tower-place={view}>
        <ConnectionLine
          password={password}
          words={words}
          data={settingsBody}
          failed={settings.phase === "failed" && !refusedRead(settings)}
          apply={applySettings}
          reload={reloadSettings}
          onOpenConnection={openConnection}
          full={view === "connection"}
        />
        {view === "automatic" ? (
          <Automatic password={password} words={words} onOpenTab={onOpenTab} />
        ) : view === "record" ? (
          <RecordView key={new URLSearchParams(params as Record<string, string>).toString()} password={password} words={words} params={params} onOpenView={onOpenView} onOpenTab={onOpenTab} />
        ) : view === "week" ? (
          <ThisWeek password={password} words={words} onOpenTab={onOpenTab} onChangeLetter={changeLetter} />
        ) : view === "connection" ? (
          settingsBody ? (
            <ConnectionPage password={password} words={words} data={settingsBody} apply={applySettings} onOpenTab={onOpenTab} />
          ) : refusedRead(settings) ? (
            <TowerRefused words={words} onOpenTab={onOpenTab} />
          ) : settings.phase === "failed" ? (
            <p role="alert" className={alert}>{words.lineFailed}</p>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">{words.loading}</p>
          )
        ) : (
          <>
            {letters.phase === "failed" && !readBlock && <p role="alert" className={alert}>{words.failed}</p>}
            {named && letters.phase === "loading" ? (
              <p className="text-sm text-muted-foreground" role="status">{words.loading}</p>
            ) : (
            <WriteDesk
              key={changing?.id ?? "new"}
              initial={changing}
              password={password}
              words={words}
              letters={letters.phase === "ready" ? letters.body : null}
              onSent={() => {
                if (named) onOpenView("desk");
                reloadLetters();
              }}
              readBlock={readBlock}
              mail={mailAroundThePress(settings, words.rehearsalAdmins)}
              onOpenTab={onOpenTab}
              onOpenConnection={openConnection}
            />
            )}
            {letters.phase === "ready" && <DeskDrafts letters={letters.body.letters} openId={changing?.id ?? null} words={words} onOpen={(id) => onOpenView("desk", { letter: id })} />}
          </>
        )}
      </div>
    </TowerFrame>
  );
}
