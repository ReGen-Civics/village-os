/**
 * THE HALL: review. Everything waiting for somebody to decide it: the review list, what a connector or an agent
 * proposed, forms and requests to join, reports, drafts, and second signatures.
 *
 * AND THE VILLAGE'S ORGANISATION (Rye, 29 Nov 2026: "the Hall is all about organising the village, players, accounts,
 * powers, etc."): Players, Power groups, the handover, the org chart, Role discovery, the Art library and Voting
 * weights, moved here from the Gate with their ids unchanged (an id is an address: shared/adminActs/frozenIds.ts).
 *
 * Each row's power is what its own handler asks (read on 27 Nov 2026). The class of each is computed, never typed.
 */
import { DELETE, POST, PUT, bool, choice, date, list, long, num, person, role, text, inPlace } from "./types";

const REVIEW = "/admin/review";
const CHANGES = "/admin/proposals";

export const HALL_ACTS = inPlace("hall", [
  // ── The review list ──────────────────────────────────────────────────────
  {
    id: "hall.review.waiting", parity: ["B2"], path: REVIEW, power: "signed-in",
    title: "Review: what is waiting",
    help: "Every queue as one list: what waits on you to decide, oldest first.",
    synonyms: ["review", "waiting", "queue", "inbox", "decide", "to review"],
  },
  {
    id: "hall.review.held", parity: ["B5"], path: REVIEW, power: "admin",
    title: "Review: what is held",
    help: "Changes held back from going live until somebody releases or clears them.",
    synonyms: ["held", "on hold", "held changes", "paused changes"],
  },
  {
    id: "hall.review.decided", parity: ["B6", "B8"], path: REVIEW, power: "admin",
    title: "Review: what was decided",
    help: "What was accepted or put aside, and by whom.",
    synonyms: ["decided", "history", "accepted", "put aside", "past decisions"],
  },
  {
    id: "hall.review.find", parity: ["B1"], path: REVIEW, power: "signed-in",
    title: "Find a review item by its code",
    help: "Type a code such as B-71 or B-71.2 to open that batch or that one change.",
    synonyms: ["find by code", "code", "batch code", "change code", "look up"],
  },

  // ── What a connector or an agent proposed ────────────────────────────────
  {
    id: "hall.changes.accept", parity: ["B3", "B7"], path: CHANGES, power: "admin",
    title: "Accept proposed changes",
    help: "Accept the changes you selected. Each one runs through its own page's door as you.",
    synonyms: ["accept", "approve changes", "bulk accept", "agent proposals", "connector changes"],
    route: POST("/api/admin/proposals/accept"),
    fields: [list("items", "The changes to accept")],
  },
  {
    id: "hall.changes.discard", parity: ["B3", "B7"], path: CHANGES, power: "admin",
    title: "Put proposed changes aside",
    help: "Put aside the changes you selected. Nothing live moves.",
    synonyms: ["discard", "reject changes", "put aside", "dismiss"],
    route: POST("/api/admin/proposals/discard"),
    fields: [list("ids", "The changes to put aside")],
  },
  {
    id: "hall.changes.edit", parity: ["B3", "B7"], path: CHANGES, power: "admin",
    title: "Edit a proposed change before accepting it",
    help: "Change the proposed words in place. The difference is kept so the next proposal learns from it.",
    synonyms: ["edit proposal", "tweak", "change the text", "draft"],
    route: PUT("/api/admin/proposals/:id/draft"),
    fields: [long("body", "The change as you want it")],
  },
  {
    id: "hall.changes.put-back", parity: ["B3", "B7"], path: CHANGES, power: "admin",
    title: "Put a decided change back to waiting",
    help: "Return a change that was put aside or failed to the waiting list.",
    synonyms: ["put back", "reopen", "undo discard", "restore proposal"],
    route: POST("/api/admin/proposals/:id/put-back"),
  },
  {
    id: "hall.changes.release-held", parity: ["B5"], path: REVIEW, power: "admin",
    title: "Release a held change",
    help: "Let a held change go ahead.",
    synonyms: ["release", "unhold", "let through"],
    route: POST("/api/admin/proposals/held/:id/release"),
  },
  {
    id: "hall.changes.clear-held", parity: ["B5"], path: REVIEW, power: "admin",
    title: "Clear a held change",
    help: "Drop a held change without applying it.",
    synonyms: ["clear held", "drop held", "remove held"],
    route: POST("/api/admin/proposals/held/:id/clear"),
  },

  // ── Org chart drafts ─────────────────────────────────────────────────────
  {
    id: "hall.org-drafts.publish", parity: ["B4"], path: REVIEW, power: "admin", holder: "org.decide",
    title: "Publish an org chart draft",
    help: "Put a drafted change to circles and roles straight onto the chart.",
    synonyms: ["publish draft", "org draft", "chart draft", "apply draft"],
    route: POST("/api/admin/org/drafts/:id/publish"),
    // She may help with the draft. Publishing it is a person's press (server/lib/orgDraftDecide.ts, `publishOrgDraft`).
    personPresses: true, because: "publishing",
    tells: {
      notices: ["role_access", "role_appointed"],
      line: "Each person seated by the draft gets a notice that they took up the role. Where the draft ends somebody's role, the holders of the role that gives each access get a notice to take it back, or every admin does where nobody holds that role. The person whose role ends gets no notice, and nobody else does.",
    },
    // A draft that retires a circle sweeps what the circle holds, after the commit (`applyCircleStatusChanges`). The
    // amount and where it goes are read when a person asks (server/lib/guidePress.ts), never typed here.
    moves: { sources: ["circle_treasury_dormant"] },
  },
  {
    id: "hall.org-drafts.withdraw", parity: ["B4"], path: REVIEW, power: "admin", holder: "org.decide",
    title: "Withdraw an org chart draft",
    help: "Take a draft off the review list without publishing it.",
    synonyms: ["withdraw draft", "cancel draft", "drop draft"],
    route: POST("/api/admin/org/drafts/:id/withdraw"),
  },
  {
    id: "hall.org-drafts.revert", parity: ["B4"], path: REVIEW, power: "admin", holder: "org.decide",
    title: "Revert a published org chart draft",
    help: "Undo a draft that was published, putting the chart back as it was.",
    synonyms: ["revert draft", "undo publish", "roll back chart"],
    route: POST("/api/admin/org/drafts/:id/revert"),
    // It undoes a publish for everyone the publish reached (`revertDraft`, server/lib/orgDrafts.ts). It posts nothing to the ledger.
    personPresses: true, because: "undoing",
    tells: {
      notices: ["role_access"],
      line: "Where the revert ends somebody's role, the holders of the role that gives each access get a notice to take it back, or every admin does where nobody holds that role. The people whose roles end or come back get no notice, and nobody else does.",
    },
    moves: {
      sources: [],
      line: "Reverting moves nothing on the ledger. A circle the draft retired comes back as it was, and what was swept out of it does not come back. A circle the draft created goes dormant and keeps what it holds.",
    },
  },

  // ── Forms and requests to join ───────────────────────────────────────────
  {
    id: "hall.forms.set-status", tab: "submissions", power: "intake.moderate",
    title: "Answer a form",
    help: "Mark a form as handled, accepted or declined. An accepted proposal can carry the cash it was agreed at.",
    synonyms: ["forms", "submission", "accept", "decline", "mark handled", "accept cash", "application"],
    route: PUT("/api/admin/submissions/:id/status"),
    fields: [text("status", "Status"), num("cashMinor", "Cash agreed, in cents")],
  },
  {
    id: "hall.forms.handle", parity: ["A2", "G23"], tab: "submissions", power: "admin", holder: "intake.moderate",
    title: "Snooze a form or hand it to somebody",
    help: "Set a form aside until a date, or hand it to a role or a person to answer.",
    synonyms: ["snooze", "hand over", "assign", "later", "remind me"],
    route: POST("/api/admin/submissions/:id/handling"),
    partial: true,
  },
  {
    id: "hall.forms.delete", tab: "submissions", power: "admin", holder: "intake.moderate",
    title: "Delete a form",
    help: "Remove one form from the list.",
    synonyms: ["delete form", "remove submission", "spam"],
    route: DELETE("/api/admin/submissions/:id"),
  },
  {
    id: "hall.forms.undo", parity: ["A2", "G22"], tab: "submissions", power: "admin",
    title: "Undo the last form action",
    help: "Take back the answer you just gave a form, while Undo is still showing.",
    synonyms: ["undo", "take back", "oops"],
  },
  {
    id: "hall.join.accept", tab: "submissions", power: "intake.moderate",
    title: "Accept a request to join",
    help: "Say yes to somebody who asked to join.",
    synonyms: ["join request", "wish to join", "accept member", "let in", "membership request"],
    route: POST("/api/admin/join-requests/:id/accept"),
  },
  {
    id: "hall.join.decline", tab: "submissions", power: "intake.moderate",
    title: "Decline a request to join",
    help: "Say no to somebody who asked to join.",
    synonyms: ["decline join", "refuse", "turn down"],
    route: POST("/api/admin/join-requests/:id/decline"),
  },

  // ── Open proposals ───────────────────────────────────────────────────────
  {
    id: "hall.open-proposals.settings", tab: "submissions", power: "intake.moderate",
    title: "Open proposals: the public link and the term",
    help: "Whether anyone with the link may propose a role or a quest, and the term a proposal is offered for.",
    synonyms: ["open proposals", "public proposals", "proposal link", "term"],
    route: PUT("/api/admin/open-proposals/settings"),
    fields: [text("publicLink", "Public link"), text("term", "Term")],
    partial: true,
  },
  {
    id: "hall.open-proposals.new-link", tab: "submissions", power: "intake.moderate",
    title: "Make a private proposal link",
    help: "Make a link you hand to one person or one group so they can propose.",
    synonyms: ["proposal link", "private link", "invite to propose"],
    route: POST("/api/admin/open-proposals/links"),
    fields: [text("label", "Who the link is for")],
  },
  {
    id: "hall.open-proposals.revoke-link", tab: "submissions", power: "intake.moderate",
    title: "Withdraw a proposal link",
    help: "Stop a private proposal link from working.",
    synonyms: ["revoke link", "withdraw link", "turn off link"],
    route: POST("/api/admin/open-proposals/links/:id/revoke"),
  },
  {
    id: "hall.open-proposals.transcribe", tab: "submissions", power: "intake.moderate",
    title: "Write down the voice notes that are waiting",
    help: "Have every waiting voice note on an open proposal written down as text.",
    synonyms: ["transcribe", "voice notes", "recordings", "write down"],
    route: POST("/api/admin/open-proposals/voice/transcribe-waiting"),
  },

  // ── Feedback, claims and reports ─────────────────────────────────────────
  {
    id: "hall.feedback.set-status", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Mark feedback as read or done",
    help: "Set where a note of feedback stands.",
    synonyms: ["feedback", "bug report", "suggestion", "mark done", "triage"],
    route: PUT("/api/admin/feedback/:id"),
    fields: [text("status", "Status")],
  },
  {
    id: "hall.reports.forum", tab: "reports", module: "forum", parity: ["A6"], power: "intake.moderate",
    title: "Answer a reported forum post",
    help: "Mark a reported post as resolved or dismissed. The person who reported it is told it was looked at.",
    synonyms: ["reported post", "flagged post", "moderation", "forum report", "reports"],
    route: PUT("/api/admin/forum/reports/:id"),
    fields: [choice("status", "Outcome", ["resolved", "dismissed"])],
  },
  {
    id: "hall.reports.message", tab: "reports", module: "messaging", parity: ["A7"], power: "intake.moderate",
    title: "Answer a reported message",
    help: "Mark a reported message as resolved or dismissed.",
    synonyms: ["reported message", "flagged message", "message report", "reports"],
    route: PUT("/api/admin/messages/reports/:id"),
    fields: [text("status", "Outcome")],
  },

  // ── The guide's drafts ───────────────────────────────────────────────────
  {
    id: "hall.drafts.accept", tab: "drafts", power: "admin", holder: "operator.config",
    title: "Accept one of the guide's drafts",
    help: "Accept a draft the guide wrote, such as a role or a circle. You can edit it first.",
    synonyms: ["her drafts", "guide drafts", "accept draft", "role draft", "circle draft"],
    route: POST("/api/admin/drafts/:id/accept"),
    partial: true,
  },
  {
    id: "hall.drafts.reject", tab: "drafts", power: "admin", holder: "operator.config",
    title: "Drop one of the guide's drafts",
    help: "Drop a draft the guide wrote, with a note saying why.",
    synonyms: ["reject draft", "drop draft", "decline draft"],
    route: POST("/api/admin/drafts/:id/reject"),
    fields: [long("note", "Why")],
  },

  // ── Structure review and second signatures ───────────────────────────────
  {
    id: "hall.structure.accept", parity: ["H4"], path: "/review", power: "intake.moderate",
    title: "Accept structure changes from a sync",
    help: "Accept the circles and roles a sync proposed, one batch at a time, after a dry run.",
    synonyms: ["structure review", "sync", "batch", "circles and roles", "dry run"],
    route: POST("/api/review/batches/:batchId/structure/accept"),
    fields: [list("ids", "The changes to accept")],
    partial: true,
  },
  {
    id: "hall.keys.cosign", parity: ["D14"], path: "/setup-game", power: "admin",
    title: "Co-sign a production key",
    help: "Give the second signature a production key waits for. It takes a second admin, signed in as themselves.",
    synonyms: ["co-sign", "second signature", "production key", "waiting keys", "sign key"],
    route: POST("/api/admin/planting-requests/:id/cosign"),
  },
  {
    id: "hall.keys.decline", parity: ["D15"], path: "/setup-game", power: "admin",
    title: "Decline a production key",
    help: "Refuse a production key that waits for a second signature.",
    synonyms: ["decline key", "refuse key", "object to key"],
    route: POST("/api/admin/planting-requests/:id/decline"),
  },
  // ── Players ──────────────────────────────────────────────────────────────
  {
    id: "gate.players.set-stage", tab: "players", power: "admin", holder: "operator.accounts",
    title: "Set a player's stage",
    help: "Grant a stage by hand, or clear a grant so the stage follows what the person has done.",
    synonyms: ["stage", "promote", "make member", "grant stage", "ladder"],
    route: PUT("/api/admin/players/:id/stage"),
    fields: [text("stageId", "Stage")],
  },
  {
    id: "gate.players.set-access", tab: "players", power: "admin", holder: "operator.accounts",
    title: "Change a player's access",
    help: "Make somebody a member, an admin or a founder. Before the Game starts only a founder may change this.",
    synonyms: ["make admin", "access", "account role", "founder", "demote", "permissions"],
    route: PUT("/api/admin/users/:id/role"),
    fields: [choice("role", "Access", ["member", "admin", "founder"])],
  },
  {
    id: "gate.players.end-sessions", tab: "players", power: "admin", holder: "operator.accounts",
    title: "Sign a player out everywhere",
    help: "End every session a person has open, on every device.",
    synonyms: ["sessions", "sign out", "log out", "revoke", "lost phone"],
    route: POST("/api/admin/users/:id/revoke-sessions"),
  },
  {
    id: "gate.players.remove", tab: "players", power: "admin", holder: "operator.accounts",
    title: "Delete a player",
    help: "Remove a person's account. Their past quest claims and ledger entries are kept.",
    synonyms: ["delete player", "remove account", "erase", "delete member"],
    route: DELETE("/api/admin/players/:id"),
  },
  {
    id: "gate.players.ops-email", tab: "players", power: "admin",
    title: "Turn a player's operations report email on or off",
    help: "Whether an admin gets the daily report of failed work by email.",
    synonyms: ["operations report", "daily report", "ops email", "failed actions email"],
    route: PUT("/api/admin/players/:id/ops-email"),
    fields: [choice("opsEmail", "Operations report email", ["daily", "off"])],
  },
  {
    id: "gate.players.age-band", tab: "players", power: "admin",
    title: "Correct a player's age band",
    help: "Set the age band a person falls in, where the one they gave is wrong.",
    synonyms: ["age", "age band", "minor", "adult"],
    route: PUT("/api/admin/members/:id/age-band"),
    fields: [text("band", "Age band")],
  },
  {
    id: "gate.players.task-board", tab: "players", power: "admin", holder: "intake.moderate",
    title: "Turn a player's task board on or off",
    help: "Whether a person has their own list of tasks.",
    synonyms: ["task board", "personal list", "tasks", "your list"],
    route: PUT("/api/admin/member-tasks/access/:userId"),
    partial: true,
  },

  // ── Power groups and the handover ────────────────────────────────────────
  {
    id: "hall.power-groups.make", tab: "game-roles", power: "power.assign",
    title: "Make a power group",
    help: "Name a new power group and say what it is for. It starts with no powers and nobody in it; give it powers and people next.",
    synonyms: ["new power group", "create group", "make group", "new group", "permissions group"],
    route: POST("/api/admin/roles"),
    fields: [text("name", "Name"), long("purpose", "What it is for")],
  },
  {
    id: "gate.power-groups.set-holder", tab: "game-roles", power: "proposal.decide", holder: "power.assign",
    title: "Add somebody to a power group, or take them out",
    help: "Give a person the powers a group carries, or remove them from it, with an end date if you want one.",
    synonyms: ["power group", "add to group", "remove from group", "give powers", "permissions"],
    route: POST("/api/admin/roles/:id/holders"),
    fields: [person("userId", "Who"), choice("action", "Add or remove", ["add", "remove"]), date("termEndsOn", "Until")],
  },
  {
    id: "gate.power-groups.admin-access", tab: "game-roles", power: "admin", holder: "operator.accounts",
    title: "Let a power group open Admin",
    help: "Whether holding this group gives a person the Admin pages.",
    synonyms: ["admin access", "admin group", "open admin", "admin panel"],
    route: PUT("/api/admin/roles/:id/admin-access"),
    fields: [bool("on", "Opens Admin")],
  },
  {
    id: "gate.handover.set-powers", tab: "handover", power: "power.assign",
    title: "Set which powers a group carries",
    help: "Choose the powers a power group gives whoever holds it.",
    synonyms: ["handover", "grant power", "give power", "capabilities", "what a group can do"],
    route: PUT("/api/admin/roles/:id/capabilities"),
    fields: [list("capabilities", "Powers")],
  },
  {
    id: "gate.handover.pass-to-village", tab: "handover", power: "admin",
    title: "Pass a power to the village",
    help: "Name the role that holds a power from now on. After the launch this is the stewards' act.",
    synonyms: ["pass power", "hand over", "village holds", "give to village"],
    route: PUT("/api/admin/capabilities/:capability/holding"),
    fields: [role("roleId", "The role that will hold it"), long("note", "Note")],
  },
  {
    id: "hall.handover.make-steward", tab: "handover", power: "founder",
    title: "Make a steward",
    help: "Before the Game starts, a founder makes a steward and chooses the powers they hold from that moment. Every power is chosen unless you leave some out. After the start, a village vote makes a steward.",
    synonyms: ["new steward", "make steward", "steward title", "give every power", "scope powers"],
    route: POST("/api/governance/stewards"),
    fields: [person("userId", "Who"), list("capabilities", "Powers"), long("reason", "Why"), bool("confirm", "Confirm")],
  },
  {
    id: "gate.handover.take-back", tab: "handover", power: "admin",
    title: "Take a power back from the village",
    help: "Return a power to the admin panel. Where the village holds it, this opens a vote.",
    synonyms: ["take back power", "return power", "undo handover"],
    route: DELETE("/api/admin/capabilities/:capability/holding"),
  },

  // ── The org chart ────────────────────────────────────────────────────────
  {
    id: "gate.org.add-circle", tab: "org-chart", power: "admin", holder: "org.declare",
    title: "Add a circle",
    help: "Add a circle to the chart, with its purpose and the circle it sits in.",
    synonyms: ["new circle", "create circle", "team", "working group"],
    route: POST("/api/admin/circles"),
    fields: [text("name", "Name"), long("purpose", "Purpose"), text("parentCircleId", "Parent circle"), text("layer", "Layer"), text("status", "Status")],
  },
  {
    id: "gate.org.edit-circle", tab: "org-chart", power: "admin", holder: "org.declare",
    title: "Change a circle",
    help: "Rename a circle, change its purpose, move it, or mark it as the anchor circle.",
    synonyms: ["edit circle", "rename circle", "circle purpose", "anchor circle"],
    route: PUT("/api/admin/circles/:id"),
    fields: [text("name", "Name"), long("purpose", "Purpose"), text("parentCircleId", "Parent circle"), text("layer", "Layer"), text("status", "Status"), bool("isAnchor", "Anchor circle")],
    // Setting its status to dormant runs the dormancy hook, which sweeps what the circle holds (server/lib/circleTreasury.ts).
    personPresses: true, because: "retiring",
    tells: { notices: [], line: "Nobody gets a notice." },
    moves: { sources: ["circle_treasury_dormant"], line: "Setting a circle dormant sweeps everything it holds out of it. Any other change to a circle moves nothing." },
  },
  {
    id: "gate.org.remove-circle", tab: "org-chart", power: "admin", holder: "org.declare",
    title: "Remove a circle",
    help: "Take a circle off the chart.",
    synonyms: ["delete circle", "remove circle", "retire circle"],
    route: DELETE("/api/admin/circles/:id"),
  },
  {
    id: "gate.org.add-role", tab: "org-chart", power: "admin", holder: "org.decide",
    title: "Add a role to the chart",
    help: "Create a role in a circle.",
    synonyms: ["new role", "create role", "add role", "position"],
    route: POST("/api/admin/org/roles"),
    fields: [text("name", "Name")],
    partial: true,
  },
  {
    id: "gate.org.edit-role", tab: "org-chart", power: "admin", holder: "org.decide",
    title: "Change a role on the chart",
    help: "Change a role's words, its status and the characters it suits.",
    synonyms: ["edit role", "role words", "role status", "role card"],
    route: PUT("/api/admin/org/roles/:id"),
    partial: true,
  },
  {
    id: "gate.org.seat", tab: "org-chart", power: "org.seat",
    title: "Seat somebody in a role",
    help: "Put a person in a role, with the day the term ends, a focus and a note.",
    synonyms: ["appoint", "seat somebody", "assign role", "role holder", "holders"],
    route: POST("/api/admin/org/roles/:id/holders"),
    fields: [person("userId", "Who"), date("termEndsOn", "Term ends"), text("focus", "Focus"), long("note", "Note")],
  },
  {
    id: "gate.org.unseat", tab: "org-chart", power: "org.seat",
    title: "End a seating",
    help: "Take a person out of a role, with the reason.",
    synonyms: ["unseat", "remove holder", "end term", "step down"],
    route: DELETE("/api/admin/org/seatings/:id"),
    fields: [long("reason", "Reason")],
  },
  {
    id: "gate.org.forget-seating", tab: "org-chart", power: "admin", holder: "org.seat",
    title: "Forget a past seating",
    help: "Remove a person's name from a role's history, on their request.",
    synonyms: ["forget", "right to be forgotten", "remove from history"],
    route: POST("/api/admin/org/seatings/:id/forget"),
    fields: [long("reason", "Reason")],
  },
  {
    id: "gate.org.confirm-claim", tab: "org-chart", power: "org.seat",
    title: "Confirm somebody's claim to a role they hold",
    help: "Link a named role holder to the account that claimed it.",
    synonyms: ["claim", "this is me", "link account", "role claim"],
    route: POST("/api/org/seatings/:id/claim/confirm"),
    fields: [person("userId", "Who")],
  },
  {
    id: "gate.org.decline-claim", tab: "org-chart", power: "org.seat",
    title: "Decline a claim to a role",
    help: "Refuse a claim that a role holder is this account.",
    synonyms: ["decline claim", "not them", "refuse claim"],
    route: POST("/api/org/seat-claims/:id/decline"),
  },
  {
    id: "gate.org.listing", tab: "org-chart", power: "org.decide",
    title: "Choose which roles are listed",
    help: "List only the roles you pick as open to apply for.",
    synonyms: ["listed roles", "open roles", "recruiting", "hide role"],
    route: POST("/api/admin/org/listing/only"),
    fields: [list("ids", "Roles to list")],
  },
  {
    id: "gate.org.listing-undo", tab: "org-chart", power: "org.decide",
    title: "Undo the last change to listed roles",
    help: "Put the list of open roles back as it was before the last change.",
    synonyms: ["undo listing", "restore listing"],
    route: POST("/api/admin/org/listing/undo"),
  },
  {
    id: "gate.org.add-relation", tab: "org-chart", power: "admin", holder: "org.declare",
    title: "Link two circles or roles",
    help: "Draw a named link between two circles or roles, such as one reporting to another.",
    synonyms: ["relation", "link", "reports to", "connects"],
    route: POST("/api/admin/org/relations"),
    fields: [text("typeId", "Kind of link"), text("fromKind", "From: circle or role"), text("fromId", "From"), text("toKind", "To: circle or role"), text("toId", "To"), long("note", "Note")],
  },
  {
    id: "gate.org.remove-relation", tab: "org-chart", power: "admin", holder: "org.declare",
    title: "Remove a link between circles or roles",
    help: "Take a link off the chart.",
    synonyms: ["remove relation", "delete link", "unlink"],
    route: DELETE("/api/admin/org/relations/:id"),
  },
  {
    id: "gate.org.terms-presets", tab: "org-chart", power: "admin", holder: "org.declare",
    title: "Set the village's ready-made terms",
    help: "The sets of terms a role can start from: how long, the rhythm and what ends it.",
    synonyms: ["terms", "presets", "role terms", "term length"],
    route: PUT("/api/admin/seat-presets"),
    fields: [list("presets", "Ready-made terms")],
  },
  {
    id: "gate.org.onboarding-path", tab: "org-chart", power: "org.seat",
    title: "Set the onboarding path",
    help: "The steps a new role holder walks before the role starts.",
    synonyms: ["onboarding", "onboarding path", "first steps", "welcome steps"],
    route: PUT("/api/admin/onboarding-path"),
    fields: [list("doc", "The path's steps")],
  },
  {
    id: "gate.org.role-power-groups", tab: "org-chart", power: "power.assign",
    title: "Set the power groups a role carries",
    help: "Which power groups come with a role, so whoever holds it gets those powers.",
    synonyms: ["role powers", "power groups", "what a role can do"],
    route: PUT("/api/admin/org-roles/:id/power-groups"),
    fields: [list("roleIds", "Power groups")],
  },

  // ── Role discovery, role art and voting weights ──────────────────────────
  {
    id: "gate.role-discover.mapping", tab: "role-discover", power: "org.decide",
    title: "Set what the roles quiz points toward",
    help: "Which characters each answer in the roles quiz leads to.",
    synonyms: ["roles quiz", "role discovery", "mapping", "human design", "gene keys"],
    route: PUT("/api/governance/role-discover/mapping"),
    fields: [list("mapping", "Answers and the characters they point to")],
  },
  {
    id: "gate.role-art.choose", tab: "art-library", power: "story.tell",
    title: "Choose the painting on a role card",
    help: "Pick which painted animal or plant a role shows, or go back to automatic.",
    synonyms: ["role art", "painting", "role picture", "animal", "plant"],
    route: PUT("/api/admin/art/nature/roles/:roleId"),
    fields: [text("slug", "Painting")],
  },
  {
    id: "gate.weights.set", tab: "governance-weights", power: "admin", holder: "org.declare",
    title: "Set a member's voting weight",
    help: "How much one member's voice counts, with the reason.",
    synonyms: ["voting weight", "weight", "voice", "vote share"],
    route: PUT("/api/admin/governance/weights/:userId"),
    fields: [num("weight", "Weight"), long("note", "Reason")],
  },
  {
    id: "gate.weights.bulk", tab: "governance-weights", power: "admin", holder: "org.declare",
    title: "Set voting weights for many members at once",
    help: "Change several members' weights in one pass, with one reason.",
    synonyms: ["bulk weights", "all weights", "allocate weight"],
    route: POST("/api/admin/governance/weights/bulk"),
    fields: [list("changes", "Members and their weights"), long("note", "Reason")],
  },
]);
