/**
 * THE VILLAGE'S OWN HALF OF COMMS SETTINGS: the postal address, the reply-to
 * inboxes, who writes back for each path, the tick-box words, the recap
 * questions, who runs comms, the investor review and the rehearsal inbox (the
 * comms build spec 5.15, items 5 to 12). The provider half is in
 * CommsSetupEditors.tsx.
 *
 * Each editor saves only the field it shows, so a save never writes the
 * platform's defaults into the village's document by accident: a village that
 * never touched the tick-box words keeps inheriting better ones.
 *
 * Light-only, like every admin surface.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { DEFAULT_CONSENT_TEXT, DEFAULT_RECAP_QUESTIONS } from "@shared/comms/settings";
import { refusal } from "@/components/admin/adminApi";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { changedKeys } from "@/lib/unsavedChanges";
import { commsCall, whenOfIso, type SettingsPayload } from "./commsSettingsApi";
import { EmailField } from "./EmailField";
import { Refused, inputCls, primaryCls, secondaryCls, useSaver, type EditorProps } from "./CommsSetupEditors";
import { Trans, useLingui } from "@lingui/react/macro";

const SETTINGS = "/admin/comms/settings";

// ── 5. The postal address ───────────────────────────────────────────────────

export function PostalAddressEditor(props: EditorProps) {
  const { t } = useLingui();
  const [draft, setDraft] = useState(props.data.settings.postalAddress);
  const { refused, saveForBar } = useSaver(props);
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-sm font-medium text-gray-700 block mb-1"><Trans context="CommsSetupWords, span">Postal address</Trans></span>
        <textarea
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t({ message: "Street and number\nTown, postcode\nCountry", context: "CommsSetupWords, placeholder" })}
          className={`${inputCls} font-sans`}
        />
      </label>
      <p className="text-xs text-gray-500"><Trans context="CommsSetupWords, p">It goes in the footer of every email the village sends in bulk, the way it would on an envelope.</Trans></p>
      <SaveBar
        count={draft.trim() === props.data.settings.postalAddress.trim() ? 0 : 1}
        onSave={() => saveForBar(SETTINGS, "PUT", { postalAddress: draft })}
        onDiscard={() => setDraft(props.data.settings.postalAddress)}
        what={t({ message: "the postal address", context: "save bar, what is being saved: the postal address" })}
      />
      <Refused text={refused} />
    </div>
  );
}

// ── 6. The reply-to inbox for each path: the old Email Settings ────────────

interface Inboxes {
  investor: string;
  steward: string;
  resident: string;
  prosperity: string;
}

/**
 * The four inboxes each kind of form is routed to, read from and saved to
 * `/api/admin/email-config` exactly as the old Email Settings screen did, so
 * every route and every link that knew that screen keeps working. The same
 * inboxes receive replies to each path's emails.
 */
export function ReplyToEditor(props: EditorProps) {
  const { t } = useLingui();
  const { password } = props;
  // Each path by the name this village gives it (Admin, Paths & Stages).
  const pathName = (id: string, fallback: string) => props.data.paths.find((p) => p.id === id)?.label || fallback;
  const [cfg, setCfg] = useState<Inboxes>({ investor: "", steward: "", resident: "", prosperity: "" });
  const [loading, setLoading] = useState(true);
  /** The inboxes as the server last had them. */
  const [held, setHeld] = useState<Inboxes | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await commsCall<Partial<Inboxes>>("/admin/email-config", password);
    if (r.ok) {
      const got = {
        investor: r.data.investor ?? "",
        steward: r.data.steward ?? "",
        resident: r.data.resident ?? "",
        prosperity: r.data.prosperity ?? "",
      };
      setCfg(got);
      setHeld(got);
    } else {
      toast.error(t({ message: "Failed to load email settings", context: "CommsSetupWords, toast" }));
    }
    setLoading(false);
  }, [password, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (): Promise<SaveResult> => {
    const r = await commsCall("/admin/email-config", password, { method: "PUT", body: cfg });
    if (!r.ok) return { ok: false, reason: refusal(r.data, t({ message: "Failed to save", context: "mail settings, reply-to inboxes: when a save is refused with no reason given" })) };
    setHeld(cfg);
    // The checklist reads the same document, so it is asked again.
    const fresh = await commsCall<SettingsPayload>(SETTINGS, password);
    if (fresh.ok) props.apply(fresh.data);
    return { ok: true };
  };

  if (loading) return <p className="text-sm text-muted-foreground"><Trans context="CommsSetupWords, p">Loading...</Trans></p>;
  const prosperityPath = pathName("prosperity-creator", t({ message: "Prosperity Creator", context: "mail settings, reply-to inboxes: the name of the Prosperity Creator path when the village has not renamed it" }));
  const investorPath = pathName("investor", t({ message: "Investor", context: "mail settings, reply-to inboxes: the name of the investor path when the village has not renamed it" }));
  const stewardPath = pathName("steward", t({ message: "Village Steward", context: "mail settings, reply-to inboxes: the name of the steward path when the village has not renamed it" }));
  const residentPath = pathName("resident", t({ message: "Resident", context: "mail settings, reply-to inboxes: the name of the resident path when the village has not renamed it" }));
  return (
    <div className="space-y-4">
      <EmailField
        label={t({ message: "Business Inquiries (Prosperity / Contact)", context: "CommsSetupWords, label" })}
        value={cfg.prosperity}
        onChange={(v) => setCfg({ ...cfg, prosperity: v })}
        hint={t({ message: `Receives business and contact form submissions, and replies to the ${prosperityPath} path.`, context: "mail settings, reply-to inboxes: hint under the business inquiries inbox" })}
      />
      <EmailField
        label={t({ message: "Investor", context: "CommsSetupWords, label" })}
        value={cfg.investor}
        onChange={(v) => setCfg({ ...cfg, investor: v })}
        hint={t({ message: `Receives investor enquiries and document requests, and replies to the ${investorPath} path.`, context: "mail settings, reply-to inboxes: hint under the investor inbox" })}
      />
      <EmailField
        label={t({ message: "Core Team (Steward)", context: "CommsSetupWords, label" })}
        value={cfg.steward}
        onChange={(v) => setCfg({ ...cfg, steward: v })}
        hint={t({ message: `Receives ${stewardPath} proposals, and replies to the ${stewardPath} path.`, context: "mail settings, reply-to inboxes: hint under the core team inbox" })}
      />
      <EmailField
        label={t({ message: "Resident", context: "CommsSetupWords, label" })}
        value={cfg.resident}
        onChange={(v) => setCfg({ ...cfg, resident: v })}
        hint={t({ message: `Receives ${residentPath} proposals and waitlist signups, and replies to the ${residentPath} path.`, context: "mail settings, reply-to inboxes: hint under the resident inbox" })}
      />
      <SaveBar
        count={held ? changedKeys<Record<string, unknown>>({ ...held }, { ...cfg }).length : 0}
        onSave={save}
        onDiscard={() => held && setCfg(held)}
        what={t({ message: "the reply-to inboxes", context: "save bar, what is being saved: the reply-to inboxes" })}
      />
    </div>
  );
}

// ── 7. Who writes back for each path ────────────────────────────────────────

export function PathContactsEditor(props: EditorProps) {
  const { t } = useLingui();
  const { data } = props;
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.paths.map((p) => [p.id, data.settings.pathContacts[p.id] ?? ""])),
  );
  const { refused, saveForBar } = useSaver(props);
  const heldContacts = Object.fromEntries(data.paths.map((p) => [p.id, data.settings.pathContacts[p.id] ?? ""]));
  const known = new Set(data.members.map((m) => m.id));
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        <Trans context="CommsSetupWords, p">At three weeks, each path's journey asks this person to write to whoever is walking it. With nobody named, the request goes to the path's
        inbox above.
      </Trans></p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {data.paths.map((p) => (
          <label key={p.id} className="block">
            <span className="text-sm font-medium text-gray-700 block mb-1">{p.label}</span>
            <select
              value={draft[p.id] ?? ""}
              onChange={(e) => setDraft({ ...draft, [p.id]: e.target.value })}
              className={inputCls}
            >
              <option value="">{t({ message: "Nobody yet", context: "mail settings, who writes back for a path: nobody is named" })}</option>
              {draft[p.id] && !known.has(draft[p.id]) && <option value={draft[p.id]}>{t({ message: "A member who has left", context: "mail settings, who writes back for a path: the person named is no longer a member" })}</option>}
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <SaveBar
        count={changedKeys<Record<string, unknown>>(heldContacts, draft).length}
        onSave={() => saveForBar(SETTINGS, "PUT", { pathContacts: draft })}
        onDiscard={() => setDraft(heldContacts)}
        what={t({ message: "the path contacts", context: "save bar, what is being saved: who writes back for each path" })}
      />
      <Refused text={refused} />
    </div>
  );
}

// ── 8. The tick-box words ───────────────────────────────────────────────────

export function ConsentWordsEditor(props: EditorProps) {
  const { t } = useLingui();
  const current = props.data.settings.consentText;
  const [draft, setDraft] = useState(current);
  const { busy, refused, save, saveForBar } = useSaver(props);
  const own = current !== DEFAULT_CONSENT_TEXT;
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-sm font-medium text-gray-700 block mb-1"><Trans context="CommsSetupWords, span">The words beside the box</Trans></span>
        <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className={`${inputCls} font-sans`} />
      </label>
      <p className="text-xs text-gray-500">
        <Trans context="CommsSetupWords, p">Every public form that leads to a path shows these words beside its tick-box. Ticked, the person is walked through the next steps by
        email. Left unticked, they get the acknowledgement and nothing more.
      </Trans></p>
      <div className="flex flex-wrap gap-2">
        <SaveBar
          count={draft.trim() === current.trim() ? 0 : 1}
          onSave={async () => (!draft.trim() ? { ok: false, reason: t({ message: "The words beside the box cannot be blank.", context: "mail settings, tick-box words: the field is blank" }) } : saveForBar(SETTINGS, "PUT", { consentText: draft }))}
          onDiscard={() => setDraft(current)}
          what={t({ message: "the tick-box words", context: "save bar, what is being saved: the tick-box words" })}
        />
        {own && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (await save(SETTINGS, "PUT", { consentText: "" }, t({ message: "Back to the platform's words", context: "mail settings, tick-box words: toast after going back to the platform's words" }))) setDraft(DEFAULT_CONSENT_TEXT);
            }}
            className={secondaryCls}
          >
            <Trans context="CommsSetupWords, button">Use the platform's words
          </Trans></button>
        )}
      </div>
      <Refused text={refused} />
    </div>
  );
}

// ── 9. The two recap questions ──────────────────────────────────────────────

export function RecapQuestionsEditor(props: EditorProps) {
  const { t } = useLingui();
  const current = props.data.settings.recapQuestions;
  const [first, setFirst] = useState(current[0]);
  const [second, setSecond] = useState(current[1]);
  const { busy, refused, save, saveForBar } = useSaver(props);
  const own = current[0] !== DEFAULT_RECAP_QUESTIONS[0] || current[1] !== DEFAULT_RECAP_QUESTIONS[1];
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-sm font-medium text-gray-700 block mb-1"><Trans context="CommsSetupWords, span">First question, answered yes or no with one click</Trans></span>
        <input type="text" value={first} onChange={(e) => setFirst(e.target.value)} className={inputCls} />
      </label>
      <label className="block">
        <span className="text-sm font-medium text-gray-700 block mb-1"><Trans context="CommsSetupWords, span">Second question, answered in a few words</Trans></span>
        <input type="text" value={second} onChange={(e) => setSecond(e.target.value)} className={inputCls} />
      </label>
      <div className="flex flex-wrap gap-2">
        <SaveBar
          count={(first !== current[0] ? 1 : 0) + (second !== current[1] ? 1 : 0)}
          onSave={async () => (!first.trim() || !second.trim() ? { ok: false, reason: t({ message: "Both recap questions need words.", context: "mail settings, recap questions: a question is blank" }) } : saveForBar(SETTINGS, "PUT", { recapQuestions: [first, second] }))}
          onDiscard={() => { setFirst(current[0]); setSecond(current[1]); }}
          what={t({ message: "the recap questions", context: "save bar, what is being saved: the recap questions" })}
        />
        {own && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (await save(SETTINGS, "PUT", { recapQuestions: null }, t({ message: "Back to the platform's questions", context: "mail settings, recap questions: toast after going back to the platform's questions" }))) {
                setFirst(DEFAULT_RECAP_QUESTIONS[0]);
                setSecond(DEFAULT_RECAP_QUESTIONS[1]);
              }
            }}
            className={secondaryCls}
          >
            <Trans context="CommsSetupWords, button">Use the platform's questions
          </Trans></button>
        )}
      </div>
      <Refused text={refused} />
    </div>
  );
}

// ── 10. Who runs comms ──────────────────────────────────────────────────────

export function WhoRunsCommsEditor({ data }: EditorProps) {
  return (
    <div className="space-y-2">
      {data.holders.length ? (
        <ul className="list-disc pl-5 text-sm text-gray-700">
          {data.holders.map((h) => (
            <li key={h.id}>{h.name}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600"><Trans context="CommsSetupWords, p">Nobody holds the power to run comms through a role yet, so the admins do it.</Trans></p>
      )}
      <p className="text-xs text-gray-500">
        <Trans context="CommsSetupWords, p">Running comms is an appointment: a power group carries the power, and whoever is in that group holds it.{" "}
        <a href="/admin?tab=game-roles" className="text-teal-deep underline">
          Give it to a power group
        </a></Trans>
      </p>
    </div>
  );
}

// ── 11. Investor words reviewed ─────────────────────────────────────────────

export function InvestorWordsEditor(props: EditorProps) {
  const { t } = useLingui();
  const r = props.data.settings.investorWordsReviewed;
  const reviewedBy = r?.by ?? "";
  const reviewedOn = r ? whenOfIso(r.at) : "";
  const { busy, refused, save } = useSaver(props);
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        {r
          ? t({ message: `Reviewed by ${reviewedBy} on ${reviewedOn}.`, context: "mail settings, investor words: who reviewed them and when" })
          : t({ message: "The investor path's emails wait for a person to read them. Until then it sends only its welcome and its three-week check-in.", context: "mail settings, investor words: not reviewed yet" })}{" "}
        <a href="/admin?tab=comms-words" className="text-teal-deep underline">
          <Trans context="CommsSetupWords, a">Read them in Words
        </Trans></a>
      </p>
      {r ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => save(SETTINGS, "PUT", { investorWordsReviewed: false }, t({ message: "Review cleared", context: "mail settings, investor words: toast after clearing the review" }))}
          className={secondaryCls}
        >
          <Trans context="CommsSetupWords, button">Clear the review
        </Trans></button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => save(SETTINGS, "PUT", { investorWordsReviewed: true }, t({ message: "Marked as reviewed", context: "mail settings, investor words: toast after marking them reviewed" }))}
          className={primaryCls}
        >
          <Trans context="CommsSetupWords, button">I have read the investor emails
        </Trans></button>
      )}
      <Refused text={refused} />
    </div>
  );
}

// ── 12. The rehearsal inbox ─────────────────────────────────────────────────

export function RehearsalInboxEditor(props: EditorProps) {
  const { t } = useLingui();
  const named = props.data.settings.rehearsalTo;
  const adminNames = props.data.admins.join(", ");
  const [draft, setDraft] = useState(named.join(", "));
  const { busy, refused, save, saveForBar } = useSaver(props);
  const list = draft
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        <Trans context="CommsSetupWords, p">While comms is in preview, every gathering, path and letter email goes to these addresses instead of to the person, marked as a
        rehearsal. Password links and member notices still reach their person.</Trans>{" "}
        {named.length ? "" : adminNames ? t({ message: `With none named, rehearsals go to the admins: ${adminNames}.`, context: "mail settings, rehearsal inbox: none named, these admins get the rehearsals" }) : t({ message: "With none named, rehearsals go to the admins.", context: "mail settings, rehearsal inbox: none named, the admins get the rehearsals" })}
      </p>
      <label className="block">
        <span className="text-sm font-medium text-gray-700 block mb-1"><Trans context="CommsSetupWords, span">Rehearsal inbox</Trans></span>
        <input
          type="text"
          inputMode="email"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t({ message: "one@example.org, two@example.org", context: "CommsSetupWords, placeholder" })}
          className={inputCls}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <SaveBar
          count={JSON.stringify(list) === JSON.stringify(named) ? 0 : 1}
          onSave={async () => (list.length === 0 ? { ok: false, reason: t({ message: "Name at least one address, or use the button to send rehearsals to the admins.", context: "mail settings, rehearsal inbox: the field is blank" }) } : saveForBar(SETTINGS, "PUT", { rehearsalTo: list }))}
          onDiscard={() => setDraft(named.join(", "))}
          what={t({ message: "the rehearsal inbox", context: "save bar, what is being saved: the rehearsal inbox" })}
        />
        {named.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (await save(SETTINGS, "PUT", { rehearsalTo: [] }, t({ message: "Rehearsals go to the admins again", context: "mail settings, rehearsal inbox: toast after sending rehearsals to the admins again" }))) setDraft("");
            }}
            className={secondaryCls}
          >
            <Trans context="CommsSetupWords, button">Send rehearsals to the admins
          </Trans></button>
        )}
      </div>
      <Refused text={refused} />
    </div>
  );
}
