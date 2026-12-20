import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { WeaponId } from '../types/game';
import type {
  AttachmentId,
  DerivedCombatStats,
  PlayerProfile,
  SaveDataV1,
  SkillBranch,
  SkillNodeDef,
  SkillNodeId,
} from '../types/progression';
import { WEAPON_CONFIGS, WEAPON_ORDER } from '../game/rules';
import {
  SKILL_BRANCH_META,
  SKILL_BRANCH_ORDER,
  SKILL_NODE_MAP,
  getSkillsByBranch,
} from '../game/rpg/SkillTreeData';
import {
  ATTACHMENTS,
  ATTACHMENT_SLOT_LABELS,
  ATTACHMENT_SLOT_ORDER,
  SLOT_ATTACHMENT_OPTIONS,
  WEAPON_UNLOCK_REQUIREMENTS,
  getWeaponUpgradeCost,
  toRomanMark,
} from '../game/rpg/WeaponForgeData';
import {
  MAX_OPERATIVE_LEVEL,
  canFabricateWeapon,
  canUnlockOrEquipAttachment,
  canUnlockSkill,
  canUpgradeWeapon,
  computeDerivedWeaponStats,
  getAvailableSkillPoints,
  getSpentSkillPoints,
  xpForNextLevel,
} from '../game/rpg/ProgressionSystem';
import { ForgePreviewRenderer } from '../game/ForgePreviewRenderer';
import { DATA_LOGS, hasAllDataCores } from '../game/campaign/CampaignData';

export type TerminalTabId = 'skills' | 'forge' | 'dossier' | 'intel';

interface TacticalTerminalModalProps {
  profile: PlayerProfile;
  saveData: SaveDataV1;
  derivedStats: DerivedCombatStats;
  initialTab?: TerminalTabId;
  activeWeaponId?: WeaponId;
  onClose: () => void;
  onUnlockSkill: (skillId: SkillNodeId) => { ok: boolean; reason?: string };
  onRespecSkills: () => void;
  onFabricateWeapon: (weaponId: WeaponId) => { ok: boolean; reason?: string };
  onUpgradeWeapon: (weaponId: WeaponId) => { ok: boolean; reason?: string };
  onUnlockOrEquipAttachment: (
    weaponId: WeaponId,
    attachmentId: AttachmentId
  ) => { ok: boolean; reason?: string };
  onExportJson: () => string;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onResetProfile: () => void;
}

function ShardDiamondIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden="true">
      <polygon points="8,1 14,8 8,15 2,8" stroke="#FFB800" strokeWidth="1.4" fill="#FFB800" fillOpacity="0.22" />
      <polygon points="8,4 11,8 8,12 5,8" fill="#FFB800" />
    </svg>
  );
}

function PrismCoreIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" aria-hidden="true">
      <polygon points="8,1 14.5,5.5 12.5,14 3.5,14 1.5,5.5" stroke="#00F0FF" strokeWidth="1.3" fill="#00F0FF" fillOpacity="0.16" />
      <polygon points="8,3.2 11.5,8 8,12.2 4.5,8" stroke="#FFB800" strokeWidth="1.1" fill="#00F0FF" fillOpacity="0.45" />
    </svg>
  );
}

function WeaponSilhouetteSvg({ weaponId, active }: { weaponId: WeaponId; active: boolean }) {
  const stroke = active ? '#E4E6EB' : '#6A758C';
  const accent = active ? '#00F0FF' : '#434C61';
  switch (weaponId) {
    case 'k9_spectre':
      return (
        <svg viewBox="0 0 64 20" className="w-12 h-4 shrink-0" fill="none" aria-hidden="true">
          <path d="M12 6 H48 V10 H36 L34 12 H24 L20 18 H14 L16 10 H12 Z" stroke={stroke} strokeWidth="1.4" />
          <line x1="22" y1="7.5" x2="42" y2="7.5" stroke={accent} strokeWidth="1.2" />
        </svg>
      );
    case 'vx47_carbine':
      return (
        <svg viewBox="0 0 64 20" className="w-12 h-4 shrink-0" fill="none" aria-hidden="true">
          <path d="M4 9 H14 L18 6 H48 V8 H60 V10 H48 V12 H37 L35 17 H30 L31 12 H22 L19 17 H14 L15 12 H4 Z" stroke={stroke} strokeWidth="1.3" />
          <line x1="22" y1="8.5" x2="44" y2="8.5" stroke={accent} strokeWidth="1.4" />
        </svg>
      );
    case 'm88_shardbreaker':
      return (
        <svg viewBox="0 0 64 20" className="w-12 h-4 shrink-0" fill="none" aria-hidden="true">
          <path d="M5 10 H15 L19 7 H56 V10 H44 V13 H28 L24 11 H17 L13 17 H7 L9 12 H5 Z" stroke={stroke} strokeWidth="1.4" />
          <rect x="30" y="10.5" width="14" height="2.4" fill={accent} />
        </svg>
      );
    case 'rail_lance':
      return (
        <svg viewBox="0 0 64 20" className="w-12 h-4 shrink-0" fill="none" aria-hidden="true">
          <path d="M3 10 H15 L19 7 H61 V8.8 H34 V10.8 H61 V12.5 H32 L26 14 H17 L14 17 H8 L10 12 H3 Z" stroke={stroke} strokeWidth="1.25" />
          <line x1="24" y1="9.8" x2="58" y2="9.8" stroke={accent} strokeWidth="1.6" />
        </svg>
      );
    case 'prism_launcher':
      return (
        <svg viewBox="0 0 64 20" className="w-12 h-4 shrink-0" fill="none" aria-hidden="true">
          <path d="M6 10 H16 L19 6 H48 V13 H35 V16 H25 V13 H16 L13 17 H8 Z" stroke={stroke} strokeWidth="1.4" />
          <rect x="26" y="7.5" width="12" height="5" stroke={accent} strokeWidth="1.2" />
          <rect x="48" y="7" width="8" height="5" stroke={stroke} strokeWidth="1.3" />
        </svg>
      );
  }
}

function getBranchAccent(branch: SkillBranch): {
  hex: string;
  text: string;
  border: string;
  bgActive: string;
} {
  if (branch === 'KINETIC') {
    return {
      hex: '#00F0FF',
      text: 'text-[#00F0FF]',
      border: 'border-[#00F0FF]',
      bgActive: 'bg-[#091821]',
    };
  }
  if (branch === 'BALLISTICS') {
    return {
      hex: '#FF1E42',
      text: 'text-[#FF1E42]',
      border: 'border-[#FF1E42]',
      bgActive: 'bg-[#1D0B12]',
    };
  }
  return {
    hex: '#FFB800',
    text: 'text-[#FFB800]',
    border: 'border-[#FFB800]',
    bgActive: 'bg-[#1C1609]',
  };
}

function nodeGridCoords(node: SkillNodeDef): { x: number; y: number } {
  // Normalized 0..100 SVG coordinates matching the 4-tier layout inside each branch panel
  const x = node.column === 0 ? 25 : node.column === 2 ? 75 : 50;
  const y =
    node.tier === 1 ? 12 : node.tier === 2 ? 37 : node.tier === 3 ? 63 : 88;
  return { x, y };
}

function buildOrthogonalPath(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const midY = (from.y + to.y) / 2;
  return `M ${from.x} ${from.y} L ${from.x} ${midY} L ${to.x} ${midY} L ${to.x} ${to.y}`;
}

export const TacticalTerminalModal: React.FC<TacticalTerminalModalProps> = ({
  profile,
  saveData,
  derivedStats,
  initialTab = 'skills',
  activeWeaponId = 'k9_spectre',
  onClose,
  onUnlockSkill,
  onRespecSkills,
  onFabricateWeapon,
  onUpgradeWeapon,
  onUnlockOrEquipAttachment,
  onExportJson,
  onImportJson,
  onResetProfile,
}) => {
  const [activeTab, setActiveTab] = useState<TerminalTabId>(initialTab);
  const [selectedSkillId, setSelectedSkillId] = useState<SkillNodeId>('K1');
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>(activeWeaponId);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    tone: 'cyan' | 'gold' | 'crimson';
  } | null>(null);

  // Dossier JSON & Intel Archive state
  const [jsonBuffer, setJsonBuffer] = useState<string>('');
  const [confirmResetStep, setConfirmResetStep] = useState<boolean>(false);
  const [selectedLogId, setSelectedLogId] = useState<(typeof DATA_LOGS)[number]['id']>('LOG_01');

  // 3D Forge Turntable refs
  const forgeMountRef = useRef<HTMLDivElement | null>(null);
  const forgeRendererRef = useRef<ForgePreviewRenderer | null>(null);
  const prevForgeWeaponRef = useRef<string>('');

  const availableSp = getAvailableSkillPoints(profile);
  const spentSp = getSpentSkillPoints(profile);
  const xpNeeded = xpForNextLevel(profile.level);
  const xpPct =
    profile.level >= MAX_OPERATIVE_LEVEL
      ? 100
      : xpNeeded > 0
        ? Math.min(100, Math.round((profile.xp / xpNeeded) * 100))
        : 0;

  // Mount & dispose the live 3D Weapon Forge turntable cleanly when tab 2 is active
  useEffect(() => {
    if (activeTab !== 'forge') {
      if (forgeRendererRef.current) {
        forgeRendererRef.current.dispose();
        forgeRendererRef.current = null;
      }
      return;
    }

    const mountEl = forgeMountRef.current;
    if (!mountEl) return;

    const renderer = new ForgePreviewRenderer(mountEl);
    forgeRendererRef.current = renderer;
    const wState = profile.weapons[selectedWeapon];
    renderer.setWeapon(selectedWeapon, wState, false);
    prevForgeWeaponRef.current = JSON.stringify({ id: selectedWeapon, wState });

    return () => {
      renderer.dispose();
      forgeRendererRef.current = null;
    };
    // Mount once per entering Forge tab; weapon/attachment updates handled by the sync effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Sync live 3D turntable whenever weapon selection, level, or equipped attachments change
  useEffect(() => {
    const renderer = forgeRendererRef.current;
    if (activeTab !== 'forge' || !renderer) return;
    const wState = profile.weapons[selectedWeapon];
    const sig = JSON.stringify({ id: selectedWeapon, wState });
    const changed = prevForgeWeaponRef.current !== '' && prevForgeWeaponRef.current !== sig;
    renderer.setWeapon(selectedWeapon, wState, changed);
    prevForgeWeaponRef.current = sig;
  }, [activeTab, selectedWeapon, profile.weapons]);

  const selectedSkill = SKILL_NODE_MAP[selectedSkillId];
  const selectedSkillCheck = canUnlockSkill(profile, selectedSkillId);
  const isSelectedSkillUnlocked = profile.unlockedSkills.includes(selectedSkillId);

  const selectedWeaponCfg = WEAPON_CONFIGS[selectedWeapon];
  const selectedWeaponState = profile.weapons[selectedWeapon];
  const selectedWeaponDerived = derivedStats.weapons[selectedWeapon];
  const nextLevelDerived = useMemo(() => {
    if (selectedWeaponState.level >= 10) return null;
    return computeDerivedWeaponStats(
      selectedWeapon,
      { ...selectedWeaponState, level: selectedWeaponState.level + 1 },
      new Set(profile.unlockedSkills)
    );
  }, [selectedWeapon, selectedWeaponState, profile.unlockedSkills]);

  const upgradeCost = getWeaponUpgradeCost(selectedWeaponState.level);
  const upgradeCheck = canUpgradeWeapon(profile, selectedWeapon);
  const fabricateReq = WEAPON_UNLOCK_REQUIREMENTS[selectedWeapon];
  const fabricateCheck = canFabricateWeapon(profile, selectedWeapon);

  const flashStatus = (text: string, tone: 'cyan' | 'gold' | 'crimson') => {
    setStatusMessage({ text, tone });
  };

  const handleUnlockSkill = (id: SkillNodeId) => {
    const res = onUnlockSkill(id);
    if (res.ok) {
      flashStatus(`MODULE ONLINE // ${SKILL_NODE_MAP[id].name}`, 'cyan');
    } else if (res.reason) {
      flashStatus(res.reason, 'crimson');
    }
  };

  const handleFabricate = () => {
    const res = onFabricateWeapon(selectedWeapon);
    if (res.ok) {
      flashStatus(`FABRICATED // ${selectedWeaponCfg.name}`, 'gold');
    } else if (res.reason) {
      flashStatus(res.reason, 'crimson');
    }
  };

  const handleUpgrade = () => {
    const res = onUpgradeWeapon(selectedWeapon);
    if (res.ok) {
      flashStatus(
        `${selectedWeaponCfg.name} UPGRADED TO ${toRomanMark(selectedWeaponState.level + 1)}`,
        'gold'
      );
    } else if (res.reason) {
      flashStatus(res.reason, 'crimson');
    }
  };

  const handleAttachmentClick = (attId: AttachmentId) => {
    const res = onUnlockOrEquipAttachment(selectedWeapon, attId);
    if (res.ok) {
      flashStatus(`MOUNTED // ${ATTACHMENTS[attId].name}`, 'cyan');
    } else if (res.reason) {
      flashStatus(res.reason, 'crimson');
    }
  };

  const handleExport = () => {
    const exported = onExportJson();
    setJsonBuffer(exported);
    try {
      navigator.clipboard?.writeText(exported).catch(() => {});
    } catch {
      // Clipboard may be unavailable in headless environments
    }
    flashStatus('SAVE JSON EXPORTED TO BUFFER & CLIPBOARD', 'cyan');
  };

  const handleImport = () => {
    if (!jsonBuffer.trim()) {
      flashStatus('PASTE VALID SAVE JSON BEFORE IMPORTING', 'crimson');
      return;
    }
    const res = onImportJson(jsonBuffer);
    if (res.ok) {
      flashStatus('OPERATIVE SAVE IMPORTED & APPLIED', 'gold');
    } else {
      flashStatus(`IMPORT REJECTED // ${res.error ?? 'INVALID PAYLOAD'}`, 'crimson');
    }
  };

  const formattedSavedAt = useMemo(() => {
    try {
      const d = new Date(saveData.savedAt);
      if (Number.isNaN(d.getTime())) return saveData.savedAt;
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return saveData.savedAt;
    }
  }, [saveData.savedAt]);

  const maxWeaponKills = Math.max(
    1,
    ...WEAPON_ORDER.map((id) => profile.telemetry.killsByWeapon[id] ?? 0)
  );

  return (
    <div
      data-ui-modal="true"
      data-testid="tactical-terminal-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Tactical Terminal"
      className="fixed inset-0 z-40 bg-[#07080C]/96 text-[#E4E6EB] flex flex-col font-mono select-none"
    >
      {/* Top Swiss-Brutalist Header Strip (Single crisp row at desktop widths) */}
      <header className="border-b border-[#222836] bg-[#0B0E15] px-4 py-2.5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="border-l-2 border-[#00F0FF] pl-2.5 shrink-0">
            <div className="text-[9px] tracking-[0.22em] text-[#8A94A8] uppercase">
              SHATTERPOINT // PROTOCOL 09
            </div>
            <div className="text-xs font-bold tracking-[0.14em] text-[#E4E6EB] flex items-center gap-2">
              <span>TACTICAL TERMINAL</span>
              {saveData.sandboxOverride && (
                <span className="px-1.5 py-0.5 text-[8px] tracking-[0.14em] bg-[#FFB800]/15 border border-[#FFB800] text-[#FFB800]">
                  SANDBOX
                </span>
              )}
            </div>
          </div>

          {/* Operative Level + XP + Currencies */}
          <div className="hidden xl:flex items-center gap-3.5 border-l border-[#222836] pl-3.5 text-xs tabular-nums shrink-0">
            <div>
              <div className="flex items-center justify-between gap-2 text-[9px] tracking-[0.14em]">
                <span className="text-[#FFB800] font-bold">
                  LV {String(profile.level).padStart(2, '0')}
                </span>
                <span className="text-[#7E889C]">
                  {profile.level >= MAX_OPERATIVE_LEVEL
                    ? 'MAX'
                    : `${profile.xp}/${xpNeeded}`}
                </span>
              </div>
              <div className="w-20 h-1 bg-[#181E2B] mt-1">
                <div className="h-full bg-[#FFB800]" style={{ width: `${xpPct}%` }} />
              </div>
            </div>

            <div className="border-l border-[#222836] pl-3">
              <div className="text-[8px] tracking-[0.16em] text-[#7E889C]">SKILL PTS</div>
              <div
                data-testid="terminal-sp-count"
                className={`text-xs font-bold ${availableSp > 0 ? 'text-[#00F0FF]' : 'text-[#E4E6EB]'}`}
              >
                {availableSp} SP
              </div>
            </div>

            <div className="border-l border-[#222836] pl-3">
              <div className="text-[8px] tracking-[0.16em] text-[#7E889C]">SHARDS</div>
              <div
                data-testid="terminal-shards-count"
                className="text-xs font-bold text-[#FFB800] flex items-center gap-1"
              >
                <ShardDiamondIcon className="w-3 h-3" />
                <span>{profile.resonanceShards.toLocaleString()}</span>
              </div>
            </div>

            <div className="border-l border-[#222836] pl-3">
              <div className="text-[8px] tracking-[0.16em] text-[#7E889C]">CORES</div>
              <div
                data-testid="terminal-cores-count"
                className="text-xs font-bold text-[#00F0FF] flex items-center gap-1"
              >
                <PrismCoreIcon className="w-3 h-3" />
                <span>{profile.prismCores}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs + Close */}
        <div className="flex items-center gap-2 shrink-0">
          <div role="tablist" aria-label="Terminal Sections" className="flex items-center border border-[#252C3D] bg-[#07090F]">
            {(
              [
                { id: 'skills', label: '[01] SKILL MATRIX' },
                { id: 'forge', label: '[02] WEAPON FORGE (3D)' },
                { id: 'dossier', label: '[03] OPERATIVE DOSSIER' },
                {
                  id: 'intel',
                  label: `[04] INTEL ARCHIVE (${saveData.discoveredLogs.length}/6)`,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`terminal-tab-${tab.id}`}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setStatusMessage(null);
                  }}
                  className={`px-3 py-1.5 text-[10px] font-bold tracking-[0.13em] transition-colors cursor-pointer border-r border-[#252C3D] last:border-r-0 whitespace-nowrap ${
                    active
                      ? 'bg-[#E4E6EB] text-[#07080C]'
                      : 'text-[#8B95AA] hover:text-[#E4E6EB] hover:bg-[#131824]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="terminal-close-btn"
            onClick={onClose}
            className="px-3 py-1.5 text-[10px] font-bold tracking-[0.14em] border border-[#FF1E42]/70 text-[#FF1E42] hover:bg-[#FF1E42] hover:text-[#07080C] transition-colors cursor-pointer whitespace-nowrap"
          >
            RETURN [TAB]
          </button>
        </div>
      </header>

      {/* Inline Status Strip */}
      {statusMessage && (
        <div
          className={`px-5 py-1.5 text-[11px] tracking-[0.18em] border-b flex items-center justify-between shrink-0 ${
            statusMessage.tone === 'cyan'
              ? 'bg-[#00F0FF]/10 border-[#00F0FF]/40 text-[#00F0FF]'
              : statusMessage.tone === 'gold'
                ? 'bg-[#FFB800]/10 border-[#FFB800]/40 text-[#FFB800]'
                : 'bg-[#FF1E42]/12 border-[#FF1E42]/50 text-[#FF1E42]'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-[10px] opacity-80 hover:opacity-100 cursor-pointer"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* ==================== TAB 1: NEURAL SKILL MATRIX ==================== */}
      {activeTab === 'skills' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#1E2433] overflow-y-auto">
            {SKILL_BRANCH_ORDER.map((branch) => {
              const meta = SKILL_BRANCH_META[branch];
              const accent = getBranchAccent(branch);
              const nodes = getSkillsByBranch(branch);
              const unlockedInBranch = nodes.filter((n) =>
                profile.unlockedSkills.includes(n.id)
              ).length;

              return (
                <section
                  key={branch}
                  className="flex flex-col p-4 bg-[#080A10] min-h-[460px]"
                >
                  <div className="flex items-start justify-between border-b border-[#1E2433] pb-2.5 mb-3">
                    <div>
                      <div className={`text-xs font-bold tracking-[0.22em] ${accent.text}`}>
                        {meta.title}
                      </div>
                      <div className="text-[10px] tracking-[0.12em] text-[#7D879B] mt-0.5">
                        {meta.subtitle}
                      </div>
                    </div>
                    <div className="text-[11px] font-bold tabular-nums text-[#9AA4B8]">
                      {unlockedInBranch} / {nodes.length}
                    </div>
                  </div>

                  {/* Node Graph Canvas with 90-degree Orthogonal SVG Traces */}
                  <div className="relative flex-1 min-h-[380px]">
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      {nodes.flatMap((node) => {
                        const to = nodeGridCoords(node);
                        const nodeActive = profile.unlockedSkills.includes(node.id);
                        return node.requires.map((reqId) => {
                          const reqNode = SKILL_NODE_MAP[reqId];
                          const from = nodeGridCoords(reqNode);
                          const reqActive = profile.unlockedSkills.includes(reqId);
                          const lit = nodeActive || reqActive;
                          return (
                            <path
                              key={`${reqId}->${node.id}`}
                              d={buildOrthogonalPath(from, to)}
                              fill="none"
                              stroke={nodeActive ? accent.hex : lit ? `${accent.hex}77` : '#232B3D'}
                              strokeWidth={nodeActive ? '1.15' : '0.75'}
                              vectorEffect="non-scaling-stroke"
                            />
                          );
                        });
                      })}
                    </svg>

                    {nodes.map((node) => {
                      const pos = nodeGridCoords(node);
                      const isUnlocked = profile.unlockedSkills.includes(node.id);
                      const check = canUnlockSkill(profile, node.id);
                      const isSelected = selectedSkillId === node.id;

                      return (
                        <button
                          key={node.id}
                          type="button"
                          data-testid={`skill-node-${node.id}`}
                          aria-label={`${node.id} ${node.name} ${isUnlocked ? 'Unlocked' : check.ok ? 'Available' : 'Locked'}`}
                          onClick={() => setSelectedSkillId(node.id)}
                          onDoubleClick={() => handleUnlockSkill(node.id)}
                          style={{
                            left: `${pos.x}%`,
                            top: `${pos.y}%`,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className={`absolute w-[46%] min-w-[144px] max-w-[216px] text-left px-2.5 py-2 border transition-all cursor-pointer ${
                            isUnlocked
                              ? `${accent.border} ${accent.bgActive} text-[#E4E6EB]`
                              : check.ok
                                ? 'border-[#505B73] bg-[#101520] text-[#E4E6EB] hover:border-[#E4E6EB]'
                                : 'border-[#1E2433] bg-[#0B0E15] text-[#6E788E] hover:border-[#384259]'
                          } ${isSelected ? 'ring-1 ring-[#E4E6EB] ring-offset-1 ring-offset-[#07080C]' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[9px] tracking-[0.14em]">
                            <span className={isUnlocked ? accent.text : 'text-[#848EA3]'}>
                              {node.id} {node.isCapstone ? '// CAPSTONE' : ''}
                            </span>
                            <span
                              className={`font-bold tabular-nums ${
                                isUnlocked
                                  ? accent.text
                                  : check.ok
                                    ? 'text-[#E4E6EB]'
                                    : 'text-[#5A647A]'
                              }`}
                            >
                              {isUnlocked
                                ? 'ACTIVE'
                                : node.prismCoreCost > 0
                                  ? `${node.spCost}SP+${node.prismCoreCost}C`
                                  : `${node.spCost} SP`}
                            </span>
                          </div>
                          <div className="text-[10.5px] font-bold tracking-[0.04em] truncate mt-0.5">
                            {node.name}
                          </div>
                          <div className="text-[9px] tracking-[0.06em] text-[#8E98AD] truncate mt-0.5">
                            {node.shortTag}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Bottom Module Inspector & Respec Bar */}
          <footer className="border-t border-[#222836] bg-[#0B0E15] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
            <div className="flex-1 min-w-[280px]">
              <div className="flex items-center gap-2.5 text-[10px] tracking-[0.2em]">
                <span className={getBranchAccent(selectedSkill.branch).text}>
                  {selectedSkill.branch} // {selectedSkill.id}
                </span>
                <span className="text-[#5F697F]">|</span>
                <span className="text-[#E4E6EB] font-bold">{selectedSkill.name}</span>
                {selectedSkill.requires.length > 0 && (
                  <span className="text-[#7E889C]">
                    REQ: {selectedSkill.requires.join(' + ')}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#B7C0D1] mt-1 leading-relaxed">
                {selectedSkill.description}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right text-[10px] tracking-[0.14em] tabular-nums pr-2 border-r border-[#222836]">
                <div className="text-[#7E889C]">ACTIVATION COST</div>
                <div className="text-xs font-bold text-[#E4E6EB] flex items-center justify-end gap-2 mt-0.5">
                  <span>{selectedSkill.spCost} SP</span>
                  {selectedSkill.prismCoreCost > 0 && (
                    <span className="text-[#00F0FF] flex items-center gap-1">
                      <PrismCoreIcon className="w-3 h-3" />
                      {selectedSkill.prismCoreCost} CORE
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                data-testid="btn-unlock-skill"
                disabled={isSelectedSkillUnlocked || !selectedSkillCheck.ok}
                onClick={() => handleUnlockSkill(selectedSkillId)}
                className={`px-4 py-2.5 text-xs font-bold tracking-[0.18em] border transition-colors ${
                  isSelectedSkillUnlocked
                    ? 'border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF] cursor-default'
                    : selectedSkillCheck.ok
                      ? 'border-[#E4E6EB] bg-[#E4E6EB] text-[#07080C] hover:bg-[#00F0FF] hover:border-[#00F0FF] cursor-pointer'
                      : 'border-[#262E40] bg-[#10141F] text-[#667085] cursor-not-allowed'
                }`}
              >
                {isSelectedSkillUnlocked
                  ? 'MODULE ACTIVE'
                  : selectedSkillCheck.ok
                    ? 'UNLOCK MODULE'
                    : selectedSkillCheck.reason ?? 'LOCKED'}
              </button>

              <button
                type="button"
                data-testid="btn-respec-skills"
                disabled={spentSp === 0}
                onClick={() => {
                  onRespecSkills();
                  flashStatus('NEURAL MATRIX RESET // 100% SP & CORES REFUNDED', 'gold');
                }}
                className={`px-3.5 py-2.5 text-[11px] font-bold tracking-[0.16em] border transition-colors ${
                  spentSp > 0
                    ? 'border-[#FFB800]/70 text-[#FFB800] hover:bg-[#FFB800] hover:text-[#07080C] cursor-pointer'
                    : 'border-[#222836] text-[#555E72] cursor-not-allowed'
                }`}
              >
                FREE RESPEC ({spentSp})
              </button>
            </div>
          </footer>
        </div>
      )}

      {/* ==================== TAB 2: WEAPON FORGE (3D) ==================== */}
      {activeTab === 'forge' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[240px_1fr_380px] divide-y lg:divide-y-0 lg:divide-x divide-[#1E2433] overflow-hidden">
          {/* Left Column: 5-Weapon Blueprint Selector */}
          <aside className="bg-[#080A10] p-3 flex flex-col gap-2 overflow-y-auto">
            <div className="text-[10px] tracking-[0.22em] text-[#7D879B] px-1 pb-1 border-b border-[#1E2433]">
              KINETIC ARSENAL (05)
            </div>
            {WEAPON_ORDER.map((wId, idx) => {
              const cfg = WEAPON_CONFIGS[wId];
              const st = profile.weapons[wId];
              const req = WEAPON_UNLOCK_REQUIREMENTS[wId];
              const isSelected = selectedWeapon === wId;
              const coreHex =
                st.equipped.core === 'core_cryo'
                  ? '#00F0FF'
                  : st.equipped.core === 'core_volt'
                    ? '#FFB800'
                    : '#FF1E42';

              return (
                <button
                  key={wId}
                  type="button"
                  data-testid={`forge-weapon-${wId}`}
                  onClick={() => setSelectedWeapon(wId)}
                  className={`w-full text-left p-2.5 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#E4E6EB] bg-[#131825]'
                      : st.unlocked
                        ? 'border-[#1E2433] bg-[#0B0E16] hover:border-[#414B62]'
                        : 'border-[#1A1F2C] bg-[#090B11] opacity-75 hover:opacity-100 hover:border-[#394154]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] tracking-[0.16em] text-[#7D879B]">
                    <span>0{idx + 1} // {cfg.role}</span>
                    {st.unlocked ? (
                      <span className="text-[#00F0FF] font-bold flex items-center gap-1.5">
                        <span
                          className="inline-block w-1.5 h-1.5"
                          style={{ backgroundColor: coreHex }}
                        />
                        {toRomanMark(st.level)}
                      </span>
                    ) : (
                      <span className="text-[#FF1E42] font-bold">
                        LOCKED · LV {String(req.requiredLevel).padStart(2, '0')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <div className="text-xs font-bold tracking-[0.08em] text-[#E4E6EB] truncate">
                      {cfg.name}
                    </div>
                    <WeaponSilhouetteSvg weaponId={wId} active={isSelected} />
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Center Column: Live Interactive 3D Weapon Forge Turntable */}
          <div className="relative bg-[#07090F] flex flex-col min-h-[340px] overflow-hidden">
            <div className="absolute top-3 left-4 right-4 z-10 flex items-start justify-between pointer-events-none">
              <div>
                <div className="text-[10px] tracking-[0.22em] text-[#00F0FF]">
                  LIVE 3D FORGE TURNTABLE // {selectedWeaponCfg.designation}
                </div>
                <div className="text-lg font-bold tracking-[0.14em] text-[#E4E6EB] mt-0.5 flex items-center gap-2.5">
                  <span>{selectedWeaponCfg.name}</span>
                  <span className="px-1.5 py-0.5 text-xs bg-[#141A28] border border-[#2D364D] text-[#FFB800]">
                    {selectedWeaponState.unlocked ? selectedWeaponDerived.romanLevel : 'BLUEPRINT'}
                  </span>
                </div>
                <div className="text-[10px] tracking-[0.14em] text-[#7D879B] mt-0.5">
                  DRAG TO ORBIT 360° · SCROLL TO ZOOM
                </div>
              </div>

              <button
                type="button"
                onClick={() => forgeRendererRef.current?.resetCamera()}
                className="pointer-events-auto px-2.5 py-1.5 text-[10px] tracking-[0.16em] border border-[#2A3245] bg-[#0B0E16]/90 text-[#B0B9CA] hover:border-[#00F0FF] hover:text-[#00F0FF] cursor-pointer"
              >
                RESET VIEW
              </button>
            </div>

            {/* Three.js Canvas Mount */}
            <div
              ref={forgeMountRef}
              data-testid="forge-3d-viewport"
              className="flex-1 w-full h-full cursor-grab active:cursor-grabbing"
            />

            {/* Bottom Active Loadout Badges OR Blueprint Fabrication CTA */}
            <div className="border-t border-[#1E2433] bg-[#0B0E15] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              {selectedWeaponState.unlocked ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] tracking-[0.14em]">
                    <span className="px-2 py-1 border border-[#252E42] bg-[#101521] text-[#C5CDDC]">
                      BARREL: {ATTACHMENTS[selectedWeaponState.equipped.barrel].shortLabel}
                    </span>
                    <span className="px-2 py-1 border border-[#252E42] bg-[#101521] text-[#C5CDDC]">
                      OPTIC: {ATTACHMENTS[selectedWeaponState.equipped.optic].shortLabel}
                    </span>
                    <span className="px-2 py-1 border border-[#252E42] bg-[#101521] text-[#C5CDDC]">
                      MAG: {ATTACHMENTS[selectedWeaponState.equipped.magazine].shortLabel}
                    </span>
                    <span className="px-2 py-1 border border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF]">
                      CORE: {ATTACHMENTS[selectedWeaponState.equipped.core].shortLabel}
                    </span>
                  </div>
                  <div className="text-[10px] tracking-[0.16em] text-[#7D879B]">
                    ELEMENT: <span className="text-[#E4E6EB] uppercase">{selectedWeaponDerived.elementalType}</span>
                  </div>
                </>
              ) : (
                <div className="w-full flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[10px] tracking-[0.2em] text-[#FF1E42] font-bold">
                      BLUEPRINT LOCKED — FABRICATION REQUIRED
                    </div>
                    <div className="text-[11px] text-[#9AA4B8] mt-0.5 tabular-nums">
                      REQ LV {String(fabricateReq.requiredLevel).padStart(2, '0')} ·{' '}
                      {fabricateReq.shardCost} SHARDS
                      {fabricateReq.prismCoreCost > 0
                        ? ` · ${fabricateReq.prismCoreCost} PRISM CORE${fabricateReq.prismCoreCost > 1 ? 'S' : ''}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-fabricate-weapon"
                    disabled={!fabricateCheck.ok}
                    onClick={handleFabricate}
                    className={`px-4 py-2 text-xs font-bold tracking-[0.18em] border transition-colors ${
                      fabricateCheck.ok
                        ? 'border-[#FFB800] bg-[#FFB800] text-[#07080C] hover:bg-[#00F0FF] hover:border-[#00F0FF] cursor-pointer'
                        : 'border-[#2A3142] bg-[#111520] text-[#687287] cursor-not-allowed'
                    }`}
                  >
                    {fabricateCheck.ok
                      ? 'FABRICATE WEAPON'
                      : fabricateCheck.reason ?? 'LOCKED'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Chassis Level Upgrade + 4 Modular Attachment Slots */}
          <aside className="bg-[#080A10] p-3 flex flex-col gap-2.5 overflow-y-auto">
            {/* Chassis Level Upgrade Card */}
            <div className="border border-[#202738] bg-[#0C1018] p-2.5">
              <div className="flex items-center justify-between border-b border-[#1E2433] pb-1.5">
                <div>
                  <div className="text-[9px] tracking-[0.2em] text-[#7D879B]">
                    CHASSIS CALIBRATION
                  </div>
                  <div className="text-xs font-bold tracking-[0.12em] text-[#E4E6EB]">
                    {selectedWeaponDerived.romanLevel}{' '}
                    {selectedWeaponState.level < 10 ? (
                      <span className="text-[#00F0FF]">
                        → {toRomanMark(selectedWeaponState.level + 1)}
                      </span>
                    ) : (
                      <span className="text-[#FFB800]">// MASTERWORK</span>
                    )}
                  </div>
                </div>
                <div className="text-[10px] tracking-[0.14em] text-[#9AA4B8] tabular-nums">
                  LVL {selectedWeaponState.level}/10
                </div>
              </div>

              {/* Before -> After Stat Comparison Bars */}
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10px] tabular-nums">
                {[
                  {
                    label: 'DAMAGE',
                    cur: selectedWeaponDerived.damage,
                    next: nextLevelDerived?.damage,
                    unit: '',
                    max: selectedWeaponCfg.id === 'rail_lance' ? 320 : 180,
                  },
                  {
                    label: 'FIRE RATE',
                    cur: selectedWeaponDerived.rpm,
                    next: nextLevelDerived?.rpm,
                    unit: '',
                    max: 950,
                  },
                  {
                    label: 'MAGAZINE',
                    cur: selectedWeaponDerived.magSize,
                    next: nextLevelDerived?.magSize,
                    unit: '',
                    max: 60,
                  },
                  {
                    label: 'RELOAD',
                    cur: selectedWeaponDerived.reloadTime,
                    next: nextLevelDerived?.reloadTime,
                    unit: 's',
                    max: 3.0,
                  },
                ].map((stat) => {
                  const pct = Math.min(100, Math.max(6, (stat.cur / stat.max) * 100));
                  const delta =
                    stat.next !== undefined && stat.next !== stat.cur ? stat.next : null;
                  return (
                    <div key={stat.label}>
                      <div className="flex items-center justify-between text-[9px]">
                        <span className="text-[#808B9F] tracking-[0.12em]">{stat.label}</span>
                        <span>
                          <span className="text-[#E4E6EB] font-bold">
                            {stat.cur}
                            {stat.unit}
                          </span>
                          {delta !== null && (
                            <span className="text-[#00F0FF] ml-1">
                              →{delta}
                              {stat.unit}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-1 bg-[#171D2B] mt-0.5">
                        <div className="h-full bg-[#E4E6EB]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2.5 pt-2 border-t border-[#1E2433] flex items-center justify-between gap-2">
                {upgradeCost ? (
                  <div className="text-[10px] tabular-nums flex items-center gap-2.5">
                    <span className="text-[#FFB800] flex items-center gap-1 font-bold">
                      <ShardDiamondIcon className="w-3 h-3" />
                      {upgradeCost.shardCost}
                    </span>
                    {upgradeCost.prismCoreCost > 0 && (
                      <span className="text-[#00F0FF] flex items-center gap-1 font-bold">
                        <PrismCoreIcon className="w-3 h-3" />
                        {upgradeCost.prismCoreCost}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-[10px] tracking-[0.14em] text-[#FFB800]">
                    MAX CALIBRATION REACHED
                  </span>
                )}

                <button
                  type="button"
                  data-testid="btn-upgrade-weapon"
                  disabled={!upgradeCheck.ok}
                  onClick={handleUpgrade}
                  className={`px-3 py-1 text-[10px] font-bold tracking-[0.14em] border transition-colors ${
                    upgradeCheck.ok
                      ? 'border-[#00F0FF] bg-[#00F0FF] text-[#07080C] hover:bg-[#E4E6EB] hover:border-[#E4E6EB] cursor-pointer'
                      : 'border-[#252C3D] bg-[#10141F] text-[#667085] cursor-not-allowed'
                  }`}
                >
                  {upgradeCheck.ok
                    ? `UPGRADE ${toRomanMark(selectedWeaponState.level + 1)}`
                    : upgradeCheck.reason ?? 'MAXED'}
                </button>
              </div>
            </div>

            {/* 4 Modular Attachment Slots */}
            <div className="space-y-2">
              <div className="text-[9px] tracking-[0.2em] text-[#7D879B]">
                MODULAR ATTACHMENTS (LIVE 3D GEOMETRY)
              </div>

              {ATTACHMENT_SLOT_ORDER.map((slot) => {
                const options = SLOT_ATTACHMENT_OPTIONS[slot];
                return (
                  <div key={slot} className="border border-[#1E2433] bg-[#0B0E16] p-2">
                    <div className="text-[9px] font-bold tracking-[0.18em] text-[#9BA5B9] mb-1.5">
                      {ATTACHMENT_SLOT_LABELS[slot]}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {options.map((attId) => {
                        const att = ATTACHMENTS[attId];
                        const isEquipped = selectedWeaponState.equipped[slot] === attId;
                        const isOwned = selectedWeaponState.ownedAttachments.includes(attId);
                        const check = canUnlockOrEquipAttachment(profile, selectedWeapon, attId);

                        return (
                          <button
                            key={attId}
                            type="button"
                            data-testid={`forge-att-${attId}`}
                            title={att.description}
                            disabled={!selectedWeaponState.unlocked || (!isOwned && !check.ok)}
                            onClick={() => handleAttachmentClick(attId)}
                            className={`px-1.5 py-1.5 text-left border transition-colors ${
                              isEquipped
                                ? 'border-[#00F0FF] bg-[#00F0FF]/14 text-[#E4E6EB]'
                                : isOwned && selectedWeaponState.unlocked
                                  ? 'border-[#333D54] bg-[#111622] text-[#C8D0E0] hover:border-[#E4E6EB] cursor-pointer'
                                  : check.ok
                                    ? 'border-[#273045] bg-[#0E121C] text-[#AEB8CC] hover:border-[#FFB800] cursor-pointer'
                                    : 'border-[#1A202E] bg-[#090C12] text-[#565F73] cursor-not-allowed'
                            }`}
                          >
                            <div className="text-[9px] font-bold tracking-[0.04em] truncate">
                              {att.shortLabel}
                            </div>
                            <div className="text-[8.5px] mt-0.5 tabular-nums">
                              {isEquipped ? (
                                <span className="text-[#00F0FF] font-bold">EQUIPPED</span>
                              ) : isOwned ? (
                                <span className="text-[#8E98AD]">OWNED</span>
                              ) : (
                                <span className="text-[#FFB800]">
                                  {att.shardCost}S
                                  {att.prismCoreCost > 0 ? `+${att.prismCoreCost}C` : ''}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-[9.5px] text-[#838DA2] mt-1 leading-snug">
                      {ATTACHMENTS[selectedWeaponState.equipped[slot]].description}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* ==================== TAB 3: OPERATIVE DOSSIER & SAVE ==================== */}
      {activeTab === 'dossier' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1E2433] overflow-y-auto">
          {/* Left: Operative Identity & Lifetime Telemetry */}
          <section className="p-6 bg-[#080A10] space-y-5">
            <div className="flex items-start justify-between border-b border-[#1E2433] pb-4">
              <div>
                <div className="text-[10px] tracking-[0.22em] text-[#00F0FF]">
                  OPERATIVE IDENTIFICATION
                </div>
                <div className="text-xl font-bold tracking-[0.16em] text-[#E4E6EB] mt-1">
                  {profile.callsign}
                </div>
                <div className="text-xs text-[#8D97AC] mt-1 tabular-nums">
                  RANK LV {String(profile.level).padStart(2, '0')} · TOTAL XP{' '}
                  {profile.totalXp.toLocaleString()} · MAX SHIELD {derivedStats.maxShield} · MAX HP{' '}
                  {derivedStats.maxHealth}
                </div>
              </div>
              <div className="text-right text-[10px] tracking-[0.16em] tabular-nums">
                <div className="text-[#7D879B]">LAST AUTO-SAVE</div>
                <div data-testid="dossier-saved-at" className="text-[#00F0FF] font-bold mt-0.5">
                  {formattedSavedAt}
                </div>
              </div>
            </div>

            {/* Lifetime Telemetry 6-Metric Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 tabular-nums">
              {[
                {
                  label: 'ENEMIES SHATTERED',
                  value: profile.telemetry.totalEnemiesShattered.toLocaleString(),
                  accent: 'text-[#E4E6EB]',
                },
                {
                  label: 'HIGHEST WAVE',
                  value: `W-${String(profile.telemetry.highestWaveCleared).padStart(2, '0')}`,
                  accent: 'text-[#00F0FF]',
                },
                {
                  label: 'PEAK STYLE RANK',
                  value: profile.telemetry.peakStyleRank,
                  accent: 'text-[#FFB800]',
                },
                {
                  label: 'CRITICAL HITS',
                  value: profile.telemetry.totalCrits.toLocaleString(),
                  accent: 'text-[#FF1E42]',
                },
                {
                  label: 'STRUCTURES BREACHED',
                  value: profile.telemetry.totalGlassAndConcreteDestroyed.toLocaleString(),
                  accent: 'text-[#E4E6EB]',
                },
                {
                  label: 'BEST DRILL SCORE',
                  value: profile.telemetry.bestDrillScore.toLocaleString(),
                  accent: 'text-[#00F0FF]',
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="border border-[#1E2433] bg-[#0C1018] px-3 py-2.5"
                >
                  <div className="text-[9px] tracking-[0.18em] text-[#7C869B]">{stat.label}</div>
                  <div className={`text-lg font-bold mt-1 ${stat.accent}`}>{stat.value}</div>
                </div>
              ))}
            </div>

            {/* Kills by Weapon */}
            <div className="border border-[#1E2433] bg-[#0C1018] p-4">
              <div className="text-[10px] tracking-[0.22em] text-[#7D879B] mb-3">
                LETHALITY BREAKDOWN BY WEAPON
              </div>
              <div className="space-y-2.5 tabular-nums">
                {WEAPON_ORDER.map((wId) => {
                  const kills = profile.telemetry.killsByWeapon[wId] ?? 0;
                  const pct = Math.round((kills / maxWeaponKills) * 100);
                  return (
                    <div key={wId}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#C8D0E0]">{WEAPON_CONFIGS[wId].name}</span>
                        <span className="text-[#00F0FF] font-bold">{kills}</span>
                      </div>
                      <div className="h-1 bg-[#181E2B] mt-1">
                        <div
                          className="h-full bg-[#00F0FF]"
                          style={{ width: `${kills > 0 ? Math.max(4, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {/* Phase 6: Endless Protocol & Apex Boss Records */}
            <div
              data-testid="dossier-endgame-records"
              className="border border-[#FFB800]/40 bg-[#0C1018] p-4 space-y-3"
            >
              <div className="flex items-center justify-between text-[10px] tracking-[0.22em] text-[#FFB800]">
                <span>APEX BOSS &amp; ENDLESS PROTOCOL RECORDS</span>
                <span className="text-[#00F0FF] font-bold">
                  {saveData.defeatedBossIds.length} / 3 APEX GUARDIANS SHATTERED
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                <div className="border border-[#1E2433] bg-[#080A10] px-2.5 py-2">
                  <div className="text-[8px] tracking-[0.16em] text-[#7C869B]">ENDLESS BEST WAVE</div>
                  <div className="text-base font-bold text-[#00F0FF] mt-0.5">
                    W-{String(Math.max(saveData.endlessBestWave, profile.telemetry.endlessBestWave)).padStart(2, '0')}
                  </div>
                </div>
                <div className="border border-[#1E2433] bg-[#080A10] px-2.5 py-2">
                  <div className="text-[8px] tracking-[0.16em] text-[#7C869B]">ENDLESS HIGH SCORE</div>
                  <div className="text-base font-bold text-[#FFB800] mt-0.5">
                    {Math.max(saveData.endlessHighScore, profile.telemetry.endlessHighScore).toLocaleString()}
                  </div>
                </div>
                <div className="border border-[#1E2433] bg-[#080A10] px-2.5 py-2">
                  <div className="text-[8px] tracking-[0.16em] text-[#7C869B]">APEX BOSSES</div>
                  <div className="text-base font-bold text-[#FF1E42] mt-0.5">
                    {Math.max(saveData.defeatedBossIds.length, profile.telemetry.bossesDefeated)}
                  </div>
                </div>
                <div className="border border-[#1E2433] bg-[#080A10] px-2.5 py-2">
                  <div className="text-[8px] tracking-[0.16em] text-[#7C869B]">BOUNTIES CLEARED</div>
                  <div className="text-base font-bold text-[#E4E6EB] mt-0.5">
                    {Math.max(saveData.bountiesCompleted, profile.telemetry.bountiesCompleted)}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[9px] tracking-[0.14em]">
                {(['WARDEN_ALPHA', 'MIRROR_TWIN', 'ARCHITECT_ZERO'] as const).map((bId) => {
                  const beaten = saveData.defeatedBossIds.includes(bId);
                  return (
                    <span
                      key={bId}
                      className={`px-2 py-0.5 border ${
                        beaten
                          ? 'border-[#FFB800] bg-[#FFB800]/15 text-[#FFB800]'
                          : 'border-[#252D40] bg-[#090C13] text-[#647086]'
                      }`}
                    >
                      {beaten ? '■' : '□'} {bId.replace('_', '-')}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Campaign Record & Endings Classification */}
            <div className="border border-[#1E2433] bg-[#0C1018] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[10px] tracking-[0.22em] text-[#7D879B]">
                <span>PROTOCOL 09 CAMPAIGN RECORD</span>
                <span className="text-[#00F0FF] font-bold">
                  {saveData.completedSectors.length} / 6 SECTORS CLEARED
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px] tracking-[0.14em]">
                <span className="px-2 py-1 border border-[#252D40] bg-[#090C13] text-[#CBD5E1]">
                  S04 MATRIX: {saveData.sector04Choice}
                </span>
                <span className="px-2 py-1 border border-[#FFB800]/50 bg-[#FFB800]/10 text-[#FFB800]">
                  DATA CORES: {saveData.discoveredLogs.length}/6
                </span>
                {saveData.unlockedEndings.includes('SHATTER') && (
                  <span className="px-2 py-1 border border-[#00F0FF] bg-[#00F0FF]/12 text-[#00F0FF]">
                    ENDING A // SHATTER
                  </span>
                )}
                {saveData.unlockedEndings.includes('OVERRIDE') && (
                  <span className="px-2 py-1 border border-[#FFB800] bg-[#FFB800]/15 text-[#FFB800]">
                    NG+ SOVEREIGN
                  </span>
                )}
                {saveData.unlockedEndings.includes('BLACKOUT') && (
                  <span className="px-2 py-1 border border-white bg-white/15 text-white">
                    PROTOCOL ZERO MASTER
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Right: Persistence, JSON Export/Import & Profile Reset */}
          <section className="p-6 bg-[#080A10] flex flex-col gap-4">
            <div className="border-b border-[#1E2433] pb-3 flex items-center justify-between">
              <div>
                <div className="text-[10px] tracking-[0.22em] text-[#FFB800]">
                  PERSISTENT STORAGE // SCHEMA V1
                </div>
                <div className="text-sm font-bold tracking-[0.14em] text-[#E4E6EB] mt-0.5">
                  LOCAL AUTO-SAVE &amp; PORTABLE JSON TRANSFER
                </div>
              </div>
              <span className="px-2 py-0.5 text-[10px] tracking-[0.14em] border border-[#242D40] text-[#8E98AD]">
                shatterpoint_save_v1
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="btn-export-save"
                onClick={handleExport}
                className="px-4 py-2 text-xs font-bold tracking-[0.16em] border border-[#00F0FF] bg-[#00F0FF]/10 text-[#00F0FF] hover:bg-[#00F0FF] hover:text-[#07080C] transition-colors cursor-pointer"
              >
                EXPORT SAVE JSON
              </button>
              <button
                type="button"
                data-testid="btn-import-save"
                onClick={handleImport}
                className="px-4 py-2 text-xs font-bold tracking-[0.16em] border border-[#E4E6EB] text-[#E4E6EB] hover:bg-[#E4E6EB] hover:text-[#07080C] transition-colors cursor-pointer"
              >
                IMPORT SAVE JSON
              </button>
            </div>

            <div className="flex-1 min-h-[200px] flex flex-col">
              <label
                htmlFor="save-json-textarea"
                className="text-[10px] tracking-[0.18em] text-[#7D879B] mb-1.5"
              >
                SAVE PAYLOAD BUFFER (EXPORT OR PASTE JSON TO IMPORT)
              </label>
              <textarea
                id="save-json-textarea"
                data-testid="dossier-json-textarea"
                value={jsonBuffer}
                onChange={(e) => setJsonBuffer(e.target.value)}
                placeholder='{"schemaVersion": 1, ...}'
                spellCheck={false}
                className="flex-1 w-full bg-[#05060A] border border-[#222A3C] p-3 text-[11px] text-[#C9D2E3] font-mono leading-relaxed focus:outline-none focus:border-[#00F0FF] resize-none"
              />
            </div>

            {/* Danger Zone: Double-Confirm Reset */}
            <div className="border border-[#FF1E42]/35 bg-[#FF1E42]/6 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold tracking-[0.2em] text-[#FF1E42]">
                  PROFILE TERMINATION
                </div>
                <div className="text-[11px] text-[#9EA8BC] mt-0.5">
                  Resets operative level, skills, weapon upgrades, and telemetry while preserving graphics settings.
                </div>
              </div>
              {!confirmResetStep ? (
                <button
                  type="button"
                  data-testid="btn-reset-profile"
                  onClick={() => setConfirmResetStep(true)}
                  className="px-3.5 py-2 text-[11px] font-bold tracking-[0.16em] border border-[#FF1E42]/70 text-[#FF1E42] hover:bg-[#FF1E42] hover:text-[#07080C] transition-colors cursor-pointer"
                >
                  RESET PROFILE
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="btn-confirm-reset-profile"
                    onClick={() => {
                      onResetProfile();
                      setConfirmResetStep(false);
                      setJsonBuffer('');
                      flashStatus('OPERATIVE PROFILE WIPED TO LV 01', 'crimson');
                    }}
                    className="px-3.5 py-2 text-[11px] font-bold tracking-[0.16em] bg-[#FF1E42] text-[#07080C] cursor-pointer"
                  >
                    CONFIRM WIPE
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetStep(false)}
                    className="px-3 py-2 text-[11px] font-bold tracking-[0.16em] border border-[#343D52] text-[#C4CCD9] cursor-pointer"
                  >
                    CANCEL
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 4: ENCRYPTED INTEL ARCHIVE (6 DATA CORES) ==================== */}
      {activeTab === 'intel' && (
        <div
          data-testid="terminal-intel-archive"
          className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#1E2433] overflow-hidden"
        >
          {/* Left 5 Cols: 6 Data Core Index & Blackout Kill-Switch Status */}
          <aside className="lg:col-span-5 bg-[#080A10] p-5 flex flex-col gap-3 overflow-y-auto">
            <div className="border border-[#202738] bg-[#0C1018] p-3.5">
              <div className="flex items-center justify-between text-[10px] tracking-[0.2em]">
                <span className="text-[#FFB800] font-bold">BLACKOUT KILL-SWITCH PROGRESS</span>
                <span className="text-[#E4E6EB] font-bold">
                  {saveData.discoveredLogs.length} / {DATA_LOGS.length} CORES
                </span>
              </div>
              <div className="h-1.5 bg-[#171D2B] mt-2">
                <div
                  className="h-full bg-[#FFB800]"
                  style={{
                    width: `${Math.round((saveData.discoveredLogs.length / DATA_LOGS.length) * 100)}%`,
                  }}
                />
              </div>
              <div className="mt-2 text-[10px] tracking-[0.14em] text-[#9AA4B8]">
                {hasAllDataCores(saveData.discoveredLogs) ? (
                  <span className="text-[#00F0FF] font-bold">
                    6 / 6 CORES — BLACKOUT PROTOCOL ARMED IN CORE ZERO
                  </span>
                ) : (
                  <span>
                    DECRYPT ALL 6 HIDDEN CORES ACROSS SECTORS 01-06 TO UNLOCK SECRET ENDING C.
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {DATA_LOGS.map((log) => {
                const recovered = saveData.discoveredLogs.includes(log.id);
                const decrypted = recovered || saveData.sandboxOverride;
                const selected = selectedLogId === log.id;
                return (
                  <button
                    key={log.id}
                    type="button"
                    data-testid={`intel-log-${log.id}`}
                    onClick={() => setSelectedLogId(log.id)}
                    className={`w-full text-left p-3 border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#00F0FF] bg-[#0E1824]'
                        : decrypted
                          ? 'border-[#252E42] bg-[#0C1018] hover:border-[#E4E6EB]'
                          : 'border-[#1A202E] bg-[#090B11] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[9px] tracking-[0.18em]">
                      <span className={decrypted ? 'text-[#FFB800] font-bold' : 'text-[#6A7387]'}>
                        {log.code} // SECTOR 0{log.sectorId}
                      </span>
                      <span
                        className={
                          recovered
                            ? 'text-[#00F0FF] font-bold'
                            : decrypted
                              ? 'text-[#FFB800] font-bold'
                              : 'text-[#FF1E42]'
                        }
                      >
                        {recovered ? 'DECRYPTED' : decrypted ? 'SANDBOX PREVIEW' : 'ENCRYPTED'}
                      </span>
                    </div>
                    <div className="text-xs font-bold tracking-[0.08em] text-[#E4E6EB] mt-1">
                      {decrypted ? log.title : 'REDACTED // SIGNAL LOCKED'}
                    </div>
                    <div className="text-[10px] text-[#838DA2] mt-0.5 truncate">
                      {decrypted ? log.author : `LOCATOR: ${log.locationHint}`}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right 7 Cols: Selected Data Core Reader */}
          <section className="lg:col-span-7 bg-[#07090F] p-6 overflow-y-auto">
            {(() => {
              const log = DATA_LOGS.find((l) => l.id === selectedLogId) ?? DATA_LOGS[0];
              const decrypted =
                saveData.discoveredLogs.includes(log.id) || saveData.sandboxOverride;

              if (!decrypted) {
                return (
                  <div className="h-full flex flex-col justify-center border border-[#222836] bg-[#0A0D15] p-8">
                    <div className="text-[10px] tracking-[0.26em] text-[#FF1E42] font-bold">
                      ENCRYPTED ARCHIVE // {log.code}
                    </div>
                    <h3 className="mt-2 text-2xl font-bold tracking-[0.14em] text-[#E4E6EB]">
                      DATA CORE NOT YET RECOVERED
                    </h3>
                    <p className="mt-4 text-xs leading-relaxed text-[#9AA4B8] max-w-lg">
                      Signal triangulation indicates this golden crystalline Data Core is hidden
                      inside Sector 0{log.sectorId}. Physically approach the core and press [E] to
                      decrypt its Kill-Switch fragment.
                    </p>
                    <div className="mt-6 border border-[#FFB800]/40 bg-[#FFB800]/8 px-4 py-3 text-xs text-[#FFB800]">
                      RECON HINT // {log.locationHint}
                    </div>
                  </div>
                );
              }

              return (
                <article className="border border-[#242D40] bg-[#0B0E16] p-6 space-y-5">
                  <div className="border-b border-[#1E2433] pb-4 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-[10px] tracking-[0.24em] text-[#FFB800] font-bold">
                        {log.code} // SECTOR 0{log.sectorId} // DECRYPTED TRANSCRIPT
                      </div>
                      <h3 className="mt-1 text-2xl font-bold tracking-[0.1em] text-[#E4E6EB]">
                        {log.title}
                      </h3>
                      <div className="mt-1 text-[11px] text-[#8E98AD]">
                        SOURCE: {log.author} · TIMESTAMP: {log.timestamp}
                      </div>
                    </div>
                    <span className="border border-[#00F0FF]/50 bg-[#00F0FF]/10 px-2.5 py-1 text-[10px] tracking-[0.18em] text-[#00F0FF]">
                      {log.killSwitchFragment}
                    </span>
                  </div>

                  <div className="border-l-2 border-[#FFB800] pl-4 text-xs text-[#E4E6EB]/90 italic">
                    {log.summary}
                  </div>

                  <div className="space-y-3.5 text-xs leading-relaxed text-[#CBD5E1]">
                    {log.body.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-[#1E2433] flex items-center justify-between text-[10px] text-[#7D879B]">
                    <span>RECOVERY SITE: {log.locationHint}</span>
                    <span className="text-[#FFB800]">ARCHIVE VERIFIED</span>
                  </div>
                </article>
              );
            })()}
          </section>
        </div>
      )}
    </div>
  );
};
