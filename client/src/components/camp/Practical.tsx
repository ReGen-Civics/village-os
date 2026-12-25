/** The practical questions, asked once and read only by the people hosting. Shown to a guest who is coming. */
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_FORGET_DAYS, LIMITS, type CampPhotos, type CampRide, type CampRsvp, type CampSleeping, type GuestView } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FIELD, H2, HINT, NOTE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { AskTwice, Choices, Field, type Act } from "./parts";

type Mine = Pick<CampRsvp, "sleeping" | "ride" | "rideSeats" | "rideFrom" | "withCount" | "withNote" | "food" | "photos" | "whatsapp" | "forHosts">;
const pick = (r: CampRsvp): Mine => ({ sleeping: r.sleeping, ride: r.ride, rideSeats: r.rideSeats, rideFrom: r.rideFrom, withCount: r.withCount, withNote: r.withNote, food: r.food, photos: r.photos, whatsapp: r.whatsapp, forHosts: r.forHosts });
const told = (m: Mine): boolean => Object.values(m).some((v) => v !== "" && v !== 0);

export default function Practical({ view, act }: { view: GuestView; act: Act }) {
  const { t } = useLingui();
  const saved = pick(view.me.rsvp);
  const key = JSON.stringify(saved);
  const [f, setF] = useState<Mine>(saved);
  const [open, setOpen] = useState(!told(saved));
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  useEffect(() => {
    setF(JSON.parse(key) as Mine);
  }, [key]);
  const put = (p: Partial<Mine>) => setF((now) => ({ ...now, ...p }));
  const changed = JSON.stringify(f) !== key;

  const save = async () => {
    setBusy(true);
    const ok = await act(() => campCall("PUT", "/me/rsvp", f), t({ message: "Saved. The hosts can see it now.", context: "camp" }));
    setBusy(false);
    if (ok) setOpen(false);
  };
  const clear = async () => {
    setClearing(false);
    await act(() => campCall("DELETE", "/me/practical"), t({ message: "Cleared. Your days are kept.", context: "camp" }));
    setOpen(false);
  };

  return (
    <section className={CARD} aria-labelledby="camp-practical">
      <h2 id="camp-practical" className={H2}>
        <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Trans context="camp">Sleeping, food and getting there</Trans>
          <ChevronDown aria-hidden="true" className={`size-5 shrink-0 text-notice transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      <p className={`${NOTE} mt-1`}>
        <Trans context="camp">Only the people hosting the camp read this. It is cleared {CAMP_FORGET_DAYS} days after the last day.</Trans>
      </p>
      {!open ? null : (
        <div className="mt-5 grid gap-6">
          <Choices<Exclude<CampSleeping, "">>
            label={t({ message: "Where will you sleep?", context: "camp" })}
            value={f.sleeping}
            onPick={(sleeping) => put({ sleeping })}
            options={[
              { id: "own_tent", label: t({ message: "My own tent", context: "camp" }) },
              { id: "our_tent", label: t({ message: "I need a tent from you", context: "camp" }) },
              { id: "own_place", label: t({ message: "I have a place nearby", context: "camp" }) },
            ]}
          />
          <div className="grid gap-4">
            <Choices<Exclude<CampRide, "">>
              label={t({ message: "Getting there", context: "camp" })}
              value={f.ride}
              onPick={(ride) => put({ ride })}
              options={[
                { id: "none", label: t({ message: "I'm sorted", context: "camp, a guest who needs no ride" }) },
                { id: "need", label: t({ message: "I could use a ride", context: "camp" }) },
                { id: "offer", label: t({ message: "I can give a ride", context: "camp" }) },
              ]}
            />
            {f.ride === "need" || f.ride === "offer" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t({ message: "Coming from", context: "camp, where a guest travels from" })}>
                  <MicInput className={FIELD} maxLength={LIMITS.short} value={f.rideFrom} onChange={(e) => put({ rideFrom: e.target.value })} />
                </Field>
                {f.ride === "offer" ? (
                  <Field label={t({ message: "Places in your car", context: "camp" })}>
                    <input type="number" min={0} max={20} inputMode="numeric" className={FIELD} value={f.rideSeats || ""} onChange={(e) => put({ rideSeats: Number(e.target.value) || 0 })} />
                  </Field>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            <Field label={t({ message: "Bringing anyone?", context: "camp" })}>
              <input type="number" min={0} max={10} inputMode="numeric" placeholder="0" className={FIELD} value={f.withCount || ""} onChange={(e) => put({ withCount: Number(e.target.value) || 0 })} />
            </Field>
            <Field label={t({ message: "Who, and the ages of any children", context: "camp" })}>
              <MicInput className={FIELD} maxLength={LIMITS.short} value={f.withNote} onChange={(e) => put({ withNote: e.target.value })} />
            </Field>
          </div>
          <Field label={t({ message: "Food we should know about", context: "camp" })} hint={t({ message: "Allergies, and what you don't eat.", context: "camp" })}>
            <GrowingTextField className={FIELD} rows={2} maxLength={LIMITS.note} value={f.food} onChange={(e) => put({ food: e.target.value })} />
          </Field>
          <Choices<Exclude<CampPhotos, "">>
            label={t({ message: "Photos of you", context: "camp" })}
            value={f.photos}
            onPick={(photos) => put({ photos })}
            options={[
              { id: "yes", label: t({ message: "Fine by me", context: "camp, photos" }) },
              { id: "ask", label: t({ message: "Ask me first", context: "camp, photos" }) },
              { id: "no", label: t({ message: "Please don't", context: "camp, photos" }) },
            ]}
          />
          <Field label={t({ message: "Your WhatsApp number", context: "camp" })} hint={t({ message: "For news on the day. Leave it empty if you'd like email only.", context: "camp" })}>
            <input type="tel" autoComplete="tel" className={FIELD} maxLength={40} value={f.whatsapp} onChange={(e) => put({ whatsapp: e.target.value })} />
          </Field>
          <Field label={t({ message: "Anything else for the hosts", context: "camp" })}>
            <GrowingTextField className={FIELD} rows={2} maxLength={LIMITS.text} value={f.forHosts} onChange={(e) => put({ forHosts: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${BTN_PRIMARY} w-full sm:w-auto`} disabled={busy || !changed} onClick={() => void save()}><Trans context="camp">Save for the hosts</Trans></button>
            {told(saved) ? <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setClearing(true)}><Trans context="camp">Clear what I wrote</Trans></button> : null}
          </div>
          <AskTwice open={clearing} ask={t({ message: "Clear everything you told the hosts here?", context: "camp" })} yes={t({ message: "Clear it", context: "camp" })} onYes={() => void clear()} onNo={() => setClearing(false)} />
          {changed ? <p className={HINT}><Trans context="camp">Not saved yet.</Trans></p> : null}
        </div>
      )}
    </section>
  );
}
