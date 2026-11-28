/**
 * CONNECTION (design/TOWER.md 2.6): Mail settings in the order a person needs it. The six required steps first, each
 * with what is true now and its own editor open in place until it is done; then whether the key may only send (moved
 * in from the setup game, D12, which keeps its copy); then the optional items folded; the comms dials; the mail and
 * message dials kept in Game mechanics, each a door to its own address; the danger zone; and where the same keys are
 * also kept. Every editor is today's, unchanged (comms/CommsSetupEditors.tsx and CommsSetupWords.tsx), over today's
 * routes. The Mail settings room stays exactly as it is.
 *
 * THE KEY. Its row is today's key editor, in place: it says whether a key is set and, as today's admin does, its last
 * four characters, so a person can tell which key is saved (the founder, 28 Nov). The key itself is write-only on the
 * server and never comes back to a browser; nothing in this folder hands any of it to the guide.
 */
import { useState, type ComponentType, type ReactNode } from "react";
import { keyIsSendOnly, type SetupItem, type SetupKey } from "@shared/comms/settings";
import { BTN_SECONDARY, CARD, EYEBROW, H2, HINT, LABEL, LEDE, LINK, TILE } from "@/components/journey/look";
import ModuleSettingsSection from "@/components/admin/ModuleSettingsSection";
import { refusal } from "@/components/admin/adminApi";
import { commsCall, type SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import DeliveryDangerZone from "@/components/admin/comms/DeliveryDangerZone";
import { ApiKeyEditor, DeliveryReportsEditor, DomainEditor, SenderEditor, type EditorProps } from "@/components/admin/comms/CommsSetupEditors";
import {
  ConsentWordsEditor,
  InvestorWordsEditor,
  PathContactsEditor,
  PostalAddressEditor,
  RecapQuestionsEditor,
  RehearsalInboxEditor,
  ReplyToEditor,
  WhoRunsCommsEditor,
} from "@/components/admin/comms/CommsSetupWords";
import type { TowerWords } from "./towerWords";

/** The editors drawn in place, today's, unchanged. The test is not here: it is an act, on the connection line. */
const EDITORS: Partial<Record<SetupKey, ComponentType<EditorProps>>> = {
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

/** The mail and message dials whose home is Game mechanics (4.5, Q11): a door each, by its own address. */
export const DIALS_ELSEWHERE = [
  "notify.daily_email_cap",
  "retention.notifications_days",
  "messaging.sends_per_minute",
  "messaging.max_members",
  "org.letter_team",
  "org.onboarding_role",
  "org.stay_close_name",
  "org.newsletter_link",
  "org.decline_next_steps_on",
  "org.decline_next_steps_intro",
  "org.decline_next_steps_waitlist",
  "org.decline_next_steps_quests",
  "ops.crash_spread_visitors",
  "ops.crash_email_every_hours",
] as const;

export interface ConnectionPageProps {
  password: string;
  words: TowerWords;
  data: SettingsPayload;
  apply: (d: SettingsPayload) => void;
  onOpenTab: (tab: string) => void;
}

function StepRow({ item, words, children, open, onToggle }: { item: SetupItem; words: TowerWords; children?: ReactNode; open: boolean; onToggle?: () => void }) {
  return (
    <li className={`${TILE} space-y-3`} data-tower-step={item.key}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className={LABEL}>{item.label}</p>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{item.done ? words.stepDone : words.stepOpen}</p>
        </div>
        {onToggle && (
          <button type="button" onClick={onToggle} aria-expanded={open} className={BTN_SECONDARY}>
            {open ? words.closeSender : item.done ? words.change : words.setUp}
          </button>
        )}
      </div>
      {children}
    </li>
  );
}

export default function ConnectionPage({ password, words, data, apply, onOpenTab }: ConnectionPageProps) {
  const [toggled, setToggled] = useState<Partial<Record<SetupKey, boolean>>>({});
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const items = data.checklist ?? [];
  const required = items.filter((i) => i.required);
  const optional = items.filter((i) => !i.required);
  const isOpen = (i: SetupItem) => toggled[i.key] ?? (i.required && !i.done);
  const toggle = (i: SetupItem) => setToggled((t) => ({ ...t, [i.key]: !isOpen(i) }));

  const askKeyRights = async () => {
    setAsking(true);
    setRefused(null);
    const r = await commsCall<SettingsPayload>("/admin/comms/settings/key-rights", password, { method: "POST" });
    setAsking(false);
    if (!r.ok) return setRefused(refusal(r.data, words.notSaved));
    if (r.data?.checklist) apply(r.data);
  };
  const sendOnly = keyIsSendOnly(data.settings, data.key);
  const asked = !!data.settings?.keyRights && !!data.key.configured;

  const editorFor = (i: SetupItem) => {
    const Editor = EDITORS[i.key];
    return Editor && isOpen(i) ? <Editor data={data} password={password} apply={apply} /> : null;
  };

  return (
    // `admin-root sheet-night` is Admin's own night patch (adminNight.css): today's editors paint with fixed light
    // classes, and it moves those onto the night tokens, so they read on the place's night surface.
    <div className="admin-root sheet-night space-y-6" data-tower-connection="">
      <section aria-labelledby="tower-connection" className={`${CARD} space-y-4`}>
        <div className="space-y-1">
          <p className={EYEBROW}>{words.stepsDone(required.filter((i) => i.done).length, required.length)}</p>
          <h2 id="tower-connection" className={H2}>{words.connectionHeading}</h2>
          <p className={LEDE}>{words.connectionLede}</p>
        </div>
        <ol className="space-y-3">
          {required.map((i) =>
            i.key === "api-key" ? (
              <StepRow key={i.key} item={i} words={words} open={isOpen(i)} onToggle={() => toggle(i)}>
                <p className="text-sm text-foreground">{i.detail}</p>
                <p className={HINT}>{words.keyPaste}</p>
                {editorFor(i)}
              </StepRow>
            ) : i.key === "test-email" ? (
              <StepRow key={i.key} item={i} words={words} open={false}>
                <p className="text-sm text-foreground">{i.detail}</p>
                <p className={HINT}>{words.testStep}</p>
              </StepRow>
            ) : (
              <StepRow key={i.key} item={i} words={words} open={isOpen(i)} onToggle={() => toggle(i)}>
                <p className="text-sm text-foreground">{i.detail}</p>
                {!i.done && <p className={HINT}>{i.fix}</p>}
                {editorFor(i)}
              </StepRow>
            ),
          )}
        </ol>
      </section>

      <section aria-labelledby="tower-key-rights" className={`${CARD} space-y-3`} data-tower-key-rights={sendOnly ? "sending" : asked ? data.settings.keyRights : "not-asked"}>
        <h2 id="tower-key-rights" className={H2}>{words.keyRightsHeading}</h2>
        <p className="text-sm text-foreground" role="status">{sendOnly ? words.keyRightsSendOnly : asked && data.settings.keyRights === "full" ? words.keyRightsFull : words.keyRightsNotAsked}</p>
        <button type="button" disabled={asking || !data.key.configured} onClick={() => void askKeyRights()} className={BTN_SECONDARY}>{words.keyRights}</button>
        {refused && <p role="alert" className="text-sm text-destructive">{refused}</p>}
      </section>

      <section aria-labelledby="tower-optional" className={`${CARD} space-y-3`}>
        <h2 id="tower-optional" className={H2}>{words.optionalHeading}</h2>
        <ol className="space-y-3">
          {optional.map((i) => (
            <StepRow key={i.key} item={i} words={words} open={isOpen(i)} onToggle={EDITORS[i.key] ? () => toggle(i) : undefined}>
              <p className="text-sm text-foreground">{i.detail}</p>
              {editorFor(i)}
            </StepRow>
          ))}
        </ol>
      </section>

      <section aria-labelledby="tower-dials" className={`${CARD} space-y-3`}>
        <h2 id="tower-dials" className={H2}>{words.dialsHeading}</h2>
        <ModuleSettingsSection moduleId="comms" moduleName="Village Comms" lifecycle={data.lifecycle} moduleNames={{}} password={password} />
        <p className="text-sm text-foreground">{words.dialsElsewhere}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {DIALS_ELSEWHERE.map((key) => (
            <li key={key}>
              <a href={`/admin?tab=variables&variable=${encodeURIComponent(key)}`} className={`${LINK} inline-flex min-h-11 items-center font-mono text-sm`}>{key}</a>
            </li>
          ))}
        </ul>
      </section>

      <DeliveryDangerZone data={data} password={password} apply={apply} />

      <p className="text-sm text-foreground">
        {words.keysElsewhere}{" "}
        <button type="button" onClick={() => onOpenTab("integrations")} className={`${LINK} inline-flex min-h-11 items-center`}>{words.integrations}</button>
      </p>
    </div>
  );
}
