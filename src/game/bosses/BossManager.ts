import * as THREE from 'three';
import type { BossHitResult, BossId, BossTelemetry } from '../../types/boss';
import type { BossHealthBarState } from '../../types/campaign';
import type { CompassBlip, WeaponId } from '../../types/game';
import { BaseBoss, type BossContext, type BossHitTag } from './BaseBoss';
import { WardenAlphaBoss } from './WardenAlphaBoss';
import { MirrorTwinBoss } from './MirrorTwinBoss';
import { ArchitectZeroBoss } from './ArchitectZeroBoss';

export interface BossDefeatedCallbackPayload {
  bossId: BossId;
  codeName: string;
  xpReward: number;
  shardReward: number;
  prismCoreReward: number;
  worldPos: { x: number; y: number; z: number };
}

export class BossManager {
  private bosses: BaseBoss[] = [];
  private ctx: BossContext;
  private nextInstanceId = 1;
  private onBossDefeated?: (payload: BossDefeatedCallbackPayload) => void;

  constructor(
    ctx: BossContext,
    onBossDefeated?: (payload: BossDefeatedCallbackPayload) => void
  ) {
    this.ctx = ctx;
    this.onBossDefeated = onBossDefeated;
  }

  public updateContext(partial: Partial<BossContext>): void {
    this.ctx = { ...this.ctx, ...partial };
  }

  public spawnBoss(params: {
    bossId: BossId;
    level: number;
    spawnPos: { x: number; y: number; z: number };
    overclocked?: boolean;
    initialPhase?: 1 | 2 | 3;
  }): BaseBoss {
    const instanceId = `boss_${params.bossId}_${this.nextInstanceId++}`;
    let boss: BaseBoss;

    if (params.bossId === 'MIRROR_TWIN') {
      boss = new MirrorTwinBoss({
        instanceId,
        level: params.level,
        spawnPos: params.spawnPos,
        ctx: this.ctx,
        overclocked: params.overclocked,
      });
    } else if (params.bossId === 'ARCHITECT_ZERO') {
      boss = new ArchitectZeroBoss({
        instanceId,
        level: params.level,
        spawnPos: params.spawnPos,
        ctx: this.ctx,
        overclocked: params.overclocked,
      });
    } else {
      boss = new WardenAlphaBoss({
        instanceId,
        level: params.level,
        spawnPos: params.spawnPos,
        ctx: this.ctx,
        overclocked: params.overclocked,
      });
    }

    if (params.initialPhase && params.initialPhase > 1) {
      boss.forcePhase(params.initialPhase);
    }

    this.bosses.push(boss);
    return boss;
  }

  public getAliveCount(): number {
    let count = 0;
    for (let i = 0; i < this.bosses.length; i++) {
      if (this.bosses[i].alive) count++;
    }
    return count;
  }

  public hasActiveBoss(): boolean {
    return this.getAliveCount() > 0;
  }

  public getAllHitMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (let i = 0; i < this.bosses.length; i++) {
      if (this.bosses[i].alive) {
        const meshes = this.bosses[i].getHitMeshes();
        for (let j = 0; j < meshes.length; j++) out.push(meshes[j]);
      }
    }
    return out;
  }

  public applyRaycastHit(params: {
    hitMesh: THREE.Object3D;
    hitPoint: THREE.Vector3;
    baseDamage: number;
    weaponId: WeaponId;
    armorShieldMult?: number;
  }): BossHitResult | null {
    const tag = params.hitMesh.userData?.bossTag as BossHitTag | undefined;
    if (!tag) return null;
    const boss = this.bosses.find((b) => b.instanceId === tag.bossInstanceId && b.alive);
    if (!boss) return null;

    const res = boss.applyDamage({
      tag,
      baseDamage: params.baseDamage,
      weaponId: params.weaponId,
      hitPoint: params.hitPoint,
      armorShieldMult: params.armorShieldMult,
    });
    if (res.killed) {
      this.emitBossDefeated(boss);
    }
    return res;
  }

  public applyRadialHit(params: {
    center: THREE.Vector3;
    radius: number;
    damage: number;
    weaponId: 'kinetic_slam' | 'chrono_repulse' | 'airburst';
  }): BossHitResult[] {
    const results: BossHitResult[] = [];
    for (let i = 0; i < this.bosses.length; i++) {
      const boss = this.bosses[i];
      if (!boss.alive) continue;
      const bossCenter = boss.position.clone().add(new THREE.Vector3(0, 1.8, 0));
      const dist = bossCenter.distanceTo(params.center);
      if (dist <= params.radius + 2.2) {
        const falloff = Math.max(0.45, 1 - dist / (params.radius + 2.6));
        const res = boss.applyDamage({
          tag: {
            bossInstanceId: boss.instanceId,
            bossId: boss.bossId,
            part: 'radial_blast',
            isWeakpoint: false,
          },
          baseDamage: Math.round(params.damage * falloff),
          weaponId: params.weaponId,
          hitPoint: bossCenter,
        });
        results.push(res);
        if (res.killed) {
          this.emitBossDefeated(boss);
        }
      }
    }
    return results;
  }

  private emitBossDefeated(boss: BaseBoss): void {
    this.onBossDefeated?.({
      bossId: boss.bossId,
      codeName: boss.codeName,
      xpReward: boss.xpReward,
      shardReward: boss.shardReward,
      prismCoreReward: boss.prismCoreReward,
      worldPos: { x: boss.position.x, y: boss.position.y + 1.5, z: boss.position.z },
    });
  }

  public update(simDt: number, realDt: number): void {
    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
      if (b.alive) {
        b.update(simDt, realDt);
      }
    }
  }

  public getPrimaryTelemetry(): BossTelemetry | null {
    for (let i = 0; i < this.bosses.length; i++) {
      if (this.bosses[i].alive) {
        return this.bosses[i].getTelemetry();
      }
    }
    return null;
  }

  public getPrimaryHealthBarState(): BossHealthBarState | null {
    const t = this.getPrimaryTelemetry();
    if (!t) return null;
    return {
      active: t.active,
      bossId: t.bossId,
      codeName: t.codeName,
      subtitle: t.subtitle,
      hp: t.hp,
      maxHp: t.maxHp,
      shield: t.shield,
      maxShield: t.maxShield,
      level: t.level,
      phase: t.phase,
      totalPhases: t.totalPhases,
      phaseName: t.phaseName,
      stagger: t.stagger,
      isStaggered: t.isStaggered,
      invulnerable: t.invulnerable,
      telegraphWarning: t.telegraphWarning,
      telegraphAccent: t.telegraphAccent,
      accent: t.accent,
    };
  }

  public getCompassBlips(
    playerPos: { x: number; y: number; z: number },
    playerYaw: number
  ): CompassBlip[] {
    const blips: CompassBlip[] = [];
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);

    for (let i = 0; i < this.bosses.length; i++) {
      const b = this.bosses[i];
      if (!b.alive) continue;
      const dx = b.position.x - playerPos.x;
      const dz = b.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const fwdDot = dx * fwdX + dz * fwdZ;
      const rightDot = dx * rightX + dz * rightZ;
      blips.push({
        id: b.instanceId,
        relAngleRad: Math.atan2(rightDot, fwdDot),
        isBoss: true,
        dist,
        enemyType: 'obelisk_warden',
      });
    }
    return blips;
  }

  public clearAll(): void {
    for (let i = 0; i < this.bosses.length; i++) {
      this.bosses[i].dispose();
    }
    this.bosses.length = 0;
  }
}
