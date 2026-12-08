/**
 * THE ORG CHART TAB, lifted out of client/src/pages/Admin.tsx unchanged.
 *
 * WHY IT MOVED, and it is not about this component. `Admin.tsx` sat at 10236
 * lines against a cap of exactly 10236, so the admin surface was closed to
 * everyone: a PR adding five lines to mount a panel that already lives in its
 * own file failed with all of its tests passing. That is a wall rather than a
 * defect, and the remedy the gate's own message names is to move a coherent
 * piece out, not to raise the number.
 *
 * It has since been nested (2026-11-11): the circles first, a circle's roles
 * when it is opened, the whole role when that is opened, with the address bar
 * carrying the level (`orgChartPath.ts`) and one floating save bar
 * (`components/SaveBar.tsx`) for every circle and role changed on the way.
 *
 * STATIC IMPORT, DELIBERATELY (docs/ARCHITECTURE.md 3.19 rule 1). That rule
 * makes ROUTES lazy, and `Admin` already is: this code was only ever fetched
 * when the admin chunk loaded, so moving it to a file that chunk imports
 * statically leaves every byte exactly where it was. Making it `React.lazy`
 * would instead add a network round trip when a founder opens this tab, which
 * on the ~50 KB/s links this platform is built for is a cost paid for nothing.
 * The dist budget is measured on this tree rather than assumed.
 */
import CirclePicker from "@/components/circles/CirclePicker";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import CircleName from "@/components/circles/CircleName";
import SaveBar, { saveEach, type SaveResult } from "@/components/SaveBar";
import { circleStanding, withAnchor, type CircleStanding } from "@shared/circlePicker";
import { NO_CIRCLE, orgPathSearch, useOrgPath, type OrgPath } from "./orgChartPath";
import { CIRCLE_STATUSES } from "@shared/draftKinds";
import { CIRCLE_LAYERS, parentChoicesFor, type CircleLayer } from "@shared/circleView";

/** A circle's standing in a word, on the circles level. Keyed by the union. */
const STANDING_WORDS: Record<CircleStanding, MessageDescriptor> = {
  operating: msg({ message: "Operating", context: "circle standing" }),
  forming: msg({ message: "Forming", context: "circle standing" }),
  hidden: msg({ message: "Dormant", context: "circle standing" }),
};

/**
 * What each governance layer means, in the words the editor offers (0286).
 * Keyed by the union, so a layer added in shared/circleView.ts cannot draw an
 * empty option here.
 */
const STATUS_WORDS: Record<(typeof CIRCLE_STATUSES)[number], MessageDescriptor> = {
  active: msg({ message: "Operating", context: "circle editor, status choice" }),
  forming: msg({ message: "Forming (listed below the operating circles)", context: "circle editor, status choice" }),
  dormant: msg({ message: "Dormant (hidden from pickers)", context: "circle editor, status choice" }),
};
const LAYER_WORDS: Record<CircleLayer, MessageDescriptor> = {
  link: msg({ message: "Link: the circle that links the others", context: "circle editor, governance layer choice" }),
  lead: msg({ message: "Lead: holds the middle of what it sits inside", context: "circle editor, governance layer choice" }),
  operating: msg({ message: "Operating: does the work", context: "circle editor, governance layer choice" }),
  advisory: msg({ message: "Advisory: counsels the circles", context: "circle editor, governance layer choice" }),
  council: msg({ message: "Council", context: "circle editor, governance layer choice" }),
};
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import RelationsEditor from "@/components/admin/RelationsEditor";
import SeatTermsOfferEditor from "@/components/admin/SeatTermsOfferEditor";
import RoleValueEditor from "@/components/admin/RoleValueEditor";
import RolePowerGroupsEditor from "@/components/power/RolePowerGroupsEditor";
import RoleHandoverEditor from "@/components/admin/RoleHandoverEditor";
import RoleCcosEditor from "@/components/admin/RoleCcosEditor";
import RoleCharacterTags from "@/components/admin/RoleCharacterTags";
import EditRoleButton, { NewRoleFromCardButton } from "@/components/roleEdit/EditRoleButton";
import VillagePresetsEditor from "@/components/admin/VillagePresetsEditor";
import OnboardingPathEditor from "./OnboardingPathEditor";
import { SeatClaimAsks, type SeatClaimAsk } from "@/components/admin/SeatClaimAsks";
import { UndrawnSeatAsks } from "@/components/admin/UndrawnSeatAsks";
import { RoleListingPanel } from "@/components/admin/RoleListingPanel";
import { SeatSomebody } from "@/components/power/SeatSomebody";

/** The Map's chart, loaded only when the Org chart's top level is open. */
const SharedOrgChart = lazy(() => import("@/components/power/OrgChart"));

export function OrgChartTab({ password }: { password: string }) {
  const { t, i18n } = useLingui();
  const [path, go] = useOrgPath();
  const [org, setOrg] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [circleDraft, setCircleDraft] = useState<Record<string, any>>({});
  const [newSeat, setNewSeat] = useState<Record<string, string>>({});
  // Opened per seat, because the point of a journal is reading one node's
  // history before you change it, not scrolling a feed of everything.
  const [journal, setJournal] = useState<Record<string, any[] | "loading">>({});
  // Mandates that have run out or are about to. Sorted most overdue first by
  // the server, which is the only order that makes this list get acted on.
  const [expiring, setExpiring] = useState<any[]>([]);
  // Members asking to be confirmed in a seat the village recorded under their
  // name. Answered on the seat itself, which is where a steward can see what
  // they are answering about.
  const [seatAsks, setSeatAsks] = useState<SeatClaimAsk[]>([]);
  const inputCls = "border border-border rounded-lg px-2 py-1.5 text-sm";

  const openJournal = async (id: string) => {
    if (journal[id]) { setJournal((p) => { const n = { ...p }; delete n[id]; return n; }); return; }
    setJournal((p) => ({ ...p, [id]: "loading" }));
    try {
      const r = await fetch(`${API_BASE}/org/roles/${id}/journal`, { headers: authHeaders(password) });
      const rows = r.ok ? await r.json() : [];
      setJournal((p) => ({ ...p, [id]: Array.isArray(rows) ? rows : [] }));
    } catch { setJournal((p) => ({ ...p, [id]: [] })); }
  };

  // Only the first read shows the loading line. A reload after a save keeps
  // the page, and the save bar's answer, where they are.
  const load = useCallback(async () => {
    try {
      const [o, m, e, asks] = await Promise.all([
        fetch(`${API_BASE}/org`, { headers: authHeaders(password) }).then((r) => r.json()),
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }).then((r) => (r.ok ? r.json() : [])),
        fetch(`${API_BASE}/admin/org/expiring?days=45`, { headers: authHeaders(password) })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
        // A reader without `org.seat` gets a 401 here and the rest of the tab
        // still draws. The queue is the only part of this screen that power
        // gates, so it is the only part that disappears.
        fetch(`${API_BASE}/org/seat-claims`, { headers: authHeaders(password) })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ]);
      setOrg(o);
      setMembers(Array.isArray(m) ? m : []);
      setExpiring(Array.isArray(e) ? e : []);
      setSeatAsks(Array.isArray(asks) ? asks : []);
    } catch { setOrg(null); }
    setLoading(false);
  }, [password]);
  useEffect(() => { void load(); }, [load]);

  const call = async (path: string, body?: any, method = "POST") => {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    // `refusal` and not `d?.error`: the refusal bodies this tab now meets
    // carry the sentence in `message` and the machine code in `error`, and a
    // toast that prints `unknown_status` hands a founder a code and calls it
    // an explanation. `??` also let a body with `error: ""` toast nothing.
    if (!res.ok) { toast.error(refusal(d, "That did not save")); return null; }
    return d;
  };

  if (loading) return <div className="text-center py-12 text-muted-foreground"><Trans context="OrgChartTab, div">Loading…</Trans></div>;
  if (!org) return <div className="text-center py-12 text-muted-foreground"><Trans context="OrgChartTab, div">The org chart could not be read.</Trans></div>;

  const circles: any[] = org.circles ?? [];
  const roles: any[] = org.roles ?? [];

  const STATE_LABEL: Record<string, string> = {
    filled: t({ message: "Filled", context: "org chart, state of a role" }), partial: t({ message: "Partially filled", context: "org chart, state of a role" }), open: t({ message: "Open role", context: "org chart, state of a role" }), forming: t({ message: "Forming", context: "org chart, state of a role" }),
    // Held, and overdue. Nobody has been removed; the seat is asking to be
    // reassigned because a term ran out or the season it was filled in turned.
    expired: t({ message: "Term ended, awaiting reassignment", context: "org chart, state of a role" }),
  };

  /*
   * NESTED, AND ONE SAVE FOR ALL OF IT (the lead, 2026-11-11).
   *
   * Level 1 lists the circles, level 2 is one circle and its roles, level 3 is
   * one role with every editor it had before. Edits are kept here, above all
   * three levels, so a change to one circle and two roles waits together and
   * the floating bar saves all of it at once. Each item still goes through its
   * own route, so each keeps its own gate, and an item the server turned down
   * stays changed on screen with the reason beside it.
   */
  const known = new Set(circles.map((c) => String(c.id)));
  const unplaced = roles.filter((r) => !r.circleId || !known.has(String(r.circleId)));
  const anchored = withAnchor(circles);
  const STANDING_RANK: Record<CircleStanding, number> = { operating: 0, forming: 1, hidden: 2 };
  const ordered = anchored
    .map((c, i) => ({ c, i }))
    .sort((a, b) =>
      (a.c.isExample ? 1 : 0) - (b.c.isExample ? 1 : 0) ||
      STANDING_RANK[circleStanding(a.c.status)] - STANDING_RANK[circleStanding(b.c.status)] ||
      (b.c.anchor ? 1 : 0) - (a.c.anchor ? 1 : 0) ||
      a.i - b.i)
    .map((x) => x.c);
  const rolesIn = (id: string): any[] => (id === NO_CIRCLE ? unplaced : roles.filter((r) => String(r.circleId ?? "") === id));

  const circleDirty = (c: any): boolean => {
    const cd = circleDraft[c.id];
    if (!cd) return false;
    return ["name", "status", "layer", "parentCircleId", "leadRoleId"].some((k) => (cd[k] ?? "") !== (c[k] ?? "")) || !!cd.isAnchor !== !!c.isAnchor;
  };
  /*
   * accountabilities is an ARRAY, so it is compared by value. A `d[k] !== r[k]`
   * over an array is a reference comparison that is true the moment the draft
   * object is cloned and false for two different lists that happen to be the
   * same object, which is the wrong answer in both directions.
   */
  const roleDirty = (r: any): boolean => {
    const d = draft[r.id];
    if (!d) return false;
    return ["name", "circleId", "aim", "domain", "seats", "whyItMatters"].some((k) => (d[k] ?? "") !== (r[k] ?? "")) ||
      JSON.stringify(d.accountabilities ?? []) !== JSON.stringify(r.accountabilities ?? []);
  };
  const dirtyCircles = circles.filter(circleDirty);
  const dirtyRoles = roles.filter(roleDirty);
  const changeCount = dirtyCircles.length + dirtyRoles.length;

  /** One write, answered: null when it landed, the server's reason when it did not. */
  const send = async (path: string, body: any): Promise<string | null> => {
    const res = await fetch(`${API_BASE}${path}`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const d = await res.json().catch(() => ({}));
    return refusal(d, t`That did not save.`);
  };

  const saveAll = async (): Promise<SaveResult> => {
    const { result, failedKeys } = await saveEach([
      ...dirtyCircles.map((c) => {
        const cd = circleDraft[c.id];
        const name = String(cd.name || c.name);
        return {
          key: `c:${c.id}`,
          label: t({ message: `Circle ${name}`, context: "save bar, which item failed" }),
          run: () => send(`/admin/circles/${c.id}`, { name: cd.name, status: cd.status, isAnchor: !!cd.isAnchor, layer: cd.layer || null, parentCircleId: cd.parentCircleId || null, leadRoleId: cd.leadRoleId || null }),
        };
      }),
      ...dirtyRoles.map((r) => {
        const d = draft[r.id];
        const name = String(d.name || r.name);
        return {
          key: `r:${r.id}`,
          label: t({ message: `Role ${name}`, context: "save bar, which item failed" }),
          run: () => send(`/admin/org/roles/${r.id}`, {
            name: d.name, circleId: d.circleId, aim: d.aim, domain: d.domain, seats: d.seats,
            accountabilities: d.accountabilities ?? [], whyItMatters: d.whyItMatters ?? "",
          }),
        };
      }),
    ]);
    // What landed lets go of its draft; what was turned down keeps it.
    setCircleDraft((p) => Object.fromEntries(Object.entries(p).filter(([id, v]) => v && failedKeys.has(`c:${id}`))));
    setDraft((p) => Object.fromEntries(Object.entries(p).filter(([id, v]) => v && failedKeys.has(`r:${id}`))));
    await load();
    return result;
  };
  const discardAll = () => { setCircleDraft({}); setDraft({}); };

  /** A link to a level. A real address, so it can be opened in a new tab or copied. */
  const LevelLink = ({ to, className, children, label }: { to: OrgPath; className?: string; children: React.ReactNode; label?: string }) => (
    <a
      href={`${window.location.pathname}${orgPathSearch(window.location.search, to)}`}
      data-keeps-draft=""
      aria-label={label}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(to);
      }}
    >{children}</a>
  );

  const crumbs = (items: { label: React.ReactNode; to?: OrgPath }[]) => (
    <nav aria-label={t({ message: "Breadcrumb", context: "navigation landmark" })} className="mb-4">
      <ol className="flex flex-wrap items-center gap-1 text-sm">
        {items.map((it, i) => (
          <li key={i} className="inline-flex items-center gap-1">
            {i > 0 && <ChevronRight aria-hidden="true" className="h-4 w-4 text-muted-foreground" />}
            {it.to ? (
              <LevelLink to={it.to} className="inline-flex min-h-[44px] items-center rounded-lg px-2 font-medium text-notice underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {it.label}
              </LevelLink>
            ) : (
              <span aria-current="page" className="inline-flex min-h-[44px] items-center px-2 font-semibold text-foreground">{it.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );

  const asksFor = (rs: any[]) => {
    const ids = new Set(rs.map((r) => String(r.id)));
    return seatAsks.filter((a) => ids.has(String(a.roleId))).length;
  };
  const ROW = "flex min-h-[44px] flex-col gap-1 rounded-xl border border-border bg-card p-4 shadow-sm hover:border-notice focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const META = "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground";
  const UNSAVED = <span className="font-medium text-notice"><Trans context="org chart, item has unsaved edits">Unsaved changes</Trans></span>;

  const top: OrgPath = { circle: null, role: null };
  const openCircle = path.circle ? (path.circle === NO_CIRCLE ? null : anchored.find((c) => String(c.id) === path.circle) ?? null) : null;
  const openRole = path.role ? roles.find((r) => String(r.id) === path.role) ?? null : null;
  const level = openRole ? 3 : path.circle ? 2 : 1;
  const circleCrumbLabel = (id: string | null) => {
    if (!id || id === NO_CIRCLE) return t({ message: "In no circle", context: "org chart breadcrumb" });
    const c = anchored.find((x) => String(x.id) === id);
    return c ? <CircleName name={c.name} anchor={c.anchor} /> : t({ message: "Circle", context: "org chart breadcrumb" });
  };

  // ── Level 1: the circles ────────────────────────────────────────────────
  const circlesLevel = (
    <>
      {/*
        The mandates that have run out, at the top where they get seen.

        This list is the whole reason terms are worth recording. Nothing on it
        has been revoked and nobody has been removed: a seat going dark on a
        Tuesday for reasons nobody chose is worse than one saying out loud that
        it is overdue. Reassigning happens in the seat below, so this points
        rather than acts.
      */}
      {expiring.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6">
          <p className="font-semibold text-foreground text-sm">
            {expiring.filter((e: any) => e.lapsed).length > 0
              ? t({ message: `${expiring.filter((e: any) => e.lapsed).length} mandate(s) have run out`, context: "org chart, banner when role terms have run out" })
              : t({ message: "Mandates coming up", context: "org chart, banner when role terms are about to run out" })}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            <Trans context="OrgChartTab, p">Everyone here is still holding their role and still doing the work. What has run out is the
            agreement to keep doing it unasked.
          </Trans></p>
          <ul className="mt-2 space-y-1">
            {expiring.map((e: any) => (
              <li key={e.assignmentId} className="text-xs text-foreground">
                <span className="font-medium">{e.roleName}</span>
                {e.holder ? <> <Trans context="org chart, a role whose term is running out: who holds it">held by {e.holder}</Trans></> : null}
                {": "}
                {e.lapsed
                  ? e.reason === "season"
                    ? t({ message: "the season it was filled in has turned", context: "org chart, why a role's term has lapsed" })
                    : t({ message: "the term has passed", context: "org chart, why a role's term has lapsed" })
                  : t({ message: `${e.daysLeft} day(s) left`, context: "org chart, days left on a role's term" })}
              </li>
            ))}
          </ul>
        </div>
      )}

      <section aria-labelledby="org-circles-h" className="mb-8">
        <h3 id="org-circles-h" className="text-lg font-semibold text-foreground"><Trans context="org chart heading">Circles</Trans></h3>
        <p className="mt-1 text-sm text-muted-foreground">
          <Trans>Open a circle to see its roles. Open a role to edit all of it.</Trans>
        </p>
        {ordered.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground"><Trans>No circles yet. Add a role from a card above and it can start one.</Trans></p>
        )}
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {ordered.map((c) => {
            const inside = rolesIn(String(c.id));
            const openSeats = inside.filter((r) => r.state === "open" || r.state === "partial").length;
            const asks = asksFor(inside);
            const unsaved = circleDirty(c) || inside.some(roleDirty);
            const standing = circleStanding(c.status);
            return (
              <li key={c.id}>
                <LevelLink to={{ circle: String(c.id), role: null }} className={ROW}>
                  <span className="flex items-center justify-between gap-2">
                    <CircleName name={c.name} anchor={c.anchor} className="font-semibold text-foreground" />
                    <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </span>
                  <span className={META}>
                    <span className="rounded-full border border-border px-2 py-0.5">{i18n._(STANDING_WORDS[standing])}</span>
                    <span>{plural(inside.length, { one: "# role", other: "# roles" })}</span>
                    {openSeats > 0 && <span>{plural(openSeats, { one: "# open", other: "# open" })}</span>}
                    {asks > 0 && <span className="text-notice">{plural(asks, { one: "# ask waiting", other: "# asks waiting" })}</span>}
                    {c.isExample && <span><Trans context="org chart, a sample circle or role">Standing example</Trans></span>}
                    {unsaved && UNSAVED}
                  </span>
                </LevelLink>
              </li>
            );
          })}
          {unplaced.length > 0 && (
            <li>
              <LevelLink to={{ circle: NO_CIRCLE, role: null }} className={ROW}>
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground"><Trans>Roles in no circle</Trans></span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
                </span>
                <span className={META}>
                  <span>{plural(unplaced.length, { one: "# role", other: "# roles" })}</span>
                  {asksFor(unplaced) > 0 && <span className="text-notice">{plural(asksFor(unplaced), { one: "# ask waiting", other: "# asks waiting" })}</span>}
                  {unplaced.some(roleDirty) && UNSAVED}
                </span>
              </LevelLink>
            </li>
          )}
        </ul>
      </section>

      {/*
        EVERY OPEN ASK, ONCE, ON THE FIRST LEVEL. The nested chart draws a
        seat's own asks only when that role is open, so the circles level is
        where all of them wait; a steward never has to open roles one by one
        to find out somebody is asking.
      */}
      <UndrawnSeatAsks
        asks={seatAsks}
        drawnSeatIds={new Set<string>()}
        roles={roles}
        circles={circles}
        call={call}
        heading={t`Asks waiting for an answer`}
        intro={t`Members asking to be confirmed in a role the village recorded under their name. Answer here, or open the role.`}
        onDone={(said) => { toast.success(said); void load(); }}
      />

      <RoleListingPanel roles={roles} circles={circles} call={call} onDone={() => void load()} />

      <div className="space-y-6">
        {/*
          THE LINKS BETWEEN THE NODES, and the second door this lane owed.

          `POST /api/admin/org/relations` and its DELETE sibling had no caller
          anywhere in the browser while `RelationLines.tsx` drew the rows on
          the Power Map, so a live renderer could only ever draw nothing. It
          reads the circles and seats from the same `/api/org` payload this
          tab already holds instead of fetching them twice.
        */}
        <RelationsEditor password={password} circles={circles} roles={roles} />

        {/* The village's own starting points for a seat's terms (PR3). */}
        <VillagePresetsEditor password={password} />

        {/* The village's own steps for "Your first moons in <role>". */}
        <OnboardingPathEditor password={password} />
      </div>
    </>
  );

  // ── Level 2: one circle and its roles ───────────────────────────────────
  const circleLevel = (() => {
    const id = path.circle ?? "";
    const c = openCircle;
    if (id !== NO_CIRCLE && !c) {
      return (
        <>
          {crumbs([{ label: t({ message: "Org chart", context: "admin section name" }), to: top }, { label: t({ message: "Circle", context: "org chart breadcrumb" }) }])}
          <p className="text-sm text-muted-foreground"><Trans>That circle is not on the chart any more.</Trans></p>
        </>
      );
    }
    const seats = rolesIn(id);
    return (
      <>
        {crumbs([{ label: t({ message: "Org chart", context: "admin section name" }), to: top }, { label: circleCrumbLabel(id) }])}
        {c && (() => {
          /*
            A CIRCLE'S NAME, STATUS, ANCHOR, LAYER AND PLACE ARE EDITABLE HERE.

            All of them are printed by /circles, /roles and /team, all three
            of which are always-on core pages. The only editor used to be the
            Circles and Map tab, which disappears with the map module, so
            turning the map off took away the ability to rename a circle while
            the public pages kept printing the old name. This tab has no module
            gate, and `/api/admin/circles` no longer has one either.
          */
          const cd = circleDraft[c.id] ?? c;
          const setCircle = (patch: any) => setCircleDraft({ ...circleDraft, [c.id]: { ...cd, ...patch } });
          return (
            <section aria-label={t({ message: "This circle", context: "org chart section label" })} className="mb-6 rounded-xl border border-border bg-card p-5 shadow-sm">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
                <label className="text-xs text-muted-foreground"><Trans context="circle editor, name field label">Circle name</Trans>
                  <input value={cd.name ?? ""} className={`${inputCls} w-full mt-1 min-h-[44px]`} disabled={!!c.isExample}
                    onChange={(e) => setCircle({ name: e.target.value })} />
                </label>
                <label className="text-xs text-muted-foreground"><Trans context="circle editor, status field label">Status</Trans>
                  <select value={cd.status ?? "active"} className={`${inputCls} w-full mt-1 min-h-[44px]`} disabled={!!c.isExample}
                    onChange={(e) => setCircle({ status: e.target.value })}>
                    {CIRCLE_STATUSES.map((s) => <option key={s} value={s}>{i18n._(STATUS_WORDS[s])}</option>)}
                  </select>
                </label>
                <label className="text-xs text-muted-foreground flex items-center gap-2 min-h-[44px] sm:self-end">
                  <input type="checkbox" checked={!!cd.isAnchor} disabled={!!c.isExample} onChange={(e) => setCircle({ isAnchor: e.target.checked })} />
                  <span><Trans context="OrgChartTab, span">Anchor circle (shown with an anchor before its name)</Trans></span>
                </label>
                {/* THE GOVERNANCE LAYER (0286). The circles map puts a link or
                    lead circle in the middle of the circle it sits inside, and
                    rings the rest by layer, then by the village's own order. */}
                <label className="text-xs text-muted-foreground"><Trans context="circle editor, governance layer field label">Governance layer</Trans>
                  <select value={cd.layer ?? ""} className={`${inputCls} w-full mt-1 min-h-[44px]`} disabled={!!c.isExample}
                    onChange={(e) => setCircle({ layer: e.target.value || null })}>
                    <option value="">{t({ message: "None set, drawn as operating", context: "circle editor, governance layer: none chosen" })}</option>
                    {CIRCLE_LAYERS.map((l) => <option key={l} value={l}>{i18n._(LAYER_WORDS[l])}</option>)}
                  </select>
                </label>
                {/* WHERE THIS CIRCLE SITS. Offered from `parentChoicesFor`,
                    the rules the server refuses with, so nothing on this
                    list is a choice the save turns down: not the circle
                    itself, nothing already inside it, and no standing
                    example. Empty is the top of the village. */}
                <label className="text-xs text-muted-foreground"><Trans context="circle editor, parent circle field label">Sits inside</Trans>
                  <select value={cd.parentCircleId ?? ""} className={`${inputCls} w-full mt-1 min-h-[44px]`} disabled={!!c.isExample}
                    onChange={(e) => setCircle({ parentCircleId: e.target.value || null })}>
                    <option value="">{t({ message: "The village, at the top", context: "circle editor, parent circle: none, the top of the village" })}</option>
                    {parentChoicesFor(circles, c.id).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                {/* The circle's lead (Rye, 16 Nov 2026): its coming-soon roles show on that lead's card as "Roles this lead will build". */}
                <label className="text-xs text-muted-foreground">{t({ message: "Lead role", context: "admin org chart, the role that leads a circle" })}
                  <select value={cd.leadRoleId ?? ""} className={`${inputCls} w-full mt-1 min-h-[44px]`} disabled={!!c.isExample}
                    onChange={(e) => setCircle({ leadRoleId: e.target.value || null })} data-testid={`circle-lead-${c.id}`}>
                    <option value="">{t({ message: "No lead", context: "admin org chart, a circle with no lead role" })}</option>
                    {roles.filter((r: any) => !r.isExample).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </label>
              </div>
              <div className="text-xs text-muted-foreground pt-1">
                {c.grownFromOrgRoleId && <span><Trans context="OrgChartTab, span">Grew from a role. </Trans></span>}
                {c.isExample && <span className="text-amber-700"><Trans context="OrgChartTab, span">Standing example, publish your own to replace it.</Trans></span>}
              </div>
              {/* A CIRCLE'S PURPOSE CHANGES BY CONSENT (Rye, 2026-10-22): shown here, and
                  proposed on the circle's card, where it goes to the village as an org draft. */}
              <div className="text-xs text-muted-foreground mt-2">
                <p><Trans context="OrgChartTab, p">Purpose</Trans></p>
                <p className="text-sm text-muted-foreground mt-1">{c.purpose || t({ message: "No purpose written yet", context: "circle editor, shown when a circle has no purpose" })}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  <Trans context="OrgChartTab, p">Changes by consent.{" "}
                  <a href={`/circles/${encodeURIComponent(String(c.id))}`} className="inline-flex min-h-[44px] items-center underline">
                    Propose new words on the circle's card
                  </a></Trans>
                </p>
              </div>
            </section>
          );
        })()}

        <section aria-labelledby="org-roles-h">
          <h3 id="org-roles-h" className="text-lg font-semibold text-foreground"><Trans context="org chart heading">Roles</Trans></h3>
          {seats.length === 0 && <p className="mt-2 text-sm text-muted-foreground"><Trans>No roles in this circle yet.</Trans></p>}
          <ul className="mt-3 space-y-2">
            {seats.map((r) => {
              const asks = asksFor([r]);
              return (
                <li key={r.id}>
                  <LevelLink to={{ circle: id, role: String(r.id) }} className={ROW}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{draft[r.id]?.name || r.name}</span>
                      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </span>
                    <span className={META}>
                      <span>{STATE_LABEL[r.state] ?? r.state}</span>
                      <span>{t({ message: `${r.holderCount ?? 0} of ${r.seats ?? 1} held`, context: "org chart, how many hold the role" })}</span>
                      {asks > 0 && <span className="text-notice">{plural(asks, { one: "# ask waiting", other: "# asks waiting" })}</span>}
                      {r.isExample && <span><Trans context="org chart, a sample circle or role">Standing example</Trans></span>}
                      {roleDirty(r) && UNSAVED}
                    </span>
                  </LevelLink>
                </li>
              );
            })}
          </ul>
          {c && (
            <>
              {/*
                Creating a seat. `POST /api/admin/org/roles` has existed since
                the org chart shipped and nothing in the browser called it, so
                a village could rename and re-seat the seats it was given and
                never add one of its own.
              */}
              <div className="flex flex-wrap gap-2 items-end pt-2 border-t border-gray-50">
                <label className="text-xs text-muted-foreground"><Trans context="circle editor, field for the name of a new role">Add a role to this circle</Trans>
                  <input value={newSeat[c.id] ?? ""} placeholder={t({ message: "Welcome Host", context: "OrgChartTab, placeholder" })}
                    className={`${inputCls} mt-1 min-h-[44px]`}
                    onChange={(e) => setNewSeat({ ...newSeat, [c.id]: e.target.value })} />
                </label>
                <button
                  className="text-sm border border-border rounded-lg px-3 py-2 min-h-[44px] disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-deep"
                  disabled={!String(newSeat[c.id] ?? "").trim()}
                  onClick={async () => {
                    const ok = await call("/admin/org/roles", { name: String(newSeat[c.id]).trim(), circleId: c.id, seats: 1 });
                    if (ok) { toast.success(t({ message: "Role added", context: "circle editor, toast after a role is added" })); setNewSeat({ ...newSeat, [c.id]: "" }); void load(); }
                  }}
                ><Trans context="OrgChartTab, button">Add role</Trans></button>
              </div>
            </>
          )}
        </section>
      </>
    );
  })();

  // ── Level 3: one role, every editor it had ──────────────────────────────
  const roleLevel = (() => {
    const r = openRole;
    if (!r) return null;
    const circleId = path.circle ?? (r.circleId && known.has(String(r.circleId)) ? String(r.circleId) : NO_CIRCLE);
    const d = draft[r.id] ?? r;
    return (
      <>
        {crumbs([
          { label: t({ message: "Org chart", context: "admin section name" }), to: top },
          { label: circleCrumbLabel(circleId), to: { circle: circleId, role: null } },
          { label: d.name || r.name },
        ])}
        <section aria-label={t({ message: "This role", context: "org chart section label" })} className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="grid sm:grid-cols-4 gap-2 items-end">
            <label className="text-xs text-muted-foreground"><Trans context="role editor, name field label">Role</Trans>
              <input value={d.name ?? ""} className={`${inputCls} w-full mt-1`}
                onChange={(e) => setDraft({ ...draft, [r.id]: { ...d, name: e.target.value } })} />
            </label>
            <label className="text-xs text-muted-foreground"><Trans context="role editor, circle field label">Circle</Trans>
              <CirclePicker value={d.circleId ?? ""} className={`${inputCls} w-full mt-1`} circles={circles} onChange={(id) => setDraft({ ...draft, [r.id]: { ...d, circleId: id } })} leading={<option value="">{t({ message: "Unplaced", context: "role editor, circle choice: none" })}</option>} />
            </label>
            <label className="text-xs text-muted-foreground"><Trans context="role editor, how many people can hold it, field label">Holds up to</Trans>
              <input type="number" min={1} value={d.seats ?? 1} className={`${inputCls} w-full mt-1`}
                onChange={(e) => setDraft({ ...draft, [r.id]: { ...d, seats: Number(e.target.value) } })} />
            </label>
            <p className="text-xs text-muted-foreground">
              <Trans context="OrgChartTab, p">State<br />
              <span className="font-medium text-foreground">{STATE_LABEL[r.state] ?? r.state}</span>
              <span className="text-muted-foreground"> · {r.holderCount} of {r.seats}</span></Trans>
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-2 mt-2">
            <label className="text-xs text-muted-foreground"><Trans context="role editor, aim field label">Aim</Trans>
              <textarea rows={2} value={d.aim ?? ""} className={`${inputCls} w-full mt-1`}
                onChange={(e) => setDraft({ ...draft, [r.id]: { ...d, aim: e.target.value } })} />
            </label>
            <label className="text-xs text-muted-foreground"><Trans context="role editor, domain field label">Domain (what it looks after)</Trans>
              <textarea rows={2} value={d.domain ?? ""} className={`${inputCls} w-full mt-1`}
                onChange={(e) => setDraft({ ...draft, [r.id]: { ...d, domain: e.target.value } })} />
            </label>
          </div>
          {/*
            Both of these are rendered on /roles inside the seat's
            expanded panel, and `updateOrgRole` has accepted both
            since the org chart shipped. The form never sent them,
            so every village's accountabilities and reason-this-
            matters were frozen at whatever the backfill wrote,
            while the banner on the old cards editor sent founders
            here promising the site updates immediately.
          */}
          <div className="grid sm:grid-cols-2 gap-2 mt-2">
            {/* Both fields carry an explicit aria-label: a wrapping
                <label> would otherwise name each control with its
                field name AND the hint under it, run together. */}
            <label className="text-xs text-muted-foreground"><Trans context="role editor, accountabilities field label">Key accountabilities, one per line</Trans>
              <textarea rows={4} value={(d.accountabilities ?? []).join("\n")} className={`${inputCls} w-full mt-1`}
                aria-label={t({ message: "Key accountabilities, one per line", context: "OrgChartTab, aria-label" })}
                aria-describedby={`${r.id}-accountabilities-hint`}
                onChange={(e) => setDraft({
                  ...draft,
                  [r.id]: { ...d, accountabilities: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) },
                })} />
              <span id={`${r.id}-accountabilities-hint`} className="block text-xs text-muted-foreground mt-0.5">
                <Trans context="OrgChartTab, span">The ongoing work the circle counts on this role to keep doing. Listed on /roles.
              </Trans></span>
            </label>
            <label className="text-xs text-muted-foreground"><Trans context="role editor, why-it-matters field label">Why this role matters</Trans>
              <textarea rows={4} value={d.whyItMatters ?? ""} className={`${inputCls} w-full mt-1`}
                aria-label={t({ message: "Why this role matters", context: "OrgChartTab, aria-label" })}
                aria-describedby={`${r.id}-why-hint`}
                onChange={(e) => setDraft({ ...draft, [r.id]: { ...d, whyItMatters: e.target.value } })} />
              <span id={`${r.id}-why-hint`} className="block text-xs text-muted-foreground mt-0.5">
                <Trans context="OrgChartTab, span">Shown on /roles under Why This Role Matters.
              </Trans></span>
            </label>
          </div>

          {/*
            SEATING SOMEBODY WAS A ONE-WAY DOOR.

            `DELETE /api/admin/org/seatings/:id` and its `/forget`
            sibling shipped with their own test suite and no caller
            anywhere in the client, so a village could seat a person
            and never unseat them, and the right-to-be-forgotten
            path was reachable only by curl. `/api/org` now carries
            the seating id for admins, which is what these two need.

            Two doors on purpose. Ending a holding is ordinary and
            reversible: the person stays in the record and can be
            seated again. Forgetting is destructive and only exists
            for a documented holder, a real person with no account
            who asked to be erased: it scrubs their name and note
            from every row, live and historical, and nothing brings
            it back. It is labelled as such and it types their name.
          */}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {(r.holders ?? []).map((h: any) => (
              <span key={h.assignmentId ?? h.userId ?? h.name} className={`text-xs rounded-full pl-3 pr-1 py-1 inline-flex items-center gap-1 ${h.lapsed ? "bg-amber-50 border border-amber-200" : "bg-muted"}`}>
                {h.name}
                {h.focus && <span className="text-muted-foreground"> · {h.focus}</span>}
                {h.kind === "documented" && <span className="text-amber-700"> <Trans context="OrgChartTab, span">· no account yet</Trans></span>}
                {h.lapsed && (
                  <span className="text-amber-700">
                    {" "}· {h.lapsedReason === "term" ? t({ message: "term ended", context: "org chart, why a holder's role has lapsed" }) : t({ message: "seated last season", context: "org chart, why a holder's role has lapsed" })}
                  </span>
                )}
                {h.assignmentId && (
                  <button
                    type="button"
                    aria-label={t({ message: `End ${h.name}'s holding of ${r.name}`, context: "role editor, unseat button label" })}
                    className="ml-1 min-h-[44px] min-w-[44px] px-2 rounded-full text-muted-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-teal-deep"
                    onClick={async () => {
                      const reason = window.prompt(t({ message: `End ${h.name}'s holding of "${r.name}"? They stay in the record and can be seated again. Reason for the journal (optional):`, context: "role editor, prompt before ending a holding" }));
                      if (reason === null) return;
                      const ok = await call(`/admin/org/seatings/${h.assignmentId}`, { reason }, "DELETE");
                      if (ok) { toast.success(t({ message: "Holding ended", context: "role editor, toast after a holding is ended" })); void load(); }
                    }}
                  ><Trans context="OrgChartTab, button">Unseat</Trans></button>
                )}
                {h.assignmentId && h.kind === "documented" && (
                  <button
                    type="button"
                    aria-label={t({ message: `Forget ${h.name} permanently`, context: "role editor, forget button label" })}
                    className="min-h-[44px] min-w-[44px] px-2 rounded-full text-red-700 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-600"
                    onClick={async () => {
                      const typed = window.prompt(
                        t({ message: `FORGET ${h.name}. This ends every holding in their name and erases their name and notes from this role's history, past entries included. It cannot be undone.\n\nType their name exactly to confirm:`, context: "role editor, prompt before forgetting a person for good" }),
                      );
                      if (typed === null) return;
                      if (typed.trim() !== String(h.name).trim()) { toast.error(t({ message: "That name did not match. Nothing was changed.", context: "role editor, toast when the typed name does not match" })); return; }
                      const ok = await call(`/admin/org/seatings/${h.assignmentId}/forget`, { reason: "forgotten at their request" });
                      if (ok) { toast.success(t({ message: `Forgotten. ${ok.seatings} holding(s) ended.`, context: "role editor, toast after a person is forgotten" })); void load(); }
                    }}
                  ><Trans context="OrgChartTab, button">Forget</Trans></button>
                )}
              </span>
            ))}
            {(r.holders ?? []).length === 0 && <span className="text-xs text-muted-foreground"><Trans context="OrgChartTab, span">Nobody holds this yet.</Trans></span>}
          </div>

          {/*
            The asks waiting on this seat, on the seat itself. A
            claim files a row and never moves a seating, because a
            name on an account is typed by whoever holds it; this
            is where a person decides. Nothing draws when the seat
            has no ask, which is every seat most days.
          */}
          <SeatClaimAsks
            asks={seatAsks.filter((a) => a.roleId === r.id)}
            call={call}
            onDone={(said) => { toast.success(said); void load(); }}
          />

          <div className="mt-2 flex flex-wrap gap-2 items-end">
            <SeatSomebody
              roleId={r.id}
              members={members}
              call={call}
              onSeated={(what) => { toast.success(what); void load(); }}
              onFailed={(why) => toast.error(why)}
            />
            <button
              onClick={() => void openJournal(r.id)}
              className="text-sm text-muted-foreground hover:text-foreground px-2 py-2"
            >{journal[r.id] ? t({ message: "Hide history", context: "role editor, history toggle" }) : t({ message: "History", context: "role editor, history toggle" })}</button>
          </div>
          {/* What the seat offers whoever holds it, through a draft (PR3). */}
          {!r.isExample && <SeatTermsOfferEditor seat={r} call={call} onSaved={() => void load()} />}
          {/* What the role is worth and pays each seat every cycle (0265). */}
          {!r.isExample && <RoleValueEditor role={r} call={call} onSaved={() => void load()} />}
          {/* The Power groups whoever holds this role holds (0322). */}
          {!r.isExample && <RolePowerGroupsEditor role={r} call={call} />}
          {/* Bring me, not mine to hold and the runbook, through a draft (0268). */}
          {!r.isExample && <RoleHandoverEditor role={r} call={call} onSaved={() => void load()} />}
          {/* When it exists, what it decides alone, its regular work, holding it well and its time, through a draft (0274). */}
          {!r.isExample && <RoleCcosEditor role={r} call={call} onSaved={() => void load()} />}
          {/* Which characters the role suits, the village's word over the boot-time guess (role draft board, 9 Nov). */}
          {!r.isExample && <RoleCharacterTags role={r} call={call} onSaved={() => void load()} />}
          {/* The one editor for the whole card, for a holder of the power to decide the structure or an admin (role journey, PR-B). */}
          {!r.isExample && <EditRoleButton roleId={r.id} className="mt-2" onSaved={() => void load()} />}

          {journal[r.id] === "loading" && (
            <p className="text-xs text-muted-foreground mt-2"><Trans context="OrgChartTab, p">Reading the history…</Trans></p>
          )}
          {Array.isArray(journal[r.id]) && (
            <div className="mt-2 border-t border-border pt-2 space-y-1">
              {(journal[r.id] as any[]).length === 0 && (
                <p className="text-xs text-muted-foreground">
                  <Trans context="OrgChartTab, p">Nothing recorded against this role yet. Changes from here on will show up.
                </Trans></p>
              )}
              {(journal[r.id] as any[]).map((e) => (
                <p key={e.id} className="text-xs text-muted-foreground">
                  <span className="text-muted-foreground">{new Date(e.at).toLocaleDateString()}</span>{" "}
                  {e.text}
                  {e.by && <span className="text-muted-foreground"> · {e.by}</span>}
                </p>
              ))}
            </div>
          )}
        </section>
      </>
    );
  })();

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground"><Trans context="OrgChartTab, h2">Org Chart</Trans></h2>
        {level === 1 && <div className="mt-2"><NewRoleFromCardButton onMade={() => void load()} /></div>}
        <p className="text-sm text-muted-foreground mt-1">
          <Trans context="OrgChartTab, p">Circles, the roles inside them, and who holds each role. This is what
          /roles, /circles and /team show. Changes wait in the save bar at the bottom until you save them.
          Whether a role reads as filled or open is worked out from its holders,
          so it can never say filled with nobody in it.
        </Trans></p>
      </div>

      {/*
        THE ONE ORG CHART (the lead, 2 Dec 2026: "as good or better than the one in the Map (and they should be the
        same)"). The top level draws the Map's own chart, read from /api/org/chart with this sign-in, with each card's
        acts by the powers the gate says this reader holds and a link to the role's full page below. The circles as a
        list stay one press away, so nothing this page held is lost while the chart takes it over.
      */}
      {level === 1 && (
        <>
          <Suspense fallback={null}>
            <SharedOrgChart frame="embed" source="/api/org/chart" authHeaders={() => authHeaders(password)} roleHref={(id) => `${window.location.pathname}${orgPathSearch(window.location.search, { circle: null, role: id })}`} />
          </Suspense>
          <details data-org-chart-list className="group mt-6">
            <summary className="cursor-pointer min-h-11 inline-flex items-center gap-2 text-sm font-semibold text-foreground list-none [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
              <Trans context="OrgChartTab, the old circle list under the shared chart">The list view: circles, listed roles and links</Trans>
            </summary>
            <div className="mt-3">{circlesLevel}</div>
          </details>
        </>
      )}
      {level === 2 && circleLevel}
      {level === 3 && roleLevel}

      <SaveBar count={changeCount} onSave={saveAll} onDiscard={discardAll} what={t({ message: "Org chart", context: "admin section name" })} />
    </div>
  );
}
