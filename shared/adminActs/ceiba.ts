/**
 * THE CEIBA: the road to launch, then the record of it. The launch requirements and what is done with each, the
 * purpose statement, the test run, the steward list and the vote that starts the Game.
 *
 * Each row's power is what its own handler asks (read on 27 Nov 2026). The vote, the hand-over and every
 * confirmation stay a person's act: the class of each row is computed from the person-only lists.
 */
import { DELETE, GET, POST, PUT, bool, list, long, num, text, inPlace } from "./types";

const ROAD = "/journey-to-launch";

export const CEIBA_ACTS = inPlace("ceiba", [
  {
    id: "ceiba.road.read", parity: ["C1", "C2"], path: ROAD, power: "admin",
    title: "The road to launch",
    help: "Every requirement between here and the vote that starts the Game, in order.",
    synonyms: ["launch", "road to launch", "stones", "checklist", "go live", "journey to launch"],
  },
  {
    id: "ceiba.requirement.confirm", parity: ["C3", "C4"], path: ROAD, power: "admin",
    title: "Mark a launch requirement done, take that back, or decline it",
    help: "Confirm a requirement a person has to attest, take the confirmation back, or decline it on the record.",
    synonyms: ["mark done", "confirm", "un-confirm", "decline requirement", "attest"],
    route: POST("/api/admin/launch/confirm"),
    fields: [text("id", "The requirement"), text("done", "Done, not done, or declined")],
  },
  {
    id: "ceiba.purpose.save", parity: ["F11"], tab: "setup", power: "admin", holder: "story.tell",
    title: "Write the purpose statement",
    help: "The village's own sentence for what it is for.",
    synonyms: ["purpose", "purpose statement", "what we are for", "mission"],
    route: PUT("/api/admin/purpose"),
    fields: [long("statement", "The statement")],
  },
  {
    id: "ceiba.email-plot.read", parity: ["D5", "D6", "D7", "D8", "D9", "D10", "D11"], path: "/setup-game", power: "admin",
    title: "The email plot",
    help: "The steps that get the village's email working, as one plot of the setup garden.",
    synonyms: ["email plot", "set up email", "mail setup"],
  },
  {
    id: "ceiba.test-run.run", parity: ["C7"], path: ROAD, power: "signed-in",
    title: "Run the test run",
    help: "Play a number of moons forward on this village's own settings, as a rehearsal.",
    synonyms: ["test run", "dry run", "rehearse", "simulate", "practice"],
    route: POST("/api/dry-run"),
    fields: [num("moons", "How many moons")],
  },
  {
    id: "ceiba.hand-over.read", parity: ["C8"], path: ROAD, power: "signed-in",
    title: "Hand the powers to the village",
    help: "Pass the founders' powers to the village's roles. It takes two signatures and a waiting time.",
    synonyms: ["hand over", "handover", "pass powers", "two signatures", "stewards"],
    partial: true,
  },
  {
    id: "ceiba.stewards.read", parity: ["C9"], path: ROAD, power: "admin",
    title: "The steward list",
    help: "Who is put forward to hold the village's roles when the Game starts.",
    synonyms: ["steward list", "slate", "stewards", "who will lead"],
  },
  {
    id: "ceiba.vote.start", parity: ["C9"], path: ROAD, power: "founder",
    title: "Start the launch vote",
    help: "Ask the village to start its Game, with the steward list it votes on.",
    synonyms: ["start the vote", "launch vote", "start the game", "propose launch"],
    route: POST("/api/admin/launch/propose"),
    fields: [list("slate", "The steward list")],
  },
  {
    id: "ceiba.canvas.save-season", parity: ["C6", "C13"], path: ROAD, power: "story.tell",
    title: "Write the season on the canvas",
    help: "What the village means to do this season, on its canvas.",
    synonyms: ["canvas", "season canvas", "village canvas", "intentions"],
    route: PUT("/api/canvas/season"),
    partial: true,
  },
  {
    id: "ceiba.canvas.clear-season", parity: ["C6"], path: ROAD, power: "story.tell",
    title: "Clear the season from the canvas",
    help: "Take the season's words off the canvas.",
    synonyms: ["clear canvas", "reset season canvas"],
    route: DELETE("/api/canvas/season"),
  },
  {
    id: "ceiba.import.door", tab: "setup", power: "admin", parity: ["F3"],
    title: "Start from a profile file",
    help: "Bring in a project's profile file at the top of Make this yours. It fills the identity boxes, unsaved.",
    synonyms: ["import", "profile file", "bring in a file"],
    partial: true,
  },
  {
    id: "ceiba.field-notes.read", path: "/setup-game", power: "admin", parity: ["D13"],
    title: "Field notes",
    help: "The setup garden as a plain checklist, for a screen reader or anyone who would sooner read a table.",
    synonyms: ["field notes", "checklist view", "table view"],
  },
  {
    id: "ceiba.claim.village", path: "/claim", power: "anyone", parity: ["H6"],
    title: "Claim the village",
    help: "Make the first founder account of a village that has none yet.",
    synonyms: ["claim", "first founder", "claim the village", "bootstrap"],
    route: POST("/api/admin/bootstrap"),
    partial: true,
  },

  // ── The governance canvas's proposals and its decision matrix (read 28 Nov 2026) ──
  // `refuseReader` and `refuseMatrixWriter` (server/routes/canvasFrames.ts) admit a signed-in member who is not a
  // reader-only account; who may adopt is the canvas's own pen.
  {
    id: "ceiba.canvas.reading", parity: ["C6"], path: ROAD, power: "story.tell",
    title: "Record a reading of the canvas",
    help: "Note where the village stands against its canvas today.",
    synonyms: ["canvas reading", "baseline", "where we stand"],
    route: POST("/api/canvas/readings"),
    partial: true,
  },
  {
    id: "ceiba.canvas.adopt", parity: ["C6"], path: ROAD, power: "member",
    title: "Adopt a canvas suggestion",
    help: "Take a suggestion for the canvas in, or hand it to the village's vote, with a note.",
    synonyms: ["adopt suggestion", "canvas suggestion", "take it in"],
    route: POST("/api/canvas/proposals/:id/adopt"),
    fields: [long("note", "Note")],
  },
  {
    id: "ceiba.canvas.decline", parity: ["C6"], path: ROAD, power: "story.tell",
    title: "Decline a canvas suggestion",
    help: "Say no to a suggestion for the canvas, with a note.",
    synonyms: ["decline suggestion", "turn down canvas"],
    route: POST("/api/canvas/proposals/:id/decline"),
    fields: [long("note", "Note")],
  },
  {
    id: "ceiba.canvas.set-aside", parity: ["C6"], path: ROAD, power: "story.tell",
    title: "Set a canvas suggestion aside",
    help: "Keep a suggestion for later without deciding it.",
    synonyms: ["set aside", "later", "park suggestion"],
    route: POST("/api/canvas/proposals/:id/set-aside"),
    fields: [long("note", "Note")],
  },
  {
    id: "ceiba.matrix.add-row", parity: ["C6"], path: ROAD, power: "member",
    title: "Add a row to the decision matrix",
    help: "A kind of decision, who makes it and how, on the canvas's decision matrix.",
    synonyms: ["decision matrix", "who decides what", "add matrix row"],
    route: POST("/api/canvas/decision-matrix/rows"),
    partial: true,
  },
  {
    id: "ceiba.matrix.edit-row", parity: ["C6"], path: ROAD, power: "member",
    title: "Edit a decision matrix row",
    help: "Change one row of the decision matrix.",
    synonyms: ["edit matrix row", "change who decides"],
    route: PUT("/api/canvas/decision-matrix/rows/:id"),
    partial: true,
  },
  {
    id: "ceiba.matrix.remove-row", parity: ["C6"], path: ROAD, power: "member",
    title: "Remove a decision matrix row",
    help: "Take one row off the decision matrix.",
    synonyms: ["remove matrix row", "delete matrix row"],
    route: DELETE("/api/canvas/decision-matrix/rows/:id"),
  },
  {
    id: "ceiba.canvas.moon-gathering", parity: ["C6"], path: ROAD, power: "event.manage",
    title: "Set the Moon gathering",
    help: "Put the gathering where the village revisits its canvas on the calendar.",
    synonyms: ["moon gathering", "revisit gathering", "canvas gathering"],
    route: POST("/api/canvas/moon/gathering"),
    partial: true,
  },
  {
    id: "ceiba.canvas.pick-resource", parity: ["C6"], path: ROAD, power: "story.tell",
    title: "Pick a resource for the village's list",
    help: "Put a resource on the canvas's list for the whole village.",
    synonyms: ["resource pick", "add resource", "village resources"],
    route: POST("/api/canvas/resource-picks"),
    fields: [text("resourceKey", "The resource"), bool("forVillage", "For the whole village")],
  },
  {
    id: "ceiba.canvas.unpick-resource", parity: ["C6"], path: ROAD, power: "story.tell",
    title: "Take a resource off the village's list",
    help: "Remove a resource from the canvas's list.",
    synonyms: ["remove resource", "unpick resource"],
    route: DELETE("/api/canvas/resource-picks/:key"),
  },

  // ── Handing powers to the village, from the launch page ──────────────────
  // `standing` in server/routes/stewardHandover.ts lets a founder steward act; anybody else is refused.
  {
    id: "ceiba.powers.hand-over-read", parity: ["C8"], path: ROAD, power: "signed-in",
    title: "See which powers can go to the village",
    help: "The powers the founders may hand to the village, and who must sign.",
    synonyms: ["hand over powers", "powers to village", "signers"],
    route: GET("/api/governance/powers/hand-to-village"),
  },
  {
    id: "ceiba.powers.hand-over", parity: ["C8"], path: ROAD, power: "signed-in",
    title: "Hand powers to the village",
    help: "Sign the powers you chose over to the village. A power only a mature village holds asks you to confirm again.",
    synonyms: ["hand to village", "give powers", "sign over"],
    route: POST("/api/governance/powers/hand-to-village"),
    fields: [list("capabilities", "The powers"), bool("confirm", "Confirmed"), bool("confirmMature", "Confirmed for a mature village")],
  },
  {
    id: "ceiba.powers.stop-cooling", parity: ["C8"], path: ROAD, power: "signed-in",
    title: "Stop a power's cooling period",
    help: "End the wait on a power that is passing to the village, with a reason.",
    synonyms: ["stop cooling", "cooling period", "stop hand over"],
    route: POST("/api/governance/powers/hand-to-village/cooling/:capability/stop"),
    fields: [long("reason", "Why")],
  },
]);
