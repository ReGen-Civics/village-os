/**
 * The birth-town list, parsed and searched on the member's own device.
 *
 * A birth town only sets the clock: it names the time zone the local birth
 * time is read in. The list comes from `GET /api/gene-keys/places` once and is
 * searched here, so what a member types never leaves their browser. Format:
 * scripts/gen-gene-keys-places.mjs. Line endings are read either way, because
 * a Windows checkout may hand the file back with CRLF.
 */
import { readPlacesText } from "@/lib/geneKeysApi";
import { displayLocale } from "@/lib/displayLocale";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export interface Place {
  name: string;
  /** Lower case, accents folded, for matching. */
  key: string;
  country: string;
  zone: string;
  /** Degrees north and east, from GeoNames; null in a list that does not carry them. For the rising sign only. */
  lat: number | null;
  lon: number | null;
}

export function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function parsePlaces(text: string): Place[] {
  const lines = text.split(/\r?\n/);
  let i = lines[0]?.startsWith("#") ? 1 : 0;
  const zones: string[] = [];
  for (; i < lines.length && lines[i] !== ""; i++) zones.push(lines[i]);
  const out: Place[] = [];
  for (i += 1; i < lines.length; i++) {
    const [name, ascii, country, z, la, lo] = lines[i].split("\t");
    const zone = zones[parseInt(z ?? "", 36)];
    if (!name || !zone) continue;
    const lat = la ? Number(la) : NaN, lon = lo ? Number(lo) : NaN;
    const known = Number.isFinite(lat) && Number.isFinite(lon);
    out.push({ name, key: fold(ascii || name), country, zone, lat: known ? lat : null, lon: known ? lon : null });
  }
  return out;
}

let loading: Promise<Place[]> | null = null;

/** The list, read once per page load and shared by every caller. `path` is a visitor's own door to the same list. */
export function loadPlaces(path?: string): Promise<Place[]> {
  loading ??= readPlacesText(path).then(parsePlaces).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

/** Up to `max` towns whose name, or a word in it, starts with what was typed. Biggest first. */
export function searchPlaces(places: Place[], typed: string, max = 6): Place[] {
  const k = fold(typed.trim());
  if (k.length < 2) return [];
  const out: Place[] = [];
  const seen = new Set<string>();
  for (const p of places) {
    if (out.length >= max) break;
    if (p.key.startsWith(k) || p.key.includes(` ${k}`)) {
      const id = `${p.name}|${p.country}|${p.zone}`;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(p);
      }
    }
  }
  return out;
}

let regions: { locale: string; names: Intl.DisplayNames } | null = null;
export function countryName(code: string): string {
  try {
    const locale = displayLocale("en");
    if (regions?.locale !== locale) regions = { locale, names: new Intl.DisplayNames([locale], { type: "region" }) };
    return regions.names.of(code) ?? code;
  } catch {
    return code;
  }
}

const zoneWords = new Map<string, string>(); // keyed by locale and zone
/** "Mountain Time", or the zone's own city when the browser has no name for it. */
export function zoneName(zone: string): string {
  const locale = displayLocale("en");
  const key = `${locale}|${zone}`;
  const known = zoneWords.get(key);
  if (known) return known;
  const city = zone.split("/").pop()?.replace(/_/g, " ") ?? zone;
  let label = i18n._(msg({ message: `${city} time`, context: "birth place, the time zone named by its city when the browser has no name for it" }));
  try {
    const part = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "longGeneric" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName");
    if (part && !part.value.startsWith("GMT")) label = part.value;
  } catch {
    // An unknown zone keeps the city label.
  }
  zoneWords.set(key, label);
  return label;
}
