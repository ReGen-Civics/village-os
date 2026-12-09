/**
 * THE FORM'S HOLD ON AN APPLICANT'S PHOTO AND SOCIAL LINKS (the lead, 8 Dec 2026, item 2.1; ApplicantFaces.tsx). The
 * fields sit on the second step, so they load after the first view; the state lives here so the form's page carries
 * one line for it. The links and files fields load the same way, for the same reason.
 */
import { lazy, Suspense, useState, type ComponentProps } from "react";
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

export function useApplicantFaces() {
  const [photo, setPhoto] = useState<File | null>(null);
  const [socials, setSocials] = useState<string[]>([]);
  const sent = socialsToSend(socials);
  return {
    /** The photo to send as a part ahead of the application, already shrunk. */
    photo,
    /** What the application's own body carries: the filled social links, or nothing. */
    body: sent.length ? { socials: sent } : {},
    /** The fields, marked when the server refused one of them. */
    fields: (error: { field?: string | null; message: string } | null) => (
      <Suspense fallback={null}>
        <PhotoAndSocialsFields
          photo={photo}
          onPhoto={setPhoto}
          socials={socials}
          onSocials={setSocials}
          invalid={error && (error.field === "photo" || error.field === "socials") ? { field: error.field, message: error.message } : null}
        />
      </Suspense>
    ),
  };
}
