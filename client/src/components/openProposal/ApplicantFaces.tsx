/**
 * AN APPLICANT'S PHOTO AND SOCIAL LINKS (the lead, 8 Dec 2026, item 2.1; the contract is shared/applicantPhoto.ts).
 *
 *   PhotoAndSocialsFields   on the open form: one photo, shrunk in the browser before it is sent, and up to four
 *                           https social links, with the data promise under them
 *   FacesView               on the proposal's page, for the people who decide it: the photo and the links, or
 *                           "not given" for each
 *   useApplicantPhoto       the Gate board's read of a photo through its own door, as a local address for an <img>
 *
 * Both are optional, and the form says that leaving them out never counts against anyone. A link is drawn as text the
 * decider chooses to open, in a new tab, with no referrer and no opener: the page never fetches or previews it.
 */
import { useEffect, useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { Camera, Link2, Plus, X } from "lucide-react";
import {
  APPLICANT_PHOTO_ACCEPT,
  APPLICANT_PHOTO_MAX_BYTES,
  APPLICANT_PHOTO_MAX_EDGE,
  APPLICANT_SOCIALS_MAX,
  socialName,
} from "@shared/applicantPhoto";

/** The address bar's own prefix, the same in every language. */
const HTTPS = "https://";
import { PROPOSAL_LINK_URL_MAX, safeHttpsUrl } from "@shared/proposalAttachments";
import { prepareImageForUpload } from "@/lib/imagePrep";

const FIELD = "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const SMALL_BUTTON =
  "inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-semibold text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export { socialsToSend } from "@shared/applicantPhoto";

/** Whether a picked file can be a photo at all, by the browser's own word. The server reads the bytes. */
export const looksLikePhoto = (f: File): boolean => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);

/** A local address for a file or blob, let go when it changes or the part unmounts. */
function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob || typeof URL.createObjectURL !== "function") {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function PhotoAndSocialsFields({
  photo,
  onPhoto,
  socials,
  onSocials,
  kept = null,
  invalid,
}: {
  photo: File | null;
  onPhoto: (next: File | null) => void;
  socials: string[];
  onSocials: (next: string[]) => void;
  /** A sent application's own photo, being changed (the lead, 8 Dec 2026): kept, or to come off when they save. */
  kept?: { off: boolean; onOff: (off: boolean) => void } | null;
  /** The server's refusal, when it is about these fields. */
  invalid?: { field: "photo" | "socials"; message: string } | null;
}) {
  const { t } = useLingui();
  const ids = useId();
  const preview = useObjectUrl(photo);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const rows = socials.length ? socials : [""];
  const setRow = (i: number, next: string) => onSocials(rows.map((r, k) => (k === i ? next : r)));
  const mb = APPLICANT_PHOTO_MAX_BYTES / 1024 / 1024;

  const pick = async (file: File | undefined) => {
    setProblem("");
    if (!file) return;
    if (!looksLikePhoto(file)) return setProblem(t({ message: "Choose a photo saved as JPG, PNG or WebP.", context: "open proposal photo: a file that is not a photo" }));
    setBusy(true);
    try {
      // Shrunk in the browser first; the helper hands the original back whenever it cannot do better (lib/imagePrep.ts).
      const prepared = await prepareImageForUpload(file, { maxEdge: APPLICANT_PHOTO_MAX_EDGE });
      if (prepared.file.size > APPLICANT_PHOTO_MAX_BYTES) return setProblem(t({ message: `Choose a photo of ${mb} MB or less.`, context: "open proposal photo: too big" }));
      onPhoto(prepared.file);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5" data-applicant-faces="">
      <fieldset className="grid gap-3" aria-invalid={invalid?.field === "photo" || !!problem || undefined}>
        <legend className="mb-1 text-sm font-semibold text-card-foreground">{t({ message: "A photo of you (optional)", context: "open proposal photo" })}</legend>
        <p className="text-sm text-muted-foreground">
          {t({ message: "A clear photo of your face helps the people reviewing remember you after a call. Only they see it. No AI looks at it.", context: "open proposal photo" })}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {preview ? (
            <img src={preview} alt={t({ message: "The photo you chose", context: "open proposal photo preview" })} className="h-20 w-20 rounded-full border border-border object-cover" data-photo-preview="" />
          ) : null}
          <label className={`${SMALL_BUTTON} w-fit cursor-pointer`} htmlFor={`${ids}-photo`}>
            <Camera className="h-4 w-4" aria-hidden="true" />
            {busy
              ? t({ message: "Getting it ready…", context: "open proposal photo: shrinking the photo" })
              : photo || (kept && !kept.off)
                ? t({ message: "Choose another", context: "open proposal photo" })
                : t({ message: "Choose a photo", context: "open proposal photo" })}
          </label>
          <input
            id={`${ids}-photo`}
            type="file"
            className="sr-only"
            accept={APPLICANT_PHOTO_ACCEPT}
            disabled={busy}
            data-photo-input=""
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {photo ? (
            <button type="button" className={SMALL_BUTTON} onClick={() => onPhoto(null)} data-photo-remove="">
              <X className="h-4 w-4" aria-hidden="true" />
              {t({ message: "Remove the photo", context: "open proposal photo" })}
            </button>
          ) : null}
        </div>
        {kept && !photo ? (
          <div className="flex flex-wrap items-center gap-3" data-photo-kept={kept.off ? "off" : "kept"}>
            <p className="text-sm text-foreground">
              {kept.off
                ? t({ message: "Your photo comes off when you save.", context: "open proposal photo: changing a sent application, the photo taken off" })
                : t({ message: "The photo you sent stays. Choose another to put in its place.", context: "open proposal photo: changing a sent application" })}
            </p>
            <button type="button" className={SMALL_BUTTON} onClick={() => kept.onOff(!kept.off)} data-photo-kept-toggle="">
              {kept.off
                ? t({ message: "Keep it", context: "open proposal photo: changing a sent application, undo taking it off" })
                : t({ message: "Take it off", context: "open proposal photo: changing a sent application" })}
            </button>
          </div>
        ) : null}
        {problem || invalid?.field === "photo" ? (
          <p className="text-sm text-destructive" role="alert" data-photo-problem="">
            {problem || invalid?.message}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="grid gap-3" aria-invalid={invalid?.field === "socials" || undefined}>
        <legend className="mb-1 text-sm font-semibold text-card-foreground">{t({ message: "Your social media (optional)", context: "open proposal social links" })}</legend>
        <p className="text-sm text-muted-foreground">{t({ message: `Up to ${APPLICANT_SOCIALS_MAX} links, each starting with https://. We never open them for you.`, context: "open proposal social links" })}</p>
        {rows.map((r, i) => {
          const bad = r.trim() !== "" && !safeHttpsUrl(r.trim());
          const n = i + 1;
          return (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" data-social-row={i}>
              <input
                type="url"
                inputMode="url"
                aria-label={t({ message: `Social link ${n}`, context: "open proposal social links" })}
                placeholder={HTTPS}
                value={r}
                maxLength={PROPOSAL_LINK_URL_MAX}
                onChange={(e) => setRow(i, e.target.value)}
                className={FIELD}
                aria-invalid={bad || undefined}
              />
              {rows.length > 1 && (
                <button type="button" className={SMALL_BUTTON} onClick={() => onSocials(rows.filter((_, k) => k !== i))}>
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">{t({ message: `Remove social link ${n}`, context: "open proposal social links" })}</span>
                </button>
              )}
              {bad && (
                <p className="text-sm text-destructive sm:col-span-2" role="alert">
                  {t({ message: "Each social link has to be a full web address starting with https://.", context: "open proposal social links" })}
                </p>
              )}
            </div>
          );
        })}
        {rows.length < APPLICANT_SOCIALS_MAX && (
          <div>
            <button type="button" className={SMALL_BUTTON} onClick={() => onSocials([...rows, ""])} data-social-add="">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t({ message: "Add a social link", context: "open proposal social links" })}
            </button>
          </div>
        )}
        {invalid?.field === "socials" ? (
          <p className="text-sm text-destructive" role="alert">
            {invalid.message}
          </p>
        ) : null}
      </fieldset>
      <p className="text-sm text-muted-foreground" data-faces-promise="">
        {t({ message: "Only the people who decide your proposal see your photo and links. We delete them when we delete your proposal, or when we remove your name and email. Leaving them out never counts against you.", context: "open proposal photo and social links: the data promise" })}
      </p>
    </div>
  );
}

const NO_HEADERS: Record<string, string> = {};

/** What the server sends a decider: where to read the photo (null: none given) and the social links (empty: none given). */
export interface ServedFaces {
  photo: string | null;
  socials: string[];
}

/** The social links as a decider reads them: each by its site's name, opened only by their choice. */
export function SocialLinks({ socials, compact = false }: { socials: readonly string[]; compact?: boolean }) {
  const { t } = useLingui();
  if (!socials.length) {
    return <span data-socials="not-given">{t({ message: "Social media: not given", context: "applicant social links, none given" })}</span>;
  }
  return (
    <ul className={compact ? "gate-socials" : "grid gap-2"} data-socials={socials.length}>
      {socials.map((url) => (
        <li key={url} className={compact ? undefined : "flex min-w-0 items-start gap-2 text-sm"}>
          {compact ? null : <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="min-w-0">
            <a href={url} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="font-semibold underline">
              {socialName(url)}
            </a>
            {compact ? null : <span className="block break-all text-muted-foreground">{url}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** On the proposal's page, for the people who decide it. Nothing at all for anybody else. */
export function FacesView({ faces, name }: { faces: ServedFaces | null | undefined; name: string }) {
  const { t } = useLingui();
  // Read through the page's own fetch, which carries the reader's sign-in; a bare <img> request carries none.
  const src = useApplicantPhoto(faces?.photo ?? null, NO_HEADERS);
  if (!faces) return null;
  return (
    <section aria-labelledby="op-faces" className="grid gap-3" data-faces="">
      <h2 id="op-faces" className="text-lg font-bold text-foreground">
        {t({ message: "Photo and social media", context: "open proposal page: the applicant's photo and social links heading" })}
      </h2>
      <p className="text-sm text-muted-foreground">{t({ message: "Only the people who decide this proposal see these. Leaving them out never counts against anyone.", context: "open proposal page: the applicant's photo and social links" })}</p>
      <div className="flex flex-wrap items-start gap-4">
        {faces.photo ? (
          <img src={src ?? undefined} alt={t({ message: `${name}'s photo`, context: "open proposal page: the applicant's photo" })} className="h-32 w-32 rounded-2xl border border-border object-cover" data-faces-photo="" />
        ) : (
          <p className="text-sm text-muted-foreground" data-faces-photo="not-given">{t({ message: "Photo: not given", context: "applicant photo, none given" })}</p>
        )}
        <div className="min-w-0 text-sm text-foreground">
          <SocialLinks socials={faces.socials} />
        </div>
      </div>
    </section>
  );
}

/**
 * The Gate board's read of one photo, through the desk's own door with the reader's headers, as a local address for
 * an <img>. Null until it arrives, and null for good when it does not.
 */
export function useApplicantPhoto(href: string | null, headers: Record<string, string>): string | null {
  const [blob, setBlob] = useState<Blob | null>(null);
  const key = JSON.stringify(headers);
  useEffect(() => {
    setBlob(null);
    if (!href) return;
    let live = true;
    fetch(href, { headers, cache: "no-store" })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (live && b && /^image\//.test(b.type)) setBlob(b);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href, key]);
  return useObjectUrl(blob);
}
