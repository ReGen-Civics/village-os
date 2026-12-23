/**
 * GAME ROLES: appointing and removing role holders.
 *
 * Moved out of client/src/pages/Admin.tsx unchanged, which sits at its line
 * ratchet (scripts/check-file-lines.mjs) with no headroom, so any addition to
 * that file fails however small. Imported statically rather than lazily: the
 * Admin page is already React.lazy in client/src/App.tsx, so this tab is
 * already off the first-paint path, and a second chunk would spend a whole 4 KB
 * block of the block-charged MAX_TOTAL_DIST_KB for nothing.
 *
 * The original section marker, kept verbatim:
 * ── Game Admin: Role appointments (S3 — no more curl) ──
 *
 * TWO QUESTIONS BEFORE A CHANGE (Rye, 2026-10-23), both in
 * ./PowerGroupDialogs, which says why. The × only opens `RemoveHolderDialog`,
 * and the removal is sent from its Remove button and from nowhere else. An
 * appointment the holders route refuses for the stage floor opens
 * `BelowFloorDialog`, whose promote button raises the stage through
 * `PUT /api/admin/players/:id/stage` and then sends the same appointment
 * again. The server still refuses anybody below the floor, so the only way
 * past it is the promotion.
 *
 * ONE PLACE FOR A GROUP (the lead, 1 Dec 2026: "Because the UI/UX to do those don't exist, which we should send a
 * lane on so that I can actually do it myself in the future", and his pick: "suggestion A with an ability to search a
 * name and see option B come up for what that name holds"). The groups on the left, one group's page beside them:
 * make a group (`POST /api/admin/roles`), rename it (`PUT /api/admin/roles/:id/words`), give it powers and take them
 * away (`PUT /api/admin/roles/:id/capabilities`), and its people as before. A name in the search opens that person:
 * what they can do now and through what, and "give them a power", which still lands on a group. Every change asks
 * once (./powerGroups/AskOnce.tsx) and the server records it. The gate stays the one authority: this page calls the
 * routes and shows their refusals in their own words.
 */
import MicInput from "@/components/form/MicInput";
import GrowingTextField from "@/components/form/GrowingTextField";
import { useState, useEffect, useCallback, useId, useMemo } from "react";
import { toast } from "sonner";
import { CAPABILITY_CONSEQUENCE } from "@shared/draftKinds";
import { useAuth } from "@/contexts/AuthContext";
import { useGameConfig } from "@/lib/gameApi";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { AppointToRole, type HeldUntil } from "@/components/admin/AppointToRole";
import { civilDayWords } from "@shared/civilDay";
import { BelowFloorDialog, RemoveHolderDialog } from "@/components/admin/PowerGroupDialogs";
import { useLingui } from "@lingui/react/macro";
import { CAPABILITY_LABELS, type Capability } from "@shared/capabilities";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, FIELD, H2, HINT, LABEL, LEDE, QUIET, TICK } from "@/components/journey/look";
import PowerPicker from "@/components/admin/powerGroups/PowerPicker";
import PersonPowers, { type GiveTarget } from "@/components/admin/powerGroups/PersonPowers";
import AskOnce from "@/components/admin/powerGroups/AskOnce";
import { firstHomes, joinPhrases, powerChoices, powerPhrase } from "@/components/admin/powerGroups/powerChoices";
import { usePowerGroupsWords } from "@/components/admin/powerGroups/powerGroupsWords";
import "@/components/admin/powerGroups/powerGroups.css";

/** The rung a stage granted at or above also lets somebody in (`ADMISSION_RUNG`, server/lib/admission.ts). */
const ADMISSION_RUNG = "member";

type Sent = { ok: boolean; status: number; data: any };

/** A server sentence with its last full stop taken off, so one of ours can follow it. */
const unstop = (s: string) => s.replace(/[.\s]+$/, "");

/** An appointment waiting on "promote them, or help them get there". */
type FloorAsk = { roleId: string; userId: string; termEndsOn: string; insteadOf: HeldUntil | null; stageId: string; done: (answer: boolean | HeldUntil) => void };

/** The answer that they have a place that still runs, when that is what the server said: nothing was written. */
const heldIn = (d: any): HeldUntil | null => (d?.did === "holds" || d?.did === "ask" ? { endsOn: d.endsOn ?? null } : null);

export default function GameRolesTab({ password }: { password: string }) {
  const { t, i18n } = useLingui();
  const { user } = useAuth();
  const config = useGameConfig();
  const [roles, setRoles] = useState<any[]>([]);
  const [players, setPlayers] = useState<any[]>([]);
  const [holding, setHolding] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<{ roleId: string; userId: string } | null>(null);
  const [floor, setFloor] = useState<FloorAsk | null>(null);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<Set<string> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, pRes, hRes, mRes] = await Promise.all([
        fetch(`${API_BASE}/roles`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/capabilities/holding`, { headers: authHeaders(password) }),
        // The powers this person may give (the route gives only what the giver holds): said first, decided by the server.
        fetch(`${API_BASE}/me/capabilities`, { headers: authHeaders(password) }).catch(() => null),
      ]);
      const m = mRes && mRes.ok ? await mRes.json().catch(() => null) : null;
      setMine(Array.isArray(m?.capabilities) ? new Set<string>(m.capabilities) : null);
      const r = await rRes.json();
      const p = await pRes.json();
      setRoles(Array.isArray(r) ? r : []);
      setPlayers(Array.isArray(p) ? p : []);
      // The removal warning reads this; a tab that could not load it warns about nothing.
      setHolding(hRes.ok ? await hRes.json().catch(() => null) : null);
    } catch { setRoles([]); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  // `termEndsOn` empty sends no date: the seat ends with the season (0199).
  // `insteadOf` is the yes to moving the end of a place that still runs, and names the end that was shown (server/lib/appointToGroup.ts).
  const send = async (roleId: string, userId: string, action: "add" | "remove", termEndsOn = "", insteadOf: HeldUntil | null = null): Promise<Sent> => {
    const res = await fetch(`${API_BASE}/admin/roles/${roleId}/holders`, {
      method: "POST",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ userId, action, ...(termEndsOn ? { termEndsOn } : {}), ...(insteadOf ? { insteadOf: insteadOf.endsOn } : {}) }),
    });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
  };

  /*
   * Sheet 19: a group can carry admin access. Turning it on hands everyone in
   * the group the panel, so it asks first. The server refuses a founder-only
   * flip before launch and the flip that would leave nobody able to get in,
   * and both refusals are sentences shown as they come.
   */
  const setAdminAccess = async (roleId: string, name: string, on: boolean) => {
    if (on && !confirm(t({ message: `Everyone in ${name} will be able to open the admin panel while they hold it. It gives no power the group does not already carry.`, context: "GameRolesTab, confirm before a group is given admin access" }))) return;
    try {
      const res = await fetch(`${API_BASE}/admin/roles/${encodeURIComponent(roleId)}/admin-access`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ on }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, t({ message: "failed", context: "GameRolesTab, reason when a refusal came with no sentence" })));
      toast.success(on ? t({ message: `${name} can open the admin panel`, context: "GameRolesTab, toast after a group was given admin access" }) : t({ message: `${name} no longer opens the admin panel`, context: "GameRolesTab, toast after a group lost admin access" }));
      load();
    } catch (e: any) {
      toast.error(e?.message || t({ message: "That did not save", context: "GameRolesTab, toast when the admin access flip did not save" }));
    }
  };

  /** Whether the group still lists them once their place here is gone: the roles read counts seat-granted holders too. */
  const holdsStill = async (roleId: string, userId: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/roles`, { headers: authHeaders(password) });
      const list = res.ok ? await res.json() : [];
      return (Array.isArray(list) ? list : []).some((r: any) => r.id === roleId && (r.holders ?? []).some((h: any) => h.userId === userId));
    } catch {
      return false;
    }
  };

  const change = async (roleId: string, userId: string, action: "add" | "remove", termEndsOn = "", insteadOf: HeldUntil | null = null): Promise<boolean | HeldUntil> => {
    try {
      const sent = await send(roleId, userId, action, termEndsOn, insteadOf);
      // The floor refusal is the only one carrying `minStage`. It becomes a question, not a dead end.
      if (action === "add" && sent.status === 409 && sent.data?.minStage) {
        return await new Promise<boolean | HeldUntil>((done) =>
          setFloor({ roleId, userId, termEndsOn, insteadOf, stageId: String(sent.data.minStage), done }),
        );
      }
      const held = heldIn(sent.data);
      if (held) return held;
      if (!sent.ok) throw new Error(refusal(sent.data, t({ message: "failed", context: "GameRolesTab, reason when a refusal came with no sentence" })));
      // D9 (the Gate's overseer, 28 Nov 2026): the × deletes the place given here. A role seat carrying the group keeps
      // the person in it with its powers (0322), so after a removal the toast says what is still true.
      if (action === "remove" && (await holdsStill(roleId, userId))) {
        const name = memberName(userId);
        const group = roles.find((r) => r.id === roleId)?.name ?? t({ message: "this group", context: "GameRolesTab, toast after a removal" });
        toast.warning(t({ message: `${name} still holds ${group} through their role on the org chart, so its powers stay with them. To end that, unseat them from the role or take the group off it.`, context: "GameRolesTab, toast after a removal" }));
      } else if (sent.data?.endsOn) {
        const name = memberName(userId);
        const group = roles.find((r) => r.id === roleId)?.name ?? "";
        const day = civilDayWords(sent.data.endsOn, i18n.locale);
        toast.success(t({ message: `${name} holds ${group} until ${day}`, context: "GameRolesTab, toast after somebody was given a place, given one again, or had its end moved" }));
      } else {
        toast.success(action === "add" ? t({ message: "Appointed", context: "GameRolesTab, toast" }) : t({ message: "Removed", context: "GameRolesTab, toast" }));
      }
      load();
      return true;
    } catch (e: any) {
      // The term refusals and the rest come back as sentences written for humans; show them verbatim.
      toast.error(e?.message || t({ message: "Change failed", context: "GameRolesTab, toast when a change threw" }));
      return false;
    }
  };

  const confirmRemoval = async () => {
    if (!removing) return;
    setBusy(true);
    await change(removing.roleId, removing.userId, "remove");
    setBusy(false);
    setRemoving(null);
  };

  const stageName = (id: string) => config?.stages?.find((s) => s.id === id)?.name ?? id;
  const memberName = (id: string) => players.find((p) => p.id === id)?.name ?? t({ message: "This member", context: "GameRolesTab, name used when a member's name is unknown" });
  /** The stage floor, as a read (shared/stageFloor.ts, through the roster): nothing here takes a power away. */
  const belowFloorOf = (roleId: string, userId: string) =>
    ((players.find((p) => p.id === userId)?.belowFloor ?? []) as Array<{ roleId: string; minStage: string; stage: string; viaOrgRoleId: string | null }>).find((b) => b.roleId === roleId) ?? null;
  const belowFloorLine = (b: { minStage: string; stage: string; viaOrgRoleId: string | null }) => {
    const at = stageName(b.stage);
    const floor = stageName(b.minStage);
    return b.viaOrgRoleId
      ? t({ message: `At ${at}, below this group's ${floor} floor, and holding it through an org chart role. Nothing changes by itself: a person decides.`, context: "GameRolesTab, why a holder through an org chart role is below the floor" })
      : t({ message: `At ${at}, below this group's ${floor} floor. Nothing changes by itself: a person decides.`, context: "GameRolesTab, why a holder is below the floor" });
  };
  // `GET /api/roles` serves a holder by first name; the roster has the whole one, which is who the admin means.
  const holderName = (h: { userId: string; name?: string }) => players.find((p) => p.id === h.userId)?.name ?? h.name ?? t({ message: "This member", context: "GameRolesTab, name used when a member's name is unknown" });

  const closeFloor = (answer: boolean | HeldUntil) => {
    floor?.done(answer);
    setFloor(null);
  };

  /** Raise their stage to the floor, then send the same appointment again. */
  const promoteAndAppoint = async () => {
    if (!floor) return;
    const name = memberName(floor.userId);
    const target = stageName(floor.stageId);
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/players/${floor.userId}/stage`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        // The key is `stageId`, and it is always sent: an absent key CLEARS the grant.
        body: JSON.stringify({ stageId: floor.stageId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        // The stage route is admin-only; its bare "auth_required" is not a sentence anybody can act on.
        const why = res.status === 401 ? t({ message: "Only an admin can change a stage", context: "GameRolesTab, reason a stage change was refused" }) : unstop(refusal(d, t({ message: "The stage did not change", context: "GameRolesTab, reason a stage change failed" })));
        toast.error(t({ message: `${why}. Nobody was appointed.`, context: "GameRolesTab, toast when raising a stage failed" }));
        setBusy(false);
        return;
      }
      const sent = await send(floor.roleId, floor.userId, "add", floor.termEndsOn, floor.insteadOf);
      const day = sent.data?.endsOn ? civilDayWords(sent.data.endsOn, i18n.locale) : "";
      if (!sent.ok) {
        // Said whole, because the first half did happen and the admin has to know it.
        const refused = refusal(sent.data, t({ message: "it was refused", context: "GameRolesTab, reason an appointment was refused" }));
        toast.error(t({ message: `${name} is at ${target} now, but the appointment did not go through: ${refused}`, context: "GameRolesTab, toast when the stage rose but the appointment failed" }));
        load();
        closeFloor(heldIn(sent.data) ?? false);
      } else {
        toast.success(day
          ? t({ message: `${name} is at ${target} now, and appointed until ${day}`, context: "GameRolesTab, toast when the stage rose and the appointment went through, with its end" })
          : t({ message: `${name} is at ${target} now, and appointed`, context: "GameRolesTab, toast when the stage rose and the appointment went through" }));
        load();
        closeFloor(true);
      }
    } catch (e: any) {
      toast.error(e?.message || t({ message: "Change failed", context: "GameRolesTab, toast when a change threw" }));
    }
    setBusy(false);
  };

  const removingRole = removing ? roles.find((r) => r.id === removing.roleId) : null;
  const removingHolder = removing ? (removingRole?.holders ?? []).find((h: any) => h.userId === removing.userId) : null;
  const leftEmpty: string[] = removing
    ? ((holding?.leftEmptyByRemoval?.[removing.roleId]?.[removing.userId] ?? []) as string[]).map(
        (cap) => (holding?.powers ?? []).find((p: any) => p.capability === cap)?.title ?? cap,
      )
    : [];

  const floorRole = floor ? roles.find((r) => r.id === floor.roleId) : null;
  const floorPlayer = floor ? players.find((p) => p.id === floor.userId) : null;
  const ladder = config?.stages ?? [];
  const floorIdx = floor ? ladder.findIndex((s) => s.id === floor.stageId) : -1;
  const doorIdx = ladder.findIndex((s) => s.id === ADMISSION_RUNG);

  // ── The page: groups on the left, one group's page beside them ──────────────────────────────────────────────
  const w = usePowerGroupsWords();
  const [selected, setSelected] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [making, setMaking] = useState(false);
  const [makeName, setMakeName] = useState("");
  const [makePurpose, setMakePurpose] = useState("");
  const [makeRefused, setMakeRefused] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPurpose, setEditPurpose] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0);
  type Plan = { groupId: string | null; newGroup: { name: string; purpose: string } | null; seat: { userId: string; name: string } | null; add: string[]; remove: string[] };
  const [ask, setAsk] = useState<{ plan: Plan; question: string; lines: string[] } | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const searchId = useId();
  const nameId = useId();
  const purposeId = useId();

  const choices = useMemo(() => powerChoices((c) => mine === null || mine.has(c)), [mine]);
  const group = roles.find((r) => r.id === selected) ?? roles.find((r) => !r.isExample) ?? roles[0] ?? null;
  const person = personId ? players.find((p) => p.id === personId) ?? null : null;
  const label = (c: string) => CAPABILITY_LABELS[c as Capability] ?? c;

  const q = query.trim().toLowerCase();
  const peopleFound = q ? players.filter((p) => String(p.name ?? "").toLowerCase().includes(q)).slice(0, 6) : [];
  const groupsShown = q
    ? roles.filter((r) => String(r.name ?? "").toLowerCase().includes(q) || (r.capabilities ?? []).some((c: string) => label(c).toLowerCase().includes(q)))
    : roles;

  const heldLine = (holders: string[]) =>
    holders.length === 0 ? w.ask.heldNone : holders.length === 1 ? w.ask.heldOne(holders[0]) : w.ask.heldMany(holders.length, holders.join(", "));

  /** Build the one question for a change of powers, and open it. */
  const askFor = (plan: Plan) => {
    const g = plan.groupId ? roles.find((r) => r.id === plan.groupId) : null;
    const name = plan.newGroup?.name ?? g?.name ?? "";
    const holders = (g?.holders ?? []).map((h: any) => holderName(h));
    if (plan.seat && !holders.includes(plan.seat.name)) holders.push(plan.seat.name);
    const lines: string[] = [];
    if (plan.newGroup && plan.seat) lines.push(w.ask.made(name, plan.seat.name));
    for (const c of firstHomes(plan.add, plan.groupId ?? "", roles)) lines.push(w.ask.first(label(c)));
    lines.push(w.ask.record);
    const phrases = (keys: string[]) => joinPhrases(keys.map((c) => powerPhrase(label(c))), w.ask.and);
    const question = plan.add.length
      ? w.ask.give(name, phrases(plan.add), heldLine(holders))
      : w.ask.take(name, phrases(plan.remove), heldLine(holders));
    setRefused(null);
    setAsk({ plan, question, lines });
  };

  /** The yes: make the group, seat the person, then the powers, each through its own route; a refusal stops there. */
  const runAsk = async () => {
    if (!ask) return;
    const { plan } = ask;
    setBusy(true);
    setRefused(null);
    try {
      let groupId = plan.groupId;
      if (plan.newGroup) {
        const res = await fetch(`${API_BASE}/admin/roles`, {
          method: "POST",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify(plan.newGroup),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(refusal(d, w.ask.didNotSave));
        groupId = String(d?.role?.id ?? "");
      }
      if (!groupId) throw new Error(w.ask.didNotSave);
      if (plan.seat) {
        const sent = await send(groupId, plan.seat.userId, "add");
        if (!sent.ok) throw new Error(refusal(sent.data, w.ask.didNotSave));
      }
      const before: string[] = plan.newGroup ? [] : ((roles.find((r) => r.id === groupId)?.capabilities ?? []) as string[]);
      const after = Array.from(new Set([...before.filter((c) => !plan.remove.includes(c)), ...plan.add]));
      const put = (grantedEscalations: string[]) =>
        fetch(`${API_BASE}/admin/roles/${encodeURIComponent(groupId!)}/capabilities`, {
          method: "PUT",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify({ capabilities: after, grantedEscalations }),
        });
      // Each first home was named in the question just answered, so the yes confirms it by name.
      let res = await put(firstHomes(plan.add, groupId, roles));
      let d = await res.json().catch(() => ({}));
      if (res.status === 409 && d?.requiresConfirmation) {
        const named = ((d.escalations ?? []) as Array<{ capability: string }>).map((e) => e.capability).filter((c) => plan.add.includes(c));
        res = await put(named);
        d = await res.json().catch(() => ({}));
      }
      if (!res.ok) throw new Error(refusal(d, w.ask.didNotSave));
      toast.success(w.ask.done);
      setAsk(null);
      setChosen(new Set());
      setSelected(groupId);
      setVersion((v) => v + 1);
      await load();
    } catch (e: any) {
      setRefused(e?.message || w.ask.didNotSave);
      await load();
    }
    setBusy(false);
  };

  const makeGroup = async () => {
    setMakeRefused(null);
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/roles`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name: makeName, purpose: makePurpose }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(d, w.ask.didNotSave));
      toast.success(w.make.made(String(d?.role?.name ?? makeName)));
      setMaking(false);
      setMakeName("");
      setMakePurpose("");
      setPersonId(null);
      setSelected(String(d?.role?.id ?? ""));
      await load();
    } catch (e: any) {
      setMakeRefused(e?.message || w.ask.didNotSave);
    }
    setBusy(false);
  };

  const saveWords = async () => {
    if (!group) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/roles/${encodeURIComponent(group.id)}/words`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name: editName, purpose: editPurpose }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(d, w.ask.didNotSave));
      toast.success(w.about.saved);
      setEditing(false);
      await load();
    } catch (e: any) {
      toast.error(e?.message || w.ask.didNotSave);
    }
    setBusy(false);
  };

  const toggle = (c: string) =>
    setChosen((was) => {
      const next = new Set(was);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  const open = (id: string) => {
    setSelected(id);
    setPersonId(null);
    setMaking(false);
    setEditing(false);
    setChosen(new Set());
  };

  /** What one holder can do through every group they hold, each power with the groups it comes through. */
  const canDo = (userId: string): Array<{ capability: string; via: string[] }> => {
    const via = new Map<string, string[]>();
    for (const r of roles) {
      if (!(r.holders ?? []).some((h: any) => h.userId === userId)) continue;
      for (const c of (r.capabilities ?? []) as string[]) via.set(c, [...(via.get(c) ?? []), String(r.name)]);
    }
    return Array.from(via, ([capability, groups]) => ({ capability, via: groups }));
  };

  const giveFromPerson = (target: GiveTarget, caps: string[]) => {
    if (!person) return;
    if (target.kind === "group") askFor({ groupId: target.groupId, newGroup: null, seat: null, add: caps, remove: [] });
    else askFor({ groupId: null, newGroup: { name: target.name, purpose: target.purpose }, seat: { userId: person.id, name: String(person.name) }, add: caps, remove: [] });
  };

  const isSeat = group?.id === "steward";
  const carried = new Set<string>((group?.capabilities ?? []) as string[]);

  return (
    <div className="pg-page" data-pg-page="">
      <header className="pg-head">
        <p className={EYEBROW}>{w.eyebrow}</p>
        <h2 className={H2}>{w.heading}</h2>
        <p className={LEDE}>{w.lede}</p>
      </header>
      {loading && roles.length === 0 ? <p className={HINT}>{w.loading}</p> : null}
      <div className="pg-layout">
        <nav className="pg-rail" aria-label={w.groups}>
          <label htmlFor={searchId} className={LABEL}>{w.find}</label>
          <MicInput id={searchId} type="search" className={FIELD} value={query} placeholder={w.findHint} onChange={(e) => setQuery(e.target.value)} data-pg-search="" />
          {peopleFound.length > 0 ? (
            <section aria-label={w.people} className="pg-rail-block">
              <h3 className="pg-family-title">{w.people}</h3>
              {peopleFound.map((p) => (
                <button key={p.id} type="button" className={`pg-rail-item ${personId === p.id ? "pg-on" : ""}`} onClick={() => { setPersonId(p.id); setMaking(false); }} data-pg-person-hit={p.id}>
                  <span className="pg-choice-name">{p.name}</span>
                </button>
              ))}
            </section>
          ) : null}
          <section aria-label={w.groups} className="pg-rail-block">
            <h3 className="pg-family-title">{w.groups}</h3>
            {q && groupsShown.length === 0 && peopleFound.length === 0 ? <p className={HINT}>{w.none}</p> : null}
            {groupsShown.map((r) => (
              <button key={r.id} type="button" className={`pg-rail-item ${!personId && !making && group?.id === r.id ? "pg-on" : ""}`} onClick={() => open(r.id)} data-pg-group={r.id}>
                <span className="pg-choice-name">{r.name}</span>
                <span className={HINT}>{r.id === "steward" ? w.seatLine : r.isExample ? w.exampleLine : w.groupLine((r.capabilities ?? []).length, (r.holders ?? []).length)}</span>
              </button>
            ))}
          </section>
          <button type="button" className={BTN_PRIMARY} onClick={() => { setMaking(true); setPersonId(null); }} data-pg-new="">{w.newGroup}</button>
        </nav>

        <main className="pg-main">
          {making ? (
            <section className={CARD} aria-label={w.make.heading} data-pg-make="">
              <h3 className={H2}>{w.make.heading}</h3>
              <label htmlFor={nameId} className={LABEL}>{w.make.name}</label>
              <MicInput id={nameId} className={FIELD} value={makeName} onChange={(e) => setMakeName(e.target.value)} />
              <label htmlFor={purposeId} className={LABEL}>{w.make.purpose}</label>
              <GrowingTextField id={purposeId} className={FIELD} rows={3} value={makePurpose} onChange={(e) => setMakePurpose(e.target.value)} />
              <p className={HINT}>{w.make.purposeHint}</p>
              <p className={HINT}>{w.make.starts}</p>
              {makeRefused ? <p role="alert" className="pg-ask-refused">{makeRefused}</p> : null}
              <div className="pg-row-wrap">
                <button type="button" className={BTN_SECONDARY} onClick={() => setMaking(false)}>{w.make.cancel}</button>
                <button type="button" className={BTN_PRIMARY} disabled={busy || makeName.trim().length < 2 || makePurpose.trim().length < 10} onClick={() => void makeGroup()} data-pg-make-yes="">{w.make.yes}</button>
              </div>
            </section>
          ) : person ? (
            <PersonPowers
              person={{ id: String(person.id), name: String(person.name) }}
              groups={roles.map((r) => ({ id: r.id, name: r.name, capabilities: r.capabilities ?? [], holders: r.holders ?? [] }))}
              choices={choices}
              password={password}
              words={w}
              version={version}
              onGive={giveFromPerson}
              onOpenGroup={open}
            />
          ) : group ? (
            <>
              <section className={CARD} aria-label={group.name} data-pg-about={group.id}>
                {editing ? (
                  <>
                    <label htmlFor={nameId} className={LABEL}>{w.make.name}</label>
                    <MicInput id={nameId} className={FIELD} value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <label htmlFor={purposeId} className={LABEL}>{w.make.purpose}</label>
                    <GrowingTextField id={purposeId} className={FIELD} rows={3} value={editPurpose} onChange={(e) => setEditPurpose(e.target.value)} />
                    <div className="pg-row-wrap">
                      <button type="button" className={BTN_SECONDARY} onClick={() => setEditing(false)}>{w.make.cancel}</button>
                      <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void saveWords()}>{w.about.save}</button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className={H2}>{group.name}</h3>
                    {group.description ? <p className={LEDE}>{group.description}</p> : null}
                    <div className="pg-row-wrap">
                      {group.minStage ? <span className={CHIP_SOFT}>{w.about.floor(stageName(group.minStage))}</span> : null}
                      {!isSeat && !group.isExample ? (
                        <button type="button" className={BTN_SECONDARY} onClick={() => { setEditName(group.name); setEditPurpose(group.description ?? ""); setEditing(true); }}>{w.about.edit}</button>
                      ) : null}
                    </div>
                    {isSeat ? <p className={HINT}>{w.about.seatOnly}</p> : null}
                  </>
                )}
                <label className="pg-radio">
                  <input type="checkbox" className={TICK} checked={!!group.grantsAdmin} disabled={!!group.isExample} onChange={(e) => void setAdminAccess(group.id, group.name, e.target.checked)} />
                  <span className={HINT}>{w.about.adminAccess}</span>
                </label>
              </section>

              <div className="pg-columns">
                <section className={CARD} aria-label={w.powers.heading} data-pg-powers={group.id}>
                  <h3 className="pg-section-title">{w.powers.heading}</h3>
                  {carried.size === 0 ? <p className={HINT}>{w.powers.empty}</p> : null}
                  <ul className="pg-list">
                    {Array.from(carried).map((c) => (
                      <li key={c} className={`pg-held ${QUIET}`} data-pg-held={c}>
                        <span className="pg-choice-name">{label(c)}</span>
                        {!isSeat ? (
                          <button type="button" className={BTN_SECONDARY} onClick={() => askFor({ groupId: group.id, newGroup: null, seat: null, add: [], remove: [c] })}>{w.powers.take(label(c))}</button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {!isSeat && !group.isExample ? (
                    <>
                      <PowerPicker choices={choices} carried={carried} chosen={chosen} onToggle={toggle} words={w} />
                      {chosen.size > 0 ? (
                        <div className="pg-row-wrap pg-sticky" data-pg-chosen="">
                          {/* What is ticked stays in sight when the search moves on to another word. */}
                          {Array.from(chosen).map((c) => (
                            <span key={c} className={CHIP_SOFT}>{powerPhrase(label(c))}</span>
                          ))}
                          <button type="button" className={BTN_SECONDARY} onClick={() => setChosen(new Set())}>{w.powers.clear}</button>
                          <button type="button" className={BTN_PRIMARY} onClick={() => askFor({ groupId: group.id, newGroup: null, seat: null, add: Array.from(chosen), remove: [] })} data-pg-review="">{w.powers.review}</button>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </section>

                <section className={CARD} aria-label={w.holders.heading} data-pg-holders={group.id}>
                  <h3 className="pg-section-title">{w.holders.heading}</h3>
                  {(group.holders ?? []).length === 0 ? <p className={HINT}>{w.holders.empty}</p> : null}
                  <div className="pg-row-wrap">
                    {(group.holders ?? []).map((h: any) => {
                      const below = belowFloorOf(group.id, h.userId);
                      return (
                        <span key={h.userId} className={`pg-holder ${below ? "pg-below" : ""}`} data-below-floor={below ? group.id : undefined} title={below ? belowFloorLine(below) : undefined}>
                          <button type="button" className="pg-holder-name" onClick={() => setPersonId(h.userId)}>{holderName(h)}</button>
                          {below ? <span className="pg-below-word">{w.holders.belowFloor}</span> : null}
                          <button type="button" className="pg-holder-x" aria-label={t({ message: `Remove ${holderName(h)} from ${group.name}`, context: "GameRolesTab, aria-label of the remove button on a holder" })} onClick={() => setRemoving({ roleId: group.id, userId: h.userId })}>
                            <span aria-hidden="true">×</span>
                          </button>
                        </span>
                      );
                    })}
                  </div>
                  <AppointToRole key={group.id} role={group} players={players} onAppoint={(userId, termEndsOn, insteadOf) => change(group.id, userId, "add", termEndsOn, insteadOf)} />

                  {/* No holders, nothing anyone can do through this group: the heading stays away with its empty list. */}
                  {(group.holders ?? []).length > 0 ? (
                    <>
                      <h3 className="pg-section-title">{w.can.heading}</h3>
                      <ul className="pg-list" data-pg-can="">
                        {(group.holders ?? []).map((h: any) => (
                          <li key={h.userId} className={QUIET}>
                            <span className="pg-choice-name">{holderName(h)}</span>
                            <ul className="pg-sublist">
                              {canDo(h.userId).map((x) => (
                                <li key={x.capability} className={HINT}>{label(x.capability)} · {w.can.through(x.via.join(", "))}</li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </section>
              </div>
            </>
          ) : null}
        </main>
      </div>

      {ask ? <AskOnce question={ask.question} lines={ask.lines} yes={w.ask.yes} no={w.ask.no} busy={busy} refused={refused} onYes={() => void runAsk()} onNo={() => setAsk(null)} /> : null}

      <RemoveHolderDialog
        open={!!removing}
        memberName={removingHolder ? holderName(removingHolder) : memberName(removing?.userId ?? "")}
        groupName={removingRole?.name ?? "this group"}
        powers={((removingRole?.capabilities ?? []) as string[]).map(
          (c) => (CAPABILITY_CONSEQUENCE as Record<string, string | undefined>)[c] ?? c,
        )}
        isSelf={!!removing && !!user?.id && String(user.id) === String(removing.userId)}
        leftEmpty={leftEmpty}
        busy={busy}
        onKeep={() => setRemoving(null)}
        onRemove={() => void confirmRemoval()}
      />

      <BelowFloorDialog
        open={!!floor}
        memberName={floorPlayer?.name ?? t({ message: "This member", context: "GameRolesTab, name used when a member's name is unknown" })}
        groupName={floorRole?.name ?? t({ message: "This group", context: "GameRolesTab, name used when a group's name is unknown" })}
        stage={floorIdx >= 0 ? ladder[floorIdx] : null}
        stageName={floor ? stageName(floor.stageId) : ""}
        currentStageName={floorPlayer?.stageComputed ? stageName(floorPlayer.stageComputed) : ""}
        admits={floorIdx >= 0 && doorIdx >= 0 && floorIdx >= doorIdx}
        busy={busy}
        onPromote={() => void promoteAndAppoint()}
        onClose={() => closeFloor(false)}
      />
    </div>
  );
}
