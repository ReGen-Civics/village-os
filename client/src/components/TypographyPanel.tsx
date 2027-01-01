import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { announceThemeChange } from "@/lib/liveTheme";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import { changedKeys } from "@/lib/unsavedChanges";
import { FONT_CATALOG, offeringsFor, type FontRole } from "@shared/fontCatalog";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

/** The four roles an uploaded face can fill (server/lib/brandFonts.ts, gap G2). */
const UPLOAD_ROLES = ["display", "body", "accent", "label"] as const;
type UploadRole = (typeof UPLOAD_ROLES)[number];

/**
 * Admin → Make This Yours → Typography.
 *
 * Two doors, honestly labelled:
 *
 *  1. THE CATALOGUE — every offering is OFL and self-hosted (bundled woff2,
 *     shared/fontCatalog.ts), so choosing one is always legally safe and
 *     always fast. Each option previews in its own face: a font picker whose
 *     names render in the default font is asking for a decision blind.
 *
 *  2. THE UPLOAD — for a village whose identity needs its own face. Behind a
 *     licence acknowledgment that gates the SERVER, not just this checkbox:
 *     "free to download" almost never includes web embedding, and the
 *     platform's own first heading font arrived from a free-fonts aggregator
 *     with no licence at all. The village that chooses a font carries its
 *     licence — the ack records who accepted that, and when.
 *
 * Self-contained on purpose: SetupWizard is a large component in a file
 * another workstream edits; this panel loads and saves the brand document
 * itself so the mount is one import and one JSX line.
 */

const ROLE_LABELS: Record<FontRole, { title: MessageDescriptor; hint: MessageDescriptor }> = {
  display: {
    title: msg({ message: "Headings", context: "admin typography: the role an uploaded font fills" }),
    hint: msg({ message: "The village's voice at full volume.", context: "admin typography: what the headings font is for" }),
  },
  body: {
    title: msg({ message: "Body text", context: "admin typography: the role an uploaded font fills" }),
    hint: msg({ message: "Paragraphs, forms, the long middle of every page.", context: "admin typography: what the body font is for" }),
  },
  accent: {
    title: msg({ message: "Accent", context: "admin typography: the role an uploaded font fills" }),
    hint: msg({ message: "Handwritten moments: quotes, celebrations.", context: "admin typography: what the accent font is for" }),
  },
};

const ROLE_FIELDS: Record<FontRole, "fontDisplay" | "fontBody" | "fontAccent"> = {
  display: "fontDisplay",
  body: "fontBody",
  accent: "fontAccent",
};

const FONT_KEYS = ["fontDisplay", "fontBody", "fontAccent"] as const;

interface ThemeFields {
  fontDisplay?: string;
  fontBody?: string;
  fontAccent?: string;
  fontFaceName?: string;
  fontFaceUrl?: string;
  fontLicenceAck?: { family: string; by: string; at: string };
  fontFaces?: Array<{ family: string; url: string; role: UploadRole; weight: string }>;
}

export default function TypographyPanel({ password }: { password: string }) {
  const [theme, setTheme] = useState<ThemeFields | null>(null);
  /** The three font fields as the server last had them, so the bar knows what changed. */
  const [saved, setSaved] = useState<ThemeFields | null>(null);
  const [uploading, setUploading] = useState(false);
  const [family, setFamily] = useState("");
  const [ack, setAck] = useState(false);
  const [uploadRole, setUploadRole] = useState<UploadRole>("display");
  const [weight, setWeight] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const { t } = useLingui();
  const roleWords: Record<UploadRole, string> = {
    display: t({ message: "Headings", context: "admin typography: the role an uploaded font fills" }),
    body: t({ message: "Body text", context: "admin typography: the role an uploaded font fills" }),
    accent: t({ message: "Accent", context: "admin typography: the role an uploaded font fills" }),
    label: t({ message: "Labels", context: "admin typography: the role an uploaded font fills" }),
  };

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/brand", { headers: { Authorization: `Bearer ${password}` } });
      const data = await res.json();
      setTheme(data.brand?.theme ?? {});
      setSaved(data.brand?.theme ?? {});
    } catch {
      toast.error(t({ message: "Could not load typography", context: "TypographyPanel, toast" }));
    }
  }, [password]);

  useEffect(() => { load(); }, [load]);

  // SENDS ONLY ITS OWN THREE FIELDS. The server merges `theme` key by key, and
  // this panel loads the whole theme once, when the page opens. Posting that
  // whole copy back wrote every field it held at load time over whatever the
  // Look panel beside it had saved since, so a founder who saved their colour
  // and then their fonts lost the colour without a word (found in production, 2026-10-14).
  // The Look panel already sends only its own fields; this one now does too.
  const save = async (next: ThemeFields): Promise<SaveResult> => {
    try {
      const res = await fetch("/api/admin/brand", {
        method: "PUT",
        headers: { Authorization: `Bearer ${password}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          theme: { fontDisplay: next.fontDisplay ?? "", fontBody: next.fontBody ?? "", fontAccent: next.fontAccent ?? "" },
        }),
      });
      if (!res.ok) return { ok: false, reason: t({ message: "The server did not accept the typography.", context: "admin typography, a save the server refused" }) };
      const data = await res.json();
      setTheme(keepTyped<ThemeFields | null>(next, data.brand?.theme ?? next));
      setSaved(data.brand?.theme ?? next);
      announceThemeChange();
      return { ok: true };
    } catch {
      return { ok: false, reason: t({ message: "The save could not reach the server.", context: "admin typography, a save that got no answer" }) };
    }
  };

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return toast.error(t({ message: "Choose a font file first (.woff2 is best)", context: "TypographyPanel, toast" }));
    if (!family.trim()) return toast.error(t({ message: "Name the font, using the family name from its licence", context: "TypographyPanel, toast" }));
    if (!ack) return toast.error(t({ message: "Please confirm the web-embedding licence first", context: "TypographyPanel, toast" }));
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("family", family.trim());
      form.append("licenceAck", "true");
      form.append("role", uploadRole);
      if (weight.trim()) form.append("weight", weight.trim());
      const res = await fetch("/api/admin/brand/font", {
        method: "POST",
        headers: { Authorization: `Bearer ${password}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? t({ message: "Upload failed", context: "admin typography, a font upload failed" }));
      toast.success(t`"${data.family}" uploaded and set as the ${roleWords[uploadRole]} face`);
      setFamily("");
      setAck(false);
      if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (e: any) {
      toast.error(e.message || t({ message: "Upload failed", context: "admin typography, a font upload failed" }));
    }
    setUploading(false);
  };

  if (!theme) return null;

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6 mt-6">
      <h3 className="font-semibold text-gray-900 mb-1"><Trans context="library, look and names: a part">Fonts</Trans></h3>
      <p className="text-xs text-muted-foreground mb-4">
        <Trans context="TypographyPanel, p">Every catalogue font is self-hosted and licensed for the web (SIL Open Font License), so
        choosing one is always safe. Changes apply live, no deploy.
      </Trans></p>

      <div className="grid md:grid-cols-3 gap-4 mb-6">
        {(Object.keys(ROLE_LABELS) as FontRole[]).map((role) => {
          const field = ROLE_FIELDS[role];
          const current = theme[field] || "";
          const options = offeringsFor(role);
          const matched = options.find((o) => o.stack === current);
          const roleTitle = i18n._(ROLE_LABELS[role].title);
          return (
            <div key={role}>
              <label className="block text-sm font-medium text-gray-900">{roleTitle}</label>
              <p className="text-xs text-muted-foreground mb-1.5">{i18n._(ROLE_LABELS[role].hint)}</p>
              <select
                value={matched?.id ?? (current ? "__custom" : "__default")}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "__default") setTheme({ ...theme, [field]: "" });
                  else {
                    const chosen = options.find((o) => o.id === v);
                    if (chosen) setTheme({ ...theme, [field]: chosen.stack });
                  }
                }}
                className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-2 bg-white"
              >
                <option value="__default">{t({ message: "Platform default", context: "admin typography, the choice that leaves a font role to the platform" })}</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>{o.family} · {o.hint}</option>
                ))}
                {/* An uploaded face or hand-edited stack that matches no offering. */}
                {current && !matched && <option value="__custom">{t({ message: `Custom: ${current.slice(0, 40)}`, context: "admin typography, a font stack that matches no offering" })}</option>}
              </select>
              {/* Or the stack itself, typed (gap G2): an uploaded face first, then
                  its fallbacks. The server keeps only what a stack is made of. */}
              <input
                value={current}
                onChange={(e) => setTheme({ ...theme, [field]: e.target.value.slice(0, 300) })}
                placeholder={t({ message: "or type a stack", context: "admin typography: a typed font stack field" })}
                aria-label={t({ message: `${roleTitle}: the font stack, typed`, context: "admin typography: the stack of a role, typed by hand" })}
                className="mt-1.5 w-full text-xs border border-border rounded-lg px-2 py-1.5 font-mono"
              />
              {/* Preview in the actual face — the fonts are bundled, so this renders truthfully. */}
              <p
                className="mt-1.5 text-base text-gray-700 truncate"
                style={{ fontFamily: current || undefined }}
                aria-hidden="true"
              >
                <Trans context="TypographyPanel, p">A village worth co-creating
              </Trans></p>
            </div>
          );
        })}
      </div>

      <SaveBar
        count={changedKeys(saved as Record<string, unknown>, theme as Record<string, unknown>, FONT_KEYS).length}
        onSave={() => save(theme)}
        onDiscard={() => setTheme(saved)}
        what="the typography"
      />

      <div className="border-t border-gray-100 mt-6 pt-5">
        <h4 className="text-sm font-medium text-gray-900 mb-1"><Trans context="TypographyPanel, h4">Bring your own font</Trans></h4>
        <p className="text-xs text-muted-foreground mb-3">
          <Trans context="TypographyPanel, p">For a face that isn't in the catalogue. Upload the font file itself (.woff2 is smallest and best;
          .woff, .ttf and .otf also work). It's stored with your deployment and set as the face for the role you pick,
          one face per role.
        </Trans></p>
        {theme.fontFaces?.length ? (
          <ul className="text-xs text-muted-foreground mb-3 bg-muted rounded-lg px-3 py-2 list-none">
            {theme.fontFaces.map((f) => (
              <li key={f.role}>
                {roleWords[f.role] ?? f.role}: <span className="font-medium">{f.family}</span> ({f.weight})
              </li>
            ))}
          </ul>
        ) : null}
        {!theme.fontFaces?.length && theme.fontFaceName && theme.fontFaceUrl && (
          <p className="text-xs text-gray-600 mb-3 bg-gray-50 rounded-lg px-3 py-2">
            <Trans context="admin typography, the custom face now active">Active custom face:</Trans> <span className="font-medium">{theme.fontFaceName}</span>
            {theme.fontLicenceAck && (
              <span className="text-muted-foreground"> <Trans context="TypographyPanel, span">· licence confirmed by {theme.fontLicenceAck.by} on {theme.fontLicenceAck.at.slice(0, 10)}</Trans></span>
            )}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <input
            value={family}
            onChange={(e) => setFamily(e.target.value)}
            placeholder={t({ message: "Font name, e.g. \"Serenity\"", context: "TypographyPanel, placeholder" })}
            className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 w-48"
          />
          <select
            value={uploadRole}
            onChange={(e) => setUploadRole(e.target.value as UploadRole)}
            aria-label={t({ message: "The role this font fills", context: "admin typography: upload role picker" })}
            className="text-sm border border-border rounded-lg px-2.5 py-2 bg-card"
          >
            {UPLOAD_ROLES.map((r) => (
              <option key={r} value={r}>{roleWords[r]}</option>
            ))}
          </select>
          <input
            value={weight}
            onChange={(e) => setWeight(e.target.value.slice(0, 7))}
            placeholder={t({ message: "weights, e.g. 400 or 100 900", context: "admin typography: the weight range an uploaded font covers" })}
            aria-label={t({ message: "The weights this file covers", context: "admin typography: the weight range an uploaded font covers" })}
            className="text-sm border border-border rounded-lg px-2.5 py-2 w-48"
          />
          <input ref={fileRef} type="file" accept=".woff2,.woff,.ttf,.otf" className="text-xs text-gray-600" />
          <button
            onClick={upload}
            disabled={uploading}
            className="px-3 py-2 bg-white border border-gray-200 text-teal-deep rounded-lg text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
          >
            {uploading ? t({ message: "Uploading...", context: "admin typography, upload button while it runs" }) : t({ message: "Upload & activate", context: "admin typography, the upload button" })}
          </button>
        </div>
        <label className="flex items-start gap-2 text-xs text-gray-600">
          {/* The confirmation is the name. What counts as a web licence is a
              description: useful, and too long to hear before every tick. */}
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5"
            aria-label={t({ message: "I confirm this project holds a licence to embed this font on the web.", context: "TypographyPanel, aria-label" })}
            aria-describedby="font-licence-hint" />
          <span>
            <Trans context="TypographyPanel, span">I confirm this project holds a licence to embed this font on the web. <span id="font-licence-hint" className="text-muted-foreground">
            ("Free to download" usually covers desktop use only. Web embedding is a separate right.
            Fonts from Google Fonts / Fontsource are OFL and always fine.)</span></Trans>
          </span>
        </label>
      </div>
    </div>
  );
}
