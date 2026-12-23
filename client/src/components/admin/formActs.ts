/**
 * A FORM'S ONE STATUS SYSTEM (Rye, 28 Nov 2026, the collated questions, no. 34: "yes fold them into 1"; design/HALL.md
 * 4.3). The status picker and the handling buttons were two systems on one form. Now each button sets the status:
 *
 *   Accept       accepted, and done
 *   Decline      declined, and done
 *   Tomorrow     reviewing, and out of sight on this device until tomorrow
 *   Next week    reviewing, and out of sight on this device for a week
 *   Redirect     in conversation, handed to a person or a role (the reason kept)
 *   Remove       taken out of the list (the reason kept)
 *   Put back     new again, and in sight again on this device: the way back once the Undo wait is over. It moves the
 *                form and nothing else: a message sent, a membership or a welcome given stays
 *
 * "Done" is the handling route's own word (the reason, and Sera told where that is on): it moves nothing by itself.
 * The status moves through the existing status route, which for a request to join answers the request itself, as it
 * always has. Drawn in the garden (SubmissionHandling `oneSystem`); the old admin keeps both until it is retired.
 *
 * Pure.
 */
export type FormAct = "accept" | "decline" | "tomorrow" | "next-week" | "redirect" | "remove" | "back-to-new";

export interface FormActEffect {
  /** The status the act sets, or null when it sets none (remove deletes). */
  status: "accepted" | "declined" | "reviewing" | "in-conversation" | "new" | null;
  /** The handling route's action, when the act keeps a reason or marks the form done. */
  handling: "done" | "redirect" | "remove" | null;
  /** Hidden on this device until then; `end` brings a hidden form back into sight. */
  snooze: "tomorrow" | "next-week" | "end" | null;
}

export const FORM_ACTS: Readonly<Record<FormAct, FormActEffect>> = {
  accept: { status: "accepted", handling: "done", snooze: null },
  decline: { status: "declined", handling: "done", snooze: null },
  tomorrow: { status: "reviewing", handling: null, snooze: "tomorrow" },
  "next-week": { status: "reviewing", handling: null, snooze: "next-week" },
  redirect: { status: "in-conversation", handling: "redirect", snooze: null },
  remove: { status: null, handling: "remove", snooze: null },
  "back-to-new": { status: "new", handling: null, snooze: "end" },
};

/** Whether the form's status already is what the act sets, so the status route need not be called again. */
export function statusAlready(current: string | undefined, act: FormAct): boolean {
  const want = FORM_ACTS[act].status;
  return want !== null && (current ?? "new") === want;
}
