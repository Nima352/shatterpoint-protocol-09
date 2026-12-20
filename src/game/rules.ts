import type {
  BenchmarkReport,
  GraphicsSettings,
  MovementMode,
  QualityPreset,
  StyleRank,
  WeaponConfig,
  WeaponId,
} from '../types/game';

export const WEAPON_ORDER: WeaponId[] = [
  'k9_spectre',
  'vx47_carbine',
  'm88_shardbreaker',
  'rail_lance',
  'prism_launcher',
];

export const WEAPON_CONFIGS: Record<WeaponId, WeaponConfig> = {
  k9_spectre: {
    id: 'k9_spectre',
    slot: 1,
    name: 'K-9 SPECTRE',
    shortName: 'K-9',
    designation: 'SIDEARM // SEMI-AUTO',
    role: 'High-Precision Kinetic',
    fireMode: 'semi',
    crosshairStyle: 'classic',
    rpm: 460,
    damage: 42,
    pellets: 1,
    headshotMultiplier: 2.35,
    magSize: 15,
    reserveMax: 120,
    reloadTime: 1.2,
    adsFovDelta: 12,
    hipSpread: 0.011,
    adsSpread: 0.0018,
    recoilPitch: 0.032,
    recoilYaw: 0.008,
    recoilKickZ: 0.055,
    accentColor: '#00F0FF',
    tracerColor: 0x00f0ff,
  },
  vx47_carbine: {
    id: 'vx47_carbine',
    slot: 2,
    name: 'VX-47 PULSE CARBINE',
    shortName: 'VX-47',
    designation: 'CARBINE // FULL-AUTO',
    role: 'Tactical Holo Assault',
    fireMode: 'auto',
    crosshairStyle: 'classic',
    rpm: 680,
    damage: 34,
    pellets: 1,
    headshotMultiplier: 2.1,
    magSize: 30,
    reserveMax: 210,
    reloadTime: 1.8,
    adsFovDelta: 18,
    hipSpread: 0.019,
    adsSpread: 0.0032,
    recoilPitch: 0.024,
    recoilYaw: 0.012,
    recoilKickZ: 0.048,
    accentColor: '#FF1E42',
    tracerColor: 0xff3b5c,
  },
  m88_shardbreaker: {
    id: 'm88_shardbreaker',
    slot: 3,
    name: 'M88 SHARD-BREAKER',
    shortName: 'M88',
    designation: 'SHOTGUN // PUMP-ACTION',
    role: '10-Pellet Breach Scatter',
    fireMode: 'semi',
    crosshairStyle: 'shotgun',
    rpm: 109, // ~0.55s pump cycle
    damage: 22, // per pellet x 10 = 220 max close burst
    pellets: 10,
    headshotMultiplier: 1.65,
    magSize: 8,
    reserveMax: 48,
    reloadTime: 0.42, // per shell interruptible reload
    shellByShellReload: true,
    adsFovDelta: 10,
    hipSpread: 0.068,
    adsSpread: 0.042,
    recoilPitch: 0.072,
    recoilYaw: 0.018,
    recoilKickZ: 0.105,
    accentColor: '#FFB800',
    tracerColor: 0xffb84d,
  },
  rail_lance: {
    id: 'rail_lance',
    slot: 4,
    name: 'RAIL-LANCE MK.IV',
    shortName: 'RAIL-IV',
    designation: 'EM RAIL SNIPER // CHARGE',
    role: 'Piercing Ionized Hyper-Slug',
    fireMode: 'charge',
    crosshairStyle: 'rail',
    rpm: 75,
    damage: 165,
    pellets: 1,
    headshotMultiplier: 2.5,
    magSize: 5,
    reserveMax: 25,
    reloadTime: 2.1,
    adsFovDelta: 52,
    adsTargetFov: 38,
    hipSpread: 0.014,
    adsSpread: 0.0006,
    recoilPitch: 0.088,
    recoilYaw: 0.01,
    recoilKickZ: 0.115,
    accentColor: '#00F0FF',
    tracerColor: 0x00f0ff,
  },
  prism_launcher: {
    id: 'prism_launcher',
    slot: 5,
    name: 'PRISM-ARC LAUNCHER',
    shortName: 'PRISM-4',
    designation: 'LAUNCHER // 4-CHAMBER DRUM',
    role: 'Concussive Resonance Blast',
    fireMode: 'projectile',
    crosshairStyle: 'launcher',
    rpm: 115,
    damage: 145,
    pellets: 1,
    headshotMultiplier: 1.25,
    magSize: 4,
    reserveMax: 24,
    reloadTime: 2.25,
    adsFovDelta: 14,
    hipSpread: 0.012,
    adsSpread: 0.004,
    recoilPitch: 0.064,
    recoilYaw: 0.012,
    recoilKickZ: 0.095,
    accentColor: '#FF1E42',
    tracerColor: 0xff5a36,
  },
};

export const QUALITY_PRESET_TABLE: Record<
  QualityPreset,
  Pick<
    GraphicsSettings,
    | 'bloomEnabled'
    | 'bloomIntensity'
    | 'shadowResolution'
    | 'filmGrainAndChromatic'
    | 'volumetricShafts'
    | 'maxShards'
    | 'dprCap'
  >
> = {
  LOW: {
    bloomEnabled: false,
    bloomIntensity: 0.0,
    shadowResolution: 512,
    filmGrainAndChromatic: false,
    volumetricShafts: false,
    maxShards: 320,
    dprCap: 1.0,
  },
  HIGH: {
    bloomEnabled: true,
    bloomIntensity: 0.48,
    shadowResolution: 1024,
    filmGrainAndChromatic: true,
    volumetricShafts: true,
    maxShards: 700,
    dprCap: 1.5,
  },
  ULTRA: {
    bloomEnabled: true,
    bloomIntensity: 0.65,
    shadowResolution: 2048,
    filmGrainAndChromatic: true,
    volumetricShafts: true,
    maxShards: 1000,
    dprCap: 2.0,
  },
  OVERDRIVE_RTX: {
    bloomEnabled: true,
    bloomIntensity: 0.8,
    shadowResolution: 4096,
    filmGrainAndChromatic: true,
    volumetricShafts: true,
    maxShards: 1200,
    dprCap: 2.0,
  },
};

export function createDefaultSettings(preset: QualityPreset = 'ULTRA'): GraphicsSettings {
  const tier = QUALITY_PRESET_TABLE[preset];
  return {
    preset,
    resolutionScale: preset === 'LOW' ? 0.75 : preset === 'OVERDRIVE_RTX' ? 1.5 : 1.0,
    fov: 90,
    mouseSensitivity: 1.0,
    adsSensitivityMult: 0.68,
    invertY: false,
    adsMode: 'hold',
    crouchMode: 'hold',
    screenShakeIntensity: 1.0,
    masterVolume: 0.78,
    sfxVolume: 0.88,
    ambientVolume: 0.42,
    musicVolume: 0.58,
    adaptiveMusicEnabled: true,
    commsVolume: 0.85,
    spatialAudioEnabled: true,
    headbobEnabled: true,
    damageNumbersEnabled: true,
    telemetryFeedEnabled: true,
    crosshairPreset: 'DYNAMIC',
    crosshairColor: 'WHITE',
    ...tier,
  };
}

export function computeBenchmarkReport(input: {
  frameTimesMs: number[];
  peakDrawCalls: number;
  peakTriangles: number;
  durationSec: number;
  preset: QualityPreset;
  resolutionScale: number;
  gpuRenderer: string;
  sectorCode: string;
}): BenchmarkReport {
  const samples = input.frameTimesMs.filter((ms) => Number.isFinite(ms) && ms > 0.1);
  if (samples.length === 0) {
    return {
      avgFps: 60,
      onePercentLowFps: 60,
      minFrameMs: 16.6,
      maxFrameMs: 16.6,
      peakDrawCalls: input.peakDrawCalls,
      peakTriangles: input.peakTriangles,
      totalFrames: 0,
      durationSec: Number(input.durationSec.toFixed(1)),
      preset: input.preset,
      resolutionScale: input.resolutionScale,
      gpuRenderer: input.gpuRenderer,
      sectorCode: input.sectorCode,
      timestamp: new Date().toISOString(),
    };
  }

  let sum = 0;
  let minMs = Infinity;
  let maxMs = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sum += v;
    if (v < minMs) minMs = v;
    if (v > maxMs) maxMs = v;
  }
  const avgMs = sum / samples.length;
  const rawAvgFps = 1000 / Math.max(0.5, avgMs);
  const avgFps = rawAvgFps < 10 ? Number(rawAvgFps.toFixed(1)) : Math.round(rawAvgFps);

  // 1% Low FPS = average of the slowest 1% of frames (highest frame times)
  const sortedDesc = [...samples].sort((a, b) => b - a);
  const onePctCount = Math.max(1, Math.ceil(sortedDesc.length * 0.01));
  let worstSum = 0;
  for (let i = 0; i < onePctCount; i++) {
    worstSum += sortedDesc[i];
  }
  const worstAvgMs = worstSum / onePctCount;
  const rawLowFps = 1000 / Math.max(0.5, worstAvgMs);
  const roundedLowFps = rawLowFps < 10 ? Number(rawLowFps.toFixed(1)) : Math.round(rawLowFps);
  const onePercentLowFps = Math.min(avgFps, roundedLowFps);

  return {
    avgFps,
    onePercentLowFps,
    minFrameMs: Number(minMs.toFixed(2)),
    maxFrameMs: Number(maxMs.toFixed(2)),
    peakDrawCalls: input.peakDrawCalls,
    peakTriangles: input.peakTriangles,
    totalFrames: samples.length,
    durationSec: Number(input.durationSec.toFixed(1)),
    preset: input.preset,
    resolutionScale: input.resolutionScale,
    gpuRenderer: input.gpuRenderer,
    sectorCode: input.sectorCode,
    timestamp: new Date().toISOString(),
  };
}

export function applyPresetToSettings(
  current: GraphicsSettings,
  preset: QualityPreset
): GraphicsSettings {
  const tier = QUALITY_PRESET_TABLE[preset];
  return {
    ...current,
    preset,
    ...tier,
  };
}

export interface DamageCalculationInput {
  weapon: WeaponConfig;
  isWeakpoint: boolean;
  distance: number;
  chargeLevel?: number; // 0..1 for Rail-Lance
  cryoBrittle?: boolean; // 2.0x shatter damage when frozen
}

export function calculateBallisticDamage(input: DamageCalculationInput): number {
  const falloffStart =
    input.weapon.id === 'm88_shardbreaker'
      ? 11
      : input.weapon.id === 'k9_spectre'
        ? 28
        : input.weapon.id === 'rail_lance'
          ? 90
          : 42;
  const falloffSlope = input.weapon.id === 'm88_shardbreaker' ? 0.032 : 0.012;
  const minFalloff = input.weapon.id === 'm88_shardbreaker' ? 0.35 : 0.65;

  const falloffFactor =
    input.distance <= falloffStart
      ? 1.0
      : Math.max(minFalloff, 1.0 - (input.distance - falloffStart) * falloffSlope);

  const chargeScale =
    input.weapon.id === 'rail_lance'
      ? Math.max(0.35, Math.min(1.0, input.chargeLevel ?? 1.0))
      : 1.0;

  const critMult = input.isWeakpoint ? input.weapon.headshotMultiplier : 1.0;
  const cryoMult = input.cryoBrittle ? 2.0 : 1.0;

  return Math.round(input.weapon.damage * chargeScale * critMult * falloffFactor * cryoMult);
}

export function isRailPiercingShot(chargeLevel: number): boolean {
  return chargeLevel >= 0.75;
}

export type ConcreteDamageStage = 'intact' | 'fractured' | 'shattered';

export function getConcreteDamageStage(hp: number, maxHp: number): ConcreteDamageStage {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio <= 0.3) return 'shattered';
  if (ratio <= 0.64) return 'fractured';
  return 'intact';
}

export interface KillStyleContext {
  basePoints: number;
  isWeakpoint: boolean;
  movementMode: MovementMode;
  chronoActive: boolean;
  cryoBrittle?: boolean;
  pierceCount?: number;
  currentMultiplier: number;
}

export interface KillStyleResult {
  label: string;
  points: number;
  color: 'white' | 'crimson' | 'cyan' | 'gold';
  nextMultiplier: number;
}

export function evaluateKillStyle(ctx: KillStyleContext): KillStyleResult {
  const nextMultiplier = Math.min(8, Number((ctx.currentMultiplier + 0.5).toFixed(1)));
  let bonus = 0;
  let label = 'PRISM SHATTER';
  let color: 'white' | 'crimson' | 'cyan' | 'gold' = 'white';

  if ((ctx.pierceCount ?? 0) >= 2) {
    bonus += 320;
    label = 'PIERCE MULTI-SHATTER';
    color = 'cyan';
  } else if (ctx.cryoBrittle) {
    bonus += 220;
    label = ctx.isWeakpoint ? 'CRYO CRIT SHATTER' : 'CRYO SHATTER';
    color = 'cyan';
  } else if (ctx.movementMode === 'wallrun') {
    bonus += 250;
    label = ctx.isWeakpoint ? 'WALL-RUN CRIT' : 'WALL-RUN SHATTER';
    color = ctx.isWeakpoint ? 'crimson' : 'cyan';
  } else if (ctx.movementMode === 'slide') {
    bonus += 150;
    label = ctx.isWeakpoint ? 'SLIDE HEADSHOT' : 'SLIDE SHATTER';
    color = ctx.isWeakpoint ? 'crimson' : 'gold';
  } else if (ctx.chronoActive) {
    bonus += 120;
    label = ctx.isWeakpoint ? 'CHRONO CRIT' : 'FOCUS SHATTER';
    color = 'cyan';
  } else if (ctx.isWeakpoint) {
    bonus += 100;
    label = 'WEAKPOINT CRIT';
    color = 'crimson';
  } else if (ctx.movementMode === 'air') {
    bonus += 100;
    label = 'AIRBORNE SHATTER';
    color = 'gold';
  }

  const totalPoints = Math.round((ctx.basePoints + bonus) * ctx.currentMultiplier);
  return {
    label,
    points: totalPoints,
    color,
    nextMultiplier,
  };
}

export function stepChronoEnergy(
  energy: number,
  active: boolean,
  realDt: number
): { energy: number; active: boolean; targetTimeScale: number } {
  const DRAIN_PER_SEC = 24;
  const REGEN_PER_SEC = 14;
  if (active) {
    const next = Math.max(0, energy - DRAIN_PER_SEC * realDt);
    if (next <= 0.5) {
      return { energy: 0, active: false, targetTimeScale: 1.0 };
    }
    return { energy: next, active: true, targetTimeScale: 0.25 };
  }
  const next = Math.min(100, energy + REGEN_PER_SEC * realDt);
  return { energy: next, active: false, targetTimeScale: 1.0 };
}

export function computeReloadTransfer(
  currentAmmo: number,
  magSize: number,
  reserve: number
): { ammo: number; reserve: number } {
  const needed = Math.max(0, magSize - currentAmmo);
  const transfer = Math.min(needed, reserve);
  return {
    ammo: currentAmmo + transfer,
    reserve: reserve - transfer,
  };
}

// --- PHASE 3: STYLE RANK (D -> APEX) & PLAYER SURVIVABILITY RULES ---

export interface StyleRankSpec {
  rank: StyleRank;
  minPoints: number;
  shardMultiplier: number;
  decayPerSec: number;
  siphonShield: number;
  siphonHealth: number;
}

export const STYLE_RANK_TABLE: StyleRankSpec[] = [
  { rank: 'D', minPoints: 0, shardMultiplier: 1.0, decayPerSec: 18, siphonShield: 4, siphonHealth: 2 },
  { rank: 'C', minPoints: 220, shardMultiplier: 1.35, decayPerSec: 32, siphonShield: 6, siphonHealth: 3 },
  { rank: 'B', minPoints: 560, shardMultiplier: 1.75, decayPerSec: 46, siphonShield: 8, siphonHealth: 5 },
  { rank: 'A', minPoints: 1050, shardMultiplier: 2.25, decayPerSec: 64, siphonShield: 12, siphonHealth: 8 },
  { rank: 'S', minPoints: 1750, shardMultiplier: 2.85, decayPerSec: 88, siphonShield: 15, siphonHealth: 11 },
  { rank: 'SS', minPoints: 2650, shardMultiplier: 3.4, decayPerSec: 118, siphonShield: 18, siphonHealth: 14 },
  { rank: 'APEX', minPoints: 3800, shardMultiplier: 4.0, decayPerSec: 155, siphonShield: 22, siphonHealth: 18 },
];

export const STYLE_RANK_ORDER: StyleRank[] = ['D', 'C', 'B', 'A', 'S', 'SS', 'APEX'];

export function getStyleRankInfo(points: number): {
  rank: StyleRank;
  progress: number;
  shardMultiplier: number;
  decayPerSec: number;
  siphonShield: number;
  siphonHealth: number;
} {
  const clamped = Math.max(0, points);
  let idx = 0;
  for (let i = STYLE_RANK_TABLE.length - 1; i >= 0; i--) {
    if (clamped >= STYLE_RANK_TABLE[i].minPoints) {
      idx = i;
      break;
    }
  }
  const cur = STYLE_RANK_TABLE[idx];
  const next = STYLE_RANK_TABLE[idx + 1];
  const progress = next
    ? Math.max(0, Math.min(1, (clamped - cur.minPoints) / (next.minPoints - cur.minPoints)))
    : Math.max(0.2, Math.min(1, (clamped - cur.minPoints) / 900));
  return {
    rank: cur.rank,
    progress,
    shardMultiplier: cur.shardMultiplier,
    decayPerSec: cur.decayPerSec,
    siphonShield: cur.siphonShield,
    siphonHealth: cur.siphonHealth,
  };
}

export function stepStylePoints(points: number, realDt: number): number {
  if (points <= 0) return 0;
  const info = getStyleRankInfo(points);
  return Math.max(0, points - info.decayPerSec * realDt);
}

export function computeStyleAward(
  basePoints: number,
  weaponId: WeaponId,
  lastKillWeaponId: WeaponId | null
): { points: number; varietyBonus: boolean } {
  const varietyBonus = lastKillWeaponId !== null && lastKillWeaponId !== weaponId;
  const mult = varietyBonus ? 1.25 : 1.0;
  return {
    points: Math.round(basePoints * mult),
    varietyBonus,
  };
}

export function compareStyleRank(a: StyleRank, b: StyleRank): number {
  return STYLE_RANK_ORDER.indexOf(a) - STYLE_RANK_ORDER.indexOf(b);
}

export const PLAYER_MAX_SHIELD = 100;
export const PLAYER_MAX_HEALTH = 100;
export const SHIELD_REGEN_DELAY_SEC = 3.8;
export const SHIELD_REGEN_PER_SEC = 22;

export function applyIncomingPlayerDamage(
  shield: number,
  health: number,
  damage: number
): { shield: number; health: number; shieldBroken: boolean; died: boolean } {
  const dmg = Math.max(0, damage);
  const hadShield = shield > 0;
  const shieldAbsorb = Math.min(shield, dmg);
  const nextShield = Math.max(0, shield - shieldAbsorb);
  const overflow = dmg - shieldAbsorb;
  const nextHealth = Math.max(0, health - overflow);
  return {
    shield: nextShield,
    health: nextHealth,
    shieldBroken: hadShield && nextShield <= 0,
    died: nextHealth <= 0,
  };
}

export function stepPlayerVitals(
  shield: number,
  maxShield: number,
  regenDelayTimer: number,
  realDt: number
): { shield: number; regenDelayTimer: number; startedRecharging: boolean } {
  if (shield >= maxShield) {
    return { shield: maxShield, regenDelayTimer: 0, startedRecharging: false };
  }
  if (regenDelayTimer > 0) {
    const nextDelay = Math.max(0, regenDelayTimer - realDt);
    return {
      shield,
      regenDelayTimer: nextDelay,
      startedRecharging: nextDelay === 0 && regenDelayTimer > 0,
    };
  }
  const nextShield = Math.min(maxShield, shield + SHIELD_REGEN_PER_SEC * realDt);
  return {
    shield: nextShield,
    regenDelayTimer: 0,
    startedRecharging: false,
  };
}
