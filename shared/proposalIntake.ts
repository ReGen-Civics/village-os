/**
 * THE INTAKE FACT ON A BUSINESS PROPOSAL (Rye, 30 Nov 2026): "Gate for anything that's happening from someone outside
 * the village (not a member but proposing to start a business it would be the gate) but if they ARE a member and inside
 * the village those go to the fire."
 *
 * Every submission that proposes business with the village carries, beside what the sender wrote, a fact the SERVER
 * put there: `data.intake = { kind, from, goesTo }`.
 *
 *   kind    what is being proposed: venture, partner, offer, business or packet (see `intakeKindOf`).
 *   from    "inside" when the sender was signed in and inside the village (holds the village's membership,
 *           `membershipGranted`), "outside" for everybody else: a visitor, a signed-out person, or a signed-in account
 *           that is not yet admitted.
 *   goesTo  the garden building that reads it: "fire" for inside, "gate" for outside.
 *
 * The sender cannot choose it. `stampIntake` overwrites any `intake` the request carried, because a stranger who could
 * write "inside" would be sending themselves to the wrong desk. It is a routing fact for people to read, never a
 * judgement of the proposal: nothing here ranks, scores or recommends anything.
 *
 * Pure: no Node builtins.
 */

/** The form types that carry the fact: every door where somebody proposes business with the village. */
export const INTAKE_FORM_TYPES = ["work-with-us", "partner", "prosperity", "prosperity-packet"] as const;
export type IntakeFormType = (typeof INTAKE_FORM_TYPES)[number];

export const INTAKE_KEY = "intake";

export type IntakeKind = "venture" | "partner" | "offer" | "business" | "packet";
export type IntakeFrom = "inside" | "outside";
export type IntakeDesk = "fire" | "gate";

export interface IntakeStamp {
  kind: IntakeKind;
  from: IntakeFrom;
  goesTo: IntakeDesk;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether a form type is one of the business-proposal doors. */
export function isIntakeType(type: string): type is IntakeFormType {
  return (INTAKE_FORM_TYPES as readonly string[]).includes(type);
}

/**
 * What a submission proposes. `work-with-us` is a venture when its data says `kind: "venture"` (shared/contributorRoutes.ts
 * VENTURE_KIND) and a general offer otherwise; `partner` is a partner; the old `prosperity` form is a business; a
 * `prosperity-packet` request is a packet.
 */
export function intakeKindOf(type: string, data: unknown): IntakeKind | null {
  switch (type) {
    case "work-with-us":
      return isRecord(data) && data.kind === "venture" ? "venture" : "offer";
    case "partner":
      return "partner";
    case "prosperity":
      return "business";
    case "prosperity-packet":
      return "packet";
    default:
      return null;
  }
}

/** The fact for one sender. `inside` is the server's own reading of the sender, never a field of the request. */
export function intakeFor(type: string, data: unknown, inside: boolean): IntakeStamp | null {
  const kind = intakeKindOf(type, data);
  if (!kind) return null;
  return { kind, from: inside ? "inside" : "outside", goesTo: inside ? "fire" : "gate" };
}

/**
 * The data to store: the sender's words, with the server's fact set over any `intake` they sent. A type that is not a
 * business-proposal door, and a body that is not an object, come back as they came.
 */
export function stampIntake<T>(type: string, data: T, inside: boolean): T {
  if (!isRecord(data)) return data;
  const stamp = intakeFor(type, data, inside);
  if (!stamp) {
    // Another kind of form never carries the fact, and a request that named one for it does not keep it.
    if (!(INTAKE_KEY in data)) return data;
    const { [INTAKE_KEY]: _dropped, ...rest } = data;
    return rest as T;
  }
  return { ...data, [INTAKE_KEY]: stamp } as T;
}

/**
 * Read the fact back off a stored submission, for the Gate's inbound and the Fire. Null when the row carries none: a row
 * stored before this existed, or a form that is not a business proposal. A reader treats null as "outside": the Gate
 * is where an unknown sender is read.
 */
export function intakeOf(submission: { data?: unknown } | null | undefined): IntakeStamp | null {
  const raw = isRecord(submission?.data) ? submission?.data[INTAKE_KEY] : null;
  if (!isRecord(raw)) return null;
  const kinds: readonly string[] = ["venture", "partner", "offer", "business", "packet"];
  if (typeof raw.kind !== "string" || !kinds.includes(raw.kind)) return null;
  if (raw.from !== "inside" && raw.from !== "outside") return null;
  return { kind: raw.kind as IntakeKind, from: raw.from, goesTo: raw.from === "inside" ? "fire" : "gate" };
}
