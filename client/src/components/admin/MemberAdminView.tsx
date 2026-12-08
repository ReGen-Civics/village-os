/**
 * THE ADMIN PANEL, AS A MEMBER SEES IT (Rye, Q5, 2026-11-01; ROLE_POWERS_DESIGN.md §4.5).
 *
 * "The admin panel should be open to ALL members to see. They need the power
 * to change something without a vote." A signed-in account that is not an
 * admin used to meet "Not an admin" here. Now it reads what the server lets
 * every member read (server/lib/memberReadable.ts), with nothing on the page
 * that could change it.
 *
 * READ-ONLY BY CONSTRUCTION. This view calls only the allow-listed GETs and
 * renders no write control at all. The admin tabs are not reused, because each
 * carries its own inline save buttons; hiding them one by one would be a
 * promise kept in forty places. A section appears here when the server opens
 * its read, and not before.
 *
 * The server decides who reads: a guest, or anyone who left, is refused, and
 * the page says so in one line.
 *
 * NIGHT, LIKE THE REST OF ADMIN (the lead, 30 Nov 2026: "night wins", rule 14 of docs/admin-garden/README.md). The
 * page sets the semantic tokens to the night palette itself (`NIGHT`, the same mapping gardenScope.css makes), so it is
 * night whatever the site's day or night setting, and /admin loads no garden code with the dial off.
 * The 2026-09-04 light-only ruling no longer holds here.
 */
import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { authToken } from "@/lib/gameApi";
import { capabilityLabel } from "@shared/capabilities";
import { PageLanguageBar } from "@/i18n/PageLanguageBar";
import { Trans, useLingui } from "@lingui/react/macro";

/** The night palette on the semantic tokens, as the garden's scope maps them (gardenScope.css), the village's own first. */
const NIGHT = [
  "[--background:var(--night-ground,var(--pal-night-ground))]",
  "[--foreground:var(--night-ink,var(--pal-night-ink))]",
  "[--card:var(--night-panel,var(--pal-night-panel))]",
  "[--card-foreground:var(--night-ink,var(--pal-night-ink))]",
  "[--muted:var(--night-panel-raised,var(--pal-night-panel-raised))]",
  "[--muted-foreground:var(--night-ink-dim,var(--pal-night-ink-dim))]",
  "[--border:var(--night-edge,var(--pal-night-edge))]",
].join(" ");

interface HoldingPayload {
  powers: Array<{ capability: string; title: string; consequence: string; heldBy: { roleName: string | null; roleId: string } | null }>;
  roles: Array<{ id: string; name: string; capabilities: string[]; isExample: boolean; holderCount: number }>;
}
interface Expiring {
  assignmentId: string;
  roleName: string;
  holder: string | null;
  lapsed: boolean;
}

/** The first word of a name: the house form names a holder by first name only (Rye, 2026-10-30). */
const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;

type Read<T> = { state: "loading" } | { state: "refused" } | { state: "ready"; data: T };

async function read<T>(path: string): Promise<Read<T>> {
  const t = authToken();
  try {
    const r = await fetch(path, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
    if (!r.ok) return { state: "refused" };
    return { state: "ready", data: (await r.json()) as T };
  } catch {
    return { state: "refused" };
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <h2 className="font-display text-lg font-semibold text-foreground">{title}</h2>
      <div className="mt-3 text-sm text-foreground">{children}</div>
    </section>
  );
}

export default function MemberAdminView({ userName, onSignOut }: { userName: string; onSignOut: () => void }) {
  const { t } = useLingui();
  const [holding, setHolding] = useState<Read<HoldingPayload>>({ state: "loading" });
  const [expiring, setExpiring] = useState<Read<Expiring[]>>({ state: "loading" });

  useEffect(() => {
    // Literal paths, one per read the server allows members (server/lib/memberReadable.ts). Org chart drafts are not one:
    // they are shown to admins only (the lead, 25 Nov 2026).
    void read<HoldingPayload>("/api/admin/capabilities/holding").then(setHolding);
    void read<Expiring[]>("/api/admin/org/expiring").then(setExpiring);
  }, []);

  const refusedEverywhere = holding.state === "refused" && expiring.state === "refused";

  return (
    <div className={`${NIGHT} min-h-screen bg-background text-foreground`} data-member-admin-night="">
      <header className="border-b border-border bg-muted text-foreground">
        <div className="mx-auto flex max-w-4xl items-start justify-between gap-3 px-4 py-6">
          <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Trans context="MemberAdminView, p"><Eye className="h-4 w-4" aria-hidden="true" />
            Reading the admin panel as {userName}</Trans>
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold"><Trans context="MemberAdminView, h1">How the village is run</Trans></h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            <Trans context="MemberAdminView, p">Every member can read this. Changing any of it needs the power to change it, or a village vote.
          </Trans></p>
          </div>
          {/* The language selector (spec i18n US2): this view draws its own header. */}
          <PageLanguageBar tone="onDark" className="shrink-0" />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        {refusedEverywhere && (
          <p className="text-foreground"><Trans context="MemberAdminView, p">The admin panel opens to members of the village. Once you are a member you can read it here.</Trans></p>
        )}

        {holding.state === "ready" && (
          <Section title={t({ message: "Powers and the groups that carry them", context: "MemberAdminView, title" })}>
            <ul className="space-y-2">
              {holding.data.powers.map((p) => (
                <li key={p.capability}>
                  <span className="font-medium text-foreground">{p.title}</span>
                  <span className="block text-muted-foreground">
                    {p.heldBy ? t({ message: `The village holds this, looked after by ${p.heldBy.roleName ?? p.heldBy.roleId}.`, context: "MemberAdminView, who holds a power, when a group looks after it" }) : t({ message: "The stewards hold this for now.", context: "MemberAdminView, who holds a power, when no group does" })}
                  </span>
                </li>
              ))}
            </ul>
            <h3 className="mt-4 font-semibold text-foreground"><Trans context="MemberAdminView, h3">Power groups</Trans></h3>
            <ul className="mt-2 space-y-2">
              {holding.data.roles
                .filter((g) => !g.isExample)
                .map((g) => (
                  <li key={g.id}>
                    <span className="font-medium text-foreground">{g.name}</span>
                    <span className="block text-muted-foreground">{g.capabilities.length ? g.capabilities.map(capabilityLabel).join("; ") : t({ message: "No powers yet", context: "MemberAdminView, a power group that carries no powers" })}</span>
                  </li>
                ))}
            </ul>
          </Section>
        )}

        {expiring.state === "ready" && (
          <Section title={t({ message: "Roles whose terms are ending", context: "MemberAdminView, title" })}>
            {expiring.data.length === 0 ? (
              <p><Trans context="MemberAdminView, p">No role's term is ending soon.</Trans></p>
            ) : (
              <ul className="space-y-1">
                {expiring.data.map((e) => (
                  <li key={e.assignmentId}>
                    {e.roleName}
                    {/* Role (FirstName), the house form: a documented holder arrives as a full display name. */}
                    {e.holder ? ` (${firstNameOf(e.holder)})` : ""}
                    {e.lapsed ? ": the term has ended, waiting to be chosen again." : ": the term ends soon."}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[44px] rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground shadow-sm"
        >
          <Trans context="MemberAdminView, button">Sign out and switch accounts
        </Trans></button>
      </main>
    </div>
  );
}
