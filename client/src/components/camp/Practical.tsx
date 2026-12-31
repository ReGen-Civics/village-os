/** The practical questions, asked once and read only by the people hosting. Shown to a guest who is coming. */
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { CAMP_FORGET_DAYS, LIMITS, type CampPhotos, type CampRide, type CampRsvp, type CampSleeping, type GuestView } from "@shared/camp";
import { CARD, H2, HINT, NOTE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { AskTwice, Choices, Form, TWO, useFields, type Act } from "./parts";

type Mine = Pick<CampRsvp, "sleeping" | "ride" | "rideSeats" | "rideFrom" | "withCount" | "withNote" | "food" | "photos" | "whatsapp" | "forHosts">;
const pick = (r: CampRsvp): Mine => ({ sleeping: r.sleeping, ride: r.ride, rideSeats: r.rideSeats, rideFrom: r.rideFrom, withCount: r.withCount, withNote: r.withNote, food: r.food, photos: r.photos, whatsapp: r.whatsapp, forHosts: r.forHosts });
const told = (m: Mine): boolean => Object.values(m).some((v) => v !== "" && v !== 0);

export default function Practical({ view, act }: { view: GuestView; act: Act }) {
  const { t } = useLingui();
  const saved = pick(view.me.rsvp);
  const key = JSON.stringify(saved);
  const { f, put, line, long, box, edits } = useFields<Mine>(saved);
  const [open, setOpen] = useState(!told(saved));
  /** How much had been written here when this form last sent its answers, and the words for the hosts as they stood saved. */
  const sentAt = useRef(0);
  const words = useRef(saved.forHosts);
  useEffect(() => {
    const now = JSON.parse(key) as Mine;
    const more = now.forHosts.startsWith(words.current) ? now.forHosts.slice(words.current.length).trim() : "";
    words.current = now.forHosts;
    // Its own answers, back as the village kept them. Anything else leaves what is being typed alone, and a line the days
    // card added under these words goes under the ones being typed too, so the next Save here never takes it away.
    if (edits.current === sentAt.current) put(now);
    else if (more && !f.forHosts.includes(more)) put({ forHosts: [f.forHosts, more].filter(Boolean).join("\n") });
    // By their value: a page redrawn with the same answer changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const changed = JSON.stringify(f) !== key;
  const clear = async () => {
    sentAt.current = edits.current;
    await act(() => campCall("DELETE", "/me/practical"), t({ message: "Cleared. Your days are kept.", context: "camp" }));
    setOpen(false);
  };

  return (
    <section className={CARD} aria-labelledby="practical-h">
      <h2 id="practical-h" className={H2}>
        <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {t({ message: "Sleeping, food and getting there", context: "camp" })}
          <ChevronDown aria-hidden="true" className={`size-5 shrink-0 text-notice transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      <p className={`${NOTE} mt-1`}>
        {t({ message: `Only the people hosting the camp read this. It is cleared ${CAMP_FORGET_DAYS} days after the last day.`, context: "camp" })}
      </p>
      {!open ? null : (
        <Form
          x="mt-5"
          act={act}
          go={() => {
            sentAt.current = edits.current;
            return campCall("PUT", "/me/rsvp", f);
          }}
          said={t({ message: "Saved. The hosts can see it now.", context: "camp" })}
          off={!changed}
          save={t({ message: "Save for the hosts", context: "camp" })}
          onDone={() => setOpen(false)}
          more={
            <>
              {told(saved) ? <AskTwice ask={t({ message: "Clear everything you told the hosts here?", context: "camp" })} yes={t({ message: "Clear it", context: "camp" })} onYes={() => void clear()}>{t({ message: "Clear what I wrote", context: "camp" })}</AskTwice> : null}
              {changed ? <span className={HINT}>{t({ message: "Not saved yet.", context: "camp" })}</span> : null}
            </>
          }
        >
          <Choices<CampSleeping>
            clears
            label={t({ message: "Where will you sleep?", context: "camp" })}
            value={f.sleeping}
            onPick={(sleeping) => put({ sleeping })}
            options={[
              ["own_tent", t({ message: "My own tent", context: "camp" })],
              ["our_tent", t({ message: "I need a tent from you", context: "camp" })],
              ["own_place", t({ message: "I have a place nearby", context: "camp" })],
            ]}
          />
          <Choices<CampRide>
            clears
            label={t({ message: "Getting there", context: "camp" })}
            value={f.ride}
            onPick={(ride) => put({ ride })}
            options={[
              ["none", t({ message: "I'm sorted", context: "camp, a guest who needs no ride" })],
              ["need", t({ message: "I could use a ride", context: "camp" })],
              ["offer", t({ message: "I can give a ride", context: "camp" })],
            ]}
          />
          {f.ride === "need" || f.ride === "offer" ? (
            <div className={TWO}>
              {line("rideFrom", t({ message: "Coming from", context: "camp, where a guest travels from" }))}
              {f.ride === "offer" ? box("rideSeats", t({ message: "Places in your car", context: "camp" }), "number", { min: 0, max: 20 }) : null}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
            {box("withCount", t({ message: "Bringing anyone?", context: "camp" }), "number", { min: 0, max: 10, placeholder: "0" })}
            {line("withNote", t({ message: "Who, and the ages of any children", context: "camp" }))}
          </div>
          {long("food", t({ message: "Food we should know about", context: "camp" }), { hint: t({ message: "Allergies, and what you don't eat.", context: "camp" }), maxLength: LIMITS.note })}
          <Choices<CampPhotos>
            clears
            label={t({ message: "Photos of you", context: "camp" })}
            value={f.photos}
            onPick={(photos) => put({ photos })}
            options={[
              ["yes", t({ message: "Fine by me", context: "camp, photos" })],
              ["ask", t({ message: "Ask me first", context: "camp, photos" })],
              ["no", t({ message: "Please don't", context: "camp, photos" })],
            ]}
          />
          {box("whatsapp", t({ message: "Your WhatsApp number", context: "camp" }), "tel", { autoComplete: "tel", maxLength: 40, hint: t({ message: "For news on the day. Leave it empty if you'd like email only.", context: "camp" }) })}
          {long("forHosts", t({ message: "Anything else for the hosts", context: "camp" }))}
        </Form>
      )}
    </section>
  );
}
