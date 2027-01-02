/**
 * A CONFIRMED CO-FOUNDER LEAVES (K63, K65), in the room's Confirmations: the people confirmed, and on each the press that
 * records their last day.
 *
 * The room works nothing out. The server's dry run (`showLeaving`) answers what the press will do for the day chosen: what
 * was due and nobody confirmed, the part of the running role period they worked and whether it issues now, the lot that comes
 * free, the role they still hold, who gets a letter. The press sends back that answer's mark, and the server does exactly what was
 * shown or refuses, and then the room reads it again. Once recorded, the step folds to one line.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { KitAct } from "@/components/kit/KitAct";
import type { KitSlipProps, SlipRecord } from "@/components/kit/KitSlip";
import { KitTextBox } from "@/components/kit/textBox";
import { BTN_SECONDARY, CARD, FIELD, HINT, LABEL, LINK_DOOR, TICK } from "@/components/journey/look";
import type { Offer } from "@shared/crowdpool/model";
import type { OpenItem } from "@shared/crowdpool/leaving";
import { isTestCampaign } from "@shared/crowdpool/checks";
import { CROWDPOOL_ROUTES, getJson, isOfferWithLog, markOf, recordLeaving, showLeaving, type LeavingShown, type Pressed } from "./CrowdpoolApi";
import type { PartProps } from "./CrowdpoolRoom";
import { namesOf } from "./CrowdpoolBoard";
import { SaidLine, type Said } from "./CrowdpoolSetup";
import { Labelled } from "./CrowdpoolLabelled";

const standing = (o: Offer): boolean => o.state === "confirmed" || o.state === "delivering";

export function ConfirmedPeople(props: PartProps) {
  const { board, fig, w } = props;
  const { t } = useLingui();
  const [open, setOpen] = useState<string | null>(null);
  // For this visit a person stays where the steward found them, so what the press wrote stays with their name.
  const found = useRef(new Set<string>()).current;
  board.offers.filter(standing).forEach((o) => found.add(o.id));
  const people = board.offers.filter((o) => found.has(o.id));
  if (people.length === 0) return null;
  return (
    <div className={`${CARD} space-y-3`} data-crowdpool-confirmed={people.length}>
      <h4 className="font-semibold text-foreground">{t({ message: "Confirmed co-founders", context: "the Store, Crowdpool: a group" })}</h4>
      <ul className="space-y-3">
        {people.map((o) => {
          const left = fig.facts.get(o.id)?.left;
          return (
            <li key={o.id} className="space-y-3" data-crowdpool-confirmed-offer={o.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-foreground">
                  {namesOf(board, o.id, w)} · {left ? t({ message: `Left. Their last day: ${w.day(left.lastDay)}`, context: "the Store, Crowdpool: a co-founder who left, with their last day (K63)" }) : w.state[o.state]}
                </span>
                {standing(o) ? (
                  <button type="button" className={BTN_SECONDARY} aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)} data-crowdpool-leaving-open={o.id}>
                    {t({ message: "They are leaving", context: "the Store, Crowdpool: opens the record of a confirmed co-founder leaving (K63)" })}
                  </button>
                ) : null}
              </div>
              {open === o.id && standing(o) ? <LeavingBox {...props} offer={o} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LeavingBox({ token, board, fig, w, reload, offer }: PartProps & { offer: Offer }) {
  const { t } = useLingui();
  const [day, setDay] = useState(board.today);
  const [shown, setShown] = useState<LeavingShown | null>(null);
  const [notDone, setNotDone] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [said, setSaid] = useState<Said>(null);
  // Counts the reads asked for, so one is asked again when the server found something moved since the last.
  const [asked, setAsked] = useState(0);
  const basedOn = markOf(board, offer.id);
  const facts = fig.facts.get(offer.id);
  const you = board.you.id;
  const own = you !== null && (facts?.userIds ?? []).includes(you);
  const dayOk = /^\d{4}-\d{2}-\d{2}$/.test(day);

  const refusalOf = (r: Extract<Pressed<unknown>, { ok: false }>): string => {
    const { earliest, latest } = r.extra as { earliest?: unknown; latest?: unknown };
    return r.code === "LEAVING_DAY_OUT_OF_RANGE" && typeof earliest === "string" && typeof latest === "string"
      ? t({ message: `Choose a day from ${w.day(earliest)} to ${w.day(latest)}. It is never before they confirmed, before a role period already confirmed ends, or after today.`, context: "the Store, Crowdpool: the last day is outside the days that may be given (K63)" })
      : w.pressRefused(r.code, r.message);
  };

  useEffect(() => {
    if (own || !dayOk || !basedOn) return;
    let live = true;
    setShown(null);
    void showLeaving(token, offer.id, day, basedOn).then((r) => {
      if (!live) return;
      if (r.ok) return setShown(r.body);
      setSaid({ text: refusalOf(r), alert: true });
      // K55 point 3: the offer changed since this page showed it: it is read again.
      if (r.code === "OFFER_CHANGED") reload();
    });
    return () => {
      live = false;
    };
    // The words and the reload are this render's; what is asked is the day, on the offer as the page shows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, offer.id, day, basedOn, own, dayOk, asked]);

  if (own) return <p className="text-sm text-foreground" data-crowdpool-own-offer={offer.id}>{w.pressRefused("OWN_OFFER", null)}</p>;

  const names = namesOf(board, offer.id, w);
  const plan = shown?.plan ?? null;
  /** A part by its role's name or the thing it is, and whose it is on an offer that names several people. */
  const labelOf = (partId: string): string => {
    const p = offer.parts.find((x) => x.id === partId);
    const what = !p || p.kind === "role" ? (p && board.roleNames?.[p.roleId]) ?? w.part.role : p.kind === "cash" ? w.part.cash : p.unit.trim() || w.part[p.kind];
    const whose = offer.holders.length > 1 && p?.holderRef ? facts?.people.find((x) => x.ref === p.holderRef)?.name : null;
    return whose ? `${what} (${whose})` : what;
  };
  const unnamed = plan?.open.filter((p) => !notDone.includes(p.deliveryId)).length ?? 0;
  const lastDay = w.day(plan?.lastDay ?? day);
  const confirmWords = t({ message: `Record that ${names} left on ${lastDay}. It cannot be undone here.`, context: "the Store, Crowdpool: recording a leaving, the second confirmation (K63)" });

  /** K65: what really happens to the part worked, as the server read it now: issued with this press, or owed and why. */
  const moves = (s: LeavingShown): string => {
    const sum = (rows: typeof s.plan.running) => rows.reduce((n, p) => n + p.countedMinor, 0);
    const waiting = s.plan.running.filter((p) => p.waits.length > 0);
    const [now, owed] = [sum(s.plan.running) - sum(waiting), sum(waiting)];
    if (now + owed === 0) return t({ message: "No village equity moves with this press.", context: "the Store, Crowdpool: a leaving that counts nothing (K63)" });
    if (isTestCampaign(board.settings)) return t({ message: "This is a test campaign, so nothing is issued.", context: "the Store, Crowdpool: a leaving in a test campaign (K63)" });
    const why = Array.from(new Set(waiting.flatMap((p) => p.waits))).map((h) => `${w.holdOf(h)}.`).join(" ");
    return [
      now > 0 ? t({ message: `${w.money(now)} is confirmed as delivered, and the village equity it earns is issued now, at the village's rate.`, context: "the Store, Crowdpool: what a leaving issues (K65)" }) : "",
      owed > 0 ? t({ message: `${w.money(owed)} is confirmed as delivered. Its village equity is not issued now and stays owed. ${why}`, context: "the Store, Crowdpool: a leaving whose part stays owed, and why (K65)" }) : "",
    ].filter(Boolean).join(" ");
  };

  const slip = (s: LeavingShown): KitSlipProps => {
    const readers = s.told.filter((p) => p.email);
    return {
      title: t({ message: `${names}: leaving, last day ${lastDay}`, context: "the Store, Crowdpool: the slip's heading, a co-founder leaving (K63)" }),
      moves: { none: moves(s) },
      told: readers.length > 0
        ? {
            people: readers.map((p) => ({ name: p.name ?? p.email! })),
            notice: {
              title: t({ message: `Your leaving is recorded: ${board.campaign.title}`, context: "the Store, Crowdpool: the letter's subject, a co-founder leaving (K63)" }),
              // K65: what the letter says, line by line as it is written.
              body: [
                t({ message: "Their last day, your reason, and what was counted of the period they were in.", context: "the Store, Crowdpool: what the letter says, a co-founder leaving (K65)" }),
                s.plan.open.length > 0 ? t({ message: "Each one you marked as not done, or with no arrival recorded.", context: "the Store, Crowdpool: what the letter says, what was not done (K66)" }) : "",
                s.plan.payments.length > 0 ? t({ message: "That a payment or a thing already recorded goes on, and may still need their yes.", context: "the Store, Crowdpool: what the letter says, a payment that goes on (K65)" }) : "",
                t({ message: "That what they delivered before keeps what it earned.", context: "the Store, Crowdpool: what the letter says, what stays (K65)" }),
                readers.length > 1 ? t({ message: "Somebody named on the offer reads about their own part alone, without your reason.", context: "the Store, Crowdpool: what a named person's letter says (K65)" }) : "",
              ].filter(Boolean).join(" "),
            },
            count: t({ message: plural(readers.length, { one: "# letter, by email.", other: "# letters, by email." }), context: "the Store, Crowdpool: how many letters a leaving sends (K65)" }),
          }
        : { nobody: true },
      undo: { kind: "no", confirm: confirmWords },
      power: { power: t({ message: "As holder of the power to run the crowdpool", context: "the Store, Crowdpool: the power a press uses" }) },
      actLabel: t({ message: `Record that ${names} left on ${lastDay}`, context: "the Store, Crowdpool: the slip's press, a co-founder leaving (K63)" }),
      onAct: async () => {
        const r = await recordLeaving(token, offer.id, { lastDay: s.plan.lastDay, reason: reason.trim(), notDone, shown: s.shown, basedOn });
        if (r.ok) return { ok: true };
        const words = refusalOf(r);
        if (r.code === "OFFER_CHANGED") {
          // Shown again as it stands now; the day, the marks and the reason stay as they were given.
          setSaid({ text: words, alert: true });
          setAsked((n) => n + 1);
          reload();
        }
        return { ok: false, said: words };
      },
      readBack: async (): Promise<SlipRecord> => {
        const g = await getJson(CROWDPOOL_ROUTES.offer(offer.id), token, isOfferWithLog);
        reload();
        const left = g.phase === "ready" ? g.body.left : null;
        if (!left) throw new Error("the leaving did not show yet");
        return { rows: [{ label: t({ message: `Left. Their last day: ${w.day(left.lastDay)}`, context: "the Store, Crowdpool: a co-founder who left, with their last day (K63)" }) }] };
      },
    };
  };

  const tick = (p: OpenItem) => (
    <label key={p.deliveryId} className="flex items-start gap-3 text-sm text-foreground">
      <input
        type="checkbox"
        className={TICK}
        checked={notDone.includes(p.deliveryId)}
        onChange={(e) => setNotDone(e.target.checked ? [...notDone, p.deliveryId] : notDone.filter((id) => id !== p.deliveryId))}
        data-crowdpool-leaving-not-done={p.deliveryId}
      />
      <span>
        {p.kind === "role"
          ? t({ message: `Not done: ${labelOf(p.partId)}, due ${w.day(p.dueOn)}, ${w.money(p.valueMinor)}`, context: "the Store, Crowdpool: tick an ended role period as not done (K63)" })
          : t({ message: `No arrival recorded: ${labelOf(p.partId)}, due ${w.day(p.dueOn)}, ${w.money(p.valueMinor)}`, context: "the Store, Crowdpool: tick a payment or a thing with no arrival recorded (K66)" })}
        {p.saidDelivered ? <span className={`${HINT} block`}>{t({ message: "They say it was delivered.", context: "the Store, Crowdpool: an ended role period its person says is delivered (K63)" })}</span> : null}
        {/* K66: a payment recorded once, whose record money in ended: why it is asked about. */}
        {p.ended ? <span className={`${HINT} block`} data-crowdpool-leaving-ended={p.ended}>{w.holdOf(p.ended)}.</span> : null}
      </span>
    </label>
  );

  return (
    <div className="space-y-4 border-t border-border pt-3" data-crowdpool-leaving={offer.id}>
      <div className="max-w-xs">
        <Labelled label={t({ message: "Their last day", context: "the Store, Crowdpool: the day a co-founder leaves (K63)" })}>
          <input
            type="date"
            className={`${FIELD} mt-1 block`}
            value={day}
            max={board.today}
            onChange={(e) => {
              setSaid(null);
              setDay(e.target.value);
            }}
            data-crowdpool-leaving-day=""
          />
        </Labelled>
      </div>
      <SaidLine said={said} />
      {plan && shown ? (
        <>
          {plan.open.length > 0 ? (
            <fieldset className="space-y-2" data-crowdpool-leaving-open-periods={plan.open.length}>
              <legend className={LABEL}>{t({ message: "Not confirmed: answer each one first", context: "the Store, Crowdpool: what to answer before a leaving is recorded (K66)" })}</legend>
              <p className={HINT}>{t({ message: "Confirm each one in Deliveries first, or tick it here if it was not done, or if no arrival of it is recorded. One ticked here counts nothing.", context: "the Store, Crowdpool: under what to answer before a leaving is recorded (K66)" })}</p>
              {plan.open.map(tick)}
            </fieldset>
          ) : null}
          <ul className="space-y-1 text-sm text-foreground" data-crowdpool-leaving-plan={plan.rule}>
            {plan.running.map((p) => {
              const role = labelOf(p.partId);
              const from = w.day(p.startOn);
              const to = w.day(p.dueOn);
              return (
                <li key={p.deliveryId} data-crowdpool-leaving-running={p.deliveryId} data-counted={p.countedMinor}>
                  {p.paused
                    ? t({ message: `${role}: the period from ${from} to ${to} is paused, so no days in it count. If that is wrong, resume it in Deliveries first.`, context: "the Store, Crowdpool: a leaving, a paused period (K63)" })
                    : p.daysWorked === 0
                      ? t({ message: `${role}: no day of the period from ${from} to ${to} was worked.`, context: "the Store, Crowdpool: a leaving on the day a period began (K63)" })
                      : plan.rule === "kept"
                        ? t({ message: `${role}: ${p.daysWorked} of ${p.daysInPeriod} days worked in the period from ${from} to ${to}. That part counts: ${w.money(p.countedMinor)}.`, context: "the Store, Crowdpool: a leaving, the part worked is kept (K63)" })
                        : t({ message: `${role}: ${p.daysWorked} of ${p.daysInPeriod} days worked in the period from ${from} to ${to}, worth ${w.money(p.partMinor)}. This campaign does not count an unfinished period, so none of it counts.`, context: "the Store, Crowdpool: a leaving, the part worked is lost (K63)" })}
                  {!p.paused && p.workedFrom > p.startOn ? ` ${t({ message: `The work began on ${w.day(p.workedFrom)}, so the days count from there.`, context: "the Store, Crowdpool: a leaving, a role that began after its period did (K65)" })}` : null}
                </li>
              );
            })}
            {plan.running.length === 0 ? <li>{t({ message: "No role period is running on that day.", context: "the Store, Crowdpool: a leaving with no period running (K63)" })}</li> : null}
            {plan.lot ? <li data-crowdpool-leaving-lot={plan.lot.id}>{t({ message: `${plan.lot.label} comes free for somebody else.`, context: "the Store, Crowdpool: a leaving frees a lot (K63)" })}</li> : null}
            {plan.payments.map((p) => (
              <li key={p.deliveryId} data-crowdpool-leaving-payment={p.deliveryId}>
                {t({ message: `${labelOf(p.partId)}, ${w.money(p.valueMinor)}: recorded before, so it goes on as it would have.`, context: "the Store, Crowdpool: a leaving, a payment or thing already recorded in money in (K63)" })}
              </li>
            ))}
            {plan.seats.length > 0 ? (
              <li data-crowdpool-leaving-seats={plan.seats.join(" ")}>
                {t({ message: `Still holding their role: ${w.listOf(plan.seats.map(labelOf))}. This press does not take them off it, and a role taken through the crowdpool pays nothing of its own. Press Unseat on the role, in the org chart.`, context: "the Store, Crowdpool: a leaving does not take the person off their role (K65)" })}{" "}
                <a href="/admin?tab=org-chart" className={LINK_DOOR}>{t({ message: "Open the org chart", context: "the Store, Crowdpool: the door to where a person is taken off a role (K65)" })}</a>
              </li>
            ) : null}
            <li>{t({ message: "What was confirmed before stays counted. Everything else still to come ends, payments and things too.", context: "the Store, Crowdpool: a leaving, what stays and what ends (K63)" })}</li>
          </ul>
          <label className="block space-y-1">
            <span className={LABEL}>{t({ message: "Your reason, which the person reads (needed)", context: "the Store, Crowdpool: the reason box" })}</span>
            <KitTextBox className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={600} data-crowdpool-leaving-reason="" />
          </label>
          {unnamed > 0 || reason.trim() === "" ? (
            <p className={HINT} data-crowdpool-leaving-needs="">
              {unnamed > 0
                ? t({ message: "Answer each one above first.", context: "the Store, Crowdpool: a leaving waits for what is not confirmed (K65)" })
                : t({ message: "A reason is needed to record that somebody is leaving.", context: "the Store, Crowdpool: a leaving waits for its reason (K63)" })}
            </p>
          ) : (
            <KitAct kind="moves-value" does={t({ message: "Records their last day, counts what is said above, and ends their offer.", context: "the Store, Crowdpool: what recording a leaving does (K63)" })} slip={slip(shown)} />
          )}
        </>
      ) : null}
    </div>
  );
}
