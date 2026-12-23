import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { Trans, useLingui } from "@lingui/react/macro";
import type { StoredMailLook } from "@shared/comms/mailLook";

type Field = Exclude<keyof StoredMailLook, "on">;

/** What each field of the email look sets: nine colours, then the rest. The compiler holds this to StoredMailLook. */
const FIELD_WORDS: Record<Field, MessageDescriptor> = {
  ground: msg({ message: "Around the email", context: "admin look, what an email colour paints" }),
  paper: msg({ message: "Behind the words", context: "admin look, what an email colour paints" }),
  band: msg({ message: "Bands and titles", context: "admin look, what an email colour paints" }),
  bandText: msg({ message: "Text on the bands", context: "admin look, what an email colour paints" }),
  bandAccent: msg({ message: "Arrow on the button", context: "admin look, what an email colour paints" }),
  ink: msg({ message: "Words", context: "admin look, what an email colour paints" }),
  muted: msg({ message: "Quiet words", context: "admin look, what an email colour paints" }),
  link: msg({ message: "Links and small labels", context: "admin look, what an email colour paints" }),
  rule: msg({ message: "Top band's edge", context: "admin look, what an email colour paints" }),
  logoUrl: msg({ message: "Logo for the bands (https)", context: "admin look, email look field" }),
  footerLine: msg({ message: "Line at the foot", context: "admin look, email look field" }),
  fontBody: msg({ message: "Font stack", context: "admin look, email look field" }),
  fontAccent: msg({ message: "Sign-off font stack", context: "admin look, email look field" }),
  fontsUrl: msg({ message: "Google Fonts address", context: "admin look, email look field" }),
};

/**
 * THE EMAIL LOOK (shared/comms/mailLook.ts), inside Admin's Look panel ("Give every email our own look"). Off,
 * emails stay as the site's colours make them. On, every email the village
 * sends wears one document, and each field left blank follows the site. The
 * sample letters in the Tower show it as people receive it, drawn by the server.
 */
export default function EmailLookFields({ value, onChange }: {
  value: StoredMailLook;
  onChange: (next: StoredMailLook) => void;
}) {
  const { i18n } = useLingui();
  return (
    <div className="mb-5">
      <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
        <input type="checkbox" className="h-6 w-6" checked={value.on === true} onChange={(e) => onChange({ ...value, on: e.target.checked })} />
        <Trans context="admin look: turns the email look on">Give every email our own look</Trans>
      </label>
      <p className="text-xs text-muted-foreground mb-3 max-w-prose">
        <Trans context="admin look: the email look, help">Letters, notices, sign-in codes and receipts all wear it once you save. Colours are six-digit hex codes, and a field left blank follows your site. Text that would be hard to read is adjusted. The sample letters in the Tower show the result.</Trans>
      </p>
      {value.on === true && (
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(FIELD_WORDS) as Field[]).map((key) => (
            <label key={key} className="text-xs text-foreground">
              {i18n._(FIELD_WORDS[key])}
              <input // textbox-ok: a hex colour, an address, a font stack or a short place line
                value={value[key] ?? ""}
                onChange={(e) => onChange({ ...value, [key]: e.target.value.slice(0, 460) })}
                className="w-full border border-border rounded-lg px-2 py-1.5"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
