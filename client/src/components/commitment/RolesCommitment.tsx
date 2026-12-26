/**
 * HOW MUCH YOU GIVE, ON THE "YOUR ROLES" CARD (Rye, 14 Nov 2026).
 *
 *   "attached to this should be the commitment percentage slider 1. across
 *   all roles (50% across all) 2. a way to then further decide (of that 50%
 *   of my total time what % of my time would go to each of my roles - this is
 *   optional and will affect pay if roles are paid differently, in my case
 *   they're all folded into 1 pay, but other roles may be different)."
 *
 *   "This should connect more with roles/compensation and not be front and
 *   center on the profile."
 *
 * So the old "How much can you give right now?" card left Today and lives
 * here, beside the roles it is about. ONE SOURCE OF TRUTH: the same word in
 * `member_commitments` (useMyCommitment), with the split carried on that row.
 * Saving the total keeps the split; saving the split says the total again.
 *
 * THE SPLIT is shares OF THE TOTAL that add up to 100 ("of my 50%, 60% goes
 * to Hosting"), each also shown as a part of the whole person ("30% of you").
 * It is optional and starts closed. Whether it touches pay is read off how
 * the roles are paid (`rolePayFold`): one agreement for every role is one
 * pay, and the card says the split changes nothing; separate agreements are
 * where it is meant to matter.
 *
 * PAY (Rye, 14 Nov 2026, answer A): for roles paid apart, each role's pay
 * at End of Moon scales by its part here (`scaleBySplit`), and a Treasurer
 * confirms the scaled amounts before anything is paid. The member reads the
 * scaled pay per role on their moon invoice. The percent itself never
 * reaches pay (server/lib/commitmentBoundary.test.ts).
 *
 * NOTHING IS SHOWN AS SAID UNTIL IT IS SAID. A member who has not named a
 * number starts at what their agreements name, marked as the agreement's; with
 * no agreement to read, the card says that nothing has been said yet. It used
 * to stand at 50, the code's own fallback, an hour after somebody agreed 100.
 *
 * Private to the member. Nobody else sees it, and it never ranks anyone.
 */
import { useMemo, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontal, History } from "lucide-react";
import { Gourd } from "@/components/sacred/living";
import { useMyCommitment } from "@/lib/useMyCommitment";
import {
  COMMITMENT_PERIODS,
  agreedCommitment,
  evenSplit,
  rolePayFold,
  sharesOfYou,
  splitForRoles,
  type CommitmentPeriod,
  type RoleSplitShare,
} from "@shared/commitment";
import { civilDayWords } from "@shared/seasonPlans";
import { BTN_SECONDARY, FIELD, HINT, LABEL } from "@/components/journey/look";
import MicInput from "@/components/form/MicInput";

export interface CommitmentSeat {
  id: string;
  name: string;
  heldThrough?: string | null;
  /** What the agreement behind this role names (the server's `heldSeats`), and whether its term has run out. */
  agreedPct?: number | null;
  lapsed?: boolean;
}

const SUMMARY = "flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-semibold text-notice [&::-webkit-details-marker]:hidden";

/**
 * `mine` is the page's own read of the member's word, when the page already holds one (the profile's My
 * roles draws each role's part from it), so a save here moves those lines too and nothing reads it twice.
 */
export default function RolesCommitment({ seats, mine: given }: { seats: readonly CommitmentSeat[]; mine?: ReturnType<typeof useMyCommitment> }) {
  const { t, i18n } = useLingui();
  const own = useMyCommitment(!given);
  const mine = given ?? own;
  const [pct, setPct] = useState<number | null>(null);
  const [period, setPeriod] = useState<CommitmentPeriod | null>(null);
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState<RoleSplitShare[] | null>(null);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);

  const ids = useMemo(() => seats.map((s) => s.id), [seats]);
  const saved = useMemo(() => splitForRoles(mine.now?.split ?? null, ids), [mine.now, ids]);
  const fold = rolePayFold(seats);
  if (!mine.loaded) return null;

  const periodWords: Record<CommitmentPeriod, string> = {
    season: t({ message: "This season", context: "commitment field: the period a member's word covers" }),
    moon: t({ message: "This moon", context: "commitment field: the period a member's word covers" }),
    week: t({ message: "This week", context: "commitment field: the period a member's word covers" }),
  };
  const agreed = mine.pct === null ? agreedCommitment(seats) : null;
  // The slider has to stand somewhere: with nothing said and nothing agreed it rests in the middle, and says so.
  const total = pct ?? mine.pct ?? agreed ?? 50;
  const unsaid = pct === null && mine.pct === null && agreed === null;
  const fromAgreement = pct === null && agreed !== null;
  const unsaidWords = t({ message: "Not said yet", context: "commitment on the roles card: in place of the percent, before a first word" });
  const shownPeriod = period ?? mine.now?.period ?? "season";
  const split = draft ?? saved;
  const splitSum = split ? split.reduce((s, x) => s + x.share, 0) : 100;
  const splitWhole = splitSum === 100;
  const changed = pct !== null || period !== null || note.trim() !== "" || draft !== null;
  const nowPct = mine.now?.pct ?? 0;
  const nowFrom = mine.now?.fromDate ? civilDayWords(mine.now.fromDate, i18n.locale) : "";
  const earlier = mine.history.filter((h) => h.id !== mine.now?.id).slice(0, 4);
  const many = seats.length >= 2;
  // Each role's share and its part of the whole person, rounded together so the parts add up to the total.
  const shareFor = (id: string) => split?.find((x) => x.roleId === id)?.share ?? evenSplit(ids).find((x) => x.roleId === id)?.share ?? 0;
  const ofYouAll = sharesOfYou(total, ids.map((id) => ({ roleId: id, share: shareFor(id) })));

  const setShare = (roleId: string, share: number) => {
    const base = split ?? evenSplit(ids);
    const clean = Math.max(0, Math.min(100, Math.round(Number.isFinite(share) ? share : 0)));
    setDraft(base.map((s) => (s.roleId === roleId ? { ...s, share: clean } : s)));
  };

  const save = async () => {
    setBusy(true);
    const r = await mine.say({ pct: total, period: shownPeriod, note: note.trim() || null, ...(split && splitWhole ? { split } : {}) });
    setBusy(false);
    if (r.ok) {
      setPct(null);
      setPeriod(null);
      setNote("");
      setDraft(null);
      setSaid(t({ message: "Saved. The quests and roles now fit this.", context: "commitment field: after saving" }));
    } else setSaid(r.error);
  };

  const foldLine =
    fold === "together"
      ? t({ message: "Your roles share one pay, so there is nothing you need to split. Splitting your time is only for your own planning.", context: "commitment split: every role is paid through one agreement" })
      : fold === "apart"
        ? t({ message: "Your roles are paid on separate agreements, so each role's pay at End of Moon scales by its part here. You see the scaled pay on your moon invoice, and a Treasurer confirms it before anything is paid. With no split, or parts that do not make 100%, pay stays as each agreement says.", context: "commitment split: roles paid on separate agreements" })
        : t({ message: "No pay agreement covers these roles yet, so a split is only for your own planning.", context: "commitment split: no agreement covers the roles" });

  return (
    <div className="mt-5 rounded-xl border border-border/60 p-4" data-commitment-field="">
      <h3 id="my-commitment-title" className="flex items-center gap-2 font-display text-lg font-semibold text-card-foreground">
        <Gourd className="h-5 w-5 text-notice" aria-hidden="true" />
        {t({ message: "How much you give", context: "commitment on the roles card: heading" })}
      </h3>
      <p className={`mt-1 ${HINT}`}>
        {mine.now
          ? t({ message: `One percent for all your roles together. You said ${nowPct}% from ${nowFrom}. Only you see this.`, context: "commitment on the roles card: what holds now" })
          : t({ message: "One percent of yourself, for all your roles together. The quests and the roles you see will fit it. Only you see this.", context: "commitment on the roles card: before a first word" })}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex min-h-11 flex-1 items-center gap-3" htmlFor="my-commitment-pct">
          <input
            id="my-commitment-pct"
            aria-label={t({ message: "Percent you can give", context: "commitment field" })}
            type="range"
            min={5}
            max={100}
            step={5}
            value={total}
            onChange={(e) => setPct(Number(e.target.value))}
            className="h-11 w-full min-w-[10rem] accent-notice"
            aria-valuetext={unsaid ? unsaidWords : `${total}%`}
            aria-describedby={fromAgreement ? "my-commitment-from" : undefined}
          />
          {unsaid ? (
            <span className="text-right text-sm text-muted-foreground sm:shrink-0" aria-hidden="true" data-commitment-unsaid="">{unsaidWords}</span>
          ) : (
            <span className="w-14 text-right font-display text-xl font-bold text-foreground" aria-hidden="true">{total}%</span>
          )}
        </label>
        {fromAgreement ? (
          <p id="my-commitment-from" className={`-mt-2 basis-full ${HINT}`} data-commitment-from="agreement">
            {t({ message: "From your agreement", context: "commitment on the roles card: the percent is the one the member's role was agreed at, until they save their own" })}
          </p>
        ) : null}
        <select
          className={`${FIELD} min-h-11 w-auto`}
          value={shownPeriod}
          onChange={(e) => setPeriod(e.target.value as CommitmentPeriod)}
          aria-label={t({ message: "The time this covers", context: "commitment field" })}
        >
          {COMMITMENT_PERIODS.map((p) => (
            <option key={p} value={p}>{periodWords[p]}</option>
          ))}
        </select>
      </div>

      {many && (
        <details className="mt-3 rounded-lg border border-border/60 px-3" open={fold === "apart" || saved !== null || undefined} data-commitment-split="">
          <summary className={SUMMARY}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {t({ message: "Split your time across roles (optional)", context: "commitment split: the disclosure" })}
          </summary>
          <p className={`pb-2 ${HINT}`}>{foldLine}</p>
          <p className={`pb-3 ${HINT}`}>
            {unsaid
              ? t({ message: "Give each role a part of what you give. The parts add up to 100%.", context: "commitment split: how the parts work, before a first percent" })
              : t({ message: `Give each role a part of your ${total}%. The parts add up to 100%.`, context: "commitment split: how the parts work" })}
          </p>
          <ul className="space-y-3 pb-3">
            {seats.map((s) => {
              const share = shareFor(s.id);
              const ofYou = ofYouAll.get(s.id) ?? 0;
              const roleName = s.name;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <label htmlFor={`split-${s.id}`} className="min-w-0 flex-[1_1_14rem] text-sm font-semibold text-card-foreground">
                    {roleName}
                  </label>
                  <span className="flex items-center gap-1">
                    <input
                      id={`split-${s.id}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={100}
                      step={5}
                      value={share}
                      onChange={(e) => setShare(s.id, Number(e.target.value))}
                      className={`${FIELD} min-h-11 w-20 text-right`}
                    />
                    <span className="text-sm text-muted-foreground" aria-hidden="true">%</span>
                  </span>
                  <span className="w-24 text-sm text-muted-foreground">
                    {unsaid ? null : t({ message: `${ofYou}% of you`, context: "commitment split: a role's part of the whole person" })}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3 pb-3">
            <p role="status" className={`text-sm font-semibold ${splitWhole ? "text-muted-foreground" : "text-notice"}`}>
              {splitWhole
                ? t({ message: "The parts add up to 100%.", context: "commitment split: the parts are whole" })
                : t({ message: `The parts add up to ${splitSum}%. Make them 100% to save.`, context: "commitment split: the parts are not whole" })}
            </p>
            <button type="button" className="min-h-11 text-sm font-medium text-notice underline underline-offset-2" onClick={() => setDraft(evenSplit(ids))}>
              {t({ message: "Split evenly", context: "commitment split: button" })}
            </button>
          </div>
        </details>
      )}

      <details className="mt-3">
        <summary className={SUMMARY}>
          <History className="h-4 w-4" aria-hidden="true" />
          {t({ message: "A note, and what you said before", context: "commitment on the roles card: the note and history disclosure" })}
        </summary>
        <label className="block">
          <span className={LABEL}>{t({ message: "A note for yourself (optional)", context: "commitment field" })}</span>
          <MicInput className={`${FIELD} mt-1 min-h-11`} value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} />
        </label>
        {earlier.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
            {earlier.map((h) => {
              const was = h.pct;
              const from = civilDayWords(h.fromDate, i18n.locale);
              const span = periodWords[h.period].toLowerCase();
              return (
                <li key={h.id}>
                  {t({ message: `${was}% from ${from}, ${span}`, context: "commitment field: one earlier word" })}
                  {h.note ? `: ${h.note}` : ""}
                </li>
              );
            })}
          </ul>
        )}
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_SECONDARY} onClick={save} disabled={busy || unsaid || !splitWhole || (!changed && !!mine.now)} data-commitment-save="">
          {t({ message: "Save", context: "commitment field" })}
        </button>
        {said && <p role="status" className={HINT}>{said}</p>}
      </div>
    </div>
  );
}
