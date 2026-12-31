/** What guests told only the hosts, added up for the kitchen, the tents and the cars, and the harvest to carry away. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { byTime, isAside, isComing, type CampPrivate, type DeskView } from "@shared/camp";
import { CARD, HINT, NOTE, TILE } from "@/components/journey/look";
import { copyText } from "@/lib/secretCopy";
import { campCall } from "../campApi";
import { longDay, shortWeekday } from "../campDates";
import { Btn, Panel, Said, titleOf } from "../parts";

export default function ForHosts({ view }: { view: DeskView }) {
  const { t, i18n } = useLingui();
  const [rows, setRows] = useState<CampPrivate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const read = useCallback(() => {
    campCall<{ people: CampPrivate[] }>("GET", "/desk/private").then((r) => { setRows(r.people); setFailed(false); }, () => setFailed(true));
  }, []);
  useEffect(read, [read, view.rev]);
  if (failed) return <section className={CARD}><p className={NOTE}>{t({ message: "The hosts' notes could not be read.", context: "camp desk" })}</p><Btn x="mt-3" onClick={read}>{t({ message: "Try again", context: "camp desk" })}</Btn></section>;
  if (!rows) return null;
  const of = new Map(rows.map((r) => [r.id, r]));
  const coming = view.people.filter((p) => isComing(p) && !isAside(p)).map((p) => ({ p, d: of.get(p.id)! })).filter((x) => x.d);
  const mouths = (day: string) => coming.reduce((n, { p, d }) => n + (p.days.includes(day) ? p.seats + d.withCount : 0), 0);
  /** One line a person: their name, and what they said where there are words to it. */
  const lines = (keep: (d: CampPrivate) => unknown, more: (d: CampPrivate) => string = () => "", from = coming) => from.filter((x) => keep(x.d)).map(({ p, d }) => [p.name, more(d)].filter(Boolean).join(": ")).join("\n");
  const groups = [
    [t({ message: "Food to know about", context: "camp desk" }), lines((d) => d.food, (d) => d.food)],
    // From everybody on the list: somebody who can only come for a few hours has said so here, and is not counted as coming.
    [t({ message: "Words for you", context: "camp desk" }), lines((d) => d.forHosts, (d) => d.forHosts, view.people.map((p) => ({ p, d: of.get(p.id)! })).filter((x) => x.d))],
    [t({ message: "Need a tent from us", context: "camp desk" }), lines((d) => d.sleeping === "our_tent")],
    [t({ message: "Bring their own tent", context: "camp desk" }), lines((d) => d.sleeping === "own_tent")],
    [t({ message: "Sleep somewhere else", context: "camp desk" }), lines((d) => d.sleeping === "own_place")],
    [t({ message: "Need a ride", context: "camp desk" }), lines((d) => d.ride === "need", (d) => d.rideFrom)],
    [t({ message: "Can give a ride", context: "camp desk" }), lines((d) => d.ride === "offer", (d) => [d.rideFrom, d.rideSeats || ""].filter(Boolean).join(", "))],
    [t({ message: "Bring somebody", context: "camp desk" }), lines((d) => d.withCount || d.withNote, (d) => [d.withCount && `+${d.withCount}`, d.withNote].filter(Boolean).join(" "))],
    [t({ message: "Ask before a photo", context: "camp desk" }), lines((d) => d.photos === "ask")],
    [t({ message: "No photos", context: "camp desk" }), lines((d) => d.photos === "no")],
    [t({ message: "Reach them on WhatsApp", context: "camp desk" }), lines((d) => d.whatsapp, (d) => d.whatsapp)],
  ].filter(([, v]) => v);
  /** The harvest as text: each session that left something, by day. */
  const harvest = () => {
    const left = [
      ["learned", t({ message: "We learned", context: "camp, what a session left behind" })],
      ["needed", t({ message: "What is needed", context: "camp, what a session left behind" })],
      ["carried", t({ message: "Who carries it on", context: "camp, what a session left behind" })],
    ] as const;
    return [view.title, ...[...view.blocks].sort(byTime).flatMap((b) => {
      const mine = view.harvest.filter((h) => h.blockId === b.id).flatMap((h) => left.filter(([k]) => h[k]).map(([k, label]) => `${label}: ${h[k]}`));
      return mine.length ? ["", `${longDay(b.day)}: ${titleOf(b, view.offers, i18n.locale)}`, ...mine] : [];
    })].join("\n");
  };
  return (
    <Panel id="hosts" title={t({ message: "For the hosts", context: "camp desk" })} note={t({ message: "What guests told only you. Please keep it between the hosts.", context: "camp desk" })}>
      <h3 className="mt-5 font-display text-lg text-foreground">{t({ message: "People to feed", context: "camp desk" })}</h3>
      <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-foreground">{view.days.map((d) => <span key={d}>{shortWeekday(d)} <strong className="tabular-nums">{mouths(d)}</strong></span>)}</p>
      <p className={HINT}>{t({ message: "Everyone coming that day, with whoever they bring.", context: "camp desk" })}</p>
      {groups.length ? <dl className="mt-5 grid gap-3 sm:grid-cols-2">{groups.map(([k, v]) => <div key={k} className={TILE}><dt className="font-semibold text-foreground">{k}</dt><dd><Said en={v} x="mt-1" /></dd></div>)}</dl> : <p className={`${HINT} mt-4`}>{t({ message: "Nobody has told you anything yet.", context: "camp desk" })}</p>}
      {view.harvest.length ? <Btn k="notice" x="mt-5" onClick={async () => { if (await copyText(harvest())) toast.success(t({ message: "The harvest is copied.", context: "camp desk" })); else toast.warning(t({ message: "This browser would not copy it.", context: "camp desk" })); }}>{t({ message: "Copy the harvest", context: "camp desk" })}</Btn> : null}
    </Panel>
  );
}
