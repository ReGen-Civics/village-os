/**
 * THE FIRE: where you decide. The review list and what is decided from it (moved from the Hall in 6B, ids unchanged),
 * then today: what needs a person now, and the switches Home keeps on this device.
 *
 * Today's rows write nothing to the server: Home reads lists the other places own, and its switches live in the browser
 * (client/src/components/admin/HomeBase.tsx, AdminFeel.tsx).
 */
import { POST, PUT, choice, list, long, text, inPlace } from "./types";

const REVIEW = "/admin/review";
const CHANGES = "/admin/proposals";
/**
 * The approvals desk's connector group (the lead, 8 Dec 2026): the Held room retired into it, so what is held, and
 * letting it through or clearing it, are pressed there.
 */
const HELD_DESK = "/governance/work#group-connector";

export const FIRE_ACTS = inPlace("fire", [
  // ── The review list, the connector's changes, and what is decided here (6B; Rye, 29 Nov 2026: "the Fire weaves in
  // everything that's in the Hall right now"; and, 30 Nov, "Go with the rest of your suggestions", which took the
  // inventory's Q11 and Q12: publishing an org chart draft is the Fire's act, drafting stays in the Hall, and the Fire
  // opens to the holders of the placing and people powers, each seeing only their own rows). Ids unchanged: an id is an
  // address (shared/adminActs/frozenIds.ts).
  {
    id: "hall.review.waiting", parity: ["B2"], path: REVIEW, power: "signed-in",
    title: "Review: what is waiting",
    help: "Every queue as one list: what waits on you to decide, oldest first.",
    synonyms: ["review", "waiting", "queue", "inbox", "decide", "to review"],
  },
  {
    id: "hall.review.held", parity: ["B5"], path: HELD_DESK, power: "admin",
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
    id: "hall.changes.release-held", parity: ["B5"], path: HELD_DESK, power: "admin",
    title: "Release a held change",
    help: "Let a held change go ahead.",
    synonyms: ["release", "unhold", "let through"],
    route: POST("/api/admin/proposals/held/:id/release"),
  },
  {
    id: "hall.changes.clear-held", parity: ["B5"], path: HELD_DESK, power: "admin",
    title: "Clear a held change",
    help: "Drop a held change without applying it.",
    synonyms: ["clear held", "drop held", "remove held"],
    route: POST("/api/admin/proposals/held/:id/clear"),
  },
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

  // ── Fixes & features: the board of every report (docs/FIX_DESK_SPEC.md section 7; Rye, 4 Dec 2026: "if not it waits
  // in a fixes and features queue in the fire in admin."). On the Feedback tab's address, which in the garden opens the
  // board (fire/place.ts `serves`) and outside it the old tab. Setting a status stays `hall.feedback.set-status`.
  {
    id: "fire.fixes.accept", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Accept a fix or feature report",
    help: "Accept a waiting report in one press. It becomes a work order while the fix desk is on. A red report is accepted only by a founder. The reporter is told.",
    synonyms: ["accept report", "accept fix", "accept feature", "fixes and features", "bug report", "approve fix", "fix desk"],
    route: POST("/api/admin/feedback/:id/accept"),
  },
  {
    id: "fire.fixes.requeue", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Build a report again",
    help: "Send a fix that came back (its reporter said it is not fixed yet, or a builder gave it up) to be built again, in one press. Only while the fix desk is on. A red report only by a founder. The reporter is told.",
    synonyms: ["build it again", "requeue", "try again", "not fixed", "reopened", "gave up", "fixes and features"],
    route: POST("/api/admin/feedback/:id/requeue"),
  },
  {
    // The builder's before and after pictures (docs/FIX_DESK_SPEC.md 7b). The server takes it from a person only, and an
    // admin only: no holder, since the pictures it judges load for admins alone (decision C, 4 Dec 2026).
    id: "fire.fixes.review", tab: "feedback", power: "admin",
    title: "Say whether a builder's fix looks right",
    help: "Look at the builder's before and after pictures on a report being built, then press Looks right, or Not yet with one sentence. The builder reads it, and so does anyone reading the public issue on GitHub, so leave out anyone's name. It decides nothing else: landing the work is a separate step.",
    synonyms: ["looks right", "not yet", "before and after", "pictures", "screenshots", "review the fix", "approve fix", "fixes and features"],
    route: POST("/api/admin/feedback/:id/review"),
    fields: [choice("verdict", "What you saw", ["looks_right", "not_yet"]), long("note", "One sentence for the builder")],
  },
  {
    id: "fire.fixes.watch-seen", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Say you have seen a fix's error warning",
    help: "A fix's page had more errors in people's browsers after it went live, and its card says so. Press Seen once you have looked: the warning goes and is not raised again for that fix. Nothing is reverted; a person decides.",
    synonyms: ["seen", "errors rose", "fix made it worse", "warning", "crashes after fix", "fixes and features"],
    route: POST("/api/admin/feedback/:id/watch-seen"),
  },
  {
    id: "fire.fixes.ask", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Ask the reporter a question",
    help: "Send the person who reported a fix or feature a question. They read it in their notifications and answer on the page they reported from.",
    synonyms: ["ask reporter", "question", "more detail", "clarify report", "fixes and features"],
    route: POST("/api/admin/feedback/:id/ask"),
    fields: [long("body", "Your question to the reporter")],
  },
  {
    id: "fire.fixes.decline", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Decline a report with a sentence",
    help: "Decline a fix or feature report and write the sentence the reporter reads. Left empty, they read the usual line.",
    synonyms: ["decline report", "reject fix", "say no", "won't fix", "fixes and features"],
    route: PUT("/api/admin/feedback/:id"),
    fields: [text("status", "Status"), long("reply", "The sentence the reporter will read")],
  },
  {
    id: "fire.fixes.same-as", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Mark a report as the same as another",
    help: "Link a report to the open report it repeats, so they are decided once and every reporter hears with the first.",
    synonyms: ["duplicate", "same as", "repeat", "merge reports", "link report"],
    route: PUT("/api/admin/feedback/:id"),
    fields: [text("duplicateOf", "The report it repeats")],
  },
  {
    id: "fire.fixes.lane", tab: "feedback", power: "admin", holder: "intake.moderate",
    title: "Correct a report's lane",
    help: "Set a report's lane to green, yellow or red, and edit its work order. Only a founder may move a report out of red.",
    synonyms: ["lane", "green", "yellow", "red", "judge", "work order", "triage"],
    route: PUT("/api/admin/feedback/:id"),
    fields: [choice("judgeLane", "The lane", ["green", "yellow", "red"]), long("workBrief", "The work order a builder reads")],
  },

  // ── Today ───────────────────────────────────────────────────────────────
  {
    id: "fire.today.needs-you", parity: ["A1", "G30", "G31"], tab: "home", power: "admin",
    title: "What needs you now",
    help: "The one next thing waiting on you, and where to go for it.",
    synonyms: ["needs you", "waiting on me", "to do", "next step", "today", "inbox"],
  },
  {
    id: "fire.today.role-applications", parity: ["A1", "G30"], tab: "home", power: "admin",
    title: "Role proposals waiting",
    help: "Role applications that wait for an answer. They are listed on Home and never folded into a count.",
    synonyms: ["applications", "applicants", "role applications", "who applied"],
  },
  {
    id: "fire.today.all-clear", parity: ["G7"], tab: "home", power: "admin",
    title: "The all-clear line",
    help: "What Home says when nothing is waiting on you.",
    synonyms: ["all clear", "nothing waiting", "done for today"],
  },
  {
    id: "fire.today.week", parity: ["G8"], tab: "home", power: "admin",
    title: "This week's count",
    help: "How many things you handled this week, kept on this device.",
    synonyms: ["this week", "weekly recap", "handled"],
  },
  {
    id: "fire.today.start-page", parity: ["G11"], tab: "home", power: "admin",
    title: "Open on the Fire instead of the grounds",
    help: "Where Admin opens on this device: the map of the village, or the Fire's Today. The box is under On this device, at the foot of the Fire's home.",
    synonyms: ["start page", "home page", "open on", "landing page"],
  },
  {
    id: "fire.today.device-switches", parity: ["G9", "G10"], tab: "home", power: "admin",
    title: "On this device",
    help: "The switches for the tour, the gentle quests, the weekly line and the short menu. Kept on this device only.",
    synonyms: ["device", "tour", "gentle quests", "simple menu", "show everything"],
  },
  {
    id: "fire.today.tour", parity: ["G5"], tab: "home", power: "admin",
    title: "The short tour",
    help: "Five steps through Admin for somebody new. It can be played again from Home.",
    synonyms: ["tour", "walk through", "getting started", "replay tour"],
  },
  {
    id: "fire.today.gentle-quests", parity: ["G6"], tab: "home", power: "admin",
    title: "Gentle quests",
    help: "A few optional first things to try in Admin, shown on Home.",
    synonyms: ["gentle quests", "first things to try", "starter quests"],
  },
  {
    id: "fire.today.areas", parity: ["A1", "G33"], tab: "home", power: "admin",
    title: "The six areas",
    help: "Every Admin page, grouped into six plain areas on Home.",
    synonyms: ["areas", "sections", "all pages", "map of admin"],
  },
  {
    id: "fire.today.inbox", tab: "home", power: "admin", parity: ["G32"],
    title: "Everything people sent, in one list",
    help: "What people sent that still waits, gathered into one list on Home.",
    synonyms: ["unified inbox", "inbox", "everything waiting", "one list"],
  },
]);
