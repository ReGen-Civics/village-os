/**
 * WHAT AN AGENT DID, WORDED FOR THE READER (the Macaw Nest's list of acts). The server sends each act's parts
 * (shared/agentActWords.ts `agentActParts`) beside its English line; this words them through the catalog, and names
 * each scope by what it lets a token do (YourAgentPanel's SCOPE_WORDS), never by its id. An act with no parts, or a
 * tool or scope it has no words for, falls back to what the server wrote: nothing is hidden or invented.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it (a type-only import
// is erased, and a production build then shipped these words uncompiled and printed their placeholders raw).
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { AgentActParts } from "@shared/agentActWords";
import { SCOPE_WORDS } from "@/components/YourAgentPanel";

/** Each connector tool by what it does, keyed by its id, in the words a member uses (a role, never a seat). */
export const TOOL_WORDS: Record<string, MessageDescriptor> = {
  accept_proposals: msg({ message: "accept proposals", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  add_agenda_item: msg({ message: "add agenda item", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  admin_read: msg({ message: "read an admin path", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  admin_request: msg({ message: "admin request", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  answer_consent_ask: msg({ message: "answer consent ask", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  discard_my_proposals: msg({ message: "discard my proposals", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  draft_agenda_item: msg({ message: "draft agenda item", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  draft_letter: msg({ message: "draft letter", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  get_my_moon: msg({ message: "read my moon", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  get_my_seats: msg({ message: "read my roles", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  get_review_queue: msg({ message: "read the review queue", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  get_roles: msg({ message: "read the roles", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  get_season: msg({ message: "read the season", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  get_seat_signals: msg({ message: "read the role signals", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  hand_task_to_role: msg({ message: "hand task to role", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  import_moon_pack: msg({ message: "import moon pack", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  link_sera_person: msg({ message: "link sera person", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  list_my_consent_asks: msg({ message: "list my consent asks", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  mark_my_task: msg({ message: "mark my task", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  my_conversations: msg({ message: "my conversations", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  my_onboarding_path: msg({ message: "my onboarding path", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  propose_changes: msg({ message: "propose changes", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  propose_listing: msg({ message: "propose listing", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  propose_map_publish: msg({ message: "propose map publish", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  propose_page_copy: msg({ message: "propose page copy", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  propose_role_change: msg({ message: "propose role change", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  propose_seating: msg({ message: "propose seating", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  propose_setting: msg({ message: "propose setting", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  read_consent_proposal: msg({ message: "read consent proposal", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  read_proposal_lessons: msg({ message: "read proposal lessons", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  read_proposal_queue: msg({ message: "read proposal queue", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  read_seat_terms: msg({ message: "read a role's terms", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  set_board_access: msg({ message: "set board access", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  set_moon_goals: msg({ message: "set moon goals", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  suggest_moon_item: msg({ message: "suggest moon item", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  suggest_task: msg({ message: "suggest task", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  undo_sera_action: msg({ message: "undo sera action", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  update_moon_item: msg({ message: "update moon item", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
  withdraw_agenda_item: msg({ message: "withdraw agenda item", context: "the Macaw Nest: a connector tool by what it does, in an agent's act" }),
};

const OUTCOME_WORDS: Record<string, MessageDescriptor> = {
  written: msg({ message: "done", context: "the Macaw Nest: how an agent's act ended" }),
  asked: msg({ message: "it asked for your yes first", context: "the Macaw Nest: how an agent's act ended" }),
  refused: msg({ message: "it was not done", context: "the Macaw Nest: how an agent's act ended" }),
  read: msg({ message: "it was read", context: "the Macaw Nest: how an agent's act ended" }),
  "read (open)": msg({ message: "read (open)", context: "the Macaw Nest: how an agent's act ended" }),
};

/** One act in the reader's words, or null to show the server's own line. */
export function actWords(i18n: I18n = appI18n, parts: AgentActParts | null | undefined = null): string | null {
  if (!parts) return null;
  const scopes = (ids: string[]) => ids.map((s) => (SCOPE_WORDS[s] ? i18n._(SCOPE_WORDS[s]) : s)).join("; ");
  switch (parts.form) {
    case "tool": {
      const tool = TOOL_WORDS[parts.tool] ? i18n._(TOOL_WORDS[parts.tool]) : parts.tool.replace(/_/g, " ");
      const outcome = OUTCOME_WORDS[parts.outcome] ? i18n._(OUTCOME_WORDS[parts.outcome]) : parts.outcome;
      return i18n._(msg({ message: `Through the connector: ${tool}, ${outcome}.`, context: "the Macaw Nest: an agent used a connector tool" }));
    }
    case "minted": {
      const may = scopes(parts.scopes);
      const until = untilWords(i18n, parts.until);
      const prefix = parts.prefix;
      return i18n._(msg({ message: `Made a token (${prefix}) that may: ${may}. It lasts until ${until}.`, context: "the Macaw Nest: the member made a token" }));
    }
    case "revoked":
      return i18n._(msg({ message: "Ended a token.", context: "the Macaw Nest: the member ended a token" }));
    case "allowed": {
      const may = scopes(parts.scopes);
      const connector = parts.connector;
      return i18n._(msg({ message: `Allowed the connector "${connector}" to: ${may}.`, context: "the Macaw Nest: the member allowed a connector" }));
    }
    case "key-set": {
      const provider = parts.provider;
      return i18n._(msg({ message: `Saved your own assistant key (${provider}).`, context: "the Macaw Nest: the member saved their own key" }));
    }
    case "key-removed":
      return i18n._(msg({ message: "Removed your own assistant key.", context: "the Macaw Nest: the member removed their own key" }));
    default:
      return null;
  }
}

/** "8 March 2027" in the reader's language, from the civil day the server wrote. */
function untilWords(i18n: I18n, day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(i18n.locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
