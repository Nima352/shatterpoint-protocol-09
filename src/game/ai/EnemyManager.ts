import * as THREE from 'three';
import type {
  AABB,
  CompassBlip,
  EnemyHitZone,
  EnemyType,
  WeaponId,
} from '../../types/game';
import type { ProceduralTextureLibrary } from '../../engine/ProceduralTextures';
import type { AudioEngine } from '../../engine/AudioEngine';
import type { ObjectPools } from '../../engine/ObjectPools';
import type { ProjectileSystem } from '../ProjectileSystem';
import {
  hasLineOfSight,
  type CryoHazardSnapshot,
  type NavVec3,
  type NavigationGrid,
} from './NavigationGrid';
import { EnemyEntity } from './EnemyEntity';
import { ENEMY_ARCHETYPES, type WaveDefinition } from './EnemyTypes';
import { getEnemyLevelScaling } from '../rpg/ProgressionSystem';
import type { BossEncounterHook, BossHealthBarState, ZoneEnemySpawn } from '../../types/campaign';

interface PooledEnemyProjectile {
  active: boolean;
  deflected: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  damage: number;
  color: number;
  sourcePos: THREE.Vector3;
  nearMissTriggered: boolean;
}

export interface EnemyHitOutcome {
  hit: boolean;
  blocked: boolean;
  killed: boolean;
  isCrit: boolean;
  isCryo: boolean;
  damageApplied: number;
  specialTags: string[];
  enemyType: EnemyType;
  enemyId: string;
  worldPos: THREE.Vector3;
  popupText: string;
  popupColor: 'white' | 'gold' | 'cyan' | 'gray';
}

export interface EnemyHudOverlaySnapshot {
  id: string;
  codeName: string;
  enemyLevel: number;
  highThreat: boolean;
  isBoss: boolean;
  worldPos: { x: number; y: number; z: number };
  hpRatio: number;
  shieldRatio: number;
  cryoBrittle: boolean;
  tethered: boolean;
  showBar: boolean;
}

export interface EnemyManagerCallbacks {
  onPlayerDamaged: (damage: number, attackerPos: THREE.Vector3, sourceLabel: string) => void;
  onNearMissDodge: (boltPos: THREE.Vector3) => void;
  onEnemyKilled: (
    enemy: EnemyEntity,
    weaponId: WeaponId | 'airburst' | 'cryo',
    killTags: string[],
    wasCrit: boolean,
    wasCryo: boolean
  ) => void;
  onSpecialEvent: (label: string, points: number, color: 'white' | 'crimson' | 'cyan' | 'gold') => void;
  onShrapnelBurst?: (center: THREE.Vector3, radius: number) => void;
}

const MAX_ENEMY_PROJECTILES = 140;

const GROUND_SPAWN_POINTS: NavVec3[] = [
  { x: -11.5, y: 0, z: -16.5 },
  { x: 11.5, y: 0, z: -16.5 },
  { x: 0.0, y: 0, z: -17.5 },
  { x: -18.5, y: 0, z: -9.5 },
  { x: 18.5, y: 0, z: -9.5 },
  { x: -12.5, y: 0, z: -2.0 },
  { x: 12.5, y: 0, z: -2.0 },
  { x: -10.5, y: 0, z: 4.5 },
  { x: 10.5, y: 0, z: 4.5 },
  { x: -20.0, y: 0, z: 10.5 },
  { x: 20.0, y: 0, z: 10.5 },
];

const MEZZ_SNIPER_SPAWNS: NavVec3[] = [
  { x: -18.5, y: 4.2, z: -11.0 },
  { x: 18.5, y: 4.2, z: -11.0 },
  { x: 0.0, y: 4.2, z: -20.5 },
  { x: -18.5, y: 4.2, z: 8.5 },
  { x: 18.5, y: 4.2, z: 8.5 },
];

const AERIAL_SPAWN_POINTS: NavVec3[] = [
  { x: -10.0, y: 4.8, z: -12.0 },
  { x: 10.0, y: 4.8, z: -12.0 },
  { x: 0.0, y: 5.5, z: -15.0 },
  { x: -14.0, y: 4.4, z: 2.0 },
  { x: 14.0, y: 4.4, z: 2.0 },
];

export class EnemyManager {
  private scene: THREE.Scene;
  private textures: ProceduralTextureLibrary;
  private audio: AudioEngine;
  private pools: ObjectPools;
  private projectiles: ProjectileSystem;
  private navGrid: NavigationGrid;
  private colliders: AABB[];
  private isSoftwareGl: boolean;
  private callbacks: EnemyManagerCallbacks;

  private enemies: EnemyEntity[] = [];
  private hitMeshes: THREE.Object3D[] = [];
  private nextEnemySerial = 1;
  private maxAttackTokens = 2;

  // Pooled dodgeable crimson plasma bolts (InstancedMesh, zero GC!)
  private projMesh: THREE.InstancedMesh;
  private projData: PooledEnemyProjectile[] = [];
  private dummy = new THREE.Object3D();
  private colorObj = new THREE.Color();
  private upVec = new THREE.Vector3(0, 1, 0);

  private lastAiUpdateMs = 0;
  private unsubCoverInvalidation: () => void;
  private activeBounds = { minX: -27.2, maxX: 27.2, minZ: -27.2, maxZ: 27.2 };
  private hasCentralPit = true;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureLibrary,
    audio: AudioEngine,
    pools: ObjectPools,
    projectiles: ProjectileSystem,
    navGrid: NavigationGrid,
    colliders: AABB[],
    isSoftwareGl: boolean,
    callbacks: EnemyManagerCallbacks
  ) {
    this.scene = scene;
    this.textures = textures;
    this.audio = audio;
    this.pools = pools;
    this.projectiles = projectiles;
    this.navGrid = navGrid;
    this.colliders = colliders;
    this.isSoftwareGl = isSoftwareGl;
    this.callbacks = callbacks;

    // Build pooled enemy plasma bolt InstancedMesh (elongated glowing kinetic spear)
    const boltGeo = new THREE.CylinderGeometry(0.055, 0.085, 0.72, 6);
    boltGeo.rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
    });
    this.projMesh = new THREE.InstancedMesh(boltGeo, boltMat, MAX_ENEMY_PROJECTILES);
    this.projMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.projMesh.frustumCulled = false;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i++) {
      this.projMesh.setMatrixAt(i, zeroMat);
      this.projMesh.setColorAt(i, new THREE.Color(0xff1e42));
      this.projData.push({
        active: false,
        deflected: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 3.5,
        damage: 8,
        color: 0xff1e42,
        sourcePos: new THREE.Vector3(),
        nearMissTriggered: false,
      });
    }
    this.projMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.projMesh);

    // Subscribe to dynamic concrete cover invalidation so enemies react immediately!
    this.unsubCoverInvalidation = this.navGrid.onCoverInvalidated((coverId) => {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e.assignedCover && e.assignedCover.coverId === coverId) {
          e.assignedCover = null;
          e.state = 'flank';
          e.hitFlinchTimer = 0.25;
          e.repathTimer = 0;
          this.audio.playEnemyCommsChirp(
            { x: e.position.x, y: e.position.y + 1.5, z: e.position.z },
            1
          );
        }
      }
    });
  }

  public getHitMeshes(): THREE.Object3D[] {
    return this.hitMeshes;
  }

  public getAliveCount(): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].alive) n++;
    }
    return n;
  }

  public getActiveProjectileCount(): number {
    let n = 0;
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i++) {
      if (this.projData[i].active) n++;
    }
    return n;
  }

  public getLastAiUpdateMs(): number {
    return this.lastAiUpdateMs;
  }

  public spawnWave(
    wave: WaveDefinition,
    playerPos: NavVec3,
    enemyLevel = 1,
    playerLevel = 1
  ): number {
    this.maxAttackTokens = wave.maxAttackTokens;
    const scaling = getEnemyLevelScaling(enemyLevel, playerLevel);
    const effectiveHpScale = wave.hpScale * scaling.hpMult;
    let groundCursor = Math.floor(Math.random() * GROUND_SPAWN_POINTS.length);
    let sniperCursor = 0;
    let aerialCursor = 0;
    let spawned = 0;

    for (const entry of wave.entries) {
      for (let i = 0; i < entry.count; i++) {
        let spawn: NavVec3;
        if (entry.type === 'specter_9') {
          spawn = MEZZ_SNIPER_SPAWNS[sniperCursor++ % MEZZ_SNIPER_SPAWNS.length];
        } else if (entry.type === 'wasp_drone') {
          spawn = AERIAL_SPAWN_POINTS[aerialCursor++ % AERIAL_SPAWN_POINTS.length];
        } else if (entry.type === 'obelisk_warden') {
          spawn = { x: 0, y: 0, z: -15.5 };
        } else {
          // Pick a ground spawn point reasonably far (>11m) from player
          let chosen = GROUND_SPAWN_POINTS[groundCursor % GROUND_SPAWN_POINTS.length];
          for (let tries = 0; tries < GROUND_SPAWN_POINTS.length; tries++) {
            const candidate =
              GROUND_SPAWN_POINTS[(groundCursor + tries) % GROUND_SPAWN_POINTS.length];
            const dist = Math.hypot(candidate.x - playerPos.x, candidate.z - playerPos.z);
            if (dist >= 11.5) {
              chosen = candidate;
              groundCursor = (groundCursor + tries + 1) % GROUND_SPAWN_POINTS.length;
              break;
            }
          }
          spawn = {
            x: chosen.x + (Math.random() - 0.5) * 1.4,
            y: chosen.y,
            z: chosen.z + (Math.random() - 0.5) * 1.4,
          };
        }

        const id = `enemy_${this.nextEnemySerial++}_${entry.type}`;
        const entity = new EnemyEntity(
          id,
          entry.type,
          spawn,
          effectiveHpScale,
          this.textures,
          this.isSoftwareGl,
          enemyLevel,
          scaling.damageMult
        );
        this.scene.add(entity.root);
        for (const extra of entity.getWorldExtras()) {
          this.scene.add(extra);
        }
        this.enemies.push(entity);
        spawned++;

        // Spawn materialize shockwave & audio cue for boss
        if (entry.type === 'obelisk_warden') {
          this.projectiles.spawnShockwave(
            new THREE.Vector3(spawn.x, spawn.y + 1.8, spawn.z),
            6.5,
            0xffb800,
            0xff1e42,
            0.48
          );
          this.audio.playWardenChord({ x: spawn.x, y: spawn.y + 2, z: spawn.z });
        }
      }
    }

    this.rebuildHitMeshList();
    return spawned;
  }

  public setSectorEnvironment(
    colliders: AABB[],
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    hasCentralPit: boolean
  ): void {
    this.colliders = colliders;
    this.activeBounds = { ...bounds };
    this.hasCentralPit = hasCentralPit;
  }

  public spawnCampaignZone(params: {
    spawns: ZoneEnemySpawn[];
    bossHook?: BossEncounterHook;
    zoneBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    baseEnemyLevel: number;
    playerLevel: number;
    elevatedSpawns?: NavVec3[];
  }): number {
    this.activeBounds = {
      minX: params.zoneBounds.minX + 0.6,
      maxX: params.zoneBounds.maxX - 0.6,
      minZ: params.zoneBounds.minZ + 0.6,
      maxZ: params.zoneBounds.maxZ - 0.6,
    };
    this.maxAttackTokens = 3;
    let spawned = 0;

    const spawnOne = (
      entry: ZoneEnemySpawn,
      idx: number,
      totalInGroup: number
    ) => {
      const eLevel = Math.max(1, params.baseEnemyLevel + (entry.levelOffset ?? 0));
      const scaling = getEnemyLevelScaling(eLevel, params.playerLevel);
      const frac = totalInGroup <= 1 ? 0.5 : idx / (totalInGroup - 1);
      const spanX = this.activeBounds.maxX - this.activeBounds.minX;
      const spanZ = this.activeBounds.maxZ - this.activeBounds.minZ;

      let spawn: NavVec3;
      if (entry.elevated && params.elevatedSpawns && params.elevatedSpawns.length > 0) {
        const p = params.elevatedSpawns[spawned % params.elevatedSpawns.length];
        spawn = { x: p.x, y: p.y, z: p.z };
      } else if (entry.type === 'wasp_drone') {
        spawn = {
          x: this.activeBounds.minX + spanX * (0.2 + frac * 0.6),
          y: 4.4 + (idx % 2) * 1.1,
          z: this.activeBounds.minZ + spanZ * (0.25 + (idx % 3) * 0.18),
        };
      } else {
        const rawX = this.activeBounds.minX + spanX * (0.18 + frac * 0.64) + (Math.random() - 0.5) * 1.2;
        const rawZ = this.activeBounds.minZ + spanZ * (0.2 + ((idx * 37) % 100) * 0.0045);
        const cell = this.navGrid.worldToNearestCell(rawX, 0, rawZ);
        spawn = cell && cell.walkable ? { x: cell.x, y: cell.y, z: cell.z } : { x: rawX, y: 0, z: rawZ };
      }

      const id = `enemy_${this.nextEnemySerial++}_${entry.type}`;
      const entity = new EnemyEntity(
        id,
        entry.type,
        spawn,
        scaling.hpMult,
        this.textures,
        this.isSoftwareGl,
        eLevel,
        scaling.damageMult
      );
      this.scene.add(entity.root);
      for (const extra of entity.getWorldExtras()) {
        this.scene.add(extra);
      }
      this.enemies.push(entity);
      spawned++;
    };

    for (const entry of params.spawns) {
      for (let i = 0; i < entry.count; i++) {
        spawnOne(entry, i, entry.count);
      }
    }

    if (params.bossHook) {
      const bh = params.bossHook;
      // Phase 6 bespoke multi-phase bosses are spawned via BossManager; only spawn escorts here!
      for (const escort of bh.escorts) {
        for (let i = 0; i < escort.count; i++) {
          spawnOne(escort, i, escort.count);
        }
      }
    }

    this.rebuildHitMeshList();
    return spawned;
  }

  public spawnBossEscort(
    type: EnemyType,
    pos: { x: number; y: number; z: number },
    enemyLevel: number,
    playerLevel: number
  ): void {
    const scaling = getEnemyLevelScaling(enemyLevel, playerLevel);
    const id = `escort_${this.nextEnemySerial++}_${type}`;
    const entity = new EnemyEntity(
      id,
      type,
      pos,
      scaling.hpMult,
      this.textures,
      this.isSoftwareGl,
      enemyLevel,
      scaling.damageMult
    );
    this.scene.add(entity.root);
    for (const extra of entity.getWorldExtras()) {
      this.scene.add(extra);
    }
    this.enemies.push(entity);
    this.rebuildHitMeshList();
  }

  public spawnBossProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    color: number
  ): void {
    this.spawnEnemyProjectile(origin, dir, speed, damage, color);
  }

  public getActiveBossBarState(): BossHealthBarState | null {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      if (e.isBossOverride || e.type === 'obelisk_warden') {
        const shieldRatio = e.getShieldBarRatio();
        const maxShield = e.orbiterMaxHp > 0 ? e.orbiterMaxHp * e.orbiterHp.length : e.shieldCoreMaxHp;
        return {
          active: true,
          bossId: 'WARDEN_ALPHA',
          codeName: e.customCodeName ?? e.config.codeName,
          subtitle: e.bossSubtitle ?? e.config.designation,
          hp: Math.max(0, Math.round(e.hp)),
          maxHp: Math.max(1, Math.round(e.maxHp)),
          shield: Math.round(maxShield * shieldRatio),
          maxShield,
          level: e.enemyLevel,
          phase: 1,
          totalPhases: 2,
          phaseName: 'APEX ENGAGEMENT',
          stagger: 0,
          isStaggered: false,
          invulnerable: false,
          telegraphWarning: null,
          telegraphAccent: 'crimson',
          accent: e.bossAccent,
        };
      }
    }
    return null;
  }

  public clearAll(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.root);
      for (const extra of e.getWorldExtras()) {
        this.scene.remove(extra);
      }
      e.dispose();
    }
    this.enemies = [];
    this.hitMeshes = [];

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i++) {
      this.projData[i].active = false;
      this.projMesh.setMatrixAt(i, zeroMat);
    }
    this.projMesh.instanceMatrix.needsUpdate = true;
  }

  private rebuildHitMeshList(): void {
    this.hitMeshes.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      for (let m = 0; m < e.hitMeshes.length; m++) {
        this.hitMeshes.push(e.hitMeshes[m]);
      }
    }
  }

  private spawnEnemyProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    color: number
  ): void {
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i++) {
      const p = this.projData[i];
      if (!p.active) {
        p.active = true;
        p.deflected = false;
        p.pos.copy(origin);
        p.sourcePos.copy(origin);
        p.vel.copy(dir).normalize().multiplyScalar(speed);
        p.age = 0;
        p.maxAge = 3.4;
        p.damage = damage;
        p.color = color;
        p.nearMissTriggered = false;
        this.colorObj.setHex(color);
        this.projMesh.setColorAt(i, this.colorObj);
        if (this.projMesh.instanceColor) this.projMesh.instanceColor.needsUpdate = true;
        return;
      }
    }
  }

  public applyBallisticHit(params: {
    enemyId: string;
    hitZone: EnemyHitZone;
    orbiterIndex?: number;
    baseDamage: number;
    weaponId: WeaponId;
    hitPoint: THREE.Vector3;
    shotDir: THREE.Vector3;
    railPiercing: boolean;
    nowSec: number;
    critBonusMult?: number;
    armorShieldDamageMult?: number;
    elementalType?: 'kinetic' | 'cryo' | 'volt';
    playerLevel?: number;
    overdriveActive?: boolean;
    crystalShrapnel?: boolean;
  }): EnemyHitOutcome | null {
    const enemy = this.enemies.find((e) => e.id === params.enemyId && e.alive);
    if (!enemy) return null;

    const specialTags: string[] = [];
    const isCryo = enemy.cryoTimer > 0;
    const isChilled = enemy.cryoChillTimer > 0;
    const armorMult = params.armorShieldDamageMult ?? 1.0;
    const overdriveMult = params.overdriveActive ? 1.2 : 1.0;
    const elemental = params.elementalType ?? 'kinetic';
    const playerLv = params.playerLevel ?? 1;
    const highThreatDr = enemy.enemyLevel - playerLv >= 3 ? 0.82 : 1.0;

    // 1. AEGIS-V Front Prism Riot Shield handling
    if (enemy.type === 'aegis_v' && params.hitZone === 'shield' && enemy.shieldIntact) {
      if (!params.railPiercing) {
        this.audio.playShieldRicochet({
          x: params.hitPoint.x,
          y: params.hitPoint.y,
          z: params.hitPoint.z,
        });
        this.pools.spawnSparks(params.hitPoint, params.shotDir.clone().negate(), 0xffb800, 12);
        return {
          hit: true,
          blocked: true,
          killed: false,
          isCrit: false,
          isCryo,
          damageApplied: 0,
          specialTags: [],
          enemyType: enemy.type,
          enemyId: enemy.id,
          worldPos: params.hitPoint.clone(),
          popupText: 'BLOCKED',
          popupColor: 'gray',
        };
      }
      // >=75% Charged Rail-Lance PIERCES right through Aegis riot shield!
      specialTags.push('SHIELD PIERCE');
    }

    // 2. AEGIS-V Gold Shield Capacitor Core
    if (enemy.type === 'aegis_v' && params.hitZone === 'shield_core' && enemy.shieldIntact) {
      const coreDmg = Math.round(
        params.baseDamage * armorMult * overdriveMult * (isCryo ? 2.0 : isChilled ? 1.35 : 1.0)
      );
      enemy.shieldCoreHp = Math.max(0, enemy.shieldCoreHp - coreDmg);
      enemy.triggerHitFeedback(params.nowSec);
      this.pools.spawnSparks(params.hitPoint, params.shotDir.clone().negate(), 0xffb800, 16);
      if (enemy.shieldCoreHp <= 0) {
        enemy.shatterAegisShield();
        this.pools.spawnCrystalShatter(params.hitPoint, params.shotDir, 45, 0xff1e42, 0xffb800);
        this.audio.playShieldCoreBreak({
          x: params.hitPoint.x,
          y: params.hitPoint.y,
          z: params.hitPoint.z,
        });
        specialTags.push('SHIELD BREAK');
        this.callbacks.onSpecialEvent('SHIELD BREAK', 250, 'gold');
      }
      return {
        hit: true,
        blocked: false,
        killed: false,
        isCrit: true,
        isCryo,
        damageApplied: coreDmg,
        specialTags,
        enemyType: enemy.type,
        enemyId: enemy.id,
        worldPos: params.hitPoint.clone(),
        popupText: enemy.shieldCoreHp <= 0 ? 'SHIELD BREAK' : `${coreDmg}`,
        popupColor: 'gold',
      };
    }

    // 3. OBELISK-WARDEN Rotating Shield Orbiter Nodes
    if (enemy.type === 'obelisk_warden' && params.hitZone === 'orbiter_node') {
      const idx = params.orbiterIndex ?? 0;
      const orbDmg = Math.round(
        params.baseDamage * armorMult * overdriveMult * (isCryo ? 2.0 : isChilled ? 1.35 : 1.0)
      );
      const res = enemy.damageOrbiter(idx, orbDmg);
      enemy.triggerHitFeedback(params.nowSec);
      if (res.destroyed) {
        this.pools.spawnCrystalShatter(res.worldPos, params.shotDir, 26, 0xffb800, 0x00f0ff);
        this.audio.playShieldCoreBreak({
          x: res.worldPos.x,
          y: res.worldPos.y,
          z: res.worldPos.z,
        });
        this.callbacks.onSpecialEvent(
          res.allBroken ? 'WARDEN HEART EXPOSED' : 'SHIELD NODE SHATTERED',
          res.allBroken ? 350 : 180,
          'gold'
        );
      }
      return {
        hit: true,
        blocked: false,
        killed: false,
        isCrit: true,
        isCryo,
        damageApplied: orbDmg,
        specialTags,
        enemyType: enemy.type,
        enemyId: enemy.id,
        worldPos: params.hitPoint.clone(),
        popupText: res.destroyed ? 'NODE BREAK' : `${orbDmg}`,
        popupColor: 'gold',
      };
    }

    // 4. Standard Body / Head / Back Reactor Damage Calculation
    let isCrit = params.hitZone === 'head' || params.hitZone === 'back_reactor';
    const critExtra = params.critBonusMult ?? 1.0;
    let mult = 1.0;
    if (params.hitZone === 'back_reactor') {
      mult *= 2.5 * critExtra;
      specialTags.push('REACTOR CRIT');
    } else if (params.hitZone === 'head') {
      if (enemy.type === 'obelisk_warden' && enemy.getActiveOrbiterCount() > 0) {
        // Warden's Prism Heart is protected until all 3 orbiters are broken!
        isCrit = false;
        mult *= 0.45;
      } else {
        mult *= enemy.config.critMultiplier * critExtra;
      }
    } else if (enemy.type === 'obelisk_warden' && enemy.getActiveOrbiterCount() > 0) {
      mult *= 0.35;
    }

    // Elemental Core effects (Cryo-Lattice applies 3.5s chill + 35% shatter dmg)
    if (elemental === 'cryo') {
      enemy.cryoChillTimer = Math.max(enemy.cryoChillTimer, 3.5);
    }

    if (isCryo) {
      mult *= 2.0;
    } else if (isChilled || elemental === 'cryo') {
      mult *= 1.35;
    }

    if (enemy.tetheredByWarden) mult *= 0.6; // 40% Warden Overshield DR!
    mult *= overdriveMult * highThreatDr;

    const finalDmg = Math.max(1, Math.round(params.baseDamage * mult));
    const outcome = this.commitDamageToEnemy(
      enemy,
      finalDmg,
      params.weaponId,
      params.hitPoint,
      params.shotDir,
      isCrit,
      isCryo || enemy.cryoChillTimer > 0,
      specialTags,
      params.nowSec
    );

    // Volt-Arc Core: Chain-lightning arcs on Crit or Kill to up to 2 nearby enemies (5.5m)
    if (elemental === 'volt' && (isCrit || outcome.killed)) {
      this.triggerVoltArcChain(enemy.id, params.hitPoint, Math.round(finalDmg * 0.45), params.weaponId, params.nowSec);
    }

    // B5 Crystal Shrapnel: Killed enemy bursts razor shards damaging nearby hostiles & props within 5.5m
    if (outcome.killed && params.crystalShrapnel) {
      this.triggerCrystalShrapnel(enemy.id, enemy.getCenterWorldPos(), params.weaponId, params.nowSec);
    }

    return outcome;
  }

  private triggerVoltArcChain(
    sourceEnemyId: string,
    origin: THREE.Vector3,
    chainDmg: number,
    weaponId: WeaponId,
    nowSec: number
  ): void {
    const candidates: Array<{ target: EnemyEntity; dist: number; center: THREE.Vector3 }> = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const other = this.enemies[i];
      if (!other.alive || other.id === sourceEnemyId) continue;
      const c = other.getCenterWorldPos();
      const d = c.distanceTo(origin);
      if (d <= 5.5) {
        candidates.push({ target: other, dist: d, center: c });
      }
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.dist - b.dist);
    const chosen = candidates.slice(0, 2);

    this.audio.playVoltArcZap({ x: origin.x, y: origin.y, z: origin.z });
    for (const item of chosen) {
      this.pools.spawnVoltArc(origin, item.center, 0xffd24c);
      if (item.target.type === 'aegis_v' && item.target.shieldIntact) {
        item.target.shieldCoreHp = Math.max(0, item.target.shieldCoreHp - 45);
        if (item.target.shieldCoreHp <= 0) {
          item.target.shatterAegisShield();
          this.callbacks.onSpecialEvent('VOLT SHIELD DISRUPT', 250, 'gold');
        }
      }
      item.target.staggerTimer = Math.max(item.target.staggerTimer, 0.55);
      const dir = item.center.clone().sub(origin).normalize();
      this.commitDamageToEnemy(
        item.target,
        Math.max(10, chainDmg),
        weaponId,
        item.center,
        dir,
        false,
        false,
        ['VOLT ARC'],
        nowSec
      );
    }
  }

  private triggerCrystalShrapnel(
    sourceEnemyId: string,
    center: THREE.Vector3,
    weaponId: WeaponId,
    nowSec: number
  ): void {
    this.projectiles.spawnShockwave(center, 5.5, 0xff1e42, 0xffb800, 0.28);
    let hits = 0;
    for (let i = 0; i < this.enemies.length && hits < 5; i++) {
      const other = this.enemies[i];
      if (!other.alive || other.id === sourceEnemyId) continue;
      const oc = other.getCenterWorldPos();
      if (oc.distanceTo(center) > 5.5) continue;
      hits++;
      const dir = oc.clone().sub(center).normalize();
      this.commitDamageToEnemy(
        other,
        42,
        weaponId,
        oc,
        dir,
        false,
        other.cryoTimer > 0,
        ['CRYSTAL SHRAPNEL'],
        nowSec
      );
    }
    this.callbacks.onShrapnelBurst?.(center, 5.5);
  }

  // C6: Chrono Repulse Wave — reflects nearby enemy bolts at 2.2x velocity & staggers Stalkers!
  public deflectProjectilesNear(origin: THREE.Vector3, radius: number): number {
    let deflectedCount = 0;
    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i++) {
      const p = this.projData[i];
      if (!p.active || p.deflected) continue;
      if (p.pos.distanceTo(origin) <= radius) {
        p.deflected = true;
        p.vel.negate().multiplyScalar(2.2);
        p.age = 0;
        p.maxAge = 2.6;
        p.damage = 125;
        p.color = 0x00f0ff;
        this.colorObj.setHex(0x00f0ff);
        this.projMesh.setColorAt(i, this.colorObj);
        deflectedCount++;
      }
    }
    if (deflectedCount > 0 && this.projMesh.instanceColor) {
      this.projMesh.instanceColor.needsUpdate = true;
    }

    // Also stagger nearby STALKER-X / ground rushers caught in the repulse wave
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      if (e.position.distanceTo(origin) <= radius) {
        e.staggerTimer = Math.max(e.staggerTimer, e.type === 'stalker_x' ? 1.4 : 0.75);
        if (e.type === 'stalker_x') {
          e.state = 'staggered';
          e.hideAfterimages();
        }
      }
    }
    return deflectedCount;
  }

  // K6: Kinetic Slam — shockwave slam impact from airborne dive
  public applyKineticSlam(
    origin: THREE.Vector3,
    radius: number,
    fallHeight: number,
    nowSec: number
  ): EnemyHitOutcome[] {
    const outcomes: EnemyHitOutcome[] = [];
    const baseDmg = Math.round(65 + Math.max(0, fallHeight) * 18);
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const center = e.getCenterWorldPos();
      const dist = center.distanceTo(origin);
      if (dist > radius) continue;

      const falloff = Math.max(0.45, 1 - dist / radius);
      const dmg = Math.round(baseDmg * falloff * (e.cryoTimer > 0 ? 2.0 : 1.0));
      e.staggerTimer = Math.max(e.staggerTimer, 1.4);
      if (e.type === 'aegis_v' && e.shieldIntact && dist <= 4.5) {
        e.shatterAegisShield();
        this.callbacks.onSpecialEvent('SLAM SHIELD BREAK', 280, 'gold');
      }
      const dir = center.clone().sub(origin).normalize();
      const out = this.commitDamageToEnemy(
        e,
        dmg,
        'k9_spectre',
        center,
        dir,
        false,
        e.cryoTimer > 0,
        ['KINETIC SLAM'],
        nowSec
      );
      outcomes.push(out);
    }
    return outcomes;
  }

  public setThermalHighlights(active: boolean): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.alive) {
        e.setThermalHighlight(active);
      }
    }
  }

  public applyExplosionDamage(
    origin: THREE.Vector3,
    radius: number,
    maxDamage: number,
    sourceWeapon: WeaponId | 'airburst',
    nowSec: number
  ): EnemyHitOutcome[] {
    const outcomes: EnemyHitOutcome[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (!enemy.alive) continue;
      const center = enemy.getCenterWorldPos();
      const dist = center.distanceTo(origin);
      if (dist > radius) continue;

      const falloff = Math.max(0.32, 1 - dist / radius);
      const isCryo = enemy.cryoTimer > 0;
      let dmg = Math.round(maxDamage * falloff * (isCryo ? 2.0 : 1.0));
      if (enemy.tetheredByWarden) dmg = Math.round(dmg * 0.6);

      // Explosives bypass Aegis front shield and can shatter its core!
      if (enemy.type === 'aegis_v' && enemy.shieldIntact && dist < radius * 0.65) {
        enemy.shieldCoreHp -= dmg * 0.8;
        if (enemy.shieldCoreHp <= 0) {
          enemy.shatterAegisShield();
          this.callbacks.onSpecialEvent('SHIELD BREAK', 250, 'gold');
        }
      }

      const dir = center.clone().sub(origin).normalize();
      const outcome = this.commitDamageToEnemy(
        enemy,
        dmg,
        sourceWeapon,
        center,
        dir,
        false,
        isCryo,
        sourceWeapon === 'airburst' ? ['AIRBURST CHAIN'] : ['BLAST SHATTER'],
        nowSec
      );
      outcomes.push(outcome);
    }
    return outcomes;
  }

  public applyCryoNova(origin: THREE.Vector3, radius: number, nowSec: number): EnemyHitOutcome[] {
    const outcomes: EnemyHitOutcome[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (!enemy.alive) continue;
      const center = enemy.getCenterWorldPos();
      if (center.distanceTo(origin) > radius) continue;

      enemy.cryoTimer = 6.0;
      enemy.sniperLockTimer = 0;
      const dir = center.clone().sub(origin).normalize();
      const outcome = this.commitDamageToEnemy(
        enemy,
        32,
        'cryo',
        center,
        dir,
        false,
        true,
        ['CRYO-BRITTLE'],
        nowSec
      );
      outcomes.push(outcome);
    }
    return outcomes;
  }

  private commitDamageToEnemy(
    enemy: EnemyEntity,
    finalDmg: number,
    weaponId: WeaponId | 'airburst' | 'cryo',
    hitPoint: THREE.Vector3,
    shotDir: THREE.Vector3,
    isCrit: boolean,
    isCryo: boolean,
    specialTags: string[],
    nowSec: number
  ): EnemyHitOutcome {
    enemy.hp = Math.max(0, enemy.hp - finalDmg);
    const poppedArmor = enemy.triggerHitFeedback(nowSec);
    if (poppedArmor) {
      this.pools.spawnCrystalShatter(hitPoint, shotDir, 12, 0x3b4458, enemy.config.accentHex);
    }

    // Shooting SPECTER-9 during targeting lock flinches & resets its lock!
    if (enemy.type === 'specter_9' && enemy.state === 'sniper_lock') {
      enemy.sniperLockTimer = Math.max(0, enemy.sniperLockTimer - 0.85);
      enemy.state = 'in_cover';
      enemy.updateLaserBeam(false, hitPoint, hitPoint, 0);
    }

    // WASP-DRONE below 35% HP enters kamikaze dive-bomb mode!
    if (
      enemy.type === 'wasp_drone' &&
      enemy.hp > 0 &&
      !enemy.kamikazeTriggered &&
      enemy.hp <= enemy.maxHp * 0.35
    ) {
      enemy.kamikazeTriggered = true;
      enemy.state = 'kamikaze';
      this.audio.playWaspScream({ x: enemy.position.x, y: enemy.position.y, z: enemy.position.z });
    }

    let killed = false;
    if (enemy.hp <= 0) {
      killed = true;
      this.killEnemy(enemy, weaponId, hitPoint, shotDir, isCrit, isCryo, specialTags, nowSec);
    }

    const popupColor: 'white' | 'gold' | 'cyan' | 'gray' = isCrit
      ? 'gold'
      : isCryo
        ? 'cyan'
        : 'white';

    return {
      hit: true,
      blocked: false,
      killed,
      isCrit,
      isCryo,
      damageApplied: finalDmg,
      specialTags,
      enemyType: enemy.type,
      enemyId: enemy.id,
      worldPos: hitPoint.clone(),
      popupText: isCrit ? `${finalDmg}!` : `${finalDmg}`,
      popupColor,
    };
  }

  private killEnemy(
    enemy: EnemyEntity,
    weaponId: WeaponId | 'airburst' | 'cryo',
    hitPoint: THREE.Vector3,
    shotDir: THREE.Vector3,
    wasCrit: boolean,
    wasCryo: boolean,
    specialTags: string[],
    nowSec: number
  ): void {
    enemy.alive = false;
    enemy.hasAttackToken = false;
    enemy.root.visible = false;
    enemy.updateLaserBeam(false, hitPoint, hitPoint, 0);
    enemy.updateTetherBeams([null, null]);
    enemy.hideAfterimages();

    const center = enemy.getCenterWorldPos();
    const primaryHex = wasCryo ? 0x6ef6ff : enemy.config.accentHex;
    const secondaryHex = wasCryo ? 0xd8fdff : 0x2a3140;

    // 36–85 physical shatter shards + collectible golden Resonance Shards + Rare Prism Cores!
    this.pools.spawnCrystalShatter(center, shotDir, enemy.config.shatterShards, primaryHex, secondaryHex);
    const pickupCount = enemy.type === 'obelisk_warden' ? 7 : enemy.config.tier === 2 ? 4 : 2;
    this.pools.spawnResonancePickups(center, pickupCount);

    // Phase 4 Prism Core drops: 100% from OBELISK-WARDEN, 30% from AEGIS-V
    if (enemy.type === 'obelisk_warden') {
      this.pools.spawnPrismCorePickup(center, 1);
    } else if (enemy.type === 'aegis_v' && Math.random() < 0.3) {
      this.pools.spawnPrismCorePickup(center, 1);
    }

    this.audio.playCrystalShatter(enemy.type === 'obelisk_warden' ? 1.45 : 1.05, {
      x: center.x,
      y: center.y,
      z: center.z,
    });

    // Special Archetype Kill Triggers
    if (enemy.type === 'stalker_x' && (enemy.state === 'dash_charge' || enemy.state === 'dashing')) {
      specialTags.push('INTERCEPT CRIT');
      this.callbacks.onSpecialEvent('INTERCEPT CRIT', 350, 'crimson');
    }

    if (enemy.type === 'obelisk_warden') {
      specialTags.push('WARDEN DOWN');
      this.projectiles.spawnShockwave(center, 9.5, 0xffb800, 0xff1e42, 0.55);
      this.callbacks.onSpecialEvent('WARDEN DOWN', 650, 'gold');
    }

    // WASP-DRONE mid-air volatile airburst detonation damaging nearby enemies!
    if (enemy.type === 'wasp_drone' && enemy.kamikazeTriggered && weaponId !== 'airburst') {
      specialTags.push('AIRBURST DETONATION');
      this.projectiles.spawnShockwave(center, 7.5, 0x00f0ff, 0xffffff, 0.42);
      this.audio.playWaspAirburst({ x: center.x, y: center.y, z: center.z });
      this.callbacks.onSpecialEvent('AIRBURST DETONATION', 400, 'cyan');
      this.applyExplosionDamage(center, 7.5, 115, 'airburst', nowSec);
    }

    this.rebuildHitMeshList();
    this.callbacks.onEnemyKilled(enemy, weaponId, specialTags, wasCrit, wasCryo);
  }

  public update(
    simDt: number,
    elapsed: number,
    playerPos: NavVec3,
    playerVel: NavVec3,
    cryoHazards: CryoHazardSnapshot[]
  ): void {
    const t0 = performance.now();

    // 1. Reset Warden overshield tether status each frame, then re-evaluate active Wardens
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].tetheredByWarden = false;
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const w = this.enemies[i];
      if (!w.alive || w.type !== 'obelisk_warden') continue;
      this.updateWardenTethers(w);
    }

    // 2. Collect currently occupied cover node IDs and active attack token count
    const occupiedCover = new Set<string>();
    let activeTokens = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      if (e.assignedCover) occupiedCover.add(e.assignedCover.id);
      if (e.hasAttackToken) activeTokens++;
    }

    // 3. Step each enemy's tactical AI & movement (fully obeying simDt / Chrono-Focus!)
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;

      if (e.cryoTimer > 0) e.cryoTimer = Math.max(0, e.cryoTimer - simDt);
      if (e.cryoChillTimer > 0) e.cryoChillTimer = Math.max(0, e.cryoChillTimer - simDt);
      if (e.staggerTimer > 0) {
        e.staggerTimer = Math.max(0, e.staggerTimer - simDt);
        e.hasAttackToken = false;
        e.updateVisuals(simDt, elapsed, 0);
        if (e.staggerTimer <= 0) e.state = 'advance';
        continue;
      }

      const speedMult = e.cryoTimer > 0 ? 0.15 : e.cryoChillTimer > 0 ? 0.6 : 1.0;
      const distToPlayer = Math.hypot(
        playerPos.x - e.position.x,
        playerPos.z - e.position.z
      );

      // Desired yaw facing player
      const targetYaw = Math.atan2(playerPos.x - e.position.x, playerPos.z - e.position.z);
      let dYaw = targetYaw - e.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      e.yaw += dYaw * Math.min(1, simDt * 7.5 * speedMult);

      // Archetype behavior dispatch
      if (e.type === 'wasp_drone') {
        activeTokens = this.stepWaspAI(e, simDt, elapsed, playerPos, speedMult, activeTokens);
      } else if (e.type === 'stalker_x') {
        this.stepStalkerAI(e, simDt, elapsed, playerPos, distToPlayer, speedMult);
      } else if (e.type === 'specter_9') {
        activeTokens = this.stepSpecterAI(
          e,
          simDt,
          elapsed,
          playerPos,
          occupiedCover,
          cryoHazards,
          speedMult,
          activeTokens
        );
      } else if (e.type === 'obelisk_warden') {
        this.stepWardenAI(e, simDt, elapsed, playerPos, distToPlayer, speedMult);
      } else {
        // STRIKER-01 & AEGIS-V tactical cover / flank / advance infantry
        activeTokens = this.stepInfantryAI(
          e,
          simDt,
          elapsed,
          playerPos,
          playerVel,
          distToPlayer,
          occupiedCover,
          cryoHazards,
          speedMult,
          activeTokens
        );
      }
    }

    // 4. Update Pooled Dodgeable Enemy Plasma Bolts
    this.updateProjectiles(simDt, playerPos);

    this.lastAiUpdateMs = performance.now() - t0;
  }

  private updateWardenTethers(warden: EnemyEntity): void {
    const candidates: Array<{ ally: EnemyEntity; dist: number }> = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const other = this.enemies[i];
      if (!other.alive || other.id === warden.id || other.type === 'obelisk_warden') continue;
      const d = warden.position.distanceTo(other.position);
      if (d <= 24) {
        candidates.push({ ally: other, dist: d });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const chosen = candidates.slice(0, 2);
    const targets: Array<THREE.Vector3 | null> = [null, null];
    warden.tetheredAllyIds = [];
    for (let i = 0; i < chosen.length; i++) {
      chosen[i].ally.tetheredByWarden = true;
      warden.tetheredAllyIds.push(chosen[i].ally.id);
      targets[i] = chosen[i].ally.getCenterWorldPos();
    }
    warden.updateTetherBeams(targets);
  }

  private moveAlongPath(e: EnemyEntity, simDt: number, speed: number): number {
    if (e.path.length === 0 || e.pathIndex >= e.path.length) return 0;
    const wp = e.path[e.pathIndex];
    const dx = wp.x - e.position.x;
    const dz = wp.z - e.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.7) {
      e.pathIndex++;
      return 0;
    }
    const step = Math.min(dist, speed * simDt);
    e.position.x += (dx / dist) * step;
    e.position.z += (dz / dist) * step;
    // Smoothly interpolate vertical height for stair/mezzanine transitions
    e.position.y += (wp.y - e.position.y) * Math.min(1, simDt * 5.5);

    // Clamp inside active sector / zone bounds and outside central pit if present
    e.position.x = Math.max(this.activeBounds.minX, Math.min(this.activeBounds.maxX, e.position.x));
    e.position.z = Math.max(this.activeBounds.minZ, Math.min(this.activeBounds.maxZ, e.position.z));
    if (this.hasCentralPit && e.position.y < 1.5 && Math.abs(e.position.x) < 5.05 && Math.abs(e.position.z) < 5.05) {
      if (Math.abs(e.position.x) > Math.abs(e.position.z)) {
        e.position.x = Math.sign(e.position.x || 1) * 5.2;
      } else {
        e.position.z = Math.sign(e.position.z || 1) * 5.2;
      }
    }
    return speed;
  }

  private stepInfantryAI(
    e: EnemyEntity,
    simDt: number,
    elapsed: number,
    playerPos: NavVec3,
    playerVel: NavVec3,
    distToPlayer: number,
    occupiedCover: Set<string>,
    cryoHazards: CryoHazardSnapshot[],
    speedMult: number,
    activeTokens: number
  ): number {
    const isAegis = e.type === 'aegis_v';
    let movedSpeed = 0;
    e.repathTimer -= simDt;
    e.attackCooldown -= simDt * speedMult;

    if (isAegis && e.shieldIntact) {
      // AEGIS-V marches deliberately toward player behind its Riot Shield!
      if (e.repathTimer <= 0) {
        e.repathTimer = 0.7;
        e.path = this.navGrid.findPath(e.position, playerPos);
        e.pathIndex = 0;
      }
      if (distToPlayer > e.config.idealRange * 0.78) {
        movedSpeed = this.moveAlongPath(e, simDt, e.config.moveSpeed * speedMult);
      }
    } else {
      // STRIKER-01 (or unshielded AEGIS) uses dynamic cover & lateral flanking
      if (!e.assignedCover || !e.assignedCover.valid || e.coverStayTimer <= 0) {
        const node = this.navGrid.selectBestCoverNode({
          enemyPos: e.position,
          playerPos,
          idealDist: e.config.idealRange,
          preferElevated: false,
          occupiedNodeIds: occupiedCover,
          cryoHazards,
          colliders: this.colliders,
          flankBiasSign: e.flankSign,
        });
        if (node) {
          if (e.assignedCover) occupiedCover.delete(e.assignedCover.id);
          e.assignedCover = node;
          occupiedCover.add(node.id);
          e.path = this.navGrid.findPath(e.position, node.position);
          e.pathIndex = 0;
          e.state = 'seek_cover';
          e.coverStayTimer = 4.2 + Math.random() * 2.5;
          e.repathTimer = 1.2;
        } else if (e.repathTimer <= 0) {
          e.repathTimer = 0.85;
          e.path = this.navGrid.findPath(e.position, playerPos);
          e.pathIndex = 0;
          e.state = 'advance';
        }
      }

      if (e.assignedCover) {
        const dCov = Math.hypot(
          e.assignedCover.position.x - e.position.x,
          e.assignedCover.position.z - e.position.z
        );
        if (dCov > 0.95) {
          movedSpeed = this.moveAlongPath(e, simDt, e.config.moveSpeed * speedMult);
          e.state = 'seek_cover';
        } else {
          e.coverStayTimer -= simDt;
          e.state = e.burstRemaining > 0 ? 'peek_fire' : 'in_cover';
        }
      } else if (distToPlayer > e.config.idealRange) {
        movedSpeed = this.moveAlongPath(e, simDt, e.config.moveSpeed * speedMult);
      }
    }

    // Firing logic with Attack Token throttling
    const eyeFrom = { x: e.position.x, y: e.position.y + 1.55, z: e.position.z };
    const playerTarget = { x: playerPos.x, y: playerPos.y + 1.32, z: playerPos.z };
    const canSee = distToPlayer < 38 && hasLineOfSight(eyeFrom, playerTarget, this.colliders, false);

    if (e.burstRemaining > 0) {
      e.burstSubTimer -= simDt * speedMult;
      if (e.burstSubTimer <= 0) {
        const muzzle = e.getMuzzleWorldPos();
        // Slight predictive lead + dodgeable spread
        const leadT = Math.min(0.45, distToPlayer / e.config.projectileSpeed) * 0.38;
        const aim = new THREE.Vector3(
          playerPos.x + playerVel.x * leadT + (Math.random() - 0.5) * 0.65,
          playerPos.y + 1.28 + (Math.random() - 0.5) * 0.35,
          playerPos.z + playerVel.z * leadT + (Math.random() - 0.5) * 0.65
        );
        const dir = aim.sub(muzzle).normalize();

        if (isAegis) {
          // 5-pellet wide dodgeable crimson scatter burst
          for (let p = 0; p < 5; p++) {
            const pDir = dir.clone();
            pDir.x += (Math.random() - 0.5) * 0.14;
            pDir.y += (Math.random() - 0.5) * 0.08;
            pDir.z += (Math.random() - 0.5) * 0.14;
            this.spawnEnemyProjectile(
              muzzle,
              pDir,
              e.config.projectileSpeed,
              Math.round(e.config.projectileDamage * e.damageScale),
              0xffb800
            );
          }
          this.audio.playEnemyPlasmaShot({ x: muzzle.x, y: muzzle.y, z: muzzle.z }, true);
        } else {
          this.spawnEnemyProjectile(
            muzzle,
            dir,
            e.config.projectileSpeed,
            Math.round(e.config.projectileDamage * e.damageScale),
            0xff1e42
          );
          this.audio.playEnemyPlasmaShot({ x: muzzle.x, y: muzzle.y, z: muzzle.z }, false);
        }

        e.burstRemaining--;
        e.burstSubTimer = 0.16;
        if (e.burstRemaining <= 0) {
          e.hasAttackToken = false;
          activeTokens = Math.max(0, activeTokens - 1);
          e.attackCooldown = e.config.attackCooldown * (0.85 + Math.random() * 0.35);
        }
      }
    } else if (e.attackCooldown <= 0 && canSee && activeTokens < this.maxAttackTokens) {
      e.hasAttackToken = true;
      activeTokens++;
      e.burstRemaining = isAegis ? 1 : 3;
      e.burstSubTimer = 0.12;
      e.state = 'peek_fire';
    }

    e.updateVisuals(simDt, elapsed, movedSpeed);
    return activeTokens;
  }

  private stepStalkerAI(
    e: EnemyEntity,
    simDt: number,
    elapsed: number,
    playerPos: NavVec3,
    distToPlayer: number,
    speedMult: number
  ): void {
    e.attackCooldown -= simDt * speedMult;
    e.repathTimer -= simDt;
    let movedSpeed = 0;

    if (e.state === 'dash_charge') {
      // 0.45s telegraphed Phase-Dash wind-up!
      e.dashTimer -= simDt * speedMult;
      if (e.dashTimer <= 0) {
        e.state = 'dashing';
        e.dashTimer = 0.36;
        e.dashHitApplied = false;
        e.dashDir
          .set(playerPos.x - e.position.x, 0, playerPos.z - e.position.z)
          .normalize();
      }
      e.updateVisuals(simDt, elapsed, 0);
      return;
    }

    if (e.state === 'dashing') {
      e.dashTimer -= simDt * speedMult;
      const dashSpd = 22.5 * speedMult;
      e.position.x += e.dashDir.x * dashSpd * simDt;
      e.position.z += e.dashDir.z * dashSpd * simDt;
      e.position.x = Math.max(this.activeBounds.minX, Math.min(this.activeBounds.maxX, e.position.x));
      e.position.z = Math.max(this.activeBounds.minZ, Math.min(this.activeBounds.maxZ, e.position.z));
      movedSpeed = dashSpd;

      const dNow = Math.hypot(playerPos.x - e.position.x, playerPos.z - e.position.z);
      if (!e.dashHitApplied && dNow < 2.25 && Math.abs(playerPos.y - e.position.y) < 1.9) {
        e.dashHitApplied = true;
        this.callbacks.onPlayerDamaged(
          Math.round(e.config.projectileDamage * e.damageScale),
          e.position.clone(),
          'STALKER PHASE-SLASH'
        );
      }

      if (e.dashTimer <= 0) {
        e.state = 'advance';
        e.attackCooldown = e.config.attackCooldown;
        e.hideAfterimages();
      }
      e.updateVisuals(simDt, elapsed, movedSpeed);
      return;
    }

    // Relentlessly hunt player & vault waist-high cover!
    if (e.repathTimer <= 0) {
      e.repathTimer = 0.45;
      e.path = this.navGrid.findPath(e.position, playerPos, { canVault: true });
      e.pathIndex = 0;
    }
    movedSpeed = this.moveAlongPath(e, simDt, e.config.moveSpeed * speedMult);

    // Trigger telegraphed Phase-Dash at mid-close range (4.2m .. 10.5m)
    if (
      e.attackCooldown <= 0 &&
      distToPlayer <= 10.5 &&
      distToPlayer >= 2.6 &&
      Math.abs(playerPos.y - e.position.y) < 2.2
    ) {
      e.state = 'dash_charge';
      e.dashTimer = 0.45;
      this.audio.playStalkerDash({ x: e.position.x, y: e.position.y + 1.2, z: e.position.z });
    } else if (e.attackCooldown <= 0 && distToPlayer < 2.6 && Math.abs(playerPos.y - e.position.y) < 1.8) {
      this.callbacks.onPlayerDamaged(
        Math.round(e.config.projectileDamage * 0.85 * e.damageScale),
        e.position.clone(),
        'STALKER BLADE'
      );
      e.attackCooldown = 1.25;
    }

    e.updateVisuals(simDt, elapsed, movedSpeed);
  }

  private stepSpecterAI(
    e: EnemyEntity,
    simDt: number,
    elapsed: number,
    playerPos: NavVec3,
    occupiedCover: Set<string>,
    cryoHazards: CryoHazardSnapshot[],
    speedMult: number,
    activeTokens: number
  ): number {
    e.attackCooldown -= simDt * speedMult;
    let movedSpeed = 0;

    if (!e.assignedCover || !e.assignedCover.valid) {
      const perch = this.navGrid.selectBestCoverNode({
        enemyPos: e.position,
        playerPos,
        idealDist: e.config.idealRange,
        preferElevated: true,
        occupiedNodeIds: occupiedCover,
        cryoHazards,
        colliders: this.colliders,
      });
      if (perch) {
        e.assignedCover = perch;
        occupiedCover.add(perch.id);
        e.path = this.navGrid.findPath(e.position, perch.position);
        e.pathIndex = 0;
      }
    }

    if (e.assignedCover) {
      const d = Math.hypot(
        e.assignedCover.position.x - e.position.x,
        e.assignedCover.position.z - e.position.z
      );
      if (d > 1.0) {
        movedSpeed = this.moveAlongPath(e, simDt, e.config.moveSpeed * speedMult);
      }
    }

    const muzzle = e.getMuzzleWorldPos();
    const playerAim = new THREE.Vector3(playerPos.x, playerPos.y + 1.38, playerPos.z);
    const hasLos = hasLineOfSight(
      { x: muzzle.x, y: muzzle.y, z: muzzle.z },
      { x: playerAim.x, y: playerAim.y, z: playerAim.z },
      this.colliders,
      false
    );

    if (e.state === 'sniper_lock') {
      if (!hasLos) {
        // Player broke LOS by sliding behind cover! Cancel lock cleanly!
        e.state = 'in_cover';
        e.sniperLockTimer = 0;
        e.hasAttackToken = false;
        activeTokens = Math.max(0, activeTokens - 1);
        e.updateLaserBeam(false, muzzle, playerAim, 0);
      } else {
        e.sniperLockTimer += simDt * speedMult;
        const progress = Math.min(1, e.sniperLockTimer / 1.4);
        e.updateLaserBeam(true, muzzle, playerAim, progress);

        e.sniperPulseAcc += simDt * speedMult;
        const pulseInterval = Math.max(0.11, 0.34 - progress * 0.24);
        if (e.sniperPulseAcc >= pulseInterval) {
          e.sniperPulseAcc = 0;
          this.audio.playSpecterLockPulse({ x: muzzle.x, y: muzzle.y, z: muzzle.z }, progress);
        }

        if (e.sniperLockTimer >= 1.4) {
          // FIRE blistering rail sniper beam!
          this.audio.playSpecterSniperShot({ x: muzzle.x, y: muzzle.y, z: muzzle.z });
          this.pools.spawnTracer(muzzle, playerAim, 0xff1e42, 0.42);
          this.callbacks.onPlayerDamaged(
            Math.round(e.config.projectileDamage * e.damageScale),
            muzzle.clone(),
            'SPECTER-9 RAIL SNIPER'
          );
          e.sniperLockTimer = 0;
          e.state = 'in_cover';
          e.hasAttackToken = false;
          activeTokens = Math.max(0, activeTokens - 1);
          e.attackCooldown = e.config.attackCooldown;
          e.updateLaserBeam(false, muzzle, playerAim, 0);
        }
      }
    } else {
      e.updateLaserBeam(false, muzzle, playerAim, 0);
      if (e.attackCooldown <= 0 && hasLos && activeTokens < this.maxAttackTokens) {
        e.state = 'sniper_lock';
        e.sniperLockTimer = 0;
        e.sniperPulseAcc = 0;
        e.hasAttackToken = true;
        activeTokens++;
      }
    }

    e.updateVisuals(simDt, elapsed, movedSpeed);
    return activeTokens;
  }

  private stepWaspAI(
    e: EnemyEntity,
    simDt: number,
    elapsed: number,
    playerPos: NavVec3,
    speedMult: number,
    activeTokens: number
  ): number {
    e.attackCooldown -= simDt * speedMult;

    if (e.kamikazeTriggered) {
      // Dive-bomb straight toward player's chest!
      const tgt = new THREE.Vector3(playerPos.x, playerPos.y + 1.15, playerPos.z);
      const dir = tgt.clone().sub(e.position);
      const dist = dir.length();
      if (dist < 1.55) {
        // Kamikaze self-detonation
        e.alive = false;
        e.root.visible = false;
        this.projectiles.spawnShockwave(e.position, 4.8, 0xff1e42, 0xffffff, 0.35);
        this.pools.spawnCrystalShatter(e.position, dir.normalize(), 30, 0xff1e42, 0xffffff);
        this.audio.playWaspAirburst({ x: e.position.x, y: e.position.y, z: e.position.z });
        this.callbacks.onPlayerDamaged(30, e.position.clone(), 'WASP KAMIKAZE');
        this.rebuildHitMeshList();
        return activeTokens;
      }
      dir.normalize();
      e.position.addScaledVector(dir, 13.5 * speedMult * simDt);
      e.updateVisuals(simDt, elapsed, 13.5);
      return activeTokens;
    }

    // Agile 3D aerial orbiting around ideal engagement ring
    const orbitAngle = elapsed * 0.72 * e.flankSign + e.getHoverTargetAltitude();
    const goalX = Math.max(-24, Math.min(24, playerPos.x + Math.cos(orbitAngle) * e.config.idealRange));
    const goalZ = Math.max(-24, Math.min(24, playerPos.z + Math.sin(orbitAngle) * e.config.idealRange));
    const goalY = Math.max(2.6, Math.min(7.4, e.getHoverTargetAltitude() + Math.sin(elapsed * 2.1) * 0.75));

    const toGoal = new THREE.Vector3(goalX - e.position.x, goalY - e.position.y, goalZ - e.position.z);
    const dist = toGoal.length();
    if (dist > 0.4) {
      toGoal.normalize();
      e.position.addScaledVector(toGoal, e.config.moveSpeed * speedMult * simDt);
    }

    // 2-shot micro-bolt aerial bursts
    if (e.burstRemaining > 0) {
      e.burstSubTimer -= simDt * speedMult;
      if (e.burstSubTimer <= 0) {
        const muzzle = e.getMuzzleWorldPos();
        const aim = new THREE.Vector3(
          playerPos.x + (Math.random() - 0.5) * 0.6,
          playerPos.y + 1.35 + (Math.random() - 0.5) * 0.35,
          playerPos.z + (Math.random() - 0.5) * 0.6
        );
        this.spawnEnemyProjectile(
          muzzle,
          aim.sub(muzzle).normalize(),
          e.config.projectileSpeed,
          Math.round(e.config.projectileDamage * e.damageScale),
          0x00f0ff
        );
        this.audio.playEnemyPlasmaShot({ x: muzzle.x, y: muzzle.y, z: muzzle.z }, false);
        e.burstRemaining--;
        e.burstSubTimer = 0.18;
        if (e.burstRemaining <= 0) {
          e.hasAttackToken = false;
          activeTokens = Math.max(0, activeTokens - 1);
          e.attackCooldown = e.config.attackCooldown;
        }
      }
    } else if (e.attackCooldown <= 0 && activeTokens < this.maxAttackTokens) {
      const muzzle = e.getMuzzleWorldPos();
      if (
        hasLineOfSight(
          { x: muzzle.x, y: muzzle.y, z: muzzle.z },
          { x: playerPos.x, y: playerPos.y + 1.35, z: playerPos.z },
          this.colliders,
          false
        )
      ) {
        e.hasAttackToken = true;
        activeTokens++;
        e.burstRemaining = 2;
        e.burstSubTimer = 0.1;
      }
    }

    e.updateVisuals(simDt, elapsed, e.config.moveSpeed);
    return activeTokens;
  }

  private stepWardenAI(
    e: EnemyEntity,
    simDt: number,
    elapsed: number,
    playerPos: NavVec3,
    distToPlayer: number,
    speedMult: number
  ): void {
    e.attackCooldown -= simDt * speedMult;
    e.repathTimer -= simDt;
    let movedSpeed = 0;

    // Glide majestically around active arena center keeping sightlines over allies & player
    if (e.repathTimer <= 0) {
      e.repathTimer = 1.4;
      const cx = (this.activeBounds.minX + this.activeBounds.maxX) * 0.5;
      const cz = (this.activeBounds.minZ + this.activeBounds.maxZ) * 0.5;
      const orbitR = Math.min(
        11.5,
        Math.max(4.5, Math.min(this.activeBounds.maxX - this.activeBounds.minX, this.activeBounds.maxZ - this.activeBounds.minZ) * 0.32)
      );
      const desiredAngle = Math.atan2(e.position.z - cz, e.position.x - cx) + 0.55 * e.flankSign;
      const goal: NavVec3 = {
        x: cx + Math.cos(desiredAngle) * orbitR,
        y: 0,
        z: cz + Math.sin(desiredAngle) * orbitR,
      };
      e.path = this.navGrid.findPath(e.position, goal);
      e.pathIndex = 0;
    }
    movedSpeed = this.moveAlongPath(e, simDt, e.config.moveSpeed * speedMult);

    // Fire horizontal 5-bolt resonance arc players can slide under or jump over!
    if (e.attackCooldown <= 0 && distToPlayer < 42) {
      const muzzle = e.getMuzzleWorldPos();
      const baseDir = new THREE.Vector3(
        playerPos.x - muzzle.x,
        playerPos.y + 1.25 - muzzle.y,
        playerPos.z - muzzle.z
      ).normalize();

      for (let k = -2; k <= 2; k++) {
        const arcDir = baseDir.clone().applyAxisAngle(this.upVec, k * 0.11);
        this.spawnEnemyProjectile(
          muzzle,
          arcDir,
          e.config.projectileSpeed,
          Math.round(e.config.projectileDamage * e.damageScale),
          0xffb800
        );
      }
      this.audio.playEnemyPlasmaShot({ x: muzzle.x, y: muzzle.y, z: muzzle.z }, true);
      e.attackCooldown = e.config.attackCooldown;
    }

    e.updateVisuals(simDt, elapsed, movedSpeed);
  }

  private updateProjectiles(simDt: number, playerPos: NavVec3): void {
    const playerChest = new THREE.Vector3(playerPos.x, playerPos.y + 1.12, playerPos.z);
    const playerEye = new THREE.Vector3(playerPos.x, playerPos.y + 1.62, playerPos.z);
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    let dirty = false;

    for (let i = 0; i < MAX_ENEMY_PROJECTILES; i++) {
      const p = this.projData[i];
      if (!p.active) continue;
      dirty = true;

      p.age += simDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.projMesh.setMatrixAt(i, zeroMat);
        continue;
      }

      const prevX = p.pos.x;
      const prevY = p.pos.y;
      const prevZ = p.pos.z;
      p.pos.addScaledVector(p.vel, simDt);

      // Wall / intact-cover collision check
      if (
        !hasLineOfSight(
          { x: prevX, y: prevY, z: prevZ },
          { x: p.pos.x, y: p.pos.y, z: p.pos.z },
          this.colliders,
          false
        )
      ) {
        this.pools.spawnSparks(p.pos, p.vel.clone().negate().normalize(), p.color, 6);
        p.active = false;
        this.projMesh.setMatrixAt(i, zeroMat);
        continue;
      }

      if (p.deflected) {
        // Reflected cyan bolts strike enemies for massive counter damage!
        let hitEnemy = false;
        for (let k = 0; k < this.enemies.length; k++) {
          const e = this.enemies[k];
          if (!e.alive) continue;
          const center = e.getCenterWorldPos();
          if (p.pos.distanceTo(center) <= Math.max(0.85, e.config.radius * 1.35)) {
            this.pools.spawnSparks(p.pos, p.vel.clone().negate().normalize(), 0x00f0ff, 14);
            this.commitDamageToEnemy(
              e,
              p.damage,
              'k9_spectre',
              center,
              p.vel.clone().normalize(),
              true,
              e.cryoTimer > 0,
              ['CHRONO DEFLECT'],
              performance.now() * 0.001
            );
            this.callbacks.onSpecialEvent('CHRONO DEFLECT', 450, 'cyan');
            p.active = false;
            this.projMesh.setMatrixAt(i, zeroMat);
            hitEnemy = true;
            break;
          }
        }
        if (hitEnemy) continue;
      } else {
        // Check player hit capsule (generous crouch/slide ducking clearance!)
        const dx = p.pos.x - playerChest.x;
        const dz = p.pos.z - playerChest.z;
        const horizDist = Math.hypot(dx, dz);
        const inHeight = p.pos.y >= playerPos.y + 0.15 && p.pos.y <= playerPos.y + 1.72;
        if (horizDist <= 0.56 && inHeight) {
          this.callbacks.onPlayerDamaged(p.damage, p.sourcePos.clone(), 'HOSTILE PLASMA');
          p.active = false;
          this.projMesh.setMatrixAt(i, zeroMat);
          continue;
        }

        // Near-miss spatial zip/whiz audio within 1.25m of player head!
        if (!p.nearMissTriggered) {
          const headDist = p.pos.distanceTo(playerEye);
          if (headDist <= 1.25 && headDist > 0.58) {
            p.nearMissTriggered = true;
            this.audio.playNearMissWhiz({ x: p.pos.x, y: p.pos.y, z: p.pos.z });
            this.callbacks.onNearMissDodge(p.pos.clone());
          }
        }
      }

      // Orient & write pooled matrix
      this.dummy.position.copy(p.pos);
      this.dummy.lookAt(
        p.pos.x + p.vel.x,
        p.pos.y + p.vel.y,
        p.pos.z + p.vel.z
      );
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.projMesh.setMatrixAt(i, this.dummy.matrix);
    }

    if (dirty) {
      this.projMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public getCompassBlips(playerPos: NavVec3, playerYaw: number): CompassBlip[] {
    const out: CompassBlip[] = [];
    // Forward vector in our FPS yaw convention: (-sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const dx = e.position.x - playerPos.x;
      const dz = e.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const forwardDot = (dx * fwdX + dz * fwdZ) / dist;
      const rightDot = (dx * rightX + dz * rightZ) / dist;
      const relAngleRad = Math.atan2(rightDot, forwardDot);

      out.push({
        id: e.id,
        relAngleRad,
        isBoss: e.type === 'obelisk_warden',
        dist,
        enemyType: e.type,
      });
    }
    return out;
  }

  public getHudOverlaySnapshots(
    aimedEnemyId: string | null,
    nowSec: number,
    playerLevel = 1
  ): EnemyHudOverlaySnapshot[] {
    const out: EnemyHudOverlaySnapshot[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const isBoss = e.isBossOverride || e.type === 'obelisk_warden';
      const damaged = e.hp < e.maxHp || (e.type === 'aegis_v' && e.shieldCoreHp < e.shieldCoreMaxHp);
      const recentlyHit = nowSec - e.lastDamagedTime < 6.0;
      const highThreat = e.enemyLevel - playerLevel >= 3;
      const showBar = isBoss || damaged || recentlyHit || highThreat || e.id === aimedEnemyId;
      if (!showBar) continue;

      out.push({
        id: e.id,
        codeName: e.customCodeName ?? e.config.codeName,
        enemyLevel: e.enemyLevel,
        highThreat,
        isBoss,
        worldPos: {
          x: e.position.x,
          y: e.position.y + (e.type === 'wasp_drone' ? 0.78 : e.config.height + 0.34),
          z: e.position.z,
        },
        hpRatio: Math.max(0, e.hp / e.maxHp),
        shieldRatio: e.getShieldBarRatio(),
        cryoBrittle: e.cryoTimer > 0 || e.cryoChillTimer > 0,
        tethered: e.tetheredByWarden,
        showBar,
      });
    }
    return out;
  }

  public dispose(): void {
    this.unsubCoverInvalidation();
    this.clearAll();
    this.scene.remove(this.projMesh);
    this.projMesh.geometry.dispose();
    (this.projMesh.material as THREE.Material).dispose();
  }
}
