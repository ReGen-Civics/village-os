/**
 * ONE STONE: its name, what it is for, where it stands, and every control that
 * sits on it.
 *
 * In order: the stone's place on the road and its name; what it is for, in one
 * sentence; the finish line when it is walked, or the stance while the Game is
 * still the founders' to set; the facts about the stone itself (the roll, the
 * claim); its launch rows, each with the answers the launch page gave (mark
 * done and take that back on a row a person attests, decline and undo on a row
 * a founder may decline, through the same door, `POST /api/admin/launch/
 * confirm`); its keys and accounts; what the modules it holds need; and the
 * controls that live on it (./StoneControls.tsx).
 *
 * Every row says where it stands in words. A row that holds the vote back says
 * so. A link written for the old pages is followed to the stone that now holds
 * it (`roadHref`, shared/roadDoors.ts).
 */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_NOTICE, BTN_SECONDARY, CHIP_SOFT, H2, HINT, LABEL, LEDE, LINK_DOOR, TILE } from "@/components/journey/look";
import { roadHref } from "@shared/roadDoors";
import type { RoadStoneId } from "@shared/roadStones";
import type { RoadItem, RoadStone, RoadView } from "@shared/roadView";
import StoneControls from "./StoneControls";
import { answerLaunchRow } from "./roadData";
import { StoneLink } from "./roadNav";
import type { RoadWords } from "./roadWords";

// Loaded only when a founder opens the stone.
const ContributionsPanel = lazy(() => import("./ContributionsPanel"));

export interface StonePageProps {
  token: string;
  view: RoadView;
  stone: RoadStoneId;
  words: RoadWords;
  village: string;
  isFounder: boolean;
  onChanged: () => void;
  /** A row to open in view (`item=` in the address): the stone list's one press to the backup drill. */
  focus?: string | null;
}

function Fix({ href, label }: { href: string | null; label: string }) {
  if (!href) return null;
  const to = roadHref(href);
  return to.startsWith("http") ? (
    <a href={to} target="_blank" rel="noreferrer" className={LINK_DOOR}>
      {label}
    </a>
  ) : (
    <Link href={to} className={LINK_DOOR}>
      {label}
    </Link>
  );
}

function RowAnswers({ item, token, open, onChanged }: { item: RoadItem; token: string; open: boolean; onChanged: () => void }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  if (!open || (!item.manual && !item.declinable)) return null;
  const answer = async (done: boolean | "declined") => {
    setBusy(true);
    setRefused("");
    const no = await answerLaunchRow(token, item.id, done);
    setBusy(false);
    if (no) setRefused(no === "network" ? t({ message: "That did not reach the village. Try again.", context: "road to launch, a row's answer did not arrive" }) : no);
    else onChanged();
  };
  return (
    <span className="flex flex-wrap items-center gap-2">
      {item.manual ? (
        <button type="button" disabled={busy} onClick={() => void answer(item.state !== "done")} className={item.state === "done" ? BTN_SECONDARY : BTN_NOTICE} data-road-answer="confirm">
          {item.state === "done" ? t({ message: "Take that back", context: "road to launch, undo a launch row marked done" }) : t({ message: "Mark done", context: "road to launch, attest a launch row" })}
        </button>
      ) : null}
      {item.declinable ? (
        <button type="button" disabled={busy} onClick={() => void answer(item.state === "declined" ? false : "declined")} className={item.state === "declined" ? BTN_SECONDARY : BTN_NOTICE} data-road-answer="decline">
          {item.state === "declined" ? t({ message: "Undo the decline", context: "road to launch, undo a declined launch row" }) : t({ message: "Decline, on the record", context: "road to launch, decline a launch row" })}
        </button>
      ) : null}
      {refused ? (
        <span role="alert" className="text-sm text-destructive">
          {refused}
        </span>
      ) : null}
    </span>
  );
}

function ItemRow({ item, words, token, open, onChanged, focus }: { item: RoadItem; words: RoadWords; token: string; open: boolean; onChanged: () => void; focus?: string | null }) {
  const { t } = useLingui();
  const asked = !!focus && focus === item.id;
  const at = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!asked || !at.current) return;
    at.current.scrollIntoView({ block: "center" });
    at.current.focus({ preventScroll: true });
  }, [asked]);
  return (
    <li ref={at} tabIndex={asked ? -1 : undefined} className={`${TILE} flex flex-col gap-1`} data-road-item={`${item.source}:${item.id}`} data-state={item.state} data-road-asked={asked ? "" : undefined}>
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-foreground">{item.title}</span>
        <span className={CHIP_SOFT}>{words.state(item.state)}</span>
        {item.blocks ? <span className={CHIP_SOFT}>{t({ message: "Holds the vote back", context: "road to launch, a row that blocks" })}</span> : null}
        {item.weight === "optional" && item.source !== "wizard" ? <span className={CHIP_SOFT}>{t({ message: "Optional", context: "road to launch, an optional item" })}</span> : null}
      </span>
      {item.why ? <span className={HINT}>{item.why}</span> : null}
      {item.detail ? (
        <span className="text-sm text-foreground">
          {item.detail}
          {item.answeredAt ? ` · ${new Date(item.answeredAt).toLocaleDateString()}` : ""}
        </span>
      ) : null}
      {item.seed ? (
        <details className="text-sm">
          <summary className="cursor-pointer py-3 text-muted-foreground">{t({ message: "What it grants", context: "road to launch, a key's details" })}</summary>
          <p className="m-0 mt-1">{item.seed.grants}</p>
          <p className="m-0 mt-1 text-muted-foreground">
            {t({ message: `Cost: ${item.seed.cost} Undo: ${item.seed.undo}`, context: "road to launch, a key's cost and undo" })}
          </p>
          {item.seed.byHand ? <p className="m-0 mt-1 text-muted-foreground">{t({ message: `By hand: ${item.seed.byHand}`, context: "road to launch, how a key is set by hand" })}</p> : null}
        </details>
      ) : null}
      <span className="flex flex-wrap items-center gap-3">
        <Fix href={item.fixAt} label={item.fixLabel || t({ message: "Do it here", context: "road to launch, an item's link" })} />
        {item.source === "launch" ? <RowAnswers item={item} token={token} open={open} onChanged={onChanged} /> : null}
      </span>
    </li>
  );
}

function List({ title, items, words, token, open, onChanged, testId, focus }: { title: string; items: RoadItem[]; words: RoadWords; token: string; open: boolean; onChanged: () => void; testId: string; focus?: string | null }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={title} data-road-list={testId}>
      <h2 className={LABEL}>{title}</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((it) => (
          <ItemRow key={`${it.source}:${it.id}`} item={it} words={words} token={token} open={open} onChanged={onChanged} focus={focus} />
        ))}
      </ul>
    </section>
  );
}

/**
 * SAY IT ONCE (mobile pass, 7 Dec 2026): a key that has its own launch row on this stone is said by that row. The row
 * carries the key's "What it grants" and the key leaves the Keys and accounts list, so a founder reads each ask once.
 * A key with no row here keeps its own line.
 */
export function sayItOnce(items: readonly RoadItem[]): { rows: RoadItem[]; seeds: RoadItem[] } {
  const launch = items.filter((it) => it.source === "launch");
  const ids = new Set(launch.map((it) => it.id));
  const allSeeds = items.filter((it) => it.source === "seed");
  const keyOf = new Map<string, RoadItem>();
  for (const seed of allSeeds) if (seed.row && ids.has(seed.row) && !keyOf.has(seed.row)) keyOf.set(seed.row, seed);
  return {
    rows: launch.map((it) => {
      const key = keyOf.get(it.id);
      return key?.seed && !it.seed ? { ...it, seed: key.seed } : it;
    }),
    seeds: allSeeds.filter((seed) => !(seed.row && ids.has(seed.row))),
  };
}

export default function StonePage({ token, view, stone, words, village, isFounder, onChanged, focus = null }: StonePageProps) {
  const { t } = useLingui();
  const here = view.stones.find((s) => s.id === stone) as RoadStone;
  const at = view.stones.findIndex((s) => s.id === stone);
  const before = at > 0 ? view.stones[at - 1] : null;
  const after = at < view.stones.length - 1 ? view.stones[at + 1] : null;
  const { rows, seeds } = sayItOnce(here.items);
  const needs = here.items.filter((it) => it.source === "need");
  const open = !view.frozen;
  const walked = here.state === "walked";
  // The list of what people gave is no setting a later vote can change: it is filled before the launch or not at all.
  const stance = stone === "honour" ? t({ message: "This list is yours to fill until the launch vote opens. Once the vote has carried, nothing can be added to it.", context: "road to launch, the founder's stance on the Honour what came before stone" }) : words.stance;
  const detail = words.detail(here, view);
  // Once it is answered, the founders' own panel below says all that this row would.
  const conditions = here.conditions.filter((c) => !(c.id === "honour" && c.met && isFounder));

  return (
    <article className="flex flex-col gap-5 p-4 sm:p-6" data-road-stone={stone} data-state={here.state} aria-labelledby="stone-name">
      <nav className="flex flex-wrap items-center gap-3 text-sm" aria-label={t({ message: "Along the road", context: "road to launch, the stone page's way back and on" })}>
        <StoneLink stone={null} className={LINK_DOOR}>
          <Trans context="road to launch, back to the road">The road</Trans>
        </StoneLink>
        {before ? (
          <StoneLink stone={before.id} className={LINK_DOOR}>
            {t({ message: `Back to ${words.name(before.id)}`, context: "road to launch, the stone before" })}
          </StoneLink>
        ) : null}
        {after ? (
          <StoneLink stone={after.id} className={LINK_DOOR}>
            {t({ message: `On to ${words.name(after.id)}`, context: "road to launch, the stone after" })}
          </StoneLink>
        ) : null}
      </nav>

      <header className="flex flex-col gap-2">
        <p className="m-0 text-xs font-semibold uppercase tracking-widest text-notice">{t({ message: `Stone ${here.n} of ${view.total}`, context: "road to launch, where a stone is on the road" })}</p>
        <h1 id="stone-name" className={H2}>
          {words.name(stone)}
        </h1>
        <p className={LEDE}>{words.purpose(stone)}</p>
        <p className="m-0 text-base text-foreground" role="status" data-road-finish={walked ? "walked" : "open"}>
          {walked ? words.finish(here, view, village) : detail || stance}
        </p>
        {/* Said once: a stone with nothing else to say has just said it. */}
        {!walked && !view.vote.carried && detail ? <p className={HINT}>{stance}</p> : null}
      </header>

      {conditions.length ? (
        <section className="flex flex-col gap-2" data-road-list="conditions">
          {conditions.map((c) => (
            <div key={c.id} className={TILE} data-road-condition={c.id} data-met={c.met ? "yes" : "no"}>
              <p className="m-0 font-medium text-foreground">{c.title}</p>
              <p className="m-0 text-sm text-muted-foreground">{words.quiet ? c.brief : c.proof}</p>
              {!c.met ? <Fix href={c.fixAt} label={t({ message: "Do it here", context: "road to launch, an item's link" })} /> : null}
            </div>
          ))}
        </section>
      ) : null}

      <List title={t({ message: "What the launch asks for here", context: "road to launch, a stone's launch rows" })} items={rows} words={words} token={token} open={open} onChanged={onChanged} testId="launch" focus={focus} />
      <List title={t({ message: "Keys and accounts", context: "road to launch, a stone's seeds" })} items={seeds} words={words} token={token} open={open} onChanged={onChanged} testId="seeds" />
      <List title={t({ message: "What the modules you run need", context: "road to launch, a stone's module needs" })} items={needs} words={words} token={token} open={open} onChanged={onChanged} testId="needs" />

      {stone === "honour" ? (
        isFounder ? (
          <Suspense fallback={<p className={HINT}>{t({ message: "Reading the list.", context: "road to launch, the list of contributions is loading" })}</p>}>
            <ContributionsPanel onChanged={onChanged} />
          </Suspense>
        ) : (
          <p className={HINT}>
            <Trans context="road to launch, somebody who is no founder on the Honour what came before stone">Only a founder can open and change this list. In the launch vote, everyone who can vote in this village sees each person's name and what they receive. Nothing on this stone holds the vote back.</Trans>
          </p>
        )
      ) : null}

      <StoneControls stone={stone} token={token} view={view} isFounder={isFounder} onChanged={onChanged} />
    </article>
  );
}
