import type { FloatingReaction } from "../types/watchParty";

interface FloatingReactionsProps {
  reactions: FloatingReaction[];
}

export function FloatingReactions({ reactions }: FloatingReactionsProps) {
  if (reactions.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
      {reactions.map((r) => (
        <div
          key={r.id}
          style={{ left: `${r.xPercent}%` }}
          className="absolute bottom-6 flex flex-col items-center animate-float-up"
        >
          <span className="text-3xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]">
            {r.emoji}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/60 text-slate-200 backdrop-blur-sm mt-0.5 whitespace-nowrap">
            {r.sender}
          </span>
        </div>
      ))}
    </div>
  );
}
