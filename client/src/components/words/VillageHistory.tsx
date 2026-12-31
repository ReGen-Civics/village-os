/**
 * WHAT THE VILLAGE'S OWN WORDS SAID BEFORE (docs/EDIT_WORDS_SPEC.md section 14): every change made to them with Edit words,
 * newest first, with Put back on each one, and the library of the village's writing choices as a file. Put back writes through
 * the record's own route like any other save, and only while the words still say what this change left them saying.
 */
import { useCallback, useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { BTN_SECONDARY, HINT, NOTE, TILE } from "@/components/journey/look";
import { gameFetch } from "@/lib/gameApi";
import { getVillageChanges, keepVillageChange, type VillageChange } from "./wordsApi";
import { saveVillageText, type VillagePlace } from "./villageText";
import { VILLAGE_SOURCES } from "./villageSources";
import { useVillageRefusals } from "./VillageWords";

/** The piece of the record a change was made to, read as it stands now, or null when it is gone or is no longer changed from here. */
export async function placeOf(c: Pick<VillageChange, "placeId" | "locale">, path: string): Promise<VillagePlace | null> {
  const kind = c.placeId.split(":")[0];
  const source = VILLAGE_SOURCES.find(s => s.id === (kind === "page" ? "pages" : kind));
  const places = (await source?.load({ path, locale: c.locale, keep: c.placeId }).catch(() => [])) ?? [];
  const place = places.find(p => p.id === c.placeId);
  return place && !place.door ? place : null;
}

export default function VillageHistory() {
  const { t, i18n } = useLingui();
  const refusals = useVillageRefusals();
  const [rows, setRows] = useState<VillageChange[] | null>(null);
  const [busy, setBusy] = useState("");
  const [said, setSaid] = useState("");
  const [problem, setProblem] = useState("");

  const read = useCallback(async () => {
    const told = await getVillageChanges();
    if (told.ok) setRows(told.data.changes);
    else {
      setRows([]);
      setProblem(told.error);
    }
  }, []);
  useEffect(() => void read(), [read]);

  const putBack = async (c: VillageChange) => {
    setBusy(c.id);
    setSaid("");
    setProblem("");
    const place = await placeOf(c, c.pagePath);
    const told = !place ? { ok: false as const, why: "unread" as const } : place.raw !== c.after ? { ok: false as const, why: "moved" as const } : await saveVillageText({ ...place, optional: true }, c.before);
    if (told.ok) {
      await keepVillageChange({ placeId: c.placeId, where: c.where, locale: c.locale, before: c.after, after: told.kept, reason: "", pagePath: c.pagePath });
      setSaid(t({ message: "Put back. Everyone reads the earlier words now.", context: "edit words: after a change to the village's own words was put back from the history" }));
      await read();
    } else if ("error" in told) setProblem(told.error);
    else
      setProblem(
        told.why === "moved"
          ? t({ message: "These words have changed again since, so there is nothing to put back here. Look for the newest change to them.", context: "edit words: a change in the history that a later one has written over" })
          : refusals(told.why)
      );
    setBusy("");
  };

  const download = async () => {
    setBusy("file");
    setProblem("");
    const res = await gameFetch("/api/words-desk/library").catch(() => null);
    if (res?.ok) {
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "writing-choices.jsonl";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else setProblem(t({ message: "The library could not be read. Try again.", context: "edit words: the file of writing choices did not download" }));
    setBusy("");
  };

  return (
    <div className="flex flex-col gap-3" data-words-village-history="">
      <div className={`${TILE} flex flex-col gap-2`}>
        <p className={NOTE}>
          {t({
            message: "Every change of wording teaches how your village writes. Download the library: each choice before and after, and why. It names nobody, and leaves out the camp's and the investors' words.",
            context: "edit words: what the file of the village's writing choices holds",
          })}
        </p>
        <button type="button" disabled={busy !== ""} onClick={() => void download()} className={`${BTN_SECONDARY} self-start`}>
          {t({ message: "Download our writing choices", context: "edit words: downloads the file of the village's writing choices" })}
        </button>
      </div>
      <div role="status" aria-live="polite" className={said || problem ? "" : "sr-only"}>
        {said ? <p className={NOTE}>{said}</p> : null}
        {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
      </div>
      {rows === null ? <BreathingLoader /> : null}
      {rows?.length === 0 && !problem ? <p className={NOTE}>{t({ message: "Nothing has changed yet.", context: "edit words: the list when there is no history" })}</p> : null}
      <ul className="flex flex-col gap-3">
        {(rows ?? []).map(c => (
          <li key={c.id} className={`${TILE} flex flex-col gap-2`} data-words-village-row="">
            <p className={HINT}>{c.where || c.pagePath}</p>
            <p className="whitespace-pre-line text-sm text-muted-foreground">
              <span className="sr-only">{t({ message: "Before", context: "edit words: read aloud over what words said before a change" })}: </span>
              {c.before}
            </p>
            <p className="whitespace-pre-line text-base font-semibold text-foreground">
              <span className="sr-only">{t({ message: "After", context: "edit words: read aloud over what words say after a change" })}: </span>
              {c.after}
            </p>
            {c.reason ? <p className={NOTE}>{c.reason}</p> : null}
            <p className={HINT}>
              {c.madeBy?.name ?? t({ message: "a former member", context: "edit words: who made a change, when they have left" })}, {new Date(c.madeAt).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" })}
            </p>
            <button type="button" disabled={busy !== ""} onClick={() => void putBack(c)} className={`${BTN_SECONDARY} self-start`}>
              {t({ message: "Put back the earlier words", context: "edit words: undoes one change to the village's own words from the history" })}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
