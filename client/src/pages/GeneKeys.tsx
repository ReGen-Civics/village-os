/**
 * /profile/gene-keys: FIND YOUR LINES.
 *
 * Four steps, all on the member's own device until the last:
 *
 *   1. When and where. Birth date, birth time (or "I don't know my birth
 *      time"), and the birth town, searched in a list this page downloaded
 *      once, so a typed town never leaves the browser.
 *   2. One more check, only when the time changes the answer. The day is
 *      scanned (the whole day when the time is unknown, half an hour either
 *      side when it is known) and every distinct result is offered with its
 *      window, "From 2:11 pm to 5:18 pm". Assuming noon gets type wrong for
 *      about 13% of people, so the page asks instead of guessing.
 *   3. The reveal: the two lines, the Activation Sequence, how they work best.
 *   4. Who sees it, and whether Maia may use it. Then the save, which carries
 *      the chart (26 activations) and nothing else.
 *
 * The sky maths is shared/geneKeysSky.ts (astronomy-engine), which is why this
 * page is its own lazy chunk: nobody pays for the library until they open it.
 * The page wears the profile's night world, like the seal and the card.
 *
 * A VISITOR'S OWN (`visitor`, at /visitor/gene-keys; the lead, 7 Dec 2026, Q2): the same steps on their visit
 * (server/routes/visitorGeneKeys.ts), open only while the module is public. There is nobody to show
 * them to, so the "who sees" step is skipped: they are saved kept to the visitor, and come with them, hidden,
 * when they are invited in. What they wrote about their Human Design in an application is offered back.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearch } from "wouter";
import { GENE_KEYS_SITE, viewOf, type Chart, type GeneKeysView } from "@shared/geneKeys";
import { resultsAcross, type TimeWindow } from "@shared/geneKeysSky";
import { signsFor } from "@/components/geneKeys/natal";
import Layout from "@/components/Layout";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ModuleGate, { SignInToSee } from "@/components/modules/ModuleGate";
import { useAuth } from "@/contexts/AuthContext";
import { useModules } from "@/modules/ModuleProvider";
import { saveMyGeneKeys, GeneKeysRefusal } from "@/lib/geneKeysApi";
import { internalPath } from "@/lib/internalPath";
import { GeneKeysLines } from "@/components/geneKeys/GeneKeysLines";
import GeneKeysReveal from "@/components/geneKeys/GeneKeysReveal";
import RolesForYourLines from "@/components/geneKeys/RolesForYourLines";
import { setMyGeneKeys, useMyGeneKeys } from "@/components/geneKeys/useMyGeneKeys";
import ShareChoices, { savePayload, seedChoices, type Choices } from "@/components/geneKeys/ShareChoices";
import { countryName, loadPlaces, searchPlaces, zoneName, type Place } from "@/components/geneKeys/places";
import { BTN_GOLD, BTN_LINK, BTN_PLAIN, EYEBROW, HINT, INPUT } from "@/components/geneKeys/ui";
import { useGuideName } from "@/hooks/useGuideName";
import { guideNameAtSentenceStart } from "@shared/guideName";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import MicInput from "@/components/form/MicInput";
import { readVisitorGeneKeys, saveVisitorGeneKeys, VISITOR_PLACES, type VisitorGeneKeysStanding } from "@/lib/visitorGeneKeysApi";

type Step = "form" | "choose" | "result" | "share" | "done";

/**
 * "Roughly when?" for a member who does not know their birth time. Asked BEFORE
 * any windows are shown, so a whole day's seven windows become the one or two
 * inside the part of the day they were born in. Minutes after local midnight;
 * night wraps, so it is two spans of the same calendar day.
 */
export const PARTS = [
  { id: "morning", label: msg({ message: "Morning", context: "gene keys, part of the day a member was born in" }), spans: [[300, 719]] },
  { id: "afternoon", label: msg({ message: "Afternoon", context: "gene keys, part of the day a member was born in" }), spans: [[720, 1019]] },
  { id: "evening", label: msg({ message: "Evening", context: "gene keys, part of the day a member was born in" }), spans: [[1020, 1259]] },
  { id: "night", label: msg({ message: "Night", context: "gene keys, part of the day a member was born in" }), spans: [[0, 299], [1260, 1439]] },
  { id: "unknown", label: msg({ message: "No idea", context: "gene keys, part of the day a member was born in" }), spans: [[0, 1439]] },
] as const;
type Part = (typeof PARTS)[number]["id"];

/** The words a member sends to whoever was there, through their own phone's share sheet. Nothing reaches the village. */
const ASK_WORDS = msg({
  message: "Hi! Do you remember roughly what time I was born? Morning, afternoon, evening or night is enough. I'm finding my Gene Keys and the time changes the result.",
  context: "gene keys, the text a member sends to whoever was there at their birth",
});

interface Picked {
  chart: Chart;
  view: GeneKeysView;
  /** True when the member chose between windows; false when their time decided it. */
  chosen: boolean;
  /** The minutes after local midnight the birth could fall in, for the Western signs (`signsFor`). */
  spans: [number, number][];
}

function clock(minute: number): string {
  const h = Math.floor(minute / 60), m = minute % 60;
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${m < 10 ? "0" : ""}${m} ${h < 12 ? "am" : "pm"}`;
}

export default function GeneKeysPage({ visitor = false }: { visitor?: boolean } = {}) {
  const { t } = useLingui();
  const modules = useModules();
  const { user } = useAuth();
  // A visitor's standing comes from their own door: a 404 is the module closed to them, a 401 is not signed in.
  const [visit, setVisit] = useState<VisitorGeneKeysStanding | null>(null);
  useEffect(() => {
    if (!visitor) return;
    let live = true;
    readVisitorGeneKeys()
      .then((v) => live && setVisit(v))
      .catch(() => live && setVisit({ state: "signed-out" }));
    return () => {
      live = false;
    };
  }, [visitor]);
  const on = visitor ? visit?.state === "open" : (modules.modules ?? []).some((m) => m.id === "gene-keys" && m.lifecycle !== "off");
  const signedIn = visitor ? visit?.state === "open" : !!user;
  const fromApplication = visit?.state === "open" ? visit.fromApplication : null;
  const profileHref = visitor ? "/visitor#about" : "/profile";

  const [step, setStep] = useState<Step>("form");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [unknownTime, setUnknownTime] = useState(false);
  const [part, setPart] = useState<Part>("unknown");
  const [asked, setAsked] = useState<string | null>(null);
  /** The badge this save earned, by name, to say so on the last step. */
  const [badge, setBadge] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [place, setPlace] = useState<Place | null>(null);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [placesFailed, setPlacesFailed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [windows, setWindows] = useState<TimeWindow[]>([]);
  const [mine, setMine] = useState<number | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  // The village's own guide, or "the village guide" while it has no name.
  const guide = useGuideName().name;
  // Where to go after (`?next=`, an internal path only): the session card's invitation sends a member here
  // from a live room and brings them back to it.
  const next = internalPath(new URLSearchParams(useSearch()).get("next"));
  const backWords = next?.startsWith("/sessions/") ? t({ message: "Back to the session", context: "gene keys, back link when the member came from a live session" }) : t({ message: "Back where you were", context: "gene keys, back link when the member came from another page" });
  // Reached from a session card's invitation, the last step also asks the card's own yes (ShareChoices).
  const fromCard = !!next?.startsWith("/sessions/");
  // Every box starts as the member left it last time; nothing is ticked for somebody new. A visitor has no "who sees"
  // step and no member route to read, so their page reads nothing here (their lines come through their own door).
  const { mine: before } = useMyGeneKeys({ skip: visitor });
  const [choices, setChoices] = useState<Choices>(() => seedChoices(null));
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || before === undefined) return;
    seeded.current = true;
    setChoices(seedChoices(before));
  }, [before]);

  useEffect(() => {
    if (!on || !signedIn) return;
    let live = true;
    loadPlaces(visitor ? VISITOR_PLACES : undefined)
      .then((p) => live && setPlaces(p))
      .catch(() => live && setPlacesFailed(true));
    return () => {
      live = false;
    };
  }, [on, signedIn, visitor]);

  const matches = useMemo(() => (places && !place ? searchPlaces(places, typed) : []), [places, place, typed]);

  // Each step is a new screen: start it at the top, and move focus to its heading so a
  // screen reader says where the member now is. Not on the first paint, which is already there.
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    document.getElementById(`gk-${step}-h`)?.focus({ preventScroll: true });
  }, [step]);

  if (visitor ? visit === null : !modules.loaded) {
    return (
      <Layout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <BreathingLoader label={t({ message: "Opening Gene Keys", context: "GeneKeys, label" })} />
        </div>
      </Layout>
    );
  }
  if (visitor && visit?.state !== "open") return <VisitorDoor closed={visit?.state === "closed"} />;
  if (!on) return <ModuleGate moduleId="gene-keys" name="Gene Keys" />;
  if (!user && !visitor) return <SignInToSee moduleId="gene-keys" name="Gene Keys" />;

  const read = () => {
    if (!date) return setProblem(t({ message: "Add your birth date to continue.", context: "gene keys, form problem when the birth date is missing" }));
    if (!unknownTime && !time) return setProblem(t({ message: "Add your birth time, or tick that you don't know it.", context: "gene keys, form problem when the birth time is missing" }));
    if (!place) return setProblem(t({ message: "Pick your birth town from the list, or the nearest one with the same clock.", context: "gene keys, form problem when the birth town is missing" }));
    setProblem(null);
    setWorking(true);
    // Let "Reading the sky" paint before the scan, which takes a moment on a slow phone.
    window.setTimeout(() => {
      try {
        const [year, month, day] = date.split("-").map(Number);
        let found: TimeWindow[];
        let at: number | null = null;
        if (unknownTime) {
          const spans = PARTS.find((x) => x.id === part)?.spans ?? [[0, 1439]];
          found = spans.flatMap(([from, to]) => resultsAcross({ year, month, day }, place.zone, from, to, 20));
        }
        else {
          const [h, m] = time.split(":").map(Number);
          at = h * 60 + m;
          found = resultsAcross({ year, month, day }, place.zone, Math.max(0, at - 30), Math.min(1439, at + 30), 5);
        }
        setMine(at);
        if (found.length === 1) {
          const chart = found[0].result.chart;
          // An exact time is one minute; without one, every part of the day the birth could be in.
          const spans: [number, number][] = at !== null ? [[at, at]] : (PARTS.find((x) => x.id === part)?.spans ?? [[0, 1439]]).map(([f, t]) => [f, t]);
          setPicked({ chart, view: viewOf(chart), chosen: false, spans });
          setStep("result");
        } else {
          setWindows(found);
          setStep("choose");
        }
      } catch {
        setProblem(t({ message: "That date could not be read. Check it and try again.", context: "gene keys, form problem when the chart could not be worked out" }));
      } finally {
        setWorking(false);
      }
    }, 30);
  };

  const save = async () => {
    if (!picked) return;
    setWorking(true);
    setProblem(null);
    try {
      const [year, month, day] = date.split("-").map(Number);
      // Only the sign numbers leave this device; the date, time and town never do.
      const signs = place ? signsFor({ year, month, day }, place.zone, picked.spans, { lat: place.lat, lon: place.lon }) : undefined;
      const source = picked.chosen ? "chosen" : "exact";
      if (visitor) {
        await saveVisitorGeneKeys({ chart: picked.chart, source, signs });
      } else {
        const saved = await saveMyGeneKeys({ chart: picked.chart, source, ...savePayload(choices, fromCard), signs });
        setMyGeneKeys(saved.mine);
        setBadge(saved.badgeEarned);
      }
      setStep("done");
    } catch (e) {
      setProblem(e instanceof GeneKeysRefusal ? e.message : t({ message: "Your lines did not save. Try again.", context: "gene keys, problem when saving fails" }));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Layout>
      <div className="sheet-night relative min-h-screen bg-background pt-10 pb-32 text-foreground">
        <div className="container max-w-2xl">
          {step === "form" ? (
            <section aria-labelledby="gk-form-h" className="flex flex-col gap-5">
              <p className={EYEBROW}><Trans context="GeneKeys, p">Step 1 of 2 · Find your lines</Trans></p>
              <h1 id="gk-form-h" tabIndex={-1} className="font-display text-4xl focus:outline-none">
                <Trans context="GeneKeys, h1">When and where were you born?
              </Trans></h1>
              {fromApplication ? (
                <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4" data-gk-from-application="">
                  <p className="text-sm font-medium"><Trans context="GeneKeys, p: a visitor's own words from their application, shown back to them">In your application you wrote</Trans></p>
                  <p className="whitespace-pre-line text-base text-foreground">{fromApplication}</p>
                  <p className={HINT}><Trans context="GeneKeys, p">Your birth details below find your lines. Your words stay with your application.</Trans></p>
                </div>
              ) : null}
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                <Trans context="gene keys, form field label">Birth date</Trans>
                <input className={INPUT} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                <Trans context="gene keys, form field label">Birth time</Trans>
                <input className={INPUT} type="time" value={time} disabled={unknownTime} onChange={(e) => setTime(e.target.value)} />
              </label>
              <label className="flex min-h-11 items-center gap-3 text-base">
                <input type="checkbox" className="h-5 w-5 accent-notice" checked={unknownTime} onChange={(e) => setUnknownTime(e.target.checked)} />
                <Trans context="gene keys, form checkbox label">I don't know my birth time</Trans>
              </label>
              {unknownTime ? (
                <fieldset className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
                  <legend className="px-1 text-sm font-medium"><Trans context="GeneKeys, legend">Roughly when?</Trans></legend>
                  <div className="flex flex-wrap gap-2">
                    {PARTS.map((x) => (
                      <label
                        key={x.id}
                        className={`relative inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm ${
                          part === x.id ? "border-notice bg-notice/15 text-notice" : "border-border text-foreground"
                        }`}
                      >
                        <input type="radio" name="gk-part" className="sr-only" checked={part === x.id} onChange={() => setPart(x.id)} />
                        <span aria-hidden="true" className="key-ring ring-notice" />
                        {i18n._(x.label)}
                      </label>
                    ))}
                  </div>
                  <p className={HINT}><Trans context="GeneKeys, p">Even a rough answer narrows it down. Somebody who was there may know.</Trans></p>
                  <button
                    type="button"
                    className={`${BTN_PLAIN} self-start`}
                    onClick={async () => {
                      try {
                        if (navigator.share) {
                          await navigator.share({ text: i18n._(ASK_WORDS) });
                          setAsked(t({ message: "Sent. Come back when they answer.", context: "gene keys, note after the ask-someone message was shared" }));
                        } else {
                          await navigator.clipboard.writeText(i18n._(ASK_WORDS));
                          setAsked(t({ message: "Copied. Paste it to whoever was there.", context: "gene keys, note after the ask-someone message was copied" }));
                        }
                      } catch {
                        // A share sheet the member closed is not an error.
                      }
                    }}
                  >
                    <Trans context="GeneKeys, button">Ask someone who was there
                  </Trans></button>
                  {asked ? <p className={HINT}>{asked}</p> : null}
                </fieldset>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="gk-town" className="text-sm font-medium">
                  <Trans context="GeneKeys, label">Birth town or city
                </Trans></label>
                <MicInput
                  id="gk-town"
                  className={INPUT}
                  type="text"
                  autoComplete="off"
                  placeholder={places ? t({ message: "Start typing, like Boulder", context: "GeneKeys, placeholder" }) : t({ message: "Loading towns", context: "GeneKeys, placeholder" })}
                  value={place ? `${place.name}, ${countryName(place.country)}` : typed}
                  onChange={(e) => {
                    setPlace(null);
                    setTyped(e.target.value);
                  }}
                />
                {place ? <p className={HINT}>{zoneName(place.zone)}</p> : null}
                {matches.length ? (
                  <ul className="flex flex-col overflow-hidden rounded-lg border border-border bg-card" aria-label={t({ message: "Matching towns", context: "GeneKeys, aria-label" })}>
                    {matches.map((p) => (
                      <li key={`${p.name}|${p.country}|${p.zone}`} className="border-t border-border first:border-t-0">
                        <button
                          type="button"
                          className="flex min-h-12 w-full flex-col items-start px-3 py-2 text-left hover:bg-muted"
                          onClick={() => {
                            setPlace(p);
                            setTyped("");
                          }}
                        >
                          <span>
                            {p.name}, {countryName(p.country)}
                          </span>
                          <span className="text-xs text-muted-foreground">{zoneName(p.zone)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {places && !place && typed.trim().length >= 2 && !matches.length ? (
                  <p className={HINT}><Trans context="GeneKeys, p">No town by that name yet. Try the nearest bigger town with the same clock.</Trans></p>
                ) : null}
                {placesFailed ? <p className="text-sm text-destructive"><Trans context="GeneKeys, p">The town list did not load. Refresh the page to try again.</Trans></p> : null}
              </div>
              {problem ? (
                <p role="alert" className="text-sm text-destructive">
                  {problem}
                </p>
              ) : null}
              <p className={HINT}><Trans context="GeneKeys, p">We keep your lines and keys. Your birth details never leave this device.</Trans></p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BTN_GOLD} disabled={working} onClick={read}>
                  {working ? t({ message: "Reading the sky", context: "gene keys, form button while working out the chart" }) : t({ message: "Show my lines", context: "gene keys, form button that works out the chart" })}
                </button>
                <Link href={next ?? profileHref} className={BTN_PLAIN}>
                  {next ? backWords : t({ message: "Back to your profile", context: "gene keys, form link back to the profile" })}
                </Link>
              </div>
              <p className="text-xs text-muted-foreground"><Trans context="GeneKeys, p">Town data: GeoNames (CC BY 4.0)</Trans></p>
            </section>
          ) : null}

          {step === "choose" ? (
            <section aria-labelledby="gk-choose-h" className="flex flex-col gap-4">
              <p className={EYEBROW}><Trans context="GeneKeys, p">Step 1 of 2 · One more check</Trans></p>
              <h1 id="gk-choose-h" tabIndex={-1} className="font-display text-4xl focus:outline-none">
                {mine === null ? t({ message: "Your lines shift during that day", context: "gene keys, choose-a-window heading when the birth time is unknown" }) : t({ message: "You were born close to a change", context: "gene keys, choose-a-window heading when the birth time is near a change" })}
              </h1>
              <p className="text-base text-muted-foreground">
                {mine === null
                  ? t({ message: "Pick the window you were born in. Not sure? Pick the one that reads truer to you.", context: "gene keys, choose-a-window line when the birth time is unknown" })
                  : t({ message: "A few minutes either way gives a different result. Pick the time that matches your birth record.", context: "gene keys, choose-a-window line when the birth time is near a change" })}
              </p>
              <ul className="flex flex-col gap-2">
                {windows.map((w) => {
                  const v = viewOf(w.result.chart);
                  const yours = mine !== null && mine >= w.from && mine < w.to;
                  return (
                    <li key={w.from}>
                      <button
                        type="button"
                        className="flex min-h-16 w-full items-center gap-4 rounded-xl border border-border bg-card px-4 py-3 text-left hover:border-notice"
                        onClick={() => {
                          // Their own time when it falls in this window; otherwise the window is where the birth could be.
                          setPicked({ chart: w.result.chart, view: v, chosen: !yours, spans: yours ? [[mine!, mine!]] : [[w.from, w.to - 1]] });
                          setStep("result");
                        }}
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-foreground text-sm font-medium">
                          {v.profile}
                        </span>
                        <span className="flex flex-1 flex-col">
                          <span className="font-medium">
                            {w.from === 0 && mine === null
                              ? <Trans context="GeneKeys, span">From midnight to {clock(w.to - 1)}</Trans>
                              : <Trans context="GeneKeys, span">From {clock(w.from)} to {clock(w.to - 1)}</Trans>}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {v.names} · {v.type}
                          </span>
                        </span>
                        {yours ? <span className="text-xs text-notice"><Trans context="GeneKeys, span">Your time</Trans></span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <button type="button" className={BTN_PLAIN} onClick={() => setStep("form")}>
                <Trans context="GeneKeys, button">Change my details
              </Trans></button>
            </section>
          ) : null}

          {step === "result" && picked ? (
            <section aria-labelledby="gk-result-h" className="flex flex-col gap-5">
              <p className={EYEBROW}><Trans context="GeneKeys, p">Step 2 of 2 · Your lines</Trans></p>
              <GeneKeysReveal view={picked.view} chosen={picked.chosen} headingId="gk-result-h" />
              <GeneKeysLines view={picked.view} whose={null} />
              <div className="flex flex-wrap gap-2">
                {visitor ? (
                  <button type="button" className={BTN_GOLD} disabled={working} onClick={save} data-gk-visitor-save="">
                    {working ? t({ message: "Saving", context: "GeneKeys, button" }) : t({ message: "Save my lines", context: "GeneKeys, button: a visitor saves their lines to their profile" })}
                  </button>
                ) : (
                  <button type="button" className={BTN_GOLD} onClick={() => setStep("share")}>
                    <Trans context="GeneKeys, button">Next
                  </Trans></button>
                )}
                <button type="button" className={BTN_PLAIN} onClick={() => setStep("form")}>
                  <Trans context="GeneKeys, button">Change my details
                </Trans></button>
              </div>
              {visitor && problem ? (
                <p role="alert" className="text-sm text-destructive">
                  {problem}
                </p>
              ) : null}
            </section>
          ) : null}

          {step === "share" ? (
            <section aria-labelledby="gk-share-h" className="flex flex-col gap-4">
              <p className={EYEBROW}><Trans context="GeneKeys, p">Almost done</Trans></p>
              <h1 id="gk-share-h" tabIndex={-1} className="font-display text-4xl focus:outline-none">
                <Trans context="GeneKeys, h1">Who sees your lines?
              </Trans></h1>
              <ShareChoices fromCard={fromCard} choices={choices} onChange={setChoices} guide={guide} />
              <p className={HINT}>{fromCard ? t({ message: "You can change each of these any time on your profile.", context: "gene keys, share step note when asked from a session card" }) : t({ message: "You can change both any time on your profile.", context: "gene keys, share step note" })}</p>
              {problem ? (
                <p role="alert" className="text-sm text-destructive">
                  {problem}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={BTN_GOLD} disabled={working} onClick={save}>
                  {working ? t({ message: "Saving", context: "gene keys, share step button while saving" }) : t({ message: "Save", context: "gene keys, share step save button" })}
                </button>
                <button type="button" className={BTN_PLAIN} disabled={working} onClick={() => setStep("result")}>
                  <Trans context="GeneKeys, button">Back
                </Trans></button>
              </div>
            </section>
          ) : null}

          {step === "done" && picked ? (
            <section aria-labelledby="gk-done-h" className="flex flex-col items-start gap-4">
              <p className={EYEBROW}><Trans context="GeneKeys, p">Lines found</Trans></p>
              <h1 id="gk-done-h" tabIndex={-1} className="font-display text-4xl focus:outline-none">
                {picked.view.names}
              </h1>
              <p className="text-base text-muted-foreground">
                {visitor
                  ? t({ message: "Your lines are saved and kept to you. If you are invited in, they come with you, hidden until you choose to show them.", context: "GeneKeys, p: a visitor's lines are saved" })
                  : choices.visibility === "show" ? t({ message: "Your seal now sits by your portrait.", context: "gene keys, last step when the seal is shown" }) : t({ message: "Your lines are saved and kept to you.", context: "gene keys, last step when the lines are private" })}
              </p>
              {badge ? (
                <p role="status" className="rounded-full border border-notice/60 bg-notice/15 px-4 py-2 text-sm font-semibold text-notice">
                  <Trans context="GeneKeys, p">Badge earned: {badge}</Trans>
                </p>
              ) : null}
              {user && !visitor ? <RolesForYourLines me={user.id} lines={picked.view.lines} /> : null}
              <div className="flex flex-wrap gap-2">
                {next ? (
                  <Link href={next} className={BTN_GOLD}>
                    {backWords}
                  </Link>
                ) : null}
                <Link href={visitor ? profileHref : "/profile#gene-keys"} className={next ? BTN_PLAIN : BTN_GOLD}>
                  <Trans context="GeneKeys, Link">See them on your profile
                </Trans></Link>
                {/* Your lines are now a deck: the first card waits (shared/myCard.ts). A member's, drawn on their own profile. */}
                {visitor ? null : (
                  <Link href="/profile/today-card" className={BTN_PLAIN}>
                    <Trans context="GeneKeys, Link: today's card, drawn from the lines just found">Pull today's card</Trans>
                  </Link>
                )}
              </div>
              <a className={BTN_LINK} href={GENE_KEYS_SITE} target="_blank" rel="noopener noreferrer">
                <Trans context="GeneKeys, a">Explore more in depth on genekeys.com
              </Trans></a>
            </section>
          ) : null}
        </div>
      </div>
    </Layout>
  );
}

/** A verified visitor's Human Design and Gene Keys at /visitor/gene-keys: this page, kept on their visit. */
export function VisitorGeneKeys() {
  return <GeneKeysPage visitor />;
}

/** A visitor the page cannot serve yet: the module closed to visitors, or no verified visit on this device. */
function VisitorDoor({ closed }: { closed: boolean }) {
  return (
    <Layout>
      <div className="sheet-night relative min-h-screen bg-background pt-16 pb-32 text-foreground">
        <div className="container flex max-w-2xl flex-col items-start gap-4">
          <h1 className="font-display text-4xl"><Trans context="GeneKeys, h1">Find your lines</Trans></h1>
          <p className="text-base text-muted-foreground">
            {closed ? (
              <Trans context="GeneKeys, p: the Gene Keys module is not open to visitors">Human Design and Gene Keys are not open to visitors yet.</Trans>
            ) : (
              <Trans context="GeneKeys, p">Sign in with your email to find your Human Design and Gene Keys.</Trans>
            )}
          </p>
          <Link href={closed ? "/visitor#about" : "/visitor/sign-in"} className={BTN_GOLD}>
            {closed ? <Trans context="GeneKeys, Link">Back to your profile</Trans> : <Trans context="GeneKeys, Link: a visitor signs in with the code sent to their email">Sign in with your email</Trans>}
          </Link>
        </div>
      </div>
    </Layout>
  );
}
