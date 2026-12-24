/**
 * THE APPLICANT'S PAGE ON THE SIX STAGES (the lead, 27 Nov 2026): only their stage, what to do next, and that stage's
 * booking button, in their language.
 */
import { describe, expect, it } from "vitest";
import { sayOnProfile, statusView, type StatusServedForView } from "./applicantWords";

const KEYS = ["received", "review", "references", "final_interview", "agreement", "start"] as const;
const six = (now: (typeof KEYS)[number], refine = { open: false, frozen: false, why: "", aim: "", versions: 0 }): StatusServedForView["sixStages"] => {
  const at = KEYS.indexOf(now);
  return { stages: KEYS.map((key, i) => ({ key, state: i < at ? ("done" as const) : i === at ? ("now" as const) : ("later" as const) })), now, refine };
};
const served = (over: Partial<StatusServedForView> = {}): StatusServedForView => ({
  step: "interview",
  actsNext: "x",
  path: [{ label: "Received", state: "done" }, { label: "Conversation with Operations Role (30 minutes)", state: "now" }],
  booking: "You book each conversation.",
  mode: "split",
  bookNow: null,
  outcome: null,
  ...over,
});

describe("the applicant's six stages", () => {
  it("draws the six stages in the lead's words, with one 'now'", () => {
    const v = statusView("en", served({ sixStages: six("references") }));
    expect(v.path.map((p) => p.label)).toEqual(["Received", "Our review", "References and proposal", "Final conversation", "Agreement", "Start"]);
    expect(v.path.filter((p) => p.state === "now").map((p) => p.label)).toEqual(["References and proposal"]);
    expect(v.stepWords).toBe("References and proposal");
  });

  it("says what to do next at the stage, and offers only that stage's booking button", () => {
    const bookNow = { role: "Operations Role", label: "Operations Role (Rye)", url: "https://cal.example.test/ops", links: [{ who: null, url: "https://cal.example.test/ops" }] };
    // Shortlisted (QA round 2: the words say so only then).
    const v = statusView("en", served({ sixStages: { ...six("review")!, shortlisted: true }, bookNow }));
    expect(v.move).toBe("You're on our shortlist. Book your conversation with Operations Role (Rye) below.");
    expect(v.booking?.text).toBe("");
    expect(v.booking?.book && "links" in v.booking.book ? v.booking.book.links.map((l) => l.url) : []).toEqual(["https://cal.example.test/ops"]);
    // CONTROL: no conversation open, no button, and the older order line is gone.
    const none = statusView("en", served({ sixStages: six("review") }));
    expect(none.booking).toBeNull();
    expect(none.move).toMatch(/reading your proposal/);
  });

  it("invited with no way to book yet: says the role writes with times, never \"If we shortlist it\" (the rehearsal village, 10 Dec 2026)", () => {
    const waiting = { role: "Operations Role", label: "Operations Role", url: null, links: [] };
    const v = statusView("en", served({ sixStages: six("review"), bookNow: waiting }));
    expect(v.move).toBe("We'll write to you with times for your conversation with Operations Role.");
    expect(v.move).not.toMatch(/shortlist/);
    expect(statusView("es", served({ sixStages: six("review"), bookNow: waiting })).move).toBe("Le escribiremos con horarios para su conversación con Operations Role.");
    // CONTROL: a link to book still says book below.
    expect(statusView("en", served({ sixStages: six("review"), bookNow: { ...waiting, url: "https://cal.example.test/ops", links: [{ who: null, url: "https://cal.example.test/ops" }] } })).move).toBe("Book your first conversation with Operations Role below. It's part of our review.");
  });

  it("speaks the applicant's language", () => {
    const v = statusView("es", served({ sixStages: six("agreement") }));
    expect(v.stepWords).toBe("Acuerdo");
    expect(v.move).toMatch(/dos días hábiles/);
  });

  it("passes the refine form at References and proposal AND at the Final conversation, and its fixed line at Agreement", () => {
    const open = statusView("en", served({ sixStages: six("references", { open: true, frozen: false, why: "Because.", aim: "Books.", versions: 1 }) }));
    expect(open.refine).toEqual({ open: true, frozen: false, why: "Because.", aim: "Books.", versions: 1 });
    // The lead, 27 Nov 2026: they can keep refining through the final conversation.
    const atFinal = statusView("en", served({ sixStages: six("final_interview", { open: true, frozen: false, why: "Because.", aim: "Books.", versions: 1 }) }));
    expect(atFinal.refine?.open).toBe(true);
    expect(atFinal.tasks?.map((t) => t.key)).toEqual(["conversation", "proposal"]);
    const fixed = statusView("en", served({ sixStages: six("agreement", { open: false, frozen: true, why: "", aim: "", versions: 1 }) }));
    expect(fixed.refine?.frozen).toBe(true);
    expect(statusView("en", served({ sixStages: six("review") })).refine).toBeNull();
  });

  it("REFINE AT EVERY STAGE (the lead, 27 Nov 2026): Received and Our review offer the refine button too, the open conversation's first", () => {
    const refine = { open: true, frozen: false, why: "a", aim: "b", versions: 0 };
    const received = statusView("en", served({ sixStages: six("received", refine) }));
    expect(received.tasks?.map((t) => [t.key, t.action])).toEqual([["proposal", "Change your proposal"]]);
    expect(received.refine).not.toBeNull();
    const bookNow = { role: "Operations Role", label: "Ops", url: "https://cal.example.test/ops", links: [{ who: null, url: "https://cal.example.test/ops" }] };
    const review = statusView("en", served({ sixStages: six("review", refine), bookNow }));
    expect(review.tasks?.map((t) => [t.key, t.action])).toEqual([["conversation", "Book with Ops"], ["proposal", "Change your proposal"]]);
    // Not yet invited: the refine button alone, no conversation row.
    expect(statusView("en", served({ sixStages: six("review", refine) })).tasks?.map((t) => t.key)).toEqual(["proposal"]);
  });

  it("QA round 4: the counter-offer is a task too, so the profile card offers it; a card with its own button points nowhere else", () => {
    const v = statusView("en", served({ sixStages: { ...six("agreement", { open: false, frozen: true, why: "", aim: "", versions: 1 })!, anchorCircle: "Anchor Circle" }, offer: { mayAnswer: true, rows: [{}] } as any }));
    expect(v.tasks?.map((t) => [t.key, t.action, t.href])).toEqual([["terms", "Answer the counter-offer", "#changed-terms"]]);
    expect(sayOnProfile("en", "Book your first conversation with Ops below. It's part of our review.", true)).toBe("Book your first conversation with Ops. It's part of our review.");
    expect(sayOnProfile("en", "Book your first conversation with Ops below.")).toBe("Book your first conversation with Ops on your proposal's page.");
  });

  it("every change answered: the task is done, nothing asks again, and the move is the circle's (23 Dec 2026)", () => {
    const at = { sixStages: { ...six("agreement", { open: false, frozen: true, why: "", aim: "", versions: 1 })!, anchorCircle: "Anchor Circle" } };
    const offer = (open: number) => ({ mayAnswer: true, open, rows: [{}, {}] });
    const done = statusView("en", served({ ...at, offer: offer(0) }));
    expect(done.move).toBe("We have your answers. The Anchor Circle reads them next, and we'll write to you by email.");
    expect(done.applicantActs).toBe(false);
    // Done, with a quiet way to change the answers while the proposal is still open.
    expect(done.tasks?.map((t) => [t.key, t.state, t.done, t.action, t.href])).toEqual([["terms", "Done", true, "Change your answers", "#changed-terms"]]);
    expect(JSON.stringify(done)).not.toMatch(/To do|Answer each change|Answer the counter-offer/);
    expect(statusView("es", served({ ...at, offer: offer(0) })).move).toBe("Ya tenemos sus respuestas. El Anchor Circle las lee ahora, y le escribiremos por correo.");
    // CONTROL: one change still without an answer asks for it, and it is theirs to do.
    const one = statusView("en", served({ ...at, offer: offer(1) }));
    expect(one.move).toMatch(/Answer each change below/);
    expect(one.applicantActs).toBe(true);
    expect(one.tasks?.map((t) => [t.state, t.done, t.action])).toEqual([["To do", false, "Answer the counter-offer"]]);
  });

  it("an adopted applicant reads Start as done; a declined one keeps its own answer, over the stages it walked", () => {
    const adopted = statusView("en", served({ outcome: "adopted", sixStages: { ...six("start")!, stages: KEYS.map((key) => ({ key, state: "done" as const })) } }));
    expect(adopted.path.every((p) => p.state === "done")).toBe(true);
    // As the server answers a no after the references: what was walked is done, what never happened is skipped.
    const ended = { ...six("references")!, stages: KEYS.map((key, i) => ({ key, state: i <= 2 ? ("done" as const) : ("skipped" as const) })) };
    for (const outcome of ["declined", "withdrawn"] as const) {
      const over = statusView("en", served({ outcome, sixStages: ended }));
      expect(over.path.map((p) => [p.label, p.state])).toEqual([["Received", "done"], ["Our review", "done"], ["References and proposal", "done"]]);
      expect(over).toMatchObject({ six: false, refine: null, tasks: null });
      // Withdrawn just now, on the page still open: nothing on the path waits any more.
      expect(statusView("en", served({ outcome, sixStages: six("references") })).path.map((p) => p.label)).toEqual(["Received", "Our review"]);
    }
  });

  it("REHEARSAL FINDING 13: after the yes the references line is past and is not said; while waiting it is", () => {
    const done = KEYS.map((key) => ({ key, state: "done" as const }));
    expect(statusView("en", served({ outcome: "adopted", referencesGiven: 2, sixStages: { ...six("start")!, stages: done } })).references).toBeNull();
    expect(statusView("en", served({ outcome: "adopted", referencesGiven: 2 })).references).toBeNull();
    // CONTROL: the same count before any decision is still said.
    expect(statusView("en", served({ referencesGiven: 2, sixStages: six("review") })).references).toContain("You gave 2 references");
  });

  it("without the six stages (a member's own application), the older path stays", () => {
    const v = statusView("en", served());
    expect(v.path.map((p) => p.label)).toContain("Received");
    expect(v.refine).toBeNull();
  });

  it("QA round 1: a final conversation's button never shows before the Final conversation stage, and nothing says 'refine below' once the form is closed", () => {
    const finalBook = { role: "Final Call Role", label: "Final Call Role (Flor)", url: "https://cal.example.test/final", links: [{ who: null, url: "https://cal.example.test/final" }], final: true };
    const early = statusView("en", served({ sixStages: six("references", { open: false, frozen: false, why: "", aim: "", versions: 0 }), bookNow: finalBook }));
    expect(early.booking).toBeNull();
    expect(early.move).not.toMatch(/Final Call Role/);
    expect(JSON.stringify(early.tasks)).not.toContain("cal.example.test/final");
    const atFinal = statusView("en", served({ sixStages: six("final_interview", { open: true, frozen: false, why: "", aim: "", versions: 1 }), bookNow: finalBook }));
    expect(atFinal.move).toMatch(/final conversation with Final Call Role \(Flor\)/);
    expect(atFinal.bookGold).toBe(true);
    // CONTROL: the community conversation's button is not the final's, and shows at References and proposal.
    const community = { ...finalBook, role: "Community Role", label: "Community Role", final: false };
    expect(statusView("en", served({ sixStages: six("references"), bookNow: community })).booking).not.toBeNull();
  });

  it("QA round 1: we say we will reply only while the move is ours, and 'answer each line' only when a counter-offer exists", () => {
    const refs = statusView("en", served({ sixStages: six("references", { open: true, frozen: false, why: "a", aim: "b", versions: 0 }), referencesAsked: { given: null, mayAdd: true } }));
    expect(refs.applicantActs).toBe(true);
    // One button per action, each saying done or to do (the lead, 27 Nov 2026).
    expect(refs.tasks?.map((t) => [t.key, t.state, t.action, t.done])).toEqual([
      ["references", "To do", "Add your references", false],
      ["proposal", "You can update it", "Change your proposal", false],
      ["conversation", "Opens when it's ready", null, false],
    ]);
    expect(refs.bookGold).toBe(false);
    const waiting = statusView("en", served({ sixStages: six("agreement") }));
    expect(waiting.applicantActs).toBe(false);
    expect(waiting.move).not.toMatch(/Answer each line/);
    const countered = statusView("en", served({ sixStages: { ...six("agreement", { open: false, frozen: true, why: "", aim: "", versions: 1 })!, anchorCircle: "Anchor Circle" }, offer: { mayAnswer: true, rows: [{}] } }));
    expect(countered.move).toBe("The Anchor Circle sent a counter-offer. Answer each change below, and we'll go back and forth until we agree.");
    expect(countered.applicantActs).toBe(true);
    // With a counter-offer to answer, the fixed line steps aside.
    expect(countered.refine).toBeNull();
    // Waiting, the circle is named from the village's own circles; none named reads "the circle".
    expect(statusView("en", served({ sixStages: { ...six("agreement")!, anchorCircle: "Anchor Circle" } })).move).toBe("Your proposal is with the Anchor Circle. Each person in it says whether they consent within two business days; the whole step usually takes up to 7 days.");
    expect(statusView("en", served({ sixStages: six("agreement") })).move).toMatch(/^Your proposal is with the circle\. /);
    // The days come from the village's dial.
    expect(statusView("en", served({ sixStages: { ...six("agreement")!, agreementDays: 12 } })).move).toMatch(/up to 12 days\.$/);
  });

  it("QA round 2: 'You are shortlisted' only when it was; invited without a shortlist reads otherwise", () => {
    const bookNow = { role: "Operations Role", label: "Operations Role", url: "https://cal.example.test/ops", links: [{ who: null, url: "https://cal.example.test/ops" }] };
    const invited = statusView("en", served({ sixStages: { ...six("review")!, shortlisted: false }, bookNow }));
    expect(invited.move).toBe("Book your first conversation with Operations Role below. It's part of our review.");
    expect(invited.move).not.toMatch(/shortlist/i);
    // An older server sends no flag: never claim a shortlist it did not say.
    expect(statusView("en", served({ sixStages: six("review"), bookNow })).move).not.toMatch(/shortlist/i);
    expect(statusView("es", served({ sixStages: six("review"), bookNow })).move).not.toMatch(/preseleccionada/);
  });

  it("QA round 2: at References and proposal the stage card's gold act is 'Add your references'; the booking beside it is gold-edged", () => {
    const bookNow = { role: "Community Role", label: "Community Role", url: "https://cal.example.test/c", links: [{ who: null, url: "https://cal.example.test/c" }] };
    const v = statusView("en", served({ sixStages: six("references", { open: true, frozen: false, why: "a", aim: "b", versions: 0 }), referencesAsked: { given: null, mayAdd: true }, bookNow }));
    expect(v.primary).toEqual({ label: "Add your references", href: "#reference-form" });
    expect(v.bookGold).toBe(false);
    expect(v.booking).not.toBeNull();
    // CONTROL: once they are in, no primary, and the booking is the one gold act again.
    const sent = statusView("en", served({ sixStages: six("references", { open: true, frozen: false, why: "a", aim: "b", versions: 0 }), referencesAsked: { given: 2, mayAdd: false }, bookNow }));
    expect(sent.primary).toBeNull();
    expect(sent.bookGold).toBe(true);
    expect(statusView("en", served({ sixStages: six("review") })).primary).toBeNull();
  });

  it("QA round 2: once the references are in, the card says so and names the role that acts next", () => {
    const refine = { open: true, frozen: false, why: "a", aim: "b", versions: 0 };
    const follow = statusView("en", served({ sixStages: { ...six("references", refine)!, next: { act: "follow_up", role: "Operations Role" } }, referencesAsked: { given: 2, mayAdd: false } }));
    expect(follow.move).toBe("Your references are in. Operations Role is about to reach out to them.");
    expect(follow.move).not.toMatch(/Add your references/);
    // Never asked again; the edit button shows only while nobody has reached out.
    expect(follow.tasks?.[0]).toMatchObject({ key: "references", state: "Done", done: true, action: null });
    const editable = statusView("en", served({ sixStages: { ...six("references", refine)!, next: { act: "follow_up", role: "Operations Role" } }, referencesAsked: { given: 2, mayAdd: false, mayEdit: true } }));
    expect(editable.tasks?.[0]).toMatchObject({ action: "Edit your references", href: "#reference-form" });
    const move = statusView("en", served({ sixStages: { ...six("references", { ...refine, open: false })!, next: { act: "move", role: "Final Call Role" } }, referencesAsked: { given: 2, mayAdd: false } }));
    expect(move.move).toBe("Your references are in. Final Call Role moves you to your final conversation next.");
    // No role named: the team.
    const team = statusView("en", served({ sixStages: { ...six("references", refine)!, next: { act: "move", role: null } }, referencesAsked: { given: 1, mayAdd: false } }));
    expect(team.move).toMatch(/^Your references are in\. The team moves/);
    expect(statusView("es", served({ sixStages: { ...six("references", refine)!, next: { act: "follow_up", role: null } }, referencesAsked: { given: 1, mayAdd: false } })).move).toMatch(/^Sus referencias ya llegaron\. El equipo está por contactarlas/);
    // CONTROL: before they are in, the card points to the buttons, the first of which asks for them.
    const before = statusView("en", served({ sixStages: six("references", refine), referencesAsked: { given: null, mayAdd: true } }));
    expect(before.move).toBe("Here's what to do at this step. Each one has its own button below.");
    expect(before.tasks?.[0].action).toBe("Add your references");
  });
});
