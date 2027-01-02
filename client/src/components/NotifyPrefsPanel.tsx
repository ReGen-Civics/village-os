/**
 * Notification preferences + data rights (S16/S18): cadence choices per
 * event family, the global email switch, and the two Law-8968 surfaces —
 * export everything, or leave and be anonymized.
 */
import { BACKUP_COPY_DAYS } from "@shared/backupRetention";
import GuideDataSection from "@/components/guide/GuideDataSection";
import { useEffect, useRef, useState } from "react";
import { useLingui, Trans } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { Link } from "wouter";
import { Bell, Download, ShieldOff } from "lucide-react";
import { formatMoney } from "@shared/money";
import { authToken, clearAuthToken } from "@/lib/gameApi";
import { actionError } from "@/lib/actionOutcome";
import { IdentityConfirmField, identityBody, identityReady, useIdentityConfirm } from "@/components/auth/ConfirmWithGoogle";
import { forgetChatDrafts } from "@/components/chat/draftStore";
import { arriveAt } from "@/lib/confirmTrip";
import LeavingEnds, { leftEndedWords, useTermsLeavingEnds } from "@/components/alignment/LeavingEnds";
import { CashOwedNotice, VotesCastNotice, useUnpaidCash } from "@/components/LeavingKeeps";
import { CASH_GIVE_UP_FIELD } from "@shared/cashOwed";
import AddressNotConfirmed from "@/components/AddressNotConfirmed";
import LeavingNotices, { useLeavingNotices } from "@/components/LeavingNotices";
import EmailFromVillage from "@/components/EmailFromVillage";
import MapLightSetting from "@/components/map/MapLightSetting";
import VillageSoundToggle from "@/components/VillageSoundToggle";
import { useModuleOn } from "@/modules/ModuleProvider";
import { TASK_EMAIL_PREFS, isTaskEmailPref } from "@shared/sessionTasks";
import { failureWords } from "@/lib/failureWords";
import { useTaskWords } from "@/components/tasks/taskWords";

/** The three ways an email can arrive, drawn where the choices are. */
const CADENCE_WORDS = {
  immediate: msg({ message: "Right away", context: "notification settings, email cadence choice" }),
  daily: msg({ message: "Daily digest", context: "notification settings, email cadence choice" }),
  off: msg({ message: "In-app only", context: "notification settings, email cadence choice" }),
};
const IMMEDIATE = { v: "immediate", label: CADENCE_WORDS.immediate };
const DAILY = { v: "daily", label: CADENCE_WORDS.daily };
const OFF = { v: "off", label: CADENCE_WORDS.off };
const CADENCES: Record<string, Array<{ v: string; label: MessageDescriptor }>> = {
  questsEmail: [IMMEDIATE, DAILY, OFF],
  rolesEmail: [IMMEDIATE, DAILY, OFF],
  gratitudeEmail: [DAILY, OFF],
  mentionsEmail: [IMMEDIATE, DAILY, OFF],
  repliesEmail: [IMMEDIATE, DAILY, OFF],
  messagesEmail: [IMMEDIATE, DAILY, OFF],
  governanceEmail: [IMMEDIATE, DAILY, OFF],
};

/**
 * What a member would leave behind by deleting (`GET /api/me/holdings`): the
 * balances that keep an account at resolve and the cash still owed to them.
 * The same two reads a departure makes, so everything listed here is exactly
 * what leaving would keep.
 */
export interface OwnHoldings {
  held: Array<{ token: string; name: string; amount: number }>;
  cash: Array<{ currency: string; amountMinor: number }>;
}

const LABELS: Record<string, MessageDescriptor> = {
  questsEmail: msg({ message: "Quest decisions", context: "notification settings, name of an email kind" }),
  rolesEmail: msg({ message: "Role appointments", context: "notification settings, name of an email kind" }),
  gratitudeEmail: msg({ message: "Appreciation received", context: "notification settings, name of an email kind" }),
  mentionsEmail: msg({ message: "Someone mentions you", context: "notification settings, name of an email kind" }),
  repliesEmail: msg({ message: "Replies to your threads", context: "notification settings, name of an email kind" }),
  messagesEmail: msg({ message: "New messages", context: "notification settings, name of an email kind" }),
  governanceEmail: msg({ message: "Votes and proposals", context: "notification settings, name of an email kind" }),
};

export default function NotifyPrefsPanel({ onDeleted }: { onDeleted?: () => void }) {
  const TW = useTaskWords();
  const { t, i18n } = useLingui();
  const [prefs, setPrefs] = useState<any>(null);
  const [contactable, setContactable] = useState<boolean | null>(null);
  /**
   * Whether this member receives the operations reports at all. The daily
   * failed-actions report goes to every admin and founder (`notifyAdmins` in
   * server/index.ts), so the choice is offered to exactly them.
   */
  const [opsRecipient, setOpsRecipient] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  /**
   * Its own slot, beside the switch it is about. The panel's other `error`
   * lives with the export and delete controls at the foot of the card, and a
   * refused consent change has to be readable where the finger just was.
   */
  const [contactNote, setContactNote] = useState("");
  /**
   * The same slot again, for the switches above the consent one.
   *
   * `saveContactable` was fixed in the sweep and `save` beside it was not, so
   * this card had one control that explained a refusal and six that let the
   * switch snap back and said nothing. A member reading that sees a setting
   * that will not stay put and no reason anywhere on the page.
   */
  const [notifyNote, setNotifyNote] = useState("");
  /** Set only when an outside store did not confirm. Holds the redirect open. */
  const [farewell, setFarewell] = useState("");
  /**
   * Rye, 2026-10-30: the delete screen lists what the member holds, says it
   * cannot be recovered, and offers leaving the village instead, which keeps
   * their tokens. Read when the panel opens, so the list is the one standing
   * at the moment they are deciding. Null until it lands, and on a failed
   * read, which leaves the screen exactly as it was before this list existed.
   */
  const [holdings, setHoldings] = useState<OwnHoldings | null>(null);
  /**
   * A member with no password confirms with Google. Google sends them back to
   * this page, so a confirmation, or its refusal, reopens the delete panel
   * where they left it and brings it into view. Confirmed, the focus is on the
   * button that deletes, with what it does said beside it, and nothing is
   * deleted until they press it.
   */
  const identity = useIdentityConfirm("delete-account");
  // The aligned terms leaving ends (seat settings PR8): named before the member confirms, and again after.
  const endingTerms = useTermsLeavingEnds(confirming);
  // Cash the village still owes (round 4, R4-4): named before they confirm, and given up only with the tick.
  const cashOwed = useUnpaidCash(confirming);
  const [giveUpCash, setGiveUpCash] = useState(false);
  // What deleting cancels (round 3, finding 5): their recurring payments, named before they confirm.
  const leavingNotices = useLeavingNotices(confirming);
  /** Task emails cover Live Sessions tasks and tasks handed to a role, so the choice is offered wherever the task board shows. */
  const sessionsOn = useModuleOn("sessions");
  const governanceOn = useModuleOn("governance");
  const deletePanel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (identity.confirmed || identity.returnError) setConfirming(true);
    if (identity.returnError) setError(identity.returnError);
  }, [identity.confirmed, identity.returnError]);
  const drawn = !!prefs;
  useEffect(() => {
    if (!confirming || !drawn || !(identity.confirmed || identity.returnError)) return;
    return arriveAt(() => deletePanel.current?.querySelector<HTMLElement>(identity.confirmed ? "[data-delete-account]" : "a[href^='/api/'], input[type=password]"));
  }, [confirming, drawn, identity.confirmed, identity.returnError, identity.confirmWith]);

  const headers = () => ({ Authorization: `Bearer ${authToken()}`, "Content-Type": "application/json" });

  useEffect(() => {
    if (!confirming) return;
    let live = true;
    fetch("/api/me/holdings", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live || !d) return;
        setHoldings({ held: Array.isArray(d.held) ? d.held : [], cash: Array.isArray(d.cash) ? d.cash : [] });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [confirming]);

  useEffect(() => {
    fetch("/api/profile/prefs", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPrefs(d?.notify ?? null))
      .catch(() => {});
    fetch("/api/profile", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setContactable(d.contactable !== false);
        setOpsRecipient(d.role === "admin" || d.role === "founder");
      })
      .catch(() => {});
  }, []);

  /*
   * SWEEP (the incomplete loop). This is a CONSENT switch: it decides whether
   * other members may reach you through the relay. It moved the switch first
   * and swallowed every answer, so a member turning contact off saw it turn
   * off, the server never heard, and the messages kept coming with the screen
   * insisting they had opted out.
   *
   * The switch now follows the answer instead of leading it, and a refusal
   * puts it back where it was and says so.
   */
  const saveContactable = async (next: boolean) => {
    setContactNote("");
    const res = await fetch("/api/game/preferences", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ contactable: next }),
    }).catch(() => null);
    const wrong = actionError({ ok: !!res?.ok, error: null });
    if (wrong) {
      setContactNote(t({ message: `${wrong} Your contact setting is unchanged.`, context: "notification settings, a refused change to the contact setting leaves it as it was" }));
      return;
    }
    setContactable(next);
  };

  const save = (patch: Record<string, any>) => {
    setSaving(true);
    setNotifyNote("");
    fetch("/api/profile/prefs", { method: "PUT", headers: headers(), body: JSON.stringify({ notify: patch }) })
      .then(async (r) => {
        if (!r.ok) {
          // `r.json()` on a refusal hands back the ERROR body, and `d?.notify`
          // is then undefined, so the old code fell back to `prefs` and the
          // switch quietly returned to where it started.
          setNotifyNote(t({ message: "That did not save. These settings are unchanged.", context: "notification settings, a refused change leaves the settings as they were" }));
          return;
        }
        const d = await r.json().catch(() => null);
        setPrefs(d?.notify ?? prefs);
      })
      .catch(() => setNotifyNote(t({ message: "That did not reach the server. These settings are unchanged.", context: "notification settings, a change that did not arrive leaves the settings as they were" })))
      .finally(() => setSaving(false));
  };

  const deleteAccount = () => {
    setError("");
    fetch("/api/profile/delete-account", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ ...identityBody(identity, password), [CASH_GIVE_UP_FIELD]: giveUpCash }),
    })
      .then(async (r) => {
        const d = await r.json();
        // A refused Google confirmation is spent or stale, so the button to
        // confirm again comes back.
        if (!r.ok) { identity.reset(); throw new Error(d.message ?? d.error ?? t({ message: "Could not delete", context: "notification settings, account deletion was refused" })); }
        // Used up: a page the Back button brings out again does not offer it.
        identity.reset();
        clearAuthToken();
        // Half-written chat messages go with the account, as they do at a sign-out.
        forgetChatDrafts();
        /*
         * A member is never told "deleted" about a store that did not answer.
         *
         * Where a connected service has not confirmed, the redirect waits and
         * the sentence is shown, because a page that vanishes the instant the
         * local scrub finishes would have told this person the whole job was
         * done. Where everything confirmed, nothing changes.
         *
         * `onDeleted` signs the page out, and a signed-out page draws no settings,
         * so it is called only where there is nothing to read. The link under the
         * words loads the front page in full, and the session is already gone.
         */
        // Nor while an address never confirmed was left alone (server/lib/erasure.ts): the server's sentence says what stays.
        if (d?.external?.unconfirmed?.length || d?.external?.addressKept) {
          setFarewell([d.message || t({ message: "Some connected services have not confirmed yet.", context: "notification settings, after deletion, when a connected service has not confirmed" }), leftEndedWords(endingTerms)].filter(Boolean).join(" "));
          return;
        }
        // Terms that ended with the leaving are named once more before the page goes.
        if (endingTerms && endingTerms.length > 0) {
          setFarewell(leftEndedWords(endingTerms));
          return;
        }
        onDeleted?.();
        window.location.href = "/";
      })
      .catch((e) => setError(failureWords(e)));
  };

  if (!prefs) return null;

  return (
    <div className="bg-card rounded-2xl shadow-lg p-8">
      <div className="flex items-center gap-2 mb-4">
        <Bell className="w-5 h-5 text-notice" />
        <h2 className="font-display text-xl font-bold text-card-foreground"><Trans context="NotifyPrefsPanel, h2">Notifications &amp; your data</Trans></h2>
      </div>

      {/* min-h-11 is the TAP TARGET, not decoration: the label is what a finger
          hits, and this row measured 294x20 at 390px. WCAG 2.5.8 asks 24x24 and
          a thumb wants 44. The box grows with it so the check is findable. */}
      <label className="flex min-h-11 items-center gap-3 text-sm text-card-foreground mb-4">
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0"
          checked={!prefs.emailsOff}
          disabled={saving}
          onChange={(e) => save({ emailsOff: !e.target.checked })}
        />
        <Trans context="notification settings, switch for all email about village activity">Email me about village activity</Trans>
      </label>

      {!prefs.emailsOff && (
        <div className="space-y-2.5 mb-6">
          {Object.keys(LABELS).map((key) => (
            <div key={key} className="flex items-center justify-between gap-3">
              <label htmlFor={`notify-${key}`} className="text-sm text-muted-foreground">{i18n._(LABELS[key])}</label>
              <select
                id={`notify-${key}`}
                value={prefs[key]}
                disabled={saving}
                onChange={(e) => save({ [key]: e.target.value })}
                className="min-h-11 text-xs border border-border rounded-lg px-2 py-1.5 bg-card"
              >
                {CADENCES[key].map((c) => (
                  <option key={c.v} value={c.v}>{i18n._(c.label)}</option>
                ))}
              </select>
            </div>
          ))}
          {/* The tasks a member took on in a live session: the email when a
              call closes and a gentle note near each date, only the digest, or
              nothing. Immediate until they choose, because Rye asked for these
              emails. Its words live with the rest of the task board's. Its
              longest choice is a sentence, so on a phone the choice sits under
              its label at full width. */}
          {(sessionsOn || governanceOn) && (
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <label htmlFor="notify-tasks-email" className="text-sm text-muted-foreground">
                {TW.pref.label}
              </label>
              <select
                id="notify-tasks-email"
                value={isTaskEmailPref(prefs.tasksEmail) ? prefs.tasksEmail : "immediate"}
                disabled={saving}
                onChange={(e) => save({ tasksEmail: e.target.value })}
                className="min-h-11 w-full sm:w-auto sm:max-w-[60%] text-xs border border-border rounded-lg px-2 py-1.5 bg-card"
              >
                {TASK_EMAIL_PREFS.map((v) => (
                  <option key={v} value={v}>{TW.pref.options[v]}</option>
                ))}
              </select>
            </div>
          )}
          {/* The daily failed-actions report (`opsEmail`). Email only: the bell
              row lands either way, so the admin tab still shows what failed.
              Offered to admins and founders, the only people it goes to. */}
          {opsRecipient && (
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="notify-opsEmail" className="text-sm text-muted-foreground">
                {t({ message: "Operations reports", context: "notification settings: the daily failed-actions report email, admins and founders only" })}
                <span className="block text-xs">
                  {t({ message: "The daily list of actions that did not go through.", context: "notification settings: what the operations report is" })}
                </span>
              </label>
              <select
                id="notify-opsEmail"
                value={prefs.opsEmail === "off" ? "off" : "daily"}
                disabled={saving}
                onChange={(e) => save({ opsEmail: e.target.value })}
                className="min-h-11 text-xs border border-border rounded-lg px-2 py-1.5 bg-card"
              >
                <option value="daily">{t({ message: "Daily digest", context: "notification settings: email cadence option" })}</option>
                <option value="off">{t({ message: "In-app only", context: "notification settings: email cadence option" })}</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* Nothing to do with email. This is the moment that appears on the page
          when one of the four rare things happens: a stage crossed, a vote
          carried, a cycle settled, a quest consented. The notice itself lands
          in the bell either way, so turning this off loses no information. */}
      <label className="flex items-start gap-2 text-sm text-card-foreground mb-4">
        {/* The toggle names itself; the four moments are a description. A
            wrapping <label> read the whole paragraph as this checkbox's name. */}
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0"
          checked={prefs.celebrations !== "off"}
          disabled={saving}
          aria-label={t({ message: "Mark the rare moments on screen", context: "NotifyPrefsPanel, aria-label" })}
          aria-describedby="celebrations-hint"
          onChange={(e) => save({ celebrations: e.target.checked ? "on" : "off" })}
        />
        <span>
          <Trans context="NotifyPrefsPanel, span">Mark the rare moments on screen
          <span id="celebrations-hint" className="block text-xs text-muted-foreground">
            A stage crossed, a vote carried, a cycle settled, a quest consented. Four things, no sound.
          </span></Trans>
        </span>
      </label>

      {/* The village's own sounds (gap G8), offered only when it loaded some. */}
      <VillageSoundToggle />

      {/* The gratitude nudge (server/lib/gratitudeNudge.ts). Off means no bell
          row and no email: it is the one notice that only invites. */}
      <label className="flex items-start gap-2 text-sm text-card-foreground mb-4">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0"
          checked={prefs.gratitudeNudge !== "off"}
          disabled={saving}
          aria-label={t({ message: "Remind me before the cycle closes", context: "NotifyPrefsPanel, aria-label" })}
          aria-describedby="gratitude-nudge-hint"
          onChange={(e) => save({ gratitudeNudge: e.target.checked ? "on" : "off" })}
        />
        <span>
          <Trans context="NotifyPrefsPanel, span">Remind me before the cycle closes
          <span id="gratitude-nudge-hint" className="block text-xs text-muted-foreground">
            One note a few days before, if you still have some left to send, with the people you worked with a tap away.
          </span></Trans>
        </span>
      </label>

      {notifyNote && <p role="alert" className="text-xs text-destructive mb-4">{notifyNote}</p>}

      {/* Village Comms: gathering reminders, path emails and letters, with a
          link to the full preferences page (EmailFromVillage.tsx). */}
      <EmailFromVillage />

      {contactable !== null && (
        <div className="mb-4">
          <label className="flex min-h-11 items-center gap-3 text-sm text-card-foreground">
            {/* The setting names the control. The parenthetical says who can
                reach you and how, which is a description, not a name. */}
            <input type="checkbox" className="h-4 w-4 shrink-0" checked={contactable} onChange={(e) => saveContactable(e.target.checked)}
              aria-label={t({ message: "Contactable through the Village Map", context: "NotifyPrefsPanel, aria-label" })}
              aria-describedby="contactable-hint" />
            <Trans context="notification settings, switch for being contactable through the map">Contactable through the Village Map</Trans>
            <span id="contactable-hint" className="text-xs text-muted-foreground"><Trans context="NotifyPrefsPanel, span">(role holders only; senders see a relay, never your email)</Trans></span>
          </label>
          {contactNote && <p role="alert" className="text-xs text-destructive mt-1">{contactNote}</p>}
        </div>
      )}

      {/* D2: the member's own light on the circles map, off until they choose it. */}
      <MapLightSetting />

      <GuideDataSection />

      <div className="border-t border-border pt-4 space-y-3">
        <a
          href="/api/profile/export"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-foreground hover:text-foreground/80"
          onClick={(e) => {
            // Anchor downloads can't carry the auth header; fetch + blob it.
            e.preventDefault();
            setError("");
            fetch("/api/profile/export", { headers: headers() })
              .then((r) => {
                // fetch resolves for 4xx too, so without this check an
                // expired session downloaded a 24-byte {"error":...} file
                // NAMED my-data.json — a member could believe they held
                // their whole record and be holding an error message.
                if (!r.ok) throw new Error("export failed");
                return r.blob();
              })
              .then((b) => {
                const url = URL.createObjectURL(b);
                const a = document.createElement("a");
                a.href = url;
                a.download = "my-data.json";
                a.click();
                URL.revokeObjectURL(url);
              })
              .catch(() => setError(t({ message: "Could not build your export. Please sign in again and retry.", context: "notification settings, the data export could not be built" })));
          }}
        >
          <Trans context="NotifyPrefsPanel, a"><Download className="w-4 h-4" />
          Download everything the village holds about me
        </Trans></a>
        {/* Rendered OUTSIDE the delete-confirmation branch: `error` is shared
            with that flow, and its only renderer used to live in there, so an
            export failure was written to state nothing displayed. While that
            confirmation is open it says it, once. */}
        {error && !confirming && <p role="alert" className="text-xs text-destructive">{error}</p>}

        {farewell ? (
          <div role="status" className="rounded-xl border border-notice/60 bg-muted p-4">
            <p className="text-xs text-notice">{farewell}</p>
            {/* A real link: it goes somewhere (whole-app QA, 25 Nov 2026). A plain href, so the page reloads
                signed out rather than keeping the deleted account's state in memory. */}
            <a href="/" className="mt-2 inline-flex min-h-11 items-center text-sm text-notice underline">
              <Trans context="NotifyPrefsPanel, button">I have read this
            </Trans></a>
          </div>
        ) : !confirming ? (
          <button
            // Clear a stale export error on the way in, so it cannot appear
            // to be about the deletion the member is now considering.
            onClick={() => { setError(""); setConfirming(true); }}
            className="inline-flex items-center gap-2 text-sm text-destructive hover:text-destructive/80"
          >
            <Trans context="NotifyPrefsPanel, button"><ShieldOff className="w-4 h-4" />
            Delete my account
          </Trans></button>
        ) : (
          <div ref={deletePanel} className="rounded-xl border border-destructive/70 bg-destructive/10 p-4">
            <p className="text-xs text-destructive mb-2">
              <Trans context="NotifyPrefsPanel, p">This anonymizes you permanently: your name, contact details and profile are
              scrubbed everywhere. The village's shared history (settlements, quest
              records) keeps its numbers, without your name on them. This cannot be undone.
            </Trans></p>
            {/* How long backups keep an earlier copy (the lead, 14 Dec 2026; shared/backupRetention.ts), once that number is set. */}
            {BACKUP_COPY_DAYS != null && BACKUP_COPY_DAYS > 0 ? (
              <p className="text-xs text-destructive mb-2" data-backup-days={BACKUP_COPY_DAYS}>
                {t({ message: `Backups keep an earlier copy for up to ${BACKUP_COPY_DAYS} days, then that goes too.`, context: "NotifyPrefsPanel, the erasure promise: how long backups keep an earlier copy" })}
              </p>
            ) : null}
            {holdings && (holdings.held.length > 0 || holdings.cash.length > 0) && (
              <div className="mb-3 rounded-lg border border-destructive/40 bg-card p-3" aria-label={t({ message: "What you still hold here", context: "NotifyPrefsPanel, aria-label" })} role="group">
                <p className="text-xs font-semibold text-card-foreground mb-1"><Trans context="NotifyPrefsPanel, p">What you still hold here</Trans></p>
                <ul className="text-xs text-card-foreground list-disc pl-5 space-y-0.5">
                  {holdings.held.map((h) => (
                    <li key={h.token}>{h.amount} {h.name}</li>
                  ))}
                  {holdings.cash.map((c) => (
                    <li key={c.currency}><Trans context="NotifyPrefsPanel, li">{formatMoney(c.amountMinor, c.currency)} in cash the village still owes you</Trans></li>
                  ))}
                </ul>
                <p className="text-xs text-destructive mt-2">
                  <Trans context="NotifyPrefsPanel, p">Deleting your account leaves all of this behind, and none of it can be recovered.
                  Nobody can sign in to this account again.
                </Trans></p>
                <p className="text-xs text-card-foreground mt-2">
                  <Trans context="NotifyPrefsPanel, p"><Link href="/rights?focus=begin-departure#leaving-well" className="font-medium underline">
                    Leave the village instead
                  </Link>
                  . Leaving keeps your account, your tokens and any cash owed to you, and you stay on as a former member.
                </Trans></p>
              </div>
            )}
            <LeavingEnds titles={endingTerms} />
            <CashOwedNotice count={cashOwed} door="deletion" givenUp={giveUpCash} onGiveUp={setGiveUpCash} />
            <VotesCastNotice />
            <LeavingNotices notices={leavingNotices} />
            <AddressNotConfirmed open={confirming} />
            <div className="flex flex-wrap items-center gap-2">
              <IdentityConfirmField
                state={identity}
                action="delete-account"
                password={password}
                onPassword={setPassword}
                placeholder={t({ message: "Confirm your password", context: "NotifyPrefsPanel, placeholder" })}
                inputClassName="text-sm border border-destructive/70 rounded-lg px-3 py-1.5"
              />
              {identity.confirmed && (
                <p id="delete-plainly" className="text-sm font-semibold text-destructive">
                  {t({ message: "This deletes your account.", context: "NotifyPrefsPanel, back from Google, beside the button that deletes" })}
                </p>
              )}
              <button onClick={deleteAccount} disabled={!identityReady(identity, password) || (!!cashOwed && !giveUpCash)} data-delete-account=""
                aria-describedby={identity.confirmed ? "delete-plainly" : undefined}
                className="text-sm bg-destructive text-destructive-foreground rounded-lg px-3 py-1.5 font-medium disabled:opacity-40">
                <Trans context="NotifyPrefsPanel, button">Delete forever
              </Trans></button>
              <button onClick={() => { setConfirming(false); setPassword(""); setError(""); setGiveUpCash(false); }}
                className="text-sm text-muted-foreground">
                <Trans context="NotifyPrefsPanel, button">Cancel
              </Trans></button>
            </div>
            {error && <p role="alert" className="text-xs text-destructive mt-2">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
