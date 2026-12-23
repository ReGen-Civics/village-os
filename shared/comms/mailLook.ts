/**
 * THE STORED EMAIL LOOK (`brand.theme.email`), MADE SAFE AND WHOLE.
 *
 * Every field is optional: a colour a village leaves blank derives from its
 * site's look, exactly as its letters derive today. What is stored is never
 * trusted. A colour that is not `#rrggbb`, a font stack with a character that
 * could leave a style attribute, or an address outside its one allowed home
 * is dropped, never repaired.
 *
 * LEGIBILITY IS THE PLATFORM'S, as it is on the site: a text colour that does
 * not clear 4.5 to 1 on the ground it sits on is replaced by one that does.
 */
import { inkOn } from "../brandTokens";
import { MAIL_LOOK_COLOURS, type MailLook, type MailLookColour } from "./houseMail";
import { letterPalette } from "./letterFrame";
import { safeUrl } from "./mergeFields";

/** What is stored: `on`, and any of the look's fields as typed. */
export type StoredMailLook = Partial<Record<MailLookColour | "fontBody" | "fontAccent" | "fontsUrl" | "logoUrl" | "footerLine", string>> & { on?: boolean };

const STACK = /^[A-Za-z0-9 ,'-]{1,200}$/;
const FONTS = /^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9=:;,.@&+%_-]{1,400}$/;
const AA = 4.5;

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** A thin line between two things: the paper with a fifth of the band in it. */
function mix(paper: string, band: string): string {
  const at = (hex: string, n: number) => parseInt(hex.slice(1 + n * 2, 3 + n * 2), 16);
  return `#${[0, 1, 2].map((n) => Math.round(at(paper, n) * 0.8 + at(band, n) * 0.2).toString(16).padStart(2, "0")).join("")}`;
}

/** The look a village's emails wear, or null when it has not turned one on. */
export function resolveMailLook(raw: unknown, theme: { seed: string | null; character: string | null }): MailLook | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const s = raw as Record<string, unknown>;
  if (s.on !== true) return null;
  const p = letterPalette(theme.seed, theme.character);
  const d = p.day;
  const base: Record<MailLookColour, string> = {
    ground: d.page, paper: d.card, band: d.band, bandText: "#ffffff", bandAccent: d.bandAccent, ink: d.ink, muted: d.muted,
    link: d.brand, rule: d.bandAccent,
  };
  const c = { ...base };
  for (const k of MAIL_LOOK_COLOURS) {
    const v = text(s[k]).toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(v)) c[k] = v;
  }
  const stack = (k: string, otherwise: string): string => {
    const v = text(s[k]).replace(/"/g, "'");
    return STACK.test(v) ? v : otherwise;
  };
  const bandText = inkOn(c.band, c.bandText, AA);
  const fonts = text(s.fontsUrl);
  const logo = text(s.logoUrl);
  return {
    ...c,
    ink: inkOn(c.paper, c.ink, AA),
    title: inkOn(c.paper, c.band, AA),
    muted: inkOn(c.paper, c.muted, AA),
    link: inkOn(c.paper, c.link, AA),
    bandText,
    button: c.band,
    buttonText: bandText,
    bandAccent: inkOn(c.band, c.bandAccent, 3),
    line: mix(c.paper, c.band),
    // Titles wear the face of the words when the village names one.
    fontTitle: stack("fontBody", p.fontDisplay),
    fontBody: stack("fontBody", p.fontBody),
    fontAccent: stack("fontAccent", "Georgia, 'Times New Roman', serif"),
    fontsUrl: FONTS.test(fonts) ? fonts : null,
    logoUrl: /^https:\/\//i.test(logo) ? safeUrl(logo) : null,
    footerLine: text(s.footerLine).replace(/\s+/g, " ").slice(0, 160),
  };
}
