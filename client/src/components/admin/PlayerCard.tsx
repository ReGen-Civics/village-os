import type { ReactNode } from "react";
import { ADMIN_FILTERS_ID } from "./adminFilters";
import { CheckCircle2, Circle, LogOut, MinusCircle, Search, Trash2 } from "lucide-react";
import type { PathLadder } from "@shared/pathLadders";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { andList } from "@/lib/andList";
import { StageFloorPicker } from "./StageFloorPicker";
import { useGameConfig } from "@/lib/gameApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";

/**
 * The Players roster, one card per person, plus the key that sits above it
 * (Rye, 2026-10-30: "be clear about what each section is doing").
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
const ACCESS: Record<Access, { label: MessageDescriptor; pill: string; does: MessageDescriptor }> = {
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

const ACCESS_ORDER: Access[] = ["member", "admin", "founder"];

const accessOf = (role: string): Access => (role in ACCESS ? (role as Access) : "member");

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

const isGranted = (s: LadderStage) => s.rule?.type === "granted";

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
}: {
  value: PlayerFilter;
  onChange: (f: PlayerFilter) => void;
  stages: LadderStage[];
  paths: PathOption[];
  shown: number;
  total: number;
}) {
  const { t } = useLingui();
  const field = "min-h-11 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
  const set = (k: keyof PlayerFilter) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  return (
    <div role="search" id={ADMIN_FILTERS_ID} className="mb-3 flex scroll-mt-32 flex-wrap items-center gap-2">
      <label className="relative w-full sm:w-auto sm:min-w-[12rem] sm:flex-1">
        <span className="sr-only"><Trans context="PlayerCard, span">Search players</Trans></span>
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input type="search" value={value.text} onChange={set("text")} placeholder={t({ message: "Name, handle or email", context: "PlayerCard, placeholder" })} className={`${field} w-full pl-8`} />
      </label>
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
      <span className="text-xs text-muted-foreground" aria-live="polite">
        {shown === total ? t({ message: `${total} players`, context: "players list filter, how many are shown" }) : t({ message: `${shown} of ${total} players`, context: "players list filter, how many are shown" })}
      </span>
      {shown !== total && (
        <button type="button" onClick={() => onChange(NO_FILTER)} className="inline-flex min-h-11 items-center px-2 text-xs underline">
          <Trans context="PlayerCard, button">Clear
        </Trans></button>
      )}
    </div>
  );
}

/** The key above the roster: what the two panels on every card mean. */
export function PlayersKey({
  players,
  stages,
  gameStarted,
  founderRoleOpen,
}: {
  players: Player[];
  stages: LadderStage[];
  gameStarted: boolean;
  /** A founder may still give the founder role: true until a launch vote has carried. Absent reads as "until issuance". */
  founderRoleOpen?: boolean;
}) {
  const { t } = useLingui();
  // Issuing, with the launch vote still ahead: admins set access, and the founder role is still a founder's to give.
  const founderWindow = gameStarted && founderRoleOpen === true;
  const count = (a: Access) => players.filter((p) => accessOf(p.role) === a).length;
  const ceremony = stages.filter(isGranted);
  const ladderTitle = useGameConfig()?.ladder?.title;
  return (
    <details open className="group mb-6 rounded-2xl border border-border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-5 py-3 text-sm font-medium text-foreground">
        <Trans context="PlayerCard, summary">How to read this page
        <span className="text-xs font-normal text-muted-foreground group-open:hidden">Show</span>
        <span className="hidden text-xs font-normal text-muted-foreground group-open:inline">Hide</span></Trans>
      </summary>
      <div className="grid gap-6 border-t border-border px-5 py-4 md:grid-cols-2">
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trans context="PlayerCard, h3">Access</Trans></h3>
          <p className="mt-1 text-sm text-muted-foreground"><Trans context="PlayerCard, p">What their account may do on this site.</Trans></p>
          <ul className="mt-3 space-y-2">
            {ACCESS_ORDER.map((a) => (
              <li key={a} className="flex flex-wrap items-start gap-x-3 gap-y-1 text-sm">
                <span className={`mt-0.5 shrink-0 max-w-full rounded-full border px-2 py-0.5 text-xs font-medium ${ACCESS[a].pill}`}>
                  {i18n._(ACCESS[a].label)} · {count(a)}
                </span>
                <span className="text-muted-foreground">{i18n._(ACCESS[a].does)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            {founderWindow
              ? t({ message: "Admins set access. A founder can still give the Founder access, until the village's launch vote has carried. Specific powers on top of this come from Power groups.", context: "PlayerCard, who sets access while the launch vote is still ahead" })
              : gameStarted
              ? t({ message: "The founder role ended when the village started its Game. Admins now set access, and nobody new can be made a founder. Specific powers on top of this come from Power groups.", context: "PlayerCard, who sets access after the Game has started" })
              : t({ message: "Until the village starts its Game, only a founder can change access. The founder role ends at launch, and admins take it over. Specific powers on top of this come from Power groups.", context: "PlayerCard, who sets access before the Game has started" })}</p>
        </section>
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{ladderLabel(stages, ladderTitle)}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            <Trans context="PlayerCard, p">Where they stand in village life. Most stages arrive on their own from real acts. The ceremony stages are granted here.
          </Trans></p>
          <ol className="mt-3 flex flex-wrap gap-1.5">
            {stages.map((s) => (
              <li
                key={s.id}
                title={s.description}
                className={`rounded-full px-2 py-0.5 text-xs ${isGranted(s) ? "border border-notice/60 bg-notice/10 text-notice" : "bg-muted text-muted-foreground"}`}
              >
                {s.name}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            {ceremony.length > 0 && <><Trans context="player card, note under the ladder">Outlined stages are ceremonies an admin grants.</Trans>{" "}</>}
            <Trans context="player card, note under the ladder">A grant is a floor: they stand at least there, with every stage below it, and their own acts can still lift them higher.</Trans>
          </p>
        </section>
      </div>
    </details>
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
}) {
  const { t } = useLingui();
  const access = accessOf(p.role);
  const adminViaList = andList(p.adminVia ?? []);
  const ladderTitle = useGameConfig()?.ladder?.title;
  const at = stages.findIndex((s) => s.id === p.stageComputed);
  const floor = p.stageGranted ? stages.findIndex((s) => s.id === p.stageGranted) : -1;
  const initial = (p.name || p.email).trim().charAt(0).toUpperCase();

  return (
    <article className={`rounded-2xl border bg-card transition-colors ${picked ? "border-notice/60 ring-1 ring-notice/40" : "border-border"}`}>
      <header className="flex items-center gap-3 px-5 pt-4">
        <label className="flex h-11 w-11 shrink-0 items-center justify-center">
          <input
            type="checkbox"
            aria-label={t({ message: `Select ${p.name}`, context: "player card, checkbox to pick this player" })}
            checked={picked}
            onChange={(e) => onPick(e.target.checked)}
            className="h-6 w-6"
          />
        </label>
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-notice/10 font-semibold text-notice">
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-foreground">{p.name}</div>
          {p.handle && <div className="truncate text-sm text-muted-foreground">@{p.handle}</div>}
          <div className="truncate text-xs text-muted-foreground">
            <Trans context="PlayerCard, div">{p.email} · joined {shortDate(p.joinedAt)}</Trans>
          </div>
        </div>
      </header>
      <div className="px-5 pt-2 sm:pl-[5.25rem]">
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
      </div>

      <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-2.5">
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
    </article>
  );
}
