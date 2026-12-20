import type { EnemyType } from '../../types/game';

export interface EnemyArchetypeConfig {
  type: EnemyType;
  codeName: string;
  designation: string;
  tier: 1 | 2 | 3;
  maxHp: number;
  shieldCoreHp: number; // AEGIS-V riot shield capacitor HP
  orbiterNodeHp: number; // OBELISK-WARDEN 3 shield orbiter HP each
  moveSpeed: number;
  height: number;
  radius: number;
  idealRange: number;
  attackCooldown: number;
  projectileSpeed: number;
  projectileDamage: number;
  critMultiplier: number;
  canVault: boolean;
  isFlying: boolean;
  preferElevated: boolean;
  shatterShards: number;
  xpReward: number;
  shardReward: number;
  baseStylePoints: number;
  accentHex: number;
}

export const ENEMY_ARCHETYPES: Record<EnemyType, EnemyArchetypeConfig> = {
  striker_01: {
    type: 'striker_01',
    codeName: 'STRIKER-01',
    designation: 'KINETIC INFANTRY',
    tier: 1,
    maxHp: 115,
    shieldCoreHp: 0,
    orbiterNodeHp: 0,
    moveSpeed: 5.4,
    height: 1.85,
    radius: 0.48,
    idealRange: 14.5,
    attackCooldown: 1.85,
    projectileSpeed: 28,
    projectileDamage: 8,
    critMultiplier: 2.2,
    canVault: false,
    isFlying: false,
    preferElevated: false,
    shatterShards: 42,
    xpReward: 120,
    shardReward: 15,
    baseStylePoints: 180,
    accentHex: 0xff1e42,
  },
  aegis_v: {
    type: 'aegis_v',
    codeName: 'AEGIS-V',
    designation: 'CRYSTAL PHALANX',
    tier: 2,
    maxHp: 235,
    shieldCoreHp: 95,
    orbiterNodeHp: 0,
    moveSpeed: 3.1,
    height: 2.15,
    radius: 0.62,
    idealRange: 9.5,
    attackCooldown: 2.25,
    projectileSpeed: 26,
    projectileDamage: 6,
    critMultiplier: 2.5,
    canVault: false,
    isFlying: false,
    preferElevated: false,
    shatterShards: 62,
    xpReward: 240,
    shardReward: 32,
    baseStylePoints: 300,
    accentHex: 0xffb800,
  },
  stalker_x: {
    type: 'stalker_x',
    codeName: 'STALKER-X',
    designation: 'PHASE-DASH ASSASSIN',
    tier: 2,
    maxHp: 130,
    shieldCoreHp: 0,
    orbiterNodeHp: 0,
    moveSpeed: 7.5,
    height: 1.55,
    radius: 0.45,
    idealRange: 2.4,
    attackCooldown: 1.45,
    projectileSpeed: 0,
    projectileDamage: 24,
    critMultiplier: 2.15,
    canVault: true,
    isFlying: false,
    preferElevated: false,
    shatterShards: 48,
    xpReward: 220,
    shardReward: 28,
    baseStylePoints: 280,
    accentHex: 0xff1e42,
  },
  specter_9: {
    type: 'specter_9',
    codeName: 'SPECTER-9',
    designation: 'LASER OVERWATCHER',
    tier: 2,
    maxHp: 105,
    shieldCoreHp: 0,
    orbiterNodeHp: 0,
    moveSpeed: 4.5,
    height: 2.0,
    radius: 0.44,
    idealRange: 25.0,
    attackCooldown: 2.6,
    projectileSpeed: 75,
    projectileDamage: 34,
    critMultiplier: 2.45,
    canVault: false,
    isFlying: false,
    preferElevated: true,
    shatterShards: 46,
    xpReward: 230,
    shardReward: 30,
    baseStylePoints: 290,
    accentHex: 0xff1e42,
  },
  wasp_drone: {
    type: 'wasp_drone',
    codeName: 'WASP-DRONE',
    designation: 'AERIAL SEEKER',
    tier: 1,
    maxHp: 68,
    shieldCoreHp: 0,
    orbiterNodeHp: 0,
    moveSpeed: 6.7,
    height: 0.9,
    radius: 0.48,
    idealRange: 13.0,
    attackCooldown: 1.7,
    projectileSpeed: 30,
    projectileDamage: 6,
    critMultiplier: 1.85,
    canVault: false,
    isFlying: true,
    preferElevated: true,
    shatterShards: 36,
    xpReward: 100,
    shardReward: 14,
    baseStylePoints: 160,
    accentHex: 0x00f0ff,
  },
  obelisk_warden: {
    type: 'obelisk_warden',
    codeName: 'OBELISK-WARDEN',
    designation: 'RESONANCE COMMANDER',
    tier: 3,
    maxHp: 520,
    shieldCoreHp: 0,
    orbiterNodeHp: 75,
    moveSpeed: 2.75,
    height: 3.1,
    radius: 0.85,
    idealRange: 16.5,
    attackCooldown: 2.4,
    projectileSpeed: 29,
    projectileDamage: 11,
    critMultiplier: 2.5,
    canVault: false,
    isFlying: false,
    preferElevated: false,
    shatterShards: 85,
    xpReward: 650,
    shardReward: 90,
    baseStylePoints: 600,
    accentHex: 0xffb800,
  },
};

export interface WaveSpawnEntry {
  type: EnemyType;
  count: number;
}

export interface WaveDefinition {
  waveNumber: number;
  name: string;
  subtext: string;
  isBossWave: boolean;
  maxAttackTokens: number;
  hpScale: number;
  entries: WaveSpawnEntry[];
}

export const CAMPAIGN_WAVES: WaveDefinition[] = [
  {
    waveNumber: 1,
    name: 'BREACH CONTACT',
    subtext: 'STRIKER INFANTRY + AERIAL SEEKERS INBOUND',
    isBossWave: false,
    maxAttackTokens: 2,
    hpScale: 1.0,
    entries: [
      { type: 'striker_01', count: 4 },
      { type: 'wasp_drone', count: 2 },
    ],
  },
  {
    waveNumber: 2,
    name: 'HEAVY ADVANCE',
    subtext: 'AEGIS PHALANX SHIELDS + PHASE-DASH STALKERS',
    isBossWave: false,
    maxAttackTokens: 2,
    hpScale: 1.05,
    entries: [
      { type: 'striker_01', count: 3 },
      { type: 'aegis_v', count: 2 },
      { type: 'stalker_x', count: 2 },
      { type: 'wasp_drone', count: 1 },
    ],
  },
  {
    waveNumber: 3,
    name: 'OVERWATCH KILLBOX',
    subtext: 'ELEVATED SPECTER-9 SNIPERS LOCKING MEZZANINES',
    isBossWave: false,
    maxAttackTokens: 3,
    hpScale: 1.1,
    entries: [
      { type: 'striker_01', count: 3 },
      { type: 'specter_9', count: 2 },
      { type: 'stalker_x', count: 2 },
      { type: 'wasp_drone', count: 2 },
      { type: 'aegis_v', count: 1 },
    ],
  },
  {
    waveNumber: 4,
    name: 'FULL CONTAINMENT BREACH',
    subtext: 'COMBINED ARMS ASSAULT ACROSS ALL DESTRUCTIBLE LANES',
    isBossWave: false,
    maxAttackTokens: 3,
    hpScale: 1.16,
    entries: [
      { type: 'striker_01', count: 3 },
      { type: 'aegis_v', count: 2 },
      { type: 'stalker_x', count: 3 },
      { type: 'specter_9', count: 2 },
      { type: 'wasp_drone', count: 2 },
    ],
  },
  {
    waveNumber: 5,
    name: 'APEX PROTOCOL',
    subtext: 'OBELISK-WARDEN COMMANDER + TETHERED ESCORT SQUAD',
    isBossWave: true,
    maxAttackTokens: 3,
    hpScale: 1.22,
    entries: [
      { type: 'obelisk_warden', count: 1 },
      { type: 'aegis_v', count: 2 },
      { type: 'stalker_x', count: 2 },
      { type: 'specter_9', count: 2 },
      { type: 'wasp_drone', count: 2 },
    ],
  },
];

export function getWaveDefinition(waveNumber: number): WaveDefinition {
  if (waveNumber >= 1 && waveNumber <= CAMPAIGN_WAVES.length) {
    return CAMPAIGN_WAVES[waveNumber - 1];
  }
  const endlessTier = Math.max(1, waveNumber - CAMPAIGN_WAVES.length);
  const isBossWave = endlessTier % 2 === 1;
  return {
    waveNumber,
    name: isBossWave
      ? `ENDLESS APEX // TIER ${endlessTier}`
      : `ENDLESS OVERDRIVE // TIER ${endlessTier}`,
    subtext: isBossWave
      ? 'ELITE RESONANCE COMMANDER + ESCALATED BREACH FORCE'
      : 'HIGH-INTENSITY COMBINED ARMS ESCALATION',
    isBossWave,
    maxAttackTokens: 3,
    hpScale: Number((1.25 + endlessTier * 0.1).toFixed(2)),
    entries: [
      ...(isBossWave ? [{ type: 'obelisk_warden' as EnemyType, count: 1 }] : []),
      { type: 'striker_01', count: 3 + Math.min(3, endlessTier) },
      { type: 'aegis_v', count: 2 + Math.floor(endlessTier / 2) },
      { type: 'stalker_x', count: 2 + Math.min(2, endlessTier) },
      { type: 'specter_9', count: 2 },
      { type: 'wasp_drone', count: 2 + Math.min(3, endlessTier) },
    ],
  };
}

export function getWaveTotalHostiles(def: WaveDefinition): number {
  return def.entries.reduce((sum, e) => sum + e.count, 0);
}
