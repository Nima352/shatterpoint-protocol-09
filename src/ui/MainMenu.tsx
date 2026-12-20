import React from 'react';
import type { QualityPreset } from '../types/game';
import type { EndingType, SectorId } from '../types/campaign';
import type { PlayerProfile, SaveDataV1 } from '../types/progression';
import type { DioramaMood } from '../game/MenuDiorama';
import { formatInputCode, type KeybindMap } from '../game/InputManager';
import { DATA_LOGS, SECTOR_MANIFESTS } from '../game/campaign/CampaignData';

interface MainMenuProps {
  onContinueCampaign: () => void;
  onOpenCampaignMap: () => void;
  onEnterArena: () => void;
  onOpenTerminal: () => void;
  onOpenSettings: () => void;
  onOpenArchitecture: () => void;
  onCycleDioramaMood: () => void;
  dioramaMood: DioramaMood;
  qualityPreset: QualityPreset;
  keybinds: KeybindMap;
  saveData: SaveDataV1;
  profile: PlayerProfile;
}

const ENDING_CODES: Array<{ id: EndingType; code: string; label: string }> = [
  { id: 'SHATTER', code: 'A', label: 'SHATTER' },
  { id: 'OVERRIDE', code: 'B', label: 'OVERRIDE' },
  { id: 'BLACKOUT', code: 'C', label: 'BLACKOUT' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  onContinueCampaign,
  onOpenCampaignMap,
  onEnterArena,
  onOpenTerminal,
  onOpenSettings,
  onOpenArchitecture,
  onCycleDioramaMood,
  dioramaMood,
  qualityPreset,
  keybinds,
  saveData,
  profile,
}) => {
  const unlockedCampaign = saveData.sandboxOverride
    ? [1, 2, 3, 4, 5, 6]
    : saveData.unlockedSectors.filter((id) => id >= 1 && id <= 6);
  const nextUnfinished = [1, 2, 3, 4, 5, 6].find(
    (id) => unlockedCampaign.includes(id) && !saveData.completedSectors.includes(id)
  );
  const targetSectorId = (nextUnfinished ??
    (unlockedCampaign.length > 0 ? Math.max(...unlockedCampaign) : 1)) as SectorId;
  const targetManifest = SECTOR_MANIFESTS[targetSectorId];
  const hasCampaignProgress = saveData.completedSectors.length > 0;
  const hasProtocolZero = saveData.unlockedEndings.includes('BLACKOUT');
  const hasSovereign = saveData.unlockedEndings.includes('OVERRIDE');

  const kChrono = formatInputCode(keybinds.CHRONO_FOCUS);
  const kInteract = formatInputCode(keybinds.INTERACT);
  const kTerminal = formatInputCode(keybinds.TACTICAL_TERMINAL);
  const kProfiler = formatInputCode(keybinds.TOGGLE_PROFILER);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-7 md:p-11">
      {/* Subtle architectural left scrim so typography stays crisp over the live 3D Title Diorama */}
      <div
        className="fixed inset-y-0 left-0 w-full md:w-[560px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(7,8,12,0.92) 0%, rgba(7,8,12,0.74) 68%, rgba(7,8,12,0) 100%)',
        }}
      />

      {/* Top Architectural Header Line + Minimalist [CYCLE SCENE] Diorama Trigger */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-3.5">
        <div className="flex items-center gap-3">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <polygon
              points="12,1 22,12 12,23 2,12"
              stroke={hasSovereign ? '#FFB800' : '#FF1E42'}
              strokeWidth="1.5"
              fill={hasSovereign ? 'rgba(255,184,0,0.16)' : 'rgba(255,30,66,0.14)'}
            />
            <polygon points="12,5 17,12 12,19 7,12" fill="#E4E6EB" />
            <line x1="2" y1="12" x2="22" y2="12" stroke="#07080C" strokeWidth="1.5" />
          </svg>
          <span className="font-mono-tech text-xs tracking-[0.22em] text-[#E4E6EB]/85">
            MONOLITH FACILITY · SECTORS 00-06 (-1,600M)
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            data-testid="btn-cycle-diorama"
            onClick={onCycleDioramaMood}
            className="flex items-center gap-2 px-3 py-1.5 bg-[#0c0f17]/90 hover:bg-[#161c2a] border border-white/20 hover:border-[#00F0FF] font-mono-tech text-[10px] tracking-[0.16em] text-[#E4E6EB] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="text-[#00F0FF]">[CYCLE SCENE]</span>
            <span className="text-[#E4E6EB]/80">{dioramaMood.code}</span>
          </button>
        </div>
      </div>

      {/* Left-Third Flagship Title Lockup & Command Stack */}
      <main className="relative z-10 max-w-lg my-auto pointer-events-auto">
        <div className="mb-6">
          <div className="flex flex-wrap items-center gap-2.5 mb-2.5">
            <span className="inline-block w-8 h-[2px] bg-[#FF1E42]" aria-hidden="true" />
            <span className="font-mono-tech text-xs tracking-[0.24em] text-[#FF1E42]">
              PROTOCOL 09
            </span>
            {hasProtocolZero && (
              <span className="border border-white/75 bg-white/15 px-2 py-0.5 font-mono-tech text-[10px] tracking-[0.18em] text-white">
                PROTOCOL ZERO
              </span>
            )}
            {hasSovereign && (
              <span className="border border-[#FFB800]/75 bg-[#FFB800]/15 px-2 py-0.5 font-mono-tech text-[10px] tracking-[0.18em] text-[#FFB800]">
                NG+ SOVEREIGN
              </span>
            )}
          </div>

          <h1 className="font-display font-bold text-5xl md:text-6xl tracking-[0.04em] leading-[0.95] text-[#E4E6EB] hud-text-shadow">
            SHATTERPOINT
          </h1>

          <p className="mt-3 text-sm text-[#E4E6EB]/75 leading-relaxed max-w-md">
            Kinetic tactical descent across six procedural sectors, three multi-phase bosses, live
            3D weapon forging, and adaptive Web Audio synthesis.
          </p>
        </div>

        {/* Flagship Command Stack */}
        <div className="flex flex-col gap-2 w-full max-w-[430px]">
          <button
            type="button"
            data-start="true"
            data-testid="btn-start-campaign"
            onClick={onContinueCampaign}
            className="group relative flex items-center justify-between gap-3 px-5 py-3.5 bg-[#FF1E42] hover:bg-[#ff3656] active:bg-[#d91636] text-[#07080C] font-display font-bold text-sm tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="flex flex-col items-start leading-tight">
              <span>{hasCampaignProgress ? 'CONTINUE STORY CAMPAIGN' : 'INITIATE STORY CAMPAIGN'}</span>
              <span className="font-mono-tech text-[10px] font-bold tracking-[0.14em] opacity-80 mt-0.5">
                {targetManifest.code} // {targetManifest.name} ({targetManifest.depthMeters}M)
              </span>
            </span>
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
              className="transition-transform group-hover:translate-x-1 shrink-0"
            >
              <path d="M2 9H15M10 4L15 9L10 14" stroke="#07080C" strokeWidth="2" />
            </svg>
          </button>

          <button
            type="button"
            data-testid="btn-open-campaign-map"
            onClick={onOpenCampaignMap}
            className="flex items-center justify-between gap-3 px-5 py-3 bg-[#0d1018]/92 hover:bg-[#171c29] border border-[#00F0FF]/65 hover:border-[#00F0FF] text-[#E4E6EB] font-display font-semibold text-xs tracking-[0.14em] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>MONOLITH DEPLOYMENT MAP</span>
            <span className="font-mono-tech text-[11px] tracking-[0.1em] text-[#00F0FF] shrink-0 tabular-nums">
              {saveData.completedSectors.length}/6 SECTORS
            </span>
          </button>

          <button
            type="button"
            data-testid="btn-enter-atrium"
            onClick={onEnterArena}
            className="flex items-center justify-between gap-3 px-5 py-2.5 bg-[#0d1018]/90 hover:bg-[#171c29] border border-white/20 hover:border-[#FFB800] text-[#E4E6EB]/95 font-display font-semibold text-xs tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>PROVING ATRIUM // ENDLESS</span>
            <span className="font-mono-tech text-[10px] tracking-[0.1em] text-[#FFB800] shrink-0">
              SANDBOX / BOUNTIES
            </span>
          </button>

          <button
            type="button"
            data-testid="btn-open-terminal-menu"
            onClick={onOpenTerminal}
            className="flex items-center justify-between gap-3 px-5 py-2.5 bg-[#0d1018]/90 hover:bg-[#171c29] border border-white/20 hover:border-[#00F0FF] text-[#E4E6EB]/95 font-display font-semibold text-xs tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>TACTICAL TERMINAL</span>
            <span className="font-mono-tech text-[10px] tracking-[0.1em] text-[#00F0FF] shrink-0">
              FORGE · SKILLS · INTEL
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              data-testid="btn-open-settings"
              onClick={onOpenSettings}
              className="flex items-center justify-between px-4 py-2.5 bg-[#0d1018]/90 hover:bg-[#171c29] border border-white/20 hover:border-[#00F0FF] text-[#E4E6EB] font-mono-tech text-[10px] tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>SETTINGS &amp; KEYS</span>
              <span className="text-[#00F0FF]">{qualityPreset.split('_')[0]}</span>
            </button>

            <button
              type="button"
              data-testid="btn-open-architecture"
              onClick={onOpenArchitecture}
              className="flex items-center justify-between px-4 py-2.5 bg-[#0d1018]/90 hover:bg-[#171c29] border border-white/20 hover:border-[#FFB800] text-[#E4E6EB]/90 font-mono-tech text-[10px] tracking-[0.12em] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>ARCHITECTURE</span>
              <span className="text-[#FFB800]">SPECS</span>
            </button>
          </div>
        </div>
      </main>

      {/* Bottom Swiss-Brutalist Status & Keybind Strip */}
      <footer className="relative z-10 -mx-6 -mb-5 md:-mx-10 md:-mb-8 px-6 pb-5 pt-7 md:px-10 md:pb-7 bg-gradient-to-t from-[#07080C]/95 via-[#07080C]/75 to-transparent">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3 font-mono-tech text-[11px] tracking-[0.08em] text-[#E4E6EB]/85 tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span>OPERATIVE LV {String(profile.level).padStart(2, '0')}</span>
            <span aria-hidden="true" className="text-white/25">|</span>
            <div className="flex items-center gap-1" aria-label="Unlocked Endings">
              <span className="text-[#E4E6EB]/65 mr-1">ENDINGS</span>
              {ENDING_CODES.map((end) => {
                const unlocked = saveData.unlockedEndings.includes(end.id);
                return (
                  <span
                    key={end.id}
                    title={unlocked ? `Ending ${end.code}: ${end.label}` : `Ending ${end.code}: Locked`}
                    className={`px-1.5 py-0.5 text-[10px] border ${
                      unlocked
                        ? end.id === 'OVERRIDE'
                          ? 'border-[#FFB800] text-[#FFB800] bg-[#FFB800]/15'
                          : end.id === 'BLACKOUT'
                            ? 'border-white text-white bg-white/15'
                            : 'border-[#00F0FF] text-[#00F0FF] bg-[#00F0FF]/15'
                        : 'border-white/20 text-white/35'
                    }`}
                  >
                    {end.code}
                  </span>
                );
              })}
            </div>
            <span aria-hidden="true" className="text-white/25">|</span>
            <span className="text-[#FFB800]">
              INTEL {saveData.discoveredLogs.length}/{DATA_LOGS.length}
            </span>
            <span aria-hidden="true" className="text-white/25">|</span>
            <span className="text-[#00F0FF]">
              ENDLESS BEST: WAVE {String(saveData.endlessBestWave).padStart(2, '0')}
            </span>
            <span aria-hidden="true" className="text-white/25">|</span>
            <span className="text-[#E4E6EB]">{qualityPreset}</span>
          </div>

          <span className="text-[10px] text-[#E4E6EB]/85 tracking-[0.1em]">
            [{kChrono}] CHRONO · [{kInteract}] INTERACT · [{kTerminal}] TERMINAL · [{kProfiler}] PROFILER
          </span>
        </div>
      </footer>
    </div>
  );
};
