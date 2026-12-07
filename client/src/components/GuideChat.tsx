// The guided proposal conversation with the village guide. One component, two entry points:
// an offer to work with the village, and a self-proposed quest. Both talk to
// /api/assistant/proposal with a `kind`, so the two flows stay in step.
import { useEffect, useRef, useState } from "react";
import { useLingui, Trans } from "@lingui/react/macro";
import { CheckCircle2, ArrowRight } from "lucide-react";
import { SeedGlint } from "@/components/sacred/living";
import { sendProposal, ProposalKind } from "@/lib/proposals";
import type { IdeaReceipt } from "@shared/questIdeas";
import ChatComposer from "@/components/chat/ChatComposer";
import { useChatDraft } from "@/components/chat/chatDraft";
import { scrollBehavior } from "@/components/natural/scrollBehavior";
import { fillGuideName, guideNameAtSentenceStart } from "@shared/guideName";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { VENTURE_KIND } from "@shared/contributorRoutes";

interface ChatMsg { role: "user" | "assistant"; content: string }

export default function GuideChat({
  kind,
  projectName,
  assistantName,
  greeting,
  empty,
  onSubmitted,
  onFallback,
  onRefineInForm,
  refineLabel,
  venture = false,
}: {
  kind: ProposalKind;
  projectName: string;
  assistantName: string;
  greeting?: string;
  empty: Record<string, any>;
  /** `idea` is where a quest idea went (null for other kinds), and `sent` is what left, so a held idea can be edited. */
  onSubmitted: (idea: IdeaReceipt | null, sent: Record<string, any>) => void;
  onFallback: () => void;
  onRefineInForm: (p: Record<string, any>) => void;
  refineLabel?: string;
  /**
   * Work With Us set up for a venture (the lead, 24 Nov 2026): the guide opens on the business, the server's prompt
   * hears `focus: "venture"` (server/lib/proposalPrompt.ts), and what is sent says `kind: "venture"`. The village's own
   * greeting asks the general question, so a venture opens with its own first question instead.
   */
  venture?: boolean;
}) {
  const { t } = useLingui();
  const thinkingName = guideNameAtSentenceStart(assistantName);
  // The guide's name arrives already in the reader's language (client/src/lib/guideNameWords.ts), so a greeting
  // that is translated reads whole: "Hola, soy la guía de la aldea", never "Hola, soy the village guide".
  const defaultGreeting =
    kind === "quest-proposal"
      ? t({
          message: `Hi, I'm ${assistantName}. Got a Quest the board is missing? Tell me what you'd love to bring.`,
          context: "guide chat, proposing a quest: the guide's first message",
        })
      : t({
          message: `Hi, I'm ${assistantName}, and I help people shape their offering to ${projectName}. What are you dreaming of bringing? There's no wrong way to start.`,
          context: "guide chat, work with us: the guide's first message when the village wrote no greeting of its own",
        });
  const ventureGreeting = t({
    message: `Hi, I'm ${assistantName}. Let's shape your venture together, one question at a time: what the business is, what it needs from the land and the village, and how it gives back. First, what is the business, and who is it for?`,
    context: "guide chat, set up for a venture: the guide's first message",
  });

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content: venture ? ventureGreeting : greeting ? fillGuideName(greeting, assistantName) : defaultGreeting,
    },
  ]);
  // The draft outlives the page for this tab (components/chat/chatDraft.ts), one per kind of conversation.
  const [input, setInput] = useChatDraft(`guide-chat:${kind}${venture ? ":venture" : ""}`);
  const [thinking, setThinking] = useState(false);
  const [proposal, setProposal] = useState<Record<string, any> | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: scrollBehavior() });
  }, [messages, thinking]);

  const send = async () => {
    const text = input.trim();
    if (!text || thinking) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    setThinking(true);
    try {
      const res = await fetch("/api/assistant/proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, messages: next, ...(venture ? { focus: VENTURE_KIND } : {}) }),
      });
      if (res.status === 503) { onFallback(); return; }
      const data = await res.json();
      if (!res.ok) {
        setMessages([...next, { role: "assistant", content: t({ message: "I lost my thread for a moment. Could you say that again?", context: "proposal guide chat, the guide's line when its reply failed" }) }]);
      } else {
        setMessages([...next, { role: "assistant", content: data.reply }]);
        if (data.complete && data.proposal) setProposal({ ...empty, ...data.proposal });
      }
    } catch {
      setMessages([...next, { role: "assistant", content: t({ message: "Something interrupted us. Try sending that once more.", context: "proposal guide chat, the guide's line when the connection broke" }) }]);
    }
    setThinking(false);
  };

  const submit = async () => {
    if (!proposal) return;
    setSubmitting(true);
    const answer = await sendProposal(kind, venture ? { ...proposal, kind: VENTURE_KIND } : proposal);
    setSubmitting(false);
    if (answer.ok) {
      onSubmitted(answer.idea, proposal);
      return;
    }
    /*
     * A refused submission used to do nothing at all: the spinner stopped,
     * the Send button came back, and the proposal somebody had spent the
     * whole conversation shaping had not left the browser. The two sibling
     * forms both say a sentence here, and this one is where the work is
     * longest, so silence costs the most.
     *
     * It speaks in the transcript because that is where this component says
     * everything else, and the draft is still on screen underneath it.
     */
    setMessages((prev) => [
      ...prev,
      {
        role: "assistant",
        content:
          t({ message: "That didn't send. Your proposal is still here, so try again, or use the form instead.", context: "proposal guide chat, the guide's line when the proposal was refused" }),
      },
    ]);
  };

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-3 border-b border-border bg-muted/40">
        <div className="w-9 h-9 rounded-full bg-notice text-background flex items-center justify-center">
          <SeedGlint className="w-4 h-4" />
        </div>
        <div>
          <p className="font-semibold text-foreground leading-tight">{guideNameAtSentenceStart(assistantName)}</p>
          <p className="text-xs text-muted-foreground"><Trans context="GuideChat, p">Your {projectName} guide</Trans></p>
        </div>
      </div>

      <div ref={scrollRef} className="h-[420px] overflow-y-auto px-5 py-4 space-y-3">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
              m.role === "user" ? "bg-notice text-background" : "bg-muted text-foreground"
            }`}>
              {m.content}
            </div>
          </div>
        ))}
        {thinking && (
          <div className="flex justify-start">
            <div className="bg-muted text-muted-foreground rounded-2xl px-4 py-2.5 text-sm flex items-center gap-2">
              <BreathingLoader decorative size={16} /> {t({ message: `${thinkingName} is thinking…`, context: "guide chat: while the guide writes its reply" })}
            </div>
          </div>
        )}

        {proposal && (
          <div className="bg-notice/10 border border-notice/40 rounded-2xl p-4 mt-2">
            <p className="font-semibold text-foreground mb-2 flex items-center gap-2">
              <Trans context="GuideChat, p"><CheckCircle2 className="w-4 h-4" /> Your proposal is ready
            </Trans></p>
            <p className="text-sm text-muted-foreground mb-3">
              <Trans context="GuideChat, p">Review it, then send it to the {projectName} team.
            </Trans></p>
            <div className="flex flex-wrap gap-2">
              <button onClick={submit} disabled={submitting} className="inline-flex items-center gap-2 bg-notice text-background text-sm font-semibold px-4 py-2 rounded-xl hover:bg-notice/90 disabled:opacity-50">
                {submitting ? t({ message: "Sending…", context: "proposal guide chat, send button while sending" }) : t({ message: "Send proposal", context: "proposal guide chat, send button" })} <ArrowRight className="w-4 h-4" />
              </button>
              <button onClick={() => onRefineInForm(proposal)} className="text-sm font-medium text-foreground px-4 py-2 rounded-xl border border-border hover:bg-muted">
                {refineLabel ?? t({ message: "Review in the form", context: "proposal guide chat, button that opens the full form" })}
              </button>
            </div>
          </div>
        )}
      </div>

      <ChatComposer
        id={`guide-chat-${kind}`}
        className="border-t border-border p-3"
        value={input}
        onChange={setInput}
        onSend={() => void send()}
        busy={thinking}
        label={t({ message: `Message to ${assistantName}`, context: "guide chat: the message box, for a screen reader" })}
        placeholder={t({ message: `Tell ${assistantName} about your idea…`, context: "GuideChat, placeholder" })}
        sendLabel={t({ message: "Send message", context: "GuideChat, aria-label" })}
      />
    </div>
  );
}
