import React, { useMemo, useState } from 'react';
import type { EndingType, SectorId } from '../types/campaign';
import type { BountyContractConfig, BountyMutatorId } from '../types/boss';
import type { PlayerProfile, SaveDataV1 } from '../types/progression';
import { CAMPAIGN_SECTOR_ORDER, DATA_LOGS, SECTOR_MANIFESTS } from '../game/campaign/CampaignData';
import {
  BOUNTY_MUTATORS,
  BOUNTY_MUTATOR_ORDER,
  computeActiveMutatorModifiers,
  computeBountyRewardMultiplier,
  createBountyContractConfig,
} from '../game/endgame/BountyAndEndless';

export interface SectorDeployOptions {
  bountyConfig?: BountyContractConfig;
  endless?: boolean;
  endlessMutators?: BountyMutatorId[];
}

interface CampaignMapModalProps {
  open: boolean;
  saveData: SaveDataV1;
  profile: PlayerProfile;
  activeSectorId: SectorId;
  onDeploySector: (sectorId: SectorId, options?: SectorDeployOptions) => void;
  onOpenIntelArchive: () => void;
  onClose: () => void;
}

const ENDING_META: Array<{ id: EndingType; code: string; label: string; color: string }> = [
  { id: 'SHATTER', code: 'A', label: 'SHATTER PROTOCOL', color: 'text-cyan-300 border-cyan-400/60' },
  { id: 'OVERRIDE', code: 'B', label: 'SOVEREIGN OVERRIDE', color: 'text-amber-300 border-amber-400/60' },
  { id: 'BLACKOUT', code: 'C', label: 'BLACKOUT KILL-SWITCH', color: 'text-white border-white/70' },
];

export const CampaignMapModal: React.FC<CampaignMapModalProps> = ({
  open,
  saveData,
  profile,
  activeSectorId,
  onDeploySector,
  onOpenIntelArchive,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<SectorId>(activeSectorId === 0 ? 1 : activeSectorId);
  const [bountyModeEnabled, setBountyModeEnabled] = useState(false);
  const [selectedMutators, setSelectedMutators] = useState<BountyMutatorId[]>([]);

  const unlockedSet = useMemo(() => {
    if (saveData.sandboxOverride) {
      return new Set<number>([0, 1, 2, 3, 4, 5, 6]);
    }
    return new Set<number>([0, 1, ...saveData.unlockedSectors]);
  }, [saveData.sandboxOverride, saveData.unlockedSectors]);

  if (!open) return null;

  const selectedManifest = SECTOR_MANIFESTS[selectedId];
  const isSelectedUnlocked = unlockedSet.has(selectedId);
  const isSelectedCompleted = saveData.completedSectors.includes(selectedId);
  const canUseBountyContract = selectedId > 0 && (isSelectedCompleted || saveData.sandboxOverride);
  const bountyArmed = canUseBountyContract && bountyModeEnabled;
  const bountyMultiplier = computeBountyRewardMultiplier(bountyArmed, selectedMutators);
  const endlessMultiplier = computeActiveMutatorModifiers(selectedMutators, false).rewardMultiplier;
  const isUnderleveled =
    selectedId > 0 && profile.level < selectedManifest.recommendedLevelMin;
  const selectedLogCollected =
    selectedManifest.logId !== null &&
    saveData.discoveredLogs.includes(selectedManifest.logId);

  const toggleMutator = (id: BountyMutatorId) => {
    setSelectedMutators((prev) => {
      if (prev.includes(id)) {
        return prev.filter((m) => m !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const allSectorsList: SectorId[] = [0, ...CAMPAIGN_SECTOR_ORDER];
  const logsCount = saveData.discoveredLogs.length;

  return (
    <div
      data-testid="campaign-map-modal"
      data-ui-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04060b]/94 p-4 sm:p-6"
    >
      <div className="w-full max-w-[1180px] max-h-[92vh] flex flex-col border border-white/20 bg-[#080b12] text-white shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 px-6 py-4 bg-[#0b0f18]">
          <div>
            <div className="flex items-center gap-3">
              <span className="inline-block w-2 h-2 bg-cyan-400" />
              <span className="text-[10px] font-mono tracking-[0.28em] text-cyan-300 uppercase">
                MONOLITH SUBTERRANEAN DEPLOYMENT MATRIX // 0M TO -1,600M
              </span>
              {saveData.sandboxOverride && (
                <span className="border border-amber-400/60 bg-amber-500/15 px-2 py-0.5 text-[10px] font-mono tracking-[0.18em] text-amber-300 uppercase">
                  SANDBOX OVERRIDE // ALL 6 SECTORS UNLOCKED
                </span>
              )}
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-[0.16em] uppercase">
              PROTOCOL 09 // STORY CAMPAIGN MAP
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="border border-white/15 bg-black/50 px-3 py-1.5 text-right font-mono">
              <div className="text-[9px] tracking-[0.2em] text-white/50">OPERATIVE LV</div>
              <div className="text-sm font-bold text-cyan-300">LV {String(profile.level).padStart(2, '0')}</div>
            </div>
            <button
              type="button"
              onClick={onOpenIntelArchive}
              className="border border-amber-400/45 bg-amber-500/10 px-3.5 py-2 text-[11px] font-mono tracking-[0.18em] text-amber-200 uppercase hover:bg-amber-400/20 cursor-pointer"
            >
              DATA CORES [{logsCount}/{DATA_LOGS.length}]
            </button>
            <button
              type="button"
              onClick={onClose}
              className="border border-white/25 bg-white/5 px-4 py-2 text-[11px] font-mono tracking-[0.2em] uppercase hover:bg-white hover:text-black cursor-pointer"
            >
              CLOSE [ESC]
            </button>
          </div>
        </div>

        {/* Body: Left Vertical Depth Cross-Section + Right Sector Tactical Dossier */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-hidden">
          {/* Left 7 Cols: Subterranean Monolith Vertical Cross-Section */}
          <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r border-white/15 p-5 bg-[#070a10] overflow-y-auto">
            <div className="flex items-center justify-between text-[10px] font-mono tracking-[0.22em] text-white/45 uppercase mb-3">
              <span>VERTICAL SHAFT ELEVATION</span>
              <span>SECTOR STATUS / DATA CORE</span>
            </div>

            <div className="relative pl-20 space-y-2">
              {/* Vertical Monolith Shaft Spine */}
              <div className="pointer-events-none absolute left-[62px] top-2 bottom-2 w-4 flex flex-col items-center">
                <div className="w-[2px] flex-1 bg-gradient-to-b from-white/50 via-cyan-400/50 to-amber-400/80" />
              </div>

              {allSectorsList.map((sid) => {
                const m = SECTOR_MANIFESTS[sid];
                const unlocked = unlockedSet.has(sid);
                const completed = saveData.completedSectors.includes(sid);
                const selected = selectedId === sid;
                const warnLow = sid > 0 && profile.level < m.recommendedLevelMin;
                const hasLog = m.logId !== null && saveData.discoveredLogs.includes(m.logId);

                return (
                  <button
                    key={sid}
                    type="button"
                    data-testid={`sector-card-${sid}`}
                    onClick={() => setSelectedId(sid)}
                    className={`relative w-full text-left border px-4 py-2.5 transition-colors cursor-pointer ${
                      selected
                        ? 'border-cyan-400 bg-cyan-500/12'
                        : unlocked
                          ? 'border-white/15 bg-[#0c1019] hover:border-white/40'
                          : 'border-white/10 bg-[#080a10] opacity-55 hover:opacity-80'
                    }`}
                  >
                    {/* Depth Marker cleanly to the left of the Spine */}
                    <span className="absolute -left-20 top-1/2 -translate-y-1/2 w-[54px] text-right font-mono text-[10px] tabular-nums text-white/65">
                      {m.depthMeters === 0 ? '0M' : `${m.depthMeters}M`}
                    </span>
                    <span
                      style={{
                        backgroundColor: selected ? '#00f0ff' : completed ? '#f5b82e' : unlocked ? m.accentHex : '#3a4252',
                      }}
                      className="absolute -left-[15px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 border border-black"
                    />

                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            style={{ color: unlocked ? m.accentHex : '#707b8f' }}
                            className="text-[10px] font-mono font-bold tracking-[0.22em] uppercase"
                          >
                            {m.code}
                          </span>
                          <span className="text-xs font-bold tracking-[0.12em] uppercase truncate">
                            {m.name}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] font-mono text-white/55">
                          <span>{m.biomeTag}</span>
                          <span>//</span>
                          <span className={warnLow ? 'text-rose-400 font-bold' : 'text-white/70'}>
                            {sid === 0
                              ? 'SANDBOX & CONTRACTS'
                              : `REC LV ${m.recommendedLevelMin}-${m.recommendedLevelMax}`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
                        {sid === 4 && saveData.sector04Choice !== 'NONE' && (
                          <span
                            className={`border px-1.5 py-0.5 uppercase tracking-[0.12em] ${
                              saveData.sector04Choice === 'DRAIN_CORE'
                                ? 'border-amber-400/60 text-amber-300 bg-amber-500/10'
                                : 'border-cyan-400/60 text-cyan-300 bg-cyan-500/10'
                            }`}
                          >
                            {saveData.sector04Choice === 'DRAIN_CORE' ? 'DRAINED' : 'SAVED'}
                          </span>
                        )}
                        {m.logId && (
                          <span
                            className={`border px-1.5 py-0.5 ${
                              hasLog
                                ? 'border-amber-400/70 text-amber-300 bg-amber-500/10'
                                : 'border-white/15 text-white/35'
                            }`}
                            title={hasLog ? `${m.logId} Decrypted` : `${m.logId} Undiscovered`}
                          >
                            {hasLog ? '■ LOG' : '□ LOG'}
                          </span>
                        )}
                        {completed ? (
                          <span className="border border-emerald-400/60 bg-emerald-500/15 px-2 py-0.5 text-emerald-300 uppercase tracking-[0.15em]">
                            CLEARED
                          </span>
                        ) : unlocked ? (
                          <span className="border border-white/25 px-2 py-0.5 text-white/75 uppercase tracking-[0.15em]">
                            READY
                          </span>
                        ) : (
                          <span className="border border-white/10 px-2 py-0.5 text-white/35 uppercase tracking-[0.15em]">
                            LOCKED
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Selected Sector Briefing & Deployment */}
          <div className="lg:col-span-5 p-5 flex flex-col min-h-0 overflow-hidden bg-[#0a0e16]">
            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                <div>
                  <div
                    style={{ color: selectedManifest.accentHex }}
                    className="text-[11px] font-mono font-bold tracking-[0.24em] uppercase"
                  >
                    {selectedManifest.code} // DEPTH {selectedManifest.depthMeters}M
                  </div>
                  <h3 className="mt-0.5 text-xl font-bold tracking-[0.12em] uppercase">
                    {selectedManifest.name}
                  </h3>
                  <div className="text-[11px] font-mono text-white/55 tracking-[0.14em] uppercase mt-0.5">
                    {selectedManifest.subtitle}
                  </div>
                </div>
                {isSelectedCompleted && (
                  <span className="border border-emerald-400/60 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-mono tracking-[0.18em] text-emerald-300 uppercase">
                    COMPLETED
                  </span>
                )}
              </div>

              <p className="mt-3 text-xs leading-relaxed font-mono text-white/80">
                {selectedManifest.briefing}
              </p>

              {/* Level Recommendation & Warning */}
              {selectedId > 0 && (
                <div
                  className={`mt-3 border p-2.5 font-mono text-[11px] ${
                    isUnderleveled
                      ? 'border-rose-500/70 bg-rose-500/12 text-rose-200'
                      : 'border-white/15 bg-black/40 text-white/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="uppercase tracking-[0.16em]">
                      RECOMMENDED LEVEL: LV {selectedManifest.recommendedLevelMin} - {selectedManifest.recommendedLevelMax}
                    </span>
                    <span className={isUnderleveled ? 'text-rose-400 font-bold' : 'text-cyan-300'}>
                      YOUR LV {profile.level}
                    </span>
                  </div>
                  {isUnderleveled && (
                    <div className="mt-1 text-[10px] text-rose-300/90">
                      WARNING: HOSTILE ARMOR SCALING EXCEEDS OPERATIVE GRADE. UPGRADE WEAPONS OR RUN CONTRACTS IN SECTOR 00.
                    </div>
                  )}
                </div>
              )}

              {/* Tactical Breakdown: Zones, Rewards, Data Core & Phase 6 Bounty Contracts */}
              {selectedId > 0 ? (
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 font-mono text-center">
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-[9px] text-white/45 tracking-[0.16em]">ZONES</div>
                      <div className="text-sm font-bold text-white">{selectedManifest.zones.length}</div>
                    </div>
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-[9px] text-white/45 tracking-[0.16em]">SHARD BOUNTY</div>
                      <div className="text-sm font-bold text-cyan-300">
                        +{Math.round(selectedManifest.completionRewardShards * (bountyArmed ? bountyMultiplier : 1))}
                      </div>
                    </div>
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-[9px] text-white/45 tracking-[0.16em]">PRISM CORES</div>
                      <div className="text-sm font-bold text-amber-300">
                        +{selectedManifest.completionRewardCores + (bountyArmed ? 1 : 0)}
                      </div>
                    </div>
                  </div>

                  {/* Phase 6: Sector Bounty Contract Mode + Tactical Mutators */}
                  {canUseBountyContract && (
                    <div
                      data-testid="bounty-contract-panel"
                      className={`border p-3 font-mono space-y-2.5 ${
                        bountyArmed
                          ? 'border-amber-400/75 bg-amber-500/10'
                          : 'border-white/15 bg-black/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-bold tracking-[0.18em] text-amber-300 uppercase">
                            SECTOR BOUNTY CONTRACT
                          </div>
                          <div className="text-[9px] text-white/55 tracking-[0.12em]">
                            STACK UP TO 3 MUTATORS · GUARANTEED +1 BONUS PRISM CORE
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid="bounty-mode-toggle"
                          onClick={() => setBountyModeEnabled((prev) => !prev)}
                          className={`px-2.5 py-1 text-[10px] font-bold tracking-[0.16em] uppercase border cursor-pointer ${
                            bountyArmed
                              ? 'border-amber-400 bg-amber-400 text-black'
                              : 'border-white/25 bg-white/5 text-white/75 hover:border-amber-400/70'
                          }`}
                        >
                          {bountyArmed ? `ARMED // ${bountyMultiplier.toFixed(2)}X` : 'ENABLE BOUNTY'}
                        </button>
                      </div>

                      {bountyArmed && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {BOUNTY_MUTATOR_ORDER.map((mId) => {
                            const m = BOUNTY_MUTATORS[mId];
                            const active = selectedMutators.includes(mId);
                            return (
                              <button
                                key={mId}
                                type="button"
                                data-testid={`mutator-toggle-${mId}`}
                                onClick={() => toggleMutator(mId)}
                                className={`text-left border px-2 py-1.5 transition-colors cursor-pointer ${
                                  active
                                    ? 'border-amber-400 bg-amber-400/20 text-white'
                                    : 'border-white/15 bg-black/50 text-white/65 hover:border-white/35'
                                }`}
                              >
                                <div className="flex items-center justify-between text-[9px] font-bold tracking-[0.14em]">
                                  <span>{m.name}</span>
                                  <span className="text-amber-300">+{m.multiplierBonus.toFixed(2)}X</span>
                                </div>
                                <div className="text-[8px] text-white/55 mt-0.5 leading-tight">
                                  {m.summary}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {selectedManifest.logId && (
                    <div className="border border-white/15 bg-black/40 px-3 py-2 font-mono text-[11px] flex items-center justify-between">
                      <span className="text-white/60 uppercase tracking-[0.14em]">
                        ENCRYPTED DATA CORE ({selectedManifest.logId})
                      </span>
                      <span className={selectedLogCollected ? 'text-amber-300 font-bold' : 'text-white/45'}>
                        {selectedLogCollected ? 'DECRYPTED' : 'UNDISCOVERED'}
                      </span>
                    </div>
                  )}

                  {selectedId === 4 && (
                    <div className="border border-white/15 bg-black/40 px-3 py-2 font-mono text-[11px] flex items-center justify-between">
                      <span className="text-white/60 uppercase tracking-[0.14em]">
                        NEURAL MATRIX DECISION
                      </span>
                      <span
                        className={
                          saveData.sector04Choice === 'DRAIN_CORE'
                            ? 'text-amber-300 font-bold'
                            : saveData.sector04Choice === 'SAVE_MATRIX'
                              ? 'text-cyan-300 font-bold'
                              : 'text-white/45'
                        }
                      >
                        {saveData.sector04Choice === 'DRAIN_CORE'
                          ? 'CORE DRAINED (+15% DMG / -10% SHD)'
                          : saveData.sector04Choice === 'SAVE_MATRIX'
                            ? 'MATRIX PRESERVED'
                            : 'PENDING'}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                /* Sector 00: Endless Proving Grounds & Apex Milestones */
                <div
                  data-testid="endless-protocol-panel"
                  className="mt-4 space-y-3 font-mono"
                >
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="border border-cyan-400/35 bg-black/45 p-2.5">
                      <div className="text-[9px] text-white/50 tracking-[0.16em]">ENDLESS BEST WAVE</div>
                      <div className="text-lg font-bold text-cyan-300">
                        W-{String(saveData.endlessBestWave).padStart(2, '0')}
                      </div>
                    </div>
                    <div className="border border-amber-400/35 bg-black/45 p-2.5">
                      <div className="text-[9px] text-white/50 tracking-[0.16em]">ENDLESS HIGH SCORE</div>
                      <div className="text-lg font-bold text-amber-300">
                        {saveData.endlessHighScore.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="border border-white/15 bg-black/45 p-3 space-y-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-amber-300 font-bold tracking-[0.16em]">
                        ENDLESS MUTATORS ({selectedMutators.length}/3)
                      </span>
                      <span className="text-cyan-300 font-bold">
                        {endlessMultiplier.toFixed(2)}X REWARD
                      </span>
                    </div>
                    <div className="text-[9px] text-white/55 tracking-[0.1em]">
                      APEX BOSS MILESTONES: W05 WARDEN-ALPHA · W10 MIRROR-TWIN · W15+ DUAL APEX
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {BOUNTY_MUTATOR_ORDER.map((mId) => {
                        const m = BOUNTY_MUTATORS[mId];
                        const active = selectedMutators.includes(mId);
                        return (
                          <button
                            key={mId}
                            type="button"
                            data-testid={`endless-mutator-${mId}`}
                            onClick={() => toggleMutator(mId)}
                            className={`text-left border px-2 py-1.5 transition-colors cursor-pointer ${
                              active
                                ? 'border-cyan-400 bg-cyan-400/18 text-white'
                                : 'border-white/15 bg-black/50 text-white/65 hover:border-white/35'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[9px] font-bold tracking-[0.14em]">
                              <span>{m.name}</span>
                              <span className="text-cyan-300">+{m.multiplierBonus.toFixed(2)}X</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom: Endings Tracker + Deploy Action */}
            <div className="shrink-0 mt-3 pt-3 border-t border-white/15 space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-[10px] font-mono tracking-[0.2em] text-white/50 uppercase mb-2">
                  <span>CORE ZERO ENDINGS ARCHIVE</span>
                  <span>{saveData.unlockedEndings.length} / 3 UNLOCKED</span>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono">
                  {ENDING_META.map((end) => {
                    const earned = saveData.unlockedEndings.includes(end.id);
                    return (
                      <div
                        key={end.id}
                        className={`border px-2 py-1.5 text-center ${
                          earned ? `${end.color} bg-white/5` : 'border-white/10 text-white/25'
                        }`}
                      >
                        <div className="text-[11px] font-bold tracking-[0.2em]">[{end.code}]</div>
                        <div className="text-[8px] tracking-[0.12em] truncate">{end.label}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {selectedId === 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="deploy-selected-sector-btn"
                    onClick={() => onDeploySector(0)}
                    className="py-3 text-[11px] font-mono font-bold tracking-[0.16em] uppercase bg-white/12 text-white border border-white/25 hover:bg-white hover:text-black cursor-pointer"
                  >
                    SANDBOX ATRIUM
                  </button>
                  <button
                    type="button"
                    data-testid="deploy-endless-btn"
                    onClick={() =>
                      onDeploySector(0, {
                        endless: true,
                        endlessMutators: selectedMutators,
                      })
                    }
                    className="py-3 text-[11px] font-mono font-bold tracking-[0.16em] uppercase bg-amber-400 text-black hover:bg-white cursor-pointer"
                  >
                    LAUNCH ENDLESS ({endlessMultiplier.toFixed(2)}X)
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="deploy-selected-sector-btn"
                  disabled={!isSelectedUnlocked}
                  onClick={() =>
                    onDeploySector(
                      selectedId,
                      bountyArmed
                        ? {
                            bountyConfig: createBountyContractConfig(
                              selectedId,
                              true,
                              selectedMutators
                            ),
                          }
                        : undefined
                    )
                  }
                  className={`w-full py-3.5 text-xs font-mono font-bold tracking-[0.22em] uppercase transition-colors ${
                    isSelectedUnlocked
                      ? bountyArmed
                        ? 'bg-amber-400 text-black hover:bg-white cursor-pointer'
                        : 'bg-cyan-400 text-black hover:bg-white cursor-pointer'
                      : 'bg-white/10 text-white/30 cursor-not-allowed'
                  }`}
                >
                  {isSelectedUnlocked
                    ? bountyArmed
                      ? `DEPLOY BOUNTY (${bountyMultiplier.toFixed(2)}X) // ${selectedManifest.code}`
                      : `DEPLOY // ${selectedManifest.code}: ${selectedManifest.name}`
                    : `LOCKED // CLEAR SECTOR 0${Math.max(1, selectedId - 1)} FIRST`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
