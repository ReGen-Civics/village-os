/**
 * A DECIDER'S VIEW OF AN APPLICATION'S LINKS AND FILES (Rye, 10 Nov 2026; pages/OpenProposal.tsx). Its own file, apart
 * from the form's attachment fields (ProposalAttachments.tsx), which every applicant downloads on the form's first view.
 *
 * Each file opens through PrivateFile: the file door asks for the reader's sign-in, which rides on a fetch's header,
 * and a plain link sends none, so it was answered 401 (found by the Gate lane, 8 Dec 2026).
 */
import { useLingui } from "@lingui/react/macro";
import { FileText, Link2 } from "lucide-react";
import { fileSizeWords, type ProposalFileKind, type ProposalLink } from "@shared/proposalAttachments";
import PrivateFile from "@/components/openProposal/PrivateFile";

/** What the server sends a decider: the links, and each file by name with where to download it. */
export interface ServedAttachments {
  links: ProposalLink[];
  files: Array<{ id: string; kind: ProposalFileKind; name: string; size: number; href: string }>;
}

export function AttachedView({ attached }: { attached: ServedAttachments | null | undefined }) {
  const { t } = useLingui();
  if (!attached || (!attached.links.length && !attached.files.length)) return null;
  return (
    <section aria-labelledby="op-attached" className="grid gap-3" data-attached="">
      <h2 id="op-attached" className="text-lg font-bold text-foreground">
        {t({ message: "Links and files", context: "open proposal attachments heading" })}
      </h2>
      <p className="text-sm text-muted-foreground">{t`Only the people who decide this proposal see these. Open links with care: they lead off this site.`}</p>
      {attached.links.length > 0 && (
        <ul className="grid gap-2">
          {attached.links.map((l) => (
            <li key={l.url} className="flex min-w-0 items-start gap-2 text-sm">
              <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0">
                <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer" className="font-semibold text-foreground underline">
                  {l.label}
                </a>
                <span className="block break-all text-muted-foreground">{l.url}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {attached.files.length > 0 && (
        <ul className="grid gap-2">
          {attached.files.map((f) => (
            <li key={f.id} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <PrivateFile href={f.href} name={f.name} />
              <span className="shrink-0 text-muted-foreground">{fileSizeWords(f.size)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
