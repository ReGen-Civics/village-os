/**
 * THE LINE ON AI IN ADMIN WORK (the lead, 28 Nov 2026: "now that our team uses AI to support in admin functions, but
 * our onboarding process is still very much relational and human to human connection based, hence the 3 interviewing
 * calls - we will personally listen to voice notes under 5 min").
 *
 * Said where the applicant records a voice note (components/voice/VoiceStepMore.tsx, before recording) and once on
 * Review & submit (./ReviewPromises.tsx). It names no AI as choosing anything: people choose, and a person listens.
 *
 * The conversations are counted from the role's own list (the form's `conversations`), so a role with another number
 * is told its own, and a role with none names no conversations.
 *
 * THE 5 MINUTES IS THE TAKE'S OWN CAP (the lead, 28 Nov 2026), read from TAKE_MAX_SECONDS (shared/applyLimits.ts), so
 * the promise to listen and the recorder's stop can never say two numbers. Where the line sits beside the recorder,
 * the sentence above it already says both ("You can record up to 5 minutes each time, and a person from our team
 * listens to every one."), so there it says the AI and the people only (`withVoice: false`), and nothing is said twice.
 */
// A value import of the runtime, as ./applyWordsT.ts has: precompileEnglish compiles the messages of a file that
// imports it and skips one that only uses `msg`.
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { TAKE_MAX_SECONDS } from "@shared/applyLimits";

/**
 * The line, in the reader's language, with the role's number of conversations (0 when it names none). `withVoice`
 * false leaves out the voice notes, for the place beside the recorder where its own sentence says them.
 */
export function aiAdminLine(talks: number, i18n: I18n = appI18n, withVoice = true): string {
  const n = Math.max(0, Math.floor(Number.isFinite(talks) ? talks : 0));
  const minutes = TAKE_MAX_SECONDS / 60;
  if (!withVoice) {
    if (n === 0) return i18n._(msg({ message: "Our team uses AI to help with admin work. Choosing who joins stays between people.", context: "application: AI in admin work, people choose" }));
    return i18n._(
      msg({
        message: plural(n, {
          one: "Our team uses AI to help with admin work. Choosing who joins stays between people: one conversation with the village.",
          other: "Our team uses AI to help with admin work. Choosing who joins stays between people: # conversations with the village.",
        }),
        context: "application: AI in admin work, people choose",
      }),
    );
  }
  if (n === 0) {
    return i18n._(msg({ message: `Our team uses AI to help with admin work. Choosing who joins stays between people, and a person from our team listens to every voice note you send. Keep voice notes under ${minutes} minutes.`, context: "application: AI in admin work, people choose" }));
  }
  return i18n._(
    msg({
      message: plural(n, {
        one: `Our team uses AI to help with admin work. Choosing who joins stays between people: one conversation with the village, and a person from our team listens to every voice note you send. Keep voice notes under ${minutes} minutes.`,
        other: `Our team uses AI to help with admin work. Choosing who joins stays between people: # conversations with the village, and a person from our team listens to every voice note you send. Keep voice notes under ${minutes} minutes.`,
      }),
      context: "application: AI in admin work, people choose",
    }),
  );
}
