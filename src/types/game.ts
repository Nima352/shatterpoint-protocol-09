import type { ContractTierId, CoreModId, LevelUpBannerEvent } from './progression';
import type { CampaignHUDState, SectorId } from './campaign';

export type QualityPreset = 'LOW' | 'HIGH' | 'ULTRA' | 'OVERDRIVE_RTX';

export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover' | 'dead';

export type WeaponId =
  | 'k9_spectre'
  | 'vx47_carbine'
  | 'm88_shardbreaker'
  | 'rail_lance'
  | 'prism_launcher';

export type CrosshairStyle = 'classic' | 'shotgun' | 'rail' | 'launcher';

export type SurfaceMaterialType =
  | 'CONCRETE'
  | 'OBSIDIAN'
  | 'METAL'
  | 'GLASS'
  | 'CRYSTAL'
  | 'CRYO';

export type MovementMode =
  | 'idle'
  | 'walk'
  | 'sprint'
  | 'crouch'
  | 'slide'
  | 'air'
  | 'wallrun'
  | 'vault';

export type EnemyType =
  | 'striker_01'
  | 'aegis_v'
  | 'stalker_x'
  | 'specter_9'
  | 'wasp_drone'
  | 'obelisk_warden';

export type EnemyHitZone =
  | 'head'
  | 'body'
  | 'shield'
  | 'shield_core'
  | 'back_reactor'
  | 'orbiter_node';

export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'APEX';

export interface EnemyKillEvent {
  enemyId: string;
  enemyType: EnemyType;
  xpReward: number;
  shardReward: number;
  styleMultiplier: number;
  killTags: string[];
  weaponId: WeaponId;
  worldPos: { x: number; y: number; z: number };
}

export interface CompassBlip {
  id: string;
  relAngleRad: number; // -PI..PI relative to player forward
  isBoss: boolean;
  dist: number;
  enemyType: EnemyType;
}

export interface DeathSummary {
  waveReached: number;
  enemiesShattered: number;
  peakStyleRank: StyleRank;
  accuracy: number;
  shardsEarned: number;
  xpEarned: number;
  survivalTimeSec: number;
}

export type CrosshairPreset = 'DYNAMIC' | 'STATIC_DOT' | 'MINIMAL_BRACKET';
export type CrosshairColorId = 'WHITE' | 'CYAN' | 'CRIMSON' | 'GOLD';
export type ToggleHoldMode = 'hold' | 'toggle';

export interface GraphicsSettings {
  preset: QualityPreset;
  resolutionScale: 0.75 | 1.0 | 1.5; // 1.5 = Native DPR
  fov: number; // 75 - 110
  mouseSensitivity: number; // 0.1 - 3.0
  adsSensitivityMult: number; // 0.3 - 1.2
  invertY: boolean;
  adsMode: ToggleHoldMode;
  crouchMode: ToggleHoldMode;
  screenShakeIntensity: number; // 0.0 - 1.0
  bloomEnabled: boolean;
  bloomIntensity: number; // 0.0 - 1.5
  shadowResolution: 512 | 1024 | 2048 | 4096;
  filmGrainAndChromatic: boolean;
  masterVolume: number; // 0.0 - 1.0
  sfxVolume: number; // 0.0 - 1.0
  ambientVolume: number; // 0.0 - 1.0
  musicVolume: number; // 0.0 - 1.0
  adaptiveMusicEnabled: boolean;
  commsVolume: number; // 0.0 - 1.0
  spatialAudioEnabled: boolean;
  headbobEnabled: boolean;
  damageNumbersEnabled: boolean;
  telemetryFeedEnabled: boolean;
  crosshairPreset: CrosshairPreset;
  crosshairColor: CrosshairColorId;
  volumetricShafts: boolean;
  maxShards: number;
  dprCap: number;
}

export interface BenchmarkReport {
  avgFps: number;
  onePercentLowFps: number;
  minFrameMs: number;
  maxFrameMs: number;
  peakDrawCalls: number;
  peakTriangles: number;
  totalFrames: number;
  durationSec: number;
  preset: QualityPreset;
  resolutionScale: number;
  gpuRenderer: string;
  sectorCode: string;
  timestamp: string;
}

export interface MusicTrackToast {
  themeId: string;
  title: string;
  subtitle: string;
  shownAtMs: number;
}

export interface WeaponConfig {
  id: WeaponId;
  slot: 1 | 2 | 3 | 4 | 5;
  name: string;
  shortName: string;
  designation: string;
  role: string;
  fireMode: 'semi' | 'auto' | 'charge' | 'projectile';
  crosshairStyle: CrosshairStyle;
  rpm: number;
  damage: number;
  pellets: number;
  headshotMultiplier: number;
  magSize: number;
  reserveMax: number;
  reloadTime: number;
  shellByShellReload?: boolean;
  adsFovDelta: number;
  adsTargetFov?: number;
  hipSpread: number;
  adsSpread: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilKickZ: number;
  accentColor: string;
  tracerColor: number;
}

export interface WeaponState {
  id: WeaponId;
  ammo: number;
  reserve: number;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  adsProgress: number; // 0..1
  fireCooldown: number;
  spreadCurrent: number;
  chargeLevel: number; // 0..1 for Rail-Lance
  isCharging: boolean;
}

export interface PlayerState {
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  speed: number;
  yaw: number;
  pitch: number;
  roll: number;
  grounded: boolean;
  mode: MovementMode;
  wallRunSide: -1 | 0 | 1;
  chronoEnergy: number; // 0..100
  chronoActive: boolean;
  timeScale: number; // 0.25..1.0
}

export type TargetArchetype = 'pillar' | 'sentinel' | 'rail_runner';

export interface ShatterTarget {
  id: string;
  archetype: TargetArchetype;
  position: { x: number; y: number; z: number };
  hp: number;
  maxHp: number;
  alive: boolean;
  crackedRatio: number; // 0..1
  cryoTimer: number; // >0 means CRYO-BRITTLE (20% speed, 2.0x damage)
  shardCount: number;
  scoreValue: number;
  hitFlashTimer: number;
  patrolOrigin?: { x: number; y: number; z: number };
  patrolAxis?: 'x' | 'z';
  patrolRange?: number;
  patrolSpeed?: number;
  patrolPhase?: number;
}

export interface StyleEvent {
  id: number;
  label: string;
  points: number;
  color: 'white' | 'crimson' | 'cyan' | 'gold';
  createdAt: number;
}

export interface DrillState {
  active: boolean;
  timeRemaining: number;
  duration: number;
  targetsDestroyed: number;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  score: number;
  bestScore: number;
  completedSnapshot: DrillSummary | null;
}

export interface DrillSummary {
  score: number;
  bestScore: number;
  accuracy: number;
  targetsDestroyed: number;
  headshots: number;
  resonanceCollected: number;
  maxMultiplier: number;
  clearTimeSec: number;
}

export interface ArsenalSlotHUD {
  id: WeaponId;
  slot: 1 | 2 | 3 | 4 | 5;
  shortName: string;
  ammo: number;
  magSize: number;
  accentColor: string;
  unlocked: boolean;
  romanLevel: string;
  coreMod: CoreModId;
}

export interface HUDTelemetry {
  screen: GameScreenState;
  pointerLocked: boolean;
  weaponId: WeaponId;
  weaponName: string;
  weaponDesignation: string;
  weaponRole: string;
  crosshairStyle: CrosshairStyle;
  ammo: number;
  magSize: number;
  reserve: number;
  isReloading: boolean;
  reloadProgress: number;
  adsProgress: number;
  railCharge: number;
  adsRangeMeters: number | null;
  crosshairSpread: number;
  arsenalSlots: ArsenalSlotHUD[];
  chronoEnergy: number;
  chronoMaxEnergy: number;
  chronoActive: boolean;
  movementMode: MovementMode;
  speedMps: number;
  // Player Survivability (Phase 3)
  shield: number;
  maxShield: number;
  health: number;
  maxHealth: number;
  shieldBrokenFlash: number; // 0..1
  damageIndicatorAngle: number | null; // radians relative to forward
  damageIndicatorAlpha: number; // 0..1
  // Style Rank & Combat Director (Phase 3)
  score: number;
  styleRank: StyleRank;
  stylePoints: number;
  styleRankProgress: number; // 0..1
  shardDropMultiplier: number; // 1.0 .. 4.0
  styleMultiplier: number;
  styleTimer: number; // 0..1
  resonanceShards: number;
  sessionXP: number;
  // Wave Escalation Simulation
  waveActive: boolean;
  waveNumber: number;
  waveName: string;
  waveEnemiesRemaining: number;
  waveEnemiesTotal: number;
  waveIntermissionSec: number;
  waveBannerText: string | null;
  waveBannerSubtext: string | null;
  compassBlips: CompassBlip[];
  playerYaw: number;
  targetsRemaining: number;
  targetsTotal: number;
  hitmarkerType: 'none' | 'body' | 'crit' | 'shatter' | 'blocked';
  hitmarkerTimer: number;
  interactPrompt: string | null;
  styleFeed: StyleEvent[];
  drill: DrillState;
  deathSummary: DeathSummary | null;
  muted: boolean;
  // Phase 4: RPG Progression, Skill Matrix, Weapon Forge & Contracts
  operativeLevel: number;
  operativeXp: number;
  operativeXpToNext: number;
  unspentSkillPoints: number;
  prismCores: number;
  levelUpBanner: LevelUpBannerEvent | null;
  levelUpFlash: number; // 0..1 gold HUD border pulse
  overdriveCascadeActive: boolean; // B6 S/SS/APEX surge
  airDashUnlocked: boolean; // K4
  airDashCooldownRatio: number; // 0 = ready, 1 = just dashed
  kineticSlamUnlocked: boolean; // K6
  activeContractId: ContractTierId;
  activeWeaponMark: string;
  activeWeaponCore: CoreModId;
  terminalOpen: boolean;
  sandboxOverride: boolean;
  // Phase 5: 6-Sector Story Campaign, Comms, Boss Bar & Endings
  campaign: CampaignHUDState;
  goldenVisorEnabled: boolean;
  neuralOverloadActive: boolean;
  // Phase 6: Multi-Phase Bosses, Bounty Contracts & Endless Proving Grounds
  activeMutators: Array<'GLASS_CANNON' | 'ELITE_SURGE' | 'CHRONO_STORM' | 'SHATTER_FRENZY'>;
  bountyActive: boolean;
  bountyRewardMultiplier: number;
  endlessModeActive: boolean;
  endlessBestWave: number;
  endlessHighScore: number;
  nextEndlessBossWave: number;
  // Phase 7: Adaptive Music Toast & Benchmark State
  musicTrackToast: MusicTrackToast | null;
  benchmarkRunning: boolean;
  benchmarkProgress: number; // 0..1
}

export interface ProfilerStats {
  fps: number;
  frameTimeMs: number;
  fpsHistory: number[];
  drawCalls: number;
  triangles: number;
  activeShards: number;
  activeDebrisAndGlass: number;
  activeCasings: number;
  activeTracers: number;
  activeDecals: number;
  destroyedProps: number;
  totalDestructibles: number;
  activeEnemies: number;
  activeEnemyProjectiles: number;
  aiUpdateMs: number;
  waveNumber: number;
  styleRank: StyleRank;
  sessionXP: number;
  resonanceShards: number;
  qualityTier: QualityPreset;
  gpuRenderer: string;
  isSoftwareGl: boolean;
  // Phase 4 RPG Diagnostics
  operativeLevel: number;
  prismCores: number;
  activeSkillsCount: number;
  activeWeaponMark: string;
  activeWeaponCore: CoreModId;
  sandboxOverride: boolean;
  // Phase 5 Campaign Diagnostics
  activeSectorId: SectorId;
  activeSectorCode: string;
  activeZoneProgress: string;
  discoveredLogsCount: number;
  // Phase 6 Boss & Bounty Diagnostics
  activeBossId: string | null;
  activeBossPhase: string | null;
  activeBossStaggerPct: number;
  activeMutators: string[];
  // Phase 7 Music DSP & Automated Benchmark Diagnostics
  activeMusicTheme: string;
  activeMusicLayer: number;
  resolutionScale: number;
  benchmarkRunning: boolean;
  benchmarkProgress: number;
  lastBenchmarkReport: BenchmarkReport | null;
}

export interface SaveSchemaStub {
  version: number;
  bestDrillScore: number;
  bestWaveReached: number;
  totalResonanceShards: number;
  sessionXP: number;
  unlockedSectorIds: string[];
  settings: GraphicsSettings;
  campaignProgress?: {
    currentSector: string;
    completedSectors: string[];
  };
  skillTreeNodes?: string[];
  weaponForgeMods?: Record<WeaponId, string[]>;
}

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag: 'floor' | 'wall' | 'cover' | 'wallrun' | 'stairs' | 'pillar' | 'console' | 'glass';
  disabled?: boolean;
}
