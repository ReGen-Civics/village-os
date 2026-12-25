/** Who, and how much: the two things read first on every line of what people gave before the Game began. */
export default function WhoAndAmount({ who, amount }: { who: { name: string; handle: string }; amount: string }) {
  return (
    <span className="flex w-full items-baseline justify-between gap-3">
      <span className="min-w-0 break-words font-medium text-foreground">
        {who.name}
        {/* Two people may share a name. Nobody shares a handle. */}
        {who.handle ? <span className="block text-sm text-muted-foreground">@{who.handle}</span> : null}
      </span>
      <span className="max-w-[75%] shrink-0 text-right font-semibold text-foreground">{amount}</span>
    </span>
  );
}
