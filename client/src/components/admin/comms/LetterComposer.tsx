/**
 * WRITING ONE LETTER, on the Letters screen: the words, who it is for, a
 * preview rendered by the real renderer, Send me a test, and the
 * confirmation (send now or schedule). The routes are
 * server/routes/commsLetters.ts.
 *
 * THE CONFIRMATION IS THE PREVIEW'S. The server answers a confirmation bound
 * to the words, the audience and the count it showed, lasting 15 minutes, and
 * this screen makes one send key per preview. Pressing Send twice sends once;
 * changing a word throws the preview away, so what goes is what was seen.
 *
 * THE SAMPLE RENDERS IN A SANDBOX, like Sent mail: an iframe with nothing
 * allowed, so nothing in a letter can run or reach this page.
 *
 * Light-only, like every admin surface: fixed grays on fixed white.
 */
import { lazy, Suspense, useState } from "react";
import type { ApplicantPick, LetterAudience } from "@shared/comms/letters";
import { applicantAudienceFrom, CONFIRM_MINUTES, LETTER_LIMITS, NO_PICK, pickedOf, type ApplicantPicked } from "@shared/comms/letters";
import {
  createLetter,
  localToIso,
  momentLabel,
  previewLetter,
  saveLetter,
  sendLetter,
  testLetter,
  type LetterInput,
  type LettersAnswer,
  type LetterView,
  type PreviewAnswer,
} from "./lettersApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import { i18n } from "@lingui/core";

// Drawn only for a person who may write to applicants, so its code loads only for them.
const ApplicantAudience = lazy(() => import("./ApplicantAudience"));

const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
const button = "rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-60";
const primary = `${button} bg-gray-900 text-white`;
const secondary = `${button} border border-gray-300 bg-white text-gray-900`;

/** A fresh key for one preview's confirmation. */
function newSendKey(): string {
  const c = globalThis.crypto;
  return `send:${c && "randomUUID" in c ? c.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

/**
 * The choice in "Who it is for": an audience kind, or one of the three applicant audiences (the lead, 1 Dec 2026,
 * option A: a group of their own in the same list).
 */
export type AudienceChoice = "members" | "everyone" | "path" | "gathering" | `applicants:${ApplicantPick}`;

const applicantPickOf = (c: AudienceChoice): ApplicantPick | null => (c.startsWith("applicants:") ? (c.slice("applicants:".length) as ApplicantPick) : null);

/** The audience on screen, or null when its choice is not made yet. */
export function audienceOf(choice: AudienceChoice, pathId: string, eventId: string, picked: ApplicantPicked): LetterAudience | null {
  const pick = applicantPickOf(choice);
  if (pick) return applicantAudienceFrom(pick, picked);
  if (choice === "members" || choice === "everyone") return { kind: choice };
  if (choice === "path") return pathId ? { kind: "path", pathId } : null;
  if (choice === "gathering") return eventId ? { kind: "gathering", eventId } : null;
  return null;
}

/** The choice a saved audience reads as. */
function choiceOf(a: LetterAudience | null | undefined): AudienceChoice {
  if (!a) return "members";
  return a.kind === "applicants" ? `applicants:${a.pick}` : a.kind;
}

function namesLine(p: PreviewAnswer): string {
  const count = p.count;
  const more = count - p.names.length;
  const names = p.names.join(", ");
  const head = i18n._(msg({ message: plural(count, { one: `It goes to # person: ${names}`, other: `It goes to # people: ${names}` }), context: "letter composer, preview: how many people the letter goes to, and who" }));
  const tail = more > 0 ? ` ${i18n._(msg({ message: `and ${more} more`, context: "letter composer, preview: how many more people there are than names shown" }))}` : "";
  return `${head}${tail}.`;
}

/**
 * AN EMPTY AUDIENCE SAYS HOW TO FILL IT (the Admin Garden overseer's Tower design, D1, 28 Nov 2026). Letters go only
 * on an explicit yes (server/lib/comms/permissions.ts), so on a new village nobody is in any audience: the preview
 * carries no confirmation when its count is 0 (server/lib/comms/letters.ts), no Send or Schedule is drawn, and the page
 * used to stop at "nobody". It now says how each kind of person says yes, and opens the setting members use
 * (`EmailFromVillage`, in Notifications and your data). Somebody without an account answers from the email choices
 * link (`links.preferences`, carried in the footer) and confirms by email, which is a per-person link with no page to
 * open here.
 */
function NobodySaidYes() {
  return (
    <div className="space-y-1" data-nobody-said-yes>
      <p className="text-sm font-medium text-foreground">
        <Trans context="LetterComposer: the preview reaches nobody">Nobody in this audience has said yes to letters yet.</Trans>
      </p>
      <p className="text-sm text-muted-foreground">
        <Trans context="LetterComposer: how people say yes to letters">
          Members say yes in their own settings, under Email from the village. People without an account say yes from
          the email choices link in an email from the village, and confirm it by email.
        </Trans>
      </p>
      <a href="/profile/settings#notifications" className="inline-flex min-h-11 items-center text-sm font-medium text-teal-deep underline">
        <Trans context="LetterComposer: link to the setting where a member says yes to letters">See where members say yes</Trans>
      </a>
    </div>
  );
}

export default function LetterComposer({
  password,
  letter,
  choices,
  onDone,
}: {
  password: string;
  /** The letter being edited, or null for a new one. */
  letter: LetterView | null;
  choices: LettersAnswer["choices"];
  /** Called after a save, a send or a schedule, so History reads again. */
  onDone: (note: string, keepOpen: boolean) => void;
}) {
  const { t } = useLingui();
  const [id, setId] = useState<string | null>(letter?.id ?? null);
  const [subject, setSubject] = useState(letter?.subject ?? "");
  const [preheader, setPreheader] = useState(letter?.preheader ?? "");
  const [bodyMd, setBodyMd] = useState(letter?.bodyMd ?? "");
  const [kind, setKind] = useState<AudienceChoice>(choiceOf(letter?.audience));
  const saved = letter?.audience?.kind === "applicants" ? letter.audience : null;
  const [picked, setPicked] = useState<ApplicantPicked>(saved ? pickedOf(saved) : NO_PICK);
  const applicants = choices.applicants ?? null;
  // A letter to applicants, opened by somebody the letters read sent no applicant choices: they may not change it.
  const applicantsLocked = !!saved && !applicants;
  const [pathId, setPathId] = useState(letter?.audience?.kind === "path" ? letter.audience.pathId : choices.paths[0]?.id ?? "");
  const [eventId, setEventId] = useState(letter?.audience?.kind === "gathering" ? letter.audience.eventId : choices.gatherings[0]?.id ?? "");
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewAnswer | null>(null);
  const [sendKey, setSendKey] = useState("");
  const [when, setWhen] = useState("");
  const leftOut = preview?.leftOut ?? 0;

  /** Any change throws the preview and its confirmation away. */
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPreview(null);
  };

  /** Save what is on screen, and answer the letter's id. */
  async function save(): Promise<string | null> {
    const audience = audienceOf(kind, pathId, eventId, picked);
    if (!audience) {
      const pick = applicantPickOf(kind);
      setProblems([
        pick === "roles"
          ? t({ message: "Choose at least one role.", context: "LetterComposer: a problem" })
          : pick === "people"
            ? t({ message: "Choose at least one person from the proposals.", context: "LetterComposer: a problem" })
            : kind === "path"
              ? t({ message: "Choose a path.", context: "letter composer, a problem: no path chosen" })
              : t({ message: "Choose a gathering.", context: "letter composer, a problem: no gathering chosen" }),
      ]);
      return null;
    }
    const input: LetterInput = { subject, preheader, bodyMd, layout: "plain", audience };
    const answer = id ? await saveLetter(password, id, input) : await createLetter(password, input);
    if (!answer.ok) {
      setProblems(answer.problems ?? [answer.error]);
      return null;
    }
    setProblems([]);
    setId(answer.body.letter.id);
    return answer.body.letter.id;
  }

  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setNote("");
    try {
      await what();
    } finally {
      setBusy(false);
    }
  };

  const onSave = () =>
    run(async () => {
      if (await save()) onDone(t({ message: "Saved.", context: "letter composer, note after saving the draft" }), true);
    });

  const onPreview = () =>
    run(async () => {
      const saved = await save();
      if (!saved) return;
      const answer = await previewLetter(password, saved);
      if (!answer.ok) return setNote(answer.error);
      setPreview(answer.body);
      setSendKey(newSendKey());
    });

  const onTest = () =>
    run(async () => {
      const saved = await save();
      if (!saved) return;
      const answer = await testLetter(password, saved);
      if (!answer.ok) return setNote(answer.error);
      setNote(
        answer.body.status === "sent"
          ? t({ message: `Sent to ${answer.body.sentTo}.`, context: "letter composer, a test letter was sent to this address" })
          : answer.body.reason === "no_api_key" || answer.body.reason === "no_sender"
            ? t({ message: "Not sent. Finish the setup in Comms Settings first.", context: "letter composer, a test letter was not sent: sending is not set up" })
            : t({ message: "Not sent. Sent mail has the details.", context: "letter composer, a test letter was not sent: see Sent mail" }),
      );
    });

  const onSend = (schedule: boolean) =>
    run(async () => {
      if (!id || !preview?.confirmToken) return;
      const scheduledFor = schedule ? localToIso(when) : null;
      if (schedule && !scheduledFor) return setNote(t({ message: "Pick a date and time to send it.", context: "letter composer, scheduling without a time" }));
      const answer = await sendLetter(password, id, { confirmToken: preview.confirmToken, idempotencyKey: sendKey, scheduledFor });
      if (!answer.ok) return setNote(answer.error);
      const b = answer.body;
      if (b.state === "scheduled") {
        const moment = momentLabel(b.scheduledFor);
        return onDone(t({ message: `Scheduled for ${moment}.`, context: "letter composer, note after scheduling a letter" }), false);
      }
      const counts = b.counts;
      const posted = counts?.posted ?? 0;
      const skippedCount = counts?.skipped ?? 0;
      onDone(
        b.duplicate
          ? t({ message: "This letter already went. History has its numbers.", context: "letter composer, note after sending a letter that already went" })
          : skippedCount
            ? t({ message: `Sent. ${posted} handed to the post office, ${skippedCount} skipped.`, context: "letter composer, note after sending: how many were handed over and how many skipped" })
            : t({ message: `Sent. ${posted} handed to the post office.`, context: "letter composer, note after sending: how many were handed over" }),
        false,
      );
    });

  return (
    <div className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
      <div className="grid gap-3">
        <label className="text-sm font-medium text-gray-900">
          <Trans context="letter composer, label of the subject field">Subject</Trans>
          <input value={subject} maxLength={LETTER_LIMITS.subject} onChange={(e) => edit(setSubject)(e.target.value)} className={`${field} mt-1`} />
        </label>
        <label className="text-sm font-medium text-gray-900">
          <Trans context="letter composer, label of the preview line field">Preview line</Trans>{" "}<span className="font-normal text-gray-500"><Trans context="LetterComposer, span">(optional, shown beside the subject in an inbox)</Trans></span>
          <input value={preheader} maxLength={LETTER_LIMITS.preheader} onChange={(e) => edit(setPreheader)(e.target.value)} className={`${field} mt-1`} />
        </label>
        <fieldset className="text-sm text-gray-900">
          <legend className="font-medium"><Trans context="LetterComposer, legend">Who it is for</Trans></legend>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <select aria-label={t({ message: "Audience", context: "LetterComposer, aria-label" })} value={kind} disabled={applicantsLocked} onChange={(e) => edit(setKind)(e.target.value as AudienceChoice)} className={field + " sm:w-auto"}>
              <optgroup label={t({ message: "The village's address book", context: "LetterComposer: audience group" })}>
                <option value="members">{t({ message: "Members who said yes to letters", context: "letter composer, audience: members who said yes" })}</option>
                <option value="everyone">{t({ message: "Everyone who said yes to letters", context: "letter composer, audience: everyone who said yes" })}</option>
                <option value="path">{t({ message: "People on a path", context: "letter composer, audience: people on a path" })}</option>
                <option value="gathering">{t({ message: "People who came to a gathering", context: "letter composer, audience: people who came to a gathering" })}</option>
              </optgroup>
              {(applicants || applicantsLocked) && (
                <optgroup label={t({ message: "People who proposed for a role", context: "LetterComposer: audience group" })}>
                  <option value="applicants:all">{t({ message: "Everyone who proposed for a role", context: "LetterComposer: applicant audience" })}</option>
                  <option value="applicants:roles">{t({ message: "People who proposed for chosen roles", context: "LetterComposer: applicant audience" })}</option>
                  <option value="applicants:people">{t({ message: "People I choose from the proposals", context: "LetterComposer: applicant audience" })}</option>
                </optgroup>
              )}
            </select>
            {kind === "path" && (
              <select aria-label={t({ message: "Path", context: "LetterComposer, aria-label" })} value={pathId} onChange={(e) => edit(setPathId)(e.target.value)} className={field + " sm:w-auto"}>
                {choices.paths.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            )}
            {kind === "gathering" &&
              (choices.gatherings.length ? (
                <select aria-label={t({ message: "Gathering", context: "LetterComposer, aria-label" })} value={eventId} onChange={(e) => edit(setEventId)(e.target.value)} className={field + " sm:w-auto"}>
                  {choices.gatherings.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}, {g.startsAt.slice(0, 10)}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-gray-500"><Trans context="LetterComposer, span">There are no recent gatherings to choose from.</Trans></span>
              ))}
          </div>
          {applicants && applicantPickOf(kind) && (
            <Suspense fallback={null}>
              <ApplicantAudience pick={applicantPickOf(kind) as ApplicantPick} choices={applicants} value={picked} onChange={edit(setPicked)} />
            </Suspense>
          )}
          {applicantsLocked && (
            <p className="mt-1 text-sm text-foreground" data-applicants-locked>
              <Trans context="LetterComposer: a letter to applicants opened without the applicant desk">
                This letter is for people who proposed for a role. Only a person who holds the applicant desk as well as the village's letters can change it or send it.
              </Trans>
            </p>
          )}
          <p className="mt-1 text-xs text-gray-500"><Trans context="LetterComposer, p">Letters reach only people who said yes to them. The preview says how many that is.</Trans></p>
        </fieldset>
        <label className="text-sm font-medium text-gray-900">
          <Trans context="letter composer, label of the letter's body field">The letter</Trans>
          <textarea value={bodyMd} rows={12} onChange={(e) => edit(setBodyMd)(e.target.value)} className={`${field} mt-1 font-mono`} />
          <span className="mt-1 block text-xs font-normal text-gray-500">
            <Trans context="LetterComposer, span">Markdown: **bold**, _italic_, [a link](https://example.org), and a blank line between paragraphs. It is set inside the
            "Every letter" words, which Words edits.
          </Trans></span>
        </label>
      </div>

      {problems.length > 0 && (
        <ul className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {note && <p className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">{note}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={onPreview} className={primary}>
          <Trans context="LetterComposer, button">Preview and choose when
        </Trans></button>
        <button type="button" disabled={busy} onClick={onTest} className={secondary}>
          <Trans context="LetterComposer, button">Send me a test
        </Trans></button>
        <button type="button" disabled={busy} onClick={onSave} className={secondary}>
          <Trans context="LetterComposer, button">Save the draft
        </Trans></button>
      </div>

      {preview && (
        <section aria-label={t({ message: "Preview", context: "LetterComposer, aria-label" })} className="space-y-3 border-t border-gray-200 pt-4">
          {preview.count === 0 ? <NobodySaidYes /> : <p className="text-sm font-medium text-gray-900">{namesLine(preview)}</p>}
          {preview.leftOut > 0 && (
            <p className="text-sm text-gray-600">
              {t({ message: plural(leftOut, { one: "# more in this group is left out: no yes to letters, a pause, or an address that stopped taking email.", other: "# more in this group are left out: no yes to letters, a pause, or an address that stopped taking email." }), context: "letter composer, preview: how many in the group are left out, and why" })}
            </p>
          )}
          {(preview.stopped ?? 0) > 0 && (
            <p className="text-sm text-muted-foreground" data-preview-stopped>
              <Trans context="LetterComposer: of those left out, how many stopped all but essential mail">Of those, {preview.stopped ?? 0} asked for essential mail only.</Trans>
            </p>
          )}
          {preview.note && <p className="text-sm text-gray-600">{preview.note}</p>}
          {preview.voice.length > 0 && (
            <ul className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {preview.voice.map((v, i) => (
                <li key={`${v.rule}-${i}`}>
                  {v.where}: "{v.match}". {v.hint}
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-gray-700">
            <Trans context="LetterComposer, p">Subject: {preview.subject}. Shown as {preview.sampleFor} will see it.
          </Trans></p>
          <iframe title={t({ message: "The letter as it arrives", context: "LetterComposer, title" })} sandbox="" srcDoc={preview.html} className="h-96 w-full rounded-lg border border-gray-200 bg-white" />
          {preview.confirmToken && (
            <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
              <p className="text-sm text-gray-700">
                <Trans context="LetterComposer, p">This confirmation lasts {CONFIRM_MINUTES} minutes. Change anything and preview again.
              </Trans></p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={busy} onClick={() => onSend(false)} className={primary}>
                  <Trans context="LetterComposer, button">Send it now to {preview.count}</Trans>
                </button>
                <span className="text-sm text-gray-500"><Trans context="LetterComposer, span">or</Trans></span>
                <label className="sr-only" htmlFor="letter-when">
                  <Trans context="LetterComposer, label">Send at
                </Trans></label>
                <input id="letter-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={`${field} sm:w-auto`} />
                <button type="button" disabled={busy || !when} onClick={() => onSend(true)} className={secondary}>
                  <Trans context="LetterComposer, button">Schedule it
                </Trans></button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
