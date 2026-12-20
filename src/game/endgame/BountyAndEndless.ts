import type {
  BossId,
  BountyContractConfig,
  BountyMutatorDef,
  BountyMutatorId,
  EndlessBossMilestoneSpec,
} from '../../types/boss';
import type { SectorId } from '../../types/campaign';
import type { EnemyType } from '../../types/game';

export const BOUNTY_MUTATOR_ORDER: BountyMutatorId[] = [
  'GLASS_CANNON',
  'ELITE_SURGE',
  'CHRONO_STORM',
  'SHATTER_FRENZY',
];

export const MAX_ACTIVE_MUTATORS = 3;
export const MAX_BOUNTY_MULTIPLIER = 3.5;

export const BOUNTY_MUTATORS: Record<BountyMutatorId, BountyMutatorDef> = {
  GLASS_CANNON: {
    id: 'GLASS_CANNON',
    name: 'GLASS CANNON',
    shortTag: '+0.75X',
    multiplierBonus: 0.75,
    accentHex: '#FF1E42',
    summary: 'Player & hostiles deal +50% damage.',
    details: 'Hyper-lethal kinetic firefights. Every mistake punishes, every precision shot vaporizes.',
  },
  ELITE_SURGE: {
    id: 'ELITE_SURGE',
    name: 'ELITE SURGE',
    shortTag: '+0.85X',
    multiplierBonus: 0.85,
    accentHex: '#FFB800',
    summary: '+3 Hostile Levels & elite squad upgrades.',
    details: 'Standard troopers are upgraded into AEGIS-V, STALKER-X, SPECTER-9, and OBELISK-WARDEN frames.',
  },
  CHRONO_STORM: {
    id: 'CHRONO_STORM',
    name: 'CHRONO STORM',
    shortTag: '+0.65X',
    multiplierBonus: 0.65,
    accentHex: '#00F0FF',
    summary: 'Focus drains 30% faster; kills grant +40% Focus & +25% speed.',
    details: 'High-tempo flow state mutator rewarding chain executions with continuous time-dilation momentum.',
  },
  SHATTER_FRENZY: {
    id: 'SHATTER_FRENZY',
    name: 'SHATTER FRENZY',
    shortTag: '+0.50X',
    multiplierBonus: 0.5,
    accentHex: '#C084FC',
    summary: 'Hostiles detonate into volatile crystal shrapnel on death.',
    details: 'Death detonations damage nearby enemies (65 dmg) and punish close-range overextension (24 dmg to player within 4.4m).',
  },
};

export interface ActiveMutatorModifiers {
  mutators: BountyMutatorId[];
  rewardMultiplier: number;
  playerDamageMult: number;
  enemyDamageMult: number;
  enemyLevelBonus: number;
  eliteUpgradeActive: boolean;
  chronoDrainMult: number;
  chronoKillEnergyBonus: number;
  chronoKillSpeedBoostMult: number;
  chronoKillSpeedDurationSec: number;
  shatterFrenzyActive: boolean;
  shatterFrenzyRadius: number;
  shatterFrenzyEnemyDamage: number;
  shatterFrenzyPlayerDamage: number;
}

export function sanitizeMutatorList(mutators: BountyMutatorId[]): BountyMutatorId[] {
  const unique: BountyMutatorId[] = [];
  for (const m of mutators) {
    if (m in BOUNTY_MUTATORS && !unique.includes(m)) {
      unique.push(m);
      if (unique.length >= MAX_ACTIVE_MUTATORS) break;
    }
  }
  return unique;
}

export function computeBountyRewardMultiplier(
  enabled: boolean,
  mutators: BountyMutatorId[]
): number {
  if (!enabled) return 1.0;
  const clean = sanitizeMutatorList(mutators);
  // Base Bounty Contract bonus (+0.25x) + stacked mutator multipliers, capped at 3.5x
  let mult = 1.25;
  for (const id of clean) {
    mult += BOUNTY_MUTATORS[id].multiplierBonus;
  }
  return Math.min(MAX_BOUNTY_MULTIPLIER, Number(mult.toFixed(2)));
}

export function createBountyContractConfig(
  sectorId: SectorId,
  enabled: boolean,
  mutators: BountyMutatorId[]
): BountyContractConfig {
  const clean = enabled ? sanitizeMutatorList(mutators) : [];
  return {
    enabled,
    sectorId,
    mutators: clean,
    rewardMultiplier: computeBountyRewardMultiplier(enabled, clean),
    bonusPrismCore: enabled && clean.length >= 1,
  };
}

export function computeActiveMutatorModifiers(
  mutators: BountyMutatorId[],
  bountyBaseEnabled = false
): ActiveMutatorModifiers {
  const clean = sanitizeMutatorList(mutators);
  const hasGlass = clean.includes('GLASS_CANNON');
  const hasElite = clean.includes('ELITE_SURGE');
  const hasChrono = clean.includes('CHRONO_STORM');
  const hasFrenzy = clean.includes('SHATTER_FRENZY');

  let rewardMult = bountyBaseEnabled ? 1.25 : 1.0;
  for (const id of clean) {
    rewardMult += BOUNTY_MUTATORS[id].multiplierBonus;
  }
  rewardMult = Math.min(MAX_BOUNTY_MULTIPLIER, Number(rewardMult.toFixed(2)));

  return {
    mutators: clean,
    rewardMultiplier: rewardMult,
    playerDamageMult: hasGlass ? 1.5 : 1.0,
    enemyDamageMult: hasGlass ? 1.5 : 1.0,
    enemyLevelBonus: hasElite ? 3 : 0,
    eliteUpgradeActive: hasElite,
    chronoDrainMult: hasChrono ? 1.3 : 1.0,
    chronoKillEnergyBonus: hasChrono ? 40 : 0,
    chronoKillSpeedBoostMult: hasChrono ? 1.25 : 1.0,
    chronoKillSpeedDurationSec: hasChrono ? 4.5 : 0,
    shatterFrenzyActive: hasFrenzy,
    shatterFrenzyRadius: 4.4,
    shatterFrenzyEnemyDamage: 65,
    shatterFrenzyPlayerDamage: 24,
  };
}

/**
 * Upgrades standard squad enemy types when ELITE_SURGE mutator is active.
 */
export function applyEliteSurgeEnemyUpgrade(type: EnemyType, index: number): EnemyType {
  if (type === 'striker_01') {
    if (index % 3 === 0) return 'aegis_v';
    if (index % 3 === 1) return 'stalker_x';
    return 'specter_9';
  }
  if (type === 'wasp_drone' && index % 2 === 1) {
    return 'specter_9';
  }
  if (type === 'aegis_v' && index % 4 === 3) {
    return 'obelisk_warden';
  }
  return type;
}

/**
 * Pure Endless Proving Grounds boss milestone resolver (Wave 5, 10, 15, 20...).
 */
export function getEndlessBossMilestone(waveNumber: number): EndlessBossMilestoneSpec | null {
  if (waveNumber <= 0 || waveNumber % 5 !== 0) return null;

  const tier = Math.floor(waveNumber / 5);
  if (tier === 1) {
    return {
      wave: waveNumber,
      bossIds: ['WARDEN_ALPHA'],
      overclocked: false,
      headline: `WAVE ${String(waveNumber).padStart(2, '0')} // APEX MILESTONE: WARDEN-ALPHA`,
      subtext: 'CONTAINMENT JUGGERNAUT DEPLOYED — SHATTER ARMOR PLATES FOR STAGGER BREAK',
      shardJackpot: 650,
      xpJackpot: 550,
      prismCoreJackpot: 1,
      escortTypes: ['stalker_x', 'wasp_drone'],
    };
  }
  if (tier === 2) {
    return {
      wave: waveNumber,
      bossIds: ['MIRROR_TWIN'],
      overclocked: false,
      headline: `WAVE ${String(waveNumber).padStart(2, '0')} // APEX MILESTONE: MIRROR-TWIN`,
      subtext: 'VANGUARD-6 DUELIST ACTIVE — USE CHRONO-FOCUS TO COUNTER BLITZ RUSH',
      shardJackpot: 1100,
      xpJackpot: 950,
      prismCoreJackpot: 2,
      escortTypes: ['specter_9', 'wasp_drone'],
    };
  }
  // Wave 15, 20, 25+: Rotating Dual-Boss / Overclocked Warden + Mirror-Twin escalations!
  const dual = tier >= 3;
  return {
    wave: waveNumber,
    bossIds: dual ? ['WARDEN_ALPHA', 'MIRROR_TWIN'] : ['WARDEN_ALPHA'],
    overclocked: true,
    headline: `WAVE ${String(waveNumber).padStart(2, '0')} // OVERCLOCKED DUAL-APEX PROTOCOL`,
    subtext: 'WARDEN-ALPHA & MIRROR-TWIN SIMULTANEOUS INSERTION — MAXIMUM CORE JACKPOT',
    shardJackpot: 1400 + (tier - 2) * 450,
    xpJackpot: 1200 + (tier - 2) * 350,
    prismCoreJackpot: 2 + Math.min(3, tier - 2),
    escortTypes: ['aegis_v', 'wasp_drone'],
  };
}

export function getNextEndlessBossWave(currentWave: number): number {
  const safe = Math.max(0, Math.floor(currentWave));
  return Math.floor(safe / 5) * 5 + 5;
}

export function getEndlessEnemyLevel(waveNumber: number, eliteLevelBonus = 0): number {
  // Smoothly scales beyond Wave 5 up through LV 25+
  const base = Math.min(28, 1 + Math.floor(waveNumber * 1.35));
  return base + eliteLevelBonus;
}

/**
 * Pure Boss Phase & Stagger calculation helpers (unit-tested in core.test.ts).
 */
export function evaluateBossPhase(
  bossId: BossId,
  hp: number,
  maxHp: number,
  currentPhase: 1 | 2 | 3
): 1 | 2 | 3 {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (bossId === 'WARDEN_ALPHA') {
    return ratio <= 0.5 ? 2 : Math.max(currentPhase, 1) as 1 | 2;
  }
  if (bossId === 'MIRROR_TWIN') {
    return ratio <= 0.55 ? 2 : Math.max(currentPhase, 1) as 1 | 2;
  }
  // ARCHITECT_ZERO (3 phases: 100->66->33->0)
  if (ratio <= 0.33) return 3;
  if (ratio <= 0.66) return Math.max(currentPhase, 2) as 2 | 3;
  return currentPhase;
}

export function accumulateBossStagger(
  currentStagger: number,
  addAmount: number,
  alreadyStaggered: boolean
): { stagger: number; triggeredBreak: boolean } {
  if (alreadyStaggered || addAmount <= 0) {
    return { stagger: currentStagger, triggeredBreak: false };
  }
  const next = Math.min(100, currentStagger + addAmount);
  if (next >= 100) {
    return { stagger: 100, triggeredBreak: true };
  }
  return { stagger: next, triggeredBreak: false };
}

export function resolveBossIdFromHook(hookId: string): BossId {
  const low = hookId.toLowerCase();
  if (low.includes('mirror')) return 'MIRROR_TWIN';
  if (low.includes('architect')) return 'ARCHITECT_ZERO';
  return 'WARDEN_ALPHA';
}
