import type { SectorId } from './campaign';
import type { EnemyType } from './game';

export type BossId = 'WARDEN_ALPHA' | 'MIRROR_TWIN' | 'ARCHITECT_ZERO';

export interface BossPhaseConfig {
  phase: 1 | 2 | 3;
  name: string;
  hpThresholdRatio: number; // Triggers when hp/maxHp drops <= threshold
  commsId?: string;
}

export interface BossAttackTelegraph {
  id: string;
  label: string;
  accent: 'crimson' | 'cyan' | 'gold' | 'white';
  remainingSec: number;
  totalSec: number;
}

export interface BossTelemetry {
  active: boolean;
  bossId: BossId;
  codeName: string;
  subtitle: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  level: number;
  phase: 1 | 2 | 3;
  totalPhases: 2 | 3;
  phaseName: string;
  stagger: number; // 0..100
  isStaggered: boolean;
  staggerRemainingSec: number;
  invulnerable: boolean;
  accent: 'crimson' | 'cyan' | 'gold';
  telegraphWarning: string | null;
  telegraphAccent: 'crimson' | 'cyan' | 'gold' | 'white';
  worldPosition: { x: number; y: number; z: number };
}

export interface BossHitResult {
  hit: boolean;
  damageDealt: number;
  wasCrit: boolean;
  wasArmorPlate: boolean;
  armorPlateDestroyed: boolean;
  wasAnchorOrPylon: boolean;
  anchorDestroyed: boolean;
  wasBlocked: boolean;
  staggerAdded: number;
  triggeredStaggerBreak: boolean;
  triggeredChronoCounter: boolean;
  triggeredNovaInterrupt: boolean;
  phaseTransitionedTo: number | null;
  killed: boolean;
  hitPoint: { x: number; y: number; z: number };
}

export type BountyMutatorId =
  | 'GLASS_CANNON'
  | 'ELITE_SURGE'
  | 'CHRONO_STORM'
  | 'SHATTER_FRENZY';

export interface BountyMutatorDef {
  id: BountyMutatorId;
  name: string;
  shortTag: string;
  multiplierBonus: number; // e.g., +0.75x
  accentHex: string;
  summary: string;
  details: string;
}

export interface BountyContractConfig {
  enabled: boolean;
  sectorId: SectorId;
  mutators: BountyMutatorId[];
  rewardMultiplier: number; // 1.0 .. 3.5
  bonusPrismCore: boolean;
}

export interface EndlessRunState {
  active: boolean;
  waveNumber: number;
  score: number;
  mutators: BountyMutatorId[];
  rewardMultiplier: number;
  bossMilestonesCleared: number;
  nextBossMilestoneWave: number;
  activeMilestoneBossName: string | null;
}

export interface EndlessBossMilestoneSpec {
  wave: number;
  bossIds: BossId[];
  overclocked: boolean;
  headline: string;
  subtext: string;
  shardJackpot: number;
  xpJackpot: number;
  prismCoreJackpot: number;
  escortTypes: EnemyType[];
}
