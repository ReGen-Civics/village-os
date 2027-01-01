/**
 * The Players tab: everyone with an account, what they may do on this site and
 * where they stand in village life. Moved out of client/src/pages/Admin.tsx so
 * the per-path status, balances and filters (Rye, 2026-10-31) could land
 * without growing a file that sits at its line ratchet. The card and the key
 * live in ./PlayerCard.tsx.
 *
 * THE ORDER (the lead, 24 Dec 2026): the search, then the people, one row each.
 * What is about everybody and what is about agents folds after them, on every
 * width, and reads its own routes only once it is opened. The agents' fold moves
 * to the Macaw Nest when the garden is the only Admin; an address that names an
 * agent (./agentDoor.ts) opens it.
 */
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE, authHeaders, refusal, sendJson } from "./adminApi";
import { BulkStageGrant } from "./StageFloorPicker";
import ListSwitch from "@/components/yourList/ListSwitch";
import AgeBandCorrection from "./AgeBandCorrection";
import MemberEmails from "./MemberEmails";
import OpsEmailSwitch from "./OpsEmailSwitch";

const AgentsPanel = lazy(() => import("./AgentsPanel"));
const PersonalListsPanel = lazy(() => import("@/components/yourList/PersonalListsPanel"));
const PlayersKey = lazy(() => import("./PlayersKey"));
// Only opened when a steward goes to delete someone, so it loads then.
const ErasePrepPanel = lazy(() => import("@/components/yourList/ErasePrepPanel"));
import { NO_FILTER, PlayerCard, PlayersFilters, filterPlayers, type LadderStage, type PathOption, type Player, type PlayerDetail } from "./PlayerCard";
import { Trans, useLingui } from "@lingui/react/macro";
import SaveBar, { saveEach, type SaveResult } from "@/components/SaveBar";
import { ChevronDown } from "lucide-react";
import AdminHelp from "./AdminHelp";
import { ADMIN_FILTERS_ID } from "./adminFilters";
import { agentNamedInAddress } from "./agentDoor";
import { BTN_SECONDARY } from "@/components/journey/look";

/** What waits after the people: one line, and what it holds is drawn, and read, once it is opened. */
function Fold({ title, line, startOpen = false, children }: { title: ReactNode; line: ReactNode; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="rounded-xl border border-border bg-card">
      <h3>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-4 py-2 text-left">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-foreground">{title}</span>
            <span className="block text-sm text-muted-foreground">{line}</span>
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
        </button>
      </h3>
      {open && <div className="border-t border-border p-4"><Suspense fallback={null}>{children}</Suspense></div>}
    </section>
  );
}

/** `help`: this page draws "What is this room?" itself, after the people, in place of the line above every room. */
export default function PlayersTab({ password, help = false }: { password: string; help?: boolean }) {
  const { t } = useLingui();
  const { user: me } = useAuth();
  const iAmFounder = me?.role === "founder";
  const [players, setPlayers] = useState<Player[]>([]);
  const [stages, setStages] = useState<LadderStage[]>([]);
  const [paths, setPaths] = useState<PathOption[]>([]);
  // Ladders, balances and who last set a stage: a second read, so the roster paints first.
  const [detail, setDetail] = useState<any | null>(null);
  // Admin search lands on one person with `?player=<name>`: the roster opens filtered to that name (search/adminSearchModel.ts).
  const [filter, setFilterOnly] = useState(() => ({ ...NO_FILTER, text: new URLSearchParams(window.location.search).get("player") ?? "" }));
  // The row a press opened, or "" for one a press closed. Null until then: the one person a search finds opens by itself.
  const [pressed, setPressed] = useState<string | null>(null);
  const setFilter = useCallback((f: typeof filter) => { setFilterOnly(f); setPressed(null); }, []);
  const [picking, setPicking] = useState(false);
  // Who is an agent, and whose own task list is on. Null until read; `false` where the lists could not be read.
  const [agents, setAgents] = useState<string[] | null>(null);
  const [listsOn, setListsOn] = useState<string[] | null | false>(null);
  useEffect(() => {
    const follow = () => {
      const named = new URLSearchParams(window.location.search).get("player");
      if (named) setFilter({ ...NO_FILTER, text: named });
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [setFilter]);
  /*
   * R90: THE FOUNDER ROLE ENDS WHEN THE VILLAGE STARTS ITS GAME, so who may
   * work the control below changes at that moment and this tab has to know it.
   * Before launch only a founder may change a role. After launch any
   * administrator may, and no new founder can be made.
   *
   * Read from the server rather than inferred from the roster, because a
   * client that guesses at a permission is a client that eventually disagrees
   * with the gate. `/api/game/mechanics` answers strangers and already carries
   * the fact, so this costs no new route and no token.
   */
  const [gameStarted, setGameStarted] = useState(false);
  /*
   * A FOUNDER MAY GIVE THE FOUNDER ROLE UNTIL THE LAUNCH VOTE HAS CARRIED
   * (Rye, 2026-11-28), which is later than the start of issuance for a village
   * that was issuing before the vote existed. The same read says so, so the
   * picker offers Founder exactly when the route accepts it.
   */
  const [founderRoleOpen, setFounderRoleOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  /**
   * Access and stage picked on a card, waiting on the page's one save bar
   * (components/SaveBar.tsx). Picking used to act at once; a slip on a select
   * could make somebody an admin. The confirm questions still ask, at Save.
   */
  const [drafts, setDrafts] = useState<Record<string, { role?: Player["role"]; stage?: string | null }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes, mRes] = await Promise.all([
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/game/config`),
        fetch(`${API_BASE}/game/mechanics`),
      ]);
      const p = await pRes.json();
      const c = await cRes.json();
      const m = await mRes.json();
      setPlayers(Array.isArray(p) ? p : []);
      setStages(c?.stages ?? []);
      setPaths(c?.paths ?? []);
      fetch(`${API_BASE}/admin/players/detail`, { headers: authHeaders(password) })
        .then((r) => (r.ok ? r.json() : null))
        .then(setDetail)
        .catch(() => setDetail(null));
      const ids = (url: string, key: "agents" | "on", set: (v: string[]) => void, failed?: () => void) =>
        fetch(`${API_BASE}${url}`, { headers: authHeaders(password) })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => (Array.isArray(d?.[key]) ? set(d[key].map(String)) : failed?.()))
          .catch(() => failed?.());
      void ids("/admin/agent-accounts", "agents", setAgents);
      void ids("/admin/member-tasks/access", "on", setListsOn, () => setListsOn(false));
      setGameStarted(m?.gameStart?.started === true);
      // An older server sends no `founderRoleOpen`: read it as the rule it had, open until issuance.
      setFounderRoleOpen(typeof m?.gameStart?.founderRoleOpen === "boolean" ? m.gameStart.founderRoleOpen : m?.gameStart?.started !== true);
    } catch { setPlayers([]); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  // The cursor waits in the search as the page opens: never on a touch screen, where the keyboard would cover the
  // people, never over somebody already typing, and never on a visit that names an agent.
  const search = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (loading || agentNamedInAddress() || document.activeElement !== document.body || !window.matchMedia?.("(hover: hover) and (min-width: 640px)").matches) return;
    search.current?.querySelector<HTMLInputElement>(`#${ADMIN_FILTERS_ID} input`)?.focus({ preventScroll: true });
  }, [loading]);

  /** Null when it landed, the reason when it did not. */
  const grant = async (id: string, stageId: string): Promise<string | null> => {
    try {
      const res = await sendJson(`${API_BASE}/admin/players/${id}/stage`, password, { stageId: stageId || null });
      if (!res.ok) return refusal(await res.json().catch(() => ({})), t({ message: "Update failed", context: "PlayersTab, toast" }));
      return null;
    } catch { return t({ message: "Update failed", context: "PlayersTab, toast" }); }
  };

  const [erasing, setErasing] = useState<{ id: string; email: string } | null>(null);
  const eraseSheet = useRef<HTMLDivElement>(null);
  // Bring the sheet itself into view once it is drawn: a plain jump, wherever the tab sits on the page.
  useEffect(() => {
    if (erasing) eraseSheet.current?.scrollIntoView?.({ block: "start" });
  }, [erasing]);
  const remove = async (id: string, email: string) => {
    if (!confirm(t({ message: `Delete player ${email}? This removes their account. Their past quest claims and ledger entries are kept.`, context: "players tab, confirm before deleting a player" }))) return;
    try {
      const res = await fetch(`${API_BASE}/admin/players/${id}`, {
        method: "DELETE",
        headers: authHeaders(password),
      });
      if (!res.ok) throw new Error();
      const done = await res.json().catch(() => null);
      toast.success(
        done?.external?.addressKept
          ? t({ message: "Player deleted. They never confirmed their email address, so anything sent from it without signing in is still here.", context: "PlayersTab, toast" })
          : t({ message: "Player deleted", context: "PlayersTab, toast" }),
      );
      load();
    } catch { toast.error(t({ message: "Delete failed", context: "PlayersTab, toast" })); }
  };

  /** Null when it landed, the reason when it did not. A "no" to a question is a reason too, so the change stays on the bar. */
  const setRole = async (id: string, role: string, name: string): Promise<string | null> => {
    const declined = t({ message: "Not changed: you answered no.", context: "PlayersTab, access declined" });
    if (role === "founder" && !confirm(t({ message: `Make ${name} a FOUNDER? Founders manage admins and can only be demoted by another founder.`, context: "players tab, confirm before making a founder" }))) return declined;
    try {
      const put = (body: object) => sendJson(`${API_BASE}/admin/users/${id}/role`, password, body);
      let res = await put({ role });
      let data = await res.json();
      // The server asks before raising an account whose address nobody proved (R104).
      if (res.status === 409 && data?.code === "address_unproved") {
        if (!confirm(t({ message: `${data.error}\n\nGive ${name} ${role} access anyway?`, context: "players tab, confirm after the server asks about an unproved address" }))) return declined;
        res = await put({ role, addressUnprovedOk: true });
        data = await res.json();
      }
      if (!res.ok) return refusal(data, t({ message: "Role change failed", context: "PlayersTab, access refused" }));
      return null;
    } catch { return t({ message: "Role change failed", context: "PlayersTab, access refused" }); }
  };

  /** Every picked access or stage that differs from what the player has now. */
  const pending = players.flatMap((p) => {
    const d = drafts[p.id];
    if (!d) return [];
    const out: { key: string; label: string; run: () => Promise<string | null> }[] = [];
    if (d.role !== undefined && d.role !== p.role) out.push({ key: `${p.id}:role`, label: t({ message: `${p.name}'s access`, context: "PlayersTab, save bar item" }), run: () => setRole(p.id, d.role!, p.name) });
    if (d.stage !== undefined && d.stage !== (p.stageGranted ?? null)) out.push({ key: `${p.id}:stage`, label: t({ message: `${p.name}'s stage`, context: "PlayersTab, save bar item" }), run: () => grant(p.id, d.stage ?? "") });
    return out;
  });
  const saveDrafts = async (): Promise<SaveResult> => {
    const { result, failedKeys } = await saveEach(pending);
    // What landed leaves the bar. What did not stays, by name, and so does what was picked while the save ran.
    const waits = (id: string, part: "role" | "stage", d: (typeof drafts)[string]) =>
      d[part] !== undefined && (failedKeys.has(`${id}:${part}`) || d[part] !== drafts[id]?.[part]);
    setDrafts((all) => {
      const next: typeof all = {};
      for (const [id, d] of Object.entries(all)) {
        const kept = { ...(waits(id, "role", d) ? { role: d.role } : {}), ...(waits(id, "stage", d) ? { stage: d.stage } : {}) };
        if (Object.keys(kept).length) next[id] = kept;
      }
      return next;
    });
    await load();
    return result;
  };
  const draftOf = (id: string, patch: { role?: Player["role"]; stage?: string | null }) =>
    setDrafts((all) => ({ ...all, [id]: { ...all[id], ...patch } }));

  const revokeSessions = async (id: string, name: string) => {
    if (!confirm(t({ message: `Sign ${name} out everywhere? They keep their account and password. Every active session ends, and so do their agent tokens, agent inbox, own model key and private calendar address.`, context: "players tab, confirm before signing a player out everywhere" }))) return;
    try {
      const res = await fetch(`${API_BASE}/admin/users/${id}/revoke-sessions`, {
        method: "POST",
        headers: authHeaders(password),
      });
      if (!res.ok) throw new Error();
      toast.success(t({ message: "Sessions revoked", context: "PlayersTab, toast" }));
    } catch { toast.error(t({ message: "Revoke failed", context: "PlayersTab, toast" })); }
  };

  const detailFor = (id: string): PlayerDetail | undefined => {
    if (!detail) return undefined;
    const set = detail.stageSetBy?.[id];
    return {
      ladders: detail.ladders?.[id] ?? [],
      holdings: detail.balances?.[id] ?? [],
      stageSet: set ? { at: set.at, by: players.find((x) => x.id === set.actorUserId)?.name ?? null } : null,
    };
  };

  const isAgent = (id: string) => !!agents?.includes(id);
  // By name, and the agents after the people.
  const shown = filterPlayers(players, filter).sort((a, b) => Number(isAgent(a.id)) - Number(isAgent(b.id)) || a.name.localeCompare(b.name));
  const openId = pressed ?? (filter.text.trim() && shown.length === 1 ? shown[0]!.id : null);
  const agentCount = players.filter((p) => isAgent(p.id)).length;
  const listCount = listsOn ? listsOn.length : undefined;

  return (
    <div>
      <SaveBar
        count={pending.length}
        onSave={saveDrafts}
        onDiscard={() => setDrafts({})}
        what={t({ message: "access and stages", context: "PlayersTab, what the save bar saves" })}
      />
      {erasing && (
        <div ref={eraseSheet} className="mb-4 rounded-lg border border-border bg-card p-4">
          <Suspense fallback={<p className="text-sm text-muted-foreground"><Trans context="PlayersTab, p">Loading...</Trans></p>}>
            <ErasePrepPanel
              key={erasing.id}
              password={password}
              players={players}
              initialUserId={erasing.id}
              onContinue={() => { const e = erasing; setErasing(null); remove(e.id, e.email); }}
              onCancel={() => setErasing(null)}
            />
          </Suspense>
        </div>
      )}
      <h2 className="sr-only"><Trans context="PlayersTab, h2">Players</Trans></h2>
      {loading ? <div className="text-center py-12 text-muted-foreground"><Trans context="PlayersTab, div">Loading...</Trans></div> : players.length === 0 ? (
        <p className="text-sm text-muted-foreground"><Trans context="PlayersTab, p">No players yet.</Trans></p>
      ) : (
        <>
          <div ref={search}>
            <PlayersFilters value={filter} onChange={setFilter} stages={stages} paths={paths} shown={shown.length} total={players.length} agents={agentCount}>
              <button type="button" aria-pressed={picking} className={BTN_SECONDARY} onClick={() => { setPicking((v) => !v); setPicked([]); }}>
                {picking ? <Trans context="players list, button: stop picking several people">Done</Trans> : <Trans context="players list, button: pick several people to grant them a stage">Select</Trans>}
              </button>
            </PlayersFilters>
          </div>
          {picked.length > 0 && <BulkStageGrant stages={stages} ids={picked} password={password} onDone={() => { setPicked([]); setPicking(false); load(); }} />}
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {shown.map((p) => (
              <PlayerCard
                key={p.id}
                player={drafts[p.id] ? { ...p, role: drafts[p.id].role ?? p.role, stageGranted: drafts[p.id].stage !== undefined ? drafts[p.id].stage ?? null : p.stageGranted } : p}
                detail={detailFor(p.id)}
                stages={stages}
                paths={paths}
                canSetAccess={gameStarted || iAmFounder}
                gameStarted={gameStarted}
                canGiveFounder={founderRoleOpen && iAmFounder}
                isAgent={isAgent(p.id)}
                open={openId === p.id}
                onOpen={() => setPressed(openId === p.id ? "" : p.id)}
                picking={picking}
                picked={picked.includes(p.id)}
                onPick={(on) => setPicked((s) => (on ? [...s, p.id] : s.filter((x) => x !== p.id)))}
                onAccess={(role) => draftOf(p.id, { role })}
                onStage={(id) => draftOf(p.id, { stage: id ?? null })}
                onSignOut={() => revokeSessions(p.id, p.name)}
                onDelete={() => setErasing({ id: p.id, email: p.email })}
                listSwitch={<ListSwitch userId={p.id} name={p.name} on={listsOn} password={password} onChanged={setListsOn} />}
                footerExtra={
                  <>
                    {/* The daily failed-actions report goes to admins and founders only, so the switch shows on their cards. */}
                    {(p.role === "admin" || p.role === "founder") && <OpsEmailSwitch key={`${p.id}:${p.opsEmail ?? "daily"}`} userId={p.id} initial={p.opsEmail} password={password} />}
                    <AgeBandCorrection userId={p.id} name={p.name} password={password} />
                    <MemberEmails userId={p.id} password={password} />
                  </>
                }
              />
            ))}
          </div>
          <div className="mt-8 space-y-3">
            <Fold
              title={<Trans context="players page, a fold after the people">Task lists and Organisational Memory</Trans>}
              line={listCount === undefined
                ? <Trans context="players page, what the task lists fold holds">Bring in tasks, notes and feedback, tasks handed to a role.</Trans>
                : <Trans context="players page, what the task lists fold holds">Lists on: {listCount}. Bring in tasks, notes and feedback, tasks handed to a role.</Trans>}
            >
              <PersonalListsPanel password={password} players={players} />
            </Fold>
            <Fold
              title={<Trans context="PlayerCard, summary">How to read this page</Trans>}
              line={<Trans context="players page, what the key fold holds">What access, stages and paths mean, and how many hold each.</Trans>}
            >
              {help && <AdminHelp tab="players" quiet />}
              <PlayersKey players={players} stages={stages} gameStarted={gameStarted} founderRoleOpen={founderRoleOpen} />
            </Fold>
            <Fold
              startOpen={agentNamedInAddress() !== null}
              title={<Trans context="players page, a fold after the people">Agents</Trans>}
              line={<Trans context="players page, what the agents fold holds">Accounts: {agentCount}. What they may call, full access, approved writes, drafted letters.</Trans>}
            >
              <AgentsPanel password={password} players={players} />
            </Fold>
          </div>
        </>
      )}
    </div>
  );
}
