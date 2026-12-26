/**
 * THE FORM'S HOLD ON AN APPLICANT'S PHOTO AND SOCIAL LINKS (the lead, 8 Dec 2026, item 2.1; ApplicantFaces.tsx). The
 * fields sit on the second step, so they load after the first view; the state lives here so the form's page carries
 * one line for it. The links and files fields load the same way, for the same reason.
 */
import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from "react";
import { socialsToSend } from "@shared/applicantPhoto";

const AttachmentFieldsNow = lazy(() => import("./ProposalAttachments").then((m) => ({ default: m.AttachmentFields })));
const PhotoAndSocialsFields = lazy(() => import("./ApplicantFaces").then((m) => ({ default: m.PhotoAndSocialsFields })));

/** The links and files fields (ProposalAttachments.tsx), loaded after the first view as the photo's are: both sit on the second step. */
export function AttachmentFields(props: ComponentProps<typeof AttachmentFieldsNow>) {
  return (
    <Suspense fallback={null}>
      <AttachmentFieldsNow {...props} />
    </Suspense>
  );
}

/**
 * `kept`: on a sent application being changed (fireflyPath/editMode.tsx), its links and whether it has a photo, or null
 * while they load or when the server keeps them back; absent on a new application. A change always sends the links,
 * so taking one off takes it off; the photo is kept unless another is chosen or it is taken off.
 */
export function useApplicantFaces(kept?: { socials: string[]; photo: boolean } | null) {
  const editing = kept !== undefined;
  const [photo, setPhoto] = useState<File | null>(null);
  const [socials, setSocials] = useState<string[]>([]);
  const [photoOff, setPhotoOff] = useState(false);
  const opened = useRef(false);
  useEffect(() => {
    if (!kept || opened.current) return;
    opened.current = true;
    setSocials(kept.socials);
  }, [kept]);
  const sent = socialsToSend(socials);
  const choose = (next: File | null) => {
    setPhoto(next);
    if (next) setPhotoOff(false);
  };
  return {
    /** The photo to send as a part ahead of the application, already shrunk. */
    photo,
    setPhoto,
    /** The social links as typed, for the draft; `openSocials` puts a draft's back. */
    socials,
    openSocials: setSocials,
    /** What the application's own body carries: the filled social links, or nothing. */
    body: editing ? (kept ? { socials: sent, ...(photoOff && !photo ? { removePhoto: true } : {}) } : {}) : sent.length ? { socials: sent } : {},
    /** The fields, marked when the server refused one of them. */
    fields: (error: { field?: string | null; message: string } | null) =>
      editing && !kept ? null : (
        <Suspense fallback={null}>
          <PhotoAndSocialsFields
            photo={photo}
            onPhoto={choose}
            socials={socials}
            onSocials={setSocials}
            kept={kept?.photo ? { off: photoOff, onOff: setPhotoOff } : null}
            invalid={error && (error.field === "photo" || error.field === "socials") ? { field: error.field, message: error.message } : null}
          />
        </Suspense>
      ),
  };
}
