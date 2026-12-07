/**
 * THE SEED VAULT, on the Host stone: two seed jars, one per backup copy, read from the notes the
 * backup jobs send after every run (`GET /api/admin/backup/seed-vault`, shared/seedVault.ts).
 *
 * Each jar says when its copy last kept the village's seeds and whether the restore drill opened
 * them. A missed night gets one sentence that names the fix. The moon count is the village's own
 * number for the current real moon, never a person's. Read-only: nothing here writes.
 *
 * A village whose jobs send no notes sees each jar say so, with the runbook as the door.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import MoonGlyph from "@/components/calendar/MoonGlyph";
import { HINT, LABEL, LINK_DOOR, TILE } from "@/components/journey/look";
import { FORK_RUNBOOK_URL } from "@shared/launchRequirements";
import { moonPhase } from "@shared/lunar";
import type { SeedJar, SeedVaultCopy, SeedVaultView } from "@shared/seedVault";

/** The runbook beside the fork runbook, on the platform's own repository. */
const RUNBOOK_HEARTBEAT = `${FORK_RUNBOOK_URL.replace(/FORK_RUNBOOK\.md$/, "RUNBOOK.md")}#the-seed-vault-backup-heartbeats`;

/** A seed: filled gold when kept and opened, a gold ring when not. */
function Seed({ kept }: { kept: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" className="shrink-0 text-notice">
      <circle cx="12" cy="12" r="9" fill={kept ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" fill="none" stroke={kept ? "var(--background, #fffaf1)" : "currentColor"} strokeWidth="1.5" />
    </svg>
  );
}

function Jar({ jar, when }: { jar: SeedJar; when: (iso: string) => string }) {
  const { t } = useLingui();
  const names: Record<SeedVaultCopy, string> = {
    github: t({ message: "The GitHub copy", context: "seed vault, the backup kept beside the code" }),
    offsite: t({ message: "The offsite copy", context: "seed vault, the backup kept away from the code host" }),
  };
  const kept = !jar.missed && !jar.failedStep;
  let block: string | null = null;
  if (jar.silent) {
    block = t({ message: "No note from this copy yet. Switch on its heartbeat with the runbook's steps.", context: "seed vault, a copy that has never sent a note" });
  } else if (jar.failedStep) {
    block = t({ message: `The last run stopped at ${jar.failedStep}. Open the run log and fix that step.`, context: "seed vault, the newest run failed, naming its step" });
  } else if (jar.missed) {
    block = t({ message: "Last night's seeds did not reach this copy. Open the run log to find the step.", context: "seed vault, no kept night in the last 30 hours" });
  }
  return (
    <div className={`${TILE} flex flex-col gap-2`} data-seed-jar={jar.copy} data-kept={kept ? "yes" : "no"}>
      <div className="flex items-center gap-3">
        <Seed kept={kept} />
        <p className={LABEL}>{names[jar.copy]}</p>
      </div>
      {jar.lastKeptAt ? (
        <p className="m-0 text-sm text-foreground">
          {t({ message: `Kept ${when(jar.lastKeptAt)}. The drill opened the seeds.`, context: "seed vault, when this copy last kept the seeds" })}
        </p>
      ) : null}
      {block ? (
        <p className="m-0 text-sm text-destructive" role="status">
          {block}
        </p>
      ) : null}
      {jar.runUrl && !kept ? (
        <a href={jar.runUrl} className={LINK_DOOR} target="_blank" rel="noreferrer">
          <Trans context="seed vault, the link to the backup job's run log">Open the run log</Trans>
        </a>
      ) : jar.silent ? (
        <a href={RUNBOOK_HEARTBEAT} className={LINK_DOOR} target="_blank" rel="noreferrer">
          <Trans context="seed vault, the link to the runbook section on heartbeats">The heartbeat steps</Trans>
        </a>
      ) : null}
    </div>
  );
}

export default function SeedVaultHere({ token }: { token: string }) {
  const { t, i18n } = useLingui();
  const [view, setView] = useState<SeedVaultView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/admin/backup/seed-vault`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: SeedVaultView) => {
        if (live) setView(body);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [token]);

  if (failed) {
    return (
      <p className={HINT} role="alert">
        <Trans context="seed vault, the read failed">The Seed Vault did not load. Reload to try again.</Trans>
      </p>
    );
  }
  if (!view) {
    return (
      <p className={HINT} aria-busy="true">
        <Trans context="seed vault, while it is read">Reading the Seed Vault.</Trans>
      </p>
    );
  }
  const when = (iso: string) => new Date(iso).toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" });
  const best = Math.max(...view.jars.map((j) => j.keptThisMoon));
  const nights = view.nightsThisMoon;
  return (
    <div className="flex flex-col gap-3" data-seed-vault={`${best}/${nights}`}>
      <div className="flex items-center gap-3">
        <MoonGlyph phase={moonPhase(new Date())} size={28} />
        <p className={LABEL}>{t({ message: `${best}/${nights} nights kept this moon`, context: "seed vault, the village's own count of kept nights in the current moon" })}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {view.jars.map((jar) => (
          <Jar key={jar.copy} jar={jar} when={when} />
        ))}
      </div>
      <p className={HINT}>
        <Trans context="seed vault, lore line">A village that can replant its seeds can lose a season and still keep its story.</Trans>
      </p>
    </div>
  );
}
