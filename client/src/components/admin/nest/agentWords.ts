/**
 * THE AGENTS SECTION'S WORDS (design/AGENTS.md 2.3 to 2.6), each line in both forms side by side: warm and plain, and
 * brief and quiet. The person's own speaking dial picks (garden/speaking.tsx `useGuideSpeaking`). Every form is its own
 * message with its own translation. Written to the voice sheet's kinds (lanes/VOICE.md).
 *
 * The facts a line names (a name, a count, a date) are handed in; nothing here reads anything.
 */
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useGuideSpeaking } from "@/components/admin/garden";
import type { RecordKind } from "./record";

export function useAgentWords() {
  const { t, i18n } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);
  const when = (iso: string | null | undefined): string => {
    const d = iso ? new Date(iso) : null;
    if (!d || Number.isNaN(d.getTime())) return t({ message: "At a time not recorded", context: "Agents section, a date the record does not hold" });
    return new Intl.DateTimeFormat(i18n.locale || "en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
  };
  const day = (iso: string | null | undefined): string => {
    const d = iso ? new Date(iso) : null;
    if (!d || Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat(i18n.locale || "en", { day: "numeric", month: "short", year: "numeric" }).format(d);
  };

  const kinds: Record<RecordKind, string> = {
    read: t({ message: "Read", context: "Agents section, the kind of an agent act" }),
    pressed: t({ message: "Pressed", context: "Agents section, the kind of an agent act: it wrote something" }),
    asked: t({ message: "Asked a person", context: "Agents section, the kind of an agent act: it asked before writing" }),
    refused: t({ message: "Refused", context: "Agents section, the kind of an agent act: a guard stopped it" }),
    undone: t({ message: "Undone", context: "Agents section, the kind of an agent act: a person put it back" }),
    approved: t({ message: "Approved write", context: "Agents section, the kind of an agent act: a write the agent says a person approved" }),
  };

  const sera: Record<string, string> = {
    link_sera_person: t({ message: "linked a member to their Sera person", context: "Agents section, what Sera's agent did" }),
    suggest_task: t({ message: "suggested a task", context: "Agents section, what Sera's agent did" }),
    set_board_access: t({ message: "switched a member's task board", context: "Agents section, what Sera's agent did" }),
    draft_agenda_item: t({ message: "drafted an agenda item", context: "Agents section, what Sera's agent did" }),
    suggest_moon_item: t({ message: "suggested a moon item", context: "Agents section, what Sera's agent did" }),
    undo_sera_action: t({ message: "put back one of Sera's acts", context: "Agents section, what Sera's agent did" }),
  };

  return {
    quiet,
    when,
    day,
    kinds,
    // ── shared states ──
    loading: say(t({ message: "Reading what agents did.", context: "Agents section, loading" }), t({ message: "Reading.", context: "Agents section, loading, brief" })),
    refused: say(
      t({ message: "Opens to admins. Ask a founder to open it for you.", context: "Agents section, a read refused to this account" }),
      t({ message: "Admins only.", context: "Agents section, a read refused to this account, brief" }),
    ),
    failed: (what: string) =>
      say(
        t({ message: `${what} didn't load. Reload to try again.`, context: "Agents section, a read failed" }),
        t({ message: `${what} didn't load. Retry.`, context: "Agents section, a read failed, brief" }),
      ),
    reload: t({ message: "Read it again", context: "Agents section, a button after a failed read" }),
    // A fact the page could not read is said as not known (QA P9-8, P9-9), never as a fact about an agent's power.
    adminUnknown: t({ message: "Whether the account is an admin is not known: the list of accounts didn't load.", context: "Agents section, the players read failed, so an agent's power is not known" }),
    markUnread: t({ message: "Who marked it is not known: the admin record didn't load.", context: "Agents section, the audit read failed, so who marked the account is not known" }),
    approvalsFailed: t({ message: "The approved writes didn't load, so who directed each act is not shown here.", context: "Agents section, the approved writes read failed" }),
    accountsFailed: t({ message: "The list of agent accounts didn't load, so which acts were an agent's is not shown here.", context: "Agents section, the agent accounts read failed on the record" }),
    readAt: (what: string, at: number) =>
      t({ message: `${what}, read at ${new Intl.DateTimeFormat(i18n.locale || "en", { hour: "2-digit", minute: "2-digit" }).format(new Date(at))}.`, context: "Agents section, which read a figure came from and when" }),
    fromRecord: t({ message: "From the agent record", context: "Agents section, the read a count came from" }),
    fromList: t({ message: "From this village's agents' list", context: "Agents section, the read a count came from" }),
    notOnRoster: t({ message: "An account not on the roster", context: "Agents section, an actor the players list does not name" }),

    // ── What agents did ──
    didTitle: t({ message: "What agents did", context: "Agents section, the record's heading" }),
    didLede: say(
      t({ message: "What agents did through the connector's admin and Sera tools, newest first: which agent, for whom, and what a guard stopped. Changes an agent proposes are not listed here; they wait in the Hall.", context: "Agents section, the record's lede" }),
      t({ message: "What agents did.", context: "Agents section, the record's lede, brief" }),
    ),
    didEmpty: say(t({ message: "No agent has used the admin or Sera tools yet.", context: "Agents section, the record is empty" }), t({ message: "No agent acts.", context: "Agents section, the record is empty, brief" })),
    didNone: say(
      t({ message: "No act matches these filters among the acts read.", context: "Agents section, filters find nothing" }),
      t({ message: "None match.", context: "Agents section, filters find nothing, brief" }),
    ),
    didCount: (n: number, total: number) =>
      say(
        t({ message: `${n} of the ${total} newest agent acts.`, context: "Agents section, the record's count line" }),
        t({ message: `${n} of ${total}.`, context: "Agents section, the record's count line, brief" }),
      ),
    gapWords: t({
      message:
        "Not recorded for any act: the words of the instruction, who told the agent, and why it was refused. No agent account names the person it answers to yet. Who approved a write is recorded only for an approved write, as the agent typed it.",
      context: "Agents section, what the record does not hold, said once above the list",
    }),
    gapLimit: (limit: number) =>
      t({ message: `This reads the ${limit} newest agent acts, the most the record's read gives. Filters by place and by time wait for a deeper read.`, context: "Agents section, the limit of the read" }),
    approvalsRefused: t({
      message: "Approved writes open only to a person's admin account, so they are not listed here for this account.",
      context: "Agents section, the approvals read refused to an agent account",
    }),
    asAgent: (name: string) => t({ message: `${name}, an agent account`, context: "Agents section, which agent acted" }),
    asConnector: (name: string) => t({ message: `${name}'s own connector`, context: "Agents section, which agent acted: a person's connector" }),
    anAgent: t({ message: "An agent", context: "Agents section, an approved write names no account" }),
    didPath: (label: string) => t({ message: `called ${label}`, context: "Agents section, what an agent did through an admin path" }),
    didUnlabelled: t({ message: "called an admin path with no plain words yet", context: "Agents section, what an agent did through a path the list does not name" }),
    didTool: (tool: string) => sera[tool] ?? t({ message: `used ${tool}`, context: "Agents section, a connector tool with no words yet" }),
    forPerson: (name: string) => t({ message: `For ${name}, acting only as them.`, context: "Agents section, for whom a person's connector acted" }),
    touched: (name: string) => t({ message: `It touched ${name}.`, context: "Agents section, the member an act touched" }),
    approvedBy: (by: string, note: string) =>
      t({ message: `No person confirmed it in the app. The agent says ${by} approved it: "${note}"`, context: "Agents section, who directed an approved write, as recorded; the words are quoted last, as recorded" }),
    approvedNoName: t({ message: "The record names no approver.", context: "Agents section, an approved write without an approver" }),
    subjectOf: (what: string) => t({ message: `What it changed: ${what}.`, context: "Agents section, the target an approved write names" }),
    refusedRule: (words: string) => t({ message: `Under the rule: ${words}`, context: "Agents section, the always-a-person rule a refused path falls under" }),
    refusedBare: t({
      message: "The record keeps no reason. A guard or the route itself refused it.",
      context: "Agents section, a refusal: the record's refused state covers both a guard and the route answering no",
    }),
    askedLine: t({ message: "It asked a person to confirm before writing.", context: "Agents section, an act waiting on a person's confirm" }),
    undoneLine: t({ message: "A person put it back.", context: "Agents section, an undone act" }),
    routeMore: t({ message: "more", context: "Agents section, opens the route an act called" }),
    routeCalled: t({ message: "The route it called", context: "Agents section, the route an act called, behind more" }),
    filters: t({ message: "Filter", context: "Agents section, the filters' heading" }),
    byAgent: t({ message: "By agent", context: "Agents section, a filter" }),
    byPerson: t({ message: "By person", context: "Agents section, a filter: for whom or about whom" }),
    byKind: t({ message: "By kind", context: "Agents section, a filter" }),
    everyone: t({ message: "Everyone", context: "Agents section, a filter's choice: no person chosen" }),
    all: t({ message: "All", context: "Agents section, a filter's choice: every one" }),
    eachAgentTitle: t({ message: "Each agent", context: "Agents section, a view's heading" }),
    eachLede: say(
      t({ message: "Every account a software agent holds, the role that carries full access, and your own connectors. A key's value is never shown here.", context: "Agents section, each agent's lede" }),
      t({ message: "Each agent. No key values.", context: "Agents section, each agent's lede, brief" }),
    ),
    eachEmpty: say(
      t({ message: "No account is marked as an agent's yet. Mark one in Players, Agent accounts.", context: "Agents section, no agent accounts" }),
      t({ message: "No agent accounts.", context: "Agents section, no agent accounts, brief" }),
    ),
    agentAccount: t({ message: "Agent account", context: "Agents section, a card's kind" }),
    canAdmin: t({ message: "It may hold the admin scope: the account is an admin.", context: "Agents section, what an agent account may hold" }),
    seraKind: t({ message: "It may hold only Sera's own tools: the account is not an admin.", context: "Agents section, what an agent account may hold" }),
    factWho: t({ message: "Who it is", context: "Agents section, a fact on an agent's card" }),
    factHolder: t({ message: "Answers to", context: "Agents section, a fact on an agent's card" }),
    factKeys: t({ message: "Keys and sessions", context: "Agents section, a fact on an agent's card" }),
    factLast: t({ message: "Last act", context: "Agents section, a fact on an agent's card" }),
    markedBy: (name: string, on: string) => t({ message: `Marked as an agent's by ${name} on ${on}.`, context: "Agents section, who marked an agent account" }),
    markedUnknown: t({ message: "Who marked it is not among the 200 newest admin events.", context: "Agents section, the mark is too old for the audit read" }),
    holderNotBuilt: t({
      message: "No person is named. Every agent account will name the one person it answers to; that link is not built yet.",
      context: "Agents section, the holder of an agent account",
    }),
    keysNotShown: t({
      message: "Not shown to an admin today: no admin read lists an agent account's keys or when each was last used.",
      context: "Agents section, keys of an agent account",
    }),
    keysSeen: (n: number) => t({ message: plural(n, { one: "The record shows it acting with # key.", other: "The record shows it acting with # keys." }), context: "Agents section, keys seen in the record" }),
    lastAct: (on: string) => t({ message: `Its last recorded act was ${on}.`, context: "Agents section, an agent's last act" }),
    noAct: t({ message: "No admin or Sera act of its own is recorded.", context: "Agents section, an agent with no acts" }),
    allItDid: t({ message: "All it did", context: "Agents section, a button: the record filtered to this agent" }),
    changeWhere: t({ message: "What it may do is changed on Players, by a person.", context: "Agents section, where an agent account's settings are changed" }),
    changeOnPlayers: t({ message: "Open it on Players", context: "Agents section, a link to this agent account's row on the Players tab" }),
    fullOnPlayers: t({ message: "Open full access on Players", context: "Agents section, a link to full access on the Players tab" }),
    stopDoes: (name: string) =>
      t({
        message: `Ends every session of ${name} and every agent key, inbox, own model key and calendar address it holds, and holds: until a person lifts the stop it gets no new key and cannot sign in. The account itself stays, and nothing it already did is undone.`,
        context: "Agents section, what Stop it does",
      }),
    stopTold: t({ message: "Nobody is told. The act and its reason are kept in the admin record.", context: "Agents section, who is told when an agent is stopped" }),
    stopPress: (name: string) => t({ message: `Stop ${name}`, context: "Agents section, a button" }),
    stopReason: t({ message: "Why, in a line (kept in the record)", context: "Agents section, the reason box before Stop it" }),
    stopAsk: (name: string) =>
      t({ message: `Stop ${name} now? Its sessions and keys end, and it cannot sign in or make a key until a person lifts the stop.`, context: "Agents section, the one ask before Stop it" }),
    stopYes: t({ message: "Yes, stop it", context: "Agents section, a button: confirm the stop" }),
    notYet: t({ message: "Not yet", context: "Agents section, a button: cancel" }),
    stopped: (name: string, n: number) =>
      t({ message: `${name} is stopped. ${plural(n, { one: "# agent key ended.", other: "# agent keys ended." })} It gets no new key and cannot sign in until a person lifts the stop.`, context: "Agents section, after Stop it" }),
    stopFailed: (said: string) =>
      said
        ? t({ message: `The stop did not go through. ${said}`, context: "Agents section, Stop it failed, with the reason the server gave" })
        : t({ message: "The stop did not go through. Reload to try again.", context: "Agents section, Stop it failed, with no reason" }),
    heldStop: (by: string, on: string, reason: string | null) =>
      reason
        ? t({ message: `Stopped by ${by} on ${on}: "${reason}". It gets no new key and cannot sign in until a person lifts the stop.`, context: "Agents section, a held stop with its reason" })
        : t({ message: `Stopped by ${by} on ${on}. It gets no new key and cannot sign in until a person lifts the stop.`, context: "Agents section, a held stop" }),
    liftPress: t({ message: "Lift the stop", context: "Agents section, a button" }),
    liftAsk: (name: string) => t({ message: `Lift the stop on ${name}? It can make a key and sign in again at once.`, context: "Agents section, the one ask before lifting a stop" }),
    liftYes: t({ message: "Yes, lift it", context: "Agents section, a button: confirm lifting the stop" }),
    lifted: (name: string) => t({ message: `The stop on ${name} is lifted. It can make a key and sign in again.`, context: "Agents section, after Lift the stop" }),
    liftFailed: (said: string) =>
      said
        ? t({ message: `The stop was not lifted. ${said}`, context: "Agents section, Lift the stop failed, with the reason the server gave" })
        : t({ message: "The stop was not lifted. Reload to try again.", context: "Agents section, Lift the stop failed, with no reason" }),
    fullTitle: t({ message: "Full access", context: "Agents section, the full-access card's heading" }),
    fullOff: t({ message: "Full access is off. No role's agent has it.", context: "Agents section, full access off" }),
    fullOn: (role: string) =>
      t({ message: `The agent of whoever holds the ${role} role right now reaches every admin path but the floor.`, context: "Agents section, full access on" }),
    fullSet: (by: string, on: string) => t({ message: `Set by ${by} on ${on}.`, context: "Agents section, who set full access" }),
    readsOpen: t({ message: "Reads open: that agent reads without the list, under the read floor.", context: "Agents section, reads open on" }),
    readsClosed: t({ message: "Reads open is off.", context: "Agents section, reads open off" }),
    fullWhere: t({ message: "It is changed in Players, Agent accounts, as today.", context: "Agents section, where full access is changed" }),
    connectorsTitle: t({ message: "Members' own connectors", context: "Agents section, the connectors card's heading" }),
    connectorsLine: t({
      message: "A member's own connector acts as that member, within their own powers. No admin read lists other members' connectors today.",
      context: "Agents section, members' connectors",
    }),
    yourConnectors: t({ message: "Your own connectors", context: "Agents section, a list's heading" }),
    yourNone: t({ message: "You have no connector yet.", context: "Agents section, no connectors of your own" }),
    connectorLine: (prefix: string, made: string, used: string) =>
      t({ message: `Key starting ${prefix}, made ${made}, last used ${used}.`, context: "Agents section, one of your connectors" }),
    neverUsed: t({ message: "never", context: "Agents section, a connector never used" }),
    connectorEnded: t({ message: "Ended", context: "Agents section, a connector no longer live" }),
    connectorLive: t({ message: "Live", context: "Agents section, a live connector" }),
    yourWhere: t({ message: "End or make one in the Macaw Nest, open to every member.", context: "Agents section, where your connectors are managed" }),
    yourAgentLink: t({ message: "Open the Macaw Nest", context: "Agents section, a link to the members' Macaw Nest page" }),
    makeYourToken: t({ message: "Make your token", context: "Agents section, the button up top to the members' Macaw Nest, where a token is made" }),
    mayTitle: t({ message: "What agents may do", context: "Agents section, a view's heading" }),
    mayLede: say(
      t({ message: "What the connector lets an agent do today, read from the platform's own lists. An agent never does more than the person it acts for: every call runs as them.", context: "Agents section, what agents may do, the lede" }),
      t({ message: "An agent never does more than its person.", context: "Agents section, what agents may do, the lede, brief" }),
    ),
    mayReadOnly: t({ message: "Nothing on this page changes a list. A route moves between shelves only in code, on the founder's word.", context: "Agents section, the shelves are read only" }),
    shelfPerson: t({ message: "A person's alone", context: "Agents section, the first shelf" }),
    shelfPersonLine: t({ message: "An agent is always refused these, whatever the agents' list says.", context: "Agents section, the first shelf's line" }),
    modeAlways: t({ message: "Refused for every call.", context: "Agents section, how a person's-alone rule holds" }),
    modeWrites: t({ message: "Refused for every write. A read answers once a person puts it on the agents' list.", context: "Agents section, how a person's-alone rule holds" }),
    modePersonal: t({ message: "A write is always refused. A read waits for the Anchor's approval of AI agents.", context: "Agents section, how a person's-alone rule holds" }),
    ruleFrom: t({ message: "The connector's always-a-person rules.", context: "Agents section, where a rule comes from" }),
    closedNowTitle: t({ message: "Routes that move value, closed by the money fix", context: "Agents section, a list on the first shelf" }),
    closedNowRuling: t({ message: "The founder, 28 Nov 2026: the six admin routes no rule named before, and a vote, which is a person's own act.", context: "Agents section, the ruling that closed these routes" }),
    moneyKeysGap: t({ message: "The seven money powers an agent account never holds are kept in the server's code. This page cannot read that list yet.", context: "Agents section, a list the page cannot read" }),
    registryGap: t({ message: "The registry's rules for each place (what a person alone may press) are not on this tree yet, so they are not listed.", context: "Agents section, a list the page cannot read" }),
    shelfOpen: (n: number) =>
      t({ message: `${n} routes that can move value, left as they are`, context: "Agents section, the middle shelf's heading, with its count" }),
    shelfOpenLine: (n: number, refused: number, reaches: number) =>
      t({
        message: `The founder left these ${n} routes as they are. Today the connector refuses an agent on the agents' list ${refused} of the ${n}, and the full-access role's agent reaches ${reaches}.`,
        context: "Agents section, the middle shelf's first line, every number computed",
      }),
    shelfOpenRuling: t({ message: "The founder, 28 Nov 2026: \"NO leave them open to agents.\"", context: "Agents section, the ruling that left the middle shelf as it is" }),
    shelfOpenMarked: t({
      message: "Each is marked for a recorded instruction when that record exists. The record is not built, and nothing here waits for it.",
      context: "Agents section, the middle shelf's mark",
    }),
    countedFrom: t({
      message: "Counted by the connector's own decision for an agent on this village's list. The full-access count is the platform's tested list for the shipped agents' list, because the full-access decision is too heavy to carry on this page.",
      context: "Agents section, where the shelf's numbers come from",
    }),
    fullReaches: t({ message: "The full-access role's agent reaches", context: "Agents section, a list of routes" }),
    todayListed: (state: string) => t({ message: `Listed agent: ${state}`, context: "Agents section, a route's state today for an agent on the list" }),
    todayFull: (state: string) => t({ message: `Full-access agent: ${state}`, context: "Agents section, a route's state today for the full-access agent" }),
    foldCount: (area: string, n: number) => t({ message: `${area}, ${plural(n, { one: "# route", other: "# routes" })}`, context: "Agents section, a folded group of routes" }),
    openToday: t({ message: "open today", context: "Agents section, a route's state" }),
    refusedToday: t({ message: "refused today", context: "Agents section, a route's state" }),
    adminRequestOnly: t({
      message: "Read for the connector's admin requests, the door these lists govern. A member's own connector also reaches a few of these routes through its own tools, as that member.",
      context: "Agents section, what the state today covers",
    }),
    shelfRuling: t({ message: "Open by the founder's ruling", context: "Agents section, the third shelf" }),
    shelfRulingLine: t({ message: "Routes a dated ruling opened to an agent, then the agents' list a person keeps.", context: "Agents section, the third shelf's line" }),
    rulingBy: (who: string, words: string) => t({ message: `${who}: "${words}"`, context: "Agents section, a ruling and its words" }),
    forTheFounder: (q: string) => t({ message: `Asked of the founder: ${q}`, context: "Agents section, an open question on a ruling" }),
    listTitle: t({ message: "The agents' list, as this village keeps it", context: "Agents section, a list on the third shelf" }),
    listShared: t({ message: "One list, shared by every agent in this village. A change to it applies to all of them.", context: "Agents section, the agents' list is one list for every agent" }),
    listEmpty: t({ message: "No path is on the agents' list.", context: "Agents section, the list is empty" }),
    listEdited: t({ message: "A person has changed this list from the shipped one. It is changed in Players, Agent accounts.", context: "Agents section, the list was edited" }),
    listShipped: t({ message: "This is the shipped list. It is changed in Players, Agent accounts.", context: "Agents section, the list as shipped" }),
    confirmAgent: t({ message: "the agent confirms", context: "Agents section, who confirms a write" }),
    confirmPerson: t({ message: "a person confirms", context: "Agents section, who confirms a write" }),
    readsTitle: t({ message: "Reads the connector always has", context: "Agents section, a list on the third shelf" }),
    readsRuling: t({ message: "The Operations Steward, 17 Nov 2026, and the lead, 20 Nov 2026.", context: "Agents section, who opened the shipped reads" }),
    leadTitle: t({ message: "Writes a lead approves in the chat", context: "Agents section, a list on the third shelf" }),
    leadOn: t({ message: "On in this village. The lead, 10 and 11 Nov 2026. The agent types the approver's name and words; no person confirms in the app.", context: "Agents section, lead-approved writes on" }),
    leadOff: t({ message: "Off in this village.", context: "Agents section, lead-approved writes off" }),
    mayFailed: t({ message: "What agents may do", context: "Agents section, the name of the shelves' read in a failure line" }),
  };
}

export type AgentWords = ReturnType<typeof useAgentWords>;
