/**
 * THE FLOATING SAVE BAR: one Save for everything changed on a surface.
 *
 * The lead (2026-11-11): "A save button should pop up every time I make a
 * change ... It's something that pops up on the screen for both phone and
 * desktop so it's really obvious." So it is fixed to the bottom of the
 * viewport on every width, a banner from edge to edge, lifted above whichever
 * bottom bar the page already has (Admin's Sections bar, the member tab bar), and it says how many changes
 * are waiting.
 *
 * IT SAYS ONLY WHAT THE SERVER SAID (scripts/check-save-honesty.mjs). The
 * surface's `onSave` returns what each write answered, and the bar shows
 * "Saved" only for an answer that was ok. A partial save names what did not
 * land and stays up, holding those changes, so nothing failed looks done.
 *
 * THE NUMBER IS A BUTTON (the lead, 31 Dec 2026: "when you click on that you
 * can go see your changes and click on them to bring you back to where you
 * were making a change"). It opens the list: each change by its field, what it
 * was and what it is now. A press on one closes the list and goes to the field.
 * A surface that reports only a number is one row, and the press goes to the
 * place it was last touched.
 *
 * DISCARD ASKS FIRST, in the bar itself. It throws away everything at once.
 *
 * Keyboard: both buttons are ordinary buttons in the tab order, and Ctrl+S or
 * Cmd+S saves while the bar is up. A polite live region says when changes
 * start waiting and when they are saved; a failure is announced as an alert.
 * Motion is a short slide and fade, only under `motion-safe`.
 */
import { useCallback, useEffect, useId, useReducer, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import { useSaveBarRoom } from "@/lib/saveBarRoom";
import SaveBarList, { SaveBarAsk, SaveBarTrouble } from "./SaveBarList";
import { goToField } from "@/lib/goToField";
import { dirtySurfaces, subscribeUnsaved, surfaceNow, useSaveSurface, useUnsavedTotal, wasSettled, type SaveChange } from "@/lib/unsavedChanges";

export type SaveFailure = { label: string; reason: string };
export type SaveResult = { ok: true } | { ok: false; reason?: string; failed?: SaveFailure[] };

type Status = "idle" | "saving" | "saved" | "failed";

const UNREACHABLE = msg`The save could not reach the server.`;

/** Whether a part that was waiting left with its words unsaved, or turned into one the bar may not save. */
const isAway = (id: string): boolean => { const now = surfaceNow(id); return now ? !!now.guards : !wasSettled(id); };

export default function SaveBar({
  count: ownCount,
  onSave: ownSave,
  onDiscard: ownDiscard,
  what: ownWhat,
  changes: ownChanges,
}: {
  /** How many changes are waiting. Zero hides the bar. */
  count: number;
  onSave: () => Promise<SaveResult>;
  onDiscard: () => void;
  /** Optional words for what is being saved, e.g. "the org chart". */
  what?: string;
  /** Each change by name, for the list the number opens. As many as `count`. */
  changes?: () => SaveChange[];
}) {
  const { t } = useLingui();
  const [status, setStatus] = useState<Status>("idle");
  const [failure, setFailure] = useState<{ reason?: string; failed?: SaveFailure[] } | null>(null);
  const [shown, setShown] = useState(false);
  const [said, setSaid] = useState("");
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hadChanges = useRef(false);
  const [listed, setListed] = useState(false);
  const [asking, setAsking] = useState(false);
  const listId = useId();
  const banner = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const counter = useRef<HTMLButtonElement>(null);

  // One bar per screen: the first surface mounted draws it for every
  // surface holding changes (lib/unsavedChanges.ts); the rest only register.
  const { leader } = useSaveSurface({ count: ownCount, save: ownSave, discard: ownDiscard, what: ownWhat, changes: ownChanges, draws: true });
  const total = useUnsavedTotal();
  // Drawn again on every change a surface reports, not only when the total moves: one that starts to send itself, or can no longer be saved here, keeps its number.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeUnsaved(redraw), []);
  const count = leader ? total : 0;
  const dirtyNow = leader ? dirtySurfaces() : [];
  /** Everywhere something waits, by name, so one Save for all of it says what it saves. */
  const what = dirtyNow.length ? Array.from(new Set(dirtyNow.map((one) => one.what).filter(Boolean))).join(", ") : ownWhat;

  /** The parts the bar was drawn with. What a person pressed Save on is what they saw, whatever has happened since. */
  const drawn = useRef<{ id: string; what?: string }[]>([]);
  drawn.current = dirtyNow.map(({ id, what: name }) => ({ id, what: name }));
  /** The parts the last save was refused for, or never reached. */
  const refused = useRef<string[]>([]);

  /** "Saved" is for this alone: every part the person saw answered yes to its own save, or has nothing left to save. */
  const onSave = async (): Promise<SaveResult> => {
    const parts = drawn.current;
    const failed: SaveFailure[] = [];
    refused.current = [];
    for (const { id, what: name } of parts) {
      // Read when its turn comes: what was written, or read from the village, while the one before was sent is what goes.
      const one = surfaceNow(id);
      const label = name ?? t({ message: "This section", context: "save bar, a part of the page that did not save" });
      if (isAway(id)) {
        refused.current.push(id);
        failed.push({ label, reason: one
          ? t({ message: "It was taken away before it could be saved. Your words are still in its form.", context: "save bar, a part of the page whose subject somebody removed while another part was being saved" })
          : t({ message: "It was taken away before it could be saved.", context: "save bar, a part of the page that went away while another was being saved" }) });
        continue;
      }
      if (!one || one.count === 0) continue;
      let r: SaveResult;
      try { r = await one.save(); } catch { r = { ok: false, reason: i18n._(UNREACHABLE) }; }
      if (r.ok) continue;
      refused.current.push(id);
      if (parts.length === 1) return r;
      if (r.failed?.length) failed.push(...r.failed);
      else failed.push({ label, reason: r.reason || t`That did not save.` });
    }
    return failed.length ? { ok: false, failed } : { ok: true };
  };
  const onDiscard = () => dirtySurfaces().forEach((one) => one.discard());

  /** A form on the page is sending itself: Save would send it twice, and Discard could not take it back. */
  const sending = status === "saving" || dirtyNow.some((one) => one.busy);
  /** What did not save is no longer waiting here: the bar stays to say so until it is read. */
  const away = status === "failed" && refused.current.some(isAway);
  const lost = away && count === 0;
  const visible = count > 0 || lost || status === "saving" || status === "saved";
  const lift = useSaveBarRoom(visible, banner, foot);

  // The list goes when the person presses or tabs anywhere else on the page, so it never shows words that have moved on.
  useEffect(() => {
    if (!listed) return;
    banner.current?.querySelector<HTMLElement>("[data-save-bar-list] button")?.focus();
    const away = (e: PointerEvent) => { if (!banner.current?.contains(e.target as Node)) setListed(false); };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [listed]);
  // Nothing left to list or to throw away, and nothing left that a refusal was about.
  useEffect(() => { if (count === 0) { setListed(false); setAsking(false); if (status === "failed" && !refused.current.some(isAway)) setStatus("idle"); } }, [count, status]);

  // Enter on the next frame so the slide can run; with reduced motion the
  // classes below carry no transition and it simply appears.
  useEffect(() => {
    if (!visible) { setShown(false); return; }
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, [visible]);

  // Announce the moment changes start waiting, once, and not every keystroke.
  useEffect(() => {
    if (count > 0 && !hadChanges.current) {
      hadChanges.current = true;
      if (status !== "failed") setSaid(t`You have changes waiting to be saved.`);
    }
    if (count === 0) hadChanges.current = false;
  }, [count, status, t]);

  // A new edit after a failure goes back to the plain prompt.
  // Only a count that GOES UP is a new edit. The count a save just cleared can
  // still read as it was for a render or two (the bar's total is read through
  // the registry), and that stale number must not cancel "Saved".
  const lastCount = useRef(count);
  useEffect(() => {
    if (count > lastCount.current && (status === "saved" || (status === "failed" && lastCount.current === 0))) setStatus("idle");
    lastCount.current = count;
  }, [count, status]);

  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);

  const save = useCallback(async () => {
    if (sending || count === 0) return;
    setStatus("saving");
    setListed(false);
    setAsking(false);
    setFailure(null);
    setSaid(t({ message: "Saving.", context: "save bar" }));
    let result: SaveResult;
    try {
      result = await onSave();
    } catch {
      result = { ok: false, reason: t`The save could not reach the server. Nothing was changed.` };
    }
    if (result.ok) {
      setStatus("saved");
      setSaid(t({ message: "Saved.", context: "save bar" }));
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setStatus((s) => (s === "saved" ? "idle" : s)), 2500);
    } else {
      setStatus("failed");
      setFailure({ reason: result.reason, failed: result.failed });
      setSaid("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, status, sending, t]);

  useEffect(() => {
    if (count === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, save]);

  const discard = () => {
    setAsking(false);
    setStatus("idle");
    setFailure(null);
    setSaid(t({ message: "Changes discarded.", context: "save bar" }));
    onDiscard();
  };

  const countWords = plural(count, { one: "# change not saved yet", other: "# changes not saved yet" });
  const headline =
    status === "saving" ? t({ message: "Saving…", context: "save bar" })
      : status === "saved" && count === 0 ? t({ message: "Saved", context: "save bar" })
        : lost ? t({ message: "Not everything was saved", context: "save bar" }) : countWords;

  /** Close the list or the question and put the focus back on the number, once it is drawn again. */
  const back = () => { setListed(false); setAsking(false); requestAnimationFrame(() => counter.current?.focus()); };
  const quiet = "inline-flex min-h-11 items-center justify-center rounded-lg border border-background px-4 py-2 text-sm font-medium text-background hover:opacity-90 active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-current disabled:opacity-50";
  const loud = "inline-flex min-h-11 items-center justify-center rounded-xl bg-background px-6 py-2 text-base font-semibold text-notice hover:opacity-90 active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-current disabled:opacity-50";

  if (!leader) return null;
  return (
    <>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{said}</p>
      {visible && (
        <>
          {/* A banner across the whole screen in the one act's colour (the lead, 31 Dec 2026: it "follows me and shows how
              many changes it's tracking and I can make them all at once"). The corner's button steps aside for it. */}
          <div
            ref={banner}
            data-save-bar=""
            data-hides-fab=""
            role="region"
            aria-label={t({ message: "Unsaved changes", context: "save bar region" })}
            style={{ bottom: lift, paddingBottom: "env(safe-area-inset-bottom)" }}
            onBlur={(e) => { if (e.relatedTarget && !banner.current?.contains(e.relatedTarget)) setListed(false); }}
            onKeyDown={(e) => {
              if (e.key !== "Escape" || !(listed || asking)) return;
              e.stopPropagation();
              back();
            }}
            className={`fixed inset-x-0 z-[55] bg-notice text-background shadow-sm motion-safe:transition-[transform,opacity] motion-safe:duration-300 motion-safe:ease-out print:hidden ${shown ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0 motion-reduce:translate-y-0 motion-reduce:opacity-100"}`}
          >
            {/* The width is inline: Admin's `.admin-fit` sets max-width outside any layer, which beats a utility class. */}
            {listed && (
              <div style={{ maxWidth: "80rem" }} className="mx-auto px-4 pt-3 sm:px-6">
                <SaveBarList id={listId} dirty={dirtyNow} onGo={(find, open) => { setListed(false); goToField(find, open); }} />
              </div>
            )}
            <div ref={foot} style={{ maxWidth: "80rem" }} className="mx-auto px-4 py-2 sm:px-6 sm:py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="min-w-0 text-lg font-semibold leading-snug" data-save-bar-status={status}>
                  {asking ? (
                    <p id={`${listId}-ask`}>{plural(count, { one: "Throw away # change? It can't be brought back.", other: "Throw away # changes? They can't be brought back." })}</p>
                  ) : count > 0 && status !== "saving" ? (
                    <button ref={counter} type="button" aria-expanded={listed} aria-controls={listed ? listId : undefined} onClick={() => setListed((was) => !was)} className="inline-flex min-h-11 items-center gap-2 rounded-lg text-left underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-current">
                      {headline}
                      {listed ? <ChevronDown aria-hidden="true" className="size-5 shrink-0" /> : <ChevronUp aria-hidden="true" className="size-5 shrink-0" />}
                    </button>
                  ) : <p>{headline}</p>}
                  {status === "saved" && count > 0 && <span className="block text-sm font-normal">{t({ message: "The rest is saved.", context: "save bar, when something was written on while the save ran" })}</span>}
                  {what && status !== "saved" && !asking && <span className="hidden truncate text-sm font-normal sm:block">{what}</span>}
                </div>
                {asking ? <SaveBarAsk by={`${listId}-ask`} quiet={quiet} loud={loud} onKeep={back} onThrow={discard} />
                  : status === "saved" && count === 0 ? null
                  : lost ? <button type="button" onClick={() => setStatus("idle")} className={loud}><Trans context="save bar, puts away what it says did not save">Close</Trans></button> : (
                  <div className="flex w-full items-center gap-2 sm:w-auto">
                    <button type="button" onClick={() => { setListed(false); setAsking(true); }} disabled={sending || count === 0} className={quiet}>
                      <Trans context="save bar">Discard</Trans>
                    </button>
                    <button
                      type="button"
                      onClick={() => void save()}
                      disabled={sending || count === 0}
                      aria-keyshortcuts="Control+S Meta+S" /* i18n-ok: key names the browser reads, not words */
                      className={`${loud} flex-1 sm:flex-none`}
                    >
                      {status === "saving" ? <Trans context="save bar">Saving…</Trans> : count > 1 ? <Trans context="save bar, every change at once">Save all</Trans> : <Trans context="save bar">Save</Trans>}
                    </button>
                  </div>
                )}
              </div>
              {status === "failed" && failure && (
                <SaveBarTrouble {...failure} away={away} />
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}

/**
 * Run a list of saves one after another and gather what failed, for a
 * surface that saves several items through their own routes. Each item's
 * `run` resolves to null when it landed and to a reason when it did not.
 * The caller keeps the failed keys dirty and lets the rest go.
 */
export async function saveEach(items: { key: string; label: string; run: () => Promise<string | null> }[]): Promise<{ result: SaveResult; failedKeys: Set<string> }> {
  const failed: SaveFailure[] = [];
  const failedKeys = new Set<string>();
  for (const it of items) {
    let reason: string | null;
    try { reason = await it.run(); } catch { reason = i18n._(UNREACHABLE); }
    if (reason) { failed.push({ label: it.label, reason }); failedKeys.add(it.key); }
  }
  return { result: failed.length === 0 ? { ok: true } : { ok: false, failed }, failedKeys };
}
