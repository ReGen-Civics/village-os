/**
 * Admin, Make it yours, Paths & Stages: this village's own words for the paths
 * a newcomer chooses when they join, and for the stages members climb.
 *
 * Every box says where its words show, counts its characters against the
 * limit, and can be handed back to the platform's word. What is saved is only
 * what the founder changed: a box left alone keeps following the default, and
 * a box cleared to blank goes back to it.
 *
 * The ids behind the paths and the stages never change here. The rules, the
 * limits and the one check the server also runs before it writes are in
 * shared/villagePaths.ts, so this editor can never accept what
 * `PUT /api/admin/village-paths` then refuses.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, RotateCcw } from "lucide-react";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import { docChangeCount } from "@/lib/unsavedChanges";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { refreshGameConfig } from "@/lib/gameApi";
import { GAME_CONFIG } from "@shared/gameConfig";
import { charCount, contentVersion } from "@shared/pageContent/resolve";
import {
  LADDER_LIMITS,
  PATH_LIMITS,
  STAGE_LIMITS,
  defaultVillagePathWords,
  villagePathsProblems,
  type PathField,
  type StageField,
} from "@shared/villagePaths";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { KitTextBox } from "@/components/kit/textBox";

/**
 * Where each kind of box shows, said ONCE above its group (mobile pass, 7 Dec 2026): the same five lines stood under
 * every path's boxes and every stage's, eight times and twelve, and pushed the boxes a screen apart on a phone.
 */
function WhereEachShows({ boxes }: { boxes: ReadonlyArray<{ field: string; label: MessageDescriptor; shows: MessageDescriptor }> }) {
  return (
    <dl className="mb-3 grid gap-1 text-xs text-muted-foreground" data-ps-where="">
      {boxes.map((b) => (
        <div key={b.field}>
          <dt className="inline font-semibold text-foreground">{i18n._(b.label)}: </dt>
          <dd className="inline">{i18n._(b.shows)}</dd>
        </div>
      ))}
    </dl>
  );
}

type Doc = Record<string, any>;
type Group = "paths" | "stages" | "ladder";

const DEFAULTS = defaultVillagePathWords();

const PATH_BOXES: Array<{ field: PathField; label: MessageDescriptor; shows: MessageDescriptor; long?: boolean }> = [
  { field: "label", label: msg({ message: "Name", context: "paths editor, a path's name box" }), shows: msg({ message: "Shows on the join form, on each member's profile, and in this path's emails. The menu, the footer, the homepage card and the membership letter show it too, wherever you have not written your own words for this path in Pages.", context: "paths editor, where a path's name shows" }) },
  { field: "role", label: msg({ message: "Second line", context: "paths editor, a path's second line box" }), shows: msg({ message: "Shows under the name in the Paths part of each member's profile, and under the name in the menu, on the homepage card and in the membership letter, wherever you have not written your own words there in Pages.", context: "paths editor, where a path's second line shows" }) },
  { field: "description", label: msg({ message: "Sentence", context: "paths editor, a path's sentence box" }), shows: msg({ message: "Shows under the name on the join form.", context: "paths editor, where a path's sentence shows" }), long: true },
];

const STAGE_BOXES: Array<{ field: StageField; label: MessageDescriptor; shows: MessageDescriptor }> = [
  { field: "name", label: msg({ message: "Name", context: "stages editor, a stage's name box" }), shows: msg({ message: "Shows on the ladder, on quests and roles that ask for this stage, and when a member reaches it.", context: "stages editor, where a stage's name shows" }) },
  { field: "description", label: msg({ message: "Short line", context: "stages editor, a stage's short line box" }), shows: msg({ message: "Shows under the name for a member standing on this stage.", context: "stages editor, where a stage's short line shows" }) },
];

function clip(text: string, max: number): string {
  return charCount(text) > max ? Array.from(text).slice(0, max).join("") : text;
}

function Box({
  id,
  label,
  shows,
  max,
  value,
  isDefault,
  long,
  onChange,
  onReset,
}: {
  id: string;
  label: string;
  /** Where the words show. Left out for a box whose group says it once above its boxes. */
  shows?: string;
  max: number;
  value: string;
  isDefault: boolean;
  long?: boolean;
  onChange: (v: string) => void;
  onReset: () => void;
}) {
  const n = charCount(value);
  const cls = "min-h-11 w-full px-3 py-2 text-sm border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <label htmlFor={id} className="text-xs font-medium text-foreground">{label}</label>
        <span className={`text-xs tabular-nums ${n >= max ? "text-amber-800 font-semibold" : "text-muted-foreground"}`} aria-live="polite">
          {n} / {max}
        </span>
      </div>
      {long ? (
        <KitTextBox id={id} value={value} rows={2} onChange={(e) => onChange(clip(e.target.value, max))} className={cls} />
      ) : (
        <input id={id} type="text" value={value} onChange={(e) => onChange(clip(e.target.value, max))} className={cls} />
      )}
      <div className="flex items-start justify-between gap-2 mt-0.5">
        {shows ? <p className="text-xs text-muted-foreground">{shows}</p> : <span />}
        {!isDefault && (
          <button type="button" onClick={onReset} className="shrink-0 inline-flex min-h-11 items-center gap-1 text-xs text-teal-deep hover:underline">
            <Trans context="PathsStagesEditor, button"><RotateCcw className="w-3 h-3" aria-hidden="true" /> Reset to default
          </Trans></button>
        )}
      </div>
    </div>
  );
}

export default function PathsStagesEditor({ password }: { password: string }) {
  const { t } = useLingui();
  const [saved, setSaved] = useState<Doc>({});
  const [draft, setDraft] = useState<Doc>({});
  const [loading, setLoading] = useState(true);
  // Unknown is not empty: words that could not be read must not be saved
  // over, or one failed request erases a village's own names.
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  /** A reload answered in the middle of a save would put the old words back as a change. */
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/admin/village-paths`, { headers: authHeaders(password) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(body, t({ message: `The saved words could not be read (${res.status}).`, context: "paths editor, a load the server refused" })));
      const stored = body?.stored && typeof body.stored === "object" && !Array.isArray(body.stored) ? body.stored : {};
      setSaved(stored);
      setDraft(stored);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : t({ message: "The saved words could not be read.", context: "paths editor, a load that failed" }));
    }
    setLoading(false);
  }, [password, t]);

  useEffect(() => {
    load();
  }, [load]);

  const problems = useMemo(() => villagePathsProblems(draft), [draft]);

  /** What the founder typed in one box, or undefined while it follows the default. */
  const typed = (group: Group, id: string | null, field: string): string | undefined => {
    const holder = id === null ? draft[group] : draft[group]?.[id];
    const v = holder?.[field];
    return typeof v === "string" ? v : undefined;
  };

  /** Write one box, or hand it back to the default with `undefined`. Empty groups leave the document. */
  const write = (group: Group, id: string | null, field: string, value: string | undefined) => {
    const next: Doc = { ...draft };
    const groupDoc: Doc = { ...(next[group] ?? {}) };
    const holder: Doc = id === null ? groupDoc : { ...(groupDoc[id] ?? {}) };
    if (value === undefined) delete holder[field];
    else holder[field] = value;
    if (id !== null) {
      if (Object.keys(holder).length) groupDoc[id] = holder;
      else delete groupDoc[id];
    }
    const finalGroup = id === null ? holder : groupDoc;
    if (Object.keys(finalGroup).length) next[group] = finalGroup;
    else delete next[group];
    setDraft(next);
  };

  const save = async (): Promise<SaveResult> => {
    if (problems.length > 0) return { ok: false, reason: problems.join(" ") };
    setMessage(null);
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/village-paths`, {
        method: "PUT",
        // The words this editor was opened on: the server refuses the save
        // (409, with a sentence asking for a reload) when they moved since.
        headers: authHeaders(password, { "Content-Type": "application/json", "x-content-was": contentVersion(saved) }),
        body: JSON.stringify(draft),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, reason: refusal(body, t({ message: `The server refused this save (${res.status}). Nothing changed.`, context: "paths editor, a save the server refused" })) };
      const stored = body?.stored && typeof body.stored === "object" ? body.stored : {};
      setSaved(stored);
      setDraft(keepTyped(draft, stored));
      setMessage({ kind: "ok", text: t({ message: "Saved. New visitors see these words on their next page load.", context: "paths editor, said after a save" }) });
      // The menu, the footer and any page open in this tab read the config
      // once; read it again so a renamed path shows here now.
      void refreshGameConfig();
      return { ok: true };
    } catch {
      return { ok: false, reason: t({ message: "The save could not reach the server. Nothing changed.", context: "paths editor, a save that never arrived" }) };
    } finally {
      setSaving(false);
    }
  };

  const ladderTitle = typed("ladder", null, "title");
  // The two words a founder may type, held as values so the sentence names them as placeholders and not as its own braces.
  const villageToken = "{village}";
  const commitmentToken = "{commitment}";

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-xl font-bold text-foreground"><Trans context="PathsStagesEditor, h2">Paths &amp; Stages</Trans></h2>
          <p className="text-sm text-muted-foreground mt-1">
            <Trans context="PathsStagesEditor, p">Your words for the ways into your village and the stages of belonging. Boxes you leave alone keep the platform's words.
          </Trans></p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={load} disabled={saving} aria-label={t({ message: "Reload the saved words", context: "PathsStagesEditor, aria-label" })} className="p-2 text-muted-foreground hover:bg-muted rounded-lg">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {message && (
        <p role="status" className={`mb-4 text-sm ${message.kind === "ok" ? "text-teal-deep" : "text-red-700"}`}>{message.text}</p>
      )}
      {loadError && (
        <p role="alert" className="mb-4 text-sm text-red-700"><Trans context="PathsStagesEditor, p">{loadError} Saving is off until it reads, so nothing you have written gets overwritten.</Trans></p>
      )}
      {problems.length > 0 && (
        <ul role="alert" className="mb-4 text-sm text-red-700 list-disc pl-5">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}

      <p className="mb-4 text-xs text-muted-foreground">
        <Trans context="paths editor, note about the {village} and {commitment} words">You can type <code className="text-foreground">{villageToken}</code> for your village's name and <code className="text-foreground">{commitmentToken}</code> for what a member signs. The Home page's path cards, the menu and the
        membership letter's path choices keep their own words, in Pages.</Trans>
      </p>

      {loading ? (
        <p className="text-sm text-muted-foreground"><Trans context="PathsStagesEditor, p">Loading...</Trans></p>
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="ps-paths-h" className="bg-card border border-border rounded-xl p-4">
            <h3 id="ps-paths-h" className="text-sm font-bold text-foreground"><Trans context="PathsStagesEditor, h3">Paths</Trans></h3>
            <p className="text-xs text-muted-foreground mb-3">
              <Trans context="PathsStagesEditor, p">The choices on the join form. Each path keeps its journey page and its emails, and you choose the words.
            </Trans></p>
            <WhereEachShows boxes={PATH_BOXES} />
            <div className="grid gap-3 lg:grid-cols-2">
              {GAME_CONFIG.paths.map((path) => {
                const shown = typed("paths", path.id, "label") ?? DEFAULTS.paths[path.id].label;
                return (
                  <fieldset key={path.id} className="rounded-lg bg-muted/30 p-3 space-y-2 min-w-0">
                    <legend className="px-1 text-xs font-semibold text-foreground break-words">
                      {shown.trim() || DEFAULTS.paths[path.id].label}
                      <span className="ml-1 font-normal text-muted-foreground">({path.route})</span>
                    </legend>
                    {PATH_BOXES.map((box) => {
                      const own = typed("paths", path.id, box.field);
                      return (
                        <Box
                          key={box.field}
                          id={`ps-path-${path.id}-${box.field}`}
                          label={i18n._(box.label)}
                          max={PATH_LIMITS[box.field]}
                          long={box.long}
                          value={own ?? DEFAULTS.paths[path.id][box.field]}
                          isDefault={own === undefined}
                          onChange={(v) => write("paths", path.id, box.field, v)}
                          onReset={() => write("paths", path.id, box.field, undefined)}
                        />
                      );
                    })}
                  </fieldset>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="ps-stages-h" className="bg-card border border-border rounded-xl p-4">
            <h3 id="ps-stages-h" className="text-sm font-bold text-foreground"><Trans context="PathsStagesEditor, h3">Stages</Trans></h3>
            <p className="text-xs text-muted-foreground mb-3">
              <Trans context="PathsStagesEditor, p">The ladder members climb, in order. You can rename and re-describe every stage. Their order, how each one is earned and
              what each one opens stay as they are, because quests, roles, the library, the exchange and Game Mechanics are tied to them.
            </Trans></p>
            <div className="mb-4 max-w-md">
              <Box
                id="ps-ladder-title"
                label={t({ message: "Name of the ladder", context: "PathsStagesEditor, label" })}
                shows={t({ message: "Shows as the heading of the ladder on each member's profile, on the quest board, and when a member reaches a new stage.", context: "paths editor, where the ladder's name shows" })}
                max={LADDER_LIMITS.title}
                value={ladderTitle ?? DEFAULTS.ladder.title}
                isDefault={ladderTitle === undefined}
                onChange={(v) => write("ladder", null, "title", v)}
                onReset={() => write("ladder", null, "title", undefined)}
              />
            </div>
            <WhereEachShows boxes={STAGE_BOXES} />
            <ol className="grid gap-3 lg:grid-cols-2">
              {GAME_CONFIG.stages.map((stage, index) => {
                const shown = typed("stages", stage.id, "name") ?? DEFAULTS.stages[stage.id].name;
                return (
                  <li key={stage.id} className="rounded-lg bg-muted/30 p-3 space-y-2 min-w-0">
                    <p className="text-xs font-semibold text-foreground break-words">
                      <Trans context="PathsStagesEditor, p">Stage {index + 1}: {shown.trim() || DEFAULTS.stages[stage.id].name}</Trans>
                    </p>
                    {STAGE_BOXES.map((box) => {
                      const own = typed("stages", stage.id, box.field);
                      return (
                        <Box
                          key={box.field}
                          id={`ps-stage-${stage.id}-${box.field}`}
                          label={i18n._(box.label)}
                          max={STAGE_LIMITS[box.field]}
                          value={own ?? DEFAULTS.stages[stage.id][box.field]}
                          isDefault={own === undefined}
                          onChange={(v) => write("stages", stage.id, box.field, v)}
                          onReset={() => write("stages", stage.id, box.field, undefined)}
                        />
                      );
                    })}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      )}
      <SaveBar
        count={loading || loadError ? 0 : docChangeCount(JSON.stringify(saved), JSON.stringify(draft))}
        onSave={save}
        onDiscard={() => setDraft(saved)}
        what={t({ message: "the paths and stages", context: "paths editor, name of the save bar" })}
      />
    </div>
  );
}
