import type {
  DeathSummary,
  EnemyKillEvent,
  EnemyType,
  MovementMode,
  StyleEvent,
  StyleRank,
  WeaponId,
} from '../types/game';
import {
  PLAYER_MAX_HEALTH,
  PLAYER_MAX_SHIELD,
  SHIELD_REGEN_DELAY_SEC,
  applyIncomingPlayerDamage,
  compareStyleRank,
  computeStyleAward,
  getStyleRankInfo,
  stepPlayerVitals,
  stepStylePoints,
} from './rules';
import type { ContractTierId } from '../types/progression';
import { CONTRACT_DEFINITIONS, getWaveEnemyLevel } from './rpg/ProgressionSystem';
import { getWaveDefinition, getWaveTotalHostiles, type WaveDefinition } from './ai/EnemyTypes';

import type { BountyMutatorId, EndlessBossMilestoneSpec } from '../types/boss';
import {
  computeActiveMutatorModifiers,
  getEndlessBossMilestone,
  getEndlessEnemyLevel,
} from './endgame/BountyAndEndless';

export interface CombatDirectorCallbacks {
  onSpawnWave: (wave: WaveDefinition, enemyLevel: number) => number;
  onSpawnEndlessBossMilestone?: (spec: EndlessBossMilestoneSpec, enemyLevel: number) => void;
  onBetweenWaveBreather: (clearedWaveNumber: number, contractId: ContractTierId) => void;
  onWaveHorn: (isBossWave: boolean) => void;
  onPlayerDamagedAudio: (shieldBroken: boolean) => void;
  onShieldBroken?: () => void;
  onShieldRechargeAudio: () => void;
  onLowHealthHeartbeat: () => void;
  onPlayerDied: (summary: DeathSummary) => void;
  onPushStyleFeed: (event: Omit<StyleEvent, 'id' | 'createdAt'>) => void;
}

export class CombatDirector {
  private callbacks: CombatDirectorCallbacks;
  private enemyKillListeners: Array<(ev: EnemyKillEvent) => void> = [];

  // Player Survivability (scales dynamically with Operative Level +4 Shield / +4 HP per level!)
  public shield = PLAYER_MAX_SHIELD;
  public maxShield = PLAYER_MAX_SHIELD;
  public health = PLAYER_MAX_HEALTH;
  public maxHealth = PLAYER_MAX_HEALTH;
  public activeContractId: ContractTierId = 'standard';
  private regenDelayTimer = 0;
  public shieldBrokenFlash = 0; // 0..1
  private heartbeatTimer = 0;

  // Directional Damage Indicator (0.7s fade)
  private lastAttackerPos: { x: number; z: number } | null = null;
  public damageIndicatorAlpha = 0;
  public damageIndicatorAngle: number | null = null;

  // Style Rank (D -> APEX)
  public stylePoints = 0;
  public styleRank: StyleRank = 'D';
  public styleRankProgress = 0;
  public shardDropMultiplier = 1.0;
  private lastKillWeaponId: WeaponId | null = null;
  private peakStyleRank: StyleRank = 'D';

  // Wave Simulation & Phase 6 Endless Protocol State
  public waveActive = false;
  public endlessModeActive = false;
  public activeMutators: BountyMutatorId[] = [];
  public mutatorRewardMultiplier = 1.0;
  public waveNumber = 0;
  public waveName = 'STANDBY';
  public waveEnemiesTotal = 0;
  public waveIntermissionSec = 0;
  public waveBannerText: string | null = null;
  public waveBannerSubtext: string | null = null;
  private waveBannerTimer = 0;
  private breatherTriggered = false;

  // Run & Session RPG Progression (Phase 4 Ready)
  public sessionXP = 0;
  public bestWaveReached = 0;
  private runKills = 0;
  private runShotsFired = 0;
  private runShotsHit = 0;
  private runShardsEarned = 0;
  private runXpEarned = 0;
  private runSurvivalTimeSec = 0;
  public deathSummary: DeathSummary | null = null;
  public playerDead = false;

  constructor(callbacks: CombatDirectorCallbacks, initialSessionXP = 0, bestWaveReached = 0) {
    this.callbacks = callbacks;
    this.sessionXP = initialSessionXP;
    this.bestWaveReached = bestWaveReached;
  }

  public onEnemyKilledHook(listener: (ev: EnemyKillEvent) => void): () => void {
    this.enemyKillListeners.push(listener);
    return () => {
      const idx = this.enemyKillListeners.indexOf(listener);
      if (idx >= 0) this.enemyKillListeners.splice(idx, 1);
    };
  }

  public syncMaxVitals(nextMaxShield: number, nextMaxHealth: number): void {
    const shieldDelta = nextMaxShield - this.maxShield;
    const healthDelta = nextMaxHealth - this.maxHealth;
    this.maxShield = nextMaxShield;
    this.maxHealth = nextMaxHealth;
    if (shieldDelta > 0) {
      this.shield = Math.min(this.maxShield, this.shield + shieldDelta);
    } else {
      this.shield = Math.min(this.maxShield, this.shield);
    }
    if (healthDelta > 0) {
      this.health = Math.min(this.maxHealth, this.health + healthDelta);
    } else {
      this.health = Math.min(this.maxHealth, this.health);
    }
  }

  public addShield(amount: number): void {
    if (this.playerDead || amount <= 0) return;
    this.shield = Math.min(this.maxShield, this.shield + amount);
  }

  public resetPlayerVitals(): void {
    this.shield = this.maxShield;
    this.health = this.maxHealth;
    this.regenDelayTimer = 0;
    this.shieldBrokenFlash = 0;
    this.damageIndicatorAlpha = 0;
    this.damageIndicatorAngle = null;
    this.lastAttackerPos = null;
    this.playerDead = false;
    this.deathSummary = null;
  }

  public startWaveSimulation(
    contractId: ContractTierId = 'standard',
    options?: { endless?: boolean; mutators?: BountyMutatorId[]; startWave?: number }
  ): void {
    const contract = CONTRACT_DEFINITIONS[contractId];
    this.activeContractId = contractId;
    this.endlessModeActive = !!options?.endless;
    const mods = computeActiveMutatorModifiers(options?.mutators ?? [], false);
    this.activeMutators = mods.mutators;
    this.mutatorRewardMultiplier = mods.rewardMultiplier;
    this.resetPlayerVitals();
    this.waveActive = true;
    const startW = options?.startWave ?? (this.endlessModeActive ? 1 : contract.startingWave);
    this.waveNumber = Math.max(0, startW - 1);
    this.stylePoints = 0;
    this.lastKillWeaponId = null;
    this.peakStyleRank = 'D';
    this.runKills = 0;
    this.runShotsFired = 0;
    this.runShotsHit = 0;
    this.runShardsEarned = 0;
    this.runXpEarned = 0;
    this.runSurvivalTimeSec = 0;
    this.waveIntermissionSec = 0;
    this.breatherTriggered = false;
    this.launchNextWave();
  }

  public stopWaveSimulation(): void {
    this.waveActive = false;
    this.endlessModeActive = false;
    this.activeMutators = [];
    this.mutatorRewardMultiplier = 1.0;
    this.activeContractId = 'standard';
    this.waveNumber = 0;
    this.waveName = 'ATRIUM SANDBOX';
    this.waveEnemiesTotal = 0;
    this.waveIntermissionSec = 0;
    this.waveBannerText = null;
    this.waveBannerSubtext = null;
    this.waveBannerTimer = 0;
    this.resetPlayerVitals();
  }

  private launchNextWave(): void {
    this.waveNumber++;
    if (this.waveNumber > this.bestWaveReached) {
      this.bestWaveReached = this.waveNumber;
    }
    const mods = computeActiveMutatorModifiers(this.activeMutators, false);
    const def = getWaveDefinition(this.waveNumber);
    const enemyLevel = this.endlessModeActive
      ? getEndlessEnemyLevel(this.waveNumber, mods.enemyLevelBonus)
      : getWaveEnemyLevel(this.waveNumber, this.activeContractId) + mods.enemyLevelBonus;
    const contract = CONTRACT_DEFINITIONS[this.activeContractId];
    const bossMilestone = this.endlessModeActive ? getEndlessBossMilestone(this.waveNumber) : null;

    this.waveName = bossMilestone ? bossMilestone.headline : def.name;
    this.waveIntermissionSec = 0;
    this.breatherTriggered = false;

    const waveTag = String(this.waveNumber).padStart(2, '0');
    const lvTag = String(enemyLevel).padStart(2, '0');

    if (bossMilestone && this.callbacks.onSpawnEndlessBossMilestone) {
      this.waveEnemiesTotal = bossMilestone.bossIds.length + bossMilestone.escortTypes.length;
      this.waveBannerText = bossMilestone.headline;
      this.waveBannerSubtext = `HOSTILE LV ${lvTag} · ${bossMilestone.subtext}`;
      this.waveBannerTimer = 4.6;
      this.callbacks.onWaveHorn(true);
      this.callbacks.onSpawnEndlessBossMilestone(bossMilestone, enemyLevel);
      return;
    }

    this.waveEnemiesTotal = getWaveTotalHostiles(def);
    this.waveBannerText = this.endlessModeActive
      ? `ENDLESS PROTOCOL // WAVE ${waveTag}`
      : this.activeContractId === 'standard'
        ? `WAVE ${waveTag} // ${def.name}`
        : `${contract.name} // WAVE ${waveTag}`;
    this.waveBannerSubtext = `HOSTILE LV ${lvTag} · ${this.waveEnemiesTotal} UNITS — ${def.subtext}`;
    this.waveBannerTimer = 3.8;

    this.callbacks.onWaveHorn(def.isBossWave);
    this.callbacks.onSpawnWave(def, enemyLevel);
  }

  public recordShot(hit: boolean): void {
    this.runShotsFired++;
    if (hit) this.runShotsHit++;
  }

  public addStyleAction(
    label: string,
    points: number,
    color: 'white' | 'crimson' | 'cyan' | 'gold'
  ): void {
    this.stylePoints = Math.min(4800, this.stylePoints + points);
    this.syncStyleInfo();
    this.callbacks.onPushStyleFeed({ label, points, color });
  }

  public registerEnemyKill(params: {
    enemyId: string;
    enemyType: EnemyType;
    baseXp: number;
    baseShards: number;
    baseStylePoints: number;
    weaponId: WeaponId | 'airburst' | 'cryo';
    movementMode: MovementMode;
    chronoActive: boolean;
    wasCrit: boolean;
    wasCryo: boolean;
    extraTags: string[];
    worldPos: { x: number; y: number; z: number };
  }): { shardsAwarded: number; xpAwarded: number; styleAwarded: number } {
    this.runKills++;

    const tags = [...params.extraTags];
    let bonusStyle = 0;
    let headline = 'HOSTILE SHATTERED';
    let color: 'white' | 'crimson' | 'cyan' | 'gold' = 'white';

    if (params.wasCryo) {
      tags.push('CRYO SHATTER');
      bonusStyle += 140;
      headline = 'CRYO SHATTER';
      color = 'cyan';
    }
    if (params.movementMode === 'wallrun') {
      tags.push('WALL-RUN KILL');
      bonusStyle += 180;
      headline = 'WALL-RUN KILL';
      color = 'cyan';
    } else if (params.movementMode === 'slide') {
      tags.push('SLIDE KILL');
      bonusStyle += 130;
      headline = 'SLIDE KILL';
      color = 'gold';
    } else if (params.movementMode === 'air') {
      tags.push(params.wasCrit ? 'AIRBORNE CRIT' : 'AIRBORNE KILL');
      bonusStyle += params.wasCrit ? 170 : 110;
      headline = params.wasCrit ? 'AIRBORNE CRIT' : 'AIRBORNE KILL';
      color = 'gold';
    } else if (params.chronoActive) {
      tags.push('CHRONO EXECUTION');
      bonusStyle += 120;
      headline = 'CHRONO EXECUTION';
      color = 'cyan';
    } else if (params.wasCrit) {
      tags.push('CRITICAL SHATTER');
      bonusStyle += 110;
      headline = 'CRITICAL SHATTER';
      color = 'crimson';
    }

    const effectiveWeapon: WeaponId =
      params.weaponId === 'airburst' || params.weaponId === 'cryo'
        ? (this.lastKillWeaponId ?? 'k9_spectre')
        : params.weaponId;

    const styleCalc = computeStyleAward(
      params.baseStylePoints + bonusStyle,
      effectiveWeapon,
      this.lastKillWeaponId
    );
    if (params.weaponId !== 'airburst' && params.weaponId !== 'cryo') {
      this.lastKillWeaponId = params.weaponId;
    }

    this.stylePoints = Math.min(4800, this.stylePoints + styleCalc.points);
    const info = this.syncStyleInfo();

    // Aggressive Kinetic Siphon: kills restore Shield & Health scaled by Style Rank!
    if (!this.playerDead) {
      this.shield = Math.min(this.maxShield, this.shield + info.siphonShield);
      this.health = Math.min(this.maxHealth, this.health + info.siphonHealth);
    }

    const contractMult = CONTRACT_DEFINITIONS[this.activeContractId].shardMultiplier * this.mutatorRewardMultiplier;
    const shardsAwarded = Math.max(
      1,
      Math.round(params.baseShards * info.shardMultiplier * contractMult)
    );
    const xpAwarded = Math.round(
      params.baseXp * (0.85 + info.shardMultiplier * 0.25) * Math.max(1, contractMult * 0.85)
    );
    this.sessionXP += xpAwarded;
    this.runXpEarned += xpAwarded;
    this.runShardsEarned += shardsAwarded;

    const displayLabel = styleCalc.varietyBonus ? `${headline} // VARIETY +25%` : headline;
    this.callbacks.onPushStyleFeed({
      label: displayLabel,
      points: styleCalc.points,
      color: styleCalc.varietyBonus ? 'gold' : color,
    });

    const killEvent: EnemyKillEvent = {
      enemyId: params.enemyId,
      enemyType: params.enemyType,
      xpReward: xpAwarded,
      shardReward: shardsAwarded,
      styleMultiplier: info.shardMultiplier,
      killTags: tags,
      weaponId: effectiveWeapon,
      worldPos: params.worldPos,
    };
    for (const listener of this.enemyKillListeners) {
      listener(killEvent);
    }

    return { shardsAwarded, xpAwarded, styleAwarded: styleCalc.points };
  }

  public registerShardPickupSiphon(): void {
    if (this.playerDead) return;
    this.shield = Math.min(this.maxShield, this.shield + 5);
    this.health = Math.min(this.maxHealth, this.health + 3);
  }

  public applyDamageToPlayer(
    damage: number,
    attackerWorldPos: { x: number; y: number; z: number }
  ): boolean {
    if (this.playerDead) return false;

    const res = applyIncomingPlayerDamage(this.shield, this.health, damage);
    this.shield = res.shield;
    this.health = res.health;
    this.regenDelayTimer = SHIELD_REGEN_DELAY_SEC;

    this.lastAttackerPos = { x: attackerWorldPos.x, z: attackerWorldPos.z };
    this.damageIndicatorAlpha = 1.0;

    if (res.shieldBroken) {
      this.shieldBrokenFlash = 1.0;
      this.callbacks.onShieldBroken?.();
    }

    // Slight style dip on taking heavy unshielded health damage
    if (this.shield <= 0) {
      this.stylePoints = Math.max(0, this.stylePoints - damage * 4.5);
      this.syncStyleInfo();
    }

    this.callbacks.onPlayerDamagedAudio(res.shieldBroken);

    if (res.died) {
      this.playerDead = true;
      const accuracy =
        this.runShotsFired > 0
          ? Math.round((this.runShotsHit / this.runShotsFired) * 100)
          : 0;
      const summary: DeathSummary = {
        waveReached: Math.max(1, this.waveNumber),
        enemiesShattered: this.runKills,
        peakStyleRank: this.peakStyleRank,
        accuracy,
        shardsEarned: this.runShardsEarned,
        xpEarned: this.runXpEarned,
        survivalTimeSec: Number(this.runSurvivalTimeSec.toFixed(1)),
      };
      this.deathSummary = summary;
      this.callbacks.onPlayerDied(summary);
      return true;
    }
    return false;
  }

  public update(
    realDt: number,
    playerPos: { x: number; z: number },
    playerYaw: number,
    aliveEnemiesCount: number
  ): void {
    if (this.waveActive && !this.playerDead) {
      this.runSurvivalTimeSec += realDt;
    }

    // 1. Style Rank Smooth Decay
    this.stylePoints = stepStylePoints(this.stylePoints, realDt);
    this.syncStyleInfo();

    // 2. Shield Regen & Low-Health Heartbeat
    if (!this.playerDead) {
      const vitals = stepPlayerVitals(
        this.shield,
        this.maxShield,
        this.regenDelayTimer,
        realDt
      );
      this.shield = vitals.shield;
      this.regenDelayTimer = vitals.regenDelayTimer;
      if (vitals.startedRecharging) {
        this.callbacks.onShieldRechargeAudio();
      }

      if (this.health > 0 && this.health <= 30) {
        this.heartbeatTimer -= realDt;
        if (this.heartbeatTimer <= 0) {
          this.heartbeatTimer = 0.95;
          this.callbacks.onLowHealthHeartbeat();
        }
      } else {
        this.heartbeatTimer = 0;
      }
    }

    // 3. Shield-break flash & Directional Damage Indicator fade (0.7s)
    if (this.shieldBrokenFlash > 0) {
      this.shieldBrokenFlash = Math.max(0, this.shieldBrokenFlash - realDt * 2.2);
    }
    if (this.damageIndicatorAlpha > 0) {
      this.damageIndicatorAlpha = Math.max(0, this.damageIndicatorAlpha - realDt / 0.7);
      if (this.lastAttackerPos) {
        const dx = this.lastAttackerPos.x - playerPos.x;
        const dz = this.lastAttackerPos.z - playerPos.z;
        const fwdX = -Math.sin(playerYaw);
        const fwdZ = -Math.cos(playerYaw);
        const rightX = Math.cos(playerYaw);
        const rightZ = -Math.sin(playerYaw);
        const forwardDot = dx * fwdX + dz * fwdZ;
        const rightDot = dx * rightX + dz * rightZ;
        this.damageIndicatorAngle = Math.atan2(rightDot, forwardDot);
      }
      if (this.damageIndicatorAlpha <= 0) {
        this.damageIndicatorAngle = null;
      }
    }

    // 4. Wave Banner Timer
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer = Math.max(0, this.waveBannerTimer - realDt);
      if (this.waveBannerTimer <= 0) {
        this.waveBannerText = null;
        this.waveBannerSubtext = null;
      }
    }

    // 5. Wave Clear & 6s Between-Wave Breather Escalation
    if (this.waveActive && !this.playerDead) {
      if (aliveEnemiesCount === 0 && this.waveNumber > 0) {
        if (!this.breatherTriggered) {
          this.breatherTriggered = true;
          this.waveIntermissionSec = 6.0;
          const waveBonusXp = 200 + this.waveNumber * 75;
          this.sessionXP += waveBonusXp;
          this.runXpEarned += waveBonusXp;
          this.waveBannerText = `WAVE ${String(this.waveNumber).padStart(2, '0')} CLEARED`;
          this.waveBannerSubtext = `CRYO CONDUITS & AMMO REPLENISHED — NEXT WAVE IN 6.0S`;
          this.waveBannerTimer = 4.5;
          this.addStyleAction(`WAVE ${this.waveNumber} CLEARED`, 400, 'cyan');
          this.callbacks.onBetweenWaveBreather(this.waveNumber, this.activeContractId);
        } else {
          this.waveIntermissionSec = Math.max(0, this.waveIntermissionSec - realDt);
          if (this.waveIntermissionSec <= 0) {
            this.launchNextWave();
          }
        }
      }
    }
  }

  private syncStyleInfo() {
    const info = getStyleRankInfo(this.stylePoints);
    this.styleRank = info.rank;
    this.styleRankProgress = info.progress;
    this.shardDropMultiplier = info.shardMultiplier;
    if (compareStyleRank(info.rank, this.peakStyleRank) > 0) {
      this.peakStyleRank = info.rank;
    }
    return info;
  }
}
