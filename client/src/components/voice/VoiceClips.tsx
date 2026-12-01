/**
 * A CLIP BESIDE EACH ANSWER (Rye, 14 Nov 2026: "they can do micro recordings
 * for each answer ... as they talk in different sections of the application").
 *
 * Under a written answer on the public application, a small "Record this
 * answer" button. While it records, the browser's speech service writes the
 * words down (Google's in Chrome, Apple's in Safari; see MicButton), and when
 * it stops they are added to that answer, where the applicant sees and edits
 * them. The recording stays as that answer's clip.
 *
 * SEVERAL ON ONE ANSWER (the lead, 28 Nov 2026: "when people want to do more
 * they can add multiple clips to any text or question"). Recording again adds
 * another clip beside the ones already there, up to VOICE_CLIPS_PER_ANSWER on one
 * answer and the village's count across the application. Each runs up to the
 * application's 5 minutes (shared/voiceNotes.ts VOICE_APPLICATION_CLIP_SECONDS),
 * shows its length, and is removed with one press until the application goes.
 *
 * THE SAME TICK as the main voice note decides whether any clip is sent
 * (shared/voiceNotes.ts). The first clip shows the tick right under it, so
 * nobody has to walk back to About you to find it. How many clips and how long
 * each are village settings, told to the form by the server.
 *
 * Mounted by GrowingField and MicInput when given `clip`, inside the page's
 * `VoiceClipsProvider`. Anywhere else, no provider, no button: the member
 * forms that share those fields are unchanged.
 */
import { createContext, lazy, Suspense, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Circle, Square, Trash2 } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { HINT } from "@/components/journey/look";
import { DEFAULT_CLIP_LIMITS, VOICE_CLIPS_PER_ANSWER, isClipField, voiceLength, type VoiceClipLimits } from "@shared/voiceNotes";
import { clipsFullHereWords, clipsFullWords, noWordsLine, voiceWord } from "@/components/fireflyPath/applyWordsT";
import { useVoiceRecorder, voiceSupport } from "./useVoiceRecorder";
import { forField } from "@/components/form/fieldName";
import { TakePlayer, recorderProblemWords } from "./TakePlayer";
import type { ClipTake, VoiceState } from "./VoiceInvite";
import { VoiceStepMoreLazy } from "./voiceStepMoreLazy";
import { APPLICATION_WORDS_PATH, DictationDoorContext } from "@/components/form/dictation";
import { micSilenceLine } from "@/components/form/micSilenceWords";
import { speechLang } from "@/lib/speechLang";
import { autoWriteDown, useServerWritesDown } from "./voiceWriteDownStore";

interface ClipsContext {
  voice: VoiceState;
  setVoice: Dispatch<SetStateAction<VoiceState>>;
  limits: VoiceClipLimits;
  /** The application's own link, when it came through one: the transcription door is the same door as the form. */
  link?: string;
  /**
   * Where the AI line and its switch show before a first clip (idea 16: said once, on the first voice field). Absent:
   * beside every clip, as before. A field name: beside that clip alone. Null: no clip says it, because the page's
   * voice card above already does.
   */
  aiLineAt?: string | null;
}

const Clips = createContext<ClipsContext | null>(null);

/** The clip's words written down by themselves, and the AI line before its first recording (VoiceStepMore.tsx), loaded after the page. */
const More = VoiceStepMoreLazy;

export function VoiceClipsProvider({ voice, setVoice, limits = DEFAULT_CLIP_LIMITS, link, aiLineAt, children }: Omit<ClipsContext, "limits"> & { limits?: VoiceClipLimits; children: ReactNode }) {
  // Every voice button inside the application records for this same door, the applicant's switch honoured (components/form/dictation.ts).
  return (
    <Clips.Provider value={{ voice, setVoice, limits, link, aiLineAt }}>
      <DictationDoorContext.Provider value={{ link, allowed: autoWriteDown }}>{children}</DictationDoorContext.Provider>
    </Clips.Provider>
  );
}

/** The record button, this answer's clips and, until it is given, the tick. Nothing without a provider, a recorder, or clips allowed. */
export function ClipBar({ field, onWords, fieldName = "", answer }: {
  field: string;
  onWords: (words: string) => void;
  /** The answer's own label, so each control is named for it (components/form/fieldName.ts). */
  fieldName?: string;
  /** The answer itself, so a clip's written-down words can replace what the live engine caught there. */
  answer?: { value: string; set: (next: string) => void; limit?: number };
}) {
  const ctx = useContext(Clips);
  const { t, i18n } = useLingui();
  const [support] = useState(voiceSupport);
  // Live words beside the clip, replaced by the server's when it writes the clip down (the lead, 30 Nov 2026).
  const serverWrites = useServerWritesDown();
  const recorder = useVoiceRecorder((take) => {
    if (!ctx) return;
    if (take.words) onWords(take.words);
    // A new clip joins the ones already beside this answer (the lead, 28 Nov 2026); none is replaced.
    ctx.setVoice((v) => ({ ...v, clips: [...v.clips, { field, blob: take.blob, seconds: take.seconds, url: URL.createObjectURL(take.blob), words: take.words }] }));
  }, ctx?.limits.seconds ?? DEFAULT_CLIP_LIMITS.seconds, { pieces: serverWrites && ctx ? { path: APPLICATION_WORDS_PATH, link: ctx.link, kind: "clip", lang: speechLang() } : null });
  if (!ctx || !support.record || ctx.limits.max <= 0 || !isClipField(field)) return null;

  const mine = ctx.voice.clips.filter((c) => c.field === field);
  const several = mine.length > 1;
  const fullHere = mine.length >= VOICE_CLIPS_PER_ANSWER;
  const full = !fullHere && ctx.voice.clips.length >= ctx.limits.max;
  const remove = (gone: ClipTake) => {
    URL.revokeObjectURL(gone.url);
    ctx.setVoice((v) => ({ ...v, clips: v.clips.filter((c) => c.blob !== gone.blob) }));
  };
  const setClipWords = (blob: Blob, words: string) => ctx.setVoice((v) => ({ ...v, clips: v.clips.map((c) => (c.blob === blob ? { ...c, words, written: true } : c)) }));
  // A clip that reaches its limit says so on its own timer; every other ending is said here.
  const problem = recorder.problem === "limit" ? null : recorderProblemWords(recorder.problem);
  const btn = "inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-3 text-sm font-medium text-foreground hover:border-notice disabled:opacity-50";
  const recordWords = mine.length ? voiceWord("clipAnother") : voiceWord("clipRecord");

  return (
    <div className="mt-2 grid gap-2" data-voice-clip={field}>
      {mine.length > 0 && (
        <ul className="grid gap-2" data-voice-clip-list="">
          {mine.map((c, i) => {
            const n = i + 1;
            return (
              <li key={c.url} className="grid gap-1" data-voice-clip-take={n}>
                <div className="flex flex-wrap items-center gap-2">
                  {several && <span className="text-sm font-semibold text-foreground">{t({ message: `Clip ${n}`, context: "voice clip beside an answer: one of several" })}</span>}
                  <TakePlayer
                    url={c.url}
                    type={c.blob.type}
                    name={n > 1 ? `${field}-${n}` : field}
                    label={forField(several ? t({ message: `Your voice for this answer, clip ${n}`, context: "voice clip beside an answer: one of several" }) : voiceWord("clipLabel"), fieldName)}
                    className="h-10 min-w-0 max-w-full flex-1 basis-40"
                  />
                  <span className="text-sm tabular-nums text-muted-foreground">{voiceLength(c.seconds)}</span>
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    aria-label={forField(several ? t({ message: `Remove clip ${n}`, context: "voice clip beside an answer: one of several" }) : voiceWord("clipRemove"), fieldName)}
                    className="inline-flex min-h-11 items-center gap-1 px-2 text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    {voiceWord("clipRemove")}
                  </button>
                </div>
                {/* Drawn while another clip records too, so a clip still being written down is never cut off. */}
                <Suspense fallback={null}>
                  <More part="clip" field={field} clip={c} answer={answer} link={ctx.link} setClipWords={setClipWords} />
                </Suspense>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {recorder.recording ? (
          <button type="button" onClick={recorder.stop} aria-label={forField(voiceWord("clipStop"), fieldName)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-destructive px-4 text-sm font-semibold text-destructive-foreground" data-voice-clip-stop="">
            <Square className="size-3.5" aria-hidden="true" />
            {voiceWord("clipStop")}
            <span className="tabular-nums">
              {voiceLength(recorder.elapsed)} / {voiceLength(ctx.limits.seconds)}
            </span>
          </button>
        ) : (
          <button type="button" onClick={() => void recorder.start()} disabled={full || fullHere} aria-label={forField(recordWords, fieldName)} className={btn} data-voice-clip-record="">
            <Circle className="size-3.5 fill-destructive text-destructive" aria-hidden="true" />
            {recordWords}
          </button>
        )}
      </div>
      {recorder.recording && (
        <p className="text-sm tabular-nums text-foreground" data-voice-clip-left={recorder.left}>
          {t({ message: `${voiceLength(recorder.left)} left`, context: "voice note timer" })}
          {recorder.warned && <span className="ml-2 font-semibold" role="status">{voiceWord("nearEnd")}</span>}
        </p>
      )}
      {recorder.recording && recorder.live && <p className="border-l-2 border-notice pl-3 text-sm italic text-muted-foreground">{recorder.live}</p>}
      {recorder.micSilence ? (
        <p className="border-l-4 border-notice pl-3 text-sm text-foreground" role="status" data-voice-mic-silence={recorder.micSilence.why}>{micSilenceLine(recorder.micSilence, i18n)}</p>
      ) : recorder.noWords ? (
        <p className="border-l-4 border-notice pl-3 text-sm text-foreground" role="status">{noWordsLine(recorder, serverWrites)}</p>
      ) : null}
      {problem && <p className="border-l-4 border-notice pl-3 text-sm text-foreground" role="status">{problem}</p>}
      {/* Before the first clip: the AI line and its switch, where the page names this answer (VoiceStepMore.tsx). */}
      {!recorder.recording && !mine.length && (
        <Suspense fallback={null}>
          <More part="clip" field={field} clip={undefined} answer={answer} link={ctx.link} aiLine={ctx.aiLineAt === undefined || ctx.aiLineAt === field} setClipWords={setClipWords} />
        </Suspense>
      )}
      {full && <p className={HINT}>{clipsFullWords(ctx.limits.max)}</p>}
      {fullHere && <p className={HINT}>{clipsFullHereWords()}</p>}
      {mine.length > 0 && !ctx.voice.consent && (
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm" data-voice-clip-consent="">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-notice" checked={false} onChange={(e) => ctx.setVoice((v) => ({ ...v, consent: e.target.checked }))} />
          <span className="grid gap-0.5">
            <span className="font-semibold text-foreground">{voiceWord("consent")}</span>
            <span className={HINT}>{voiceWord("notKept")}</span>
          </span>
        </label>
      )}
    </div>
  );
}
