/**
 * Where the land is: the screen docs/VILLAGE_LAND.md section 6 specified.
 *
 * The routes it calls have existed, tested, since migration 0123 and could not
 * be reached by anybody: `scripts/check-admin-reach.mjs` carried two allowlist
 * lines saying exactly that. Those lines come out with this file.
 *
 * TWO THINGS THIS SCREEN IS CAREFUL ABOUT, both taken from the spec rather
 * than invented here.
 *
 *   THE PARSER RUNS IN THE BROWSER AND AGAIN ON THE WAY IN. `parseCoordinates`
 *   is imported from shared/, so a founder gets an answer as they type with no
 *   round trip, and the server re-parses regardless: a value validated only in
 *   a browser is a value not validated. The two cannot drift, because there is
 *   one function.
 *
 *   A FAILURE'S OWN WORDS ARE SHOWN VERBATIM. The copy in shared/land.ts is
 *   written for a founder and already says what to do next. Replacing it with
 *   "Invalid input" is the failure the spec calls out by name, and it would
 *   throw away the only sentence that helps.
 *
 * Each parcel is its own map and its own row. A project with one piece of
 * ground never sees the parcel controls do anything surprising: it has one
 * parcel, called 'home', and the list stays out of its way until there are two.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import {
  DEFAULT_PARCEL_SLUG,
  DEFAULT_SPAN_M,
  MAX_SPAN_M,
  MIN_SPAN_M,
  distanceM,
  isSeedFrame,
  parcelSlug,
  parseCoordinates,
  seedFrame,
} from "@shared/land";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { BTN_DANGER, BTN_PRIMARY, TICK } from "@/components/journey/look";

/*
 * THE MAP'S OWN FRAME, and why this screen offers it.
 *
 * Every map ships with one picture baked in, cut to one rectangle of real
 * ground, and every building on a map that has not placed itself sits on that
 * rectangle. A picture fetched for any OTHER rectangle moves the ground under
 * every one of them. The easy way to do that by accident is to paste the
 * pin a mapping app gives you: for the village this map was first drawn for,
 * the pin is 345 metres from the rectangle's centre, and the default width is
 * a third of its span. So when somebody types a place near the map's own
 * ground and it is not the map's frame, this screen says so and offers the
 * frame, and a village anywhere else never sees the offer.
 */
const SEED = seedFrame();
const SEED_LAT = SEED.centre.lat.toFixed(5);
const SEED_LON = SEED.centre.lon.toFixed(5);
const SEED_SPAN = SEED.spanM.toLocaleString();
const NEAR_SEED_M = 25_000;

type Parcel = {
  slug: string;
  label: string;
  sortOrder: number;
  centre: { lat: number; lon: number } | null;
  spanM: number;
  visibility: "hidden" | "approximate" | "exact";
  sourceText: string | null;
  /** Whether this parcel's frame is the map's own, worked out on the server. */
  seedFrame?: boolean;
  imagery: {
    provider: string | null;
    url: string | null;
    attribution: string;
    fetchedAt: string | null;
    error: string | null;
  };
};

/** What each visibility setting actually does, in the founder's words. */
const VISIBILITY: Array<{ id: Parcel["visibility"]; title: MessageDescriptor; detail: MessageDescriptor }> = [
  { id: "hidden", title: msg({ message: "Nobody", context: "land tab, who can see where the land is: option name" }), detail: msg({ message: "Visitors get no point on a map at all.", context: "land tab, who can see where the land is: what Nobody does" }) },
  { id: "approximate", title: msg({ message: "Roughly where", context: "land tab, who can see where the land is: option name" }), detail: msg({ message: "Rounded to about a kilometre - the valley, not the driveway.", context: "land tab, who can see where the land is: what Roughly where does" }) },
  { id: "exact", title: msg({ message: "Exactly where", context: "land tab, who can see where the land is: option name" }), detail: msg({ message: "The coordinates you typed, as you typed them.", context: "land tab, who can see where the land is: what Exactly where does" }) },
];

export default function LandTab({ password }: { password: string }) {
  const { t } = useLingui();
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [provider, setProvider] = useState<any>(null);
  const [slug, setSlug] = useState(DEFAULT_PARCEL_SLUG);
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [span, setSpan] = useState(String(DEFAULT_SPAN_M));
  const [visibility, setVisibility] = useState<Parcel["visibility"]>("hidden");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"" | "saving" | "fetching" | "removing">("");
  const [newLabel, setNewLabel] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/land`, { headers: authHeaders(password) });
      if (res.ok) {
        const d = await res.json();
        setParcels(d.parcels ?? []);
        setProvider(d.configured ?? null);
      }
    } catch {
      /* leave whatever loaded */
    }
    setLoading(false);
  }, [password]);

  useEffect(() => {
    load();
  }, [load]);

  /* Move the form onto whichever parcel is selected, including after a save. */
  useEffect(() => {
    const p = parcels.find((x) => x.slug === slug);
    if (!p) return;
    setText(p.sourceText ?? (p.centre ? `${p.centre.lat}, ${p.centre.lon}` : ""));
    setLabel(p.label);
    setSpan(String(p.spanM ?? DEFAULT_SPAN_M));
    setVisibility(p.visibility);
  }, [slug, parcels]);

  /* The live reading, from the same parser the server will run. */
  const parsed = useMemo(() => (text.trim() ? parseCoordinates(text) : null), [text]);
  const spanNum = Number(span);
  const spanBad =
    span.trim() !== "" && (!Number.isFinite(spanNum) || spanNum < MIN_SPAN_M || spanNum > MAX_SPAN_M);
  const active = parcels.find((p) => p.slug === slug) ?? null;
  const nearSeedMismatch =
    parsed?.ok === true &&
    !spanBad &&
    distanceM({ lat: parsed.lat, lon: parsed.lon }, SEED.centre) < NEAR_SEED_M &&
    !isSeedFrame({ lat: parsed.lat, lon: parsed.lon }, spanNum);
  const useMapFrame = () => {
    setText(`${SEED.centre.lat.toFixed(7)}, ${SEED.centre.lon.toFixed(7)}`);
    setSpan(String(SEED.spanM));
  };

  /*
   * WHAT THIS WIDTH BUYS, worked out while the founder is still typing it.
   *
   * The number in that box decides two things at once: how much land is in
   * shot, and how much ground each pixel covers. Nothing on the page connected
   * them, so a width was picked for the first reason and its cost turned up
   * after the fetch. A founder who can see "about 1.08 m per pixel" beside the
   * box can make the trade themselves.
   *
   * The three figures come from the server (`configured`) so that this stays
   * right when the ceiling moves. A deployment serving an older payload sends
   * none of them, the memo answers null, and the line is simply not drawn.
   */
  const frameDetail = useMemo(() => {
    const res = Number(provider?.groundResolutionM);
    const max = Number(provider?.maxPixels);
    const min = Number(provider?.minPixels);
    const ok =
      Number.isFinite(spanNum) && spanNum > 0 && Number.isFinite(res) && res > 0 &&
      Number.isFinite(max) && Number.isFinite(min);
    if (!ok) return null;
    const pixels = Math.max(min, Math.min(max, Math.round(spanNum / res)));
    return { pixels, mpp: spanNum / pixels };
  }, [spanNum, provider]);

  const save = async (confirmSwapped = false) => {
    setBusy("saving");
    const res = await fetch(`${API_BASE}/admin/land`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ text, spanM: spanNum, visibility, slug, label, confirmSwapped }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) {
      /*
       * A suspected transposition is not something a founder should have to
       * retype their way out of: the server sends back the other reading, so
       * offer it as a button and let them choose.
       */
      if (d?.error === "swap-suspected" && d?.suggestion) {
        toast.error(d.message, {
          action: {
            label: `Use ${d.suggestion.lat}, ${d.suggestion.lon}`,
            onClick: () => setText(`${d.suggestion.lat}, ${d.suggestion.lon}`),
          },
          duration: 12000,
        });
        return;
      }
      return toast.error(refusal(d, "That location was refused"));
    }
    toast.success(t({ message: "Saved. The map draws this the next time it loads.", context: "LandTab, toast" }));
    await load();
  };

  /*
   * THE UNDO. Deletes the kept file as well as the reference, because a picture
   * still reachable at its old address is not private, and private is what the
   * visibility note tells a founder this button gives them.
   */
  const removePicture = async () => {
    if (!window.confirm(t({ message: "Remove this picture? The map goes back to its own ground, and the file is deleted.", context: "LandTab, confirm before removing the picture" }))) return;
    setBusy("fetching");
    const res = await fetch(`${API_BASE}/admin/land/imagery?slug=${encodeURIComponent(slug)}`, {
      method: "DELETE",
      headers: authHeaders(password),
    });
    const d = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) return toast.error(refusal(d, "The picture could not be removed"));
    toast.success(t({ message: "Picture removed. The map draws its own ground again.", context: "LandTab, toast" }));
    await load();
  };

  const fetchPicture = async () => {
    setBusy("fetching");
    const res = await fetch(`${API_BASE}/admin/land/imagery`, {
      method: "POST",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ slug }),
    });
    const d = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) return toast.error(refusal(d, "The picture could not be fetched"));
    const kept = Number(d?.metresPerPixel);
    /* What it cost, because a coarser rung can answer where the place holds less detail. */
    toast.success(
      Number.isFinite(kept) && kept > 0
        ? `Picture fetched and kept, at about ${kept} m per pixel.`
        : "Picture fetched and kept.",
    );
    await load();
  };

  const addParcel = () => {
    const s = parcelSlug(newLabel);
    if (!s) return toast.error(t({ message: "Give the piece of land a name with a letter or a number in it.", context: "LandTab, toast" }));
    if (parcels.some((p) => p.slug === s)) {
      return toast.error(t({ message: "This village already has a piece of land by that name.", context: "LandTab, toast" }));
    }
    /*
     * A parcel exists once it has a location. The new one starts selected and
     * empty rather than being written as a row with no ground, so a founder who
     * changes their mind has not left a nameless parcel in the database.
     */
    setParcels((prev) => [
      ...prev,
      {
        slug: s,
        label: newLabel.trim(),
        sortOrder: prev.length,
        centre: null,
        spanM: DEFAULT_SPAN_M,
        visibility: "hidden",
        sourceText: null,
        imagery: { provider: null, url: null, attribution: "", fetchedAt: null, error: null },
      },
    ]);
    setSlug(s);
    setNewLabel("");
  };

  /*
   * TAKE A PIECE OF LAND BACK OFF, which the Add button made necessary the day
   * it shipped: a parcel is added from a text box, so a parcel gets added by
   * mistake, and until this there was no way back from the screen.
   *
   * ONE BUTTON COVERS TWO STATES ON PURPOSE. A parcel that was added and never
   * saved exists only in this component, and a saved one is a row. Asking the
   * server either way and treating its `no-parcel` as a plain yes means the
   * screen never has to track which kind it is holding, and a draft that WAS
   * saved by another tab still gets properly removed instead of vanishing from
   * this view and staying in the database.
   *
   * The first parcel has no button. The server refuses it too, because the
   * public payload publishes the first row as the village's own ground, so
   * removing it would move the map to somebody else's land.
   */
  const removeParcel = async () => {
    if (slug === DEFAULT_PARCEL_SLUG) return;
    const name = active?.label || label || t({ message: "this piece of land", context: "LandTab, name used in the remove confirm when the land has no name" });
    const ask = active?.imagery?.url
      ? t({ message: `Remove ${name}? Its picture is deleted with it. The map stops offering it.`, context: "LandTab, confirm before removing a piece of land that has a picture" })
      : t({ message: `Remove ${name}? The map stops offering it.`, context: "LandTab, confirm before removing a piece of land" });
    if (!window.confirm(ask)) return;
    setBusy("removing");
    const res = await fetch(`${API_BASE}/admin/land/parcel?slug=${encodeURIComponent(slug)}`, {
      method: "DELETE",
      headers: authHeaders(password),
    });
    const d = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok && d?.error !== "no-parcel") {
      return toast.error(refusal(d, t({ message: "That piece of land could not be removed", context: "LandTab, toast when a piece of land could not be removed" })));
    }
    setParcels((prev) => prev.filter((p) => p.slug !== slug));
    setSlug(DEFAULT_PARCEL_SLUG);
    toast.success(t({ message: `${name} is off the map.`, context: "LandTab, toast after a piece of land is removed" }));
    await load();
  };

  if (loading) return <div className="text-center py-12 text-muted-foreground"><Trans context="LandTab, div">Loading...</Trans></div>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground"><Trans context="LandTab, h2">Where The Land Is</Trans></h2>
        <p className="text-sm text-muted-foreground mt-1">
          <Trans context="LandTab, p">Put this village on the real map. Paste the coordinates of your land and the village map
          draws a photograph of that actual ground underneath it.
        </Trans></p>
      </div>

      {parcels.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {parcels.map((p) => (
            <button
              key={p.slug}
              onClick={() => setSlug(p.slug)}
              className={`inline-flex min-h-11 items-center text-xs rounded-full px-3 py-1.5 border ${
                p.slug === slug
                  ? "bg-notice text-background border-notice"
                  : "bg-card text-muted-foreground border-border"
              }`}
            >
              {p.label || t({ message: "The land", context: "LandTab, tab name of a piece of land with no name" })}
              {!p.centre && <span className="opacity-60"> <Trans context="LandTab, span">· not placed</Trans></span>}
            </button>
          ))}
        </div>
      )}

      <div className="border border-border rounded-xl p-4 space-y-4">
        {parcels.length > 1 && (
          <div>
            <label className="block text-sm font-medium text-foreground">
              <Trans context="LandTab, label">What this piece of land is called
            </Trans></label>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t({ message: "North field", context: "LandTab, placeholder" })}
              className="mt-1 w-full text-sm border border-border rounded-lg px-3 py-2"
            />
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-foreground"><Trans context="LandTab, label">Location</Trans></label>
          <p className="text-xs text-muted-foreground mt-0.5">
            <Trans context="LandTab, p">In Google Maps, long-press your land and copy the pair of numbers at the top. A map link
            works too.
          </Trans></p>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="12.3456, -45.6789"
            className="mt-1 w-full text-sm border border-border rounded-lg px-3 py-2 font-mono"
          />
          {parsed && parsed.ok && (
            <div className={`mt-1.5 text-xs ${parsed.swap === "none" ? "text-muted-foreground" : "text-notice"}`}>
              <Trans context="LandTab, how the pasted coordinates were read">Read as {formatName(parsed.format)}:</Trans>{" "}
              <span className="font-mono">
                {parsed.lat}, {parsed.lon}
              </span>
              {parsed.swap !== "none" && parsed.swapped && (
                <>
                  {" · "}<Trans context="LandTab, note when the pasted coordinates look swapped">those two look like they arrived the other way round.</Trans>{" "}
                  <button
                    onClick={() => setText(`${parsed.swapped!.lat}, ${parsed.swapped!.lon}`)}
                    className="underline font-medium"
                  >
                    <Trans context="LandTab, button">use {parsed.swapped.lat}, {parsed.swapped.lon} instead
                  </Trans></button>
                </>
              )}
            </div>
          )}
          {parsed && !parsed.ok && (
            <div className="mt-1.5 text-xs text-destructive">
              {/* Verbatim. This copy is written for the founder and says what to do. */}
              {parsed.message}
              {parsed.suggestion && (
                <>
                  {" "}
                  <button
                    onClick={() => setText(`${parsed.suggestion!.lat}, ${parsed.suggestion!.lon}`)}
                    className="underline font-medium"
                  >
                    <Trans context="LandTab, button">use {parsed.suggestion.lat}, {parsed.suggestion.lon}</Trans>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground"><Trans context="LandTab, label">How wide across, in metres</Trans></label>
          <p className="text-xs text-muted-foreground mt-0.5">
            <Trans context="LandTab, p">How much ground to photograph - not the shape of your parcel, which you draw on the map
            itself.
          </Trans></p>
          <input
            value={span}
            onChange={(e) => setSpan(e.target.value)}
            inputMode="numeric"
            className="mt-1 w-40 text-sm border border-border rounded-lg px-3 py-2"
          />
          {nearSeedMismatch && (
            <div className="mt-2 rounded-lg border border-notice/40 bg-notice/10 px-3 py-2 text-xs text-foreground">
              <Trans context="LandTab, note when the picture's frame is not the map's frame">This map's buildings were placed on a frame centred at{" "}
              <span className="font-mono">
                {SEED_LAT}, {SEED_LON}
              </span>{" "}
              and {SEED_SPAN} m across. A picture framed anywhere else moves the ground
              under every one of them.</Trans>{" "}
              <button onClick={useMapFrame} className="underline font-medium">
                <Trans context="LandTab, button">Use the map's frame
              </Trans></button>
            </div>
          )}
          {spanBad && (
            <div className="mt-1.5 text-xs text-destructive">
              <Trans context="LandTab, div">Pick a number of metres between {MIN_SPAN_M} and {MAX_SPAN_M}. Most villages sit near{" "}
              {DEFAULT_SPAN_M}.
            </Trans></div>
          )}
          {!spanBad && frameDetail && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              {provider?.detailVariesByPlace
                ? <Trans context="LandTab, picture detail under the span field, source thins out over open country">About {frameDetail.mpp.toFixed(2)} m per pixel, in a picture {frameDetail.pixels} pixels
                  wide. This source holds less detail over open country than over a city, so a narrow frame can come back softer than this.</Trans>
                : <Trans context="LandTab, picture detail under the span field">About {frameDetail.mpp.toFixed(2)} m per pixel, in a picture {frameDetail.pixels} pixels
                  wide.</Trans>}
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground"><Trans context="LandTab, label">Who can see where this is</Trans></label>
          <div className="mt-1.5 space-y-1.5">
            {VISIBILITY.map((v) => (
              <label key={v.id} className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
                <input
                  type="radio"
                  name="land-visibility"
                  checked={visibility === v.id}
                  onChange={() => setVisibility(v.id)}
                  className={`mt-0.5 ${TICK}`}
                />
                <span className="min-w-0 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{i18n._(v.title)}</span> - {i18n._(v.detail)}
                </span>
              </label>
            ))}
          </div>
          {/*
            The spec requires this said in plain words next to the radios. The
            setting is named in a way that invites a founder to assume it covers
            the photograph too, and it does not.
          */}
          <div className="mt-2 rounded-lg border border-notice/40 bg-notice/10 px-3 py-2 text-xs text-foreground">
            <Trans context="LandTab, div">These three settings cover the <strong>coordinates only</strong>. Your aerial picture is
            shown to visitors at every setting, including "Nobody". Use "Remove the picture" below if you
            would rather it were not.
          </Trans></div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            onClick={() => save(parsed?.ok === true && parsed.swap !== "none")}
            disabled={busy !== "" || !parsed?.ok || spanBad}
            className={BTN_PRIMARY}
          >
            {busy === "saving" ? t({ message: "Saving...", context: "LandTab, save button while it works" }) : t({ message: "Save this location", context: "LandTab, save button" })}
          </button>
          <button
            onClick={fetchPicture}
            disabled={busy !== "" || !active?.centre || !provider?.ready}
            className="text-sm border border-border text-muted-foreground rounded-lg px-4 py-2 font-medium disabled:opacity-40"
          >
            {busy === "fetching" ? t({ message: "Fetching...", context: "LandTab, fetch button while it works" }) : t({ message: "Fetch the picture", context: "LandTab, fetch button" })}
          </button>
          {active?.imagery?.url && (
            <button
              onClick={removePicture}
              disabled={busy !== ""}
              className={BTN_DANGER}
            >
              <Trans context="LandTab, button">Remove the picture
            </Trans></button>
          )}
          {/*
            Only on a parcel added after the first. The first one is the
            village's own ground and the server refuses to remove it, so
            offering the button there would be offering a refusal.
          */}
          {slug !== DEFAULT_PARCEL_SLUG && (
            <button
              onClick={removeParcel}
              disabled={busy !== ""}
              className={BTN_DANGER}
            >
              {busy === "removing" ? t({ message: "Removing...", context: "LandTab, remove land button while it works" }) : t({ message: "Remove this piece of land", context: "LandTab, remove land button" })}
            </button>
          )}
        </div>

        {!provider?.providerId && (
          <p className="text-xs text-muted-foreground">
            <Trans context="LandTab, p">No imagery provider is set up for this deployment, so there is nothing to fetch from yet.
            Choose one in Game Mechanics, under Village. Until one is, the map draws its own ground.
          </Trans></p>
        )}
        {provider?.providerId && !provider?.ready && (
          <p className="text-xs text-notice">
            <Trans context="LandTab, p">{provider.providerLabel} is selected and its key is not set, in Admin, Integrations or as{" "}
            {provider.missingEnv} on the host, so there is no key to call it with.
          </Trans></p>
        )}
        {active?.imagery?.error && (
          <p className="text-xs text-destructive"><Trans context="LandTab, p">Last attempt: {active.imagery.error}</Trans></p>
        )}
      </div>

      {active?.imagery?.url && (
        <div className="border border-border rounded-xl p-4">
          <h3 className="font-semibold text-foreground text-sm mb-2"><Trans context="LandTab, h3">The picture the map is drawing</Trans></h3>
          <img
            src={active.imagery.url}
            alt={t({ message: "Aerial photograph of this parcel", context: "LandTab, alt" })}
            className="w-full max-w-lg rounded-lg"
          />
          <p className="text-xs text-muted-foreground mt-1.5">{active.imagery.attribution}</p>
          <p className="text-xs text-muted-foreground mt-2">
            {active.seedFrame
              ? t({ message: "This picture matches the map's own frame, so the map keeps its coastline and place names.", context: "LandTab, note under the picture when its frame is the map's" })
              : t({ message: "This picture sets its own frame. The map measures and places everything against it, and shows none of another place's names.", context: "LandTab, note under the picture when it sets its own frame" })}
          </p>
        </div>
      )}

      <div className="border border-dashed border-border rounded-xl p-4">
        <h3 className="font-semibold text-foreground text-sm"><Trans context="LandTab, h3">Another piece of land</Trans></h3>
        <p className="text-xs text-muted-foreground mt-0.5 mb-2">
          <Trans context="LandTab, p">A village often holds several pieces of land in different places. Each one gets its own map, because
          two pieces of ground far apart share no single honest picture - the map gives you a way to
          jump between them.
        </Trans></p>
        <div className="flex flex-wrap gap-2 items-center">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={t({ message: "North field", context: "LandTab, placeholder" })}
            className="min-h-11 text-sm border border-border bg-background text-foreground rounded-lg px-3 py-2"
          />
          <button
            onClick={addParcel}
            disabled={!newLabel.trim()}
            className={BTN_PRIMARY}
          >
            <Trans context="LandTab, button">Add
          </Trans></button>
          {newLabel.trim() && parcelSlug(newLabel) && (
            <span className="text-xs text-muted-foreground font-mono">/{parcelSlug(newLabel)}</span>
          )}
        </div>
      </div>
    </div>
  );
}

/** The parser's format id, said the way a founder would say it. */
function formatName(format: string): string {
  if (format === "decimal") return i18n._(msg({ message: "a pair of decimal numbers", context: "LandTab, the way the pasted coordinates were read" }));
  if (format === "dms") return i18n._(msg({ message: "degrees, minutes and seconds", context: "LandTab, the way the pasted coordinates were read" }));
  if (format === "google-url") return i18n._(msg({ message: "a Google Maps link", context: "LandTab, the way the pasted coordinates were read" }));
  return format;
}
