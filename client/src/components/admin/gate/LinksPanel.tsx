/**
 * "LINKS" ON THE GATE'S BOARD (the coordinator's audit, 2 Dec 2026: the open-proposal desk's link tools were reachable
 * only through Fire, More rooms, All forms). A panel on the Roles tab, closed until a person opens it, beside "How roles
 * are going": the public link's switch and what public proposals are for, the public address to copy, a link made for
 * one person (its address shown once, when it is made: only its hash is kept), and switching a link off.
 *
 * The desk's own routes (server/routes/openProposals.ts), the same people the desk lets act on them: the welcoming role's
 * people, or a holder of `intake.moderate`. A reader the server refuses is told the server's own words. No new route.
 */
import { useId, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { OPEN_WORDS } from "@shared/openProposals";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import MicInput from "@/components/form/MicInput";
import { startSecretCopy } from "@/lib/secretCopy";
import type { DeskLinks } from "./deskTools";

export default function LinksPanel({ links, token, onChanged }: { links: DeskLinks; token: string; onChanged: () => void }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [made, setMade] = useState<{ label: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const id = useId();
  const publicUrl = `${window.location.origin}${links.publicPath}`;
  const linkMade = OPEN_WORDS.linkMade;
  const madeFor = made?.label ?? "";

  const call = async (path: string, method: string, body?: unknown): Promise<Record<string, unknown> | null> => {
    setBusy(true);
    setSaid("");
    try {
      const res = await fetch(`${API_BASE}${path}`, { method, headers: authHeaders(token, body === undefined ? {} : { "Content-Type": "application/json" }), body: body === undefined ? undefined : JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : t({ message: "That did not work. Try again.", context: "admin gate links, a refusal with no words" }));
      if (typeof data.message === "string") setSaid(data.message);
      onChanged();
      return data;
    } catch (e) {
      setSaid(e instanceof Error ? e.message : t({ message: "That did not work. Try again.", context: "admin gate links, a refusal with no words" }));
      return null;
    } finally {
      setBusy(false);
    }
  };
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(
      () => setSaid(t({ message: "Copied.", context: "admin gate links, an address copied" })),
      () => setSaid(t({ message: "Could not copy. Select the address and copy it yourself.", context: "admin gate links, copying failed" })),
    );
  };

  return (
    <section className="gate-band gate-links" data-gate-links={open ? "open" : "closed"} aria-label={t({ message: "Links people propose through", context: "admin gate board, the panel of proposal links" })}>
      <button type="button" className="gate-retry" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} data-gate-links-toggle="">
        {open ? <Trans context="admin gate board, closes the panel of proposal links">Hide the links</Trans> : <Trans context="admin gate board, opens the panel of proposal links">Links</Trans>}
      </button>
      {open ? (
        <div id={id} className="gate-links-body" data-gate-links-body="">
          <label className="gate-check">
            <input type="checkbox" checked={links.publicLink} disabled={busy} onChange={(e) => void call("/admin/open-proposals/settings", "PUT", { publicLink: e.target.checked })} data-gate-links-public="" />
            <Trans context="admin gate links, the public link's switch">The public link is on: anyone with it can propose</Trans>
          </label>
          <fieldset className="gate-decide-why">
            <legend className="gate-small"><Trans context="admin gate links, what public proposals are for">Proposals are for:</Trans></legend>
            <div className="gate-card-acts">
              {(["season", "moon"] as const).map((m) => (
                <label key={m} className="gate-open">
                  <input type="radio" name={`${id}-term`} checked={links.term === m} disabled={busy} onChange={() => void call("/admin/open-proposals/settings", "PUT", { term: m })} data-gate-links-term={m} />{" "}
                  {m === "season" ? t({ message: "next season", context: "open proposals desk term" }) : t({ message: "this moon (from its new moon to the next)", context: "open proposals desk term" })}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="gate-links-address">
            <code data-gate-links-public-url="">{publicUrl}</code>{" "}
            <button type="button" className="gate-open" onClick={() => copy(publicUrl)}><Trans context="admin gate links, copy an address">Copy</Trans></button>
          </p>

          <h4 className="gate-role"><Trans context="admin gate links, the heading for one-person links">A link for one person</Trans></h4>
          <form
            className="gate-links-make"
            onSubmit={(e) => {
              e.preventDefault();
              if (!label.trim()) return;
              const clip = startSecretCopy();
              void call("/admin/open-proposals/links", "POST", { label }).then((d) => {
                if (d && typeof d.url === "string") {
                  setMade({ label: typeof d.label === "string" ? d.label : label, url: d.url });
                  setLabel("");
                  void clip.give(d.url, { kind: "link" });
                } else clip.drop();
              });
            }}
          >
            <label className="gate-small gate-field">
              <Trans context="admin gate links, who a one-person link is for">Who it's for (only you see this)</Trans>
              <MicInput className="gate-input" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} data-gate-links-label="" />
            </label>
            <button type="submit" className="gate-open" disabled={busy || !label.trim()} data-gate-links-make="">
              <Trans context="admin gate links, make a one-person link">Make a link</Trans>
            </button>
          </form>
          {made ? (
            <div className="gate-next" data-gate-links-made="">
              <p className="gate-small"><Trans context="admin gate links, a one-person link just made">{linkMade} For {madeFor}:</Trans></p>
              <p className="gate-links-address">
                <code>{made.url}</code>{" "}
                <button type="button" className="gate-open" onClick={() => copy(made.url)}><Trans context="admin gate links, copy an address">Copy</Trans></button>
              </p>
            </div>
          ) : null}
          {links.links.length ? (
            <ul className="gate-links-list">
              {links.links.map((l) => (
                <li key={l.id} data-gate-links-link={l.id}>
                  <span>
                    {l.label}
                    {l.on ? null : <> <Trans context="admin gate links, a link already switched off">(switched off)</Trans></>}
                  </span>
                  {l.on ? (
                    <button type="button" className="gate-open" disabled={busy} onClick={() => void call(`/admin/open-proposals/links/${encodeURIComponent(l.id)}/revoke`, "POST")} data-gate-links-revoke={l.id}>
                      <Trans context="admin gate links, switch a one-person link off">Switch off</Trans>
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="gate-live" role="status" aria-live="polite" data-gate-links-said="">{said}</p>
        </div>
      ) : null}
    </section>
  );
}
