/**
 * The import's calls, in the order they go, through doors that already exist.
 *
 * shared/regenImport.ts builds every body; this file only sends them and says
 * what came back. The order is the one that header gives: the needs first,
 * because a seat can only be tagged with a need the village has taken on;
 * the org draft next, which writes nothing live until it is published; and
 * after the publish, the three kinds of call that need the seats and circles
 * to exist.
 *
 * A REFUSAL IS PRINTED AS RECEIVED. Every route here refuses in a whole
 * sentence, and `refusal` (./adminApi) picks it out. Nothing is paraphrased.
 *
 * THE NEEDS WRITE STOPS EVERYTHING AFTER IT. It is all or nothing on the
 * server, and the seats' tags depend on it, so a refused scope ends the load
 * there. A refused tag or declaration after a publish does not undo the
 * publish: it is listed, and the founder can do that one by hand.
 */
import type { LiveVillage } from "@shared/regenImport";
import {
  afterPublishFor,
  draftChangesFor,
  draftWordsFor,
  scopeBodyFor,
  type ImportChoices,
  type ImportPlan,
} from "@shared/regenImport";
import { decidesByLabel, needName } from "@shared/regenImport";
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { API_BASE, authHeaders, refusal } from "./adminApi";

export type StepKind = "needs" | "whole" | "draft" | "publish" | "decides" | "links" | "forming" | "revert" | "withdraw";

export interface StepResult {
  kind: StepKind;
  label: string;
  ok: boolean;
  /** The server's own sentence when it refused, else what happened. */
  message: string;
}

export interface DraftPreview {
  lines: { reads: string; blocked: string | null }[];
  blocked: number;
}

/** The title every draft this screen makes starts with, so the screen can find its own again. */
// i18n-ok: key, the draft title shared/regenImport.ts writes starts with this and openImportDrafts matches on it
export const IMPORT_DRAFT_PREFIX = "Started from ";

async function send(password: string, path: string, method: string, body?: unknown): Promise<{ ok: boolean; status: number; json: any }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: authHeaders(password, body === undefined ? {} : { "Content-Type": "application/json" }),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: { error: i18n._(msg({ message: "That did not reach the server. Nothing after it was sent.", context: "profile import, a call that never reached the server" })) } };
  }
}

/** The village as the plan reads it. Each of the three reads has to answer, or there is nothing honest to compare against. */
export async function readLive(password: string): Promise<{ ok: true; live: LiveVillage } | { ok: false; error: string }> {
  const [scope, org, season] = await Promise.all([
    send(password, "/needs/scope", "GET"),
    send(password, "/org", "GET"),
    send(password, "/season", "GET"),
  ]);
  if (!scope.ok) return { ok: false, error: refusal(scope.json, i18n._(msg({ message: "What this village is for could not be read, so the file cannot be compared against it yet.", context: "profile import, the needs scope could not be read" }))) };
  if (!org.ok) return { ok: false, error: refusal(org.json, i18n._(msg({ message: "The org chart could not be read, so the file cannot be compared against it yet.", context: "profile import, the org chart could not be read" }))) };
  const rows: any[] = Array.isArray(scope.json?.scope) ? scope.json.scope : [];
  const circles: any[] = Array.isArray(org.json?.circles) ? org.json.circles : [];
  const roles: any[] = Array.isArray(org.json?.roles) ? org.json.roles : [];
  const current = season.ok ? season.json?.current : null;
  return {
    ok: true,
    live: {
      scope: rows.map((r) => ({
        needKey: String(r.needKey),
        label: String(r.label ?? r.needKey),
        depthTarget: String(r.depthTarget ?? ""),
        breadthTargetPct: Number(r.breadthTargetPct ?? 100),
        retired: r.active === false || !!r.retiredAt,
      })),
      circles: circles.map((c) => ({
        id: String(c.id),
        name: String(c.name ?? c.id),
        status: String(c.status ?? "active"),
        isExample: !!c.isExample,
        aliases: Array.isArray(c.aliases) ? c.aliases.map(String) : [],
        decidesBy: c.decidesBy ? String(c.decidesBy) : null,
        decidesByGloss: c.decidesByGloss ? String(c.decidesByGloss) : null,
      })),
      seats: roles
        .filter((r) => !r.isExample)
        .map((r) => ({
          id: String(r.id),
          name: String(r.name ?? r.id),
          circleId: r.circleId ? String(r.circleId) : null,
          holders: (Array.isArray(r.holders) ? r.holders : []).map((h: any) => String(h?.name ?? "")).filter(Boolean),
        })),
      seasonEnds: !!(current && current.endsOn),
    },
  };
}

/** The drafts this screen made that nobody has published or withdrawn yet. */
export async function openImportDrafts(password: string): Promise<{ id: string; title: string; changes: number }[]> {
  const r = await send(password, "/admin/org/drafts", "GET");
  if (!r.ok || !Array.isArray(r.json)) return [];
  return r.json
    .filter((d: any) => d?.status === "open" && String(d?.title ?? "").startsWith(IMPORT_DRAFT_PREFIX))
    .map((d: any) => ({ id: String(d.id), title: String(d.title), changes: Array.isArray(d.changes) ? d.changes.length : 0 }));
}

export async function previewOf(password: string, draftId: string): Promise<DraftPreview | null> {
  const r = await send(password, `/admin/org/drafts/${encodeURIComponent(draftId)}/preview`, "GET");
  if (!r.ok) return null;
  const lines: any[] = Array.isArray(r.json?.lines) ? r.json.lines : [];
  return { lines: lines.map((l) => ({ reads: String(l.reads ?? ""), blocked: l.blocked ? String(l.blocked) : null })), blocked: Number(r.json?.blocked ?? 0) };
}

/**
 * Load what the founder kept, up to the draft. Nothing in the org chart is
 * live until the draft is published; the needs and the whole-village figure
 * are, because they describe and gate nothing.
 */
export async function loadKept(
  password: string,
  plan: ImportPlan,
  choices: ImportChoices,
): Promise<{ steps: StepResult[]; draftId: string | null; preview: DraftPreview | null; stopped: boolean }> {
  const steps: StepResult[] = [];
  const scope = scopeBodyFor(plan, choices);
  if (scope) {
    const r = await send(password, "/admin/needs/scope", "PUT", scope);
    const label = i18n._(msg({ message: plural(scope.needs.length, { one: "# human need", other: "# human needs" }), context: "profile import, a step: how many human needs were saved" }));
    if (!r.ok) {
      steps.push({ kind: "needs", label, ok: false, message: refusal(r.json, i18n._(msg({ message: "The needs were not saved, so nothing after them was sent.", context: "profile import, the needs write was refused" }))) });
      return { steps, draftId: null, preview: null, stopped: true };
    }
    steps.push({ kind: "needs", label, ok: true, message: i18n._(msg({ message: "Saved on What this village is for.", context: "profile import, the needs write went through" })) });
  }
  if (choices.totality && plan.totality) {
    const r = await send(password, "/admin/variables/needs.totality_target_pct", "PUT", { value: plan.totality.pct });
    steps.push({
      kind: "whole",
      label: i18n._(msg({ message: `${plan.totality.pct} percent of your people's human needs`, context: "profile import, a step: the whole-village figure" })),
      ok: r.ok,
      message: r.ok ? i18n._(msg({ message: "Saved.", context: "profile import, the whole-village figure was saved" })) : refusal(r.json, i18n._(msg({ message: "That figure was not saved.", context: "profile import, the whole-village figure was refused" }))),
    });
  }

  const changes = draftChangesFor(plan, choices);
  if (!changes.length) {
    // No draft to publish, so the calls that wait for one have nothing to wait for.
    steps.push(...(await finish(password, plan, choices)));
    return { steps, draftId: null, preview: null, stopped: false };
  }
  const words = draftWordsFor(plan.profile);
  const made = await send(password, "/admin/org/drafts", "POST", words);
  const draftId = made.ok && made.json?.id ? String(made.json.id) : null;
  if (!draftId) {
    steps.push({ kind: "draft", label: words.title, ok: false, message: refusal(made.json, i18n._(msg({ message: "The draft could not be made. Nothing in your org chart changed.", context: "profile import, the draft could not be made" }))) });
    return { steps, draftId: null, preview: null, stopped: true };
  }
  for (const c of changes) {
    const r = await send(password, `/admin/org/drafts/${encodeURIComponent(draftId)}/changes`, "POST", c);
    if (!r.ok) {
      const why = refusal(r.json, i18n._(msg({ message: "A line of the draft was refused.", context: "profile import, one line of the draft was refused" })));
      const gone = await send(password, `/review/drafts/${encodeURIComponent(draftId)}/withdraw`, "POST", {});
      steps.push({
        kind: "draft",
        label: words.title,
        ok: false,
        message: gone.ok
          ? i18n._(msg({ message: `${why} The half-made draft was withdrawn, so nothing in your org chart changed.`, context: "profile import, a draft line was refused and the half-made draft was withdrawn" }))
          : i18n._(msg({ message: `${why} Nothing in your org chart changed. The half-made draft is still open, listed above as a draft from an earlier load: withdraw it there.`, context: "profile import, a draft line was refused and the half-made draft is still open" })),
      });
      // Never the draft on screen: a half-made draft is withdrawn, never published.
      return { steps, draftId: null, preview: null, stopped: true };
    }
  }
  steps.push({ kind: "draft", label: words.title, ok: true, message: i18n._(msg({ message: plural(changes.length, { one: "# line, waiting for you to read and publish.", other: "# lines, waiting for you to read and publish." }), context: "profile import, the draft was made" })) });
  return { steps, draftId, preview: await previewOf(password, draftId), stopped: false };
}

/** Publish the draft, then everything that needed its seats and circles to exist. */
export async function publishAndFinish(
  password: string,
  plan: ImportPlan | null,
  choices: ImportChoices | null,
  draftId: string,
): Promise<StepResult[]> {
  const r = await send(password, `/admin/org/drafts/${encodeURIComponent(draftId)}/publish`, "POST", {});
  if (!r.ok) return [{ kind: "publish", label: i18n._(msg({ message: "The draft", context: "profile import, a step's name, the draft" })), ok: false, message: refusal(r.json, i18n._(msg({ message: "The draft was not published. Nothing in your org chart changed.", context: "profile import, the publish was refused" }))) }];
  const steps: StepResult[] = [{ kind: "publish", label: i18n._(msg({ message: "The draft", context: "profile import, a step's name, the draft" })), ok: true, message: i18n._(msg({ message: plural(Number(r.json?.applied ?? 0), { one: "Published: # change applied at once.", other: "Published: # changes applied at once." }), context: "profile import, the draft was published" })) }];
  if (plan && choices) steps.push(...(await finish(password, plan, choices)));
  return steps;
}

async function finish(password: string, plan: ImportPlan, choices: ImportChoices): Promise<StepResult[]> {
  const live = await readLive(password);
  const liveScope = live.ok ? live.live.scope.filter((s) => !s.retired).map((s) => s.needKey) : [];
  const after = afterPublishFor(plan, choices, liveScope);
  const steps: StepResult[] = [];
  for (const d of after.decides) {
    const body = d.decidesBy === "other" ? { decidesBy: d.decidesBy, decidesByGloss: d.decidesByGloss } : { decidesBy: d.decidesBy };
    const r = await send(password, `/org/circles/${encodeURIComponent(d.circleId)}/decides`, "PUT", body);
    steps.push({ kind: "decides", label: i18n._(msg({ message: `${d.circleName} decides: ${decidesByLabel(d.decidesBy, d.decidesByGloss)}`, context: "profile import, a step: how a circle decides" })), ok: r.ok, message: r.ok ? i18n._(msg({ message: "Declared.", context: "profile import, a circle's way of deciding was saved" })) : refusal(r.json, i18n._(msg({ message: "Not declared.", context: "profile import, a circle's way of deciding was refused" }))) });
  }
  for (const l of after.links) {
    const { seatName, ...body } = l;
    const r = await send(password, "/admin/needs/links", "POST", body);
    const need = needName(l.needKey, plan.needs.concat(plan.ownNeeds).find((n) => n.needKey === l.needKey)?.label);
    steps.push({ kind: "links", label: i18n._(msg({ message: `${seatName} meets ${need}`, context: "profile import, a step: a role meets a human need" })), ok: r.ok, message: r.ok ? i18n._(msg({ message: "Tagged.", context: "profile import, a role was tagged with a need" })) : refusal(r.json, i18n._(msg({ message: "Not tagged.", context: "profile import, a role tag was refused" }))) });
  }
  for (const f of after.forming) {
    const r = await send(password, `/admin/circles/${encodeURIComponent(f.circleId)}`, "PUT", { status: "forming" });
    steps.push({ kind: "forming", label: i18n._(msg({ message: `${f.circleName} is forming`, context: "profile import, a step: a circle is marked forming" })), ok: r.ok, message: r.ok ? i18n._(msg({ message: "Marked forming.", context: "profile import, a circle was marked forming" })) : refusal(r.json, i18n._(msg({ message: "Not changed.", context: "profile import, a circle's status was refused" }))) });
  }
  return steps;
}

export async function revertImportDraft(password: string, draftId: string): Promise<StepResult> {
  const r = await send(password, `/admin/org/drafts/${encodeURIComponent(draftId)}/revert`, "POST", {});
  return { kind: "revert", label: i18n._(msg({ message: "The draft", context: "profile import, a step's name, the draft" })), ok: r.ok, message: r.ok ? i18n._(msg({ message: "Reverted. What was there before it is back, and the roles it made are resting.", context: "profile import, the draft was reverted" })) : refusal(r.json, i18n._(msg({ message: "The draft was not reverted.", context: "profile import, the revert was refused" }))) };
}

export async function withdrawImportDraft(password: string, draftId: string): Promise<StepResult> {
  const r = await send(password, `/review/drafts/${encodeURIComponent(draftId)}/withdraw`, "POST", {});
  return { kind: "withdraw", label: i18n._(msg({ message: "The draft", context: "profile import, a step's name, the draft" })), ok: r.ok, message: r.ok ? i18n._(msg({ message: "Withdrawn. Nothing in it was applied.", context: "profile import, the draft was withdrawn" })) : refusal(r.json, i18n._(msg({ message: "The draft was not withdrawn.", context: "profile import, the withdrawal was refused" }))) };
}
