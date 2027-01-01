/**
 * Admin, Pages: every word a public page says about this village, edited in
 * the page's own order, each box with its limit and a line saying where it
 * shows.
 *
 * Built entirely from the page specs (shared/pageContent), so a field added to
 * a spec is editable here the day it exists, and the editor can never accept
 * what `PUT /api/admin/content/page-<id>` refuses: both ask the same
 * `pageDocumentProblems`.
 *
 * What is saved is ONLY what the founder changed. A box left alone keeps
 * following the platform's default, and "Reset" hands a box back to it.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import { changedKeys } from "@/lib/unsavedChanges";
import { API_BASE, authHeaders, refusal } from "../adminApi";
import { PAGE_SPECS } from "@shared/pageContent";
import {
  adoptedDocument,
  charCount,
  contentVersion,
  pageDocumentProblems,
  resolvePageRaw,
} from "@shared/pageContent/resolve";
import { pageSectionKey, type FieldSpec, type ListSpec, type PageSpec, type SectionSpec } from "@shared/pageContent/types";
import { BrochureSwitch, PageSwitch, useBrochureSwitches } from "./PageSwitches";
import VisitProgramEditor from "./VisitProgramEditor";
import { VISIT_PAGE } from "@shared/pageContent/visit";
import { VISIT_PROGRAM_SETTING } from "@shared/adminSearch";
import { useSettingFromAddress } from "../settingFocus";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { KitTextBox } from "@/components/kit/textBox";
import { TICK } from "@/components/journey/look";
import PictureUpload, { PictureUploadPassword } from "./PictureUpload";

type Doc = Record<string, any>;

/** The `{words}` a founder may type, and what each becomes. */
const WORDS: [string, MessageDescriptor][] = [
  ["{village}", msg({ message: "your village's name", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{tagline}", msg({ message: "your Tagline", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{location}", msg({ message: "your Location", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{member}", msg({ message: "what a member is called", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{commitment}", msg({ message: "what a member signs", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{role}", msg({ message: "what a role is called", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{token}", msg({ message: "your recognition token", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{value}", msg({ message: "your value token", context: "admin pages editor, what a curly-bracket word becomes" })],
  ["{tokens}", msg({ message: "what your village calls its tokens together", context: "admin pages editor, what a curly-bracket word becomes" })],
];

function clip(text: string, max: number): string {
  return charCount(text) > max ? Array.from(text).slice(0, max).join("") : text;
}

function FieldBox({
  field,
  value,
  isDefault,
  onChange,
  onReset,
  id,
}: {
  field: FieldSpec;
  value: string;
  isDefault: boolean;
  onChange: (v: string) => void;
  onReset?: () => void;
  id: string;
}) {
  const n = charCount(value);
  const full = n >= field.max;
  const input =
    field.kind === "long" ? (
      // The shared growing box: it grows with what is written, so no word is cut off behind a fixed height.
      <KitTextBox
        id={id}
        value={value}
        rows={2}
        onChange={(e) => onChange(clip(e.target.value, field.max))}
        className="w-full px-3 py-2 text-sm border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
      />
    ) : (
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(clip(e.target.value, field.max))}
        className="min-h-11 w-full px-3 py-2 text-sm border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
      />
    );
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <label htmlFor={id} className="text-xs font-medium text-foreground">
          {field.label}
          {field.optional && <span className="ml-1 font-normal text-muted-foreground"><Trans context="PagesEditor, span">(optional)</Trans></span>}
        </label>
        <span className={`shrink-0 whitespace-nowrap text-xs tabular-nums ${full ? "text-amber-800 font-semibold" : "text-muted-foreground"}`} aria-live="polite">
          {n} / {field.max}
        </span>
      </div>
      {input}
      {field.picture && /^(\/(?!\/)|https?:\/\/)/i.test(value.trim()) && (
        // The picture the address names, at the share card's shape, so a wrong address shows as a broken box here and not in somebody's chat.
        <img src={value.trim()} alt="" loading="lazy" className="mt-1.5 w-48 aspect-[1200/630] object-cover rounded-lg border border-border bg-muted/30" />
      )}
      {field.picture && <PictureUpload onUploaded={onChange} />}
      <div className="flex items-start justify-between gap-2 mt-0.5">
        {field.help ? <p className="text-xs text-muted-foreground">{field.help}</p> : <span />}
        {onReset && !isDefault && (
          <button type="button" onClick={onReset} className="shrink-0 inline-flex min-h-11 items-center gap-1 text-xs text-teal-deep hover:underline">
            <Trans context="PagesEditor, button"><RotateCcw className="w-3 h-3" aria-hidden="true" /> Reset to default
          </Trans></button>
        )}
      </div>
    </div>
  );
}

function ListEditor({
  list,
  rows,
  stored,
  onChange,
  onReset,
  idBase,
}: {
  list: ListSpec;
  rows: ReadonlyArray<Record<string, string>>;
  stored: boolean;
  onChange: (rows: Record<string, string>[]) => void;
  onReset: () => void;
  idBase: string;
}) {
  const { t } = useLingui();
  const editable = rows.map((r) => ({ ...r }));
  const setCell = (i: number, key: string, v: string) => {
    editable[i] = { ...editable[i], [key]: v };
    onChange(editable);
  };
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= editable.length) return;
    [editable[i], editable[j]] = [editable[j], editable[i]];
    onChange(editable);
  };
  const free = !list.fixed;
  return (
    // One level less on a phone: the list draws no frame of its own inside the section's, from 640 wide it does.
    <fieldset className="rounded-lg border-0 p-0 sm:border sm:border-border sm:p-3">
      <legend className="px-1 text-xs font-semibold text-foreground">{list.label}</legend>
      {list.help && <p className="text-xs text-muted-foreground mb-2">{list.help}</p>}
      <div className="space-y-3">
        {editable.map((row, i) => (
          <div key={row.id ?? i} className="rounded-lg bg-muted/30 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                {list.itemLabel} {i + 1}
                {row[list.titleKey] ? `: ${row[list.titleKey]}` : ""}
              </span>
              {free && (
                <span className="flex items-center gap-1">
                  <button type="button" aria-label={t({ message: `Move ${list.itemLabel} ${i + 1} up`, context: "admin pages editor, a list row button, with the kind of row and its number: move up" })} onClick={() => move(i, -1)} disabled={i === 0} className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted disabled:opacity-30">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" aria-label={t({ message: `Move ${list.itemLabel} ${i + 1} down`, context: "admin pages editor, a list row button, with the kind of row and its number: move down" })} onClick={() => move(i, 1)} disabled={i === editable.length - 1} className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted disabled:opacity-30">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" aria-label={t({ message: `Remove ${list.itemLabel} ${i + 1}`, context: "admin pages editor, a list row button, with the kind of row and its number: remove" })} onClick={() => onChange(editable.filter((_, k) => k !== i))} className="inline-flex size-11 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
            </div>
            {list.fields.map((field) => (
              <FieldBox
                key={field.key}
                id={`${idBase}-${i}-${field.key}`}
                field={field}
                value={row[field.key] ?? ""}
                isDefault
                onChange={(v) => setCell(i, field.key, v)}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between mt-3">
        {free ? (
          <button
            type="button"
            onClick={() => onChange([...editable, Object.fromEntries(list.fields.map((f) => [f.key, ""]))])}
            disabled={editable.length >= list.maxItems}
            className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-teal-deep disabled:opacity-40"
          >
            <Trans context="PagesEditor, button"><Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add a {list.itemLabel.toLowerCase()} ({editable.length} of {list.maxItems})
          </Trans></button>
        ) : (
          <span />
        )}
        {stored && (
          <button type="button" onClick={onReset} className="inline-flex min-h-11 items-center gap-1 text-xs text-teal-deep hover:underline">
            <Trans context="PagesEditor, button"><RotateCcw className="w-3 h-3" aria-hidden="true" /> Reset {list.label.toLowerCase()} to default
          </Trans></button>
        )}
      </div>
    </fieldset>
  );
}

function SectionEditor({
  spec,
  section,
  draft,
  setDraft,
}: {
  spec: PageSpec;
  section: SectionSpec;
  draft: Doc;
  setDraft: (next: Doc) => void;
}) {
  const own: Doc = draft[section.id] ?? {};
  const resolved = resolvePageRaw(spec, draft)[section.id];
  const write = (key: string, value: unknown) => {
    const nextSection: Doc = { ...own };
    if (value === undefined) delete nextSection[key];
    else nextSection[key] = value;
    const next = { ...draft };
    if (Object.keys(nextSection).length) next[section.id] = nextSection;
    else delete next[section.id];
    setDraft(next);
  };
  const idBase = `page-${spec.id}-${section.id}`;
  return (
    <section className="bg-card border border-border rounded-xl p-4 space-y-4" aria-labelledby={`${idBase}-h`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={`${idBase}-h`} className="text-sm font-bold text-foreground">{section.label}</h3>
          <p className="text-xs text-muted-foreground">{section.shows}</p>
        </div>
        {section.hideable && (
          <label className="shrink-0 max-w-full inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-foreground">
            <input type="checkbox" className={TICK} checked={!resolved.hidden} onChange={(e) => write("hidden", e.target.checked ? undefined : true)} />
            <Trans context="admin pages editor, a section checkbox label">Show this section</Trans>
          </label>
        )}
      </header>
      {!resolved.hidden && (
        <div className="space-y-3">
          {section.fields.map((field) => {
            const storedValue = own[field.key];
            const isDefault = typeof storedValue !== "string";
            return (
              <FieldBox
                key={field.key}
                id={`${idBase}-${field.key}`}
                field={field}
                // The box shows what the founder typed, blank included, so a
                // box can be cleared and retyped. `withoutBlanks` decides at
                // save time what a blank means.
                value={isDefault ? resolved.fields[field.key] : storedValue}
                isDefault={isDefault}
                onChange={(v) => write(field.key, v)}
                onReset={() => write(field.key, undefined)}
              />
            );
          })}
          {(section.lists ?? []).map((list) => (
            <ListEditor
              key={list.key}
              idBase={`${idBase}-${list.key}`}
              list={list}
              rows={resolved.lists[list.key]}
              stored={Array.isArray(own[list.key])}
              onChange={(rows) => write(list.key, rows)}
              onReset={() => write(list.key, undefined)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * What a blank box means, decided once, at save: a required box left blank
 * goes back to following the default, an optional one is a real "none".
 */
function withoutBlanks(spec: PageSpec, doc: Doc): Doc {
  const out: Doc = {};
  for (const section of spec.sections) {
    const own = doc[section.id];
    if (!own || typeof own !== "object") continue;
    const next: Doc = { ...own };
    for (const field of section.fields) {
      if (!field.optional && typeof next[field.key] === "string" && next[field.key].trim() === "") delete next[field.key];
    }
    if (Object.keys(next).length) out[section.id] = next;
  }
  return out;
}

/**
 * The pages only the server holds the spec for (the investor page, server/lib/investorJourney.ts: its words never ride
 * in the script), read for an administrator from GET /api/admin/page-specs/kept and listed beside the rest.
 */
function useKeptSpecs(password: string): readonly PageSpec[] {
  const [kept, setKept] = useState<readonly PageSpec[]>([]);
  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/admin/page-specs/kept`, { headers: authHeaders(password) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live && Array.isArray(j?.specs)) setKept(j.specs as PageSpec[]); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [password]);
  return kept;
}

export default function PagesEditor({ password }: { password: string }) {
  const { t } = useLingui();
  const kept = useKeptSpecs(password);
  const specs = useMemo(() => [...PAGE_SPECS, ...kept], [kept]);
  // An address that names the visit program (`?tab=pages&setting=visit.program`, where the old
  // Visit Program tab's address lands) opens the page that holds it.
  const arrival = useSettingFromAddress();
  const [pageId, setPageId] = useState(() => (arrival.setting === VISIT_PROGRAM_SETTING ? VISIT_PAGE.id : PAGE_SPECS[0]?.id ?? ""));
  const spec = useMemo(() => specs.find((p) => p.id === pageId) ?? specs[0], [pageId, specs]);
  const [saved, setSaved] = useState<Doc>({});
  const [draft, setDraft] = useState<Doc>({});
  const [loading, setLoading] = useState(true);
  // Unknown is not empty: a page whose saved words could not be read must not
  // be saved over, or one failed request erases a village's own words.
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const switches = useBrochureSwitches(password);
  // The Visit page's program is its own document with its own Save, and the
  // picker waits for it the same way it waits for the page's words.
  const [programDirty, setProgramDirty] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/admin/content`, { headers: authHeaders(password) });
      if (!res.ok) throw new Error(refusal(await res.json().catch(() => ({})), i18n._(msg({ message: `The saved words could not be read (${res.status}).`, context: "admin pages editor, the saved words could not be read, with the status code" }))));
      const all = (await res.json()) as Doc;
      const own = all?.[pageSectionKey(spec)];
      const doc = own && typeof own === "object" && !Array.isArray(own) ? own : {};
      setSaved(doc);
      setDraft(doc);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : i18n._(msg({ message: "The saved words could not be read.", context: "admin pages editor, the saved words could not be read" })));
    }
    setLoading(false);
  }, [password, spec]);

  useEffect(() => {
    load();
  }, [load]);

  const problems = useMemo(() => pageDocumentProblems(spec, draft), [spec, draft]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  // The same address arriving while Pages is already open (Admin search, Back). Unsaved words keep
  // the page where it is, the way the picker does.
  useEffect(() => {
    if (arrival.seq > 0 && arrival.setting === VISIT_PROGRAM_SETTING && !dirty && !programDirty) setPageId(VISIT_PAGE.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival.seq]);

  const put = async (raw: Doc, done: string): Promise<SaveResult> => {
    if (loadError) return { ok: false, reason: i18n._(msg({ message: `${loadError} Saving is off until it reads, so nothing you have written gets overwritten.`, context: "PagesEditor, p" })) };
    if (problems.length > 0) return { ok: false, reason: problems.join(" ") };
    const doc = withoutBlanks(spec, raw);
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`${API_BASE}/admin/content/${pageSectionKey(spec)}`, {
        method: "PUT",
        // The words this editor was opened on: a save over words that moved since is refused (409).
        headers: authHeaders(password, { "Content-Type": "application/json", "x-content-was": contentVersion(saved) }),
        body: JSON.stringify(doc),
      });
      if (!res.ok) throw new Error(refusal(await res.json().catch(() => ({})), i18n._(msg({ message: "Save failed.", context: "admin pages editors, a save was refused" }))));
      setSaved(doc);
      // From the boxes as they stood, which are not always what was sent: "Keep these words as ours" sends every box filled in.
      setDraft(keepTyped(draft, doc));
      setMessage({ kind: "ok", text: done });
      setSaving(false);
      return { ok: true };
    } catch (e) {
      const why = e instanceof Error ? e.message : i18n._(msg({ message: "Save failed.", context: "admin pages editors, a save was refused" }));
      setMessage({ kind: "error", text: why });
      setSaving(false);
      return { ok: false, reason: why };
    }
  };

  return (
    <PictureUploadPassword.Provider value={password}>
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-xl font-bold text-foreground"><Trans context="PagesEditor, h2">Pages</Trans></h2>
          <p className="text-sm text-muted-foreground mt-1">
            <Trans context="PagesEditor, p">Every word your public pages say about this village. Boxes you leave alone follow the platform's default.
          </Trans></p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={load} disabled={saving} aria-label={t({ message: "Reload the saved words", context: "PagesEditor, aria-label" })} className="p-2 text-muted-foreground hover:bg-muted rounded-lg">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <BrochureSwitch switches={switches} />

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label htmlFor="pages-picker" className="text-xs font-medium text-foreground"><Trans context="PagesEditor, label">Page</Trans></label>
        <select
          id="pages-picker"
          value={spec.id}
          onChange={(e) => setPageId(e.target.value)}
          disabled={dirty || programDirty}
          title={dirty || programDirty ? t({ message: "Save or reload before switching pages", context: "PagesEditor, title" }) : undefined}
          className="min-h-11 max-w-full px-3 py-2 text-sm border border-border rounded-lg"
        >
          {specs.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <a href={spec.path} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-teal-deep hover:underline">
          <Trans context="PagesEditor, a">Open this page <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /></Trans>
        </a>
      </div>
      <PageSwitch path={spec.path} switches={switches} />

      {message && (
        <p role="status" className={`mb-4 text-sm ${message.kind === "ok" ? "text-teal-deep" : "text-red-700"}`}>{message.text}</p>
      )}
      {loadError && (
        <p role="alert" className="mb-4 text-sm text-red-700"><Trans context="PagesEditor, p">{loadError} Saving is off until it reads, so nothing you have written gets overwritten.</Trans></p>
      )}
      {problems.length > 0 && (
        <ul role="alert" className="mb-4 text-sm text-red-700 list-disc pl-5">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}

      <details className="mb-4 text-xs text-muted-foreground">
        <summary className="cursor-pointer py-3 font-medium text-foreground"><Trans context="PagesEditor, summary">Words you can type in curly brackets</Trans></summary>
        <ul className="mt-2 grid sm:grid-cols-2 gap-1">
          {WORDS.map(([w, means]) => {
            const meaning = i18n._(means);
            return <li key={w}><Trans context="admin pages editor, a curly-bracket word and what it becomes"><code className="text-foreground">{w}</code> becomes {meaning}</Trans></li>;
          })}
        </ul>
      </details>

      {loading ? (
        <p className="text-sm text-muted-foreground"><Trans context="PagesEditor, p">Loading...</Trans></p>
      ) : (
        <div className="space-y-4">
          {spec.sections.map((section) => (
            <SectionEditor key={section.id} spec={spec} section={section} draft={draft} setDraft={setDraft} />
          ))}
          {spec.id === VISIT_PAGE.id && <VisitProgramEditor password={password} onDirtyChange={setProgramDirty} />}
          <div className="border border-border rounded-xl p-4 bg-muted/20">
            <h3 className="text-sm font-bold text-foreground"><Trans context="PagesEditor, h3">Keep the words you see now</Trans></h3>
            <p className="text-xs text-muted-foreground mt-1">
              <Trans context="PagesEditor, p">Saves every box on this page as this village's own, including the ones still following the platform's default, so a later change to the defaults never changes your page.
            </Trans></p>
            <button
              type="button"
              onClick={() => put(adoptedDocument(spec, draft), i18n._(msg({ message: "Every box on this page is now saved as your own.", context: "admin pages editor, every box was adopted" })))}
              disabled={saving || loading || !!loadError || problems.length > 0}
              className="mt-2 min-h-11 px-3 py-1.5 text-xs font-medium border border-teal-deep text-teal-deep rounded-lg hover:bg-teal-deep/5 disabled:opacity-50"
            >
              <Trans context="PagesEditor, button">Keep these words as ours
            </Trans></button>
          </div>
        </div>
      )}
      {/* Every changed section on this page, saved together from the bar. */}
      <SaveBar
        count={loading ? 0 : changedKeys(saved, draft).length}
        onSave={() => put(draft, i18n._(msg({ message: "Saved. Open the page to see it.", context: "admin pages editors, a save went through" })))}
        onDiscard={() => { setDraft(saved); setMessage(null); }}
        what={spec.label}
      />
    </div>
    </PictureUploadPassword.Provider>
  );
}
