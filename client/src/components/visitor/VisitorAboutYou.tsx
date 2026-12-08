/**
 * ABOUT YOU, ON A VISITOR'S PROFILE (the lead, 7 Dec 2026: "in the profile section just like other members").
 *
 * What a member fills out about themselves, kept on the visit (shared/visitorLook.ts): their roots (the member's
 * own Characters page, at /visitor/characters), a photo, a few words, and their Human Design and Gene Keys when that
 * module is open (/visitor/gene-keys). Private: only they see it here. When a
 * steward invites them in, it becomes their member profile.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "wouter";
import { Camera } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FIELD, H2, HINT, LABEL, LEDE } from "@/components/journey/look";
import GrowingTextField from "@/components/form/GrowingTextField";
import { prepareImageForUpload } from "@/lib/imagePrep";
import { useArchetypesInLanguage } from "@/hooks/useArchetypeWords";
import { VISITOR_BIO_MAX, type VisitorLook } from "@shared/visitorLook";

/** The longest edge a photo keeps on the device before it is sent, as a member's portrait (PortraitStudio). */
const PHOTO_MAX_EDGE = 1600;
const art = (key: string, p: string, t: string) => `/images/avatars/${key}-${p}-${t}.webp`;

export default function VisitorAboutYou() {
  const { t } = useLingui();
  const ids = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [look, setLook] = useState<VisitorLook | null>(null);
  const [bio, setBio] = useState("");
  const [cast, setCast] = useState<Array<{ key: string; name: string }> | null>(null);
  const named = useArchetypesInLanguage(cast);
  const [busy, setBusy] = useState<"" | "bio" | "photo">("");
  const [note, setNote] = useState<{ tone: "alert" | "status"; text: string } | null>(null);

  const failed = () => t({ message: "That did not go through. Try again in a moment.", context: "portal entrance: a generic failure" });

  useEffect(() => {
    let live = true;
    fetch("/api/visitor/me/look", { credentials: "same-origin" })
      .then(async (r) => {
        const body = (await r.json().catch(() => null)) as { look?: VisitorLook } | null;
        if (live && body?.look) {
          setLook(body.look);
          setBio(body.look.bio ?? "");
        }
      })
      .catch(() => {});
    fetch("/api/archetypes")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setCast(Array.isArray(d?.archetypes) ? d.archetypes : Array.isArray(d) ? d : []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const send = async (kind: "bio" | "photo", path: string, init: RequestInit, done: string) => {
    if (busy) return;
    setBusy(kind);
    setNote(null);
    try {
      const res = await fetch(path, { credentials: "same-origin", ...init });
      const answer = (await res.json().catch(() => null)) as { look?: VisitorLook; message?: string; error?: string } | null;
      if (!res.ok || !answer?.look) {
        setNote({ tone: "alert", text: answer?.message ?? answer?.error ?? failed() });
        return;
      }
      setLook(answer.look);
      setBio(answer.look.bio ?? "");
      setNote({ tone: "status", text: done });
    } catch {
      setNote({ tone: "alert", text: failed() });
    } finally {
      setBusy("");
    }
  };

  const uploadPhoto = async () => {
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    // Shrunk in the browser first; the helper hands the original back whenever it cannot do better.
    const prepared = await prepareImageForUpload(file, { maxEdge: PHOTO_MAX_EDGE });
    const form = new FormData();
    form.append("photo", prepared.file, prepared.file.name);
    await send("photo", "/api/visitor/me/photo", { method: "POST", body: form }, t({ message: "Your photo is saved. Only you see it here.", context: "visitor profile: photo saved" }));
    if (fileInput.current) fileInput.current.value = "";
  };

  const lead = look?.roots[0] ?? null;
  const nameOf = (key: string) => named?.find((a) => a.key === key)?.name ?? key;
  const face = look?.photo ?? (lead ? art(lead.archetypeKey, lead.presentation, lead.tone) : null);
  const authority = look?.geneKeys?.hdAuthority ?? null;
  const profile = look?.geneKeys?.profile ?? null;
  // Their headline, as a member's profile card reads it: type, authority, profile.
  const lines = [
    look?.geneKeys?.hdType ?? null,
    authority ? t({ message: `${authority} authority`, context: "visitor profile: their Human Design authority, like Emotional authority" }) : null,
    profile ? t({ message: `Profile ${profile}`, context: "visitor profile: their Human Design profile, like Profile 2/5" }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section id="about" className={`${CARD} flex scroll-mt-28 flex-col gap-5`} aria-labelledby={`${ids}-about`} data-visitor-about="">
      <div className="flex flex-col gap-2">
        <h2 id={`${ids}-about`} className={H2}>
          {t({ message: "About you", context: "visitor profile: the section a visitor fills out about themselves" })}
        </h2>
        <p className={LEDE}>
          {t({
            message: "Your roots, a photo and a few words, as members fill out theirs. Only you see them here. If you are invited in, they become your member profile.",
            context: "visitor profile: what the About you section is, and who sees it",
          })}
        </p>
      </div>

      {note && (
        <p role={note.tone} className={note.tone === "alert" ? "rounded-xl border border-destructive/60 bg-muted p-4 text-sm text-foreground" : `${HINT} rounded-xl border border-border bg-muted p-4`}>
          {note.text}
        </p>
      )}

      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex shrink-0 flex-col items-start gap-3">
          <div className="relative aspect-[3/4] w-32 overflow-hidden rounded-2xl border border-border bg-muted shadow-sm" data-visitor-face={look?.photo ? "photo" : lead ? "root" : "none"}>
            {face ? (
              <img src={face} alt={t({ message: "Your photo", context: "visitor profile: alt text of their photo" })} className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center text-muted-foreground" aria-hidden="true">
                <Camera className="size-8" />
              </span>
            )}
          </div>
          <label htmlFor={`${ids}-photo`} className={`${BTN_SECONDARY} cursor-pointer`} data-visitor-photo-pick="">
            {look?.photo ? t({ message: "Change photo", context: "visitor profile: replace their photo" }) : t({ message: "Add a photo", context: "visitor profile: add their photo" })}
          </label>
          <input id={`${ids}-photo`} ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" className="sr-only" disabled={!!busy} onChange={() => void uploadPhoto()} />
          {look?.photo ? (
            <button
              type="button"
              className="min-h-11 text-sm font-medium text-muted-foreground underline underline-offset-2"
              disabled={!!busy}
              onClick={() => void send("photo", "/api/visitor/me/photo", { method: "DELETE" }, t({ message: "Your photo is removed.", context: "visitor profile: photo removed" }))}
            >
              {t({ message: "Remove photo", context: "visitor profile: remove their photo" })}
            </button>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <p className={LABEL}>{t({ message: "Your roots", context: "visitor profile: the characters they chose" })}</p>
          {look && look.roots.length > 0 ? (
            <ul className="flex flex-wrap gap-2" data-visitor-roots={look.roots.length}>
              {look.roots.map((r, i) => (
                <li key={r.archetypeKey} className="inline-flex items-center gap-2 rounded-full border border-border bg-muted py-1 pl-1 pr-3 text-sm text-foreground">
                  <img src={art(r.archetypeKey, r.presentation, r.tone)} alt="" aria-hidden="true" className="size-8 rounded-full object-cover" />
                  {nameOf(r.archetypeKey)}
                  {i === 0 ? <span className="text-xs text-muted-foreground">{t({ message: "leads", context: "visitor profile: marks the character that leads" })}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className={HINT}>{t({ message: "Pick one to five. Every role and quest grows from these roots.", context: "visitor profile: no roots chosen yet" })}</p>
          )}
          <Link href="/visitor/characters" className={`${BTN_PRIMARY} self-start`} data-visitor-roots-link="">
            {look && look.roots.length > 0
              ? t({ message: "Change your roots", context: "visitor profile: open the characters page again" })
              : t({ message: "Choose your roots", context: "visitor profile: open the characters page" })}
          </Link>
        </div>
      </div>

      {look?.geneKeysOn ? (
        <div className="flex flex-col gap-2 border-t border-border pt-5" data-visitor-gene-keys={look.geneKeys ? "saved" : "none"}>
          <p className={LABEL}>{t({ message: "Human Design and Gene Keys", context: "visitor profile: the heading of their lines" })}</p>
          {look.geneKeys ? (
            <p className="text-base text-foreground">
              {lines}
            </p>
          ) : (
            <p className={HINT}>{t({ message: "Find your type, authority and profile. Your birth details never leave this device.", context: "visitor profile: no lines found yet" })}</p>
          )}
          <Link href="/visitor/gene-keys" className={`${BTN_SECONDARY} self-start`} data-visitor-gene-keys-link="">
            {look.geneKeys
              ? t({ message: "Find them again", context: "visitor profile: open the Gene Keys page again" })
              : t({ message: "Find your lines", context: "visitor profile: open the Gene Keys page" })}
          </Link>
        </div>
      ) : null}

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(
            "bio",
            "/api/visitor/me/look",
            { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bio: bio.trim() ? bio : null }) },
            t({ message: "Saved.", context: "visitor profile: details saved" }),
          );
        }}
      >
        <label htmlFor={`${ids}-bio`} className={LABEL}>
          {t({ message: "A few words about you", context: "visitor profile: the bio field" })}
        </label>
        <GrowingTextField
          id={`${ids}-bio`}
          rows={3}
          maxLength={VISITOR_BIO_MAX}
          value={bio}
          placeholder={t({ message: "Who you are, and what you bring.", context: "visitor profile: the bio field's hint" })}
          onChange={(e) => setBio(e.target.value)}
          className={`${FIELD} min-h-24`}
        />
        <button type="submit" className={`${BTN_SECONDARY} self-start`} disabled={!!busy || (look?.bio ?? "") === bio.trim()} data-visitor-bio-save="">
          {t({ message: "Save", context: "visitor profile: save the bio" })}
        </button>
      </form>
    </section>
  );
}
