/**
 * "Download applicants (CSV)" on the Gate's board (the lead, 2 Dec 2026: "I need the full list of emails of people
 * who've applied ... for now just a csv file for the list would be great"). The file and who may have it are the
 * server's (server/routes/applicantsExport.ts): admins and founders, a person, never an agent.
 *
 * It stands in a small menu at the end of the board's tools (23 Dec 2026: it took a row of its own above every person).
 * It asks for the role choices first, and draws NOTHING when that is refused, so a reader who may not download sees no
 * menu at all. The file carries names, addresses, what each person proposed for, its kind, its stage, the day,
 * whether they said yes to letters and whether they are already a member; never an answer, a reference, a note or a vote.
 */
import { useEffect, useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import SmallMenu from "./SmallMenu";

type RoleChoice = { id: string; name: string };

export default function ApplicantsDownload({ token }: { token: string }) {
  const { t } = useLingui();
  const selectId = useId();
  const [roles, setRoles] = useState<RoleChoice[] | null>(null);
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void fetch(`${API_BASE}/admin/applicants-export/roles`, { headers: authHeaders(token), cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (live && j && Array.isArray(j.roles)) setRoles(j.roles.filter((x: unknown): x is RoleChoice => !!x && typeof (x as RoleChoice).id === "string" && typeof (x as RoleChoice).name === "string"));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [token]);

  if (!roles) return null;

  const download = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const q = role ? `?role=${encodeURIComponent(role)}` : "";
      const r = await fetch(`${API_BASE}/admin/applicants-export${q}`, { headers: authHeaders(token), cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "applicants.csv";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(t({ message: "The list did not download. Try again in a moment.", context: "admin gate board, the applicants download failed" }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SmallMenu name="download" label={t({ message: "Download applicants", context: "admin gate board, the applicants download, read aloud" })}>
      <label className="gate-field" htmlFor={selectId} data-gate-applicants-download="">
        <span className="gate-small">{t({ message: "Download for", context: "admin gate board, the applicants download: the label of its choice of role (one role, or every role and joining form)" })}</span>
        <select id={selectId} className="gate-input" value={role} onChange={(e) => setRole(e.target.value)} data-gate-applicants-role="">
          <option value="">{t({ message: "Every role and joining form", context: "admin gate board, the applicants download's all choice" })}</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {/* Never `disabled` while it runs: a pressed button that goes dead gives its focus away, and the menu closes on it. */}
      <button type="button" onClick={() => void download()} aria-disabled={busy} data-gate-applicants-csv="">
        {busy ? t({ message: "Preparing the list...", context: "admin gate board, the applicants download while it runs" }) : t({ message: "Download applicants (CSV)", context: "admin gate board, the applicants download button" })}
      </button>
      {error && (
        <p role="alert" className="gate-card-line">
          {error}
        </p>
      )}
    </SmallMenu>
  );
}
