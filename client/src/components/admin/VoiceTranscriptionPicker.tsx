/**
 * WHICH SERVICE WRITES VOICE RECORDINGS DOWN, Admin, Integrations (the lead,
 * 17 Nov 2026: "find a better route (preferably free)"). The choice, and what
 * it comes to now; the keys are the cards below, sealed and write-only
 * (server/lib/voiceTranscription.ts names each provider and its address).
 * Server: GET and PUT /api/admin/voice-transcription (routes/openProposals.ts).
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { SELF_HOSTED_DEFAULT_MODEL, TRANSCRIPTION_CHOICES, type SelfHostedReach, type TranscriptionChoice, type TranscriptionProviderId, type TranscriptionSettings } from "@shared/voiceTranscribe";

const CHOICE_WORDS: Record<TranscriptionChoice, { label: ReturnType<typeof msg>; line: ReturnType<typeof msg> }> = {
  auto: {
    label: msg({ message: "Automatic (recommended)", context: "voice transcription choice" }),
    line: msg({ message: "The village's speech server when its address is set, then Groq when its key is set, then OpenAI when its key is set, then this server's own Whisper. If one fails, the next is tried.", context: "voice transcription choice" }),
  },
  selfhosted: {
    label: msg({ message: "The village's speech server", context: "voice transcription choice" }),
    line: msg({ message: "Free, on the village's own hosting, and faster than this server's Whisper. Needs its address below. While it has no address or does not answer, this server's own Whisper writes recordings down.", context: "voice transcription choice" }),
  },
  groq: {
    label: msg({ message: "Groq only", context: "voice transcription choice" }),
    line: msg({ message: "Free tier, fast, Spanish and English. Needs the Groq key below.", context: "voice transcription choice" }),
  },
  openai: {
    label: msg({ message: "OpenAI only", context: "voice transcription choice" }),
    line: msg({ message: "Paid per minute. Needs the OpenAI key below.", context: "voice transcription choice" }),
  },
  local: {
    label: msg({ message: "This server only", context: "voice transcription choice" }),
    line: msg({ message: "No key and no outside service: the recording never leaves the server. About a minute for a five-minute take, one at a time.", context: "voice transcription choice" }),
  },
  off: {
    label: msg({ message: "Off", context: "voice transcription choice" }),
    line: msg({ message: "Nothing is written down by a service. Applicants type, or use their browser's own speech service.", context: "voice transcription choice" }),
  },
};

const PROVIDER_NAMES: Record<TranscriptionProviderId, ReturnType<typeof msg>> = {
  selfhosted: msg({ message: "the village's speech server", context: "voice transcription provider" }),
  groq: msg({ message: "Groq", context: "voice transcription provider" }),
  openai: msg({ message: "OpenAI", context: "voice transcription provider" }),
  local: msg({ message: "this server's Whisper", context: "voice transcription provider" }),
};

/** An address shaped like the real one: a reserved example domain, never a village's own. */
const EXAMPLE_ADDRESS = "https://speech.example.org";
const FIELD = "min-h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
const SAVE = "min-h-9 rounded-md bg-teal-deep px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60";

export default function VoiceTranscriptionPicker({ password }: { password: string }) {
  const { t, i18n } = useLingui();
  const [s, setS] = useState<TranscriptionSettings | null>(null);
  const [busy, setBusy] = useState(false);
  // The village's own speech server, as typed: saved by its own button, apart from the choice.
  const [url, setUrl] = useState("");
  const [model, setModel] = useState("");
  const [typed, setTyped] = useState(false);
  useEffect(() => {
    if (!s || typed) return;
    setUrl(s.selfHosted.url);
    setModel(s.selfHosted.model);
  }, [s, typed]);

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/admin/voice-transcription`, { headers: authHeaders(password) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setS(d && typeof d === "object" && typeof d.choice === "string" ? (d as TranscriptionSettings) : null))
      .catch(() => live && setS(null));
    return () => {
      live = false;
    };
  }, [password]);

  const save = async (change: { choice?: TranscriptionChoice; selfHosted?: { url: string; model: string } }) => {
    const failed = t({ message: "That did not save. Try again.", context: "voice transcription choice" });
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/voice-transcription`, { method: "PUT", headers: authHeaders(password, { "Content-Type": "application/json" }), body: JSON.stringify(change) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(d, failed));
      setS(d as TranscriptionSettings);
      if (change.selfHosted) setTyped(false);
      toast.success(t({ message: "Saved", context: "voice transcription choice" }));
    } catch (e: any) {
      toast.error(e?.message ?? failed);
    }
    setBusy(false);
  };

  if (!s) return null;
  const order = s.order.map((id) => i18n._(PROVIDER_NAMES[id])).join(", ");
  // Who writes recordings down while the speech server does not answer: the next one in the order, when there is one.
  const after = s.order[s.order.indexOf("selfhosted") + 1];
  const reachWords = speechServerWords(s.selfHosted.reach, s.order.includes("selfhosted") && after ? i18n._(PROVIDER_NAMES[after]) : null);
  return (
    <section className="mb-6 rounded-xl border border-border bg-card p-5" data-voice-transcription-picker="">
      <p className="font-semibold text-foreground">{t({ message: "Voice transcription: which service", context: "voice transcription choice" })}</p>
      <p className="mb-3 mt-1 text-xs text-muted-foreground">
        {t({ message: "Applicants' voice recordings are written down by themselves as they record (they can turn it off), and admins can write down kept recordings on the applications panel. The keys for the speech server, Groq and OpenAI are the cards below.", context: "voice transcription choice" })}
      </p>
      <fieldset className="grid gap-2" disabled={busy}>
        <legend className="sr-only">{t({ message: "Which service writes recordings down", context: "voice transcription choice" })}</legend>
        {TRANSCRIPTION_CHOICES.map((c) => {
          const ready = c === "auto" || c === "off" ? true : !!s.providers.find((p) => p.id === c)?.ready;
          return (
            <label key={c} className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm text-foreground">
              <input type="radio" name="voice-transcription" className="mt-0.5 size-5 shrink-0 cursor-pointer accent-notice" checked={s.choice === c} onChange={() => void save({ choice: c })} />
              <span className="grid gap-0.5">
                <span className="font-medium">
                  {i18n._(CHOICE_WORDS[c].label)}
                  {!ready && <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-notice/10 px-1.5 py-0.5 text-xs text-notice">{t({ message: "not ready", context: "voice transcription choice" })}</span>}
                </span>
                <span className="text-xs text-muted-foreground">{i18n._(CHOICE_WORDS[c].line)}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <form
        className="mt-4 grid gap-2 rounded-lg border border-border p-3"
        data-speech-server=""
        onSubmit={(e) => {
          e.preventDefault();
          void save({ selfHosted: { url, model } });
        }}
      >
        <p className="text-sm font-medium text-foreground">{t({ message: "The village's speech server", context: "voice transcription, self-hosted" })}</p>
        <p className="text-xs text-muted-foreground">
          {t({ message: "An OpenAI-compatible speech server run as its own service beside this one (the steps are in docs/SELF_HOSTED_SPEECH.md). Its address must be https and public. Its key, when it has one, is the card below.", context: "voice transcription, self-hosted" })}
        </p>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t({ message: "Address", context: "voice transcription, self-hosted" })}
          <input type="url" className={FIELD} value={url} placeholder={EXAMPLE_ADDRESS} onChange={(e) => (setTyped(true), setUrl(e.target.value))} disabled={busy} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t({ message: "Model", context: "voice transcription, self-hosted" })}
          <input /* textbox-ok: a model's name, typed as a code such as Systran/faster-whisper-small, never spoken */
            type="text"
            className={FIELD}
            value={model}
            placeholder={SELF_HOSTED_DEFAULT_MODEL}
            spellCheck={false}
            onChange={(e) => (setTyped(true), setModel(e.target.value))}
            disabled={busy}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={SAVE} disabled={busy || !typed}>
            {t({ message: "Save the speech server", context: "voice transcription, self-hosted" })}
          </button>
          {reachWords && (
            <span className={`text-xs ${s.selfHosted.reach === "ok" ? "text-foreground" : "text-notice"}`} data-speech-server-reach={s.selfHosted.reach ?? "none"}>
              {reachWords}
            </span>
          )}
        </div>
      </form>
      <p className="mt-3 text-xs font-medium text-foreground" data-voice-transcription-now="">
        {s.order.length
          ? t({ message: `Recordings are written down by ${order}, in that order.`, context: "voice transcription choice" })
          : t({ message: "Nothing writes recordings down now: the voice step works as it always did.", context: "voice transcription choice" })}
      </p>
    </section>
  );

  /** What the look at the speech server found, and what writes recordings down meanwhile. */
  function speechServerWords(reach: SelfHostedReach | null, next: string | null): string | null {
    if (reach === null) return null;
    if (reach === "ok") return t({ message: "The speech server answers.", context: "voice transcription, self-hosted" });
    const meanwhile = next
      ? t({ message: `Until it does, ${next} writes recordings down.`, context: "voice transcription, self-hosted" })
      : t({ message: "Nothing else is set to write recordings down meanwhile.", context: "voice transcription, self-hosted" });
    return reach === "refused"
      ? `${t({ message: "The speech server refused the key: set the same key on both sides.", context: "voice transcription, self-hosted" })} ${meanwhile}`
      : `${t({ message: "The speech server cannot be reached at this address.", context: "voice transcription, self-hosted" })} ${meanwhile}`;
  }
}
