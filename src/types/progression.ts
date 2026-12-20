import type { GraphicsSettings, StyleRank, WeaponId } from './game';
import type { KeybindMap } from '../game/InputManager';

export type SkillBranch = 'KINETIC' | 'BALLISTICS' | 'CHRONO';

export type SkillNodeId =
  | 'K1'
  | 'K2'
  | 'K3'
  | 'K4'
  | 'K5'
  | 'K6'
  | 'B1'
  | 'B2'
  | 'B3'
  | 'B4'
  | 'B5'
  | 'B6'
  | 'C1'
  | 'C2'
  | 'C3'
  | 'C4'
  | 'C5'
  | 'C6';

export interface SkillNodeDef {
  id: SkillNodeId;
  branch: SkillBranch;
  tier: 1 | 2 | 3 | 4; // 1 = Root, 2 = Mid-Split, 3 = Deep-Split, 4 = Capstone
  column: 0 | 1 | 2; // 0 = left sub-branch, 1 = center, 2 = right sub-branch
  name: string;
  shortTag: string;
  description: string;
  spCost: number;
  prismCoreCost: number;
  requires: SkillNodeId[];
  isCapstone?: boolean;
}

export type AttachmentSlot = 'barrel' | 'optic' | 'magazine' | 'core';

export type BarrelModId = 'barrel_standard' | 'barrel_suppressor' | 'barrel_compensator';
export type OpticModId = 'optic_factory' | 'optic_reflex' | 'optic_thermal';
export type MagazineModId = 'mag_standard' | 'mag_quick' | 'mag_extended';
export type CoreModId = 'core_kinetic' | 'core_cryo' | 'core_volt';

export type AttachmentId = BarrelModId | OpticModId | MagazineModId | CoreModId;

export interface AttachmentModifiers {
  damageMult?: number;
  critMultBonus?: number;
  recoilMult?: number;
  spreadMult?: number;
  adsSpeedMult?: number;
  reloadSpeedMult?: number;
  magSizeMult?: number;
  projectileSpeedMult?: number;
  suppressed?: boolean;
  thermalHighlights?: boolean;
  elementalType?: 'kinetic' | 'cryo' | 'volt';
}

export interface AttachmentVisualSpec {
  barrelStyle?: 'standard' | 'suppressor' | 'compensator';
  opticStyle?: 'factory' | 'reflex' | 'thermal';
  magazineStyle?: 'standard' | 'quick' | 'extended';
  coreTintHex?: number;
  tracerHex?: number;
}

export interface AttachmentDef {
  id: AttachmentId;
  slot: AttachmentSlot;
  name: string;
  shortLabel: string;
  description: string;
  shardCost: number;
  prismCoreCost: number;
  modifiers: AttachmentModifiers;
  visual: AttachmentVisualSpec;
}

export interface WeaponUpgradeState {
  unlocked: boolean;
  level: number; // 1..10 (MK.I -> MK.X)
  ownedAttachments: AttachmentId[];
  equipped: {
    barrel: BarrelModId;
    optic: OpticModId;
    magazine: MagazineModId;
    core: CoreModId;
  };
}

export interface LifetimeTelemetry {
  totalEnemiesShattered: number;
  highestWaveCleared: number;
  peakStyleRank: StyleRank;
  totalCrits: number;
  totalGlassAndConcreteDestroyed: number;
  killsByWeapon: Record<WeaponId, number>;
  bestDrillScore: number;
  // Phase 6 Endgame Records
  endlessBestWave: number;
  endlessHighScore: number;
  bossesDefeated: number;
  bountiesCompleted: number;
}

export interface PlayerProfile {
  callsign: string;
  level: number; // 1..25
  xp: number; // XP into current level
  totalXp: number;
  skillPointsEarned: number;
  resonanceShards: number;
  prismCores: number;
  unlockedSkills: SkillNodeId[];
  weapons: Record<WeaponId, WeaponUpgradeState>;
  telemetry: LifetimeTelemetry;
}

export interface SaveDataV1 {
  schemaVersion: 1;
  savedAt: string;
  profile: PlayerProfile;
  settings: GraphicsSettings;
  sandboxOverride: boolean;
  // Phase 5 Campaign Readiness (zero migration needed!)
  unlockedSectors: number[];
  completedSectors: number[];
  discoveredLogs: string[];
  sector04Choice: 'NONE' | 'SAVE_MATRIX' | 'DRAIN_CORE';
  unlockedEndings: string[];
  goldenVisorUnlocked: boolean;
  goldenVisorEnabled: boolean;
  // Phase 6 Endgame Persistence
  endlessBestWave: number;
  endlessHighScore: number;
  defeatedBossIds: string[];
  bountiesCompleted: number;
  // Phase 7 Rebindable Controls Persistence
  keybinds: KeybindMap;
}

export type ContractTierId = 'standard' | 'bounty_t2' | 'bounty_t3';

export interface ContractDefinition {
  id: ContractTierId;
  name: string;
  subtitle: string;
  startingWave: number;
  minEnemyLevel: number;
  shardMultiplier: number;
  guaranteedPrismCores: number;
  recommendedLevel: number;
}

export interface DerivedWeaponStats {
  weaponId: WeaponId;
  level: number;
  romanLevel: string;
  damage: number;
  rpm: number;
  reloadTime: number;
  magSize: number;
  reserveMax: number;
  recoilPitch: number;
  recoilYaw: number;
  hipSpread: number;
  adsSpread: number;
  adsSpeedMult: number;
  critMultiplierBonus: number;
  armorShieldDamageMult: number;
  projectileSpeedMult: number;
  suppressed: boolean;
  thermalHighlights: boolean;
  elementalType: 'kinetic' | 'cryo' | 'volt';
  coreTintHex: number;
  tracerHex: number;
  equipped: WeaponUpgradeState['equipped'];
}

export interface DerivedCombatStats {
  level: number;
  maxShield: number;
  maxHealth: number;
  maxChronoEnergy: number;
  chronoRechargeMult: number;
  chronoTimeScale: number; // 0.25 default, 0.18 with C2
  chronoPlayerNimbleBlend: number; // 0.45 default, 0.62 with C2
  slideDurationMult: number;
  slideSpeedMult: number;
  slideZeroDrag: boolean;
  slideReloadFraction: number; // 0 or 0.4 (K2)
  wallRunDurationMult: number;
  wallRunSpeedMult: number;
  wallRunStabilityBonus: number;
  airDashUnlocked: boolean; // K4
  siphonMomentumShield: number; // K5 (+22)
  siphonMomentumSpeedBoost: number; // K5 (+0.15)
  kineticSlamUnlocked: boolean; // K6
  critDamageBonus: number; // B1 (+0.25)
  adsTransitionMult: number; // B1 (+0.25)
  reloadSpeedMult: number; // B2 (+0.30)
  swapSpeedMult: number; // B2 (+0.35)
  armorShieldDamageMult: number; // B3 (+0.45)
  critKillRefundActive: boolean; // B4
  crystalShrapnelActive: boolean; // B5
  overdriveCascadeActive: boolean; // B6
  thermalOpticsInChrono: boolean; // C3
  chronoKillEnergyRefund: number; // C4 (+22)
  chronoHeadshotEnergyRefund: number; // C4 (+35)
  phaseBufferActive: boolean; // C5
  chronoRepulseWaveActive: boolean; // C6
  neuralOverloadActive: boolean; // Phase 5 Sector 04 Drain Core (+15% dmg, -10% shield)
  activeSkillCount: number;
  weapons: Record<WeaponId, DerivedWeaponStats>;
}

export interface LevelUpBannerEvent {
  newLevel: number;
  skillPointsGranted: number;
  shieldBonus: number;
  healthBonus: number;
}
