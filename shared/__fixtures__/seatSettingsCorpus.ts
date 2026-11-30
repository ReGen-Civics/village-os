/**
 * A CORPUS OF SEAT SETTINGS, GOOD AND BAD, for the tests that hold parseSeatSettings' answers still (lane ES-A,
 * 27 Nov 2026: its refusals carry a code). Built from every platform preset: each preset as it is, then each field
 * it holds, at any depth, swapped for each of a set of wrong values, then the keys that are never terms, then the
 * shapes a whole settings object can arrive in, then a few cases the swaps cannot reach. Pure and deterministic.
 */
import { SEAT_PRESETS, WHOLE_PRESETS, applyWholePreset } from "../seatPresets";
import { LIMITS, SETTINGS_GROUPS } from "../seatSettings";

/** Values a field should not take, one of each kind a reader checks. */
const WRONG: readonly unknown[] = [
  "",
  "  ",
  "words",
  "x".repeat(LIMITS.noteChars + 1),
  "Pay to acct 1234 5678 9012",
  "GB29 NWBK 6016 1331 9268 19",
  "Top 3 members by tasks",
  0,
  -1,
  1.5,
  10_000,
  Number.MAX_SAFE_INTEGER,
  true,
  null,
  [],
  ["x", "x"],
  {},
  { nope: 1 },
  "2026-02-30",
  "25:61",
  "zz",
  "XQZ",
  "Not/A Zone!",
];

type Json = unknown;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Every path to a leaf or a container inside `v`, as key lists. */
function paths(v: Json, at: (string | number)[] = []): (string | number)[][] {
  const out: (string | number)[][] = at.length ? [at] : [];
  if (Array.isArray(v)) v.forEach((x, i) => out.push(...paths(x, [...at, i])));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) out.push(...paths(x, [...at, k]));
  return out;
}

function setAt(root: Json, path: (string | number)[], value: unknown): Json {
  const copy = clone(root) as Record<string | number, unknown>;
  let node = copy as Record<string | number, unknown>;
  for (const k of path.slice(0, -1)) node = node[k] as Record<string | number, unknown>;
  node[path[path.length - 1]] = value;
  return copy;
}

/** Each case: a raw value for parseSeatSettings, and whether it is a new write. */
export interface CorpusCase {
  raw: unknown;
  newWrite: boolean;
}

export function seatSettingsCorpus(): CorpusCase[] {
  const raws: unknown[] = [];
  // Whole presets, as stored.
  const wholes = WHOLE_PRESETS.map((w) => applyWholePreset(null, w) as Json);
  raws.push(...wholes);
  // Each group preset alone, and each field in it swapped for each wrong value.
  for (const preset of SEAT_PRESETS) {
    const base = { v: 1, [preset.group]: clone(preset.values) };
    raws.push(base);
    for (const path of paths(base[preset.group])) {
      for (const bad of WRONG) raws.push(setAt(base, [preset.group, ...path], bad));
    }
    raws.push({ v: 1, [preset.group]: { ...clone(preset.values), nope: 1, voice: 1, commitmentPct: 50, deferredPct: 10, tokenSlug: "x" } });
    raws.push({ v: 1, [preset.group]: "not a group" });
  }
  // A whole set with each top-level key wrong.
  const whole = wholes[0] as Record<string, unknown>;
  for (const k of ["v", "presets", "words", ...SETTINGS_GROUPS]) for (const bad of WRONG) raws.push({ ...clone(whole), [k]: bad });
  raws.push({ ...clone(whole), voiceWeight: 2, tokenPerCycle: 1, commitment: 1, somethingElse: true });
  // Shapes a whole settings object can arrive in.
  raws.push(undefined, null, "settings", 5, [], [1], { v: 2 });
  // What the swaps above cannot reach on their own.
  raws.push(
    { v: 1, term: { kind: "fixed", endsOn: "2027-01-01", lengthMoons: 3 } },
    { v: 1, pay: { kind: "range", currency: "USD", amountMinor: 100 } },
    { v: 1, pay: { kind: "range", currency: "USD", minMinor: 500, maxMinor: 100 } },
    { v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: 100, minMinor: 1, maxMinor: 2 } },
    { v: 1, pay: { kind: "none", amountMinor: 100 } },
    { v: 1, pay: { kind: "tbd", amountMinor: 100 } },
    { v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: 100, shape: [{ label: "a", pct: 60 }, { label: "b", pct: 60 }] } },
    { v: 1, quests: { perMoonMin: 5, perMoonMax: 2 } },
    { v: 1, quests: { doneWhenRequired: false } },
    { v: 1, rhythm: { gatherings: Array.from({ length: LIMITS.gatherings + 1 }, () => ({ label: "Circle", weekday: 1, time: "09:30" })) } },
    { v: 1, rhythm: { gatherings: [{ label: "Circle", time: "09:30" }, { label: "Circle", weekday: 1 }] } },
    { v: 1, rhythm: { quietDays: [0, 0] } },
    { v: 1, scoreboard: { measures: Array.from({ length: LIMITS.scoreMeasures + 1 }, (_, i) => ({ label: `m${i}` })) } },
    { v: 1, scoreboard: { measures: [{ label: "Beds planted", countedBy: "not-a-sign" }] } },
    { v: 1, presets: [{ group: "term", presetId: "platform:a", presetVersion: 1 }, { group: "term", presetId: "platform:b", presetVersion: 1 }] },
    { v: 1, presets: [{ group: "term", presetId: "Not An Id!", presetVersion: "one" }] },
    { v: 1, pay: { kind: "fixed", currency: "XQZ", amountMinor: 100 } },
    { v: 1, pay: { kind: "fixed", currency: "zz", amountMinor: 100 } },
    { v: 1, pay: { kind: "fixed", currency: 5, amountMinor: 100 } },
    { v: 1, clocks: { commitmentPct: 55 } },
    { v: 1, clocks: { commitmentPct: "half" } },
    { v: 1, rhythm: { tz: "Not/A Zone!" } },
    { v: 1, rhythm: { tz: 5 } },
    { v: 1, words: { term: "Until the season ends.", nope: "x" } },
  );
  return raws.flatMap((raw) => [
    { raw, newWrite: false },
    { raw, newWrite: true },
  ]);
}
