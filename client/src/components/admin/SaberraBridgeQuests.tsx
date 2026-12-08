/**
 * The pieces of the Sera bridge board: a quest card with its meter, the
 * level ring, and the tools as unlocked and locked badges. Display only; the
 * board (`SaberraBridgeBoard.tsx`) reads the server and passes numbers in.
 *
 * Light-only, like every panel in this directory.
 */
import type { ReactNode } from "react";
import { Check, Lock, Sparkles } from "lucide-react";
import type { SeraTool } from "@shared/seraBridgeBoard";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useLocaleRerender } from "@/components/admin/useLocaleRerender";

export type QuestState = "done" | "active" | "building" | "waiting";

const STATE_WORDS: Record<QuestState, MessageDescriptor> = {
  done: msg({ message: "Complete", context: "sera bridge board, state of a card" }),
  active: msg({ message: "In progress", context: "sera bridge board, state of a card" }),
  building: msg({ message: "Building", context: "sera bridge board, state of a card" }),
  waiting: msg({ message: "Not started", context: "sera bridge board, state of a card" }),
};

const STATE_CLS: Record<QuestState, string> = {
  done: "bg-emerald-50 text-emerald-800 border-emerald-200",
  active: "bg-amber-50 text-amber-800 border-amber-200",
  building: "bg-gray-50 text-gray-700 border-gray-200",
  waiting: "bg-gray-50 text-gray-600 border-gray-200",
};

/** A bar from real steps: `done` of `of`. Hidden when `of` is 0. */
export function Meter({ done, of, label }: { done: number; of: number; label: string }) {
  if (of <= 0) return null;
  const pct = Math.round((Math.min(done, of) / of) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={of}
      aria-valuenow={Math.min(done, of)}
      className="h-2 w-full rounded-full bg-gray-100 overflow-hidden"
    >
      <div className="h-full rounded-full bg-teal-deep motion-safe:transition-all motion-safe:duration-700" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function QuestCard({
  title,
  state,
  steps,
  children,
}: {
  title: string;
  state: QuestState;
  steps?: { done: number; of: number };
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <li
      className={`relative rounded-xl border p-4 space-y-2 bg-white ${state === "done" ? "border-emerald-200" : "border-gray-100"}`}
      aria-label={`${title}: ${i18n._(STATE_WORDS[state])}`}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="font-semibold text-gray-900 text-sm">{title}</h4>
        <span className={`shrink-0 inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${STATE_CLS[state]}`}>
          {state === "done" && <Sparkles aria-hidden className="w-3 h-3 motion-safe:animate-pulse" />}
          {i18n._(STATE_WORDS[state])}
        </span>
      </div>
      <div className="text-xs text-gray-600 space-y-1">{children}</div>
      {steps && <Meter done={steps.done} of={steps.of} label={t({ message: `${title} steps done`, context: "SaberraBridgeQuests, label" })} />}
    </li>
  );
}

/** The level ring: completed checks of all checks, drawn as a circle. */
export function LevelRing({ done, of }: { done: number; of: number }) {
  const { t } = useLingui();
  const r = 26;
  const c = 2 * Math.PI * r;
  const frac = of > 0 ? Math.min(done, of) / of : 0;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={t({ message: `${done} of ${of} bridge checks done`, context: "SaberraBridgeQuests, aria-label" })}>
      <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-gray-100" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - frac)}
        transform="rotate(-90 32 32)"
        className="stroke-teal-deep motion-safe:transition-all motion-safe:duration-700"
      />
      <text x="32" y="37" textAnchor="middle" className="fill-gray-900 text-sm font-semibold">
        {done}/{of}
      </text>
    </svg>
  );
}

export function ToolBadges({ tools }: { tools: readonly SeraTool[] }) {
  const { t } = useLingui();
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t({ message: "Sera tools", context: "SaberraBridgeQuests, aria-label" })}>
      {tools.map((tool) => (
        <li
          key={tool.name}
          title={tool.what}
          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${
            tool.unlocked ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-gray-50 text-gray-600 border-gray-200"
          }`}
        >
          {tool.unlocked ? <Check aria-hidden className="w-3 h-3" /> : <Lock aria-hidden className="w-3 h-3" />}
          {tool.label ? (
            <>
              <span>{tool.label}</span>
              <span className="font-mono opacity-70">{tool.name}</span>
            </>
          ) : (
            <span className="font-mono">{tool.name}</span>
          )}
          <span className="sr-only">{tool.unlocked ? t({ message: "unlocked", context: "sera bridge board, spoken state of a tool" }) : t({ message: "locked", context: "sera bridge board, spoken state of a tool" })}: {tool.what}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * One level of the board that holds controls: the address form, the
 * connection with its sync controls, the sync history, the journal outbox.
 * The title is the section's heading, so screen readers move by level.
 */
export function QuestLevel({
  level,
  title,
  state,
  headingId,
  children,
}: {
  level: number;
  title: string;
  state?: QuestState;
  /** When the content carries its own heading, the title is a label and the heading names the level. */
  headingId?: string;
  children: ReactNode;
}) {
  useLocaleRerender();
  const id = `saberra-level-${level}`;
  const Title = headingId ? "p" : "h3";
  return (
    <section
      aria-labelledby={headingId ?? id}
      className={`rounded-xl border p-4 bg-white ${state === "done" ? "border-emerald-200" : "border-gray-100"}`}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span aria-hidden className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-teal-deep text-white text-xs font-semibold">
            {level}
          </span>
          <Title id={id} className={headingId ? "text-xs uppercase tracking-wide text-gray-500" : "font-semibold text-gray-900"}>
            {title}
          </Title>
        </div>
        {state && (
          <span className={`shrink-0 inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${STATE_CLS[state]}`}>
            {state === "done" && <Sparkles aria-hidden className="w-3 h-3 motion-safe:animate-pulse" />}
            {i18n._(STATE_WORDS[state])}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}
