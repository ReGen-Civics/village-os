/**
 * Admin, The Game, Voting Weights.
 *
 * ── THE DOOR THIS FILE IS ────────────────────────────────────────────────
 * `governance.weight_mode` offers Custom, and its own description promises
 * "the allocation table you keep under Voting weights".
 * `PUT /api/admin/governance/weights/:userId` and
 * `POST /api/admin/governance/weights/bulk` were that table's only writers,
 * and nothing in the browser called either one. `openBallot` refuses a
 * zero-weight electorate with the sentence "Allocate weight before opening a
 * ballot" (server/lib/ballots.ts), so a founder in custom mode met a correct
 * signpost pointing at a place the product did not have. This is that place,
 * and it echoes that sentence's vocabulary on purpose.
 *
 * ── POSTURE (R56) ────────────────────────────────────────────────────────
 * The screen states what is true and gets out of the way. The count of
 * members holding no weight is a fact about the current allocation, never a
 * caution: a village that gives weight to three of forty has exercised a
 * dial, and nothing here argues with it. The only refusals on this page are
 * the two the route itself makes, a negative weight and a change with no
 * reason, and both are stated before a save is attempted.
 *
 * ── THE REASON IS PART OF THE ACT ────────────────────────────────────────
 * `weightChangeProblem` refuses a noteless change. So the reason field opens
 * the moment a number changes, and the save stays out of reach until it is
 * written. A founder meets that requirement while allocating, never as a red
 * sentence after pressing Save.
 *
 * ── THE TRAIL IS MEMBER-READABLE ─────────────────────────────────────────
 * `governance_weight_changes` is append-only and `GET /api/governance/weights`
 * serves it to every signed-in member. The history says so out loud, because
 * an admin should know that what they type here is read by the people it is
 * about.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { History, Scale } from "lucide-react";
import { toast } from "sonner";
import BreathingLoader from "@/components/natural/BreathingLoader";
import InfoTip from "@/components/InfoTip";
import { sortMembersByName } from "@shared/memberOrder";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD } from "@/components/journey/look";

type WeightMode = "equal" | "token" | "custom";

interface WeightMember {
  id: string;
  name: string;
  weight: number;
}

interface WeightsPayload {
  mode: WeightMode;
  token: string | null;
  /** The cap on one member's weight, said by the server only while it is on in token mode. */
  capLine?: string | null;
  members: WeightMember[];
  membersWithNoWeight: number;
}

interface ChangeRow {
  id: string;
  userId: string;
  oldWeight: number | null;
  newWeight: number;
  actorUserId: string;
  note: string;
  at: string;
}

/** The same rounding `weightText` uses on the member side, so one number
 *  never reads two ways across the two surfaces. */
const weightText = (n: number): string => String(Math.round((Number.isFinite(n) ? n : 0) * 10000) / 10000);

const MODE_LABEL: Record<WeightMode, MessageDescriptor> = {
  equal: msg({ message: "One person, one vote", context: "voting weights, the name of the way weight is assigned: everyone the same" }),
  token: msg({ message: "Token balance", context: "voting weights, the name of the way weight is assigned: from a token balance" }),
  custom: msg({ message: "Custom allocation", context: "voting weights, the name of the way weight is assigned: from the table below" }),
};

const inputCls = `${FIELD} text-sm`;

export default function VotingWeightsPanel({
  password,
}: {
  password: string;
}) {
  const { t, i18n } = useLingui();
  /**
   * What the live mode means for this table, said plainly. The table is kept
   * under every mode: a village that switches to custom next season should find
   * last season's allocations where it left them.
   */
  const modeLine = (mode: WeightMode, token: string | null): string => {
    if (mode === "custom") return t({ message: "Custom is live. Each number below is what that member's vote carries on the next ballot.", context: "voting weights, what the live mode means: custom" });
    if (mode === "token") {
      const tokenWord = token ?? t({ message: "the weight token", context: "voting weights, the name of the weight token when the server sent none" });
      return t({ message: `Weight comes from each member's balance of ${tokenWord} at the moment a ballot opens. This table is kept, and it takes effect the day the village moves to custom.`, context: "voting weights, what the live mode means: token balance" });
    }
    return t({ message: "Every eligible member weighs one. This table is kept, and it takes effect the day the village moves to custom.", context: "voting weights, what the live mode means: one person, one vote" });
  };
  const auth = useMemo(() => ({ Authorization: `Bearer ${password}` }), [password]);
  const [data, setData] = useState<WeightsPayload | null>(null);
  const [history, setHistory] = useState<ChangeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [moduleOff, setModuleOff] = useState(false);

  // Per member: the typed number, and the reason it changed. Both keyed by
  // user id so a half-written row survives a reload of the other rows.
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);

  // The bulk pass: one weight, one reason, one row in the trail per member.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkWeight, setBulkWeight] = useState("");
  const [bulkReason, setBulkReason] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [w, h] = await Promise.all([
        fetch("/api/admin/governance/weights", { headers: auth }),
        fetch("/api/admin/governance/weights/history", { headers: auth }),
      ]);
      if (w.status === 404) {
        setModuleOff(true);
        setData(null);
        return;
      }
      setModuleOff(false);
      setData(w.ok ? await w.json() : null);
      setHistory(h.ok ? await h.json() : []);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [auth]);
  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = useCallback(
    (userId: string): string => {
      const m = (data?.members ?? []).find((x) => x.id === userId);
      if (m) return m.name;
      // The actor on a bulk pass run from the runbook is the literal string
      // "admin", and a member who has left keeps their row in the trail.
      return userId === "admin" ? t({ message: "A steward", context: "voting weights, the record: who made a change run from the runbook" }) : t({ message: "Someone no longer here", context: "voting weights, the record: who made a change when that member has left" });
    },
    [data, t],
  );

  const saveOne = async (m: WeightMember) => {
    const weight = Number(draft[m.id]);
    const note = (reason[m.id] ?? "").trim();
    setSaving(m.id);
    try {
      const res = await fetch(`/api/admin/governance/weights/${encodeURIComponent(m.id)}`, {
        method: "PUT",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ weight, note }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body?.message ?? body?.error ?? t({ message: "That weight did not save", context: "voting weights, toast: a weight was refused with no reason given" }));
        return;
      }
      const who = m.name;
      const weightNow = weightText(weight);
      toast.success(t({ message: `${who} now weighs ${weightNow}`, context: "voting weights, toast: one member's weight was saved" }));
      setDraft((d) => {
        const next = { ...d };
        delete next[m.id];
        return next;
      });
      setReason((r) => {
        const next = { ...r };
        delete next[m.id];
        return next;
      });
      await load();
    } finally {
      setSaving(null);
    }
  };

  const saveBulk = async () => {
    const weight = Number(bulkWeight);
    // Array.from, because the tsconfig target here predates spreading a Set.
    const changes = Array.from(picked).map((userId) => ({ userId, weight }));
    setBulkSaving(true);
    try {
      const res = await fetch("/api/admin/governance/weights/bulk", {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ changes, note: bulkReason.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(body?.message ?? body?.error ?? t({ message: "That pass did not save", context: "voting weights, toast: a bulk pass was refused with no reason given" }));
        return;
      }
      const howMany = changes.length;
      const weightNow = weightText(weight);
      toast.success(t({ message: `${howMany} member(s) now weigh ${weightNow}`, context: "voting weights, toast: a bulk pass was saved" }));
      setPicked(new Set());
      setBulkWeight("");
      setBulkReason("");
      await load();
    } finally {
      setBulkSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12">
        <BreathingLoader label={t({ message: "Reading the allocation table", context: "VotingWeightsPanel, label" })} showLabel />
      </div>
    );
  }

  if (moduleOff) {
    return (
      <div>
        <h2 className="text-xl font-bold text-foreground"><Trans context="VotingWeightsPanel, h2">Voting Weights</Trans></h2>
        <p className="text-sm text-muted-foreground mt-1">
          <Trans context="VotingWeightsPanel, p">Governance is off in this village, so there is nothing to allocate. Turn it on in Module Library and this
          table comes back with whatever it held.
        </Trans></p>
      </div>
    );
  }

  if (!data) {
    return (
      <div>
        <h2 className="text-xl font-bold text-foreground"><Trans context="VotingWeightsPanel, h2">Voting Weights</Trans></h2>
        <p className="text-sm text-muted-foreground mt-1"><Trans context="VotingWeightsPanel, p">The allocation table could not be read. Reload and try again.</Trans></p>
      </div>
    );
  }

  /*
   * SORTED BY NAME, and this is not a nicety. An admin works down this table
   * row by row, and the read after a save has to put every row back where the
   * read before it did. A table that reshuffles after a save is one where the
   * next click lands on the wrong person.
   *
   * The route sorts too, through this same comparator. Sorting again here is
   * deliberate: it costs nothing on a village-sized list, and it means the
   * table holds its order even if a future payload arrives unsorted. The
   * comparator lives in `shared/memberOrder.ts` so that every admin surface
   * showing members agrees on one order, and the reasoning is written out
   * there in full.
   */
  const members = sortMembersByName(data.members);
  const total = members.reduce((s, m) => s + m.weight, 0);
  const totalText = weightText(total);
  const noWeight = data.membersWithNoWeight;
  const everyone = members.length;
  const pickedCount = picked.size;
  const allPicked = picked.size > 0 && picked.size === members.length;
  const bulkNumber = Number(bulkWeight);
  const bulkReady =
    picked.size > 0 &&
    bulkWeight.trim() !== "" &&
    Number.isFinite(bulkNumber) &&
    bulkNumber >= 0 &&
    bulkReason.trim().length > 0 &&
    !bulkSaving;

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground"><Trans context="VotingWeightsPanel, h2">Voting Weights</Trans></h2>
        <p className="text-sm text-muted-foreground mt-1">
          <Trans context="VotingWeightsPanel, p">What one member's vote counts for on a village ballot. Every change here carries a reason, and every change
          lands on a permanent record any member can read.
        </Trans></p>
      </div>

      {/* WHICH MODE IS LIVE, and where the dial that picks it lives. The mode
          is a founder-ring game variable, so this points at the one place it
          is set instead of offering a second place to set it. That place is
          the Governance module's card now (Rye, 2026-09-15): a dial a module
          owns is set up on that module's card, and `governance.weight_mode` is
          owned by Governance, with Exchange reading it too. */}
      <div className="bg-card border border-border rounded-xl p-5 mb-4">
        <h3 className="flex items-center gap-2 font-semibold text-foreground">
          <Scale className="w-4 h-4 text-notice" aria-hidden="true" />
          <InfoTip tip={t({ message: "How voting weight is assigned is one setting for the whole village. Equal gives everyone the same vote, token reads a balance, custom uses the table below.", context: "voting weights, tooltip on the name of the live mode" })}>
            {i18n._(MODE_LABEL[data.mode])}
          </InfoTip>
        </h3>
        <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">{modeLine(data.mode, data.token)}</p>
        {data.capLine && <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">{data.capLine}</p>}
        <a
          href="/modules/governance"
          className="mt-2 inline-flex items-center min-h-[44px] text-sm font-semibold text-notice hover:underline focus:outline-none focus:ring-2 focus:ring-ring rounded-lg"
        >
          <Trans context="VotingWeightsPanel, a">Change how weight is assigned
        </Trans></a>
      </div>

      {/* THE STANDING COUNT. Plain information about the current allocation.
          It never blocks a save and it takes no position on whether a village
          should spread weight wide or narrow, which is the village's call. */}
      <div className="bg-card border border-border rounded-xl p-5 mb-4">
        <p className="text-sm text-foreground font-medium">
          <Plural
            context="VotingWeightsPanel, how many members hold no weight, out of everyone"
            value={noWeight}
            one={`# member of ${everyone} holds no weight.`}
            other={`# members of ${everyone} hold no weight.`}
          />
        </p>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          <Trans context="voting weights, the standing count: the whole village's weight added up">The allocated weight across the village adds up to {totalText}.</Trans>
          {data.mode === "custom" && total === 0 && (
            <>
              {" "}
              <Trans context="voting weights, the standing count: a warning when custom is live and the total is zero">A ballot refuses to open while the electorate's total weight is zero. Allocate weight before opening a
              ballot.</Trans>
            </>
          )}
        </p>
      </div>

      {/* THE FREEZE. A mechanical fact an admin plans around: `ballot_electorate`
          is written when a ballot opens and nothing rewrites it, so a change
          made today reaches the next vote and never the one in flight. */}
      <div className="bg-card border border-border rounded-xl p-5 mb-6">
        <p className="text-sm text-muted-foreground leading-relaxed">
          <Trans context="VotingWeightsPanel, p">A ballot copies who may vote and how much each of them weighs at the moment it opens, and keeps that copy for
          its whole life. Anything you change here applies to the next vote. A vote already running keeps the weights it
          started with.
        </Trans></p>
      </div>

      {/* THE BULK PASS. One weight and one reason across everybody picked, and
          the route writes one trail row per member, so the record stays
          per-person even when the act was a sweep. */}
      <div className="bg-card border border-border rounded-xl p-5 mb-6">
        <h3 className="font-semibold text-foreground"><Trans context="VotingWeightsPanel, h3">Set several at once</Trans></h3>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          <Trans context="VotingWeightsPanel, p">Tick the members below, then give one weight and one reason for the whole pass. Each member still gets their
          own line on the record.
        </Trans></p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="w-full text-xs text-muted-foreground sm:w-auto">
            <Trans context="voting weights, bulk pass: label of the one weight">Weight for everyone picked</Trans>
            <input
              type="number"
              min={0}
              step="any"
              value={bulkWeight}
              onChange={(e) => setBulkWeight(e.target.value)}
              className={`${inputCls} mt-1 block sm:w-36`}
            />
          </label>
          <label className="w-full text-xs text-muted-foreground sm:w-auto sm:min-w-[220px] sm:flex-1">
            <Trans context="voting weights, bulk pass: label of the one reason">Why the whole pass</Trans>
            <input
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              maxLength={500}
              placeholder={t({ message: "Founding members carry two, everyone else one", context: "VotingWeightsPanel, placeholder" })}
              className={`${inputCls} mt-1 block`}
            />
          </label>
          <button
            type="button"
            disabled={!bulkReady}
            onClick={() => void saveBulk()}
            className={BTN_PRIMARY}
          >
            {bulkSaving ? t({ message: "Saving...", context: "voting weights, button while it saves" }) : t({ message: `Set ${pickedCount} member(s)`, context: "voting weights, bulk pass: the button that sets the picked members' weight" })}
          </button>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          {picked.size === 0
            ? t({ message: "Nobody is picked yet.", context: "voting weights, bulk pass: nobody is ticked yet" })
            : bulkReason.trim()
              ? t({ message: `${pickedCount} picked.`, context: "voting weights, bulk pass: how many are ticked" })
              : t({ message: `${pickedCount} picked. The reason is what makes this saveable.`, context: "voting weights, bulk pass: how many are ticked, and the reason is still missing" })}
        </p>
      </div>

      {/* THE TABLE. A row is a member, their weight now, and the number you
          are proposing. The reason opens as soon as those two differ. */}
      <div className="bg-card border border-border rounded-xl p-5 mb-6">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
          <h3 className="font-semibold text-foreground"><Trans context="VotingWeightsPanel, h3">Every member</Trans></h3>
          <button
            type="button"
            onClick={() => setPicked(allPicked ? new Set() : new Set(members.map((m) => m.id)))}
            className={BTN_SECONDARY}
          >
            {allPicked ? t({ message: "Clear the ticks", context: "voting weights, button that unticks every member" }) : t({ message: "Tick everyone", context: "voting weights, button that ticks every member" })}
          </button>
        </div>

        {members.length === 0 && (
          <p className="text-sm text-muted-foreground">
            <Trans context="VotingWeightsPanel, p">No members hold an account here yet. Weights become allocatable as people join.
          </Trans></p>
        )}

        <div className="space-y-2">
          {members.map((m) => {
            const typed = draft[m.id];
            const proposed = typed === undefined ? weightText(m.weight) : typed;
            const asNumber = Number(proposed);
            const changed = proposed.trim() !== "" && Number.isFinite(asNumber) && asNumber !== m.weight;
            const negative = proposed.trim() !== "" && Number.isFinite(asNumber) && asNumber < 0;
            const note = (reason[m.id] ?? "").trim();
            const ready = changed && !negative && note.length > 0 && saving !== m.id;
            const who = m.name;
            const weightWas = weightText(m.weight);
            const weightWillBe = weightText(asNumber);
            return (
              <div key={m.id} className="border border-border rounded-lg p-3">
                {/*
                  A GRID, so the four columns line up down the page. Flexed,
                  every row sized itself to its own name and the numbers walked
                  sideways, which is what makes a table of numbers unreadable.
                  It stacks under `sm`, where four columns is one column.
                */}
                <div className="grid gap-3 items-end sm:grid-cols-[minmax(0,1fr)_100px_140px_auto]">
                  <label className="flex items-center gap-2 text-sm text-muted-foreground min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={picked.has(m.id)}
                      aria-label={t({ message: `Include ${who} in the bulk pass`, context: "voting weights, aria-label of a member's tick box" })}
                      onChange={(e) =>
                        setPicked((p) => {
                          const next = new Set(p);
                          if (e.target.checked) next.add(m.id);
                          else next.delete(m.id);
                          return next;
                        })
                      }
                      className="size-5 shrink-0 accent-notice focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                    <span className="font-medium text-foreground">{m.name}</span>
                  </label>

                  <p className="text-xs text-muted-foreground pb-2">
                    <Trans context="voting weights, table: column label for a member's weight today">Weight now</Trans>
                    <br />
                    <span className="text-sm font-medium text-foreground tabular-nums">{weightText(m.weight)}</span>
                    {m.weight === 0 && <span className="text-muted-foreground"> <Trans context="VotingWeightsPanel, span">(none)</Trans></span>}
                  </p>

                  <label className="text-xs text-muted-foreground">
                    <Trans context="voting weights, table: label of the box for a member's new weight">New weight</Trans>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={proposed}
                      aria-label={t({ message: `New weight for ${who}`, context: "voting weights, aria-label of the box for a member's new weight" })}
                      onChange={(e) => setDraft({ ...draft, [m.id]: e.target.value })}
                      className={`${inputCls} mt-1 block`}
                    />
                  </label>

                  <button
                    type="button"
                    disabled={!ready}
                    aria-label={t({ message: `Save the new weight for ${who}`, context: "voting weights, aria-label of a member's save button" })}
                    onClick={() => void saveOne(m)}
                    className={`${BTN_SECONDARY} justify-self-start`}
                  >
                    {saving === m.id ? t({ message: "Saving...", context: "voting weights, button while it saves" }) : t({ message: "Save", context: "voting weights, table: a member's save button" })}
                  </button>
                </div>

                {/*
                  THE REASON, opened by the change itself. The route refuses a
                  noteless change, and meeting that as part of typing the
                  number is the difference between a rule and an error message.
                */}
                {changed && (
                  <label className="text-xs text-muted-foreground block mt-2">
                    <Trans context="voting weights, table: label of the reason box a change opens">Why {who} moves from {weightWas} to {weightWillBe}</Trans>
                    {/*
                      An explicit aria-label, because a wrapping <label> takes
                      its accessible name from EVERY string inside it: without
                      this the field announced as the question plus the hint
                      under it, one long sentence, every time focus landed.
                      The hint stays, as a description.
                    */}
                    <input
                      value={reason[m.id] ?? ""}
                      maxLength={500}
                      autoFocus
                      aria-label={t({ message: `Why ${who} moves from ${weightWas} to ${weightWillBe}`, context: "voting weights, aria-label of the reason box a change opens" })}
                      aria-describedby={`${m.id}-reason-hint`}
                      placeholder={t({ message: "Elected to the finance role this season", context: "VotingWeightsPanel, placeholder" })}
                      onChange={(e) => setReason({ ...reason, [m.id]: e.target.value })}
                      className={`${inputCls} mt-1 block`}
                    />
                    <span id={`${m.id}-reason-hint`} className="block text-xs text-muted-foreground mt-0.5">
                      <Trans context="VotingWeightsPanel, span">{m.name} reads this sentence on their own page, with your name beside it.
                    </Trans></span>
                  </label>
                )}
                {negative && (
                  <p className="text-xs text-muted-foreground mt-2"><Trans context="VotingWeightsPanel, p">A weight is zero or a positive number.</Trans></p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* THE RECORD. Append-only, and the same rows every member can read at
          /decisions. Saying that here keeps the two surfaces honest with each
          other. */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h3 className="flex items-center gap-2 font-semibold text-foreground">
          <Trans context="VotingWeightsPanel, h3"><History className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          Every change ever made
        </Trans></h3>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          <Trans context="VotingWeightsPanel, p">Append-only. Nothing here can be edited or removed, by anyone, and every signed-in member reads the same list
          on the decisions page.
        </Trans></p>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground mt-3"><Trans context="VotingWeightsPanel, p">Nobody's weight has been changed yet.</Trans></p>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {history.map((h) => {
              const oldWeightText = h.oldWeight === null ? "" : weightText(h.oldWeight);
              const newWeightText = weightText(h.newWeight);
              return (
              <li key={h.id} className="text-sm border-b border-gray-50 pb-2.5 last:border-0 last:pb-0">
                <span className="font-medium text-foreground">{nameOf(h.userId)}</span>
                <span className="text-muted-foreground tabular-nums">
                  {" "}{h.oldWeight === null
                    ? t({ message: `set to ${newWeightText}`, context: "voting weights history, a weight set for the first time" })
                    : t({ message: `${oldWeightText} to ${newWeightText}`, context: "voting weights history, a weight changed from one value to another" })}
                </span>
                <span className="text-muted-foreground">
                  <Trans context="VotingWeightsPanel, span">{" by "}
                  {nameOf(h.actorUserId)} on {new Date(h.at).toLocaleDateString()}</Trans>
                </span>
                <p className="text-muted-foreground leading-relaxed">{h.note}</p>
              </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
