/**
 * THE OUTSIDE SERVICE'S SIDE OF COMPANIONS, AS A TYPED SEAM AND NOTHING MORE
 * (the companions contract, section 4; emailed 2026-10-30, not yet answered).
 *
 * Three things cross when the outside side exists, and each one has a type
 * here and no network call anywhere:
 *
 *   1. The poll: `list_records` serves a `companion_item` record kind. The
 *      village pulls, the service never pushes.
 *   2. The return path: `upsert_companion_outcome` tells the service what the
 *      member decided. No amounts, no member ids.
 *   3. The chat: `companion_chat` answers a role companion's chat. Until it
 *      exists, a companion set to the outside engine chats through the village
 *      guide, and the page says so.
 *
 * `NOT_CONNECTED` is the link a village without the Saberra module gets. `seraLink`
 * is the real one, over the same MCP client the member task bridge uses. The
 * records land through `landItem`, the same door the village guide uses, after
 * `recordToLandInput` has applied the refusals below (the poll is
 * `companionSeraBridge.ts`). Neither link ever throws into its caller: an
 * unreadable or refused reply is an empty list, `{ ok: false }` or null.
 *
 * Refused whole, never stored (section 4.1): no source, a fractional amount,
 * an unknown kind, and an email address or phone number in any field except
 * one. `to_outside` carries a vendor's address on an email (Rye, 2026-10-31,
 * ruling 15: "don't refuse vendor emails"), and is refused there too when the
 * address is a member's of this village: a member's own address never crosses.
 */
import { carriesContact, isDraftKind, MEMBER_ADDRESS, outsideAddressesOf, refusalFor, type DraftKind } from "../../shared/companionItems";

/** One email address and nothing else. */
const ONE_ADDRESS = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
import type { LandInput } from "./companions";
import { callToolJson, openSession, type ClientOptions } from "./saberraClient";
import { refusalWords } from "./refuse";

/** One `companion_item` record as the service would serve it. Flat, because its store cannot nest. */
export interface SeraCompanionItemRecord {
  id: string;
  updated_at: string;
  status: "Open" | "Withdrawn" | "Superseded";
  supersedes?: string | null;
  item_type: "Question" | "Draft";
  scope: "Role" | "Project" | "Quest";
  scope_ref: string;
  draft_kind?: string | null;
  title: string;
  body?: string | null;
  amount?: number | null;
  currency_or_token?: string | null;
  to_role_ref?: string | null;
  to_outside?: string | null;
  subject?: string | null;
  draft_text?: string | null;
  event_ref?: string | null;
  project_ref?: string | null;
  budget_note?: string | null;
  blocking?: boolean | null;
  due_on?: string | null;
  source_quote?: string | null;
  source_ref?: string | null;
  source_occurred_at?: string | null;
  confidence?: string | null;
  sera_task_id?: string | null;
  /** The Hub card's External Ref for `scope_ref` / `to_role_ref`: this village's own role id, when set there. */
  scope_external_ref?: string | null;
  to_role_external_ref?: string | null;
}

export type SeraOutcome = "answered" | "confirmed" | "edited_then_confirmed" | "declined" | "expired";

/** What the village sends back. No amounts and no member ids, by construction of this type. */
export interface SeraOutcomeUpsert {
  companion_item_id: string;
  outcome: SeraOutcome;
  /** The member's own words, for `answered` only, 1000 characters at most. */
  answer?: string;
  edited_fields?: string[];
  /** What the village made, for example `wallet_transfer`. */
  outcome_kind?: string;
}

export interface SeraChatRequest {
  scope: "Role" | "Project" | "Quest";
  scope_ref: string;
  message: string;
  /** A short recent history, nothing that names the member. */
  history: { speaker: "member" | "companion"; text: string }[];
}

export interface SeraChatReply {
  reply_text: string;
  /** Items made in the chat also arrive through the poll, with the same checks. */
  proposed_items: SeraCompanionItemRecord[];
}

/** The outside side, as the village would call it. */
export interface SeraCompanionLink {
  readonly connected: boolean;
  listItems(since: string | null): Promise<SeraCompanionItemRecord[]>;
  upsertOutcome(outcome: SeraOutcomeUpsert): Promise<{ ok: boolean }>;
  chat(req: SeraChatRequest): Promise<SeraChatReply | null>;
  /**
   * Each role's companion name as the service keeps it on the role card (its
   * Agent Name), with the card's page id and External Ref. Optional: a link
   * without it simply never names a companion.
   */
  roleIdentities?(): Promise<SeraRoleIdentity[]>;
}

/** One role card's companion identity, as the service reads it. */
export interface SeraRoleIdentity {
  id: string;
  externalRef: string | null;
  agentName: string | null;
}

/** The only link there is today. It makes no call and changes nothing. */
export const NOT_CONNECTED: SeraCompanionLink = {
  connected: false,
  async listItems() {
    return [];
  },
  async upsertOutcome() {
    return { ok: false };
  },
  async chat() {
    return null;
  },
};

/** Tool names, as the contract spells them. */
export const SERA_TOOLS = { poll: "list_records", outcome: "upsert_companion_outcome", chat: "companion_chat" } as const;

const PAGE_SIZE = 100;
/** A poll never reads more than this many pages in one run, so a bug on the far side cannot loop it. */
const MAX_POLL_PAGES = 20;

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * The real link, over one MCP client. A session opens on first use and is kept
 * for this link's life. Every method answers the "nothing" value on any
 * failure, so the caller never has to tell "the service is down" from "the
 * service had nothing": the next poll simply tries again.
 */
export function seraLink(client: ClientOptions): SeraCompanionLink {
  let session: Promise<string | null> | null = null;
  const sessionId = () => (session ??= openSession(client).catch(() => null));
  const call = async (tool: string, args: Record<string, unknown>): Promise<unknown | undefined> => {
    try {
      const id = await sessionId();
      if (!id) return undefined;
      const r = await callToolJson(client, id, tool, args);
      return r.ok ? r.value : undefined;
    } catch {
      return undefined;
    }
  };
  return {
    connected: true,
    async listItems(since) {
      const out: SeraCompanionItemRecord[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < MAX_POLL_PAGES; page += 1) {
        const v = await call(SERA_TOOLS.poll, {
          entity: "companion_item",
          page_size: PAGE_SIZE,
          ...(since ? { since } : {}),
          ...(cursor ? { cursor } : {}),
        });
        if (!isRecord(v) || !Array.isArray(v.records)) return out;
        for (const r of v.records) if (isRecord(r) && typeof r.id === "string") out.push(r as unknown as SeraCompanionItemRecord);
        const next: unknown = v.next_cursor;
        if (typeof next !== "string" || !next) return out;
        cursor = next;
      }
      return out;
    },
    async upsertOutcome(outcome) {
      const v = await call(SERA_TOOLS.outcome, { ...outcome });
      return { ok: isRecord(v) && v.ok === true };
    },
    async chat(req) {
      const v = await call(SERA_TOOLS.chat, {
        scope: req.scope,
        scope_ref: req.scope_ref,
        message: req.message.slice(0, 1000),
        history: req.history.slice(-10),
      });
      if (!isRecord(v) || typeof v.reply_text !== "string" || !v.reply_text.trim()) return null;
      return { reply_text: v.reply_text, proposed_items: [] };
    },
    async roleIdentities() {
      const out: SeraRoleIdentity[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 5; page += 1) {
        const v = await call(SERA_TOOLS.poll, { entity: "role", page_size: PAGE_SIZE, ...(cursor ? { cursor } : {}) });
        if (!isRecord(v) || !Array.isArray(v.records)) return out;
        for (const r of v.records) {
          if (!isRecord(r) || typeof r.id !== "string") continue;
          const text = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
          out.push({ id: r.id, externalRef: text(r["External Ref"]), agentName: text(r["Agent Name"]) });
        }
        const next: unknown = v.next_cursor;
        if (typeof next !== "string" || !next) return out;
        cursor = next;
      }
      return out;
    },
  };
}

const KIND_MAP: Record<string, DraftKind> = {
  token_payment: "token_payment",
  cash_payment: "cash_payment",
  budget_spend: "budget_spend",
  purchase: "purchase",
  email: "email",
  message: "message",
  rsvp: "rsvp",
  quest: "quest",
  gratitude_note: "gratitude_note",
  ask: "ask",
};

export type MappedRecord = { ok: true; input: LandInput } | { ok: false; error: string };

/**
 * One record, checked and shaped for `landItem`. `roleId` turns the service's
 * role page id into this village's role id, or null when the village does not
 * know it.
 */
export function recordToLandInput(
  rec: SeraCompanionItemRecord,
  roleId: (pageId: string) => string | null,
  /** Every member's address, lower-cased (the sync reads them once per batch). */
  memberAddresses: ReadonlySet<string> = new Set(),
): MappedRecord {
  if (!rec || typeof rec !== "object" || typeof rec.id !== "string" || !rec.id) return { ok: false, ...refusalWords("companion.recordNeedsStableId", "A record needs a stable id.") };
  if (!rec.source_quote || !rec.source_ref) return { ok: false, ...refusalWords("companion.recordNoSourceRefusedWhole", "A record with no source is refused whole.") };
  if (rec.amount !== undefined && rec.amount !== null && (!Number.isFinite(rec.amount) || !Number.isInteger(rec.amount))) {
    return { ok: false, ...refusalWords("companion.fractionalAmountRefusedWhole", "A fractional amount is refused whole.") };
  }
  const words = [rec.title, rec.body, rec.draft_text, rec.subject, rec.source_quote, rec.budget_note, rec.confidence];
  if (carriesContact(words)) return { ok: false, ...refusalWords("companion.recordCarryingEmailAddressPhone", "A record carrying an email address or a phone number is refused whole.") };
  const outside = typeof rec.to_outside === "string" && rec.to_outside.trim() ? rec.to_outside.trim() : null;
  if (outside) {
    if (rec.draft_kind !== "email" && rec.draft_kind !== "purchase") return { ok: false, ...refusalWords("companion.outsideEmailPurchaseRecordNeither", "to_outside is for an email or a purchase, and this record is neither.") };
    if (rec.draft_kind === "email" && !ONE_ADDRESS.test(outside)) return { ok: false, ...refusalWords("companion.outsideEmailHoldsOneAddress", "to_outside on an email holds one address, the vendor's.") };
    if (outsideAddressesOf({ toOutside: outside }).some((a) => memberAddresses.has(a))) return { ok: false, ...refusalWords("companion.addressBelongsMemberVillageMembers", MEMBER_ADDRESS) };
  }
  const type = rec.item_type === "Question" ? "question" : rec.item_type === "Draft" ? "draft" : null;
  if (!type) return { ok: false, ...refusalWords("companion.itemTypeMustQuestionDraft", "item_type must be Question or Draft.") };

  let kind: DraftKind | null = null;
  let payload: Record<string, unknown> | null = null;
  if (type === "draft") {
    const k = KIND_MAP[String(rec.draft_kind ?? "")];
    if (!k || !isDraftKind(k)) return { ok: false, ...refusalWords("companion.unknownKindRefusedWhole", "An unknown kind is refused whole.") };
    const refused = refusalFor(k);
    if (refused) return { ok: false, error: refused };
    kind = k;
    const toRole = rec.to_role_ref ? roleId(rec.to_role_ref) : null;
    if (rec.to_role_ref && !toRole) return { ok: false, ...refusalWords("companion.recordNamesRoleVillageDoes", "The record names a role this village does not know.") };
    switch (k) {
      case "token_payment":
        payload = { tokenType: rec.currency_or_token ?? "", amountMinor: rec.amount ?? 0, toRoleId: toRole };
        break;
      case "gratitude_note":
        payload = { amount: rec.amount ?? 0, message: rec.draft_text ?? "", toRoleId: toRole };
        break;
      case "message":
        payload = { body: rec.draft_text ?? "", toRoleId: toRole };
        break;
      case "rsvp":
        payload = { eventId: rec.event_ref ?? "", status: "going" };
        break;
      case "quest":
        payload = { title: rec.title, description: rec.body ?? null };
        break;
      case "email":
        payload = { subject: rec.subject ?? "", text: rec.draft_text ?? "", ...(outside ? { toOutside: outside } : {}) };
        break;
      case "budget_spend":
        // The service names a project, and a budget is this village's own record. Until the
        // contract's question 6 is answered there is no mapping, so the draft cannot land.
        return { ok: false, ...refusalWords("companion.budgetSpendOutsideServiceNeeds", "A budget spend from the outside service needs a project-to-budget mapping this village does not have yet.") };
    }
  }

  return {
    ok: true,
    input: {
      type,
      kind,
      title: rec.title,
      body: rec.body ?? null,
      payload,
      quote: rec.source_quote,
      sourceRef: `sera:${rec.source_ref}`,
      sourceOccurredAt: rec.source_occurred_at ? new Date(rec.source_occurred_at) : null,
      origin: "sera",
      externalRef: rec.id,
      blocking: Boolean(rec.blocking),
      dueOn: rec.due_on ?? null,
    },
  };
}

/** The outcome the service hears for a decided item. */
export function outcomeFor(status: string, editedFields: readonly string[] | null, answer: string | null, outcomeKind: string | null): Omit<SeraOutcomeUpsert, "companion_item_id"> | null {
  switch (status) {
    case "answered":
      return { outcome: "answered", ...(answer ? { answer: answer.slice(0, 1000) } : {}) };
    case "confirmed":
      return editedFields && editedFields.length
        ? { outcome: "edited_then_confirmed", edited_fields: [...editedFields], ...(outcomeKind ? { outcome_kind: outcomeKind } : {}) }
        : { outcome: "confirmed", ...(outcomeKind ? { outcome_kind: outcomeKind } : {}) };
    case "declined":
      return { outcome: "declined" };
    case "expired":
      return { outcome: "expired" };
    default:
      return null;
  }
}
