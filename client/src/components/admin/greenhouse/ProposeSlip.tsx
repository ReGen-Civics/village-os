/**
 * PROPOSE TO THE VILLAGE (design GREENHOUSE.md, 2.9 and step 7 of 5.3): the way forward on a dial the reader may not
 * change alone, drawn on the card itself before any press.
 *
 * The kit's consequence panel says in full what the press does and who is told; the kit's slip carries the dial, its
 * value now, the value asked for and the reason (the kit's text box, voice on), then the press. It posts through the
 * route members already propose by (`POST /api/game/mechanics/proposals`, `{ title, rationale, changes: [{ key, to }] }`),
 * as the person, and reads the proposal back from the village's own list (`GET /api/game/mechanics/proposals`). It never
 * calls the dial's own route. No route is added.
 */
import { useRef } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitTells } from "@/components/kit/KitAct";
import { KitSlip, type SlipActResult, type SlipRecord } from "@/components/kit/KitSlip";
import { authHeaders } from "@/components/admin/adminApi";
import type { DialRow } from "./dials";

/** The vote that changes a dial, from its criticality (routine when absent). */
export type VoteTier = "routine" | "structural" | "constitutional";
export const tierOf = (d: Pick<DialRow, "criticality">): VoteTier =>
  d.criticality === "constitutional" ? "constitutional" : d.criticality === "structural" ? "structural" : "routine";

/** The proposal's body, as the members' page sends it. */
export function proposalBody(d: Pick<DialRow, "key" | "label">, to: string, why: string, title: string) {
  return { title: title.slice(0, 200), rationale: why, changes: [{ key: d.key, to }] };
}

export default function ProposeSlip({ dial: d, token, supportNeeded, shown }: { dial: DialRow; token: string; supportNeeded: string | null; shown: string }) {
  const { t } = useLingui();
  // The filed proposal's id, kept across the slip's own redraws so the read-back finds it.
  const lastId = useRef("");
  const label = d.label || d.key;
  const tier = tierOf(d);
  // A choice dial takes one of its own values, as the route checks them; the field names them before the press.
  const choices = d.choices?.length ? d.choices.map((c) => c.value).join(", ") : null;
  const tierWords =
    tier === "constitutional"
      ? t({ message: "the village's highest vote", context: "greenhouse propose, the vote that decides" })
      : tier === "structural"
        ? t({ message: "a structural vote", context: "greenhouse propose, the vote that decides" })
        : t({ message: "a routine vote", context: "greenhouse propose, the vote that decides" });
  const when =
    d.applyTiming === "cycle-close"
      ? t({ message: "If the vote carries, it takes effect at the next cycle close after the vote.", context: "greenhouse propose, when it lands" })
      : t({ message: "If the vote carries, it takes effect when the vote's own timing says, the next moon unless the proposal names another.", context: "greenhouse propose, when it lands" });
  const support = supportNeeded
    ? t({ message: `It opens for the village's vote once ${supportNeeded} members support it.`, context: "greenhouse propose, the support bar" })
    : t({ message: "It opens for the village's vote once enough members support it.", context: "greenhouse propose, the support bar" });
  const titleOf = (to: string) => t({ message: `Change ${label} to ${to}`, context: "greenhouse propose, the proposal's title" });

  const onAct = async (values: Record<string, string>): Promise<SlipActResult> => {
    const to = (values.to ?? "").trim();
    const res = await fetch("/api/game/mechanics/proposals", {
      method: "POST",
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify(proposalBody(d, to, (values.why ?? "").trim(), titleOf(to))),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      lastId.current = String(body?.id ?? "");
      return { ok: true };
    }
    const problems = Array.isArray(body?.problems) ? `: ${body.problems.map((p: unknown) => (typeof p === "string" ? p : String((p as { problem?: string; error?: string })?.problem ?? (p as { error?: string })?.error ?? ""))).join("; ")}` : "";
    return { ok: false, said: `${String(body?.error ?? body?.message ?? t({ message: "The proposal was not filed.", context: "greenhouse propose, refused with no words" }))}${problems}` };
  };

  const readBack = async (): Promise<SlipRecord> => {
    const res = await fetch("/api/game/mechanics/proposals", { headers: authHeaders(token) });
    const list = (await res.json()) as Array<{ id: string; title: string; status: string }>;
    const p = list.find((x) => x.id === lastId.current);
    if (!p) throw new Error("not found");
    return {
      rows: [{ id: p.id, label: p.title, amount: p.status === "open" ? t({ message: "Open for support", context: "greenhouse propose, the proposal's state" }) : t({ message: "A draft, waiting for a sponsor", context: "greenhouse propose, the proposal's state" }) }],
      note: t({ message: "Thanks. Your proposal is in.", context: "greenhouse propose, filed" }),
    };
  };

  return (
    <section className="flex flex-col gap-3" data-greenhouse-propose={d.key}>
      <KitTells
        does={t({ message: `Files a proposal to change ${label}. Nothing changes now: the village decides by ${tierWords}. ${support} ${when}`, context: "greenhouse propose, what this does" })}
        told={[
          t({ message: "Every member sees it among the village's proposals.", context: "greenhouse propose, who is told" }),
          t({ message: "The holders of the power to turn the village's dials are told it was filed.", context: "greenhouse propose, who is told" }),
        ]}
      />
      <KitSlip
        title={t({ message: `Propose a change to ${label}`, context: "greenhouse propose, the slip's heading" })}
        moves={{ none: t({ message: `No value moves. Value now: ${shown}.`, context: "greenhouse propose, the slip" }) }}
        told={{
          people: [],
          notice: { title: t({ message: "In the village's news", context: "greenhouse propose, the notice" }), body: t({ message: `You proposed a change to the game's rules: Change ${label} to the value you ask for.`, context: "greenhouse propose, the notice" }) },
          count: t({ message: "One line in the village's news, and a note to each holder of the power to turn its dials.", context: "greenhouse propose, how many are told" }),
        }}
        undo={{ kind: "yes", how: t({ message: "Yes. You can withdraw it until its vote opens.", context: "greenhouse propose, can it be undone" }) }}
        power={{ power: t({ message: "As a member: any member may propose. Below the proposer bar it is kept as a draft until someone with standing sponsors it.", context: "greenhouse propose, the power used" }) }}
        fields={[
          { kind: "plain", key: "to", label: choices ? t({ message: `The value you ask for (one of: ${choices})`, context: "greenhouse propose, a field with choices" }) : t({ message: "The value you ask for", context: "greenhouse propose, a field" }), required: true },
          { kind: "reason", key: "why", label: t({ message: "Why the village should make this change", context: "greenhouse propose, a field" }), required: true },
        ]}
        actLabel={(v) => t({ message: `Send the proposal: ${label} to ${(v.to ?? "").trim() || "?"}`, context: "greenhouse propose, the press" })}
        onAct={onAct}
        readBack={readBack}
      />
    </section>
  );
}
