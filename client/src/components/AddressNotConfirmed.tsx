/**
 * WHAT STAYS BEHIND WHEN AN ADDRESS WAS NEVER CONFIRMED, said before the press.
 *
 * An account's address counts as its own once it is proved, or the village accepted the member, so closing an account takes what was sent from
 * the address signed out only when the member confirmed it (server/lib/erasure.ts). After the closing nobody
 * can confirm it any more, so the delete panel and the departure page say it first, with the button that
 * sends the confirmation. It never says whether anything stands at the address: that would be an answer
 * about whoever reads the mailbox. A member whose address counts already, or a failed read, sees nothing here.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { authToken } from "@/lib/gameApi";
import { BTN_SECONDARY } from "@/components/journey/look";

export default function AddressNotConfirmed({ open = true }: { open?: boolean }) {
  const { t } = useLingui();
  const [main, setMain] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${authToken()}` });

  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/profile/leaving-notices", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (live && typeof d?.addressToConfirm === "string") setMain(d.addressToConfirm);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open]);

  const send = async () => {
    const d = await fetch("/api/auth/verify-email/send", { method: "POST", headers: headers(), body: "{}" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    setNote(
      d?.emailed || d?.already
        ? t({ message: "Sent. Open the link in that email, then come back to this page.", context: "address not confirmed: the letter went" })
        : t({ message: "The village could not send the email just now. Try again later.", context: "account emails: proof not sent" }),
    );
  };

  if (!open || !main) return null;
  return (
    <div data-address-not-confirmed="" className="mb-3 mt-3 rounded-lg border border-notice/60 bg-card p-3 text-xs text-card-foreground">
      <p>
        <Trans context="address not confirmed: before closing an account">
          You have not confirmed <strong className="break-all">{main}</strong> yet. If your account closes now, anything sent from that address without signing in, such as a form, an application, a home request or a
          guest's place, stays here. Confirm the address first, and those go too.
        </Trans>
      </p>
      <button type="button" className={`${BTN_SECONDARY} mt-2`} onClick={() => void send()}>
        <Trans context="account emails: button">Send a confirmation email</Trans>
      </button>
      {note && <p role="status" className="mt-2">{note}</p>}
    </div>
  );
}
