/**
 * WHO THIS IS, AT FIRST SIGHT (23 Dec 2026): the applicant's own photo when they gave one and this reader is served it, else
 * the painting of the role they ask for, in the same frame. Decorative: their name stands beside it.
 */
import RoleArtBeside from "@/components/roleCard/RoleArtBeside";
import { useApplicantPhoto } from "./ApplicantFaces";

/** The page's own fetch carries the reader's sign-in, so the photo is asked for with nothing more. */
const NO_HEADERS: Record<string, string> = {};

export default function PersonPicture({ photo, roleId }: { photo: string | null; roleId: string | null }) {
  const src = useApplicantPhoto(photo, NO_HEADERS);
  if (!src) return <RoleArtBeside roleId={roleId} size="md" />;
  return (
    <span className="relative block aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-xl border border-notice/40 shadow-sm sm:w-16" data-person-photo="" aria-hidden="true">
      <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
    </span>
  );
}
