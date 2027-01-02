/**
 * ASKING AN APPLICANT FOR THEIR SOCIAL LINKS, THEN A HEADSHOT (the lead, 8 Dec 2026; routes/applicantFaces.ts).
 *
 * On the applicant's own status page, for an application sent before the form asked for either: one short request at
 * a time, the links first and then a headshot, each with "I'd rather not". Saying no is an answer like any other: the
 * page stops asking, and the people reviewing never see that it was a no. The photo is shrunk in the browser first.
 * Nothing here sends any email.
 */
import { useCallback, useEffect, useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { Camera } from "lucide-react";
import { APPLICANT_PHOTO_ACCEPT, APPLICANT_PHOTO_MAX_EDGE, APPLICANT_SOCIALS_MAX, socialsToSend, type FacesAsk as Ask } from "@shared/applicantPhoto";
import { safeHttpsUrl } from "@shared/proposalAttachments";
import { prepareImageForUpload } from "@/lib/imagePrep";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FIELD, H2, HINT, LABEL } from "@/components/journey/look";

/** Where this applicant's own doors are: by the status link's token, or signed in. */
export const facesUrl = (ref: string, token: string, act: "faces" | "socials" | "photo"): string =>
  token ? `/api/application-status/${encodeURIComponent(ref)}/${act}?token=${encodeURIComponent(token)}` : `/api/governance/applications/${encodeURIComponent(ref)}/${act}`;

export default function FacesAsk({ applicationRef, token, inCard = false }: { applicationRef: string; token: string; /** Inside another card (the profile's application card): a tile, never a second card, and no second main act (docs/DESIGN_RULE.md). */ inCard?: boolean }) {
  const { t } = useLingui();
  const ids = useId();
  const [ask, setAsk] = useState<Ask | "loading">("loading");
  const [socials, setSocials] = useState<string[]>([""]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [thanked, setThanked] = useState(false);

  const read = useCallback(async () => {
    try {
      const res = await fetch(facesUrl(applicationRef, token, "faces"), { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { ask?: unknown };
      setAsk(res.ok && (data.ask === "socials" || data.ask === "photo") ? data.ask : null);
    } catch {
      setAsk(null);
    }
  }, [applicationRef, token]);
  useEffect(() => {
    void read();
  }, [read]);

  const answer = async (act: "socials" | "photo", init: RequestInit) => {
    setBusy(true);
    setSaid("");
    try {
      const res = await fetch(facesUrl(applicationRef, token, act), { method: "POST", cache: "no-store", ...init });
      const data = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (!res.ok) return setSaid(typeof data.error === "string" ? data.error : t({ message: "That did not go through. Please try again.", context: "applicant status page, links and photo: a refusal with no words" }));
      setThanked(true);
      await read();
    } catch {
      setSaid(t({ message: "That did not go through. Please try again.", context: "applicant status page, links and photo: a refusal with no words" }));
    } finally {
      setBusy(false);
    }
  };
  const decline = (act: "socials" | "photo") => answer(act, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decline: true }) });
  const sendPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const prepared = await prepareImageForUpload(file, { maxEdge: APPLICANT_PHOTO_MAX_EDGE }).catch(() => null);
    setBusy(false);
    const fd = new FormData();
    const f = prepared?.file ?? file;
    fd.append("photo", f, f.name);
    await answer("photo", { body: fd });
  };

  if (ask === "loading") return null;
  if (!ask) {
    return thanked ? (
      <p className={HINT} role="status" data-faces-ask="done">
        {t({ message: "Thank you. That is all we wanted to ask.", context: "applicant status page, links and photo: nothing more to ask" })}
      </p>
    ) : null;
  }
  const frame = inCard ? "rounded-xl border border-border p-3" : CARD;
  const main = inCard ? BTN_SECONDARY : BTN_PRIMARY;
  const filled = socialsToSend(socials);
  const bad = filled.some((s) => !safeHttpsUrl(s));
  return (
    <section className={`${frame} grid gap-3`} aria-labelledby={`${ids}-h`} data-faces-ask={ask}>
      {ask === "socials" ? (
        <>
          <h2 id={`${ids}-h`} className={H2}>{t({ message: "Your social media, if you like", context: "applicant status page, asking for social links" })}</h2>
          <p className={HINT}>
            {t({ message: "If you have social media you are happy for the people reviewing to see, add the links here. It is up to you, and saying no never counts against you.", context: "applicant status page, asking for social links" })}
          </p>
          {socials.map((s, i) => {
            const n = i + 1;
            return (
              <div key={i} className="grid gap-1">
                <label className={LABEL} htmlFor={`${ids}-s${i}`}>{t({ message: `Link ${n}`, context: "applicant status page, one social link" })}</label>
                <input id={`${ids}-s${i}`} type="url" inputMode="url" placeholder={HTTPS} value={s} className={FIELD} onChange={(e) => setSocials(socials.map((x, k) => (k === i ? e.target.value : x)))} data-faces-social={i} />
              </div>
            );
          })}
          {socials.length < APPLICANT_SOCIALS_MAX ? (
            <button type="button" className={`${BTN_SECONDARY} w-fit`} onClick={() => setSocials([...socials, ""])}>
              {t({ message: "Add another link", context: "applicant status page, social links" })}
            </button>
          ) : null}
          {bad ? <p className="text-sm text-destructive" role="alert">{t({ message: "Each link has to be a full web address starting with https://.", context: "applicant status page, social links" })}</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={main} disabled={busy || !filled.length || bad} onClick={() => void answer("socials", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ socials: filled }) })} data-faces-save="">
              {t({ message: "Add my links", context: "applicant status page, social links" })}
            </button>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void decline("socials")} data-faces-decline="socials">
              {t({ message: "I'd rather not", context: "applicant status page, declining to add social links" })}
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id={`${ids}-h`} className={H2}>{t({ message: "A photo of you, if you like", context: "applicant status page, asking for a headshot" })}</h2>
          <p className={HINT}>
            {t({ message: "A clear photo of your face helps the people reviewing remember you after a call. Only they see it, and no AI looks at it. It is up to you, and saying no never counts against you.", context: "applicant status page, asking for a headshot" })}
          </p>
          <div className="flex flex-wrap gap-3">
            <label className={`${main} cursor-pointer`} htmlFor={`${ids}-photo`}>
              <Camera className="h-4 w-4" aria-hidden="true" />
              {busy ? t({ message: "Sending…", context: "applicant status page, sending a headshot" }) : t({ message: "Choose a photo", context: "applicant status page, asking for a headshot" })}
            </label>
            <input id={`${ids}-photo`} type="file" className="sr-only" accept={APPLICANT_PHOTO_ACCEPT} disabled={busy} data-faces-photo-input="" onChange={(e) => { void sendPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void decline("photo")} data-faces-decline="photo">
              {t({ message: "I'd rather not", context: "applicant status page, declining to add a headshot" })}
            </button>
          </div>
        </>
      )}
      {thanked ? <p className={HINT} role="status">{t({ message: "Thank you, that is saved.", context: "applicant status page, links and photo: an answer saved" })}</p> : null}
      {said ? <p className="text-sm text-destructive" role="alert">{said}</p> : null}
    </section>
  );
}

/** The address bar's own prefix, the same in every language. */
const HTTPS = "https://";
