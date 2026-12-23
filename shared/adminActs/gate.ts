/**
 * THE GATE: people. Who is here, what they may do, the roles on the chart and who holds them, power groups, the
 * handover of powers, and voting weights.
 *
 * Each row's power is what its own handler asks (read on 27 Nov 2026). Every act about a person is a person's
 * press: the class of each row is computed from the person-only lists, never typed here.
 */
import { DELETE, POST, PUT, bool, choice, date, list, long, num, person, role, text, inPlace } from "./types";

export const GATE_ACTS = inPlace("gate", [
  // ── Portal visitors and invitations ──────────────────────────────────────
  {
    id: "gate.visitors.invite", tab: "portal-visitors", power: "intake.moderate", also: ["member.vouch"],
    title: "Invite a portal visitor",
    help: "Send a visitor an invitation to make an account. The invitation is your vouch for them.",
    synonyms: ["invite", "invitation", "portal visitor", "send invite"],
    route: POST("/api/admin/entrance/entries/:id/invite"),
  },
  {
    id: "gate.visitors.export", tab: "portal-visitors", power: "intake.moderate",
    title: "Download the portal visitors list",
    help: "A spreadsheet of everyone who entered the portal.",
    synonyms: ["export visitors", "csv", "download", "spreadsheet"],
    route: { method: "GET", path: "/api/admin/entrance/entries.csv" },
  },
  {
    id: "gate.visitors.clear", tab: "portal-visitors", power: "intake.moderate",
    title: "Clear the portal visitors list",
    help: "Remove the recorded visitors from the list.",
    synonyms: ["clear visitors", "delete visitors", "empty list"],
    route: DELETE("/api/admin/entrance/entries"),
  },
  {
    id: "gate.visitors.sync", tab: "portal-visitors", power: "intake.moderate",
    title: "Send portal visitors to the mailing list",
    help: "Push the visitors who asked to keep in touch to the village's mailing list now.",
    synonyms: ["sync", "mailing list", "brevo", "keep in touch"],
    route: POST("/api/admin/entrance/sync"),
    // No email goes out. Visitors' contact details go to the outside mailing list service (`syncToBrevo`, server/lib/portalSync.ts).
    personPresses: true, because: "sending",
    tells: {
      notices: [], leaves: ["contacts"],
      line: "Nobody gets a notice and no email goes out. The email address and name of up to 200 visitors who asked for updates go to the village's mailing list service, with their interest and their WhatsApp number where they gave one.",
    },
    moves: { sources: [] },
  },
  {
    id: "gate.invitations.promote", tab: "portal-visitors", power: "member.superVouch",
    title: "Let in visitors who asked for an invitation",
    help: "Admit the visitors you selected as members, on your own vouch.",
    synonyms: ["invitation requests", "admit", "let in", "super vouch", "approve visitor"],
    route: POST("/api/admin/visitors/invitations/promote"),
    partial: true,
  },
  {
    id: "gate.invitations.decline", tab: "portal-visitors", power: "member.superVouch",
    title: "Decline a request for an invitation",
    help: "Say no to a visitor who asked for an invitation, with a few words.",
    synonyms: ["decline invitation", "refuse visitor", "say no"],
    route: POST("/api/admin/visitors/invitations/decline"),
    fields: [long("words", "What you tell them")],
    partial: true,
  },
  {
    id: "gate.vouches.vouch", parity: ["A3"], path: "/profile", power: "member.vouch",
    title: "Vouch for somebody",
    help: "Say you know a person, on their profile. Enough vouches make them a member. A vouch cannot be taken back.",
    synonyms: ["vouch", "vouches", "know them", "sponsor"],
    route: POST("/api/members/:id/vouch"),
  },
  {
    id: "gate.vouches.super-vouch", parity: ["A3"], path: "/profile", power: "member.superVouch",
    title: "Admit somebody outright",
    help: "Make a person a member on your word alone, without the vouches the village asks for.",
    synonyms: ["super vouch", "admit", "steward vouch", "skip vouches"],
    route: POST("/api/members/:id/super-vouch"),
  },

  {
    id: "gate.power-affinity.set", tab: "setup", setting: "look.characters", power: "org.declare", parity: ["F30"],
    title: "Set which characters a power suits",
    help: "The kinds of character each power is linked with, beside the characters themselves.",
    synonyms: ["power affinity", "characters and powers", "affinity"],
    route: PUT("/api/admin/power-affinity/:key"),
    fields: [list("classes", "Kinds of character")],
  },
]);
