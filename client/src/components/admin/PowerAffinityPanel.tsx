/**
 * Which character suits which power: the village's own map.
 *
 * ── WHAT THIS EDITS ───────────────────────────────────────────────────────
 *
 * Every power the village hands out by appointment down the side, and every
 * class it has across the top. A tick says the power suits that class. A member
 * who reaches Contributor and plays a ticked class sees the power marked as
 * suiting them on their profile, and each class card on the character select
 * lists the powers ticked for it. It recommends and permits nothing: the
 * capability gate never reads this map, so a tick hands nobody a power.
 *
 * The platform ships a suggestion (shared/powerAffinity.ts, Rye's ruling of
 * 2026-09-09). A power this village never touched follows it, so a better
 * suggestion later still reaches the village. A power changed here is the
 * village's own from then on, and its row says so, with the one control that
 * hands it back to the platform.
 *
 * ── A TICK SAVES AT ONCE, AND PUTS ITSELF BACK WHEN THE SERVER SAYS NO ────
 *
 * The contract `ArchetypesPanel`'s reorder keeps: the box moves when it is
 * pressed, one power goes to the server, and a refusal puts that row back and
 * says why. The revert touches only the row that failed, so a save on another
 * row that landed in between is never undone by it. One request per power at a
 * time, held by a ref, so a second press cannot race the first and leave the
 * server holding the older list.
 *
 * ── THE ROWS HOLD STILL ────────────────────────────────────────────────────
 *
 * The powers that carry a class, a suggestion or a decision lead the table, and
 * that order is taken when the table LOADS. It used to be re-sorted on every
 * render, so a power's first tick made it "decided" and lifted its row into the
 * top group, and the founder's second click landed on whichever neighbour slid
 * into its place and saved the wrong power. A save never moves a row now.
 *
 * ── THE COLUMNS FOLLOW THE CLASSES PANEL ───────────────────────────────────
 *
 * `castOrder` is the order the classes panel above is showing. Its reorder is
 * optimistic, so the reload it triggers can read the old order back from the
 * server. The columns sort by `castOrder` whatever the server sent, and a tick
 * saves its list in that same order, which is the order "Suits A and B" prints
 * in on a member's profile.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { Trans, useLingui } from "@lingui/react/macro";

/** One class as the server names it today. */
interface ClassName {
  key: string;
  name: string;
}

/** One power as `GET /api/admin/power-affinity` sends it. */
interface PowerRow {
  key: string;
  label: string;
  /** The classes it suits in this village now. */
  classes: string[];
  /** What the platform suggests. */
  suggested: string[];
  /** True when this village changed it. */
  decided: boolean;
  /** False when its module is off here. */
  live: boolean;
  /** False when this village's own ladder opens it, so no member is recommended it. Absent from an older server. */
  entrusted?: boolean;
}

interface Affinity {
  classes: ClassName[];
  powers: PowerRow[];
}

const quietBtnCls =
  "mt-1 min-h-[44px] px-2.5 text-xs rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-teal-deep";

/** The server's sentence, or an honest line naming the status. Same reasoning as ArchetypesPanel. */
async function sentenceFor(res: Response, fallback: string, withStatus: (said: string, status: number) => string): Promise<string> {
  const body = await res.json().catch(() => null);
  if (body && typeof body === "object") return refusal(body, withStatus(fallback, res.status));
  return withStatus(fallback, res.status);
}

/** "The Architect", "The Architect and The Storyteller", "A, B and C". */
function namesOf(keys: readonly string[], classes: readonly ClassName[]): string {
  const names = keys.map((k) => classes.find((c) => c.key === k)?.name ?? k);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The row order for one load: powers carrying a class, a suggestion or a decision first, each group in the server's order. */
function orderOf(powers: readonly PowerRow[]): string[] {
  const carries = (p: PowerRow) => p.classes.length > 0 || p.suggested.length > 0 || p.decided;
  return [...powers.filter(carries), ...powers.filter((p) => !carries(p))].map((p) => p.key);
}

/** The rows in the order taken at load, with any row that order has not seen kept at the end. */
function inOrder(powers: readonly PowerRow[], order: readonly string[]): PowerRow[] {
  const placed = order.map((key) => powers.find((p) => p.key === key)).filter((p): p is PowerRow => !!p);
  return [...placed, ...powers.filter((p) => order.indexOf(p.key) < 0)];
}

/** The classes in the order the classes panel shows them, with any it does not list kept at the end. */
function columnsOf(classes: readonly ClassName[], castOrder: readonly string[]): ClassName[] {
  const placed = castOrder.map((key) => classes.find((c) => c.key === key)).filter((c): c is ClassName => !!c);
  return [...placed, ...classes.filter((c) => castOrder.indexOf(c.key) < 0)];
}

const readable = (d: any): d is Affinity => !!d && Array.isArray(d.classes) && Array.isArray(d.powers);

/** An id a checkbox can be found by. The keys are this panel's to read, never to choose, so they are flattened. */
const boxId = (powerKey: string, classKey: string): string =>
  `affinity-${powerKey}-${classKey}`.replace(/[^A-Za-z0-9_-]/g, "-");

export default function PowerAffinityPanel({
  password,
  castKey,
  castOrder = [],
}: {
  password: string;
  /** Changes when a class is added, renamed or moved in the panel above, which reloads the table. */
  castKey: string;
  /** The class keys in the order the classes panel shows them right now. */
  castOrder?: readonly string[];
}) {
  const { t } = useLingui();
  const withStatus = (said: string, status: number) => t({ message: `${said} (status ${status})`, context: "power affinity, a failed call with its status" });
  const [data, setData] = useState<Affinity | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [loadError, setLoadError] = useState("");
  const [said, setSaid] = useState("");
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const inFlight = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/power-affinity`, { headers: authHeaders(password) });
      if (!res.ok) {
        setLoadError(await sentenceFor(res, t({ message: "The powers did not load", context: "power affinity, the table would not load" }), withStatus));
        return;
      }
      const d = await res.json().catch(() => null);
      if (!readable(d)) {
        setLoadError(t({ message: "The powers did not load. The server sent something this panel cannot read.", context: "power affinity, the table came back unreadable" }));
        return;
      }
      setLoadError("");
      setData({ classes: d.classes, powers: d.powers });
      setOrder(orderOf(d.powers));
    } catch {
      setLoadError(t({ message: "The powers did not load. The server did not answer.", context: "power affinity, the table never arrived" }));
    }
  }, [password, t]);

  // `castKey` changes when a class is added, renamed or moved in the panel
  // above, so the table follows the cast without a page reload.
  useEffect(() => {
    void load();
  }, [load, castKey]);

  // A row handed back to the platform loses the button that did it, and focus
  // would fall to the page. It goes to the first box of that same row instead.
  useEffect(() => {
    if (!focusRow || !data) return;
    const first = columnsOf(data.classes, castOrder)[0];
    if (first) document.getElementById(boxId(focusRow, first.key))?.focus();
    setFocusRow(null);
  }, [focusRow, data, castOrder]);

  const putRow = (row: PowerRow) =>
    setData((cur) => (cur ? { ...cur, powers: cur.powers.map((p) => (p.key === row.key ? row : p)) } : cur));

  /** Save one power's classes, or `null` to hand it back to the platform. */
  const send = async (power: PowerRow, classes: string[] | null) => {
    if (inFlight.current.has(power.key)) return;
    inFlight.current.add(power.key);
    if (classes !== null) putRow({ ...power, classes, decided: true });
    try {
      const res = await fetch(`${API_BASE}/admin/power-affinity/${encodeURIComponent(power.key)}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ classes }),
      });
      if (!res.ok) {
        putRow(power);
        const sentence = await sentenceFor(res, t({ message: `${power.label} did not save`, context: "power affinity, a save that was refused" }), withStatus);
        toast.error(sentence);
        setSaid(sentence);
        return;
      }
      const d = await res.json().catch(() => null);
      if (!readable(d)) {
        // Saved, with an echo this panel cannot read: read the whole table again.
        await load();
        return;
      }
      // The server's rows, drawn in the order already on screen.
      setData({ classes: d.classes, powers: d.powers });
      if (classes === null) setFocusRow(power.key);
      const now = d.powers.find((p) => p.key === power.key)?.classes ?? [];
      const powerName = power.label;
      const suitedTo = namesOf(now, d.classes);
      setSaid(
        now.length
          ? t({ message: `${powerName} now suits ${suitedTo}.`, context: "power affinity, said after a save" })
          : t({ message: `${powerName} now suits no class.`, context: "power affinity, said after a save" }),
      );
    } catch {
      putRow(power);
      const sentence = t({ message: `${power.label} did not save. The server did not answer.`, context: "power affinity, a save that never arrived" });
      toast.error(sentence);
      setSaid(sentence);
    } finally {
      inFlight.current.delete(power.key);
    }
  };

  /** Tick or untick one class, keeping the list in the columns' own order. */
  const toggle = (power: PowerRow, classKey: string) => {
    if (!data) return;
    const next = power.classes.includes(classKey)
      ? power.classes.filter((k) => k !== classKey)
      : columnsOf(data.classes, castOrder)
          .map((c) => c.key)
          .filter((k) => k === classKey || power.classes.includes(k));
    void send(power, next);
  };

  if (!data && !loadError) return null;
  const columns = data ? columnsOf(data.classes, castOrder) : [];

  return (
    <section aria-labelledby="power-affinity-h" className="mt-6 border-t border-gray-100 pt-4">
      <h4 id="power-affinity-h" className="text-sm font-semibold text-gray-900 mb-1">
        <Trans context="PowerAffinityPanel, h4">Which powers suit each class
      </Trans></h4>
      <p className="text-xs text-gray-500 mb-2">
        <Trans context="PowerAffinityPanel, p">A tick says a power suits that class. A member who reaches Contributor and plays a ticked class sees the
        power marked as suiting them, and each class card lists its powers. A tick hands nobody a power: the village
        still entrusts every one of these through a role or a badge.
      </Trans></p>
      <p className="text-[11px] text-gray-500 mb-4">
        <Trans context="PowerAffinityPanel, p">The platform suggests a class for some powers, and a power you have not changed follows that suggestion. Once
        you change one, it stays as you left it until you hand it back.
      </Trans></p>

      {/* A STATUS, and never an alert. This panel sits low on a long setup page,
          and an assertive alert announces over whatever the founder is doing
          elsewhere on it. It also made this panel the page's second alert, which
          is what turned Admin.fiatCurrency's refusal test red on #267: a page-wide
          query for the one alert found two. */}
      {loadError ? (
        <p role="status" className="text-sm text-red-600 border border-red-200 rounded-lg p-3 mb-4">
          {loadError}
        </p>
      ) : null}

      <p aria-live="polite" className="sr-only">
        {said}
      </p>

      {data ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">
              <Trans context="PowerAffinityPanel, caption">Powers down the side and classes across the top. A tick means the power suits that class.
            </Trans></caption>
            <thead>
              <tr>
                <th scope="col" className="py-2 pr-3 text-left text-xs font-medium text-gray-700">
                  <Trans context="PowerAffinityPanel, th">Power
                </Trans></th>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className="px-1 py-2 text-center text-xs font-medium text-gray-700">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {inOrder(data.powers, order).map((p) => (
                <tr key={p.key} className="border-t border-gray-100 align-top">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    <span className="block text-gray-900">{p.label}</span>
                    <span className="block text-[11px] text-gray-500">
                      {p.decided
                        ? t({ message: "Your village's choice.", context: "power affinity, a power this village decided" })
                        : p.suggested.length
                          ? t({ message: `The platform suggests ${namesOf(p.suggested, data.classes)}.`, context: "power affinity, a power the platform suggested for" })
                          : t({ message: "No suggestion from the platform.", context: "power affinity, a power with no platform suggestion" })}
                      {p.live ? "" : ` ${t({ message: "Its module is off here, so no member sees this yet.", context: "power affinity, a power whose module is off" })}`}
                      {p.live && p.entrusted === false
                        ? ` ${t({ message: "This village's ladder opens it, so no member is recommended it.", context: "power affinity, a power the ladder opens" })}`
                        : ""}
                    </span>
                    {p.decided ? (
                      <button type="button" className={quietBtnCls} onClick={() => void send(p, null)}>
                        {p.suggested.length ? t({ message: "Use the platform's suggestion", context: "power affinity, button that hands a power back to the platform" }) : t({ message: "Clear your choice", context: "power affinity, button that clears this village's choice" })}
                      </button>
                    ) : null}
                  </th>
                  {columns.map((c) => (
                    <td key={c.key} className="px-1 py-2 text-center">
                      <label className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center">
                        <input
                          id={boxId(p.key, c.key)}
                          type="checkbox"
                          checked={p.classes.includes(c.key)}
                          onChange={() => toggle(p, c.key)}
                          aria-label={t({ message: `${p.label}: suits ${c.name}`, context: "power affinity, checkbox: a power suits a class" })}
                          className="h-4 w-4 accent-teal-deep"
                        />
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
