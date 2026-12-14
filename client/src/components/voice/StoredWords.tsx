/**
 * "WRITE DOWN THE WORDS" BESIDE A KEPT RECORDING (the lead, 17 Nov 2026:
 * "Transcribe them! They've personally consented with me."). Drawn under each
 * recording and clip on the deciders' page (VoiceHeard.tsx) and Admin's
 * applications panel (admin/OpenProposalsPanel.tsx), loaded only there.
 *
 * The words come from the village's transcription service and are kept with
 * the application (server/routes/openProposalVoiceWritten.ts). They are always
 * shown as an AI transcript, named as such, apart from anything the applicant
 * wrote or the browser heard while they spoke.
 *
 * "IN ENGLISH" (the lead, 11 Dec 2026: "need to be able to translate the spanish voice notes for me to be able to
 * read them"). Under written words whose language is not English, or not known, a reader who may ask for it (an
 * admin, on the gate's card: `englishPoster`) presses "In English", and the same service makes an English version
 * from the recording (server/routes/openProposalVoiceWritten.ts `englishStored`). It is drawn under the transcript,
 * labelled as a machine translation, and kept with it. Nothing runs by itself.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { SeedGlint } from "@/components/sacred/living";
import type { EnglishWords, WrittenWords } from "@shared/voiceNotes";
import { STORED_ENGLISH_WORDS, STORED_TRANSCRIBE_WORDS, type EnglishRefusal, type TranscriptionProviderId } from "@shared/voiceTranscribe";

/** Who wrote it down, as a reader knows them. */
function byWords(by: string, i18n: I18n): string {
  const named: Record<TranscriptionProviderId, ReturnType<typeof msg>> = {
    selfhosted: msg({ message: "the village's speech server", context: "AI transcript, who wrote it" }),
    groq: msg({ message: "Groq's Whisper", context: "AI transcript, who wrote it" }),
    openai: msg({ message: "OpenAI", context: "AI transcript, who wrote it" }),
    local: msg({ message: "the village's own Whisper", context: "AI transcript, who wrote it" }),
  };
  const hit = (named as Record<string, ReturnType<typeof msg> | undefined>)[by];
  return hit ? i18n._(hit) : by;
}

/** Who made an English version, in its label: this server's own Whisper is "the village's own transcriber". */
function englishByWords(by: string, i18n: I18n): string {
  return by === "local" ? i18n._(msg({ message: "the village's own transcriber", context: "machine translation of a voice note, who made it" })) : byWords(by, i18n);
}

/** Why an English version was not made, in the reader's language; the server's own words for anything else. */
function englishRefusal(why: unknown, said: unknown, i18n: I18n): string {
  const known: Record<EnglishRefusal, ReturnType<typeof msg>> = {
    notWritten: msg({ message: "Write the recording down first, then ask for it in English.", context: "machine translation of a voice note, refusal" }),
    tooLong: msg({ message: "This recording took too long to put into English. The recording and its words are still kept.", context: "machine translation of a voice note, refusal" }),
    busy: msg({ message: "The village's transcriber is busy with other recordings. Try again in a few minutes.", context: "machine translation of a voice note, refusal" }),
    unavailable: msg({ message: "We couldn't put this recording into English just now. The recording and its words are still kept. Try again in a moment.", context: "machine translation of a voice note, refusal" }),
  };
  if (typeof why === "string" && why in known) return i18n._(known[why as EnglishRefusal]);
  return typeof said === "string" && said ? refusalWords(said, i18n) : i18n._(known.unavailable);
}

function refusalWords(said: string, i18n: I18n): string {
  const known: Array<[string, ReturnType<typeof msg>]> = [
    [STORED_TRANSCRIBE_WORDS.tooMany, msg({ message: "That's a lot of recordings written down in an hour. Try again later.", context: "AI transcript refusal" })],
    [STORED_TRANSCRIBE_WORDS.dayFull, msg({ message: "The village has written down as many recordings as it may today. Try again tomorrow.", context: "AI transcript refusal" })],
    [STORED_TRANSCRIBE_WORDS.unavailable, msg({ message: "We couldn't write this recording down just now. The recording is still kept. Try again in a moment.", context: "AI transcript refusal" })],
    [STORED_TRANSCRIBE_WORDS.off, msg({ message: "Writing recordings down isn't switched on. An admin can switch it on under Integrations.", context: "AI transcript refusal" })],
    [STORED_TRANSCRIBE_WORDS.heardNothing, msg({ message: "The service heard no words in this recording.", context: "AI transcript refusal" })],
  ];
  const hit = known.find(([k]) => k === said);
  return hit ? i18n._(hit[1]) : said;
}

export interface StoredWordsProps {
  /** The recording's "write it down" door (shared/voiceTranscribe.ts): its Listen door with `/transcribe`. */
  href: string;
  written?: WrittenWords | null;
  /** Whether a recording can be written down now. */
  on: boolean;
  /** How to post: the member sign-in on the deciders' page, the desk's own on Admin. */
  poster: (href: string) => Promise<Response>;
  /** "In English": present only where this reader may ask for an English version (the gate's card, the deciders' page). */
  englishPoster?: () => Promise<Response>;
  /** Told when words are written down here, so the slot stops saying they are not. */
  onWritten?: () => void;
}

export default function StoredWords({ href, written: first, on, poster, englishPoster, onWritten }: StoredWordsProps) {
  const { t, i18n } = useLingui();
  const [written, setWritten] = useState<WrittenWords | null>(first ?? null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  /** An English version made here, by the words it was made for (`at`): written down again, it no longer belongs. */
  const [madeEnglish, setMadeEnglish] = useState<{ for: string; words: EnglishWords } | null>(null);
  const [englishBusy, setEnglishBusy] = useState(false);
  const shown = written ?? first ?? null;
  const english = shown ? (madeEnglish && madeEnglish.for === shown.at ? madeEnglish.words : (shown.english ?? null)) : null;
  // Offered under words in another language, or in one the service did not name; never under words it heard as English.
  const offerEnglish = !!englishPoster && !!shown?.text.trim() && shown.lang !== "en" && !english;
  const askEnglish = async () => {
    if (!englishPoster || !shown) return;
    const forAt = shown.at;
    setEnglishBusy(true);
    setSaid("");
    try {
      const res = await englishPoster();
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setSaid(englishRefusal(data?.why, data?.error, i18n));
      if (data?.english && typeof data.english.text === "string") setMadeEnglish({ for: forAt, words: data.english as EnglishWords });
      else setSaid(refusalWords(STORED_TRANSCRIBE_WORDS.heardNothing, i18n));
    } catch {
      setSaid(i18n._(msg({ message: "We couldn't put this recording into English just now. The recording and its words are still kept. Try again in a moment.", context: "machine translation of a voice note, refusal" })));
    } finally {
      setEnglishBusy(false);
    }
  };
  const press = async () => {
    setBusy(true);
    setSaid("");
    try {
      const res = await poster(href);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setSaid(refusalWords(typeof data?.error === "string" ? data.error : STORED_TRANSCRIBE_WORDS.unavailable, i18n));
      if (data?.written && typeof data.written.text === "string") {
        setWritten(data.written as WrittenWords);
        onWritten?.();
      }
      else setSaid(refusalWords(STORED_TRANSCRIBE_WORDS.heardNothing, i18n));
    } catch {
      setSaid(refusalWords(STORED_TRANSCRIBE_WORDS.unavailable, i18n));
    } finally {
      setBusy(false);
    }
  };
  if (!shown && !on) return null;
  return (
    <div className="grid gap-1.5" data-stored-words="">
      {shown && (
        <div className="grid gap-1 rounded-lg border border-dashed border-border bg-muted/40 p-3" data-ai-transcript="">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t({ message: `AI transcript, written down by ${byWords(shown.by, i18n)}. Not checked by the applicant.`, context: "AI transcript label" })}
          </p>
          <p className="whitespace-pre-line break-words text-sm text-foreground">{shown.text}</p>
          {english && (
            <div className="mt-1 grid gap-1 border-t border-dashed border-border pt-2" data-ai-english="">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {!shown.lang || shown.lang === "es"
                  ? t({ message: `Machine translation from Spanish (by ${englishByWords(english.by, i18n)})`, context: "machine translation of a voice note, label" })
                  : t({ message: `Machine translation into English (by ${englishByWords(english.by, i18n)})`, context: "machine translation of a voice note, label" })}
              </p>
              <p lang="en" className="whitespace-pre-line break-words text-sm text-foreground">{english.text}</p>
            </div>
          )}
          {offerEnglish && (
            <button
              type="button"
              onClick={() => void askEnglish()}
              disabled={englishBusy || busy}
              className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-full border border-border px-4 text-sm font-medium text-foreground hover:border-notice disabled:opacity-60"
              data-ai-english-button=""
            >
              {t({ message: "In English", context: "machine translation of a voice note, the button" })}
            </button>
          )}
        </div>
      )}
      {on && (
        <button
          type="button"
          onClick={() => void press()}
          disabled={busy || englishBusy}
          className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-full border border-border px-4 text-sm font-medium text-foreground hover:border-notice disabled:opacity-60"
          data-stored-words-button=""
        >
          <SeedGlint className="size-4" aria-hidden="true" />
          {shown ? t({ message: "Write it down again", context: "AI transcript" }) : t({ message: "Write down the words", context: "AI transcript" })}
        </button>
      )}
      <p role="status" className="text-sm text-foreground">
        {busy
          ? t({ message: "Writing down the words. A five-minute recording can take a minute or two.", context: "AI transcript" })
          : englishBusy
            ? t({ message: "Putting the recording into English. A five-minute recording can take a few minutes.", context: "machine translation of a voice note" })
            : said}
      </p>
    </div>
  );
}
