/**
 * THE PROOF OF A KEY WHOSE ENGLISH A PRODUCER BUILDS IN A HELPER (client/src/lib/noticeKeys.gate.test.ts, server/lib/noticeProofs.test.ts).
 *
 * Most keys are proved from the producer's own source: its title is a string or a template, so the gate reads the English off the
 * call. A producer that writes `SESSION_NOTICES.nightOpen(closed.title)` writes no English the gate can read, so the key carries a
 * proof instead: the exact source text the producer writes for the part, the conditions under which its `words` names this key,
 * and the expression each value comes from. The gate holds the producer to that text; server/lib/noticeProofs.test.ts runs the
 * real helper with sample values and holds the key's English to what it says. Each area writes its proofs in its own file here and
 * exports them as `<AREA>_NOTICE_PROOFS`.
 */
export interface NoticeProofPart {
  /** The source text the producer writes for this part, whitespace folded. */
  src: string;
  /**
   * The conditions of the producer's ternaries on the way to this key, in order: `cond` where it took the first branch,
   * `!(cond)` where it took the other. Empty when the producer's `words` names this key unconditionally.
   */
  guards?: readonly string[];
}

export interface NoticeProof {
  title?: NoticeProofPart;
  body?: NoticeProofPart;
  /** Each value the key names and the expression the producer passes for it. */
  params: Readonly<Record<string, string>>;
}
