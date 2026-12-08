/**
 * Moving a form submission along its pipeline, and telling the admin what that did.
 *
 * MOVED OUT OF client/src/pages/Admin.tsx unchanged, so a second control could
 * call it: accepting a Work With Us proposal with the cash it pays (0285,
 * ProposalAcceptCash.tsx). The page is on the monolith ratchet
 * (scripts/check-file-lines.mjs), and two controls each carrying their own copy
 * of these sentences would drift apart.
 *
 * `extra` rides in the body beside the status; today that is only `cashMinor`.
 * Returns true when the server took the change, so the caller reloads.
 */
import { toast } from "sonner";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { JOIN_ANSWER_WORDS, JOIN_REQUEST_TYPE } from "@shared/joinAnswers";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { INVESTOR_INTEREST_FORM, namesAHolder } from "@shared/investorInterest";

/** The parts of a stored answer the warning reads. */
export type InterestRow = { userId?: string | null; data?: { identity?: unknown; provenEmail?: unknown } | null };

/**
 * THE WARNING BEFORE AN INVESTOR FORM IS ACCEPTED THAT LETS NOBODY IN (the lead, 30 Nov 2026: "warn before accepting an
 * investor whose address isn't confirmed (it lets nobody in), as the Stage does"). The Stage says it beside the act; this
 * desk had said it only after the press, in a toast. Null for every other form, and for an investor form that names a person
 * the server will let in (an account, or an address the entrance proved): the same test the server applies (`namesAHolder`).
 */
export function unprovenInvestorWarning(type: string, status: string, row: InterestRow | null | undefined): string | null {
  if (type !== INVESTOR_INTEREST_FORM || status !== "accepted" || !row || namesAHolder(row)) return null;
  return i18n._(msg({ message: "This form came from an address nobody has proved, so accepting it lets nobody in. Ask them to confirm their email with the code and send the form again. Accept it anyway?", context: "submission desk: the warning before accepting an investor form that lets nobody in" }));
}

/**
 * A yes or a no to a request to join, said out loud (sheet A5): the server
 * emails the invitation, or a kind no, to the address the person typed
 * (server/routes/joinAnswers.ts). The sentence says what went and where, and
 * the invitation link stays on screen with a copy button until it is closed,
 * so a send that could not go is never a silent success.
 */
async function answerJoinRequest(password: string, id: string, answer: "accept" | "decline"): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/admin/join-requests/${encodeURIComponent(id)}/${answer}`, {
      method: "POST",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: "{}",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(typeof data?.error === "string" && data.error ? data.error : i18n._(msg({ message: "Could not answer the request", context: "submission desk: answering a request to join failed" })));
      return false;
    }
    const message = typeof data?.message === "string" ? data.message : i18n._(msg({ message: "Done", context: "submission desk: a request to join was answered" }));
    const link = typeof data?.link === "string" && data.link ? data.link : null;
    if (!link) {
      toast.success(message);
      return true;
    }
    const show = data?.emailed ? toast.success : toast.warning;
    show(message, {
      description: link,
      duration: data?.emailed ? 12000 : Infinity,
      closeButton: true,
      action: {
        label: JOIN_ANSWER_WORDS.copyLink,
        onClick: () => {
          void navigator.clipboard?.writeText(link).catch(() => undefined);
        },
      },
    });
    return true;
  } catch {
    toast.error(i18n._(msg({ message: "Could not answer the request", context: "submission desk: answering a request to join failed" })));
    return false;
  }
}

/**
 * The form types the Form Submissions filter offers. Moved out of client/src/pages/Admin.tsx unchanged.
 *
 * visit-inquiry and membership-508 were missing, and they are the two highest-value
 * submissions on the site: a request to walk the land, and a signed 508(c)(1)(a)
 * membership. Both were reachable only by scrolling "All types". The strings are
 * the ones the pages actually POST, from Visit.tsx and LoveLetter.tsx.
 * membership-request is somebody with no invitation asking to join, from
 * RequestMembership.tsx (Rye, 2026-09-09: requests sit in admin for a team to talk to them).
 */
export const FORM_TYPES = ["work-with-us", "quest-proposal", "partner", "prosperity-packet", "visit-inquiry", "membership-508", "membership-request", "investor", "investor-interest", "steward", "resident", "prosperity", "contact", "comms-change"] as const;

export async function putSubmissionStatus(
  password: string,
  id: string,
  status: string,
  type = "",
  extra: Record<string, unknown> = {},
  row?: InterestRow | null,
): Promise<boolean> {
  // Said before the press, never after: nothing is sent unless the admin chooses to accept anyway.
  const warning = unprovenInvestorWarning(type, status, row);
  if (warning && !window.confirm(warning)) return false;
  if (type === JOIN_REQUEST_TYPE && (status === "accepted" || status === "declined")) {
    return answerJoinRequest(password, id, status === "accepted" ? "accept" : "decline");
  }
  try {
    const res = await fetch(`${API_BASE}/admin/submissions/${id}/status`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ ...extra, status }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (typeof data?.error === "string" && data.error) toast.error(data.error);
      else toast.error(i18n._(msg({ message: "Could not update status", context: "submission desk: the status change failed" })));
      return false;
    }
    if (data.rewarded) toast.success(i18n._(msg({ message: "Accepted. The member was welcomed into the game.", context: "submission desk: a form accepted and the member welcomed" })));
    else if (data.admitted) toast.success(i18n._(msg({ message: "Accepted. They hold membership now.", context: "submission desk: a form accepted and they hold membership" })));
    // The investor gate (server/routes/investorAccess.ts): who accepting the interest form let in, or could not.
    else if (data.investor?.letIn === true) toast.success(i18n._(msg({ message: "Accepted. They can read the investor page now.", context: "submission desk: an investor interest form accepted" })));
    else if (data.investor?.letIn === false) toast.success(i18n._(msg({ message: "Declined. They can no longer read the investor page.", context: "submission desk: an accepted investor interest form declined" })));
    else if (status === "accepted" && data.investor && data.investor.holder === null) toast.success(i18n._(msg({ message: "Accepted. This form came from an address the entrance never proved, so nobody was let in. Ask them to confirm their email with the code and send the form again.", context: "submission desk: an investor interest form accepted from an unproven address" })));
    // A stranger signed with no account, so the accept stands and admits nobody.
    else if (data.admitted === false) toast.success(i18n._(msg({ message: "Accepted. This signing carries no account, so nobody was admitted. Invite them to join.", context: "submission desk: a signing with no account accepted" })));
    // A yes or a no to a request to join goes through `answerJoinRequest` above, which emails it.
    else if (data.notified) toast.success(i18n._(msg({ message: "Status updated. The person who sent it has been told.", context: "submission desk: a status changed and the sender was told" })));
    else toast.success(i18n._(msg({ message: "Status updated", context: "submission desk: a status changed" })));
    return true;
  } catch {
    toast.error(i18n._(msg({ message: "Could not update status", context: "submission desk: the status change failed" })));
    return false;
  }
}
