/**
 * The Work With Us tab, moved out of client/src/pages/Admin.tsx.
 *
 * IT MOVED RATHER THAN BEING PATCHED IN PLACE. The one-line fix below would
 * have added a line to a file already standing exactly on its monolith-ratchet
 * baseline, so the smallest correct change to Admin.tsx was to make it
 * smaller. scripts/check-file-lines.mjs names this directory as where an admin
 * tab belongs.
 *
 * THE BUG IT CARRIED. `useGameConfig()` was called inline in the JSX below the
 * `if (!cfg) return <Loading/>` early return, so the loading render ran three
 * hooks and the loaded render ran five, and React threw "Rendered more hooks
 * than during the previous render" (minified: #310). The tab crashed to the
 * error screen every time it was opened, for every village, because the fetch
 * always resolves after the first paint. An AST sweep of all 320 non-test
 * source files under client/src found it was the only rules-of-hooks
 * violation in the client, and there is no ESLint in this repo to have caught
 * it.
 *
 * THE FIELD THAT HOOK LABELLED IS GONE, and the hook with it. It set the
 * Gratitude an accepted proposal minted, and Rye ruled on 2026-10-23 that
 * "GRATITUDE is only sent from player to player using the send gratitude
 * function, gratitude is not distributed in any other way!" An accepted
 * proposal pays work tokens from the Mint panel's `proposal.accepted` rules
 * (server/lib/proposalAward.ts), and this tab says where to set them.
 */
import { useEffect, useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { useDraftDoc, type SaveChange } from "@/lib/unsavedChanges";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { Trans, useLingui } from "@lingui/react/macro";

/** The token the guide's words use for its name, shown literally inside a translated sentence. */
const nameToken = "{name}";

export default function WorkWithUsTab({ password }: { password: string }) {
  const { t } = useLingui();
  const [read, setRead] = useState<Record<string, any> | null>(null);
  const doc = useDraftDoc<Record<string, any>>(read);
  const { base, draft: cfg, setDraft: setCfg } = doc;
  const id = useId();

  useEffect(() => {
    fetch(`${API_BASE}/admin/work-with-us-config`, { headers: authHeaders(password) })
      .then((r) => r.json()).then(setRead).catch(() => toast.error(t({ message: "Failed to load", context: "WorkWithUsTab, toast" })));
  }, [password]);

  const failed = t({ message: "Save failed", context: "WorkWithUsTab, toast" });
  const save = async (): Promise<SaveResult> => {
    if (!cfg) return { ok: false, reason: failed };
    const sent = cfg;
    try {
      const res = await fetch(`${API_BASE}/admin/work-with-us-config`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(sent),
      });
      if (!res.ok) return { ok: false, reason: refusal(await res.json().catch(() => ({})), failed) };
      doc.saved(sent);
      return { ok: true };
    } catch {
      return { ok: false, reason: failed };
    }
  };

  if (!cfg) return <div className="text-center py-12 text-muted-foreground"><Trans context="WorkWithUsTab, div">Loading...</Trans></div>;

  const opts = cfg.reciprocityOptions ?? [];
  const setOpt = (i: number, patch: any) =>
    setCfg({ ...cfg, reciprocityOptions: opts.map((o: any, j: number) => (j === i ? { ...o, ...patch } : o)) });
  const names: Record<string, string> = {
    intro: t({ message: "Intro paragraph", context: "WorkWithUsTab, label" }),
    assistantName: t({ message: "AI guide's name", context: "WorkWithUsTab, label" }),
    assistantGreeting: t({ message: "Guide's opening greeting", context: "WorkWithUsTab, label" }),
    reciprocityOptions: t({ message: "Reciprocity (exchange) options", context: "WorkWithUsTab, label" }),
  };
  const changes = (): SaveChange[] =>
    doc.changed.map((k) => ({ label: names[k] ?? String(k), at: `${id}-${k}`, ...(k === "reciprocityOptions" ? {} : { was: String(base?.[k] ?? ""), now: String(cfg[k] ?? "") }) }));
  const addOpt = () => setCfg({ ...cfg, reciprocityOptions: [...opts, { value: "", title: "", desc: "" }] });
  const removeOpt = (i: number) => setCfg({ ...cfg, reciprocityOptions: opts.filter((_: any, j: number) => j !== i) });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-xl font-bold text-gray-900"><Trans context="WorkWithUsTab, h2">Work With Us</Trans></h2>
          <p className="text-sm text-gray-500 mt-1"><Trans context="WorkWithUsTab, p">The intro, the reciprocity (exchange) options, and your AI guide's name and greeting.</Trans></p>
        </div>
      </div>

      <div className="space-y-5 max-w-2xl">
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="WorkWithUsTab, label">Intro paragraph</Trans></label>
          <textarea id={`${id}-intro`} value={cfg.intro ?? ""} onChange={(e) => setCfg({ ...cfg, intro: e.target.value })} rows={3} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-y" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="WorkWithUsTab, label">AI guide's name</Trans></label>
            <input id={`${id}-assistantName`} type="text" value={cfg.assistantName ?? ""} onChange={(e) => setCfg({ ...cfg, assistantName: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
          </div>
          <div>
            <p className="text-sm font-medium text-gray-700 mb-1"><Trans context="WorkWithUsTab, p">What an accepted proposal pays</Trans></p>
            <p className="text-xs text-gray-500">
              <Trans context="WorkWithUsTab, p">The village&apos;s work tokens, set on the Mint panel under &quot;The village accepts a member&apos;s proposal to work with it&quot;.
            </Trans></p>
          </div>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="WorkWithUsTab, label">Guide's opening greeting</Trans></label>
          <textarea id={`${id}-assistantGreeting`} value={cfg.assistantGreeting ?? ""} onChange={(e) => setCfg({ ...cfg, assistantGreeting: e.target.value })} rows={2} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-y" />
          <p className="text-xs text-muted-foreground mt-0.5"><Trans context="WorkWithUsTab, p">Use {nameToken} where the guide's name should appear.</Trans></p>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-sm font-medium text-gray-700"><Trans context="WorkWithUsTab, label">Reciprocity (exchange) options</Trans></label>
            <button onClick={addOpt} className="inline-flex min-h-11 shrink-0 items-center text-sm text-teal-deep font-medium hover:underline"><Trans context="WorkWithUsTab, button">+ Add option</Trans></button>
          </div>
          <div id={`${id}-reciprocityOptions`} className="space-y-3">
            {opts.map((o: any, i: number) => (
              <div key={i} className="border border-gray-200 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <input type="text" value={o.title} onChange={(e) => setOpt(i, { title: e.target.value })} placeholder={t({ message: "Title (shown)", context: "WorkWithUsTab, placeholder" })} className="min-h-11 min-w-0 flex-1 basis-40 px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                  <input type="text" value={o.value} onChange={(e) => setOpt(i, { value: e.target.value })} placeholder={t({ message: "Value (stored)", context: "WorkWithUsTab, placeholder" })} className="min-h-11 min-w-0 flex-1 basis-40 px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                  <button onClick={() => removeOpt(i)} aria-label={t({ message: "Remove this option", context: "WorkWithUsTab, aria-label" })} className="inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                </div>
                <textarea value={o.desc} onChange={(e) => setOpt(i, { desc: e.target.value })} rows={2} placeholder={t({ message: "Description", context: "WorkWithUsTab, placeholder" })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-y" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <SaveBar count={doc.count} changes={changes} onSave={save} onDiscard={doc.discard} what={t({ message: "Work With Us", context: "WorkWithUsTab, h2" })} />
    </div>
  );
}
