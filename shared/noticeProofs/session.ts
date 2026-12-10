/**
 * THE SESSION AREA'S HAND PROOFS (shared/noticeProofs/noticeProof.ts says what a proof is). Every title here is built by a helper in
 * shared/sessions.ts, shared/sessionLibrary.ts or shared/sessionAdvice.ts; server/lib/noticeProofs.test.ts runs each with sample
 * values and holds the key's English to it.
 */
import type { NoticeProof } from "./noticeProof";

export const SESSION_NOTICE_PROOFS = {
  "session.nightConsented": { title: { src: "SESSION_NOTICES.nightSettled(n.title, n.consented)", guards: ["n.consented"] }, params: { title: "n.title" } },
  "session.nightOver": { title: { src: "SESSION_NOTICES.nightSettled(n.title, n.consented)", guards: ["!(n.consented)"] }, params: { title: "n.title" } },
  "session.actionHeld": { title: { src: "SESSION_NOTICES.actionHeld(closed.title)" }, params: { title: "closed.title" } },
  "session.nightOpen": { title: { src: "SESSION_NOTICES.nightOpen(closed.title)" }, params: { title: "closed.title" } },
  "session.itemTaken": { title: { src: "LIBRARY_NOTICES.taken(s.sessionTitle)" }, params: { sessionTitle: "s.sessionTitle" } },
  "session.itemResolved": { title: { src: "LIBRARY_NOTICES.resolved(s.sessionTitle)", guards: ['t.as === "resolved"'] }, params: { sessionTitle: "s.sessionTitle" } },
  "session.itemDismissed": { title: { src: "LIBRARY_NOTICES.dismissed(s.sessionTitle)", guards: ['!(t.as === "resolved")'] }, params: { sessionTitle: "s.sessionTitle" } },
  "session.itemTakenUp": { title: { src: "LIBRARY_NOTICES.takenUp", guards: ['t.outcome === "taken_up"'] }, params: {} },
  "session.itemBack": { title: { src: "LIBRARY_NOTICES.back", guards: ['!(t.outcome === "taken_up")'] }, params: {} },
  "session.taskBack": { title: { src: "TASK_NOTICES.back(step.text)" }, params: { text: "cutText(step.text, 80)" } },
  "session.adviceGiven": { title: { src: "ADVICE_NOTICES.given(out.value.advisorName)" }, params: { advisor: "out.value.advisorName" } },
  "session.adviceDecided": { title: { src: "ADVICE_NOTICES.decided(out.value.askerName)" }, params: { asker: "out.value.askerName" } },
  "session.taskUnheld": { title: { src: "title" }, params: { sessionTitle: "s.title", seatName: 'seatName.get(r.ownerSeatId ?? "") ?? TASK_COPY.seatUnnamed' } },
} as const satisfies Record<string, NoticeProof>;
