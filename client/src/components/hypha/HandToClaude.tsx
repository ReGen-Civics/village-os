/**
 * HAND THIS TO YOUR CLAUDE: one press copies an instruction for an assistant the
 * steward has connected to Hypha (shared/hyphaHandoff.ts has the words). Nothing
 * is sent from here. Draws nothing when Hypha's form would refuse the values.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { handoffText, type HandOff } from "@shared/hyphaHandoff";
import type { HyphaParts } from "@shared/hyphaParts";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { BTN_SECONDARY, HINT } from "@/components/journey/look";
import { authToken } from "@/lib/gameApi";
import { ask } from "./bridgeApi";

/** `spaceSlug` left out: the village's own setting is read. */
export default function HandToClaude({ spaceSlug, ...handOff }: HandOff & { spaceSlug?: string | null }) {
  const { t } = useLingui();
  const [own, setOwn] = useState<string | null>(null);
  const [said, setSaid] = useState<"" | "copied" | "blocked">("");
  useEffect(() => {
    if (spaceSlug !== undefined) return;
    void ask<HyphaParts>(fetch(`${API_BASE}/admin/hypha/parts`, { headers: authHeaders(authToken() ?? "") })).then((got) => { if (got.ok) setOwn(got.body?.spaceSlug ?? null); });
  }, [spaceSlug]);

  const words = handoffText(handOff as HandOff, spaceSlug === undefined ? own : spaceSlug);
  if (!words) return null;
  return (
    <div className="space-y-1" data-testid="hand-to-claude">
      <button type="button" className={BTN_SECONDARY} onClick={() => void navigator.clipboard.writeText(words).then(() => setSaid("copied"), () => setSaid("blocked"))}>
        <Trans context="Hypha, button that copies an instruction for an assistant connected to Hypha">Hand this to your Claude</Trans>
      </button>
      <p role="status" className={HINT}>
        {said === "copied"
          ? t({ message: "Copied. Paste it to your Claude, and it gives you back a draft to read on Hypha.", context: "Hypha, after copying an instruction for an assistant" })
          : said === "blocked"
            ? t({ message: "Copying was blocked. Open the words below and copy them.", context: "Hypha, when the browser will not copy an instruction" })
            : t({ message: "For a Claude connected to Hypha as you. It writes a draft and submits nothing.", context: "Hypha, under the button that copies an instruction for an assistant" })}
      </p>
      <details open={said === "blocked" || undefined}>
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-foreground"><Trans context="Hypha, fold over an instruction for an assistant">What it says</Trans></summary>
        <pre className="max-h-72 select-all overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-xs [overflow-wrap:anywhere] text-foreground">{words}</pre>
      </details>
    </div>
  );
}
