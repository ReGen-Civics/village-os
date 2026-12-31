/**
 * WHAT A HANDS-ON QUEST ASKS, set by the hands that edit the quest (build days
 * S5, spec US5). The founder's door to `PUT /api/admin/quests/:id/safety`:
 * without it the route was reachable only by curl (check-admin-reach).
 *
 * No quest asks an age unless the village turns minimum ages on (Rye,
 * 2026-11-09: families are encouraged; Amora ships with them off). While they
 * are on, a quest can ask 16 or 18, the two ages a band can answer. Only
 * earned or granted badges are offered, because a badge members give
 * themselves gates nothing. After a save the editor says how many open claims the new rules now
 * refuse, so whoever changed them sees who it affects (spec R3).
 *
 * Admin is a light-only workspace by ruling (2026-09-04): fixed grays here.
 */
import { useEffect, useId, useState } from "react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import { MINIMUM_AGE_CHOICES } from "@shared/ageBands";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { changedKeys, type SaveChange } from "@/lib/unsavedChanges";
import { named } from "./questName";
import { API_BASE, authHeaders } from "./adminApi";

interface Badge {
  id: string;
  name: string;
  kind: string;
  active?: boolean | number;
}
type Rules = {
  physical: boolean;
  minAge: string;
  requiredBadges: string[];
  safetyNote: string;
  estimateHours: string;
};

const EMPTY: Rules = { physical: false, minAge: "", requiredBadges: [], safetyNote: "", estimateHours: "" };

export default function QuestSafetyEditor({ questId, quest, password }: { questId: string; quest?: string; password: string }) {
  const { t } = useLingui();
  const [rules, setRules] = useState<Rules | null>(null);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [base, setBase] = useState<Rules | null>(null);
  const id = useId();
  const [refused, setRefused] = useState<number | null>(null);
  const [agesOn, setAgesOn] = useState(false);

  useEffect(() => {
    let gone = false;
    fetch(`${API_BASE}/game/quests/${encodeURIComponent(questId)}/safety`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (gone) return;
        setAgesOn(d?.minimumAgesOn === true);
        const read: Rules =
          d && typeof d === "object"
            ? {
                physical: d.physical === true,
                // The quest's own choice, kept while the village has minimum ages off.
                minAge: d.minAgeChosen == null ? "" : String(d.minAgeChosen),
                requiredBadges: Array.isArray(d.requiredBadges) ? d.requiredBadges.map((b: any) => String(b?.id ?? b)) : [],
                safetyNote: typeof d.safetyNote === "string" ? d.safetyNote : "",
                estimateHours: d.estimateHours == null ? "" : String(d.estimateHours),
              }
            : EMPTY;
        setBase(read);
        setRules(read);
      })
      .catch(() => { if (!gone) { setBase(EMPTY); setRules(EMPTY); } });
    fetch(`${API_BASE}/admin/badges`, { headers: authHeaders(password) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (gone) return;
        const list: Badge[] = Array.isArray(d?.badges) ? d.badges : [];
        setBadges(list.filter((b) => (b.kind === "earned" || b.kind === "granted") && b.active !== false && b.active !== 0));
      })
      .catch(() => !gone && setBadges([]));
    return () => {
      gone = true;
    };
  }, [questId, password]);

  if (!rules) return null;
  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

  const failed = t({ message: "That did not save. Try again.", context: "admin quest safety" });
  const changed = changedKeys(base, rules);
  const badgeNames = (ids: string[]) => ids.map((b) => badges.find((x) => x.id === b)?.name ?? b).join(", ");
  const changes = (): SaveChange[] =>
    changed.map((k) => {
      const at = `${id}-${k}`;
      const [was, now] = [base ?? EMPTY, rules];
      const yes = t({ message: "Yes", context: "admin quest safety, in the list of changes" });
      const no = t({ message: "No", context: "admin quest safety, in the list of changes" });
      const age = (a: string) => (a ? t({ message: `${a} and older`, context: "admin quest safety" }) : t({ message: "Open to every age", context: "admin quest safety" }));
      if (k === "physical") return { at, label: t({ message: "Hands-on quest on site", context: "admin quest safety" }), was: was.physical ? yes : no, now: now.physical ? yes : no };
      if (k === "minAge") return { at, label: t({ message: "Minimum age", context: "admin quest safety" }), was: age(was.minAge), now: age(now.minAge) };
      if (k === "requiredBadges") return { at, label: t({ message: "Badges a member needs", context: "admin quest safety" }), was: badgeNames(was.requiredBadges), now: badgeNames(now.requiredBadges) };
      if (k === "estimateHours") return { at, label: t({ message: "Hours it takes", context: "admin quest safety" }), was: was.estimateHours, now: now.estimateHours };
      return { at, label: t({ message: "Safety note, shown as written", context: "admin quest safety" }), was: was.safetyNote, now: now.safetyNote };
    });

  const save = async (): Promise<SaveResult> => {
    const sent = rules;
    setRefused(null);
    try {
      const res = await fetch(`${API_BASE}/admin/quests/${encodeURIComponent(questId)}/safety`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          physical: rules.physical,
          minAge: rules.minAge.trim() === "" ? null : Number(rules.minAge),
          requiredBadges: rules.requiredBadges,
          safetyNote: rules.safetyNote.trim() === "" ? null : rules.safetyNote,
          estimateHours: rules.estimateHours.trim() === "" ? null : Number(rules.estimateHours),
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, reason: d?.error ?? failed };
      setBase(sent);
      toast.success(t({ message: "Safety saved", context: "admin quest safety" }));
      setRefused(Array.isArray(d?.openClaimsNowRefused) ? d.openClaimsNowRefused.length : 0);
      return { ok: true };
    } catch {
      return { ok: false, reason: failed };
    }
  };

  const toggleBadge = (id: string, on: boolean) =>
    setRules({ ...rules, requiredBadges: on ? [...rules.requiredBadges, id] : rules.requiredBadges.filter((b) => b !== id) });

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input id={`${id}-physical`} type="checkbox" checked={rules.physical} onChange={(e) => setRules({ ...rules, physical: e.target.checked })} />
        <Trans context="admin quest safety">Hands-on quest on site</Trans>
      </label>
      <div className="grid sm:grid-cols-2 gap-2">
        {agesOn ? (
          <label className="text-xs text-gray-500">
            <Trans context="admin quest safety">Minimum age</Trans>
            <select id={`${id}-minAge`} value={rules.minAge} onChange={(e) => setRules({ ...rules, minAge: e.target.value })} className={`${inputCls} w-full mt-1`}>
              <option value="">{t({ message: "Open to every age", context: "admin quest safety" })}</option>
              {MINIMUM_AGE_CHOICES.map((a) => (
                <option key={a} value={String(a)}>
                  {t({ message: `${a} and older`, context: "admin quest safety" })}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="text-xs text-gray-500">
          <Trans context="admin quest safety">Hours it takes</Trans>
          <input id={`${id}-estimateHours`} inputMode="decimal" value={rules.estimateHours} onChange={(e) => setRules({ ...rules, estimateHours: e.target.value })} className={`${inputCls} w-full mt-1`} />
        </label>
      </div>
      {!agesOn ? (
        <p className="text-sm text-gray-700">
          <Trans context="admin quest safety">
            Every quest is open to every age, and families are welcome. A village that wants minimum ages turns on Let quests ask a minimum age in Settings, under Quests.
          </Trans>
        </p>
      ) : null}
      {badges.length ? (
        <fieldset id={`${id}-requiredBadges`}>
          <legend className="text-xs text-gray-500">
            <Trans context="admin quest safety">Badges a member needs</Trans>
          </legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {badges.map((b) => (
              <label key={b.id} className="flex items-center gap-1.5 text-sm text-gray-700">
                <input type="checkbox" checked={rules.requiredBadges.includes(b.id)} onChange={(e) => toggleBadge(b.id, e.target.checked)} />
                {b.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="block text-xs text-gray-500">
        <Trans context="admin quest safety">Safety note, shown as written</Trans>
        <textarea id={`${id}-safetyNote`} value={rules.safetyNote} onChange={(e) => setRules({ ...rules, safetyNote: e.target.value })} rows={2} className={`${inputCls} w-full mt-1 resize-y`} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {refused ? (
          <p role="status" className="text-sm text-gray-700">
            <Plural
              value={refused}
              one="# open claim on this quest no longer meets these rules. Talk with whoever holds it."
              other="# open claims on this quest no longer meet these rules. Talk with whoever holds them."
            />
          </p>
        ) : null}
      </div>
      <SaveBar count={changed.length} changes={changes} onSave={save} onDiscard={() => setRules(base)} what={named(quest, t({ message: "Safety on site", context: "admin quest safety, the name on the save bar" }))} />
    </div>
  );
}
