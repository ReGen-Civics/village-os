/**
 * COMMS SETTINGS: everything a founder supplies to make the village's email
 * work, in one place, editable then and later (the comms build spec 5.15 and 6).
 *
 * Rye, 2026-10-02: "For all the things you need from me (all founders would
 * need to add them) add them all in the admin setup for the comms so that
 * founders can add/edit these vital details."
 *
 * THE SCREEN, top to bottom:
 *
 *   the setup checklist   thirteen items, each with what is true now, what to
 *                         do next, and its own editor underneath. An item that
 *                         is required and not done opens by itself; every
 *                         other item opens with Change.
 *   the dials             the `comms.*` game variables, through the same card
 *                         and the same route the Module Library uses
 *                         (ModuleSettingsSection), so there is one editor for
 *                         a dial wherever it shows.
 *   Pause all             holds every kind of email except essential mail and
 *                         member notices.
 *
 * It began as the old Email Settings (moved out of Admin.tsx by the foundation
 * lane), and that screen lives on as item 6: the same four inboxes, read from
 * and saved to `/api/admin/email-config`. The old `email-settings` tab key
 * still renders this screen.
 *
 * NOT MODULE-GATED. A village sets up its sending before it turns anything on
 * (client/src/lib/adminNav.ts leaves this tab out of TAB_MODULE on purpose).
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, Circle } from "lucide-react";
import type { SetupItem, SetupKey } from "@shared/comms/settings";
import ModuleSettingsSection from "@/components/admin/ModuleSettingsSection";
import { refusal } from "@/components/admin/adminApi";
import { useLandingFocus, useSettingFromAddress } from "@/components/admin/settingFocus";
import { commsLanding, TEST_EMAIL_BUTTON_ID } from "./commsLanding";
import MailNow from "./MailNow";
import DeliveryDangerZone from "./DeliveryDangerZone";
import { commsCall, type SettingsPayload } from "./commsSettingsApi";
import {
  ApiKeyEditor,
  DeliveryReportsEditor,
  DomainEditor,
  SenderEditor,
  secondaryCls,
  type EditorProps,
} from "./CommsSetupEditors";
import {
  ConsentWordsEditor,
  InvestorWordsEditor,
  PathContactsEditor,
  PostalAddressEditor,
  RecapQuestionsEditor,
  RehearsalInboxEditor,
  ReplyToEditor,
  WhoRunsCommsEditor,
} from "./CommsSetupWords";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";

// The investor packet card in Admin edits two of the same inboxes with the
// same field, and imports it from here through the comms barrel.
export { EmailField } from "./EmailField";

/**
 * One editor per checklist item. Keyed by the union, so an item with no editor
 * does not compile. The test email has none: it is an act, and it lives at the
 * top of the page in Mail now.
 */
const EDITORS: Record<Exclude<SetupKey, "test-email">, ComponentType<EditorProps>> = {
  "api-key": ApiKeyEditor,
  domain: DomainEditor,
  sender: SenderEditor,
  "delivery-reports": DeliveryReportsEditor,
  "postal-address": PostalAddressEditor,
  "reply-to": ReplyToEditor,
  "path-contacts": PathContactsEditor,
  "consent-words": ConsentWordsEditor,
  "recap-questions": RecapQuestionsEditor,
  "who-runs-comms": WhoRunsCommsEditor,
  "investor-words": InvestorWordsEditor,
  "rehearsal-inbox": RehearsalInboxEditor,
};

/** What the comms module's lifecycle means for what this screen sets up. */
function lifecycleNote(lifecycle: string): { tone: "amber" | "gray" | "teal"; text: string } {
  if (lifecycle === "preview") {
    return {
      tone: "amber",
      text: i18n._(msg({ message: "Comms is rehearsing. Every gathering, path and letter email goes to the rehearsal inbox, marked as a rehearsal, and nobody else receives one.", context: "mail settings, note under the page heading while Comms is rehearsing" })),
    };
  }
  if (lifecycle === "members" || lifecycle === "public") {
    return { tone: "teal", text: i18n._(msg({ message: "Comms is live. Changes here apply to the next email.", context: "mail settings, note under the page heading while Comms is live" })) };
  }
  return {
    tone: "gray",
    text: i18n._(msg({ message: "Comms is off. Set everything up here first. Password links, confirmations and member notices still go out while it is off.", context: "mail settings, note under the page heading while Comms is off" })),
  };
}

function ChecklistRow({
  item,
  open,
  onToggle,
  children,
}: {
  item: SetupItem;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const isTest = item.key === "test-email";
  const panelId = `comms-setup-${item.key}`;
  return (
    <li className={`border rounded-xl bg-white ${item.done ? "border-gray-200" : item.required ? "border-amber-300" : "border-gray-200"}`}>
      <div className="flex flex-wrap items-start gap-3 p-4">
        <span
          className={`mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-full shrink-0 ${
            item.done ? "bg-green-100 text-green-700" : item.required ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-700"
          }`}
          aria-hidden="true"
        >
          {item.done ? <Check className="w-4 h-4" /> : <Circle className="w-3 h-3" />}
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-gray-900">
            {item.n}. {item.label}
            <span className="sr-only">{item.done ? t({ message: " (done)", context: "mail settings, checklist row, read aloud after the label: the step is done" }) : t({ message: " (not done yet)", context: "mail settings, checklist row, read aloud after the label: the step is not done" })}</span>
            {item.required && (
              <span className="ml-2 text-[10px] uppercase tracking-wide bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded align-middle">
                <Trans context="CommsSettings, span">required
              </Trans></span>
            )}
          </h3>
          <p className="text-sm text-gray-700 mt-1">{item.detail}</p>
          {!item.done && <p className="text-xs text-gray-500 mt-1">{item.fix}</p>}
        </div>
        {isTest ? (
          // The test is an act, and an act is never behind Change: it lives at
          // the top of the page, in Mail now. This takes the person there.
          <button
            type="button"
            onClick={() => {
              const el = document.getElementById(TEST_EMAIL_BUTTON_ID);
              el?.scrollIntoView?.({ block: "center" });
              el?.focus({ preventScroll: true });
            }}
            className={`${secondaryCls} shrink-0 max-w-full`}
          >
            <Trans context="Mail settings, checklist item 13 button">Send it from the top</Trans>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={panelId}
            className={`${secondaryCls} shrink-0 max-w-full inline-flex items-center gap-1`}
          >
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            {open ? t({ message: "Close", context: "mail settings, checklist row button: close the editor" }) : item.done ? t({ message: "Edit", context: "mail settings, checklist row button: change a step that is done" }) : t({ message: "Set up", context: "mail settings, checklist row button: set up a step that is not done" })}
            <span className="sr-only"> {item.label}</span>
          </button>
        )}
      </div>
      {open && !isTest && (
        <div id={panelId} tabIndex={-1} className="border-t border-gray-100 p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-deep">
          {children}
        </div>
      )}
    </li>
  );
}

export default function CommsSettings({ password, openIntegrations }: { password: string; openIntegrations: () => void }) {
  const { t } = useLingui();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** The rows somebody opened or closed by hand. The rest follow "required and not done". */
  /** Where a search result or a link asked to land (`?setting=comms.<item>`), read once. */
  const arrival = useSettingFromAddress();
  const landing = commsLanding(arrival.setting);
  const [toggled, setToggled] = useState<Partial<Record<SetupKey, boolean>>>(() => (landing?.open ? { [landing.open]: true } : {}));
  // A search that lands here while the page is already open opens its row too.
  const opens = landing?.open ?? null;
  useEffect(() => {
    if (opens) setToggled((prev) => (prev[opens] ? prev : { ...prev, [opens]: true }));
  }, [opens, arrival.seq]);
  useLandingFocus(landing?.focus ?? null, data !== null, arrival.seq);

  const load = useCallback(async () => {
    const r = await commsCall<SettingsPayload>("/admin/comms/settings", password);
    if (r.ok) {
      setData(r.data);
      setFailed(null);
    } else {
      setFailed(refusal(r.data, t({ message: "Comms Settings could not be read.", context: "mail settings, when the settings cannot be read" })));
    }
  }, [password, t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) {
    return (
      <div>
        <h2 className="text-xl font-bold text-gray-900"><Trans context="Mail settings, page heading">Mail settings</Trans></h2>
        {failed ? (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-4" role="alert">
            {failed}
          </p>
        ) : (
          <div className="text-center py-12 text-muted-foreground"><Trans context="CommsSettings, div">Loading...</Trans></div>
        )}
      </div>
    );
  }

  const required = data.checklist.filter((i) => i.required);
  const doneRequired = required.filter((i) => i.done).length;
  const note = lifecycleNote(data.lifecycle);
  const requiredCount = required.length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900"><Trans context="Mail settings, page heading">Mail settings</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="CommsSettings, p">Everything the village's email needs from you, in one place. Every item can be changed again later.{" "}
          <a href="/setup-game" className="text-teal-deep underline">
            Or plant it step by step in the setup game.
          </a></Trans>
        </p>
      </div>

      <MailNow data={data} password={password} apply={setData} note={note.text} />

      <section aria-labelledby="comms-setup-checklist">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h3 id="comms-setup-checklist" className="text-base font-semibold text-gray-900">
            <Trans context="CommsSettings, h3">Setup checklist
          </Trans></h3>
          <p className="text-sm text-gray-600" role="status">
            {data.ready
              ? t({ message: "Every required step is done. Comms is ready to turn on.", context: "mail settings, checklist heading: every required step is done" })
              : t({ message: `${doneRequired} of ${requiredCount} required steps done.`, context: "mail settings, checklist heading: how many required steps are done" })}
          </p>
        </div>
        <ol className="space-y-3">
          {data.checklist.map((item) => {
            const Editor = item.key === "test-email" ? null : EDITORS[item.key];
            const open = toggled[item.key] ?? (item.required && !item.done);
            return (
              <ChecklistRow
                key={item.key}
                item={item}
                open={open}
                onToggle={() => setToggled((prev) => ({ ...prev, [item.key]: !open }))}
              >
                {Editor && <Editor data={data} password={password} apply={setData} />}
              </ChecklistRow>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="comms-dials">
        <h3 id="comms-dials" className="text-base font-semibold text-gray-900">
          <Trans context="CommsSettings, h3">Dials
        </Trans></h3>
        <p className="text-sm text-gray-600 mt-1">
          <Trans context="CommsSettings, p">How the post office and the journeys behave: quiet hours, caps, reminder times, the recap window, guests, time votes, letters,
          how long records are kept, and the send rate. Open and click tracking stay off unless you turn them on, and each says why.
        </Trans></p>
        <ModuleSettingsSection moduleId="comms" moduleName={t({ message: "Village Comms", context: "mail settings, the name of the Comms module above its dials" })} lifecycle={data.lifecycle} moduleNames={{}} password={password} />
      </section>

      <DeliveryDangerZone data={data} password={password} apply={setData} />

      <p className="text-sm text-gray-600 border-t border-gray-100 pt-5">
        <Trans context="mail settings, foot note: where the other keys are, with a button to Integrations">Other keys, such as Stripe and the AI guide, are in{" "}
        <button type="button" onClick={openIntegrations} className="text-teal-deep font-medium hover:underline">Integrations</button>
        . A key never travels back to a browser once saved.</Trans>
      </p>
    </div>
  );
}
