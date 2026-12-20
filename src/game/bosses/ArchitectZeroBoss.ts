import * as THREE from 'three';
import type { WeaponId } from '../../types/game';
import { BaseBoss, type BossContext, type BossHitTag } from './BaseBoss';

interface OrbitNodeState {
  id: string;
  mesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  orbitRadius: number;
  orbitHeight: number;
  angleOffset: number;
  kind: 'pylon' | 'anchor';
}

interface TimePulseOrb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

type ArchitectAttackState =
  | 'idle'
  | 'cross_laser_charge'
  | 'cross_laser_sweep'
  | 'nova_charge'
  | 'time_orbs';

export class ArchitectZeroBoss extends BaseBoss {
  public readonly xpReward = 2000;
  public readonly shardReward = 2000;
  public readonly prismCoreReward = 3;
  public readonly deathHitStopSec = 0.12;
  public readonly deathShardCount = 160;

  private coreGroup = new THREE.Group();
  private tesseractShell!: THREE.Mesh;
  private singularityEye!: THREE.Mesh;
  private eyeMat!: THREE.MeshStandardMaterial;
  private shellMat!: THREE.MeshStandardMaterial;

  // 3 Gigantic Concentric Procedural Golden Prism Rings
  private rings: THREE.Mesh[] = [];
  private ringMats: THREE.MeshStandardMaterial[] = [];

  // Orbiting Shield Pylons (Phase 1) & Golden Core Anchors (Phase 2)
  private orbitNodes: OrbitNodeState[] = [];
  private shieldOpenTimer = 0; // >0 means containment shell dropped -> full DPS window!

  // Cross-Sweep Golden Laser Arrays
  private laserGroup = new THREE.Group();
  private laserBeams: THREE.Mesh[] = [];
  private laserYaw = 0;
  private laserHitCooldown = 0;

  // Phase 3 Resonance Nova Charge & Time-Pulse Orbs
  private novaVortexMesh!: THREE.Mesh;
  private novaDamageAccum = 0;
  private timeOrbs: TimePulseOrb[] = [];
  private timeOrbGeo!: THREE.IcosahedronGeometry;

  private attackState: ArchitectAttackState = 'idle';
  private stateTimer = 1.4;
  private attackCounter = 0;
  private echoSpawnCooldown = 7.0;
  private droneAudioTimer = 0.5;

  constructor(params: {
    instanceId: string;
    level: number;
    spawnPos: { x: number; y: number; z: number };
    ctx: BossContext;
    overclocked?: boolean;
  }) {
    const levelScale = 1 + Math.max(0, params.level - 1) * 0.12;
    super({
      instanceId: params.instanceId,
      bossId: 'ARCHITECT_ZERO',
      codeName: 'ARCHITECT-0 // THE SINGULARITY',
      subtitle: 'CORE ZERO SOVEREIGN CONSTRUCT',
      accent: 'gold',
      level: params.level,
      maxHp: Math.round(2350 * levelScale),
      maxShield: Math.round(520 * levelScale),
      totalPhases: 3,
      phaseConfigs: [
        { phase: 1, name: 'PROTOCOL: ORDER', hpThresholdRatio: 1.0 },
        { phase: 2, name: 'PROTOCOL: FRACTURE', hpThresholdRatio: 0.66, commsId: 's6_arch_p2' },
        { phase: 3, name: 'PROTOCOL: SINGULARITY COLLAPSE', hpThresholdRatio: 0.33, commsId: 's6_arch_p3' },
      ],
      spawnPos: params.spawnPos,
      ctx: params.ctx,
      overclocked: params.overclocked,
    });

    this.buildProceduralDeityRig();
    this.spawnPhase1Pylons();
  }

  private buildProceduralDeityRig(): void {
    this.coreGroup.position.set(0, 5.4, 0);
    this.rootGroup.add(this.coreGroup);

    // Outer Obsidian-Gold Tesseract Containment Shell
    this.shellMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x10131c,
        emissive: new THREE.Color(0xffb800),
        emissiveIntensity: 0.9,
        roughness: 0.18,
        metalness: 0.92,
        wireframe: false,
      })
    );
    this.tesseractShell = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(2.35, 0)), this.shellMat),
      'tesseract_shell',
      false
    );
    this.coreGroup.add(this.tesseractShell);

    // Inner Blazing Golden-White Singularity Eye (2.5x CRIT WEAKPOINT)
    this.eyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff8dc,
        emissive: new THREE.Color(0xffd24d),
        emissiveIntensity: 4.2,
        roughness: 0.06,
        metalness: 0.25,
      })
    );
    this.singularityEye = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.IcosahedronGeometry(1.42, 1)), this.eyeMat),
      'singularity_eye',
      true
    );
    this.coreGroup.add(this.singularityEye);

    // 3 Gigantic Concentric Rotating Procedural Golden Prism Rings
    const ringSpecs: Array<[number, number]> = [
      [5.2, 0.32],
      [8.4, 0.38],
      [11.6, 0.44],
    ];
    for (let i = 0; i < ringSpecs.length; i++) {
      const [rad, tube] = ringSpecs[i];
      const rMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffc845,
          roughness: 0.18,
          metalness: 0.94,
          emissive: new THREE.Color(0xffb800),
          emissiveIntensity: 1.25,
        })
      );
      this.ringMats.push(rMat);
      const ring = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(rad, tube, 10, 48)), rMat);
      ring.rotation.set(i * 0.58, i * 0.41, 0);
      this.rings.push(ring);
      this.coreGroup.add(ring);
    }

    // Cross-Sweep Golden Laser Array (2 orthogonal 32m beams sweeping floor)
    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 34, 8));
    beamGeo.rotateZ(Math.PI / 2);
    const beamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffc845,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const beamA = new THREE.Mesh(beamGeo, beamMat);
    const beamB = new THREE.Mesh(beamGeo, beamMat);
    beamB.rotation.y = Math.PI / 2;
    this.laserBeams.push(beamA, beamB);
    this.laserGroup.add(beamA, beamB);
    this.laserGroup.position.set(this.position.x, 1.05, this.position.z);
    this.laserGroup.visible = false;
    this.ctx.scene.add(this.laserGroup);

    // Phase 3 Resonance Nova Charge Vortex Sphere
    const vortexGeo = this.trackGeo(new THREE.SphereGeometry(4.2, 18, 14));
    const vortexMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb800,
        transparent: true,
        opacity: 0.25,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.novaVortexMesh = new THREE.Mesh(vortexGeo, vortexMat);
    this.novaVortexMesh.visible = false;
    this.coreGroup.add(this.novaVortexMesh);

    this.timeOrbGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.68, 1));
  }

  private clearOrbitNodes(): void {
    for (const node of this.orbitNodes) {
      this.rootGroup.remove(node.mesh);
    }
    this.orbitNodes.length = 0;
  }

  private spawnPhase1Pylons(): void {
    this.clearOrbitNodes();
    const pylonHp = Math.round(this.maxHp * 0.085);
    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: new THREE.Color(0x00f0ff),
        emissiveIntensity: 2.6,
        roughness: 0.16,
        metalness: 0.5,
      })
    );
    const geo = this.trackGeo(new THREE.OctahedronGeometry(0.92, 0));
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(geo, mat.clone());
      this.trackMat(mesh.material as THREE.Material);
      const id = `arch_pylon_${i}`;
      this.tagHitMesh(mesh, id, true, { anchorId: id });
      this.rootGroup.add(mesh);
      this.orbitNodes.push({
        id,
        mesh,
        hp: pylonHp,
        maxHp: pylonHp,
        destroyed: false,
        orbitRadius: 7.4,
        orbitHeight: 3.1,
        angleOffset: i * Math.PI,
        kind: 'pylon',
      });
    }
  }

  private spawnPhase2Anchors(): void {
    this.clearOrbitNodes();
    const anchorHp = Math.round(this.maxHp * 0.095);
    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffc845,
        emissive: new THREE.Color(0xffb800),
        emissiveIntensity: 3.2,
        roughness: 0.12,
        metalness: 0.65,
      })
    );
    const geo = this.trackGeo(new THREE.OctahedronGeometry(1.05, 0));
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(geo, mat.clone());
      this.trackMat(mesh.material as THREE.Material);
      const id = `arch_anchor_${i}`;
      this.tagHitMesh(mesh, id, true, { anchorId: id });
      this.rootGroup.add(mesh);
      this.orbitNodes.push({
        id,
        mesh,
        hp: anchorHp,
        maxHp: anchorHp,
        destroyed: false,
        orbitRadius: 11.2,
        orbitHeight: 5.2,
        angleOffset: (i / 3) * Math.PI * 2,
        kind: 'anchor',
      });
    }
  }

  protected onEnterPhase(phase: 1 | 2 | 3): void {
    this.laserGroup.visible = false;
    this.novaVortexMesh.visible = false;
    this.attackState = 'idle';
    this.stateTimer = 1.25;

    if (phase === 2) {
      // PHASE 2: PROTOCOL: FRACTURE — REAL-TIME ARENA MORPHING!
      this.ctx.setCoreArenaMorphPhase(2);
      this.ctx.playAudio('arena_morph', this.position);
      this.ctx.addCameraTrauma(0.85);
      this.spawnPhase2Anchors();
      this.shieldOpenTimer = 0;
      this.echoSpawnCooldown = 2.0;
      this.telegraphWarning = 'CORE FLOOR FRACTURE // USE JUMP PADS & SHATTER 3 ANCHORS';
      this.telegraphAccent = 'gold';
    } else if (phase === 3) {
      // PHASE 3: PROTOCOL: SINGULARITY COLLAPSE
      this.ctx.setCoreArenaMorphPhase(3);
      this.ctx.playAudio('arena_morph', this.position);
      this.ctx.addCameraTrauma(0.9);
      this.clearOrbitNodes();
      this.shieldOpenTimer = 999; // Containment shell permanently fractured open!
      this.tesseractShell.visible = false;
      for (const rm of this.ringMats) {
        rm.emissive.setHex(0xff1e42);
        rm.emissiveIntensity = 2.6;
      }
      this.eyeMat.emissive.setHex(0xff3855);
      this.eyeMat.emissiveIntensity = 5.0;
      this.telegraphWarning = 'SINGULARITY COLLAPSE // INTERRUPT NOVA CHARGE';
      this.telegraphAccent = 'crimson';
    }
  }

  protected onStaggerVisual(staggered: boolean): void {
    this.laserGroup.visible = false;
    this.novaVortexMesh.visible = false;
    if (staggered) {
      this.coreGroup.position.y = 3.2; // Descends into clear point-blank sightline!
      this.tesseractShell.visible = false;
      this.attackState = 'idle';
      this.stateTimer = 0.8;
    } else {
      this.coreGroup.position.y = 5.4;
      if (this.phase < 3 && this.hasAliveOrbitNodes()) {
        this.tesseractShell.visible = true;
      }
    }
  }

  private hasAliveOrbitNodes(): boolean {
    return this.orbitNodes.some((n) => !n.destroyed);
  }

  protected onCustomPartHit(
    tag: BossHitTag,
    baseDamage: number,
    _weaponId: WeaponId | 'kinetic_slam' | 'chrono_repulse' | 'airburst',
    hitPoint: THREE.Vector3
  ) {
    // 1. Destroying orbiting Shield Pylons (Phase 1) or Core Anchors (Phase 2)
    if (tag.anchorId) {
      const node = this.orbitNodes.find((n) => n.id === tag.anchorId);
      if (node && !node.destroyed) {
        node.hp -= baseDamage;
        if (node.hp <= 0) {
          node.destroyed = true;
          node.mesh.visible = false;
          const col = node.kind === 'pylon' ? 0x00f0ff : 0xffb800;
          this.ctx.spawnCrystalBurst(hitPoint, 28, col, 1.2);
          this.ctx.playAudio('armor_break', hitPoint);
          this.ctx.pushStyleEvent(
            node.kind === 'pylon' ? 'SHIELD PYLON SHATTERED' : 'CORE ANCHOR SHATTERED',
            350,
            'gold'
          );
          if (!this.hasAliveOrbitNodes()) {
            this.shieldOpenTimer = 6.5;
            this.tesseractShell.visible = false;
            this.telegraphWarning = 'CONTAINMENT EXPOSED // FIRE ON SINGULARITY EYE';
            this.telegraphAccent = 'gold';
            this.ctx.pushStyleEvent('CONTAINMENT COLLAPSED', 500, 'gold');
          }
          return {
            handled: true,
            damageOverride: Math.round(baseDamage + this.maxHp * 0.05),
            wasCrit: true,
            extraStagger: 26,
            anchorDestroyed: true,
          };
        }
        return {
          handled: true,
          damageOverride: Math.round(baseDamage * 0.75),
          wasCrit: false,
          extraStagger: 5,
        };
      }
    }

    // 2. Phase 3 Resonance Nova Charge Interrupt!
    if (this.attackState === 'nova_charge' && tag.part === 'singularity_eye') {
      this.novaDamageAccum += baseDamage * 2.5;
      if (this.novaDamageAccum >= 180) {
        this.novaVortexMesh.visible = false;
        this.attackState = 'idle';
        this.stateTimer = 1.2;
        this.novaDamageAccum = 0;
        this.ctx.pushStyleEvent('NOVA INTERRUPTED', 800, 'gold');
        return {
          handled: true,
          damageOverride: Math.round(baseDamage * 2.8),
          wasCrit: true,
          extraStagger: 100, // Instant Stagger Break!
          triggeredNovaInterrupt: true,
        };
      }
    }

    // 3. While Containment Shield is up (orbit nodes alive & shieldOpenTimer <= 0), body takes reduced 25% damage
    if (this.phase < 3 && this.hasAliveOrbitNodes() && this.shieldOpenTimer <= 0) {
      return {
        handled: true,
        damageOverride: Math.round(baseDamage * 0.25),
        wasCrit: false,
        wasBlocked: true,
        extraStagger: 0,
      };
    }

    return { handled: false };
  }

  private updateTimeOrbs(simDt: number, playerPos: THREE.Vector3): void {
    for (let i = this.timeOrbs.length - 1; i >= 0; i--) {
      const orb = this.timeOrbs[i];
      orb.life -= simDt;
      orb.pos.addScaledVector(orb.vel, simDt);
      orb.mesh.position.copy(orb.pos);
      orb.mesh.rotation.y += simDt * 3.2;
      const expand = 1.0 + (1 - orb.life / orb.maxLife) * 0.9;
      orb.mesh.scale.setScalar(expand);

      const distPl = orb.pos.distanceTo(playerPos.clone().add(new THREE.Vector3(0, 1.1, 0)));
      if (orb.life <= 0 || distPl < 2.2) {
        // Burst into radial ring of 10 dodgeable golden plasma bolts!
        this.ctx.spawnShockwaveVfx(orb.pos, 0xffb800, 4.5);
        for (let b = 0; b < 10; b++) {
          const a = (b / 10) * Math.PI * 2;
          const dir = new THREE.Vector3(Math.cos(a), -0.08, Math.sin(a)).normalize();
          this.ctx.spawnEnemyBolt({
            origin: orb.pos.clone(),
            direction: dir,
            speed: 17,
            damage: 14,
            colorHex: 0xffb800,
            radius: 0.2,
          });
        }
        this.ctx.scene.remove(orb.mesh);
        (orb.mesh.material as THREE.Material).dispose();
        this.timeOrbs.splice(i, 1);
      }
    }
  }

  private clearTimeOrbs(): void {
    for (const orb of this.timeOrbs) {
      this.ctx.scene.remove(orb.mesh);
      (orb.mesh.material as THREE.Material).dispose();
    }
    this.timeOrbs.length = 0;
  }

  protected updateBehavior(simDt: number, _realDt: number, playerPos: THREE.Vector3): void {
    this.updateTimeOrbs(simDt, playerPos);

    // Monumental Cathedral Drone Audio pulse
    this.droneAudioTimer -= simDt;
    if (this.droneAudioTimer <= 0) {
      this.droneAudioTimer = 7.5;
      this.ctx.playAudio('cathedral_drone', this.position);
    }

    // Rotate 3 gigantic Golden Prism Rings & Tesseract Core
    const ringMult = this.phase === 3 ? 2.45 : this.phase === 2 ? 1.55 : 0.95;
    this.rings[0].rotation.x += simDt * 0.65 * ringMult;
    this.rings[0].rotation.y += simDt * 0.48 * ringMult;
    this.rings[1].rotation.y -= simDt * 0.52 * ringMult;
    this.rings[1].rotation.z += simDt * 0.36 * ringMult;
    this.rings[2].rotation.x -= simDt * 0.34 * ringMult;
    this.rings[2].rotation.z -= simDt * 0.42 * ringMult;

    this.tesseractShell.rotation.y += simDt * 0.9 * ringMult;
    this.tesseractShell.rotation.x += simDt * 0.55 * ringMult;
    this.singularityEye.rotation.y -= simDt * 1.4;
    const eyePulse = 1 + Math.sin(this.elapsed * 5.2) * 0.08;
    this.singularityEye.scale.setScalar(eyePulse);

    // Orbit Pylons / Core Anchors
    for (const node of this.orbitNodes) {
      if (node.destroyed) continue;
      const ang = this.elapsed * (node.kind === 'anchor' ? 0.68 : 0.95) + node.angleOffset;
      node.mesh.position.set(
        Math.cos(ang) * node.orbitRadius,
        node.orbitHeight + Math.sin(this.elapsed * 2.2 + node.angleOffset) * 0.65,
        Math.sin(ang) * node.orbitRadius
      );
      node.mesh.rotation.y += simDt * 1.8;
    }

    // Containment shield open window countdown (Phase 1 & 2)
    if (this.phase < 3 && this.shieldOpenTimer > 0) {
      this.shieldOpenTimer -= simDt;
      if (this.shieldOpenTimer <= 0) {
        this.tesseractShell.visible = true;
        if (this.phase === 1) this.spawnPhase1Pylons();
        else this.spawnPhase2Anchors();
      }
    }

    // Phase 2 Escort Echo Spawns (Wasp-Drones & Stalker-X)
    if (this.phase === 2) {
      this.echoSpawnCooldown -= simDt;
      if (this.echoSpawnCooldown <= 0) {
        this.echoSpawnCooldown = 12.5;
        const side = Math.random() > 0.5 ? 1 : -1;
        this.ctx.spawnEscortEnemy(
          'wasp_drone',
          { x: this.position.x + side * 9, y: 4.5, z: this.position.z + 4 },
          Math.max(1, this.level - 2)
        );
        this.ctx.spawnEscortEnemy(
          'stalker_x',
          { x: this.position.x - side * 8, y: 0, z: this.position.z + 8 },
          Math.max(1, this.level - 2)
        );
      }
    }

    // Attack State Machine
    if (this.attackState === 'idle') {
      this.laserGroup.visible = false;
      this.novaVortexMesh.visible = false;
      this.stateTimer -= simDt;
      if (this.stateTimer <= 0) {
        this.chooseNextAttack(playerPos);
      }
      return;
    }

    // 1. CROSS-SWEEP GOLDEN LASER ARRAY
    if (this.attackState === 'cross_laser_charge') {
      this.stateTimer -= simDt;
      this.laserGroup.visible = true;
      this.laserGroup.rotation.y = this.laserYaw;
      for (const b of this.laserBeams) {
        b.scale.set(1, 0.18, 0.18);
      }
      if (this.stateTimer <= 0) {
        this.attackState = 'cross_laser_sweep';
        this.stateTimer = 3.2;
        this.ctx.playAudio('laser_sweep', this.position);
      }
      return;
    }

    if (this.attackState === 'cross_laser_sweep') {
      this.stateTimer -= simDt;
      this.laserYaw += simDt * (this.phase === 3 ? 1.05 : 0.78);
      this.laserGroup.visible = true;
      this.laserGroup.rotation.y = this.laserYaw;
      for (const b of this.laserBeams) {
        b.scale.set(1, 1.0, 1.0);
      }

      // Check orthogonal beam intersection with player (Jump over y=1.05m or Jump-Pad!)
      this.laserHitCooldown = Math.max(0, this.laserHitCooldown - simDt);
      if (this.laserHitCooldown <= 0 && playerPos.y < 1.35) {
        const rx = playerPos.x - this.position.x;
        const rz = playerPos.z - this.position.z;
        const dist = Math.hypot(rx, rz);
        if (dist < 18) {
          const cosY = Math.cos(-this.laserYaw);
          const sinY = Math.sin(-this.laserYaw);
          const lx = rx * cosY - rz * sinY;
          const lz = rx * sinY + rz * cosY;
          if (Math.abs(lx) < 0.85 || Math.abs(lz) < 0.85) {
            this.laserHitCooldown = 0.42;
            this.ctx.damagePlayer(Math.round(22 * this.ctx.getEnemyDamageMultiplier()), this.position);
            this.ctx.addCameraTrauma(0.35);
          }
        }
      }

      if (this.stateTimer <= 0) {
        this.laserGroup.visible = false;
        this.telegraphWarning = null;
        this.attackState = 'idle';
        this.stateTimer = 1.65;
      }
      return;
    }

    // 2. PHASE 3: RESONANCE NOVA CHARGE (2.5s vortex -> hide behind raised monolith OR interrupt Singularity Eye!)
    if (this.attackState === 'nova_charge') {
      this.stateTimer -= simDt;
      const p = 1 - Math.max(0, this.stateTimer / 2.5);
      this.novaVortexMesh.visible = true;
      this.novaVortexMesh.rotation.y += simDt * 4.5;
      this.novaVortexMesh.rotation.x -= simDt * 3.1;
      const sc = 1.8 - p * 1.15; // Pulls inward toward core!
      this.novaVortexMesh.scale.setScalar(Math.max(0.45, sc));

      if (this.stateTimer <= 0) {
        this.novaVortexMesh.visible = false;
        this.telegraphWarning = null;
        this.ctx.playAudio('seismic_slam', this.position);
        this.ctx.addCameraTrauma(0.85);
        this.ctx.spawnShockwaveVfx(this.position.clone().add(new THREE.Vector3(0, 3.0, 0)), 0xff1e42, 22);

        // Line-of-sight cover check: if player took cover behind a raised monolith pillar/cover, Nova is blocked!
        const hasCover = this.isPlayerBehindCover(playerPos);
        if (!hasCover) {
          this.ctx.damagePlayer(Math.round(45 * this.ctx.getEnemyDamageMultiplier()), this.position);
        } else {
          this.ctx.pushStyleEvent('NOVA EVADED // COVER', 250, 'cyan');
        }
        this.attackState = 'idle';
        this.stateTimer = 2.0;
      }
      return;
    }

    // 3. TIME-PULSE ORBS (slow gravity-distortion orbs that burst into dodgeable bolt rings!)
    if (this.attackState === 'time_orbs') {
      this.stateTimer -= simDt;
      if (this.stateTimer <= 0) {
        const origin = this.position.clone().add(new THREE.Vector3(0, 4.6, 0));
        const toPl = playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)).sub(origin).normalize();
        for (const spread of [-0.36, 0, 0.36]) {
          const dir = toPl.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread);
          const orbMat = new THREE.MeshStandardMaterial({
            color: 0xffd24d,
            emissive: new THREE.Color(0xffb800),
            emissiveIntensity: 3.2,
            roughness: 0.1,
            metalness: 0.6,
          });
          const mesh = new THREE.Mesh(this.timeOrbGeo, orbMat);
          mesh.position.copy(origin);
          this.ctx.scene.add(mesh);
          this.timeOrbs.push({
            mesh,
            pos: origin.clone(),
            vel: dir.multiplyScalar(7.5),
            life: 2.1,
            maxLife: 2.1,
          });
        }
        this.telegraphWarning = null;
        this.attackState = 'idle';
        this.stateTimer = 1.85;
      }
    }
  }

  private isPlayerBehindCover(playerPos: THREE.Vector3): boolean {
    const colliders = this.ctx.getColliders();
    const ox = this.position.x;
    const oz = this.position.z;
    const px = playerPos.x;
    const pz = playerPos.z;
    const dx = px - ox;
    const dz = pz - oz;

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.disabled || c.tag === 'floor' || c.tag === 'glass') continue;
      if (c.maxY < 1.8) continue;
      // 2D slab segment test between core (ox, oz) and player (px, pz)
      let tmin = 0;
      let tmax = 1;
      const check = (p0: number, d: number, mn: number, mx: number) => {
        if (Math.abs(d) < 1e-5) return p0 >= mn && p0 <= mx;
        let t1 = (mn - p0) / d;
        let t2 = (mx - p0) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        return tmin <= tmax;
      };
      if (check(ox, dx, c.minX, c.maxX) && check(oz, dz, c.minZ, c.maxZ) && tmax >= 0 && tmin <= 1) {
        return true;
      }
    }
    return false;
  }

  private chooseNextAttack(_playerPos: THREE.Vector3): void {
    this.attackCounter++;

    if (this.phase === 3 && this.attackCounter % 2 === 1) {
      this.attackState = 'nova_charge';
      this.stateTimer = 2.5;
      this.novaDamageAccum = 0;
      this.telegraphWarning = 'RESONANCE NOVA CHARGE // TAKE COVER OR INTERRUPT EYE';
      this.telegraphAccent = 'crimson';
      this.ctx.playAudio('nova_charge', this.position);
      return;
    }

    if (this.attackCounter % 2 === 0 || this.phase === 3) {
      this.attackState = 'time_orbs';
      this.stateTimer = 0.55;
      this.telegraphWarning = 'TIME-PULSE ORBS // WEAVE IN CHRONO-FOCUS';
      this.telegraphAccent = 'gold';
      return;
    }

    // Cross-Sweep Golden Laser Array
    this.attackState = 'cross_laser_charge';
    this.stateTimer = 0.95;
    this.telegraphWarning = 'GOLDEN LASER ARRAY // JUMP OR AIR-DASH OVER BEAMS';
    this.telegraphAccent = 'gold';
    this.ctx.playAudio('laser_charge', this.position);
  }

  protected onDeathSpectacle(): void {
    this.laserGroup.visible = false;
    this.novaVortexMesh.visible = false;
    this.clearOrbitNodes();
    this.clearTimeOrbs();
    // Smoothly restore Core Zero floor bridges & normal gravity!
    this.ctx.setCoreArenaMorphPhase(0);
    // 3 staggered golden ring shatter explosions (160+ ascending shards!)
    const center = this.position.clone().add(new THREE.Vector3(0, 5.4, 0));
    this.ctx.spawnCrystalBurst(center, 70, 0xffc845, 1.6);
    this.ctx.spawnCrystalBurst(center.clone().add(new THREE.Vector3(-4, 1, 0)), 45, 0xffb800, 1.35);
    this.ctx.spawnCrystalBurst(center.clone().add(new THREE.Vector3(4, 1, 0)), 45, 0xfff5cc, 1.35);
    this.ctx.spawnShockwaveVfx(center, 0xffb800, 18.0);
  }

  public override dispose(): void {
    this.ctx.scene.remove(this.laserGroup);
    this.clearTimeOrbs();
    this.clearOrbitNodes();
    super.dispose();
  }
}
