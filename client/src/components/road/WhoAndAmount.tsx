/** Who, and how much: the two things read first on every line of what people gave before the Game began. */
export default function WhoAndAmount({ who, amount }: { who: { name: string; handle: string }; amount: string }) {
  return (
    <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
      <span className="min-w-0 flex-1 break-words font-medium text-foreground">{who.name}</span>
      {/* Two people may share a name. Nobody shares a handle. It is read out with the name and drawn under both. */}
      {who.handle ? <span className="order-last w-full break-words text-sm text-muted-foreground">@{who.handle}</span> : null}
      <span className="max-w-[75%] shrink-0 text-right font-semibold text-foreground">{amount}</span>
    </span>
  );
}
