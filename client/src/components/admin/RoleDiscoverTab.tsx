/**
 * THE DISCOVER MAPPING, in Admin (role journey, lane L3, decision D26).
 *
 * Which characters a Human Design type or a Gene Keys profile line points a
 * newcomer toward on the role draft board. The village sets it; the platform
 * ships none, so a village that saves nothing here gets no suggestions. Saved
 * through PUT /api/governance/role-discover/mapping, which asks for the power
 * `org.decide` and refuses everybody else.
 *
 * The mapping holds no person's data: it is a table of types and lines to
 * characters, and what a person's own type is stays in their browser.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { ChevronDown } from "lucide-react";
import { TICK } from "@/components/journey/look";
import { usePhoneWidth } from "@/components/calendar/CalendarNotes";
import { toast } from "sonner";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import type { SaveChange } from "@/lib/unsavedChanges";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { HD_TYPES } from "@shared/geneKeys";
import { EMPTY_MAPPING, parseMapping, type DiscoverMapping } from "@shared/roleDiscover";

const URL_ = `${API_BASE}/governance/role-discover/mapping`;
const LINES = ["1", "2", "3", "4", "5", "6"] as const;

type Group = "humanDesign" | "lines";

export default function RoleDiscoverTab({ password }: { password: string }) {
  const { t } = useLingui();
  const phone = usePhoneWidth();
  const [cast, setCast] = useState<Array<{ key: string; name: string }>>([]);
  const [mapping, setMapping] = useState<DiscoverMapping>(EMPTY_MAPPING);
  const [loaded, setLoaded] = useState(false);
  const [base, setBase] = useState<DiscoverMapping>(EMPTY_MAPPING);

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/archetypes`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => live && Array.isArray(d) && setCast(d.filter((a: any) => a && typeof a.key === "string").map((a: any) => ({ key: a.key, name: String(a.name ?? a.key) }))))
      .catch(() => {});
    fetch(URL_)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live) { setBase(parseMapping(d?.mapping)); setMapping(parseMapping(d?.mapping)); } })
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, []);

  const toggle = (group: Group, row: string, key: string) =>
    setMapping((m) => {
      const have = m[group][row] ?? [];
      const next = have.includes(key) ? have.filter((k) => k !== key) : [...have, key];
      const table = { ...m[group] };
      if (next.length) table[row] = next;
      else delete table[row];
      return { ...m, [group]: table };
    });

  /** One change a row: a type or a line whose characters differ, whatever order they were ticked in. */
  const names = (m: DiscoverMapping, group: Group, row: string) => cast.filter((c) => (m[group][row] ?? []).includes(c.key)).map((c) => c.name).join(", ");
  const lineWord = (r: string) => t({ message: `Line ${r}`, context: "role discover admin" });
  const changes: SaveChange[] = ([["humanDesign", HD_TYPES], ["lines", LINES]] as const).flatMap(([group, rows]) =>
    rows.filter((row) => names(base, group, row) !== names(mapping, group, row)).map((row) => ({
      label: group === "lines" ? lineWord(row) : row, was: names(base, group, row), now: names(mapping, group, row), at: `rd-${group}-${row}`,
    })),
  );

  const save = async (): Promise<SaveResult> => {
    const sent = mapping;
    try {
      const res = await fetch(URL_, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ mapping: sent }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, reason: refusal(body, t`That did not save.`) };
      const kept = parseMapping(body?.mapping);
      setBase(kept);
      // Ticked again while it was sent: that stays, and is still waiting.
      setMapping((now) => (now === sent ? kept : now));
      toast.success(t`Saved. The role draft board now uses this.`);
      return { ok: true };
    } catch {
      return { ok: false, reason: t`That did not save.` };
    }
  };

  /*
   * Each type or line folds (admin phone pass, 7 Dec 2026): eleven rows of ticks open at once made a long, ragged
   * page. Shut on a phone and open on a wide screen; a shut row still names the characters ticked under it. Inside,
   * the label runs full width and the ticks sit two to a row.
   */
  const table = (group: Group, rows: readonly string[], label: (r: string) => string) => (
    <div className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
      {rows.map((row) => {
        const ticked = cast.filter((c) => (mapping[group][row] ?? []).includes(c.key)).map((c) => c.name);
        return (
          <fieldset key={row} className="min-w-0 p-0">
            <legend className="sr-only">{label(row)}</legend>
            <details key={phone ? "phone" : "wide"} open={!phone} className="group" data-rd-row={row}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{label(row)}</span>
                  {ticked.length > 0 && <span className="block truncate text-xs text-muted-foreground">{ticked.join(", ")}</span>}
                </span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div id={`rd-${group}-${row}`} className="grid grid-cols-2 gap-x-4 px-3 pb-2">
                {cast.map((c) => (
                  <label key={c.key} className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-foreground">
                    <input type="checkbox" className={TICK} checked={(mapping[group][row] ?? []).includes(c.key)} onChange={() => toggle(group, row, c.key)} />
                    <span className="min-w-0 break-words">{c.name}</span>
                  </label>
                ))}
              </div>
            </details>
          </fieldset>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-4xl space-y-6">
      <header>
        <h2 className="font-display text-2xl font-bold text-foreground">{t`Human Design and Gene Keys on the role draft board`}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t`Choose which characters a type or a profile line points a newcomer toward. They see these as suggestions they can add or ignore. Their own chart stays in their browser and is never sent. Leave everything unticked and the board suggests nothing.`}
        </p>
      </header>
      {!loaded ? (
        <p className="text-sm text-muted-foreground">{t({ message: "Loading…", context: "role discover admin" })}</p>
      ) : cast.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t`This village has no characters yet, so there is nothing to point toward.`}</p>
      ) : (
        <>
          <section aria-labelledby="rd-types">
            <h3 id="rd-types" className="font-display text-lg font-bold text-foreground">{t({ message: "Human Design types", context: "role discover admin" })}</h3>
            {table("humanDesign", HD_TYPES, (r) => r)}
          </section>
          <section aria-labelledby="rd-lines">
            <h3 id="rd-lines" className="font-display text-lg font-bold text-foreground">{t({ message: "Profile lines", context: "role discover admin" })}</h3>
            {table("lines", LINES, lineWord)}
          </section>
          <SaveBar count={changes.length} changes={() => changes} onSave={save} onDiscard={() => setMapping(base)} what={t`Human Design and Gene Keys on the role draft board`} />
        </>
      )}
    </div>
  );
}
