/**
 * THE FRAME: what every Admin page wears. The header, the language, signing out, search, undo, night and light,
 * the phone's navigation, the sign-in gate and the short view for a steward who is not an admin.
 *
 * These live in the browser or on a member's own doors, so none of them calls an admin route. Each is a read here:
 * a place the search can take a person to.
 */
import { POST, inPlace } from "./types";

export const FRAME_ACTS = inPlace("frame", [
  {
    id: "frame.header.read", parity: ["G2"], tab: "home", power: "admin",
    title: "The Admin header",
    help: "The bar across every Admin page: the building you are in and its room, the language, and your settings.",
    synonyms: ["header", "top bar", "admin bar"],
  },
  {
    id: "frame.language.choose", parity: ["G2"], tab: "home", power: "signed-in",
    title: "Change your language",
    help: "Read the site in another language the village offers. The picker is in the Admin header.",
    synonyms: ["language", "spanish", "english", "translate", "idioma"],
  },
  {
    id: "frame.account.sign-out", parity: ["G2"], tab: "home", power: "signed-in",
    title: "Sign out",
    help: "End your session on this device.",
    synonyms: ["sign out", "log out", "logout", "leave"],
    route: POST("/api/auth/logout"),
  },
  {
    id: "frame.search.open", parity: ["G21"], tab: "home", power: "admin",
    title: "Search Admin",
    help: "Find any Admin page, control or dial by its name. Press Ctrl K anywhere.",
    synonyms: ["search", "find", "ctrl k", "command k", "look up"],
  },
  {
    id: "frame.undo.use", parity: ["G22"], tab: "home", power: "admin",
    title: "Undo",
    help: "Take back the last thing you did in Admin, while Undo is still showing.",
    synonyms: ["undo", "take back", "oops", "revert"],
  },
  {
    id: "frame.theme.choose", parity: ["G2", "G24"], tab: "home", power: "signed-in",
    title: "Light look",
    help: "Turn Admin's light look on or off on this device. The switch is in your settings, top right.",
    synonyms: ["dark mode", "light mode", "night look", "night", "daylight", "theme", "appearance"],
  },
  {
    id: "frame.phone.menu", parity: ["G25"], tab: "home", power: "admin",
    title: "All pages, on a phone",
    help: "Press All pages at the foot of the screen: every page, by its building.",
    synonyms: ["phone", "mobile", "small screen", "menu", "menu button"],
  },
  {
    id: "frame.gate.sign-in", parity: ["G28"], tab: "home", power: "admin",
    title: "The Admin sign-in gate",
    help: "What a person sees when they open Admin without being signed in as an admin.",
    synonyms: ["sign in", "admin login", "gate", "not an admin"],
  },
  {
    id: "frame.steward.view", parity: ["G29"], tab: "home", power: "signed-in",
    title: "Admin for a steward",
    help: "Somebody who holds a power and is not an admin sees the same map, with the buildings their powers open.",
    synonyms: ["steward view", "simple view", "short view", "member view", "read only admin"],
  },
  {
    id: "frame.launch.banner", tab: "home", power: "admin", parity: ["G1"],
    title: "The launch banner",
    help: "A line across Admin about where the village stands on its way to launch.",
    synonyms: ["launch banner", "launch status"],
  },
  {
    id: "frame.help.open", tab: "home", power: "admin", parity: ["G14"],
    title: "What is this room?",
    help: "The quiet line at the head of a room. Press it to read in plain words what the room is for.",
    synonyms: ["help", "what is this", "what is this page", "explain this page"],
  },
  {
    id: "frame.rail.read", tab: "home", power: "admin", parity: ["G26"],
    title: "Every page, by its building",
    help: "Search Admin lists every page by its building before you type a word.",
    synonyms: ["menu", "side menu", "admin menu", "nav", "rail", "all pages"],
  },
]);
