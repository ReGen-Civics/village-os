import { useState, type ReactNode } from "react";
import { ADMIN_FILTERS_ID } from "./adminFilters";
import { CheckCircle2, ChevronDown, Circle, LogOut, MinusCircle, Search, Trash2 } from "lucide-react";
import type { PathLadder } from "@shared/pathLadders";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { andList } from "@/lib/andList";
import { StageFloorPicker } from "./StageFloorPicker";
import { useGameConfig } from "@/lib/gameApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";

/**
 * The Players roster: one row per person, a card behind each row, and the key
 * (Rye, 2026-10-30: "be clear about what each section is doing"). A row says
 * who, their stage and their paths; everything else waits behind it (the lead,
 * 24 Dec 2026: "the players and searching names should come first").
 *
 * The old row put two unrelated things side by side with the same look: a
 * "founder" pill and a "founder" select (ACCESS, what the account may do on
 * this site), then a "Role Holder" pill and a "Grant: Role Holder" select (the
 * STAGE, where the person stands on the village's ladder). Nothing said which
 * was which, and "role" means a third thing again on the org chart. So each
 * card now has two labelled panels, each with ONE control and a sentence
 * saying what it means, and the key above the list names both planes once.
 *
 * Every sentence here is read off the server's rules, never restated from
 * memory: access from `PUT /api/admin/users/:id/role` (R90 ends the founder
 * role at launch), the ladder from `climbLadder` in server/lib/admission.ts
 * (a grant is a floor, a person's own acts can lift them past it).
 */

export type Access = "member" | "admin" | "founder";

export type LadderStage = {
  id: string;
  name: string;
  description?: string;
  rule?: { type: string };
};

export type PathOption = { id: string; label: string };

/** One token a member holds, in MINOR units with the scale that formats it. */
export type Holding = { slug: string; name: string; balance: number; decimals: number };

/**
 * What `GET /api/admin/players/detail` adds to one member, read separately from
 * the roster because nine other admin surfaces share that payload and none of
 * them needs ladders or balances.
 */
export type PlayerDetail = {
  ladders: PathLadder[];
  holdings: Holding[];
  /** The last time an admin changed their stage, and who, off the audit trail. */
  stageSet: { at: string; by: string | null } | null;
};

export type Player = {
  /** Sheet 19: the power groups that give this member admin access right now. */
  adminVia?: string[];
  id: string;
  name: string;
  email: string;
  handle: string | null;
  role: Access;
  paths: string[];
  joinedAt: string;
  balance: number;
  stageGranted: string | null;
  stageComputed: string;
  /** The operations report email (server/lib/notify.ts `opsEmail`), set on the card for admins and founders. */
  opsEmail?: "daily" | "off";
  /** Power groups they hold below the stage the group asks for (shared/stageFloor.ts). A read: nothing is taken away. */
  belowFloor?: Array<{ roleId: string; roleName: string; minStage: string; stage: string; viaOrgRoleId: string | null }>;
};

/** Keyed by the union, so a fourth access level cannot render an empty pill. */
export const ACCESS: Record<Access, { label: MessageDescriptor; pill: string; does: MessageDescriptor }> = {
  member: {
    label: msg({ message: "Member", context: "player card, access level" }),
    pill: "bg-muted text-muted-foreground border-border",
    does: msg({ message: "Plays the village. No admin panel.", context: "player card, what the member access level does" }),
  },
  admin: {
    label: msg({ message: "Admin", context: "player card, access level" }),
    pill: "bg-muted text-foreground border-border",
    does: msg({ message: "Opens this admin panel: settings, content, players and stage grants.", context: "player card, what the admin access level does" }),
  },
  founder: {
    label: msg({ message: "Founder", context: "player card, access level" }),
    pill: "bg-notice/10 text-notice border-notice/40",
    does: msg({ message: "Everything an admin does, and decides who is an admin or founder.", context: "player card, what the founder access level does" }),
  },
};

export const ACCESS_ORDER: Access[] = ["member", "admin", "founder"];

export const accessOf = (role: string): Access => (role in ACCESS ? (role as Access) : "member");

/**
 * The ladder's name: the one the village gave it (Admin, Paths & Stages,
 * served as `ladder.title` on /api/game/config) once the config has answered.
 * Before that, or from a server too old to serve one, it is named after the
 * rung the village's paths lead to, when the ladder has one. Platform code
 * names no village's stages, so a fork without that rung gets a plain label.
 */
export function ladderLabel(stages: LadderStage[], title?: string): string {
  if (title?.trim()) return title.trim();
  const peak = stages.find((s) => s.id === "co-creator");
  return peak ? i18n._(msg({ message: `${peak.name} path`, context: "player card, the ladder's name when the village gave it none" })) : i18n._(msg({ message: "Village path", context: "player card, the ladder's name when the village gave it none" }));
}

export const isGranted = (s: LadderStage) => s.rule?.type === "granted";

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** How the person reached the stage they stand on, in one sentence. */
export function howReached(stages: LadderStage[], p: Pick<Player, "stageGranted" | "stageComputed">): string {
  const at = stages.findIndex((s) => s.id === p.stageComputed);
  const floor = p.stageGranted ? stages.findIndex((s) => s.id === p.stageGranted) : -1;
  if (floor < 0) return i18n._(msg({ message: "Reached by their own acts.", context: "player card, how a stage was reached" }));
  const floorName = stages[floor]!.name;
  if (at > floor) return i18n._(msg({ message: `Their own acts lifted them past the ${floorName} grant.`, context: "player card, how a stage was reached" }));
  return i18n._(msg({ message: `Granted: ${floorName} and every stage below it.`, context: "player card, how a stage was reached" }));
}

/** The whole ladder as a row of dots: filled up to where they stand, the granted floor ringed. */
function LadderDots({ stages, at, floor }: { stages: LadderStage[]; at: number; floor: number }) {
  return (
    <div className="flex items-center gap-1" aria-hidden="true">
      {stages.map((s, i) => (
        <span
          key={s.id}
          title={s.name}
          className={`h-2 w-2 rounded-full ${i <= at ? "bg-notice" : "bg-muted"} ${i === floor ? "ring-2 ring-notice/60 ring-offset-1" : ""}`}
        />
      ))}
    </div>
  );
}

const RUNG_ICON = { lit: CheckCircle2, fell: MinusCircle, ahead: Circle } as const;
const RUNG_WORDS = {
  lit: msg({ message: "holds now", context: "player card, a path step: held" }),
  fell: msg({ message: "reached, and it has since ended", context: "player card, a path step: reached and ended" }),
  ahead: msg({ message: "not yet", context: "player card, a path step: still ahead" }),
} as const;

/**
 * Where they stand on each path they chose, one row per path. Rungs are named
 * and marked, never counted: `PathLadder` has no denominator and the profile's
 * own ladder refuses a bar or a fraction for the same reason.
 */
function PathRows({ chosen, paths, ladders }: { chosen: string[]; paths: PathOption[]; ladders: PathLadder[] | undefined }) {
  const { t } = useLingui();
  if (chosen.length === 0) return <p className="text-xs text-muted-foreground"><Trans context="PlayerCard, p">No path chosen yet.</Trans></p>;
  return (
    <ul className="space-y-2">
      {chosen.map((id) => {
        const label = paths.find((x) => x.id === id)?.label ?? id;
        const ladder = ladders?.find((l) => l.pathId === id);
        const now = ladder && ladder.position > 0 ? ladder.rungs[ladder.position - 1]!.name : null;
        return (
          <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="min-w-[9rem] text-sm font-medium text-foreground">{label}</span>
            {ladders === undefined ? (
              <span className="text-xs text-muted-foreground"><Trans context="PlayerCard, span">Loading...</Trans></span>
            ) : !ladder ? (
              <span className="text-xs text-muted-foreground"><Trans context="PlayerCard, span">This path has no steps tracked yet.</Trans></span>
            ) : (
              <>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${now ? "bg-notice/10 text-notice" : "bg-muted text-muted-foreground"}`}>
                  {now ?? t({ message: "Not started", context: "player card, a path with no step reached" })}
                </span>
                <ol className="flex flex-wrap items-center gap-1.5" aria-label={t({ message: `${label} steps`, context: "PlayerCard, aria-label" })}>
                  {ladder.rungs.map((r) => {
                    const state = r.lit ? "lit" : r.fell ? "fell" : "ahead";
                    const Icon = RUNG_ICON[state];
                    return (
                      <li
                        key={r.id}
                        title={r.note ? `${r.meaning} ${r.note}` : r.meaning}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${state === "lit" ? "border-notice/40 text-notice" : state === "fell" ? "border-border text-muted-foreground" : "border-border text-muted-foreground"}`}
                      >
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        {r.name}
                        <span className="sr-only">, {i18n._(RUNG_WORDS[state])}</span>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Every token they hold, formatted at its own scale. */
function Holdings({ holdings }: { holdings: Holding[] | undefined }) {
  const { t } = useLingui();
  if (holdings === undefined) return <p className="text-xs text-muted-foreground"><Trans context="PlayerCard, p">Loading...</Trans></p>;
  if (holdings.length === 0) return <p className="text-xs text-muted-foreground"><Trans context="PlayerCard, p">Holds no tokens yet</Trans></p>;
  return (
    <ul aria-label={t({ message: "Tokens they hold", context: "PlayerCard, aria-label" })} className="flex flex-wrap gap-1.5">
      {holdings.map((h) => (
        <li key={h.slug} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{formatTokenAmount(h.balance, h.decimals)}</span> {h.name}
        </li>
      ))}
    </ul>
  );
}

// ── Search and filters ──────────────────────────────────────────────────────

export type PlayerFilter = { text: string; access: Access | ""; stage: string; path: string };

export const NO_FILTER: PlayerFilter = { text: "", access: "", stage: "", path: "" };

/** "none" as a path filter means "has chosen no path". */
export function filterPlayers(players: Player[], f: PlayerFilter): Player[] {
  const q = f.text.trim().toLowerCase();
  return players.filter(
    (p) =>
      (!q || [p.name, p.handle ?? "", p.email].some((s) => s.toLowerCase().includes(q))) &&
      (!f.access || accessOf(p.role) === f.access) &&
      (!f.stage || p.stageComputed === f.stage) &&
      (!f.path || (f.path === "none" ? p.paths.length === 0 : p.paths.includes(f.path))),
  );
}

export function PlayersFilters({
  value,
  onChange,
  stages,
  paths,
  shown,
  total,
  agents = 0,
  children,
}: {
  value: PlayerFilter;
  onChange: (f: PlayerFilter) => void;
  stages: LadderStage[];
  paths: PathOption[];
  shown: number;
  total: number;
  /** How many of the total are agent accounts. */
  agents?: number;
  /** What stands at the end of the row: the press that starts picking several. */
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const field = "min-h-11 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
  const set = (k: keyof PlayerFilter) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  // A phone folds the three filters behind one press; a filter that is on is never hidden.
  const drawn = open || !!(value.access || value.stage || value.path);
  const people = total - agents;
  return (
    <div role="search" id={ADMIN_FILTERS_ID} className="mb-3 scroll-mt-32 space-y-3">
      <label className="relative block">
        <span className="sr-only"><Trans context="PlayerCard, span">Search players</Trans></span>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input type="search" value={value.text} onChange={set("text")} placeholder={t({ message: "Name, handle or email", context: "PlayerCard, placeholder" })} className="min-h-14 w-full rounded-xl border-2 border-border bg-card py-2 pl-11 pr-3 text-lg text-foreground" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <div className={`${drawn ? "flex" : "hidden"} order-last w-full flex-wrap gap-2 sm:order-none sm:flex sm:w-auto`} data-players-filters="">
          <select aria-label={t({ message: "Filter by access", context: "PlayerCard, aria-label" })} value={value.access} onChange={set("access")} className={field}>
            <option value="">{t({ message: "Any access", context: "players list filter, no access chosen" })}</option>
            {ACCESS_ORDER.map((a) => <option key={a} value={a}>{i18n._(ACCESS[a].label)}</option>)}
          </select>
          <select aria-label={t({ message: "Filter by stage", context: "PlayerCard, aria-label" })} value={value.stage} onChange={set("stage")} className={field}>
            <option value="">{t({ message: "Any stage", context: "players list filter, no stage chosen" })}</option>
            {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select aria-label={t({ message: "Filter by path", context: "PlayerCard, aria-label" })} value={value.path} onChange={set("path")} className={field}>
            <option value="">{t({ message: "Any path", context: "players list filter, no path chosen" })}</option>
            {paths.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            <option value="none">{t({ message: "No path chosen", context: "players list filter, players with no path" })}</option>
          </select>
        </div>
        <span className="mr-auto text-sm text-muted-foreground" aria-live="polite">
          {shown !== total
            ? t({ message: `${shown} of ${total} players`, context: "players list filter, how many are shown" })
            : agents > 0
              ? t({ message: `${plural(people, { one: "# person", other: "# people" })}, ${plural(agents, { one: "# agent", other: "# agents" })}`, context: "players list, how many accounts are people's and how many are agents'" })
              : t({ message: `${total} players`, context: "players list filter, how many are shown" })}
          {shown !== total && (
            <button type="button" onClick={() => onChange(NO_FILTER)} className="ml-1 inline-flex min-h-11 items-center px-2 underline">
              <Trans context="PlayerCard, button">Clear
            </Trans></button>
          )}
        </span>
        <button type="button" aria-expanded={drawn} onClick={() => setOpen((v) => !v)} className={`${field} font-medium sm:hidden`}>
          <Trans context="players list, on a phone: shows the access, stage and path filters">Filter</Trans>
        </button>
        {children}
      </div>
    </div>
  );
}

export function PlayerCard({
  player: p,
  detail,
  stages,
  paths,
  canSetAccess,
  gameStarted,
  canGiveFounder,
  picked,
  onPick,
  onAccess,
  onStage,
  onSignOut,
  onDelete,
  footerExtra,
  listSwitch,
  isAgent = false,
  picking = false,
  open = true,
  onOpen,
}: {
  player: Player;
  /** Undefined while it loads. */
  detail?: PlayerDetail;
  stages: LadderStage[];
  paths: PathOption[];
  canSetAccess: boolean;
  gameStarted: boolean;
  /**
   * This viewer may give the founder role now: a founder, while the launch vote
   * is still ahead (Rye, 2026-11-28). Absent reads as the rule before it, open
   * until issuance begins.
   */
  canGiveFounder?: boolean;
  picked: boolean;
  onPick: (on: boolean) => void;
  onAccess: (role: Access) => void;
  onStage: (stageId: string | null) => void;
  onSignOut: () => void;
  onDelete: () => void;
  /** More actions for the footer, drawn before Sign out everywhere. */
  footerExtra?: ReactNode;
  /** Their own task list, on or off (yourList/PersonalListsPanel.tsx). */
  listSwitch?: ReactNode;
  isAgent?: boolean;
  /** Several are being picked, so every row carries its box. */
  picking?: boolean;
  /** One row until it is opened; everything else about the person waits behind it. */
  open?: boolean;
  onOpen?: () => void;
}) {
  const { t } = useLingui();
  const access = accessOf(p.role);
  const adminViaList = andList(p.adminVia ?? []);
  const ladderTitle = useGameConfig()?.ladder?.title;
  const at = stages.findIndex((s) => s.id === p.stageComputed);
  const floor = p.stageGranted ? stages.findIndex((s) => s.id === p.stageGranted) : -1;
  const initial = (p.name || p.email).trim().charAt(0).toUpperCase();

  return (
    <article className={`transition-colors ${picked ? "bg-notice/10" : ""}`} data-player={p.id}>
      <header className="flex items-center gap-1 px-3">
        {picking && (
          <label className="flex h-11 w-11 shrink-0 items-center justify-center">
            <input
              type="checkbox"
              aria-label={t({ message: `Select ${p.name}`, context: "player card, checkbox to pick this player" })}
              checked={picked}
              onChange={(e) => onPick(e.target.checked)}
              className="h-6 w-6"
            />
          </label>
        )}
        <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-2 text-left">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-notice/10 font-semibold text-notice">
            {initial}
          </span>
          <span className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)] sm:items-center sm:gap-3">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 break-words font-medium text-foreground">{p.name}</span>
              {access !== "member" && <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${ACCESS[access].pill}`}>{i18n._(ACCESS[access].label)}</span>}
              {isAgent && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"><Trans context="AgentsPanel, span">Agent</Trans></span>}
              {(p.belowFloor ?? []).length > 0 && <span className="text-xs font-semibold text-notice"><Trans context="players list, a row: they hold a power group below the stage it asks for, and the card says which">Needs a look</Trans></span>}
            </span>
            <span className="text-sm text-muted-foreground sm:text-foreground">{stages[at]?.name ?? p.stageComputed}</span>
            {p.paths.length > 0 && <span className="text-sm text-muted-foreground before:content-['_·_'] sm:truncate sm:before:content-none">{p.paths.map((id) => paths.find((x) => x.id === id)?.label ?? id).join(", ")}</span>}
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
        </button>
      </header>
      {open && (<>
      <p className="break-words px-5 pt-1 text-xs text-muted-foreground">
        {p.handle && <>@{p.handle} · </>}
        <Trans context="PlayerCard, div">{p.email} · joined {shortDate(p.joinedAt)}</Trans>
      </p>
      <div className="px-5 pt-2">
        <Holdings holdings={detail?.holdings} />
      </div>

      <div className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section aria-label={t({ message: "Access", context: "PlayerCard, aria-label" })} className="rounded-xl bg-muted px-4 py-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trans context="PlayerCard, h4">Access</Trans></h4>
          <div className="mt-2">
            {canSetAccess ? (
              <select
                value={access}
                onChange={(e) => onAccess(e.target.value as Access)}
                aria-label={t({ message: `Access for ${p.name}`, context: "player card, access level picker" })}
                className="min-h-11 w-full max-w-[12rem] rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground"
              >
                <option value="member">{i18n._(ACCESS.member.label)}</option>
                <option value="admin">{i18n._(ACCESS.admin.label)}</option>
                {/* Only while the role still exists, or on the row of
                    somebody who already holds it. After launch the server
                    refuses a new one, and an option that can only ever
                    produce a refusal is worse than no option. Dropping it
                    from a founder's OWN row would be worse again: the select
                    would have no option matching the value and would show
                    that person as a member. */}
                {((canGiveFounder ?? !gameStarted) || access === "founder") && <option value="founder">{i18n._(ACCESS.founder.label)}</option>}
              </select>
            ) : (
              <span className={`inline-block rounded-full border px-2.5 py-0.5 text-sm font-medium ${ACCESS[access].pill}`}>
                {i18n._(ACCESS[access].label)}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{i18n._(ACCESS[access].does)}</p>
          {p.adminVia && p.adminVia.length > 0 && access === "member" && (
            <p className="mt-1 text-xs text-muted-foreground">
              <Trans context="PlayerCard, p">Opens the admin panel through {adminViaList}, while they hold it.
            </Trans></p>
          )}
        </section>

        <section aria-label={ladderLabel(stages, ladderTitle)} className="rounded-xl bg-muted px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{ladderLabel(stages, ladderTitle)}</h4>
            <StageFloorPicker stages={stages} value={p.stageGranted} onChange={onStage} label={t({ message: "Change stage", context: "PlayerCard, label" })} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-sm text-muted-foreground"><Trans context="PlayerCard, span">Now at</Trans></span>
            <span className="rounded-full bg-notice/10 px-2.5 py-0.5 text-sm font-semibold text-notice">
              {stages[at]?.name ?? p.stageComputed}
            </span>
            {at >= 0 && <LadderDots stages={stages} at={at} floor={floor} />}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{howReached(stages, p)}</p>
          {(p.belowFloor ?? []).map((b) => {
            const group = b.roleName;
            const stage = stages.find((s) => s.id === b.minStage)?.name ?? b.minStage;
            return (
              <p key={b.roleId} className="mt-1 text-xs text-notice" data-below-floor={b.roleId}>
                {b.viaOrgRoleId
                  ? t({ message: `Holds ${group} through an org chart role, below the ${stage} stage it asks for. Nothing changes by itself: a person decides whether to raise their stage or end that role.`, context: "PlayerCard, a power group held below its stage floor through an org chart role" })
                  : t({ message: `Holds ${group} below the ${stage} stage it asks for. Nothing changes by itself: a person decides whether to raise their stage or take them out of the group.`, context: "PlayerCard, a power group held below its stage floor" })}
              </p>
            );
          })}
          {detail?.stageSet && (
            <p className="mt-1 text-xs text-muted-foreground">
              <Trans context="PlayerCard, p">Stage last set{detail.stageSet.by ? ` by ${detail.stageSet.by}` : ""} on {shortDate(detail.stageSet.at)}.
            </Trans></p>
          )}
        </section>

        <section aria-label={t({ message: "Paths they walk", context: "PlayerCard, aria-label" })} className="rounded-xl bg-muted px-4 py-3 sm:col-span-2">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trans context="PlayerCard, h4">Paths they walk</Trans></h4>
          <PathRows chosen={p.paths} paths={paths} ladders={detail?.ladders} />
        </section>
        {listSwitch}
      </div>

      <footer className="flex flex-wrap gap-2 border-t border-border px-5 py-2.5">
        {footerExtra}
        <button
          type="button"
          onClick={onSignOut}
          title={t({ message: "Ends every session and agent token. Their password keeps working.", context: "player card, sign out everywhere button tooltip" })}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Trans context="PlayerCard, button"><LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign out everywhere
        </Trans></button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-destructive hover:bg-destructive/10"
        >
          <Trans context="PlayerCard, button"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete account
        </Trans></button>
      </footer>
      </>)}
    </article>
  );
}
