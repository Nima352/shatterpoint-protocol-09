import React from 'react';
import type { ActiveCommsHUD } from '../types/campaign';

interface CommsOverlayProps {
  comms: ActiveCommsHUD | null;
}

function SpeakerEmblem({ speaker, color }: { speaker: ActiveCommsHUD['speaker']; color: string }) {
  if (speaker === 'VEX') {
    return (
      <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" fill="none" stroke={color} strokeWidth="1.2" />
        <polygon points="18,7 29,18 18,29 7,18" fill="none" stroke={color} strokeWidth="1.4" />
        <circle cx="18" cy="18" r="3.5" fill={color} />
        <line x1="2" y1="18" x2="7" y2="18" stroke={color} strokeWidth="1.2" />
        <line x1="29" y1="18" x2="34" y2="18" stroke={color} strokeWidth="1.2" />
      </svg>
    );
  }
  if (speaker === 'ARCHITECT') {
    return (
      <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
        <polygon points="18,3 33,31 3,31" fill="none" stroke={color} strokeWidth="1.4" />
        <polygon points="18,11 26,27 10,27" fill="none" stroke={color} strokeWidth="1" opacity="0.7" />
        <rect x="16.5" y="18" width="3" height="7" fill={color} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
      <rect x="4" y="4" width="28" height="28" fill="none" stroke={color} strokeWidth="1.2" />
      <rect x="11" y="11" width="14" height="14" fill="none" stroke={color} strokeWidth="1.4" />
      <rect x="15" y="15" width="6" height="6" fill={color} />
    </svg>
  );
}

export const CommsOverlay: React.FC<CommsOverlayProps> = ({ comms }) => {
  if (!comms) return null;

  const accentColor =
    comms.accent === 'crimson'
      ? '#ff2a4b'
      : comms.accent === 'gold'
        ? '#f5b82e'
        : comms.accent === 'cyan'
          ? '#00f0ff'
          : '#e5ecf5';

  const borderClass =
    comms.accent === 'crimson'
      ? 'border-rose-500/70'
      : comms.accent === 'gold'
        ? 'border-amber-400/70'
        : comms.accent === 'cyan'
          ? 'border-cyan-400/70'
          : 'border-white/40';

  const textAccentClass =
    comms.accent === 'crimson'
      ? 'text-rose-400'
      : comms.accent === 'gold'
        ? 'text-amber-300'
        : comms.accent === 'cyan'
          ? 'text-cyan-300'
          : 'text-white';

  // Typewriter streaming caption synced to transmission progress
  const revealRatio = Math.min(1, comms.progress * 1.65);
  const visibleChars = Math.max(4, Math.ceil(comms.text.length * revealRatio));
  const renderedText = comms.text.slice(0, visibleChars);
  const phase = comms.elapsedSec * 9.5;

  return (
    <div
      data-testid="comms-overlay"
      className={`pointer-events-none w-[396px] max-w-[36vw] bg-[#070a11]/92 border-l-2 border-y border-r ${borderClass} px-3.5 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.65)]`}
    >
      <div className="flex items-center gap-2.5 pb-1.5 border-b border-white/10">
        <SpeakerEmblem speaker={comms.speaker} color={accentColor} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-bold tracking-[0.18em] uppercase shrink-0 ${textAccentClass}`}>
              {comms.speakerName}
            </span>
            <span className="text-[9px] font-mono tracking-[0.12em] text-white/50 uppercase truncate text-right">
              {comms.channelTag}
            </span>
          </div>
          {/* Live Procedural Audio Waveform */}
          <div className="mt-1.5 flex items-end gap-[2px] h-3">
            {Array.from({ length: 18 }).map((_, idx) => {
              const wave =
                0.22 +
                0.78 *
                  Math.abs(
                    Math.sin(phase + idx * 0.72) * Math.cos(phase * 0.48 + idx * 0.31)
                  );
              const barPct = Math.round(wave * 100);
              return (
                <div
                  key={idx}
                  style={{
                    height: `${barPct}%`,
                    backgroundColor: accentColor,
                    opacity: 0.45 + wave * 0.55,
                  }}
                  className="w-[3px]"
                />
              );
            })}
          </div>
        </div>
      </div>

      <p className="mt-2 text-[12px] leading-[1.45] font-mono text-white/92 tracking-[0.01em]">
        {renderedText}
        {revealRatio < 1 && <span className="inline-block w-1.5 h-3 ml-0.5 bg-cyan-300 align-middle" />}
      </p>

      <div className="mt-2 h-[2px] w-full bg-white/10 overflow-hidden">
        <div
          style={{
            width: `${Math.round(comms.progress * 100)}%`,
            backgroundColor: accentColor,
          }}
          className="h-full"
        />
      </div>
    </div>
  );
};
