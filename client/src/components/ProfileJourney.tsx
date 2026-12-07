import { useEffect, useState } from "react";
import InfoTip from "@/components/InfoTip";
import { m } from "framer-motion";
import { Heart, ScrollText } from "lucide-react";
import { Pines } from "@/components/sacred/living";
import ProgressionPowers from "@/components/profile/ProgressionPowers";
import { authToken, useGameConfig } from "@/lib/gameApi";
import { pageVarsFrom } from "@shared/pageContent/vars";
import { useTokenNameLower } from "@/hooks/useTokenNames";
import Celebration from "@/components/natural/Celebration";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { useMomentWindow } from "@/components/natural/moments";
import { capabilityLabel } from "@shared/capabilities";
import { villageMoonLabel } from "@shared/villageMoon";
import { SIGNING_WORDS, type MembershipSigning } from "@shared/membershipSigning";
import { claimMoment } from "@/lib/celebrated";
import { playMoment } from "@/lib/sound";
import { onProfileRefresh } from "@/lib/profileRefresh";
import { formatTokenGrouped } from "@/lib/tokenAmount";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

/**
 * S4: the member's journey in numbers, over three live endpoints that had no
 * page (/api/game/progression, /gratitude/flows, /ledger). Complements
 * GameDashboard (stage ladder, balance, next action) with the parts it does
 * not show: stage HISTORY, capabilities and roles held, recognition breadth,
 * per-cycle settlements, and the ledger provenance of every point of value.
 */

/**
 * One read, and WHICH OF THE THREE THINGS HAPPENED.
 *
 * `authedGet` below answered null for a signed-out reader, a 500 and a
 * dropped connection alike, which is why this page could not tell a member
 * with nothing yet from a member whose data did not arrive. `state` keeps
 * them apart:
 *
 *   ok      the server answered, and `data` is what it said
 *   none    there is no session, so there was nothing to ask for
 *   failed  the ask was made and did not come back
 */
type Read = { state: "ok"; data: any } | { state: "none" } | { state: "failed" };

async function authedRead(path: string): Promise<Read> {
  // `authToken()` reads localStorage, which THROWS rather than returning null
  // in a browser with site data blocked. That throw used to escape into the
  // Promise.all below as a rejection, which is the fail-fast path that took
  // all three sections down together.
  let token: string | null = null;
  try {
    token = authToken();
  } catch {
    return { state: "failed" };
  }
  if (!token) return { state: "none" };
  try {
    const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return { state: "failed" };
    return { state: "ok", data: await res.json() };
  } catch {
    return { state: "failed" };
  }
}

async function authedGet(path: string): Promise<any | null> {
  const r = await authedRead(path);
  return r.state === "ok" ? r.data : null;
}

function prettySource(s: string): string {
  return String(s ?? "").replace(/[_:]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * A BLOSSOM FOR BEING THANKED, and the restraint that keeps it worth seeing.
 *
 * Two things arrive as `gratitude` and only one of them is rare. A written
 * acknowledgment has to carry a message, so receiving one is somebody sitting
 * down and saying why. (This comment used to add "capped at ONE per sender per
 * recipient per lunar cycle". R73 retired that cap: a count cap bounded how
 * OFTEN one member acknowledged another and never how MUCH, so it is a share
 * of the giver's allowance now and the same person can be thanked twice. The
 * bloom's rarity was never resting on it: the two guards below are what hold
 * it.) A heart is a tap on a forum post, five per sender per cycle,
 * and `feed.hearts_on_wall` already defaults false on the reasoning that a
 * tap is a gesture. Celebrating the tap would spend the bloom on the cheaper
 * thing within a week, so `kind === "heart"` is filtered out here and gets
 * nothing.
 *
 * ONE PER VISIT, AT MOST. Only the newest unseen acknowledgment is offered,
 * so a member returning after ten thank-yous sees one bloom rather than ten.
 * `claimMoment` then holds it to once ever for that entry.
 */
function useGratitudeBloom(): { name: string; message: string } | null {
  const { t } = useLingui();
  const [bloom, setBloom] = useState<{ name: string; message: string } | null>(null);

  useEffect(() => {
    let live = true;
    authedGet("/api/game/gratitude/me").then((data) => {
      if (!live || !data) return;
      const newest = (data.received ?? []).find((g: any) => g?.kind !== "heart");
      if (!newest?.id || !claimMoment(`gratitude:${newest.id}`)) return;
      setBloom({ name: String(newest.fromName ?? t({ message: "Someone", context: "profile journey, name of a member who thanked you, when it is not known" })), message: String(newest.message ?? "") });
      playMoment("gratitude", "tap");
    });
    return () => {
      live = false;
    };
  }, []);

  return bloom;
}

/**
 * THE FIRST TIME, THREE TIMES, FOR ONE PERSON.
 *
 * Stage crossings are recorded and shown. These three are the moments the
 * engine has always been able to answer and nobody ever asked it for: the
 * first vote somebody cast, the first objection they named, the first seat
 * they held. All derived on the read, none stored, and exact rather than
 * approximate (`cast_at` does not move when a vote is changed).
 *
 * R55, and this surface is where it would be easiest to break. There is no
 * count of anything, no total, no streak, no "you have voted in 3 of 11", and
 * no comparison with another member. It says WHEN, and only for the reader.
 * A member who has done none of these gets no section at all rather than
 * three empty rows, and a member who has done one gets that one: an absence
 * here is a person early in their own story and never a person behind.
 *
 * Deliberately not a badge. Badges are public artefacts and these are private
 * milestones; putting one through the other is how a first vote turns into
 * something members can rank each other by.
 */
/**
 * One day, one way, everywhere on this page.
 *
 * Three places print a date here and each had written its own
 * `toLocaleDateString` call with the same four arguments. A fourth was about to.
 * Returns "" for anything unparseable rather than the string "Invalid Date",
 * which is what a bare `new Date(x).toLocaleDateString()` puts on the page.
 */
function dayOf(at: unknown): string {
  const d = new Date(String(at ?? ""));
  if (!Number.isFinite(d.getTime())) return "";
  try {
    return d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  } catch {
    return "";
  }
}

/**
 * THE SIGNING THIS ACCOUNT CARRIES, FROM BEFORE IT COULD BE ALIGNED WITH.
 *
 * A signing made while signed in has named its signer since 2026-08-29, and
 * the only surfaces that could read it were the three routes under
 * /api/admin. This is the one place the person it is about can see it, which
 * is what "stored in that account as a record of them signing it" asked for.
 *
 * Since seat settings PR9 a member's signing ALIGNS them with the letter's
 * words, and that signing is shown under "What you have aligned with"
 * (AlignedSection). The server sends this one only for a LEGACY signing, one
 * with no text and no hash in the alignment store, so it stays here, worded as
 * what it was: a signing.
 *
 * Null for a member who never signed, for a member whose newest signing
 * aligned them, and for every stranger's signing, which carries no account to
 * show it on.
 */
function TheSigning({ signing }: { signing?: MembershipSigning | null }) {
  // What this village calls the letter (Admin, Make This Yours), as typed.
  const commitment = pageVarsFrom(useGameConfig() ?? {}).commitment;
  if (!signing) return null;
  const day = dayOf(signing.at);
  return (
    <div className="mb-5 border-b border-border pb-4">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2"><Trans context="ProfileJourney, p">Your signing</Trans></p>
      <div className="flex items-start gap-3 text-sm">
        <ScrollText className="mt-0.5 w-4 h-4 text-notice shrink-0" aria-hidden="true" />
        <span>
          <span className="text-card-foreground"><Trans context="ProfileJourney, span">You signed the {commitment}</Trans></span>
          <span className="block text-muted-foreground mt-0.5">{SIGNING_WORDS[signing.answer]}</span>
          {day && <span className="block text-xs text-muted-foreground mt-0.5">{day}</span>}
        </span>
      </div>
    </div>
  );
}

function FirstTimes({ firsts }: { firsts?: { vote?: string | null; objection?: string | null; seat?: string | null } | null }) {
  const { t } = useLingui();
  const rows = [
    { key: "vote", label: t({ message: "The first time you voted", context: "profile journey, a first, shown with its date" }), at: firsts?.vote },
    { key: "objection", label: t({ message: "The first objection you named", context: "profile journey, a first, shown with its date" }), at: firsts?.objection },
    { key: "seat", label: t({ message: "The first role you held", context: "profile journey, a first, shown with its date" }), at: firsts?.seat },
  ].filter((r) => !!r.at);
  if (rows.length === 0) return null;
  return (
    <div className="mb-5 border-b border-border pb-4">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2"><Trans context="ProfileJourney, p">The first time</Trans></p>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-start gap-3 text-sm">
            <span className="mt-1.5 w-2 h-2 rounded-full bg-notice shrink-0" />
            <span>
              <span className="text-card-foreground">{r.label}</span>
              <span className="block text-xs text-muted-foreground mt-0.5">
                {dayOf(r.at)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The three reads, in the order they are drawn. */
const SECTIONS = [
  { key: "prog", path: "/api/game/progression", label: msg({ message: "Your Progression", context: "profile journey, name of a section, listed when it fails to load" }) },
  { key: "flows", path: "/api/game/gratitude/flows", label: msg({ message: "Recognition Flows", context: "profile journey, name of a section, listed when it fails to load" }) },
  { key: "ledger", path: "/api/game/ledger", label: msg({ message: "Where It Came From", context: "profile journey, name of a section, listed when it fails to load" }) },
] as const;

export default function ProfileJourney() {
  const { t, i18n } = useLingui();
  const [prog, setProg] = useState<any | null>(null);
  const [flows, setFlows] = useState<any | null>(null);
  const [ledger, setLedger] = useState<any | null>(null);
  const bloom = useGratitudeBloom();
  const blooming = useMomentWindow(bloom !== null);
  const [settled, setSettled] = useState(false);
  /** Which of the three did not come back. Named, so the page can say so. */
  const [failed, setFailed] = useState<MessageDescriptor[]>([]);
  const tokenNameLower = useTokenNameLower();

  /**
   * THREE READS THAT NO LONGER SHARE A FATE.
   *
   * This was `Promise.all([...]).finally(...)` with no `.catch`, and
   * `Promise.all` fails fast: one rejection abandoned the other two
   * regardless of whether they had already answered, left all three states
   * null, and the component returned null. A member lost stage history,
   * recognition flows AND the ledger because one of the three was slow to
   * fail. `allSettled` waits for all three and reports each one separately,
   * so a section draws whenever its own read landed.
   */
  const load = (quiet = false) => {
    // `quiet` re-reads without dropping back to the loader, which is what a
    // refresh after a write on the same page wants.
    if (!quiet) setSettled(false);
    setFailed([]);
    Promise.allSettled(SECTIONS.map((s) => authedRead(s.path))).then((results) => {
      const read = (i: number): Read =>
        results[i]?.status === "fulfilled"
          ? (results[i] as PromiseFulfilledResult<Read>).value
          : { state: "failed" };
      const reads = SECTIONS.map((_, i) => read(i));
      setProg(reads[0].state === "ok" ? reads[0].data : null);
      setFlows(reads[1].state === "ok" ? reads[1].data : null);
      setLedger(reads[2].state === "ok" ? reads[2].data : null);
      setFailed(SECTIONS.filter((_, i) => reads[i].state === "failed").map((s) => s.label));
      setSettled(true);
    });
  };

  useEffect(() => {
    load();
  }, []);
  // A write elsewhere on the sheet changes the ledger and the flows.
  useEffect(() => onProfileRefresh(() => load(true)), []);

  // Waiting, said as a breath. The page showed nothing at all until all three
  // reads landed, which on a slow connection is a profile that looks empty
  // and then fills. `settled` is what keeps this from becoming a permanent
  // loader for a signed-out reader, whose three reads resolve to null.
  if (!settled) {
    return (
      <div className="flex justify-center py-12">
        <BreathingLoader label={t({ message: "Reading your journey", context: "ProfileJourney, label" })} size={44} showLabel />
      </div>
    );
  }

  const failedList = failed.map((d) => i18n._(d)).join(", ");
  const fromName = bloom?.name ?? "";
  // Nothing landed and nothing failed: a reader with no session. Silence is
  // the right answer for that one, and only that one.
  if (!prog && !flows && !ledger && failed.length === 0) return null;

  return (
    <div className="space-y-8">
      {/*
        WHAT DID NOT ARRIVE, SAID OUT LOUD, with the one control that can do
        anything about it. Before this the sections simply were not drawn, so
        a failed read and an empty account looked identical, and the page's
        own promise ("every point of value, from the ledger itself") quietly
        became false. `role="status"` announces it, which is item 9 for this
        card. Semantic pair, not the stone/white pair the cards below use:
        this banner sits on the page's own themed background.
      */}
      {failed.length > 0 && (
        <div
          role="status"
          className="rounded-2xl border border-border bg-muted px-5 py-4 text-sm text-muted-foreground"
        >
          <p>
            <Trans context="profile journey, lists the sections that failed to load">Could not load: {failedList}. The rest of your journey is below.</Trans>{" "}
            <button
              type="button"
              onClick={() => load()}
              className="min-h-11 font-medium text-foreground underline underline-offset-2"
            >
              <Trans context="ProfileJourney, button">Retry
            </Trans></button>
          </p>
        </div>
      )}
      {/* Progression: capabilities, roles, and the history of stage turns */}
      {prog && (
        <m.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-card rounded-2xl shadow-lg p-8"
        >
          <div className="flex items-center gap-2 mb-4">
            <Pines className="w-5 h-5 text-notice" />
            <h2 className="text-2xl font-display font-bold text-card-foreground"><Trans context="ProfileJourney, h2">Your Progression</Trans></h2>
          </div>

          {/* Groups, then the top powers as tiles and "Show me everything" grouped by kind (Rye, 14 Nov 2026).
              The labels are the member's own words (capabilityLabel), never the raw keys. */}
          <ProgressionPowers
            groups={prog.roles ?? []}
            held={prog.capabilities ?? []}
            catalogue={prog.capabilityCatalogue ?? []}
            history={prog.history ?? []}
          />

          <TheSigning signing={prog.signing} />

          <FirstTimes firsts={prog.firsts} />

          {(prog.history ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <Trans context="ProfileJourney, p">Your stage turns will be recorded here. Each one names what it unlocked.
            </Trans></p>
          ) : (
            <ol className="space-y-3">
              {prog.history.map((h: any, i: number) => (
                <li key={i} className="flex items-start gap-3 text-sm">
                  <span className="mt-1.5 w-2 h-2 rounded-full bg-teal-deep shrink-0" />
                  <div>
                    <span className="font-medium text-card-foreground">
                      {prettySource(h.fromStage)} → {prettySource(h.toStage)}
                    </span>
                    {h.reason && <span className="text-muted-foreground">: {h.reason}</span>}
                    {/* An array interpolated straight into JSX rendered as
                        `forum.post,message.send`. The same labels the stage
                        celebration reads turn it back into language. */}
                    {Array.isArray(h.unlocked) && h.unlocked.length > 0 && (
                      <span className="block text-xs text-foreground mt-0.5">
                        <Trans context="ProfileJourney, span">Unlocked: {h.unlocked.map(capabilityLabel).join(", ")}</Trans>
                      </span>
                    )}
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      {dayOf(h.at)}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </m.div>
      )}

      {/* Recognition flows: breadth over volume, and per-cycle settlements */}
      {flows && (
        <m.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="bg-card rounded-2xl shadow-lg p-8"
        >
          <div className="flex items-center gap-2 mb-4">
            <Heart className="w-5 h-5 text-destructive" />
            <h2 className="text-2xl font-display font-bold text-card-foreground"><Trans context="ProfileJourney, h2">Recognition Flows</Trans></h2>
            {blooming && bloom && (
              <span className="ml-auto shrink-0">
                <Celebration
                  kind="blossom"
                  intensity="moment"
                  size={64}
                  message={t({ message: `${fromName} thanked you.`, context: "profile journey, celebration when a member thanks you" })}
                />
              </span>
            )}
          </div>
          {bloom && (
            <div className="mb-5 rounded-xl border border-destructive/70/30 bg-destructive/5 px-4 py-3">
              <p className="text-sm font-semibold text-card-foreground"><Trans context="ProfileJourney, p">{bloom.name} thanked you</Trans></p>
              {bloom.message && <p className="text-sm text-muted-foreground mt-0.5">{bloom.message}</p>}
            </div>
          )}
          <div className="grid grid-cols-3 gap-4 mb-5">
            <div className="text-center bg-teal-deep/5 rounded-xl py-4">
              <p className="text-2xl font-display font-bold text-card-foreground">{flows.totals?.received ?? 0}</p>
              <p className="text-xs text-muted-foreground mt-1"><Trans context="ProfileJourney, p">received</Trans></p>
            </div>
            <div className="text-center bg-teal-deep/5 rounded-xl py-4">
              <p className="text-2xl font-display font-bold text-card-foreground">{flows.totals?.sent ?? 0}</p>
              <p className="text-xs text-muted-foreground mt-1"><Trans context="ProfileJourney, p">sent</Trans></p>
            </div>
            {/* The whole tile is the tip, so a phone can open it anywhere on it: a title only ever reached a mouse, and the
                words alone were a small target (QA rounds 1 and 2, 27 Nov 2026). Only the words wear the underline. */}
            <InfoTip
              tip={t({ message: "How many different people have thanked you. Breadth is the real signal of community health", context: "ProfileJourney, title" })}
              className="info-word-tile text-center bg-muted"
            >
              <span className="block text-2xl font-display font-bold text-notice">{flows.totals?.distinctAcknowledgers ?? 0}</span>
              <span className="block text-xs text-muted-foreground mt-1"><span className="info-word-label"><Trans context="ProfileJourney, p">people thanked you</Trans></span></span>
            </InfoTip>
          </div>
          {(flows.byCycle ?? []).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2"><Trans context="ProfileJourney, p">By moon</Trans></p>
              <div className="space-y-1.5">
                {/*
                  The row is keyed by the stored cycle id and LABELLED by the
                  village's own moon. A key is machinery and a label is a
                  sentence to a member; this row used to print the key.
                */}
                {flows.byCycle.slice(0, 6).map((c: any) => (
                  <div key={c.cycleId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm border border-border rounded-lg px-3 py-2">
                    {/*
                      A row whose stored id this build cannot place gets no
                      moon, and the honest thing to print there is that it has
                      none. The old id in its place would be a leak, and a
                      blank span would read as a rendering fault.
                    */}
                    <span className="text-muted-foreground text-xs">{villageMoonLabel(c.moon) || t({ message: "Moon not known", context: "profile journey, a row whose moon this build cannot place" })}</span>
                    <span className="text-card-foreground">
                      <Trans context="ProfileJourney, span">{c.received} received · {c.distinctSenders} sender{c.distinctSenders === 1 ? "" : "s"}</Trans>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </m.div>
      )}

      {/* Ledger: where every point of value came from */}
      {ledger && (
        <m.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-card rounded-2xl shadow-lg p-8"
        >
          <div className="flex items-center gap-2 mb-1">
            <ScrollText className="w-5 h-5 text-notice" />
            <h2 className="text-2xl font-display font-bold text-card-foreground"><Trans context="ProfileJourney, h2">Where It Came From</Trans></h2>
          </div>
          <p className="text-sm text-muted-foreground mb-5">
            {/* Every token, not only recognition: End of Moon equity lands here too (launch rehearsal F10). */}
            <Trans context="profile journey, line under the ledger heading">Every movement on your account, from the ledger itself.</Trans>
          </p>
          {(ledger.entries ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <Trans context="ProfileJourney, p">Nothing yet. Consented quests and received {tokenNameLower} will appear here.
            </Trans></p>
          ) : (
            <div className="space-y-1.5">
              {ledger.entries.slice(0, 12).map((e: any, i: number) => (
                <div key={i} className="flex items-center justify-between gap-3 text-sm border border-border rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <span className="text-card-foreground">
                      {prettySource(e.source)}
                      {/* 0092: a send names the other person. Without it the
                          line reads as a bare number with a caption and no
                          counterpart, on the one surface whose job is to make
                          a balance explainable. */}
                      {e.withName && (
                        <span className="text-muted-foreground">{e.amount < 0 ? ` to ${e.withName}` : ` from ${e.withName}`}</span>
                      )}
                    </span>
                    {e.description && (
                      <span className="block text-xs text-muted-foreground truncate">{e.description}</span>
                    )}
                    {/* THE DATE, WHICH HAS BEEN ON THE WIRE ALL ALONG. `at` ships
                        on every entry and nothing rendered it, so a feed whose
                        heading promises "newest first" gave a reader no way to
                        tell whether the top row was this morning or last spring.
                        Ordering is a claim; a date is the evidence for it. */}
                    {e.at && (
                      <span className="block text-xs text-muted-foreground">{dayOf(e.at)}</span>
                    )}
                  </div>
                  {/* MINOR UNITS. `amount` is `token_ledger.amount` verbatim,
                      so a Village Voice row reading 10000 is ten, and this feed
                      printed ten thousand. The sign is taken before formatting
                      so a negative renders "-0.5" and never "-0.-5". See
                      client/src/lib/tokenAmount.ts. */}
                  <span className={`shrink-0 font-semibold ${e.amount < 0 ? "text-destructive" : "text-foreground"}`}>
                    {e.amount > 0 ? "+" : e.amount < 0 ? "-" : ""}
                    {formatTokenGrouped(Math.abs(Number(e.amount)), Number(e.decimals ?? 0))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </m.div>
      )}
    </div>
  );
}
