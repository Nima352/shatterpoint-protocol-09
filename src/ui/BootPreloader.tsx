import React from 'react';

export interface BootStepItem {
  id: string;
  label: string;
  detail: string;
  done: boolean;
}

interface BootPreloaderProps {
  steps: BootStepItem[];
  progress: number; // 0..1
  fadingOut: boolean;
}

export const BootPreloader: React.FC<BootPreloaderProps> = ({ steps, progress, fadingOut }) => {
  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);

  return (
    <div
      data-testid="boot-preloader"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#07080C] text-[#E4E6EB] transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="w-full max-w-xl px-8">
        {/* Swiss-Brutalist Monolith Crest */}
        <div className="flex items-center justify-between border-b border-white/15 pb-4 mb-6">
          <div className="flex items-center gap-3">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <polygon
                points="12,1 22,12 12,23 2,12"
                stroke="#FF1E42"
                strokeWidth="1.5"
                fill="rgba(255,30,66,0.14)"
              />
              <polygon points="12,5 17,12 12,19 7,12" fill="#E4E6EB" />
            </svg>
            <div>
              <div className="font-display font-bold text-lg tracking-[0.18em]">
                SHATTERPOINT // PROTOCOL 09
              </div>
              <div className="font-mono-tech text-[10px] tracking-[0.22em] text-[#E4E6EB]/55">
                PROCEDURAL WEBGL2 ENGINE INITIALIZATION
              </div>
            </div>
          </div>
          <div className="font-mono-tech text-sm font-bold tabular-nums text-[#00F0FF]">
            {String(pct).padStart(3, '0')}%
          </div>
        </div>

        {/* Genuine Async Pipeline Milestones */}
        <div className="space-y-2 font-mono-tech text-xs mb-6">
          {steps.map((step) => (
            <div
              key={step.id}
              className="flex items-center justify-between gap-4 border-b border-white/8 pb-2"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`shrink-0 font-bold tracking-[0.12em] ${
                    step.done ? 'text-[#00F0FF]' : 'text-[#FFB800]'
                  }`}
                >
                  {step.done ? '[OK]' : '[..]'}
                </span>
                <span className={step.done ? 'text-[#E4E6EB]' : 'text-[#E4E6EB]/75'}>
                  {step.label}
                </span>
              </div>
              <span className="text-[10px] text-[#E4E6EB]/50 shrink-0">{step.detail}</span>
            </div>
          ))}
        </div>

        {/* Razor-Sharp 1px Hairline Progress Bar */}
        <div className="w-full h-[2px] bg-white/12 overflow-hidden">
          <div
            className="h-full bg-[#00F0FF] transition-[width] duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between font-mono-tech text-[10px] tracking-[0.16em] text-[#E4E6EB]/45">
          <span>ZERO EXTERNAL ASSETS · 100% PROCEDURAL PBR &amp; DSP</span>
          <span>ACES FILMIC · HRTF · 10-THEME SYNTH</span>
        </div>
      </div>
    </div>
  );
};
