/**
 * THE ONE FILE A FORM CARRIES (Work With Us, Propose a Quest): sent ahead to `POST /api/work-with-us/attachment`, which
 * keeps it privately and answers the name the form then carries as `attachment`. Only an admin can open it, and it goes
 * when the submission goes (server/lib/submissionAttachments.ts).
 */
import { kindNamed } from "@shared/proposalAttachments";
import { FORM_FILE_GRACE_MS, FORM_FILE_KINDS, FORM_FILE_MAX_BYTES } from "@shared/proposalFileKinds";

/** What a form remembers of its file: the server's name for it, and the person's own. */
export interface FormFile {
  attachment: string;
  attachmentName: string;
}

export const NO_FILE: FormFile = { attachment: "", attachmentName: "" };

/** Why a picked file cannot go, before anything is sent. */
export function formFileProblem(file: { name: string; size: number }): "tooBig" | "wrongKind" | null {
  const kind = kindNamed(file.name);
  if (!kind || !FORM_FILE_KINDS.includes(kind)) return "wrongKind";
  return file.size > FORM_FILE_MAX_BYTES ? "tooBig" : null;
}

/**
 * Whether the server still keeps a file this draft names. A file no form was sent with goes after two days, and its name
 * says when it arrived (`proposal-<ms>-…`), so a draft reopened later asks for it again and never sends a dead name.
 */
export function stillKept(attachment: string, now: number): boolean {
  const at = Number(/^proposal-(\d{13})-/.exec(attachment)?.[1] ?? NaN);
  return Number.isFinite(at) && now - at < FORM_FILE_GRACE_MS - 2 * 60 * 60 * 1000;
}

/** Send one file ahead. The server's own words come back when it refuses. */
export async function sendFormFile(file: File): Promise<{ ok: true; file: FormFile } | { ok: false; message: string | null }> {
  try {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch("/api/work-with-us/attachment", { method: "POST", body });
    const data = await res.json().catch(() => ({}));
    if (res.ok && typeof data?.filename === "string") return { ok: true, file: { attachment: data.filename, attachmentName: file.name } };
    const said = data?.message ?? data?.error;
    return { ok: false, message: typeof said === "string" ? said : null };
  } catch {
    return { ok: false, message: null };
  }
}
