/**
 * THE HALL: review. Everything waiting for somebody to decide it: the review list, what a connector or an agent
 * proposed, forms and requests to join, reports, drafts, and second signatures.
 *
 * Each row's power is what its own handler asks (read on 27 Nov 2026). The class of each is computed, never typed.
 */
import { DELETE, GET, POST, PUT, bool, choice, date, list, long, num, text, inPlace } from "./types";

const REVIEW = "/admin/review";
const CHANGES = "/admin/proposals";
/** The deciders' queue, where a review item and an application wait. */
const WORK = "/governance/work";
/** Votes and decisions, open and closed. */
const DECISIONS = "/governance/decisions";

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

  // ── The review list's own decisions (read 28 Nov 2026) ───────────────────
  // The deciders' queue lives at /governance/work (/review redirects there, client/src/App.tsx).
  {
    id: "hall.queue.accept-proposal", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Accept a proposal in review",
    help: "Accept one proposed change waiting in review, as it stands or as you edited it.",
    synonyms: ["accept in review", "approve proposal", "accept change"],
    route: POST("/api/review/proposals/:id/accept"),
    fields: [list("payload", "The change as you edited it")],
  },
  {
    id: "hall.queue.reject-proposal", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Reject a proposal in review",
    help: "Turn down one proposed change waiting in review, with a note.",
    synonyms: ["reject in review", "turn down proposal", "reject change"],
    route: POST("/api/review/proposals/:id/reject"),
    fields: [long("note", "Why")],
  },
  {
    id: "hall.queue.accept-batch", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Accept a whole batch in review",
    help: "Accept every change in one batch at once, with any edits you made.",
    synonyms: ["accept batch", "whole batch", "accept all"],
    route: POST("/api/review/batches/:batchId/accept"),
    fields: [list("edits", "Your edits, change by change")],
  },
  {
    id: "hall.queue.accept-quest", parity: ["H3"], path: WORK, power: "quest.approve",
    title: "Accept a proposed quest",
    help: "Put a quest somebody proposed on the board, with its reward.",
    synonyms: ["accept quest", "approve quest", "new quest"],
    route: POST("/api/review/quests/:id/accept"),
    fields: [list("reward", "What the quest pays"), list("edits", "Your edits"), long("note", "Note")],
  },
  {
    id: "hall.queue.reject-quest", parity: ["H3"], path: WORK, power: "quest.approve",
    title: "Reject a proposed quest",
    help: "Turn down a quest somebody proposed, with a note.",
    synonyms: ["reject quest", "decline quest"],
    route: POST("/api/review/quests/:id/reject"),
    fields: [long("note", "Why")],
  },
  {
    id: "hall.queue.withdraw-draft", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Withdraw a draft from review",
    help: "Take a draft off the review list before anybody decides it.",
    synonyms: ["withdraw draft from review", "pull draft", "take back draft"],
    route: POST("/api/review/drafts/:id/withdraw"),
  },
  {
    id: "hall.queue.unattributed", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Count review items with no person",
    help: "How many items in review are not yet tied to the person they are about.",
    synonyms: ["unattributed", "no person", "unknown subject"],
    route: GET("/api/review/subjects/unattributed"),
  },
  {
    id: "hall.queue.reattribute", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Tie review items to their people again",
    help: "Look again for the person each unattributed item is about.",
    synonyms: ["reattribute", "resolve subjects", "find the person"],
    route: POST("/api/review/subjects/reresolve"),
  },
  {
    id: "hall.queue.erasure-retry", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Retry a stuck erasure",
    help: "Run again an erasure that stopped part way, for a person who asked to be forgotten.",
    synonyms: ["retry erasure", "stuck erasure", "forget me"],
    route: POST("/api/review/erasure/retry"),
  },
  {
    id: "hall.queue.subscriptions-cancelled", parity: ["H3"], path: WORK, power: "intake.moderate",
    title: "Say a leaver's subscriptions are cancelled",
    help: "Record that the subscriptions a departing person held were cancelled by hand.",
    synonyms: ["subscriptions cancelled", "leaver subscriptions", "cancelled payments"],
    route: POST("/api/review/erasure/subscriptions-cancelled"),
    fields: [date("asOf", "Cancelled on")],
  },
  {
    id: "hall.queue.claim-consent", parity: ["H3", "A5"], path: WORK, power: "quest.consent",
    title: "Consent to finished quest work",
    help: "Say yes or no to work somebody finished on a quest. A yes releases what the quest pays.",
    synonyms: ["quest claim", "finished work", "consent to claim", "approve claim"],
    route: POST("/api/admin/quest-claims/:id/consent"),
    fields: [bool("approve", "Yes")],
  },
  {
    id: "hall.queue.claim-pay-owed", parity: ["H3", "A5"], path: WORK, power: "quest.consent",
    title: "Pay what a quest claim still owes",
    help: "Deliver what a consent already fixed and did not post. A second press finds nothing owed.",
    synonyms: ["pay owed", "owed postings", "repair payment"],
    route: POST("/api/admin/quest-claims/:id/owed/pay"),
  },
  {
    id: "hall.carry.move-seat", parity: ["H4"], path: "/review", power: "org.seat", also: ["org.seatAgent"],
    title: "Move a person across to the new chart",
    help: "Carry one person's place in a role from the old org chart to a role on the new one.",
    synonyms: ["carry across", "move person", "new chart"],
    route: POST("/api/review/batches/:batchId/structure/carry/move"),
    fields: [text("seatingId", "Their place now"), text("toSeatId", "The role on the new chart")],
  },
  {
    id: "hall.carry.retire", parity: ["H4"], path: "/review", power: "intake.moderate",
    title: "Retire the old org chart",
    help: "Retire the old chart once everybody is carried across, after a dry run.",
    synonyms: ["retire chart", "old chart", "finish carry"],
    route: POST("/api/review/batches/:batchId/structure/carry/retire"),
    fields: [bool("dryRun", "Dry run only")],
  },

  // ── Suggested edits and the approval inbox ───────────────────────────────
  {
    id: "hall.suggestions.accept", parity: ["B2"], path: REVIEW, power: "signed-in",
    title: "Accept a suggested edit",
    help: "Apply an edit a member suggested to a control. A holder of that control's power decides.",
    synonyms: ["suggested edit", "accept suggestion", "member suggestion"],
    route: POST("/api/admin/suggestions/:id/accept"),
  },
  {
    id: "hall.suggestions.decline", parity: ["B2"], path: REVIEW, power: "signed-in",
    title: "Turn down a suggested edit",
    help: "Say no to an edit a member suggested, with a reason they read.",
    synonyms: ["decline suggestion", "turn down suggestion"],
    route: POST("/api/admin/suggestions/:id/decline"),
    fields: [long("reason", "Why")],
  },
  {
    id: "hall.suggestions.to-vote", parity: ["B2"], path: REVIEW, power: "signed-in",
    title: "Send a suggested edit to a village vote",
    help: "Let the village decide an edit a member suggested.",
    synonyms: ["suggestion to vote", "village vote on edit"],
    route: POST("/api/admin/suggestions/:id/send-to-vote"),
  },
  {
    id: "hall.approvals.approve", parity: ["H3"], path: "/governance/work#approvals", power: "admin",
    title: "Approve one item in the approval inbox",
    help: "Approve one thing an agent or a member asked for. It goes through that thing's own door as you.",
    synonyms: ["approval inbox", "approve item", "approvals"],
    route: POST("/api/approval-inbox/:id/approve"),
  },
  {
    id: "hall.approvals.approve-batch", parity: ["H3"], path: "/governance/work#approvals", power: "admin",
    title: "Approve several items at once",
    help: "Approve the items you selected in the approval inbox, each through its own door.",
    synonyms: ["approve batch", "approve selected", "bulk approve"],
    route: POST("/api/approval-inbox/approve-batch"),
    fields: [list("ids", "The items")],
  },
  {
    id: "hall.approvals.decline", parity: ["H3"], path: "/governance/work#approvals", power: "admin",
    title: "Decline one item in the approval inbox",
    help: "Say no to one thing waiting in the approval inbox.",
    synonyms: ["decline approval", "refuse item"],
    route: POST("/api/approval-inbox/:id/decline"),
  },
  {
    id: "hall.approvals.revert", parity: ["H3"], path: "/governance/work#approvals", power: "admin",
    title: "Undo an approval",
    help: "Take back an approval you gave in the approval inbox.",
    synonyms: ["revert approval", "undo approval", "take back"],
    route: POST("/api/approval-inbox/:id/revert"),
  },

  // ── Forms, compare and voice notes ───────────────────────────────────────
  {
    id: "hall.forms.export", tab: "submissions", power: "admin",
    title: "Download every form",
    help: "Every form the village received, as one file.",
    synonyms: ["export forms", "download submissions", "csv of forms"],
    route: GET("/api/admin/submissions/export"),
  },
  {
    id: "hall.open-proposals.transcribe-one", tab: "submissions", power: "intake.moderate",
    title: "Write down one voice note on a form",
    help: "Have one voice note on an open proposal written down as text.",
    synonyms: ["transcribe one", "one voice note", "voice to text"],
    route: POST("/api/admin/open-proposals/:id/voice/:noteId/transcribe"),
  },
  {
    id: "hall.compare.split", tab: "compare", power: "intake.moderate",
    title: "Split a role between proposers",
    help: "Save which deliverables each person holds when several proposed the same role.",
    synonyms: ["split role", "split deliverables", "share a role"],
    route: POST("/api/admin/proposal-compare/split"),
    partial: true,
  },

  // ── Decisions: ballots, objections and vetoes ────────────────────────────
  {
    id: "hall.ballots.rule-objection", parity: ["H3"], path: DECISIONS, power: "proposal.decide",
    title: "Rule on an objection",
    help: "Say whether an objection to a proposal stands, with a note.",
    synonyms: ["rule on objection", "objection", "integrate objection"],
    route: POST("/api/governance/ballots/:id/objections/:objectionId/rule"),
    fields: [text("ruling", "The ruling"), long("note", "Note")],
  },
  {
    id: "hall.ballots.close", parity: ["H3"], path: DECISIONS, power: "proposal.decide",
    title: "Close a ballot",
    help: "Close a vote when its time is up, with a note on the outcome.",
    synonyms: ["close ballot", "close vote", "end vote"],
    route: POST("/api/governance/ballots/:id/close"),
    fields: [long("outcomeNote", "A note on the outcome")],
  },
  {
    id: "hall.ballots.veto", parity: ["H3"], path: DECISIONS, power: "signed-in",
    title: "Veto a decision as a steward",
    help: "A seated steward stops a decision inside the veto window, with a reason everyone reads.",
    synonyms: ["veto", "steward veto", "stop decision"],
    route: POST("/api/governance/ballots/:id/veto"),
    fields: [long("reason", "Why")],
  },
  {
    id: "hall.ballots.no-objection", parity: ["H3"], path: DECISIONS, power: "signed-in",
    title: "Say a steward has no objection",
    help: "A seated steward lets a decision go ahead before the veto window ends.",
    synonyms: ["no objection", "let it pass", "steward agrees"],
    route: POST("/api/governance/ballots/:id/no-objection"),
    fields: [long("reason", "Note")],
  },
  {
    id: "hall.ballots.redact-veto", parity: ["H3"], path: DECISIONS, power: "admin",
    title: "Redact a veto's reason",
    help: "Hide the words of a veto's reason that should not stay public. The veto itself stands.",
    synonyms: ["redact veto", "hide veto reason"],
    route: POST("/api/governance/vetoes/:id/redact"),
  },
  {
    id: "hall.ballots.steward-slate", parity: ["H3", "C9"], path: DECISIONS, power: "signed-in",
    title: "Answer the steward slate",
    help: "A person named on the launch vote's steward slate accepts or declines the role.",
    synonyms: ["steward slate", "accept steward role", "launch stewards"],
    route: POST("/api/governance/ballots/:id/steward-slate"),
    fields: [bool("accept", "Accept")],
  },
  {
    id: "hall.forum.decide", parity: ["H3"], path: "/forum", power: "proposal.decide",
    title: "Decide a forum proposal",
    help: "Record the outcome of a proposal raised as a forum thread.",
    synonyms: ["forum proposal", "decide thread", "forum decision"],
    route: POST("/api/forum/threads/:id/decide"),
    fields: [text("outcome", "Outcome")],
  },
  // ── More of the deciders' work (read 28 Nov 2026) ────────────────────────
  {
    id: "hall.queue.claims-attention", parity: ["H3", "A5"], path: WORK, power: "admin",
    title: "See quest claims that need attention",
    help: "Finished quest work that has waited too long, or whose payment did not post.",
    synonyms: ["claims attention", "stuck claims"],
    route: GET("/api/admin/quest-claims/attention"),
  },
  {
    id: "hall.queue.resolve-connector", parity: ["H3"], path: WORK, power: "admin",
    title: "Mark a connector proposal as taken",
    help: "Say what became of something a connector proposed.",
    synonyms: ["connector proposal", "resolve proposal"],
    route: POST("/api/agent-proposals/:id/resolve"),
    fields: [text("status", "What became of it")],
  },
  {
    id: "hall.memory.answer-differences", parity: ["H3"], path: REVIEW, power: "intake.moderate",
    title: "Answer the memory's differences",
    help: "Keep the village's side or the memory's, difference by difference.",
    synonyms: ["differences", "sync differences", "keep ours"],
    route: POST("/api/saberra/differences/answer"),
    fields: [text("act", "Keep which side"), list("items", "The differences")],
  },
  {
    id: "hall.memory.undo-differences", parity: ["H3"], path: REVIEW, power: "intake.moderate",
    title: "Undo answers to the memory's differences",
    help: "Take back the answers you gave to the memory's differences.",
    synonyms: ["undo differences", "take back answers"],
    route: POST("/api/saberra/differences/undo"),
  },
]);
