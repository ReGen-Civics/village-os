/**
 * THE KIT'S SMALLER PIECES, as the kit's mock-ups draw them (command-centre-rework/showing/kit, kit.css):
 *
 * - KitYourMove: the "your move" card, the one featured card on a page, with the act it asks for.
 * - KitStones: a trail of stones, walked, current and ahead, down a card or across its top.
 * - KitFace: a person's face, or their initials where there is no picture.
 * - KitList and KitRow: a list and its rows, with a face where a person is named.
 *
 * Each takes its words and facts as props. Nothing is fetched. The look is kit.css.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import "./kit.css";

/* ---------- The "your move" card ---------- */

export interface KitYourMoveProps {
  /** What waits on this person ("Tomas for Community Steward"). */
  title: ReactNode;
  /** The facts in one quiet line ("Our review · Call 1 written up 24 Nov · Arrived 14 Nov"). */
  facts?: ReactNode;
  /** What to do, in a sentence. */
  body?: ReactNode;
  /** The act: one primary button or link, named for the act. */
  act: ReactNode;
  /** The mark's words, when this card says something other than "Your move". */
  mark?: string;
  /** The heading level for the title (default 3). */
  level?: 2 | 3 | 4;
  className?: string;
}

export function KitYourMove({ title, facts, body, act, mark, level = 3, className = "" }: KitYourMoveProps) {
  const { t } = useLingui();
  const Heading = `h${level}` as "h2" | "h3" | "h4";
  return (
    <section data-kit-your-move="" className={`kit-move ${className}`}>
      <span className="kit-turn">{mark ?? t({ message: "Your move", context: "shared kit, the mark on the card for what waits on this person" })}</span>
      <Heading className="kit-h3">{title}</Heading>
      {facts ? <p className="kit-small">{facts}</p> : null}
      {body ? <p className="kit-text">{body}</p> : null}
      <div className="kit-acts">{act}</div>
    </section>
  );
}

/* ---------- The trail of stones ---------- */

/** Done, the one you are on, still to come, or waiting on someone else (a co-sign, a founder not yet signed in, an open vote). */
export type StoneState = "walked" | "current" | "ahead" | "waiting";

export interface KitStone {
  /** The stone's name ("Received", "Our review"). */
  label: ReactNode;
  state: StoneState;
  /** A quiet line under the name ("Call 1 · Ops"). */
  note?: ReactNode;
  /** For a stone that waits: who or what it waits on ("Ada's co-sign", "the founders' vote"). Required for that state. */
  waitsOn?: string;
  /** A key, where labels repeat. */
  key?: string;
}

export interface KitStonesProps {
  /** The trail's name, read aloud ("The road to launch"). */
  label: string;
  stones: KitStone[];
  /** Laid across the top of a card instead of down it. */
  across?: boolean;
  className?: string;
}

export function KitStones({ label, stones, across = false, className = "" }: KitStonesProps) {
  const { t } = useLingui();
  const said: Record<StoneState, string> = {
    walked: t({ message: "done", context: "shared kit, a stone on the trail, read aloud after its name" }),
    current: t({ message: "you are here", context: "shared kit, a stone on the trail, read aloud after its name" }),
    ahead: t({ message: "to come", context: "shared kit, a stone on the trail, read aloud after its name" }),
    waiting: "",
  };
  return (
    <ol aria-label={label} data-kit-stones={across ? "across" : "down"} data-across={across ? "" : undefined} className={`kit-stones ${className}`}>
      {stones.map((stone, i) => (
        <li key={stone.key ?? i} data-state={stone.state} aria-current={stone.state === "current" ? "step" : undefined} className="kit-stone-row">
          <span aria-hidden="true" className="kit-stone" />
          <span>
            <span className="kit-stone-name">{stone.label}</span>
            {stone.state === "waiting" ? null : <span className="kit-sr">, {said[stone.state]}</span>}
            {stone.state === "waiting" ? <Waits on={stone.waitsOn} /> : null}
            {stone.note ? <span className="kit-stone-note">{stone.note}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** What a waiting stone waits on, said on the stone itself. */
function Waits({ on }: { on?: string }) {
  const { t } = useLingui();
  const who = on?.trim();
  return (
    <span className="kit-stone-waits" data-kit-stone-waits="">
      {who
        ? t({ message: `Waits on ${who}`, context: "shared kit, a stone on the trail that waits on someone else, e.g. Waits on Ada's co-sign" })
        : t({ message: "Waits on someone else", context: "shared kit, a stone on the trail that waits, when the caller named nobody" })}
    </span>
  );
}

/* ---------- A face, or initials ---------- */

/** Up to two initials from a name: the first letter of the first and last words. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toLocaleUpperCase();
}

export interface KitFaceProps {
  name: string;
  /** The person's picture, where they have one. */
  src?: string | null;
  /** Its size in pixels (default 36). */
  size?: number;
  className?: string;
}

/** A person's face, or their initials. The name is said beside it, so the face itself is quiet. */
export function KitFace({ name, src, size = 36, className = "" }: KitFaceProps) {
  const box = { width: size, height: size };
  if (src) return <img src={src} alt="" width={size} height={size} loading="lazy" data-kit-face="picture" className={`kit-face ${className}`} style={box} />;
  return (
    <span aria-hidden="true" data-kit-face="initials" className={`kit-face ${className}`} style={{ ...box, fontSize: Math.max(10, Math.round(size * 0.38)) }}>
      {initialsOf(name)}
    </span>
  );
}

/* ---------- A list and its rows ---------- */

export function KitList({ children, label, className = "" }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <ul aria-label={label} data-kit-list="" className={`kit-list ${className}`}>
      {children}
    </ul>
  );
}

export interface KitRowProps {
  /** The row's name. */
  title: ReactNode;
  /** A quiet line under it. */
  line?: ReactNode;
  /** The person this row names: their face or initials lead the row. */
  person?: { name: string; src?: string | null };
  /** The row you are on, or the one that waits. */
  current?: boolean;
  /** What sits at the row's end: its acts, a pill, a link. */
  end?: ReactNode;
  className?: string;
}

export function KitRow({ title, line, person, current = false, end, className = "" }: KitRowProps) {
  return (
    <li data-kit-row="" data-current={current ? "" : undefined} aria-current={current ? "true" : undefined} className={`kit-row ${className}`}>
      {person ? <KitFace name={person.name} src={person.src} /> : null}
      <div className="kit-row-main">
        <div className="kit-row-title">{title}</div>
        {line ? <div className="kit-row-line">{line}</div> : null}
      </div>
      {end ? <div className="kit-row-end">{end}</div> : null}
    </li>
  );
}
