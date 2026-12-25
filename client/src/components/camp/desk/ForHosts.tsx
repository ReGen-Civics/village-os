/** What guests told only the hosts, added up for the kitchen, the tents and the cars, and the harvest to carry away. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { byTime, isAside, isComing, type CampPrivate, type DeskView } from "@shared/camp";
import { BTN_NOTICE, BTN_SECONDARY, CARD, H2, HINT, NOTE, TILE } from "@/components/journey/look";
import { copyText } from "@/lib/secretCopy";
import { campCall } from "../campApi";
import { longDay, shortWeekday } from "../campDates";

export default function ForHosts({ view }: { view: DeskView }) {
  const { t } = useLingui();
  const [rows, setRows] = useState<CampPrivate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const read = useCallback(() => {
    campCall<{ people: CampPrivate[] }>("GET", "/desk/private").then((r) => { setRows(r.people); setFailed(false); }, () => setFailed(true));
  }, []);
  useEffect(read, [read, view.rev]);
  if (failed) return <section className={CARD}><p className={NOTE}><Trans context="camp desk">The hosts' notes could not be read.</Trans></p><button type="button" className={`${BTN_SECONDARY} mt-3`} onClick={read}><Trans context="camp desk">Try again</Trans></button></section>;
  if (!rows) return null;
  const of = new Map(rows.map((r) => [r.id, r]));
  const coming = view.people.filter((p) => isComing(p) && !isAside(p)).map((p) => ({ p, d: of.get(p.id)! })).filter((x) => x.d);
  const mouths = (day: string) => coming.reduce((n, { p, d }) => n + (p.days.includes(day) ? p.seats + d.withCount : 0), 0);
  const names = (keep: (d: CampPrivate) => boolean, more: (d: CampPrivate) => string = () => "") => coming.filter((x) => keep(x.d)).map(({ p, d }) => { const extra = more(d); return extra ? `${p.name} (${extra})` : p.name; }).join(", ");
  const groups: [string, string][] = [
    [t({ message: "Need a tent from us", context: "camp desk" }), names((d) => d.sleeping === "our_tent")],
    [t({ message: "Bring their own tent", context: "camp desk" }), names((d) => d.sleeping === "own_tent")],
    [t({ message: "Sleep somewhere else", context: "camp desk" }), names((d) => d.sleeping === "own_place")],
    [t({ message: "Need a ride", context: "camp desk" }), names((d) => d.ride === "need", (d) => d.rideFrom)],
    [t({ message: "Can give a ride", context: "camp desk" }), names((d) => d.ride === "offer", (d) => [d.rideFrom, d.rideSeats ? String(d.rideSeats) : ""].filter(Boolean).join(", "))],
    [t({ message: "Bring somebody", context: "camp desk" }), names((d) => d.withCount > 0 || !!d.withNote, (d) => [d.withCount ? `+${d.withCount}` : "", d.withNote].filter(Boolean).join(" "))],
    [t({ message: "Ask before a photo", context: "camp desk" }), names((d) => d.photos === "ask")],
    [t({ message: "No photos", context: "camp desk" }), names((d) => d.photos === "no")],
    [t({ message: "Reach them on WhatsApp", context: "camp desk" }), names((d) => !!d.whatsapp, (d) => d.whatsapp)],
  ].filter((x): x is [string, string] => !!x[1]);
  const food = coming.filter((x) => x.d.food);
  const words = coming.filter((x) => x.d.forHosts);
  const harvest = () => {
    const out: string[] = [`${view.title}`];
    for (const b of [...view.blocks].sort(byTime)) {
      const mine = view.harvest.filter((h) => h.blockId === b.id);
      if (!mine.length) continue;
      const title = view.offers.find((o) => o.id === b.offerId)?.title ?? b.title;
      out.push("", `${longDay(b.day)}: ${title}`);
      for (const h of mine) {
        if (h.learned) out.push(`${t({ message: "We learned", context: "camp, what a session left behind" })}: ${h.learned}`);
        if (h.needed) out.push(`${t({ message: "What is needed", context: "camp, what a session left behind" })}: ${h.needed}`);
        if (h.carried) out.push(`${t({ message: "Who carries it on", context: "camp, what a session left behind" })}: ${h.carried}`);
      }
    }
    return out.join("\n");
  };
  return (
    <section className={CARD} aria-labelledby="camp-hosts">
      <h2 id="camp-hosts" className={H2}><Trans context="camp desk">For the hosts</Trans></h2>
      <p className={`${NOTE} mt-1`}><Trans context="camp desk">What guests told only you. Please keep it between the hosts.</Trans></p>
      <h3 className="mt-5 font-display text-lg text-foreground"><Trans context="camp desk">People to feed</Trans></h3>
      <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-foreground">{view.days.map((d) => <span key={d}>{shortWeekday(d)} <strong className="tabular-nums">{mouths(d)}</strong></span>)}</p>
      <p className={HINT}><Trans context="camp desk">Everyone coming that day, with whoever they bring.</Trans></p>
      {groups.length ? <dl className="mt-5 grid gap-3 sm:grid-cols-2">{groups.map(([k, v]) => <div key={k} className={TILE}><dt className="font-semibold text-foreground">{k}</dt><dd className="mt-1 break-words text-foreground">{v}</dd></div>)}</dl> : <p className={`${HINT} mt-4`}><Trans context="camp desk">Nobody has told you anything yet.</Trans></p>}
      {food.length ? <><h3 className="mt-5 font-display text-lg text-foreground"><Trans context="camp desk">Food to know about</Trans></h3><ul className="mt-2 grid gap-2">{food.map(({ p, d }) => <li key={p.id} className="whitespace-pre-line break-words text-foreground"><span className="font-semibold">{p.name}:</span> {d.food}</li>)}</ul></> : null}
      {words.length ? <><h3 className="mt-5 font-display text-lg text-foreground"><Trans context="camp desk">Words for you</Trans></h3><ul className="mt-2 grid gap-2">{words.map(({ p, d }) => <li key={p.id} className="whitespace-pre-line break-words text-foreground"><span className="font-semibold">{p.name}:</span> {d.forHosts}</li>)}</ul></> : null}
      {view.harvest.length ? <button type="button" className={`${BTN_NOTICE} mt-5`} onClick={async () => { if (await copyText(harvest())) toast.success(t({ message: "The harvest is copied.", context: "camp desk" })); else toast.warning(t({ message: "This browser would not copy it.", context: "camp desk" })); }}><Trans context="camp desk">Copy the harvest</Trans></button> : null}
    </section>
  );
}
