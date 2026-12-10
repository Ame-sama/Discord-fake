import type { LiveSubtitleCue, SubtitleCue } from "../types/watchParty";

interface SubtitleOverlayProps {
  enabled: boolean;
  bilingual: boolean;
  cues: SubtitleCue[];
  currentTime: number;
  liveCue: LiveSubtitleCue | null;
}

export function SubtitleOverlay({
  enabled,
  bilingual,
  cues,
  currentTime,
  liveCue,
}: SubtitleOverlayProps) {
  if (!enabled) return null;

  const activeCue = cues.find(
    (c) => currentTime >= c.start && currentTime <= c.end
  );

  const displayTranslated = liveCue?.translated || activeCue?.translated;
  const displayOriginal = liveCue?.original || activeCue?.original;

  if (!displayTranslated) return null;

  return (
    <div className="pointer-events-none absolute inset-x-4 bottom-12 sm:bottom-14 z-20 flex flex-col items-center text-center">
      <div className="max-w-2xl px-4 py-2 rounded-xl bg-black/80 backdrop-blur-md border border-white/10 shadow-2xl space-y-0.5">
        <p className="text-sm sm:text-base md:text-lg font-semibold text-[#FAFAFA] leading-snug drop-shadow">
          {displayTranslated}
        </p>
        {bilingual && displayOriginal && displayOriginal !== displayTranslated && (
          <p className="text-[11px] sm:text-xs text-[#D4D4D8] leading-snug">
            {displayOriginal}
          </p>
        )}
      </div>
    </div>
  );
}
