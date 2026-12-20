import React from 'react';
import type { EndingCinematicState } from '../types/campaign';

interface EndingCinematicOverlayProps {
  cinematic: EndingCinematicState | null;
  onOpenDeploymentMap: () => void;
  onReplayCoreZero: () => void;
  onReturnToTitle: () => void;
}

export const EndingCinematicOverlay: React.FC<EndingCinematicOverlayProps> = ({
  cinematic,
  onOpenDeploymentMap,
  onReplayCoreZero,
  onReturnToTitle,
}) => {
  if (!cinematic || !cinematic.active) return null;

  const isOverride = cinematic.ending === 'OVERRIDE';
  const isBlackout = cinematic.ending === 'BLACKOUT';

  const accentBorder = isOverride
    ? 'border-amber-400/80'
    : isBlackout
      ? 'border-white/80'
      : 'border-cyan-400/80';

  const accentText = isOverride
    ? 'text-amber-300'
    : isBlackout
      ? 'text-white'
      : 'text-cyan-300';

  const accentBadgeBg = isOverride
    ? 'bg-amber-400/15 border-amber-400/60 text-amber-200'
    : isBlackout
      ? 'bg-white/15 border-white/70 text-white'
      : 'bg-cyan-400/15 border-cyan-400/60 text-cyan-200';

  return (
    <div
      data-testid="ending-cinematic-overlay"
      data-ui-modal="true"
      className="fixed inset-0 z-40 pointer-events-none flex items-end sm:items-center justify-start p-5 sm:p-10"
    >
      {/* Subtle bottom vignette leaving the 3D rotating Core Zero Singularity visible on right */}
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-r from-[#04060a]/88 via-[#04060a]/45 to-transparent" />

      <div
        className={`pointer-events-auto relative z-10 w-full max-w-[560px] border-l-4 border-y border-r ${accentBorder} bg-[#060910]/92 p-6 sm:p-7 text-white shadow-[0_24px_80px_rgba(0,0,0,0.85)]`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-3">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 28 28" className="w-6 h-6 shrink-0" aria-hidden="true">
              <polygon
                points="14,2 26,14 14,26 2,14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className={accentText}
              />
              <rect x="11" y="11" width="6" height="6" fill="currentColor" className={accentText} />
            </svg>
            <span className={`text-[11px] font-mono font-bold tracking-[0.26em] uppercase ${accentText}`}>
              {cinematic.code} // PROTOCOL 09 CONCLUDED
            </span>
          </div>
          <span className="border border-white/20 px-2 py-0.5 text-[9px] font-mono tracking-[0.2em] text-white/70 uppercase">
            DECLASSIFIED
          </span>
        </div>

        <h1 className="mt-4 text-3xl sm:text-4xl font-black tracking-[0.12em] uppercase leading-none">
          {cinematic.title}
        </h1>
        <div className={`mt-1.5 text-xs font-mono tracking-[0.2em] uppercase ${accentText}`}>
          {cinematic.subtitle}
        </div>

        <div className="mt-5 space-y-2.5 border-y border-white/15 py-4 font-mono text-[12px] leading-relaxed text-white/88">
          {cinematic.epilogueLines.map((line, i) => (
            <p key={i} className="flex gap-2.5">
              <span className="text-white/35 select-none">0{i + 1}</span>
              <span>{line}</span>
            </p>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
          <span className="text-white/50 tracking-[0.18em] uppercase">
            CLASSIFICATION: {cinematic.classification}
          </span>
        </div>

        {cinematic.unlockedRewardLabel && (
          <div className={`mt-3 border px-3.5 py-2.5 font-mono text-[11px] tracking-[0.16em] uppercase ${accentBadgeBg}`}>
            PERSISTENT UNLOCK // {cinematic.unlockedRewardLabel}
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono text-[11px]">
          <button
            type="button"
            onClick={onOpenDeploymentMap}
            className="border border-cyan-400/70 bg-cyan-400 text-black font-bold py-2.5 px-3 tracking-[0.16em] uppercase hover:bg-white cursor-pointer"
          >
            DEPLOYMENT MAP
          </button>
          <button
            type="button"
            onClick={onReplayCoreZero}
            className="border border-white/30 bg-white/8 text-white py-2.5 px-3 tracking-[0.16em] uppercase hover:bg-white hover:text-black cursor-pointer"
          >
            REPLAY CORE ZERO
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="border border-white/20 bg-black/60 text-white/80 py-2.5 px-3 tracking-[0.16em] uppercase hover:border-white hover:text-white cursor-pointer"
          >
            MAIN TITLE
          </button>
        </div>
      </div>
    </div>
  );
};
