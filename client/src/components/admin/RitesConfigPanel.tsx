/**
 * The rites module's card setting: the village's whole `village-rites/1`
 * document (shared/rites.ts), pasted or edited as text, read by the same rules
 * the server reads it with before anything saves. Every problem is named; a
 * document with any is not sent. Saving replaces the document whole through
 * `PUT /api/admin/modules/rites/config`, so a removed rite is really gone.
 */
import { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { parseRitesConfig, RITES_FORMAT } from "@shared/rites";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { docChangeCount } from "@/lib/unsavedChanges";
import { useModuleConfig } from "./ModuleConfigPanels";

export default function RitesConfigPanel({ password }: { password: string }) {
  const { t } = useLingui();
  const { config, loading } = useModuleConfig("rites", password);
  const [text, setText] = useState("");
  const [base, setBase] = useState("");
  const id = useId();

  useEffect(() => {
    if (loading) return;
    const read = JSON.stringify(config && Object.keys(config).length ? config : { format: RITES_FORMAT, rites: [] }, null, 2);
    setBase(read);
    setText(read);
  }, [config, loading]);

  const read = useMemo(() => {
    try {
      return { parsed: JSON.parse(text) as unknown, error: "" };
    } catch (e) {
      return { parsed: null, error: (e as Error).message };
    }
  }, [text]);
  const problems = read.error ? [t({ message: `This is not JSON yet: ${read.error}`, context: "rites admin" })] : parseRitesConfig(read.parsed).problems;
  const rites = read.error ? [] : parseRitesConfig(read.parsed).config.rites;

  const failed = t({ message: "That did not save", context: "rites admin" });
  const save = async (): Promise<SaveResult> => {
    if (problems.length) return { ok: false, reason: problems[0] };
    const sent = text;
    try {
      const res = await fetch(`${API_BASE}/admin/modules/rites/config`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ config: read.parsed }),
      });
      if (!res.ok) return { ok: false, reason: refusal(await res.json().catch(() => ({})), failed) };
      toast.success(t({ message: "The rites document is saved", context: "rites admin" }));
      setBase(sent);
      return { ok: true };
    } catch {
      return { ok: false, reason: failed };
    }
  };

  if (loading) return <p className="text-sm text-muted-foreground"><Trans context="rites admin">Reading the document...</Trans></p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-foreground">
        <Trans context="rites admin">
          The village's rites, their spoken lines, every word on the joining screens, the photos and the colours, in one document. Paste a village-rites/1 file or edit it here.
        </Trans>
      </p>
      <textarea
        id={id}
        className="w-full min-h-[320px] font-mono text-xs border border-border rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-teal-deep"
        value={text}
        spellCheck={false}
        aria-label={t({ message: "The rites document", context: "rites admin" })}
        onChange={(e) => setText(e.target.value)}
      />
      {problems.length ? (
        <ul className="text-sm text-foreground bg-muted border border-border rounded-lg p-3 list-disc pl-6">
          {problems.slice(0, 20).map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-foreground">
          <Trans context="rites admin">Reads clean: {rites.length} rites, in this order: {rites.map((r) => r.todo).join(", ")}.</Trans>
        </p>
      )}
      <SaveBar
        count={docChangeCount(base, text)}
        changes={() => [{ label: t({ message: "The rites document", context: "rites admin" }), at: id }]}
        onSave={save}
        onDiscard={() => setText(base)}
        what={t({ message: "The rites document", context: "rites admin" })}
      />
    </div>
  );
}
