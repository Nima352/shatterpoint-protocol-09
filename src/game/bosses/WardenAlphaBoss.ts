import * as THREE from 'three';
import type { WeaponId } from '../../types/game';
import { BaseBoss, type BossContext, type BossHitTag } from './BaseBoss';

interface ArmorPlateState {
  id: string;
  mesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

type WardenAttackState =
  | 'idle'
  | 'slam_windup'
  | 'slam_recover'
  | 'barrage'
  | 'laser_charge'
  | 'laser_sweep';

export class WardenAlphaBoss extends BaseBoss {
  public readonly xpReward = 450;
  public readonly shardReward = 400;
  public readonly prismCoreReward = 1;
  public readonly deathHitStopSec = 0.11;
  public readonly deathShardCount = 125;

  private bodyPivot = new THREE.Group();
  private torsoGroup = new THREE.Group();
  private rightArmPivot = new THREE.Group();
  private leftArmPivot = new THREE.Group();
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();

  private coreMat!: THREE.MeshStandardMaterial;
  private ventMats: THREE.MeshStandardMaterial[] = [];
  private armorPlates: ArmorPlateState[] = [];

  // Visual telegraph ring & sweeping containment laser
  private slamTelegraphRing!: THREE.Mesh;
  private laserBeamMesh!: THREE.Mesh;
  private laserCoreMesh!: THREE.Mesh;
  private laserGroup = new THREE.Group();

  private attackState: WardenAttackState = 'idle';
  private stateTimer = 1.1;
  private attackCounter = 0;
  private stepAccum = 0;
  private barrageRemaining = 0;
  private barrageTick = 0;

  // Laser sweep parameters
  private laserSweepStartYaw = 0;
  private laserSweepDir = 1;
  private laserHeightY = 1.65; // Alternates high (slide under) & low (jump over)!
  private laserTickDamageCooldown = 0;
  private laserDestructTick = 0;

  constructor(params: {
    instanceId: string;
    level: number;
    spawnPos: { x: number; y: number; z: number };
    ctx: BossContext;
    overclocked?: boolean;
  }) {
    const levelScale = 1 + Math.max(0, params.level - 1) * 0.13;
    super({
      instanceId: params.instanceId,
      bossId: 'WARDEN_ALPHA',
      codeName: 'WARDEN-ALPHA',
      subtitle: 'CONTAINMENT JUGGERNAUT',
      accent: 'crimson',
      level: params.level,
      maxHp: Math.round(1450 * levelScale),
      maxShield: Math.round(280 * levelScale),
      totalPhases: 2,
      phaseConfigs: [
        { phase: 1, name: 'HEAVY SUPPRESSION', hpThresholdRatio: 1.0 },
        { phase: 2, name: 'OVERCLOCK PROTOCOL', hpThresholdRatio: 0.5, commsId: 's1_warden_p2' },
      ],
      spawnPos: params.spawnPos,
      ctx: params.ctx,
      overclocked: params.overclocked,
    });

    this.buildProceduralRig();
  }

  private buildProceduralRig(): void {
    const obsidianMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x161922,
        roughness: 0.34,
        metalness: 0.82,
      })
    );
    const gunmetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a3140,
        roughness: 0.42,
        metalness: 0.78,
      })
    );
    this.coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2a4b,
        emissive: new THREE.Color(0xff1e42),
        emissiveIntensity: 3.4,
        roughness: 0.12,
        metalness: 0.3,
      })
    );
    const armorPlateBaseMat = new THREE.MeshStandardMaterial({
      color: 0x640e1d,
      emissive: new THREE.Color(0xff1e42),
      emissiveIntensity: 1.5,
      roughness: 0.22,
      metalness: 0.45,
    });

    this.rootGroup.add(this.bodyPivot);

    // Legs (3.4m towering silhouette)
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 1.35, 0.64));
    const footGeo = this.trackGeo(new THREE.BoxGeometry(0.72, 0.28, 0.98));

    this.leftLegPivot.position.set(-0.62, 1.35, 0);
    const lLeg = this.tagHitMesh(new THREE.Mesh(legGeo, obsidianMat), 'left_leg', false);
    lLeg.position.y = -0.62;
    const lFoot = new THREE.Mesh(footGeo, gunmetalMat);
    lFoot.position.set(0, -1.21, 0.12);
    this.leftLegPivot.add(lLeg, lFoot);

    this.rightLegPivot.position.set(0.62, 1.35, 0);
    const rLeg = this.tagHitMesh(new THREE.Mesh(legGeo, obsidianMat), 'right_leg', false);
    rLeg.position.y = -0.62;
    const rFoot = new THREE.Mesh(footGeo, gunmetalMat);
    rFoot.position.set(0, -1.21, 0.12);
    this.rightLegPivot.add(rLeg, rFoot);
    this.bodyPivot.add(this.leftLegPivot, this.rightLegPivot);

    // Pelvis & Heavy Siege Torso
    this.torsoGroup.position.set(0, 1.48, 0);
    this.bodyPivot.add(this.torsoGroup);

    const pelvis = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.75, 0.44, 1.05)), gunmetalMat),
      'pelvis',
      false
    );
    const chest = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.1, 1.32, 1.24)), obsidianMat),
      'torso',
      false
    );
    chest.position.y = 0.85;
    this.torsoGroup.add(pelvis, chest);

    // Central Pulsing Reactor Core (2.5x CRIT weakpoint, protected by chest plate!)
    const coreMesh = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.46, 1)), this.coreMat),
      'reactor_core',
      true
    );
    coreMesh.position.set(0, 0.88, 0.66);
    this.torsoGroup.add(coreMesh);

    // Armored Monolith Head with Crimson Slit Visor (also weakpoint!)
    const head = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.76, 0.56, 0.72)), obsidianMat),
      'head',
      true
    );
    head.position.set(0, 1.76, 0.08);
    const visor = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.64, 0.14, 0.12)), this.coreMat),
      'visor',
      true
    );
    visor.position.set(0, 1.78, 0.44);
    this.torsoGroup.add(head, visor);

    // Phase 2 Thermal Shoulder Vents
    const ventGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.48, 0.54));
    for (const sx of [-0.72, 0.72]) {
      const vMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x261218,
          emissive: new THREE.Color(0xff4518),
          emissiveIntensity: 0.35,
          roughness: 0.3,
          metalness: 0.7,
        })
      );
      this.ventMats.push(vMat);
      const vent = new THREE.Mesh(ventGeo, vMat);
      vent.position.set(sx, 1.66, -0.35);
      this.torsoGroup.add(vent);
    }

    // 4 Individually Destructible Glowing Crimson Prism Armor Plates!
    const plateHp = Math.round(this.maxHp * 0.11);
    const plateSpecs: Array<{
      id: string;
      parent: THREE.Object3D;
      size: [number, number, number];
      pos: [number, number, number];
    }> = [
      { id: 'plate_l_pauldron', parent: this.torsoGroup, size: [0.68, 0.76, 1.15], pos: [-1.32, 1.25, 0.08] },
      { id: 'plate_r_pauldron', parent: this.torsoGroup, size: [0.68, 0.76, 1.15], pos: [1.32, 1.25, 0.08] },
      { id: 'plate_chest', parent: this.torsoGroup, size: [1.18, 0.88, 0.28], pos: [0, 0.88, 0.82] },
      { id: 'plate_knee', parent: this.rightLegPivot, size: [0.76, 0.68, 0.32], pos: [0, -0.45, 0.42] },
    ];
    for (const sp of plateSpecs) {
      const mat = this.trackMat(armorPlateBaseMat.clone());
      const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(...sp.size)), mat);
      mesh.position.set(...sp.pos);
      this.tagHitMesh(mesh, sp.id, false, { armorPlateId: sp.id });
      sp.parent.add(mesh);
      this.armorPlates.push({
        id: sp.id,
        mesh,
        hp: plateHp,
        maxHp: plateHp,
        destroyed: false,
      });
    }

    // RIGHT ARM: Massive Kinetic Pile-Driver Hammer
    this.rightArmPivot.position.set(1.42, 1.16, 0.08);
    const rUpper = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.46, 1.15, 0.46)), gunmetalMat),
      'right_arm',
      false
    );
    rUpper.position.y = -0.45;
    const shaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 2.5, 8)), gunmetalMat);
    shaft.position.set(0, -1.1, 0.92);
    shaft.rotation.x = Math.PI * 0.42;
    const hammerHead = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.76, 0.72, 1.12)), obsidianMat);
    hammerHead.position.set(0, -1.42, 1.98);
    const hammerGlow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.82, 0.22, 1.16)), this.coreMat);
    hammerGlow.position.set(0, -1.42, 1.98);
    this.rightArmPivot.add(rUpper, shaft, hammerHead, hammerGlow);
    this.torsoGroup.add(this.rightArmPivot);

    // LEFT ARM: Rotary Prism Emitter
    this.leftArmPivot.position.set(-1.42, 1.16, 0.08);
    const lUpper = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.46, 1.08, 0.46)), gunmetalMat),
      'left_arm',
      false
    );
    lUpper.position.y = -0.42;
    const emitter = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 1.35, 8)), obsidianMat);
    emitter.rotation.x = Math.PI / 2;
    emitter.position.set(0, -0.88, 0.65);
    const emitterTip = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8)), this.coreMat);
    emitterTip.rotation.x = Math.PI / 2;
    emitterTip.position.set(0, -0.88, 1.36);
    this.leftArmPivot.add(lUpper, emitter, emitterTip);
    this.torsoGroup.add(this.leftArmPivot);

    // Seismic Slam Ground Telegraph Ring
    const ringGeo = this.trackGeo(new THREE.RingGeometry(2.6, 3.2, 36));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff1e42,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.slamTelegraphRing = new THREE.Mesh(ringGeo, ringMat);
    this.slamTelegraphRing.position.y = 0.08;
    this.slamTelegraphRing.visible = false;
    this.rootGroup.add(this.slamTelegraphRing);

    // Phase 2 Sweeping Containment Volumetric Laser Beam
    const beamLen = 30;
    const outerBeamGeo = this.trackGeo(new THREE.CylinderGeometry(0.26, 0.26, beamLen, 10, 1, true));
    outerBeamGeo.rotateX(Math.PI / 2);
    outerBeamGeo.translate(0, 0, beamLen * 0.5);
    const outerBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff1e42,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const innerBeamGeo = this.trackGeo(new THREE.CylinderGeometry(0.09, 0.09, beamLen, 8));
    innerBeamGeo.rotateX(Math.PI / 2);
    innerBeamGeo.translate(0, 0, beamLen * 0.5);
    const innerBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.laserBeamMesh = new THREE.Mesh(outerBeamGeo, outerBeamMat);
    this.laserCoreMesh = new THREE.Mesh(innerBeamGeo, innerBeamMat);
    this.laserGroup.add(this.laserBeamMesh, this.laserCoreMesh);
    this.laserGroup.visible = false;
    this.ctx.scene.add(this.laserGroup);
  }

  protected onEnterPhase(phase: 1 | 2 | 3): void {
    if (phase === 2) {
      for (const vm of this.ventMats) {
        vm.emissive.setHex(0xff1e42);
        vm.emissiveIntensity = 3.8;
      }
      this.coreMat.emissiveIntensity = 4.6;
      this.attackState = 'idle';
      this.stateTimer = 0.75;
      this.telegraphWarning = 'OVERCLOCK PROTOCOL ENGAGED';
      this.telegraphAccent = 'crimson';
    }
  }

  protected onStaggerVisual(staggered: boolean): void {
    this.laserGroup.visible = false;
    this.slamTelegraphRing.visible = false;
    if (staggered) {
      this.bodyPivot.position.y = -0.68;
      this.torsoGroup.rotation.x = 0.34;
      this.attackState = 'idle';
      this.stateTimer = 0.7;
    } else {
      this.bodyPivot.position.y = 0;
      this.torsoGroup.rotation.x = 0;
    }
  }

  protected onCustomPartHit(
    tag: BossHitTag,
    baseDamage: number,
    _weaponId: WeaponId | 'kinetic_slam' | 'chrono_repulse' | 'airburst',
    hitPoint: THREE.Vector3
  ) {
    if (tag.armorPlateId) {
      const plate = this.armorPlates.find((p) => p.id === tag.armorPlateId);
      if (plate && !plate.destroyed) {
        plate.hp -= baseDamage;
        const ratio = Math.max(0, plate.hp / plate.maxHp);
        const mat = plate.mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 1.5 + (1 - ratio) * 3.0;

        if (plate.hp <= 0) {
          plate.destroyed = true;
          plate.mesh.visible = false;
          this.ctx.spawnCrystalBurst(hitPoint, 26, 0xff1e42, 1.15);
          this.ctx.playAudio('armor_break', hitPoint);
          this.ctx.addCameraTrauma(0.32);
          this.ctx.pushStyleEvent('ARMOR PLATE SHATTERED', 300, 'crimson');
          return {
            handled: true,
            damageOverride: Math.round(baseDamage + this.maxHp * 0.065),
            wasCrit: true,
            extraStagger: 30,
            armorPlateDestroyed: true,
          };
        }
        return {
          handled: true,
          damageOverride: Math.round(baseDamage * 0.65),
          wasCrit: false,
          extraStagger: 6,
        };
      }
    }

    // If hitting reactor_core while chest plate is destroyed -> full 2.5x crit!
    return { handled: false };
  }

  protected updateBehavior(simDt: number, _realDt: number, playerPos: THREE.Vector3): void {
    const toPlayerX = playerPos.x - this.position.x;
    const toPlayerZ = playerPos.z - this.position.z;
    const horizDist = Math.hypot(toPlayerX, toPlayerZ) || 1;
    const targetYaw = Math.atan2(toPlayerX, toPlayerZ);

    // Smoothly turn toward player unless mid laser sweep
    if (this.attackState !== 'laser_sweep') {
      let diff = targetYaw - this.rootGroup.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.rootGroup.rotation.y += diff * Math.min(1, simDt * 4.5);
    }

    // Stride forward when idle and far from player
    if (this.attackState === 'idle') {
      this.laserGroup.visible = false;
      this.slamTelegraphRing.visible = false;
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, 0, simDt * 6);
      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, 0, simDt * 6);

      if (horizDist > 7.5) {
        const moveSpeed = this.phase === 2 ? 4.9 : 3.7;
        const step = moveSpeed * simDt;
        const nx = this.position.x + (toPlayerX / horizDist) * step;
        const nz = this.position.z + (toPlayerZ / horizDist) * step;
        const b = this.ctx.arenaBounds;
        this.position.x = THREE.MathUtils.clamp(nx, b.minX + 2.2, b.maxX - 2.2);
        this.position.z = THREE.MathUtils.clamp(nz, b.minZ + 2.2, b.maxZ - 2.2);
        this.rootGroup.position.copy(this.position);

        this.stepAccum += simDt * (this.phase === 2 ? 5.8 : 4.6);
        this.leftLegPivot.rotation.x = Math.sin(this.stepAccum) * 0.42;
        this.rightLegPivot.rotation.x = -Math.sin(this.stepAccum) * 0.42;
        this.bodyPivot.position.y = Math.abs(Math.sin(this.stepAccum)) * 0.14;
        if (Math.sin(this.stepAccum) > 0.96 && Math.cos(this.stepAccum) > 0) {
          this.ctx.playAudio('hydraulic_step', this.position);
        }
      } else {
        this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, 0, simDt * 6);
        this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, 0, simDt * 6);
      }

      this.stateTimer -= simDt;
      if (this.stateTimer <= 0) {
        this.chooseNextAttack(horizDist);
      }
      return;
    }

    // 1. SEISMIC SHOCKWAVE SLAM WINDUP (0.85s telegraph)
    if (this.attackState === 'slam_windup') {
      this.stateTimer -= simDt;
      const p = 1 - Math.max(0, this.stateTimer / 0.85);
      this.rightArmPivot.rotation.x = -2.15 * p;
      this.slamTelegraphRing.visible = true;
      const ringScale = 0.65 + p * 0.85;
      this.slamTelegraphRing.scale.setScalar(ringScale);
      (this.slamTelegraphRing.material as THREE.MeshBasicMaterial).opacity = 0.35 + p * 0.6;

      if (this.stateTimer <= 0) {
        this.slamTelegraphRing.visible = false;
        this.rightArmPivot.rotation.x = 0.65;
        this.telegraphWarning = null;
        this.ctx.playAudio('seismic_slam', this.position);
        this.ctx.addCameraTrauma(0.55);
        this.spawnGroundShockwave({
          origin: this.position.clone(),
          maxRadius: 24,
          speed: this.phase === 2 ? 15.5 : 12.8,
          height: 1.15,
          damage: 28,
          colorHex: 0xff1e42,
        });
        this.ctx.spawnCrystalBurst(this.position.clone().add(new THREE.Vector3(0, 0.35, 0)), 18, 0xff1e42, 0.9);
        this.attackState = 'slam_recover';
        this.stateTimer = 0.65;
      }
      return;
    }

    if (this.attackState === 'slam_recover') {
      this.stateTimer -= simDt;
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, 0, simDt * 6);
      if (this.stateTimer <= 0) {
        this.attackState = 'idle';
        this.stateTimer = this.phase === 2 ? 1.1 : 1.55;
      }
      return;
    }

    // 2. KINETIC BARRAGE (7 staggered crimson plasma bolts in a fan)
    if (this.attackState === 'barrage') {
      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, -1.15, simDt * 8);
      this.barrageTick -= simDt;
      if (this.barrageTick <= 0 && this.barrageRemaining > 0) {
        this.barrageTick = 0.12;
        const idx = 7 - this.barrageRemaining;
        const spreadAngle = (idx - 3) * 0.11;
        const muzzle = this.position.clone().add(new THREE.Vector3(0, 2.05, 0));
        const aim = playerPos.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(muzzle).normalize();
        const cosA = Math.cos(spreadAngle);
        const sinA = Math.sin(spreadAngle);
        const dir = new THREE.Vector3(
          aim.x * cosA - aim.z * sinA,
          aim.y,
          aim.x * sinA + aim.z * cosA
        ).normalize();

        this.ctx.spawnEnemyBolt({
          origin: muzzle,
          direction: dir,
          speed: this.phase === 2 ? 25 : 21,
          damage: 14,
          colorHex: 0xff1e42,
          radius: 0.2,
        });
        this.barrageRemaining--;
      }
      if (this.barrageRemaining <= 0) {
        this.telegraphWarning = null;
        this.attackState = 'idle';
        this.stateTimer = this.phase === 2 ? 1.15 : 1.65;
      }
      return;
    }

    // 3. PHASE 2: SWEEPING CONTAINMENT LASER (0.9s charge -> 180° sweep slicing destructible cover!)
    if (this.attackState === 'laser_charge') {
      this.stateTimer -= simDt;
      this.leftArmPivot.rotation.x = -1.4;
      this.laserGroup.visible = true;
      this.laserGroup.position.set(this.position.x, this.position.y + this.laserHeightY, this.position.z);
      this.laserGroup.rotation.set(0, this.laserSweepStartYaw, 0);
      this.laserBeamMesh.scale.set(0.18, 0.18, 1);
      this.laserCoreMesh.scale.set(0.35, 0.35, 1);

      if (this.stateTimer <= 0) {
        this.attackState = 'laser_sweep';
        this.stateTimer = 2.15;
        this.laserTickDamageCooldown = 0;
        this.laserDestructTick = 0;
        this.ctx.playAudio('laser_sweep', this.position);
      }
      return;
    }

    if (this.attackState === 'laser_sweep') {
      this.stateTimer -= simDt;
      const p = 1 - Math.max(0, this.stateTimer / 2.15);
      const sweepYaw = this.laserSweepStartYaw + this.laserSweepDir * Math.PI * p;
      this.rootGroup.rotation.y = sweepYaw;

      this.laserGroup.visible = true;
      this.laserGroup.position.set(this.position.x, this.position.y + this.laserHeightY, this.position.z);
      this.laserGroup.rotation.set(0, sweepYaw, 0);
      this.laserBeamMesh.scale.set(1.0 + Math.sin(this.elapsed * 32) * 0.15, 1.0, 1);
      this.laserCoreMesh.scale.set(1.0, 1.0, 1);

      const beamOrigin = this.laserGroup.position;
      const beamDir = new THREE.Vector3(Math.sin(sweepYaw), 0, Math.cos(sweepYaw)).normalize();

      // Physically slice through destructible glass & concrete pillars in the beam's path!
      this.laserDestructTick -= simDt;
      if (this.laserDestructTick <= 0) {
        this.laserDestructTick = 0.1;
        this.ctx.damageDestructiblesAlongRay(beamOrigin, beamDir, 28, 95);
      }

      // Check player hit (High sweep y=1.65 -> Slide/Crouch under! Low sweep y=0.72 -> Jump over!)
      this.laserTickDamageCooldown = Math.max(0, this.laserTickDamageCooldown - simDt);
      if (this.laserTickDamageCooldown <= 0) {
        const toPl = new THREE.Vector3(
          playerPos.x - beamOrigin.x,
          0,
          playerPos.z - beamOrigin.z
        );
        const along = toPl.dot(beamDir);
        if (along > 1.2 && along < 28) {
          const perpSq = toPl.lengthSq() - along * along;
          if (perpSq < 0.85 * 0.85) {
            const isHighSweep = this.laserHeightY > 1.3;
            const playerTopY = playerPos.y + (this.ctx.getPlayerVelocity().length() > 8.5 ? 1.1 : 1.72);
            const hitVertically = isHighSweep
              ? playerTopY > this.laserHeightY - 0.25
              : playerPos.y < this.laserHeightY + 0.35;
            if (hitVertically) {
              this.laserTickDamageCooldown = 0.38;
              this.ctx.damagePlayer(Math.round(20 * this.ctx.getEnemyDamageMultiplier()), beamOrigin);
              this.ctx.addCameraTrauma(0.32);
            }
          }
        }
      }

      if (this.stateTimer <= 0) {
        this.laserGroup.visible = false;
        this.telegraphWarning = null;
        this.attackState = 'idle';
        this.stateTimer = 1.35;
      }
    }
  }

  private chooseNextAttack(_horizDist: number): void {
    this.attackCounter++;
    if (this.phase === 2 && this.attackCounter % 3 === 0) {
      // Sweeping Containment Laser (alternates high slide-under vs low jump-over)
      const highSweep = (this.attackCounter / 3) % 2 === 1;
      this.laserHeightY = highSweep ? 1.62 : 0.72;
      this.laserSweepDir = highSweep ? 1 : -1;
      this.laserSweepStartYaw = this.rootGroup.rotation.y - this.laserSweepDir * (Math.PI * 0.5);
      this.attackState = 'laser_charge';
      this.stateTimer = 0.9;
      this.telegraphWarning = highSweep
        ? 'CONTAINMENT LASER SWEEP // SLIDE UNDER [C]'
        : 'LOW CONTAINMENT LASER // JUMP OVER [SPACE]';
      this.telegraphAccent = 'crimson';
      this.ctx.playAudio('laser_charge', this.position);
      return;
    }

    if (this.attackCounter % 2 === 1) {
      // Seismic Shockwave Slam
      this.attackState = 'slam_windup';
      this.stateTimer = 0.85;
      this.telegraphWarning = 'SEISMIC SLAM INCOMING // JUMP OR WALL-RUN';
      this.telegraphAccent = 'crimson';
      return;
    }

    // Kinetic Barrage
    this.attackState = 'barrage';
    this.barrageRemaining = 7;
    this.barrageTick = 0.15;
    this.telegraphWarning = 'KINETIC BARRAGE // STRAFE OR CHRONO-REPULSE';
    this.telegraphAccent = 'crimson';
  }

  protected onDeathSpectacle(): void {
    this.laserGroup.visible = false;
    this.slamTelegraphRing.visible = false;
    const center = this.position.clone().add(new THREE.Vector3(0, 1.9, 0));
    this.ctx.spawnCrystalBurst(center, this.deathShardCount, 0xff1e42, 1.45);
    this.ctx.spawnShockwaveVfx(center, 0xffb800, 11.0);
  }

  public override dispose(): void {
    this.ctx.scene.remove(this.laserGroup);
    super.dispose();
  }
}
