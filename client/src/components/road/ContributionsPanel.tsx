/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN, on the "Honour what came before" stone.
 *
 * A founder lists a person, a token, an amount and why, or reads in a sheet (ContributionsSheet), or says
 * nobody gave anything. Nothing here issues anything: the launch vote carries the list
 * (server/lib/launchContributions.ts). Where the list is shut it says why and where to read the vote.
 *
 * The total and "Add a person" stand above the list, and again under a long one, so neither is ever a
 * long scroll away. What an act did is said where it was pressed, and a line taken off leaves its undo
 * in its own place, so nothing jumps out from under a thumb. One form is open at a time, and while it is
 * the other lines offer no buttons: a half-written reason is never lost to a press on another line.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { readAmount, type ContributionLine, type FounderList } from "@shared/launchContributions";
import { BTN_NOTICE, BTN_PRIMARY, HINT, LABEL, LINK_DOOR, TICK, TILE } from "@/components/journey/look";
import GrowingTextField from "@/components/form/GrowingTextField";
import { Act, CHANGED, Say, said, send } from "./contributionCalls";
import ContributionsSheet from "./ContributionsSheet";
import { amountOf, numberOf, sentSentence, standingOf, totalSentence } from "./launchListWords";
import WhoAndAmount from "./WhoAndAmount";

const INPUT = "w-full min-h-11 rounded-lg border border-border bg-card px-3 py-2 text-base text-card-foreground";
/** Room for the pinned header above and the bar at a phone's foot below, wherever the page brings something into sight. */
const IN_SIGHT = "scroll-my-24 scroll-mt-40 lg:scroll-mt-28";
/** Past this many lines the way in at the top is a long scroll from the end, so it stands there too. */
const LONG = 5;

/* ── One line's form ──────────────────────────────────────────────────────── */

interface Draft {
  id: string | null;
  who: string;
  tokenSlug: string;
  total: string;
  given: string;
  kind: ContributionLine["kind"];
  reason: string;
}

type Person = Pick<ContributionLine, "name" | "handle">;
const personWords = (p: Person) => (p.handle ? `${p.name} (@${p.handle})` : p.name);

const draftOf = (l: ContributionLine): Draft => ({
  id: l.id,
  who: personWords(l),
  tokenSlug: l.tokenSlug,
  total: String(l.total),
  given: l.given ? String(l.given) : "",
  kind: l.kind,
  reason: l.reason,
});

/** The person a typed name means: the one picked, or the only one whose whole name or handle it is. Two of one name are never guessed between. */
export function personTyped<P extends Person>(people: readonly P[], typed: string): P | "none" | "several" {
  const key = typed.trim().toLowerCase();
  const all = (of: (p: P) => string[]) => people.filter((p) => key && of(p).some((s) => s.toLowerCase() === key));
  const picked = all((p) => [personWords(p)]);
  const found = picked.length ? picked : all((p) => [p.name, p.handle, p.handle && `@${p.handle}`]);
  return found.length === 1 ? found[0] : found.length ? "several" : "none";
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="flex flex-col justify-end gap-1">
    <span className={LABEL}>{label}</span>
    {children}
  </label>
);

interface FormProps {
  list: FounderList;
  start: Draft;
  onSaved: (id: string, draft: Draft, said: string) => void;
  onStale: () => void;
  onClose: () => void;
  onChange: (line: ContributionLine) => void;
}

function LineForm({ list, start, onSaved, onStale, onClose, onChange }: FormProps) {
  const { t } = useLingui();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(start);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  /** The name was left or sent as it stands, so a name nobody has is said beside it. */
  const [named, setNamed] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  // The whole form where the eye is, whichever line it opened under.
  useEffect(() => form.current?.scrollIntoView?.({ block: "nearest" }), []);

  const typed = personTyped(list.people, draft.who);
  const person = typeof typed === "string" ? undefined : typed;
  const token = list.tokens.find((k) => k.slug === draft.tokenSlug)?.name ?? "";
  // Somebody may have two lines in one token, one of them cash: the one like this is the one to point at.
  const theirs = draft.id ? [] : list.lines.filter((l) => l.userId === person?.id && l.tokenSlug === draft.tokenSlug);
  const near = theirs.find((l) => l.kind === draft.kind) ?? theirs[0];
  const has = near ? amountOf(near.amount, token) : "";
  const name = person?.name ?? "";

  const total = readAmount(draft.total);
  const given = draft.given.trim() ? readAmount(draft.given) : 0;
  // To the cent, because 0.3 less 0.1 is not 0.2 to a computer.
  const sends = total !== null && given !== null ? Math.round((total - given) * 100) / 100 : 0;
  const amount = amountOf(sends, token);
  const held = person ? amountOf(person.holds[draft.tokenSlug] ?? 0, token) : "";

  const save = async () => {
    setNamed(true);
    if (!person) return form.current?.querySelector("input")?.focus();
    setBusy(true);
    setRefused("");
    // The revision of the line as it stands on this page now: after a refusal the list is read again, so what is
    // replaced is always what the founder can see above the form.
    const revision = list.lines.find((l) => l.id === draft.id)?.revision;
    const r = await send(draft.id ? "PUT" : "POST", draft.id ? `/${draft.id}` : "", { ...draft, userId: person.id, revision });
    setBusy(false);
    if (r.ok) return onSaved(String(r.data?.id ?? ""), draft, draft.id ? t({ message: "Saved.", context: "launch contributions panel" }) : t({ message: `${name} is on the list with ${amount}.`, context: "launch contributions panel" }));
    setRefused(said(r.data));
    // Somebody else may have added or changed it: read the list again so their line is in sight.
    onStale();
  };

  return (
    <form
      ref={form}
      className={`${TILE} ${IN_SIGHT} flex w-full flex-col gap-3`}
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label={t({ message: "Who", context: "launch contributions panel" })}>
        {/* textbox-ok: a name picked from the village's own members, not written */}
        <input list="contribution-people" className={INPUT} value={draft.who} onChange={(e) => set({ who: e.target.value })} onBlur={() => setNamed(!!draft.who.trim())} placeholder={t({ message: "Start typing a name", context: "launch contributions panel" })} autoFocus={!draft.id} />
        <datalist id="contribution-people">
          {list.people.map((p) => (
            <option key={p.id} value={personWords(p)} />
          ))}
        </datalist>
      </Field>
      <Say
        bad
        text={
          !named || person
            ? ""
            : typed === "several"
              ? t({ message: "More than one member has that name. Name this one by their email, in a sheet, so it reaches the right person.", context: "launch contributions panel" })
              : t({ message: "Choose a person from the list of names. Somebody who is not on it has no account here yet, or has left.", context: "launch contributions panel" })
        }
      />
      <Field label={t({ message: "Token", context: "launch contributions panel" })}>
        <select className={INPUT} value={draft.tokenSlug} onChange={(e) => set({ tokenSlug: e.target.value })}>
          {list.tokens.map((tk) => (
            <option key={tk.slug} value={tk.slug}>{tk.name}</option>
          ))}
        </select>
        {held ? <span className={HINT}>{t({ message: `Their wallet holds ${held} now.`, context: "launch contributions panel" })}</span> : null}
      </Field>
      {near ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-notice/70 p-3" role="status">
          <p className="m-0 text-sm text-foreground">{t({ message: `${name} already has a line: ${has}. A second line is sent as well.`, context: "launch contributions panel" })}</p>
          <Act onClick={() => onChange(near)}>
            <Trans context="launch contributions panel">Change that line</Trans>
          </Act>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {(["total", "given"] as const).map((part, i) => (
          <Field key={part} label={i ? t({ message: "Already given to them for it", context: "launch contributions panel" }) : t({ message: "What they gave, in this token", context: "launch contributions panel" })}>
            {/* textbox-ok: a number, never spoken */}
            <input className={INPUT} inputMode="decimal" autoFocus={!i && !!draft.id} value={draft[part]} onChange={(e) => set({ [part]: e.target.value })} placeholder="0" />
          </Field>
        ))}
      </div>
      <Say text={sends > 0 ? t({ message: `The launch will send ${amount}.`, context: "launch contributions panel" }) : ""} />
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
        <input type="checkbox" className={TICK} checked={draft.kind === "cash"} onChange={(e) => set({ kind: e.target.checked ? "cash" : "other" })} />
        <Trans context="launch contributions panel">This was money, given in cash</Trans>
      </label>
      <Field label={t({ message: "Why, in one line", context: "launch contributions panel" })}>
        {/* It grows with the words, so a spoken reason can be read whole before it is saved. It stays one line in the ledger. */}
        <GrowingTextField rows={1} className={INPUT} value={draft.reason} maxLength={500} onChange={(e) => set({ reason: e.target.value.replace(/\s*\n\s*/g, " ") })} />
        <span className={HINT}><Trans context="launch contributions panel">They will read this line.</Trans></span>
      </Field>
      <Say bad text={refused} />
      <span className="flex flex-wrap gap-2">
        <button type="submit" className={BTN_PRIMARY} disabled={busy}>
          {draft.id ? t({ message: "Save the change", context: "launch contributions panel" }) : t({ message: "Add to the list", context: "launch contributions panel" })}
        </button>
        <Act onClick={onClose}>
          <Trans context="launch contributions panel">Cancel</Trans>
        </Act>
      </span>
    </form>
  );
}

/* ── The panel ────────────────────────────────────────────────────────────── */

/*
 * EVERY PLACE HAS ONE NAME (`data-near`): "top" and "end" for the two ways in, "undo" for a line just taken off, and a
 * line's own id. A form opens there, an answer is said there, and the hand comes back there: the first button in it.
 */

export default function ContributionsPanel({ onChanged }: { onChanged: () => void }) {
  const { t } = useLingui();
  const root = useRef<HTMLElement>(null);
  const [list, setList] = useState<FounderList | null>(null);
  const [unread, setUnread] = useState("");
  const [told, setTold] = useState({ at: "", text: "", bad: false });
  const [draft, setDraft] = useState<{ at: string; start: Draft } | null>(null);
  /** The line just taken off, so it can be put back where it was. */
  const [undone, setUndone] = useState<ContributionLine | null>(null);
  /** The token the last line was in: twenty people are usually listed in one token. */
  const [lastToken, setLastToken] = useState("");
  /** The place whose first button takes the focus once it is drawn. */
  const next = useRef("");

  const load = useCallback(async (): Promise<FounderList | null> => {
    const r = await send("GET");
    setUnread(r.ok ? "" : said(r.data));
    if (r.ok) setList(r.data);
    return r.ok ? r.data : null;
  }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    const button = next.current ? root.current?.querySelector<HTMLElement>(`[data-near="${next.current}"] button`) : null;
    if (!button) return;
    next.current = "";
    button.focus({ preventScroll: true });
    // The whole place comes into sight, with what was said in it: the button alone would come to rest under the pinned header.
    button.closest("[data-near]")?.scrollIntoView?.({ block: "nearest" });
  });

  const say = (at = "", text = "", bad = false) => setTold({ at, text, bad });
  const openForm = (at: string, start: Draft) => {
    say();
    setUndone(null);
    setDraft({ at, start });
  };
  const closeForm = () => {
    next.current = draft?.at ?? "";
    setDraft(null);
  };
  /** After every act: the list as it now stands, and the road's own count of it. */
  const reread = async () => {
    const fresh = await load();
    onChanged();
    return fresh;
  };
  const saved = (id: string, d: Draft, text: string) => {
    setLastToken(d.tokenSlug);
    say(d.id ? id : draft?.at, text);
    closeForm();
    void reread();
  };
  /** A save was refused, so the list is read again. A line somebody else took off takes its form with it, and says so. */
  const stale = async (id: string | null) => {
    const fresh = await load();
    if (!id || !fresh || fresh.lines.some((l) => l.id === id)) return;
    setDraft(null);
    say("top", said({ code: CHANGED }), true);
  };
  const takeOff = async (l: ContributionLine) => {
    say();
    const r = await send("DELETE", `/${l.id}?revision=${l.revision}`);
    if (r.ok) {
      setUndone(l);
      next.current = "undo";
    }
    const fresh = await reread();
    // Said after the list is read again, beside the line as it now stands, or above the list when it is gone.
    if (!r.ok) say(fresh?.lines.some((x) => x.id === l.id) ? l.id : "top", said(r.data), true);
  };
  const putBack = async (l: ContributionLine) => {
    const r = await send("POST", "", { ...draftOf(l), userId: l.userId });
    await reread();
    if (!r.ok) return say("undo", said(r.data), true);
    const id = String(r.data?.id ?? "");
    setUndone(null);
    next.current = id;
    say(id, t({ message: "Back on the list.", context: "launch contributions panel" }));
  };
  const answerNone = async (none: boolean) => {
    const r = await send("PUT", "/none", { none });
    say("top", r.ok ? "" : said(r.data), true);
    await reread();
  };

  if (!list) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Say bad={!!unread} text={unread || t({ message: "Reading the list.", context: "road to launch, the list of contributions is loading" })} />
        {unread ? (
          <Act onClick={() => void load()}>
            <Trans context="launch contributions panel">Read the list again</Trans>
          </Act>
        ) : null}
      </div>
    );
  }

  const { shut } = list;
  const { none } = list.summary;
  const count = list.lines.length;
  const blank: Draft = { id: null, who: "", tokenSlug: list.tokens.some((k) => k.slug === lastToken) ? lastToken : (list.tokens[0]?.slug ?? ""), total: "", given: "", kind: "other", reason: "" };
  /** What stands in every place: what was said there, and the form while it is open there. */
  const here = (at: string): ReactNode => (
    <>
      {told.at === at ? <Say {...told} /> : null}
      {draft?.at === at ? <LineForm key={at} list={list} start={draft.start} onSaved={saved} onStale={() => void stale(draft.start.id)} onClose={closeForm} onChange={(l) => openForm(l.id, draftOf(l))} /> : null}
    </>
  );
  const total = totalSentence(list.summary);
  const wayIn = (at: "top" | "end"): ReactNode => (
    <div className={`${IN_SIGHT} flex flex-col items-start gap-3`} data-near={at}>
      {total ? <p className="m-0 font-semibold text-foreground">{total}</p> : null}
      {here(at)}
      {shut || draft ? null : (
        <Act look={at === "top" ? BTN_PRIMARY : BTN_NOTICE} onClick={() => openForm(at, blank)}>
          <Trans context="launch contributions panel">Add a person</Trans>
        </Act>
      )}
    </div>
  );

  // A line taken off keeps its place while it can still be put back, so its undo stands where the thumb is.
  const shown = undone && !list.lines.some((l) => l.id === undone.id) ? [...list.lines, undone].sort((a, b) => a.name.localeCompare(b.name)) : list.lines;

  return (
    <section ref={root} className="flex flex-col gap-4" data-contributions="">
      {shut ? (
        <div className={`${TILE} flex flex-col items-start gap-1`}>
          <p className="m-0 text-base text-foreground">
            {shut.code === "open"
              ? t({ message: "The launch vote is open with this list, so it cannot change. To stop it, vote no: one no holds the launch, and the list opens again when the vote ends.", context: "launch contributions panel" })
              : shut.code === "landing"
                ? t({ message: "The launch vote has passed and has not taken effect yet. Nothing on this list has been sent, and the list cannot change.", context: "launch contributions panel" })
                : t({ message: "The launch vote has carried, so this list cannot change any more. A correction now is a mint request, made by a steward or the Treasury role.", context: "launch contributions panel" })}
          </p>
          {shut.code === "carried" && count ? <p className="m-0 font-semibold text-foreground">{sentSentence(list.lines)}</p> : null}
          {shut.ballotId ? (
            <Link href={`/decisions/${shut.ballotId}`} className={LINK_DOOR}>
              <Trans context="launch contributions panel">Read the vote</Trans>
            </Link>
          ) : null}
        </div>
      ) : (
        <p className="m-0 text-base text-foreground">
          <Trans context="launch contributions panel">Nothing moves until the launch vote carries. Then each person is sent what stands on their line, once.</Trans>
        </p>
      )}
      <Say bad text={unread} />

      {wayIn("top")}

      <p className={`${HINT} m-0`}>
        <Trans context="launch contributions panel">Every founding member reads this whole list. Each person reads their own line.</Trans>{" "}
        {shut?.code === "carried" ? null : (
          <Trans context="launch contributions panel">After the launch, balances show on profiles as they always do; each person can hide theirs.</Trans>
        )}
      </p>

      {shown.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map((l) => {
            const { name, enteredBy, changedBy } = l;
            const amount = amountOf(l.amount, l.tokenName);
            if (l.id === undone?.id) {
              return (
                <li key={l.id} className={`${TILE} ${IN_SIGHT} flex flex-col items-start gap-2`} data-near="undo">
                  <Say text={t({ message: `Taken off: ${name}, ${amount}.`, context: "launch contributions panel" })} />
                  {here("undo")}
                  <Act look={BTN_NOTICE} onClick={() => void putBack(l)}>
                    <Trans context="launch contributions panel">Undo</Trans>
                  </Act>
                </li>
              );
            }
            const inAll = numberOf(l.total);
            const less = numberOf(l.given);
            const held = amountOf(l.held, l.tokenName);
            const moon = numberOf(l.waitingMoon);
            const mint = numberOf(l.waitingMint);
            const small = [
              l.given ? t({ message: `${inAll} in all, less ${less} already given to them.`, context: "launch contributions panel" }) : "",
              l.kind === "cash" ? t({ message: "Given in cash.", context: "launch contributions panel" }) : "",
              l.held ? t({ message: `Their wallet holds ${held} now.`, context: "launch contributions panel" }) : "",
              l.waitingMoon ? t({ message: `${moon} from a moon is also waiting for them.`, context: "launch contributions panel" }) : "",
              l.waitingMint ? t({ message: `A mint request for ${mint} is waiting for a second signer.`, context: "launch contributions panel" }) : "",
              // A founder who was erased since leaves no name to give.
              enteredBy ? t({ message: `Added by ${enteredBy}.`, context: "launch contributions panel" }) : "",
              changedBy ? t({ message: `Changed by ${changedBy}.`, context: "launch contributions panel" }) : "",
            ];
            return (
              <li key={l.id} className={`${TILE} ${IN_SIGHT} flex flex-col items-start gap-1`} data-near={l.id}>
                <WhoAndAmount who={l} amount={amount} />
                <span className="break-words text-sm text-foreground">{l.reason}</span>
                <span className={HINT}>{small.filter(Boolean).join(" ")}</span>
                <span className={`text-sm font-medium empty:hidden ${l.state === "held" ? "text-destructive" : "text-foreground"}`}>{standingOf(l)}</span>
                {l.mintCanHelp ? (
                  <span className="text-sm text-foreground">
                    <Trans context="launch contributions panel">If it is still owed, a steward or the Treasury role can send it with a mint request. This list does not see that mint.</Trans>
                  </span>
                ) : null}
                {here(l.id)}
                {shut || draft ? null : (
                  <span className="mt-1 flex flex-wrap gap-2">
                    <Act aria-label={t({ message: `Change the line for ${name}`, context: "launch contributions panel, a button read aloud" })} onClick={() => openForm(l.id, draftOf(l))}>
                      <Trans context="launch contributions panel">Change</Trans>
                    </Act>
                    <Act aria-label={t({ message: `Take off the line for ${name}`, context: "launch contributions panel, a button read aloud" })} onClick={() => void takeOff(l)}>
                      <Trans context="launch contributions panel">Take off</Trans>
                    </Act>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={`${HINT} m-0`}>
          {none ? t({ message: "A founder has said nobody gave anything before.", context: "launch contributions panel" }) : t({ message: "Nobody is on the list.", context: "launch contributions panel" })}
        </p>
      )}

      {!shut && count > LONG ? wayIn("end") : null}
      {/* Kept while a form is open, only out of sight: a sheet that was read and not saved is still there after it. */}
      <div hidden={!!draft} className="flex flex-col items-start gap-4">
        {shut || count ? null : (
          <Act onClick={() => void answerNone(!none)}>
            {none ? t({ message: "Take that answer back", context: "launch contributions panel" }) : t({ message: "Nobody gave anything before", context: "launch contributions panel" })}
          </Act>
        )}
        <ContributionsSheet lines={list.lines} shut={!!shut} onSaved={() => void reread()} />
      </div>
    </section>
  );
}
