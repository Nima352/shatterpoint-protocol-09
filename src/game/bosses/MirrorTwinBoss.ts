import * as THREE from 'three';
import type { WeaponId } from '../../types/game';
import { BaseBoss, type BossContext, type BossHitTag } from './BaseBoss';

interface HologramGhost {
  mesh: THREE.Group;
  life: number;
  maxLife: number;
}

type MirrorAttackState =
  | 'idle'
  | 'phase_dash'
  | 'rail_charge'
  | 'grenade_flush'
  | 'chrono_blitz_windup'
  | 'chrono_blitz_dash';

export class MirrorTwinBoss extends BaseBoss {
  public readonly xpReward = 900;
  public readonly shardReward = 800;
  public readonly prismCoreReward = 2;
  public readonly deathHitStopSec = 0.11;
  public readonly deathShardCount = 135;

  private bodyPivot = new THREE.Group();
  private visorMat!: THREE.MeshStandardMaterial;
  private finMat!: THREE.MeshStandardMaterial;
  private weaponArmPivot = new THREE.Group();
  private railBarrelGroup = new THREE.Group();
  private launcherDrumGroup = new THREE.Group();

  // Targeting Laser Sightline
  private sightLineMesh!: THREE.Mesh;
  private sightLineMat!: THREE.MeshBasicMaterial;

  // Hologram Afterimages (translucent cyan-crimson clones)
  private ghosts: HologramGhost[] = [];
  private ghostGeo!: THREE.BoxGeometry;

  private attackState: MirrorAttackState = 'idle';
  private stateTimer = 0.9;
  private attackCounter = 0;

  // Phase-Dash & Jump-Pad kinematics
  private dashChargesLeft = 0;
  private dashStart = new THREE.Vector3();
  private dashTarget = new THREE.Vector3();
  private dashProgress = 0;
  private verticalVel = 0;
  private onUpperTier = false;

  // Phase 2 Counter-Chrono Surge Blitz
  private chronoSurgeCooldown = 12.0;
  private blitzDashesLeft = 0;
  private chronoCounterLandedInBlitz = false;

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
      bossId: 'MIRROR_TWIN',
      codeName: 'MIRROR-TWIN // VANGUARD-6',
      subtitle: 'CHRONO-SYNC PHANTOM DUELIST',
      accent: 'cyan',
      level: params.level,
      maxHp: Math.round(1380 * levelScale),
      maxShield: Math.round(420 * levelScale),
      totalPhases: 2,
      phaseConfigs: [
        { phase: 1, name: 'KINETIC MIRROR DUEL', hpThresholdRatio: 1.0 },
        { phase: 2, name: 'COUNTER-CHRONO SYNC', hpThresholdRatio: 0.55, commsId: 's3_mirror_p2' },
      ],
      spawnPos: params.spawnPos,
      ctx: params.ctx,
      overclocked: params.overclocked,
    });

    this.buildProceduralRig();
  }

  private buildProceduralRig(): void {
    const suitMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f131c,
        roughness: 0.28,
        metalness: 0.86,
      })
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x263044,
        roughness: 0.36,
        metalness: 0.8,
      })
    );
    this.visorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: new THREE.Color(0x00f0ff),
        emissiveIntensity: 3.6,
        roughness: 0.08,
        metalness: 0.4,
      })
    );
    this.finMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff1e42,
        emissive: new THREE.Color(0xff1e42),
        emissiveIntensity: 2.2,
        roughness: 0.2,
        metalness: 0.6,
      })
    );

    this.rootGroup.add(this.bodyPivot);

    // Sleek 1.95m Vanguard Exo-Suit Silhouette
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 0.88, 0.28));
    const lLeg = this.tagHitMesh(new THREE.Mesh(legGeo, suitMat), 'left_leg', false);
    lLeg.position.set(-0.22, 0.44, 0);
    const rLeg = this.tagHitMesh(new THREE.Mesh(legGeo, suitMat), 'right_leg', false);
    rLeg.position.set(0.22, 0.44, 0);
    this.bodyPivot.add(lLeg, rLeg);

    const torso = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.68, 0.72, 0.38)), suitMat),
      'torso',
      false
    );
    torso.position.y = 1.24;
    const chestPlate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.56, 0.38, 0.44)), trimMat);
    chestPlate.position.y = 1.32;
    this.bodyPivot.add(torso, chestPlate);

    // Twin Shoulder Chrono-Fins
    const finGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.46, 0.34));
    for (const sx of [-0.44, 0.44]) {
      const fin = new THREE.Mesh(finGeo, this.finMat);
      fin.position.set(sx, 1.62, -0.14);
      fin.rotation.z = sx > 0 ? -0.35 : 0.35;
      fin.rotation.x = -0.25;
      this.bodyPivot.add(fin);
    }

    // Helmet & Fractured Cyan-Crimson Visor (2.5x CRIT HEADSHOT)
    const head = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.36, 0.36, 0.38)), suitMat),
      'head',
      true
    );
    head.position.set(0, 1.78, 0.02);
    const visorL = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.1, 0.08)), this.visorMat),
      'visor',
      true
    );
    visorL.position.set(-0.08, 1.8, 0.21);
    const visorR = this.tagHitMesh(
      new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.1, 0.08)), this.finMat),
      'visor',
      true
    );
    visorR.position.set(0.09, 1.8, 0.21);
    this.bodyPivot.add(head, visorL, visorR);

    // Dual-Mode Holographic Weapon Arm (morphs between Rail-Lance & Prism-Arc Launcher)
    this.weaponArmPivot.position.set(0.46, 1.35, 0.18);
    const armCore = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.18, 0.56)), trimMat);
    armCore.position.z = 0.25;
    this.weaponArmPivot.add(armCore);

    // Mode A: Mirror Rail-Lance twin rails
    const railGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.07, 1.45));
    const rTop = new THREE.Mesh(railGeo, this.visorMat);
    rTop.position.set(0, 0.06, 0.95);
    const rBot = new THREE.Mesh(railGeo, this.finMat);
    rBot.position.set(0, -0.05, 0.95);
    this.railBarrelGroup.add(rTop, rBot);
    this.weaponArmPivot.add(this.railBarrelGroup);

    // Mode B: Prism-Arc Rotary Drum
    const drum = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 8)), this.finMat);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0, 0, 0.65);
    this.launcherDrumGroup.add(drum);
    this.launcherDrumGroup.visible = false;
    this.weaponArmPivot.add(this.launcherDrumGroup);
    this.bodyPivot.add(this.weaponArmPivot);

    // Targeting Sightline Laser (1.1s telegraph)
    const sightGeo = this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6));
    sightGeo.rotateX(Math.PI / 2);
    sightGeo.translate(0, 0, 0.5);
    this.sightLineMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.sightLineMesh = new THREE.Mesh(sightGeo, this.sightLineMat);
    this.sightLineMesh.visible = false;
    this.ctx.scene.add(this.sightLineMesh);

    this.ghostGeo = this.trackGeo(new THREE.BoxGeometry(0.65, 1.85, 0.36));
  }

  private spawnHologramAfterimage(colorHex: number): void {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.52,
      wireframe: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const body = new THREE.Mesh(this.ghostGeo, mat);
    body.position.y = 0.95;
    g.add(body);
    g.position.copy(this.position);
    g.rotation.y = this.rootGroup.rotation.y;
    this.ctx.scene.add(g);
    this.ghosts.push({ mesh: g, life: 0.65, maxLife: 0.65 });
  }

  private updateGhosts(realDt: number): void {
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const gh = this.ghosts[i];
      gh.life -= realDt;
      const ratio = Math.max(0, gh.life / gh.maxLife);
      const child = gh.mesh.children[0] as THREE.Mesh;
      (child.material as THREE.MeshBasicMaterial).opacity = ratio * 0.52;
      if (gh.life <= 0) {
        this.ctx.scene.remove(gh.mesh);
        (child.material as THREE.Material).dispose();
        this.ghosts.splice(i, 1);
      }
    }
  }

  private clearGhosts(): void {
    for (const gh of this.ghosts) {
      this.ctx.scene.remove(gh.mesh);
      const child = gh.mesh.children[0] as THREE.Mesh;
      (child.material as THREE.Material).dispose();
    }
    this.ghosts.length = 0;
  }

  protected onEnterPhase(phase: 1 | 2 | 3): void {
    if (phase === 2) {
      this.visorMat.color.setHex(0xffd24d);
      this.visorMat.emissive.setHex(0xffb800);
      this.visorMat.emissiveIntensity = 4.8;
      this.finMat.emissive.setHex(0x00f0ff);
      this.chronoSurgeCooldown = 2.0; // Trigger Counter-Chrono Surge early in Phase 2!
      this.telegraphWarning = 'COUNTER-CHRONO SYNC // WATCH FOR BLITZ';
      this.telegraphAccent = 'cyan';
    }
  }

  protected onStaggerVisual(staggered: boolean): void {
    this.sightLineMesh.visible = false;
    if (staggered) {
      this.bodyPivot.position.y = -0.35;
      this.bodyPivot.rotation.x = 0.28;
      this.attackState = 'idle';
      this.stateTimer = 0.7;
    } else {
      this.bodyPivot.position.y = 0;
      this.bodyPivot.rotation.x = 0;
    }
  }

  protected onCustomPartHit(
    tag: BossHitTag,
    baseDamage: number,
    weaponId: WeaponId | 'kinetic_slam' | 'chrono_repulse' | 'airburst',
    hitPoint: THREE.Vector3
  ) {
    // Signature High-Skill Counterplay: During Phase 2 Counter-Chrono Blitz, hitting Headshot OR C6 Chrono Repulse
    // while player Chrono-Focus is active triggers instant +50% Stagger & CHRONO COUNTER +600!
    const inBlitz =
      this.attackState === 'chrono_blitz_windup' || this.attackState === 'chrono_blitz_dash';
    if (
      inBlitz &&
      !this.chronoCounterLandedInBlitz &&
      (weaponId === 'chrono_repulse' || (tag.isWeakpoint && this.ctx.isPlayerChronoActive()))
    ) {
      this.chronoCounterLandedInBlitz = true;
      this.ctx.pushStyleEvent('CHRONO COUNTER', 600, 'gold');
      this.ctx.spawnShockwaveVfx(hitPoint, 0x00f0ff, 6.5);
      this.ctx.playAudio('counter_chrono', hitPoint);
      this.attackState = 'idle';
      this.stateTimer = 1.0;
      this.telegraphWarning = null;
      return {
        handled: true,
        damageOverride: Math.round(baseDamage * 3.0),
        wasCrit: true,
        extraStagger: 50,
        triggeredChronoCounter: true,
      };
    }
    return { handled: false };
  }

  protected updateBehavior(simDt: number, realDt: number, playerPos: THREE.Vector3): void {
    this.updateGhosts(realDt);

    if (this.phase === 2) {
      this.chronoSurgeCooldown = Math.max(0, this.chronoSurgeCooldown - simDt);
    }

    // Simple vertical gravity settle for Jump-Pad launches
    if (this.position.y > 0.02 || this.verticalVel > 0) {
      this.verticalVel -= 22.0 * simDt;
      this.position.y += this.verticalVel * simDt;
      if (this.position.y <= 0) {
        this.position.y = 0;
        this.verticalVel = 0;
        this.onUpperTier = false;
      }
      this.rootGroup.position.copy(this.position);
    }

    const toPlayer = new THREE.Vector3(
      playerPos.x - this.position.x,
      0,
      playerPos.z - this.position.z
    );
    const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);
    this.rootGroup.rotation.y = targetYaw;

    // 1. IDLE / STRAFE & JUMP-PAD SELECTION
    if (this.attackState === 'idle') {
      this.sightLineMesh.visible = false;
      const strafeDir = Math.sin(this.elapsed * 1.9) >= 0 ? 1 : -1;
      const perp = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize();
      const move = perp.multiplyScalar(strafeDir * 5.2 * simDt);
      const b = this.ctx.arenaBounds;
      this.position.x = THREE.MathUtils.clamp(this.position.x + move.x, b.minX + 1.8, b.maxX - 1.8);
      this.position.z = THREE.MathUtils.clamp(this.position.z + move.z, b.minZ + 1.8, b.maxZ - 1.8);
      this.rootGroup.position.copy(this.position);

      // Actively launch off nearby Sector 03 Jump Pads for aerial advantage!
      if (!this.onUpperTier && this.position.y <= 0.1 && this.ctx.jumpPads.length > 0) {
        for (const pad of this.ctx.jumpPads) {
          if (Math.hypot(this.position.x - pad.x, this.position.z - pad.z) < 2.8) {
            this.verticalVel = 14.5;
            this.onUpperTier = true;
            this.spawnHologramAfterimage(0x00f0ff);
            this.ctx.playAudio('phase_dash', this.position);
            break;
          }
        }
      }

      this.stateTimer -= simDt;
      if (this.stateTimer <= 0) {
        this.selectNextAction(playerPos);
      }
      return;
    }

    // 2. CHAIN PHASE-DASH (2-3 rapid directional dashes leaving translucent holograms)
    if (this.attackState === 'phase_dash') {
      this.dashProgress += simDt * 4.4;
      if (this.dashProgress >= 1) {
        this.position.copy(this.dashTarget);
        this.rootGroup.position.copy(this.position);
        this.spawnHologramAfterimage(0x00f0ff);
        this.dashChargesLeft--;
        if (this.dashChargesLeft > 0) {
          this.beginSingleDash(playerPos, false);
        } else {
          // Immediately transition into Mirror Rail-Lance Snipe from new angle!
          this.beginRailSnipe();
        }
      } else {
        this.position.lerpVectors(this.dashStart, this.dashTarget, this.dashProgress);
        this.rootGroup.position.copy(this.position);
      }
      return;
    }

    // 3. MIRROR RAIL-LANCE SNIPE (1.1s cyan-crimson sightline -> white flash -> piercing beam!)
    if (this.attackState === 'rail_charge') {
      this.stateTimer -= simDt;
      const muzzle = this.position.clone().add(new THREE.Vector3(0, 1.42, 0));
      const aimTarget = playerPos.clone().add(new THREE.Vector3(0, 1.12, 0));
      const beamVec = aimTarget.clone().sub(muzzle);
      const beamDist = Math.max(2, beamVec.length());

      this.sightLineMesh.visible = true;
      this.sightLineMesh.position.copy(muzzle);
      this.sightLineMesh.lookAt(aimTarget);
      this.sightLineMesh.scale.set(1, 1, beamDist + 8);

      // Final 0.22s flashes stark white warning before firing!
      if (this.stateTimer < 0.22) {
        this.sightLineMat.color.setHex(0xffffff);
        this.sightLineMat.opacity = 1.0;
      } else {
        this.sightLineMat.color.setHex(Math.sin(this.elapsed * 30) > 0 ? 0x00f0ff : 0xff1e42);
        this.sightLineMat.opacity = 0.78;
      }

      if (this.stateTimer <= 0) {
        this.sightLineMesh.visible = false;
        const dir = beamVec.normalize();
        const endPt = muzzle.clone().addScaledVector(dir, 36);
        this.ctx.spawnBeamTracer(muzzle, endPt, 0x00f0ff, 0.14);
        this.ctx.damageDestructiblesAlongRay(muzzle, dir, 36, 120);

        // Fair dodgeable check: if player dashed/slid > 1.15m off the shot axis, they evade!
        const curPl = this.ctx.getPlayerPosition().clone().add(new THREE.Vector3(0, 1.05, 0));
        const rel = curPl.sub(muzzle);
        const along = rel.dot(dir);
        if (along > 0 && along < 36) {
          const perpDist = Math.sqrt(Math.max(0, rel.lengthSq() - along * along));
          if (perpDist < 1.08) {
            this.ctx.damagePlayer(Math.round(30 * this.ctx.getEnemyDamageMultiplier()), muzzle);
            this.ctx.addCameraTrauma(0.45);
          }
        }
        this.telegraphWarning = null;
        this.attackState = 'idle';
        this.stateTimer = this.phase === 2 ? 0.95 : 1.35;
      }
      return;
    }

    // 4. PRISM-ARC FLUSH (2 bouncing resonance grenades to flush player cover)
    if (this.attackState === 'grenade_flush') {
      this.stateTimer -= simDt;
      if (this.stateTimer <= 0) {
        const muzzle = this.position.clone().add(new THREE.Vector3(0, 1.45, 0));
        for (const side of [-1, 1]) {
          const target = playerPos.clone().add(new THREE.Vector3(side * 1.8, 0.5, 0));
          const dir = target.sub(muzzle).normalize();
          dir.y += 0.22;
          dir.normalize();
          this.ctx.spawnEnemyBolt({
            origin: muzzle,
            direction: dir,
            speed: 19,
            damage: 22,
            colorHex: 0xffb800,
            radius: 0.24,
            isGrenade: true,
          });
        }
        this.telegraphWarning = null;
        this.attackState = 'idle';
        this.stateTimer = 1.1;
      }
      return;
    }

    // 5. PHASE 2 SIGNATURE: COUNTER-CHRONO SURGE BLITZ!
    // If player activates Chrono-Focus, Mirror-Twin's blitz speed drops to fair cinematic slow-mo!
    if (this.attackState === 'chrono_blitz_windup') {
      const effectiveDt = this.ctx.isPlayerChronoActive() ? simDt : realDt;
      this.stateTimer -= effectiveDt;
      if (this.stateTimer <= 0) {
        this.attackState = 'chrono_blitz_dash';
        this.blitzDashesLeft = 4;
        this.beginSingleDash(playerPos, true);
      }
      return;
    }

    if (this.attackState === 'chrono_blitz_dash') {
      // Un-slowed hyper-speed UNLESS player activates Chrono-Focus to neutralize it!
      const blitzStepDt = this.ctx.isPlayerChronoActive() ? simDt * 0.85 : realDt * 1.55;
      this.dashProgress += blitzStepDt * 4.2;
      if (this.dashProgress >= 1) {
        this.position.copy(this.dashTarget);
        this.rootGroup.position.copy(this.position);
        this.spawnHologramAfterimage(0xffb800);
        this.blitzDashesLeft--;

        if (this.blitzDashesLeft > 0) {
          this.beginSingleDash(playerPos, true);
        } else {
          // Finisher burst if within close range
          const dist = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
          if (dist < 4.5) {
            this.ctx.damagePlayer(Math.round(32 * this.ctx.getEnemyDamageMultiplier()), this.position);
            this.ctx.addCameraTrauma(0.5);
          } else {
            // Scatter 4 short-range shotgun shards toward player
            const muzzle = this.position.clone().add(new THREE.Vector3(0, 1.4, 0));
            const baseDir = playerPos.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(muzzle).normalize();
            for (const ang of [-0.14, -0.05, 0.05, 0.14]) {
              const d = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
              this.ctx.spawnEnemyBolt({
                origin: muzzle,
                direction: d,
                speed: 24,
                damage: 13,
                colorHex: 0xffb800,
                radius: 0.18,
              });
            }
          }
          this.telegraphWarning = null;
          this.chronoSurgeCooldown = 14.0;
          this.attackState = 'idle';
          this.stateTimer = 1.25;
        }
      } else {
        this.position.lerpVectors(this.dashStart, this.dashTarget, this.dashProgress);
        this.rootGroup.position.copy(this.position);
      }
    }
  }

  private selectNextAction(playerPos: THREE.Vector3): void {
    this.attackCounter++;

    if (this.phase === 2 && this.chronoSurgeCooldown <= 0) {
      this.attackState = 'chrono_blitz_windup';
      this.stateTimer = 0.85;
      this.chronoCounterLandedInBlitz = false;
      this.telegraphWarning = 'COUNTER-CHRONO DETECTED // ACTIVATE CHRONO-FOCUS [Q/F]';
      this.telegraphAccent = 'gold';
      this.ctx.playAudio('counter_chrono', this.position);
      return;
    }

    if (this.attackCounter % 3 === 0) {
      // Prism-Arc Flush
      this.railBarrelGroup.visible = false;
      this.launcherDrumGroup.visible = true;
      this.attackState = 'grenade_flush';
      this.stateTimer = 0.55;
      this.telegraphWarning = 'PRISM-ARC VOLLEY // REPOSITION';
      this.telegraphAccent = 'gold';
      return;
    }

    // Chain Phase-Dash into Mirror Rail-Lance Snipe
    this.railBarrelGroup.visible = true;
    this.launcherDrumGroup.visible = false;
    this.dashChargesLeft = this.phase === 2 ? 3 : 2;
    this.attackState = 'phase_dash';
    this.beginSingleDash(playerPos, false);
  }

  private beginSingleDash(playerPos: THREE.Vector3, aggressiveRush: boolean): void {
    this.dashStart.copy(this.position);
    this.dashProgress = 0;
    this.spawnHologramAfterimage(aggressiveRush ? 0xffb800 : 0x00f0ff);
    this.ctx.playAudio('phase_dash', this.position);

    const b = this.ctx.arenaBounds;
    if (aggressiveRush) {
      // Zig-zag closer to player on each blitz step!
      const angle = Math.atan2(playerPos.z - this.position.z, playerPos.x - this.position.x);
      const offset = (this.blitzDashesLeft % 2 === 0 ? 1 : -1) * 0.55;
      const dist = this.blitzDashesLeft === 1 ? Math.max(2.2, Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z) - 2.0) : 6.5;
      const tx = THREE.MathUtils.clamp(this.position.x + Math.cos(angle + offset) * dist, b.minX + 1.8, b.maxX - 1.8);
      const tz = THREE.MathUtils.clamp(this.position.z + Math.sin(angle + offset) * dist, b.minZ + 1.8, b.maxZ - 1.8);
      this.dashTarget.set(tx, 0, tz);
    } else {
      // Flank laterally around the archive or onto a Jump Pad
      const ang = Math.atan2(this.position.z - playerPos.z, this.position.x - playerPos.x) + (Math.random() > 0.5 ? 1.15 : -1.15);
      const rad = 8.5 + Math.random() * 5.0;
      const tx = THREE.MathUtils.clamp(playerPos.x + Math.cos(ang) * rad, b.minX + 1.8, b.maxX - 1.8);
      const tz = THREE.MathUtils.clamp(playerPos.z + Math.sin(ang) * rad, b.minZ + 1.8, b.maxZ - 1.8);
      this.dashTarget.set(tx, 0, tz);
    }
  }

  private beginRailSnipe(): void {
    this.attackState = 'rail_charge';
    this.stateTimer = 1.1;
    this.telegraphWarning = 'MIRROR RAIL-LANCE LOCK // SLIDE OR AIR-DASH ON FLASH';
    this.telegraphAccent = 'cyan';
    this.ctx.playAudio('rail_charge', this.position);
  }

  protected onDeathSpectacle(): void {
    this.sightLineMesh.visible = false;
    this.clearGhosts();
    const center = this.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    this.ctx.spawnCrystalBurst(center, this.deathShardCount, 0x00f0ff, 1.35);
    this.ctx.spawnCrystalBurst(center, 36, 0xffb800, 1.0);
    this.ctx.spawnShockwaveVfx(center, 0x00f0ff, 10.5);
  }

  public override dispose(): void {
    this.ctx.scene.remove(this.sightLineMesh);
    this.clearGhosts();
    super.dispose();
  }
}
