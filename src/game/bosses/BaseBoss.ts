import * as THREE from 'three';
import type {
  BossHitResult,
  BossId,
  BossPhaseConfig,
  BossTelemetry,
} from '../../types/boss';
import type { AABB, EnemyType, WeaponId } from '../../types/game';
import type { ProceduralTextureLibrary } from '../../engine/ProceduralTextures';
import { accumulateBossStagger, evaluateBossPhase } from '../endgame/BountyAndEndless';

export interface BossHitTag {
  bossInstanceId: string;
  bossId: BossId;
  part: string;
  isWeakpoint: boolean;
  armorPlateId?: string;
  anchorId?: string;
}

export interface BossContext {
  scene: THREE.Scene;
  textures: ProceduralTextureLibrary;
  arenaBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  jumpPads: Array<{ x: number; y: number; z: number; launchY: number }>;
  getColliders: () => AABB[];
  getPlayerPosition: () => THREE.Vector3;
  getPlayerVelocity: () => THREE.Vector3;
  isPlayerChronoActive: () => boolean;
  getEnemyDamageMultiplier: () => number;
  damagePlayer: (damage: number, sourcePos: { x: number; y: number; z: number }) => void;
  applyPlayerKnockback: (vx: number, vy: number, vz: number) => void;
  spawnEnemyBolt: (params: {
    origin: THREE.Vector3;
    direction: THREE.Vector3;
    speed: number;
    damage: number;
    colorHex: number;
    radius?: number;
    isGrenade?: boolean;
  }) => void;
  spawnCrystalBurst: (pos: THREE.Vector3, count: number, colorHex: number, scale?: number) => void;
  spawnShockwaveVfx: (pos: THREE.Vector3, colorHex: number, radius?: number) => void;
  spawnBeamTracer: (from: THREE.Vector3, to: THREE.Vector3, colorHex: number, radius?: number) => void;
  damageDestructiblesAlongRay: (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    damage: number
  ) => void;
  spawnEscortEnemy: (type: EnemyType, pos: { x: number; y: number; z: number }, level: number) => void;
  enqueueCommsById: (commsId: string) => void;
  addCameraTrauma: (amount: number) => void;
  triggerHitStop: (durationSec: number) => void;
  pushStyleEvent: (label: string, points: number, color: 'white' | 'crimson' | 'cyan' | 'gold') => void;
  setCoreArenaMorphPhase: (phase: 0 | 2 | 3) => void;
  playAudio: (
    cue:
      | 'hydraulic_step'
      | 'seismic_slam'
      | 'laser_charge'
      | 'laser_sweep'
      | 'phase_dash'
      | 'rail_charge'
      | 'counter_chrono'
      | 'cathedral_drone'
      | 'arena_morph'
      | 'nova_charge'
      | 'mega_shatter'
      | 'stagger_break'
      | 'armor_break'
      | 'phase_shift',
    pos: { x: number; y: number; z: number }
  ) => void;
}

export interface ShockwaveRingHazard {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  radius: number;
  maxRadius: number;
  speed: number;
  height: number;
  damage: number;
  hitPlayer: boolean;
}

export abstract class BaseBoss {
  public readonly instanceId: string;
  public readonly bossId: BossId;
  public readonly codeName: string;
  public readonly subtitle: string;
  public readonly accent: 'crimson' | 'cyan' | 'gold';
  public readonly level: number;
  public readonly totalPhases: 2 | 3;

  public readonly rootGroup = new THREE.Group();
  public readonly position = new THREE.Vector3();
  public alive = true;

  protected hp: number;
  protected maxHp: number;
  protected shield: number;
  protected maxShield: number;
  protected phase: 1 | 2 | 3 = 1;
  protected phaseConfigs: BossPhaseConfig[];

  protected stagger = 0; // 0..100
  protected isStaggered = false;
  protected staggerTimer = 0;
  protected readonly staggerDurationSec = 3.2;

  protected invulnTimer = 0;
  protected hitFlashTimer = 0;
  protected elapsed = 0;

  protected telegraphWarning: string | null = null;
  protected telegraphAccent: 'crimson' | 'cyan' | 'gold' | 'white' = 'crimson';

  protected hitMeshes: THREE.Mesh[] = [];
  protected shockwaves: ShockwaveRingHazard[] = [];
  protected trackedGeos: THREE.BufferGeometry[] = [];
  protected trackedMats: THREE.Material[] = [];

  protected ctx: BossContext;
  protected overclocked: boolean;

  // Reward config per boss
  public abstract readonly xpReward: number;
  public abstract readonly shardReward: number;
  public abstract readonly prismCoreReward: number;
  public abstract readonly deathHitStopSec: number;
  public abstract readonly deathShardCount: number;

  constructor(params: {
    instanceId: string;
    bossId: BossId;
    codeName: string;
    subtitle: string;
    accent: 'crimson' | 'cyan' | 'gold';
    level: number;
    maxHp: number;
    maxShield: number;
    totalPhases: 2 | 3;
    phaseConfigs: BossPhaseConfig[];
    spawnPos: { x: number; y: number; z: number };
    ctx: BossContext;
    overclocked?: boolean;
  }) {
    this.instanceId = params.instanceId;
    this.bossId = params.bossId;
    this.codeName = params.codeName;
    this.subtitle = params.subtitle;
    this.accent = params.accent;
    this.level = params.level;
    this.overclocked = params.overclocked ?? false;
    const ocMult = this.overclocked ? 1.28 : 1.0;
    this.maxHp = Math.round(params.maxHp * ocMult);
    this.hp = this.maxHp;
    this.maxShield = Math.round(params.maxShield * ocMult);
    this.shield = this.maxShield;
    this.totalPhases = params.totalPhases;
    this.phaseConfigs = params.phaseConfigs;
    this.ctx = params.ctx;

    this.position.set(params.spawnPos.x, params.spawnPos.y, params.spawnPos.z);
    this.rootGroup.position.copy(this.position);
    this.ctx.scene.add(this.rootGroup);
  }

  protected trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.trackedGeos.push(g);
    return g;
  }

  protected trackMat<T extends THREE.Material>(m: T): T {
    this.trackedMats.push(m);
    return m;
  }

  protected tagHitMesh(
    mesh: THREE.Mesh,
    part: string,
    isWeakpoint: boolean,
    extras?: { armorPlateId?: string; anchorId?: string }
  ): THREE.Mesh {
    const tag: BossHitTag = {
      bossInstanceId: this.instanceId,
      bossId: this.bossId,
      part,
      isWeakpoint,
      armorPlateId: extras?.armorPlateId,
      anchorId: extras?.anchorId,
    };
    mesh.userData.bossTag = tag;
    this.hitMeshes.push(mesh);
    return mesh;
  }

  public getHitMeshes(): THREE.Mesh[] {
    if (!this.alive) return [];
    return this.hitMeshes.filter((m) => m.visible);
  }

  public getPhase(): 1 | 2 | 3 {
    return this.phase;
  }

  public getStagger(): number {
    return this.stagger;
  }

  public isInvulnerable(): boolean {
    return this.invulnTimer > 0;
  }

  /**
   * Jump directly to a phase (useful for boss encounter preview & automated verification).
   */
  public forcePhase(targetPhase: 1 | 2 | 3): void {
    const clamped = Math.min(this.totalPhases, Math.max(1, targetPhase)) as 1 | 2 | 3;
    if (clamped <= this.phase) return;
    if (clamped === 2) {
      this.hp = Math.round(this.maxHp * (this.bossId === 'ARCHITECT_ZERO' ? 0.62 : 0.48));
    } else if (clamped === 3 && this.totalPhases === 3) {
      this.hp = Math.round(this.maxHp * 0.30);
    }
    this.triggerPhaseTransition(clamped, true);
  }

  protected triggerPhaseTransition(nextPhase: 1 | 2 | 3, silentSkipInvuln = false): void {
    this.phase = nextPhase;
    this.invulnTimer = silentSkipInvuln ? 0.15 : 1.55;
    this.isStaggered = false;
    this.staggerTimer = 0;

    // Radial knockback pulse if player is standing right on top of the boss
    const playerPos = this.ctx.getPlayerPosition();
    const dx = playerPos.x - this.position.x;
    const dz = playerPos.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 11.5 && dist > 0.01) {
      const push = ((11.5 - dist) / 11.5) * 14.5;
      this.ctx.applyPlayerKnockback((dx / dist) * push, 4.8, (dz / dist) * push);
    }

    const colorHex =
      this.accent === 'gold' ? 0xffb800 : this.accent === 'cyan' ? 0x00f0ff : 0xff1e42;
    this.ctx.spawnShockwaveVfx(this.position.clone().add(new THREE.Vector3(0, 1.5, 0)), colorHex, 8.5);
    this.ctx.spawnCrystalBurst(this.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 32, colorHex, 1.25);
    this.ctx.addCameraTrauma(0.65);
    this.ctx.playAudio('phase_shift', this.position);

    const cfg = this.phaseConfigs.find((c) => c.phase === nextPhase);
    if (cfg?.commsId) {
      this.ctx.enqueueCommsById(cfg.commsId);
    }
    this.onEnterPhase(nextPhase);
  }

  protected abstract onEnterPhase(phase: 1 | 2 | 3): void;
  protected abstract updateBehavior(simDt: number, realDt: number, playerPos: THREE.Vector3): void;
  protected abstract onStaggerVisual(staggered: boolean): void;
  protected abstract onDeathSpectacle(): void;

  /**
   * Optional override for boss-specific hit zones (armor plates, shield pylons, core anchors, Chrono Counter, Nova interrupt).
   */
  protected onCustomPartHit(
    _tag: BossHitTag,
    _baseDamage: number,
    _weaponId: WeaponId | 'kinetic_slam' | 'chrono_repulse' | 'airburst',
    _hitPoint: THREE.Vector3
  ): {
    handled: boolean;
    damageOverride?: number;
    wasCrit?: boolean;
    wasBlocked?: boolean;
    extraStagger?: number;
    armorPlateDestroyed?: boolean;
    anchorDestroyed?: boolean;
    triggeredChronoCounter?: boolean;
    triggeredNovaInterrupt?: boolean;
  } {
    return { handled: false };
  }

  public addStaggerDirect(amount: number, sourceLabel?: string): boolean {
    if (!this.alive || this.invulnTimer > 0) return false;
    const res = accumulateBossStagger(this.stagger, amount, this.isStaggered);
    this.stagger = res.stagger;
    if (res.triggeredBreak) {
      this.isStaggered = true;
      this.staggerTimer = this.staggerDurationSec;
      this.telegraphWarning = 'STAGGER BREAK // 2.0X DAMAGE WINDOW';
      this.telegraphAccent = 'gold';
      this.onStaggerVisual(true);
      this.ctx.playAudio('stagger_break', this.position);
      this.ctx.addCameraTrauma(0.45);
      this.ctx.pushStyleEvent(sourceLabel ?? 'BOSS STAGGER BREAK', 450, 'gold');
      return true;
    }
    return false;
  }

  public applyDamage(params: {
    tag: BossHitTag;
    baseDamage: number;
    weaponId: WeaponId | 'kinetic_slam' | 'chrono_repulse' | 'airburst';
    hitPoint: THREE.Vector3;
    armorShieldMult?: number;
  }): BossHitResult {
    const empty: BossHitResult = {
      hit: false,
      damageDealt: 0,
      wasCrit: false,
      wasArmorPlate: false,
      armorPlateDestroyed: false,
      wasAnchorOrPylon: false,
      anchorDestroyed: false,
      wasBlocked: false,
      staggerAdded: 0,
      triggeredStaggerBreak: false,
      triggeredChronoCounter: false,
      triggeredNovaInterrupt: false,
      phaseTransitionedTo: null,
      killed: false,
      hitPoint: { x: params.hitPoint.x, y: params.hitPoint.y, z: params.hitPoint.z },
    };

    if (!this.alive) return empty;
    if (this.invulnTimer > 0) {
      return { ...empty, hit: true, wasBlocked: true };
    }

    const custom = this.onCustomPartHit(params.tag, params.baseDamage, params.weaponId, params.hitPoint);

    const isWeakpoint = custom.wasCrit ?? params.tag.isWeakpoint;
    let dmg = custom.damageOverride !== undefined ? custom.damageOverride : params.baseDamage;
    if (custom.damageOverride === undefined && isWeakpoint) {
      dmg *= 2.5;
    }
    if (this.isStaggered) {
      dmg *= 2.0; // Massive 2.0x Stagger Break DPS window!
    }
    dmg = Math.max(0, Math.round(dmg));

    // Calculate stagger buildup
    let staggerGain = custom.extraStagger ?? 0;
    if (!custom.wasBlocked) {
      if (isWeakpoint) staggerGain += 9;
      if (params.weaponId === 'rail_lance') staggerGain += 16;
      else if (params.weaponId === 'prism_launcher' || params.weaponId === 'airburst') staggerGain += 14;
      else if (params.weaponId === 'kinetic_slam') staggerGain += 32;
      else if (params.weaponId === 'chrono_repulse') staggerGain += 28;
      else staggerGain += 2.2;
    }

    const triggeredBreak = this.addStaggerDirect(staggerGain);

    // Apply damage to shield first, then HP
    if (dmg > 0) {
      this.hitFlashTimer = 0.08;
      const armorMult = params.armorShieldMult ?? 1.0;
      if (this.shield > 0 && !custom.wasBlocked) {
        const shieldDmg = Math.round(dmg * armorMult);
        if (shieldDmg >= this.shield) {
          const overflow = Math.max(0, dmg - Math.round(this.shield / Math.max(0.5, armorMult)));
          this.shield = 0;
          this.hp = Math.max(0, this.hp - overflow);
        } else {
          this.shield -= shieldDmg;
        }
      } else {
        this.hp = Math.max(0, this.hp - dmg);
      }
    }

    // Check phase transition before death
    let phaseTransitionedTo: number | null = null;
    if (this.hp > 0) {
      const nextPhase = evaluateBossPhase(this.bossId, this.hp, this.maxHp, this.phase);
      if (nextPhase > this.phase) {
        phaseTransitionedTo = nextPhase;
        this.triggerPhaseTransition(nextPhase, false);
      }
    }

    let killed = false;
    if (this.hp <= 0) {
      this.alive = false;
      killed = true;
      this.telegraphWarning = null;
      this.clearShockwaves();
      this.ctx.triggerHitStop(this.deathHitStopSec);
      this.ctx.addCameraTrauma(0.92);
      this.ctx.playAudio('mega_shatter', this.position);
      this.onDeathSpectacle();
      this.rootGroup.visible = false;
    }

    return {
      hit: true,
      damageDealt: dmg,
      wasCrit: isWeakpoint,
      wasArmorPlate: !!params.tag.armorPlateId,
      armorPlateDestroyed: !!custom.armorPlateDestroyed,
      wasAnchorOrPylon: !!params.tag.anchorId,
      anchorDestroyed: !!custom.anchorDestroyed,
      wasBlocked: !!custom.wasBlocked,
      staggerAdded: staggerGain,
      triggeredStaggerBreak: triggeredBreak,
      triggeredChronoCounter: !!custom.triggeredChronoCounter,
      triggeredNovaInterrupt: !!custom.triggeredNovaInterrupt,
      phaseTransitionedTo,
      killed,
      hitPoint: { x: params.hitPoint.x, y: params.hitPoint.y, z: params.hitPoint.z },
    };
  }

  public spawnGroundShockwave(params: {
    origin: THREE.Vector3;
    maxRadius: number;
    speed: number;
    height: number;
    damage: number;
    colorHex: number;
  }): void {
    const geo = new THREE.TorusGeometry(1.0, 0.18, 10, 42);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: params.colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(params.origin.x, params.origin.y + 0.45, params.origin.z);
    this.ctx.scene.add(mesh);

    this.shockwaves.push({
      mesh,
      origin: params.origin.clone(),
      radius: 1.2,
      maxRadius: params.maxRadius,
      speed: params.speed,
      height: params.height,
      damage: params.damage,
      hitPlayer: false,
    });
  }

  protected updateShockwaves(simDt: number, playerPos: THREE.Vector3): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += sw.speed * simDt;
      sw.mesh.scale.set(sw.radius, 1.0 + Math.sin(this.elapsed * 18) * 0.15, sw.radius);
      const t = sw.radius / sw.maxRadius;
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.92);

      // Jump / Wall-Run counterplay check: ring hits player only if horizontally crossing ring band AND player feet below ring height!
      if (!sw.hitPlayer) {
        const horizDist = Math.hypot(playerPos.x - sw.origin.x, playerPos.z - sw.origin.z);
        if (Math.abs(horizDist - sw.radius) <= 0.95 && playerPos.y <= sw.origin.y + sw.height) {
          sw.hitPlayer = true;
          const dmg = Math.round(sw.damage * this.ctx.getEnemyDamageMultiplier());
          this.ctx.damagePlayer(dmg, sw.origin);
          const nx = (playerPos.x - sw.origin.x) / Math.max(0.1, horizDist);
          const nz = (playerPos.z - sw.origin.z) / Math.max(0.1, horizDist);
          this.ctx.applyPlayerKnockback(nx * 9.5, 4.2, nz * 9.5);
          this.ctx.addCameraTrauma(0.42);
        }
      }

      if (sw.radius >= sw.maxRadius) {
        this.ctx.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      }
    }
  }

  protected clearShockwaves(): void {
    for (const sw of this.shockwaves) {
      this.ctx.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      (sw.mesh.material as THREE.Material).dispose();
    }
    this.shockwaves.length = 0;
  }

  public update(simDt: number, realDt: number): void {
    if (!this.alive) return;
    this.elapsed += simDt;

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - realDt);
    }
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - realDt);
    }

    const playerPos = this.ctx.getPlayerPosition();
    this.updateShockwaves(simDt, playerPos);

    if (this.isStaggered) {
      this.staggerTimer -= simDt;
      this.stagger = Math.max(0, (this.staggerTimer / this.staggerDurationSec) * 100);
      if (this.staggerTimer <= 0) {
        this.isStaggered = false;
        this.stagger = 0;
        this.telegraphWarning = null;
        this.onStaggerVisual(false);
      }
      return;
    } else if (this.stagger > 0) {
      // Very gentle stagger decay so aggressive play is rewarded
      this.stagger = Math.max(0, this.stagger - simDt * 1.4);
    }

    this.updateBehavior(simDt, realDt, playerPos);
  }

  public getTelemetry(): BossTelemetry {
    const phaseCfg = this.phaseConfigs.find((c) => c.phase === this.phase);
    return {
      active: this.alive,
      bossId: this.bossId,
      codeName: this.overclocked ? `${this.codeName} // OVERCLOCKED` : this.codeName,
      subtitle: this.subtitle,
      hp: Math.max(0, Math.round(this.hp)),
      maxHp: this.maxHp,
      shield: Math.max(0, Math.round(this.shield)),
      maxShield: this.maxShield,
      level: this.level,
      phase: this.phase,
      totalPhases: this.totalPhases,
      phaseName: phaseCfg?.name ?? `PHASE ${this.phase}`,
      stagger: Math.round(this.stagger),
      isStaggered: this.isStaggered,
      staggerRemainingSec: this.staggerTimer,
      invulnerable: this.invulnTimer > 0,
      accent: this.accent,
      telegraphWarning: this.telegraphWarning,
      telegraphAccent: this.telegraphAccent,
      worldPosition: { x: this.position.x, y: this.position.y, z: this.position.z },
    };
  }

  public dispose(): void {
    this.alive = false;
    this.clearShockwaves();
    this.ctx.scene.remove(this.rootGroup);
    for (const g of this.trackedGeos) g.dispose();
    for (const m of this.trackedMats) m.dispose();
    this.trackedGeos.length = 0;
    this.trackedMats.length = 0;
    this.hitMeshes.length = 0;
  }
}
