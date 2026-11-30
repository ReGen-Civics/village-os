/**
 * "SEND ME MY LINK AGAIN" (the lead, 30 Nov 2026), under a status link that does not open. The address typed here is
 * only asked to send to itself: the server mails each of its proposals' pages to that address alone, and answers the
 * same whether or not it has any (server/routes/applicationReview.ts, POST /api/application-status/link-again), so this
 * screen says the same thing either way.
 */
import { useState } from "react";
import { BTN_SECONDARY, FIELD, HINT, LABEL } from "@/components/journey/look";
import type { ApplicantMessages } from "@shared/applicantWords";

export default function LinkAgain({ words }: { words: ApplicantMessages["status"]["linkAgain"] }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/application-status/link-again", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim() }) });
      setSaid(res.status === 429 ? words.tooMany : words.sent);
    } catch {
      setSaid(words.sent);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mt-5 grid gap-3 border-t border-border/60 pt-5" onSubmit={(e) => void send(e)} data-link-again="">
      <p className={HINT}>{words.lede}</p>
      <label htmlFor="link-again-email" className={LABEL}>
        {words.label}
      </label>
      <input id="link-again-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      <button type="submit" className={`${BTN_SECONDARY} justify-self-start`} disabled={busy} data-link-again-send="">
        {words.button}
      </button>
      {said && (
        <p role="status" className="text-sm text-foreground" data-link-again-said="">
          {said}
        </p>
      )}
    </form>
  );
}
