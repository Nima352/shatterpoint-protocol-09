import * as THREE from 'three';
import type { AABB, MovementMode, PlayerState } from '../types/game';
import type { AudioEngine } from '../engine/AudioEngine';
import { resolvePlayerCollisions, type CylinderBody } from './physics';

const STAND_EYE_HEIGHT = 1.66;
const CROUCH_EYE_HEIGHT = 1.02;
const SLIDE_EYE_HEIGHT = 0.86;
const PLAYER_RADIUS = 0.44;
const STAND_HEIGHT = 1.82;
const CROUCH_HEIGHT = 1.16;

const WALK_SPEED = 7.4;
const SPRINT_SPEED = 11.4;
const CROUCH_SPEED = 4.5;
const SLIDE_INITIAL_SPEED = 15.2;
const WALLRUN_SPEED = 12.6;
const JUMP_VELOCITY = 8.4;
const GRAVITY = 22.0;

const COYOTE_DURATION = 0.11;
const JUMP_BUFFER_DURATION = 0.11;

import type { DerivedCombatStats } from '../types/progression';

export interface PlayerInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  sprintJustPressed?: boolean;
  crouch: boolean;
  crouchJustPressed?: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
}

export class PlayerController {
  private body: CylinderBody;
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private currentEyeHeight = STAND_EYE_HEIGHT;

  private grounded = false;
  private wasGrounded = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;

  private mode: MovementMode = 'idle';
  private slideTimer = 0;
  private slideDirX = 0;
  private slideDirZ = -1;

  private wallRunTimer = 0;
  private wallRunCooldown = 0;
  private wallRunSide: -1 | 0 | 1 = 0;
  private wallRunNormalX = 0;
  private wallRunNormalZ = 0;

  private vaultActive = false;
  private vaultTimer = 0;
  private vaultStartY = 0;
  private vaultTargetY = 0;

  // Camera juice & recoil spring
  private headbobPhase = 0;
  private landingDip = 0;
  private landingDipVel = 0;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private recoilPitchVel = 0;
  private recoilYawVel = 0;
  private trauma = 0;

  private stepAccumulator = 0;
  private audio: AudioEngine;
  private onSlideSpark?: (x: number, y: number, z: number) => void;
  private onSlideStarted?: () => void;
  private onAirDash?: () => void;
  private onKineticSlamImpact?: (pos: { x: number; y: number; z: number }, fallHeight: number) => void;

  // Phase 4 Kinetic Skill Runtime States
  private derivedStats: DerivedCombatStats | null = null;
  private airDashCooldown = 0;
  private readonly airDashMaxCooldown = 2.2;
  private momentumBoostTimer = 0;
  private kineticSlamActive = false;
  private kineticSlamStartY = 0;

  // Phase 5 Campaign Controls: Drop-Elevator Lock, Jump Pad Launch, Void Chrono-Rewind
  private movementLocked = false;
  private lastSafePosition = { x: 0, y: 0.05, z: 21.5 };
  // Phase 6 Boss & Mutator Kinematics (Architect-0 Phase 2 low-grav + Chrono Storm speed surge)
  private gravityMultiplier = 1.0;
  private mutatorSpeedTimer = 0;
  private mutatorSpeedMult = 1.0;

  constructor(audio: AudioEngine, spawnX = 0, spawnY = 0.02, spawnZ = 21.5, spawnYaw = 0) {
    this.audio = audio;
    this.body = {
      x: spawnX,
      y: spawnY,
      z: spawnZ,
      vx: 0,
      vy: 0,
      vz: 0,
      radius: PLAYER_RADIUS,
      height: STAND_HEIGHT,
    };
    this.yaw = spawnYaw;
    this.pitch = -0.02;
  }

  public setSlideSparkCallback(cb: (x: number, y: number, z: number) => void): void {
    this.onSlideSpark = cb;
  }

  public setSkillCallbacks(cbs: {
    onSlideStarted?: () => void;
    onAirDash?: () => void;
    onKineticSlamImpact?: (pos: { x: number; y: number; z: number }, fallHeight: number) => void;
  }): void {
    this.onSlideStarted = cbs.onSlideStarted;
    this.onAirDash = cbs.onAirDash;
    this.onKineticSlamImpact = cbs.onKineticSlamImpact;
  }

  public setDerivedStats(stats: DerivedCombatStats): void {
    this.derivedStats = stats;
  }

  public triggerMomentumBoost(durationSec = 3.0): void {
    this.momentumBoostTimer = Math.max(this.momentumBoostTimer, durationSec);
  }

  public getAirDashCooldownRatio(): number {
    return Math.max(0, Math.min(1, this.airDashCooldown / this.airDashMaxCooldown));
  }

  public setMovementLocked(locked: boolean): void {
    this.movementLocked = locked;
    if (locked) {
      this.body.vx = 0;
      this.body.vy = 0;
      this.body.vz = 0;
      this.slideTimer = 0;
      this.wallRunSide = 0;
      this.wallRunTimer = 0;
      this.vaultActive = false;
      this.mode = 'idle';
    }
  }

  public setPosition(x: number, y: number, z: number, yaw?: number): void {
    this.body.x = x;
    this.body.y = y;
    this.body.z = z;
    this.body.vx = 0;
    this.body.vy = 0;
    this.body.vz = 0;
    if (yaw !== undefined) this.yaw = yaw;
  }

  public applyJumpPadImpulse(vx: number, vy: number, vz: number): void {
    this.body.vx = vx;
    this.body.vy = vy;
    this.body.vz = vz;
    this.grounded = false;
    this.wasGrounded = false;
    this.coyoteTimer = 0;
    this.slideTimer = 0;
    this.wallRunSide = 0;
    this.wallRunTimer = 0;
    this.kineticSlamActive = false;
    this.mode = 'air';
    this.trauma = Math.min(1, this.trauma + 0.16);
  }

  public setGravityMultiplier(mult: number): void {
    this.gravityMultiplier = THREE.MathUtils.clamp(mult, 0.55, 1.25);
  }

  public triggerMutatorSpeedBoost(mult: number, durationSec: number): void {
    this.mutatorSpeedMult = Math.max(1.0, mult);
    this.mutatorSpeedTimer = Math.max(this.mutatorSpeedTimer, durationSec);
  }

  public getLastSafePosition(): { x: number; y: number; z: number } {
    return { ...this.lastSafePosition };
  }

  public resetToSpawn(x = 0, y = 0.02, z = 21.5, yaw = 0): void {
    this.body.x = x;
    this.body.y = y;
    this.body.z = z;
    this.body.vx = 0;
    this.body.vy = 0;
    this.body.vz = 0;
    this.yaw = yaw;
    this.pitch = -0.02;
    this.roll = 0;
    this.mode = 'idle';
    this.movementLocked = false;
    this.lastSafePosition = { x, y: Math.max(0.05, y), z };
    this.slideTimer = 0;
    this.wallRunTimer = 0;
    this.vaultActive = false;
    this.kineticSlamActive = false;
    this.airDashCooldown = 0;
    this.momentumBoostTimer = 0;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
  }

  public applyMouseLook(
    dx: number,
    dy: number,
    sensitivity: number,
    adsProgress: number,
    adsSensitivityMult = 0.68,
    invertY = false
  ): void {
    const adsScale = THREE.MathUtils.lerp(1.0, adsSensitivityMult, adsProgress);
    const factor = 0.0021 * sensitivity * adsScale;
    const ySign = invertY ? -1 : 1;
    this.yaw -= dx * factor;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * factor * ySign,
      -Math.PI * 0.48,
      Math.PI * 0.48
    );
  }

  public addRecoil(pitchKick: number, yawKick: number): void {
    this.recoilPitchVel += pitchKick * 12.5;
    this.recoilYawVel += yawKick * 10.0;
    this.trauma = Math.min(1, this.trauma + 0.22);
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public update(
    dt: number,
    realDt: number,
    input: PlayerInputState,
    colliders: readonly AABB[],
    headbobEnabled: boolean,
    baseFov: number,
    adsProgress: number,
    adsFovDelta: number,
    camera: THREE.PerspectiveCamera,
    adsTargetFov?: number,
    screenShakeIntensity = 1.0
  ): { speedFactor: number; moveBobX: number; moveBobY: number } {
    // Player stays nimble during Chrono-Focus (C2 Deep Dilation bumps nimble blend to 0.62)
    const nimbleBlend = this.derivedStats?.chronoPlayerNimbleBlend ?? 0.45;
    const moveDt = Math.min(0.05, THREE.MathUtils.lerp(dt, realDt, nimbleBlend));
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    if (this.airDashCooldown > 0) {
      this.airDashCooldown = Math.max(0, this.airDashCooldown - realDt);
    }
    if (this.momentumBoostTimer > 0) {
      this.momentumBoostTimer = Math.max(0, this.momentumBoostTimer - realDt);
    }
    if (this.mutatorSpeedTimer > 0) {
      this.mutatorSpeedTimer = Math.max(0, this.mutatorSpeedTimer - realDt);
    }
    const chronoStormMult = this.mutatorSpeedTimer > 0 ? this.mutatorSpeedMult : 1.0;
    const momentumSpeedMult =
      (this.momentumBoostTimer > 0
        ? 1 + (this.derivedStats?.siphonMomentumSpeedBoost ?? 0.15)
        : 1.0) * chronoStormMult;

    // Jump buffer & coyote timers
    if (input.jumpJustPressed) {
      this.jumpBufferTimer = JUMP_BUFFER_DURATION;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - moveDt);
    }

    if (this.grounded) {
      this.coyoteTimer = COYOTE_DURATION;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - moveDt);
    }
    this.wallRunCooldown = Math.max(0, this.wallRunCooldown - moveDt);

    // Desired planar wish direction
    let wishX = 0;
    let wishZ = 0;
    if (input.forward) {
      wishX += forwardX;
      wishZ += forwardZ;
    }
    if (input.backward) {
      wishX -= forwardX;
      wishZ -= forwardZ;
    }
    if (input.right) {
      wishX += rightX;
      wishZ += rightZ;
    }
    if (input.left) {
      wishX -= rightX;
      wishZ -= rightZ;
    }
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const horizSpeed = Math.hypot(this.body.vx, this.body.vz);

    // Handle active Drop-Elevator cinematic lock (360° look + weapon inspect allowed, locomotion pinned)
    if (this.movementLocked) {
      this.body.vx = 0;
      this.body.vy = 0;
      this.body.vz = 0;
      this.grounded = true;
      this.mode = 'idle';
    } else if (this.vaultActive) {
      this.vaultTimer += moveDt;
      const t = Math.min(1, this.vaultTimer / 0.24);
      const ease = 1 - Math.pow(1 - t, 3);
      this.body.y = THREE.MathUtils.lerp(this.vaultStartY, this.vaultTargetY + 0.03, ease);
      this.body.x += forwardX * 4.8 * moveDt;
      this.body.z += forwardZ * 4.8 * moveDt;
      this.body.vy = 0;
      this.mode = 'vault';
      if (t >= 1) {
        this.vaultActive = false;
        this.grounded = true;
      }
    } else {
      // K4: Dual-Vector Air Dash (tap Shift while airborne, 2.2s cooldown)
      if (
        !this.grounded &&
        this.derivedStats?.airDashUnlocked &&
        input.sprintJustPressed &&
        this.airDashCooldown <= 0 &&
        !this.kineticSlamActive
      ) {
        const dashX = wishLen > 0.1 ? wishX : forwardX;
        const dashZ = wishLen > 0.1 ? wishZ : forwardZ;
        this.body.vx = dashX * 17.8;
        this.body.vz = dashZ * 17.8;
        this.body.vy = Math.max(this.body.vy, 2.4);
        this.airDashCooldown = this.airDashMaxCooldown;
        this.audio.playAirDashBurst();
        this.onAirDash?.();
      }

      // K6: Kinetic Slam (press C/Ctrl while airborne >= 2.2m above floor)
      if (
        !this.grounded &&
        this.derivedStats?.kineticSlamUnlocked &&
        input.crouchJustPressed &&
        !this.kineticSlamActive &&
        this.body.y >= 2.15
      ) {
        this.kineticSlamActive = true;
        this.kineticSlamStartY = this.body.y;
        this.wallRunSide = 0;
        this.wallRunTimer = 0;
        this.body.vy = -26.0;
        this.body.vx *= 0.45;
        this.body.vz *= 0.45;
        this.audio.playSlideWhoosh();
      }

      // Trigger Momentum Slide when pressing crouch while sprinting on ground
      const canStartSlide =
        input.crouch &&
        this.grounded &&
        this.slideTimer <= 0 &&
        horizSpeed > 8.2 &&
        wishLen > 0.1;

      if (canStartSlide) {
        const durMult = this.derivedStats?.slideDurationMult ?? 1.0;
        const spdMult = (this.derivedStats?.slideSpeedMult ?? 1.0) * momentumSpeedMult;
        this.slideTimer = 0.72 * durMult;
        this.slideDirX = wishX;
        this.slideDirZ = wishZ;
        this.body.vx = this.slideDirX * SLIDE_INITIAL_SPEED * spdMult;
        this.body.vz = this.slideDirZ * SLIDE_INITIAL_SPEED * spdMult;
        this.audio.playSlideWhoosh();
        this.onSlideStarted?.();
      }

      if (this.slideTimer > 0) {
        this.slideTimer -= moveDt;
        const onObsidian = Math.abs(this.body.x) < 13.5 && Math.abs(this.body.z) < 13.5;
        const dragRate = this.derivedStats?.slideZeroDrag && onObsidian ? 0.25 : 2.4;
        const drag = Math.exp(-dragRate * moveDt);
        this.body.vx *= drag;
        this.body.vz *= drag;
        this.body.vx += wishX * 6.0 * moveDt;
        this.body.vz += wishZ * 6.0 * moveDt;
        if (!input.crouch || horizSpeed < 3.6 || !this.grounded) {
          this.slideTimer = 0;
        }
        if (this.slideTimer > 0.12 && Math.random() < 0.45) {
          this.onSlideSpark?.(this.body.x, this.body.y + 0.08, this.body.z);
        }
      }

      const wantsLow = this.slideTimer > 0 || (input.crouch && this.grounded);
      this.body.height = wantsLow ? CROUCH_HEIGHT : STAND_HEIGHT;

      // Ground / Air / Wall-Run horizontal acceleration
      if (this.kineticSlamActive) {
        this.body.vy = Math.min(this.body.vy, -26.0);
      } else if (this.wallRunSide !== 0 && !this.grounded && this.wallRunTimer > 0) {
        this.wallRunTimer -= moveDt;
        const wrSpeed =
          WALLRUN_SPEED * (this.derivedStats?.wallRunSpeedMult ?? 1.0) * momentumSpeedMult;
        const tangentX = -this.wallRunNormalZ * this.wallRunSide;
        const tangentZ = this.wallRunNormalX * this.wallRunSide;
        const dotSign = tangentX * forwardX + tangentZ * forwardZ >= 0 ? 1 : -1;
        this.body.vx = THREE.MathUtils.damp(
          this.body.vx,
          tangentX * dotSign * wrSpeed,
          10,
          moveDt
        );
        this.body.vz = THREE.MathUtils.damp(
          this.body.vz,
          tangentZ * dotSign * wrSpeed,
          10,
          moveDt
        );
        this.body.vy = Math.max(-1.2, this.body.vy - GRAVITY * 0.22 * moveDt);
      } else if (this.slideTimer <= 0) {
        const isSprinting = input.sprint && input.forward && !input.crouch && adsProgress < 0.25;
        const baseTarget = wantsLow
          ? CROUCH_SPEED
          : isSprinting
            ? SPRINT_SPEED
            : WALK_SPEED;
        const targetSpeed = baseTarget * momentumSpeedMult;

        const accel = this.grounded ? 15.0 : 5.2;
        if (wishLen > 0.01) {
          this.body.vx = THREE.MathUtils.damp(this.body.vx, wishX * targetSpeed, accel, moveDt);
          this.body.vz = THREE.MathUtils.damp(this.body.vz, wishZ * targetSpeed, accel, moveDt);
        } else if (this.grounded) {
          this.body.vx = THREE.MathUtils.damp(this.body.vx, 0, 14.5, moveDt);
          this.body.vz = THREE.MathUtils.damp(this.body.vz, 0, 14.5, moveDt);
        }
        this.body.vy -= GRAVITY * this.gravityMultiplier * moveDt;
      } else {
        this.body.vy -= GRAVITY * this.gravityMultiplier * moveDt;
      }

      // Integrate position
      this.body.x += this.body.vx * moveDt;
      this.body.y += this.body.vy * moveDt;
      this.body.z += this.body.vz * moveDt;

      // Resolve collisions
      const col = resolvePlayerCollisions(
        this.body,
        colliders,
        forwardX,
        forwardZ,
        rightX,
        rightZ
      );

      const justLanded = !this.wasGrounded && col.grounded;
      this.wasGrounded = col.grounded;
      this.grounded = col.grounded;

      if (col.grounded && this.body.y >= -0.6) {
        this.lastSafePosition.x = this.body.x;
        this.lastSafePosition.y = this.body.y + 0.08;
        this.lastSafePosition.z = this.body.z;
      }

      if (justLanded) {
        if (this.kineticSlamActive) {
          const fallH = Math.max(2.2, this.kineticSlamStartY - this.body.y);
          this.kineticSlamActive = false;
          this.landingDipVel -= 8.5;
          this.trauma = Math.min(1, this.trauma + 0.65);
          this.audio.playKineticSlamImpact();
          this.onKineticSlamImpact?.(
            { x: this.body.x, y: this.body.y, z: this.body.z },
            fallH
          );
        } else {
          this.landingDipVel -= 3.8;
          const surf =
            Math.abs(this.body.x) < 13.5 && Math.abs(this.body.z) < 13.5 ? 'obsidian' : 'concrete';
          this.audio.playFootstep(surf);
        }
        this.wallRunSide = 0;
        this.wallRunTimer = 0;
      }

      // Engage wall-run automatically when airborne alongside marked run-wall with forward momentum
      if (
        !this.grounded &&
        !this.kineticSlamActive &&
        col.wallRunSurfaceSide !== 0 &&
        this.wallRunCooldown <= 0 &&
        input.forward &&
        horizSpeed > 5.0
      ) {
        if (this.wallRunSide === 0) {
          this.wallRunSide = col.wallRunSurfaceSide;
          this.wallRunNormalX = col.wallRunNormalX;
          this.wallRunNormalZ = col.wallRunNormalZ;
          this.wallRunTimer = 1.45 * (this.derivedStats?.wallRunDurationMult ?? 1.0);
          this.body.vy = Math.max(this.body.vy, 2.2);
          this.audio.playFootstep('wallrun');
        } else {
          this.wallRunNormalX = col.wallRunNormalX;
          this.wallRunNormalZ = col.wallRunNormalZ;
        }
      } else if (col.wallRunSurfaceSide === 0 || this.wallRunTimer <= 0 || this.grounded) {
        this.wallRunSide = 0;
      }

      // Jump / Wall-Run Kick / Ledge Vault execution
      if (this.jumpBufferTimer > 0) {
        if (col.vaultCandidateTopY !== null && input.forward) {
          // Ledge vault over waist-high tactical cover
          this.vaultActive = true;
          this.vaultTimer = 0;
          this.vaultStartY = this.body.y;
          this.vaultTargetY = col.vaultCandidateTopY;
          this.jumpBufferTimer = 0;
          this.slideTimer = 0;
          this.audio.playFootstep('concrete');
        } else if (this.wallRunSide !== 0) {
          // Directional wall-kick jump!
          this.body.vy = JUMP_VELOCITY * 1.04;
          this.body.vx += this.wallRunNormalX * 7.8 + forwardX * 2.5;
          this.body.vz += this.wallRunNormalZ * 7.8 + forwardZ * 2.5;
          this.wallRunSide = 0;
          this.wallRunTimer = 0;
          this.wallRunCooldown = 0.28;
          this.jumpBufferTimer = 0;
          this.audio.playFootstep('wallrun');
        } else if (this.coyoteTimer > 0) {
          this.body.vy = JUMP_VELOCITY;
          this.grounded = false;
          this.coyoteTimer = 0;
          this.jumpBufferTimer = 0;
          // Slide-jump preserves extra kinetic burst
          if (this.slideTimer > 0) {
            this.body.vx *= 1.12;
            this.body.vz *= 1.12;
            this.slideTimer = 0;
          }
          this.audio.playFootstep('concrete');
        }
      }

      // Variable jump cut if space released early while rising
      if (!input.jumpHeld && this.body.vy > 3.5 && this.wallRunSide === 0) {
        this.body.vy *= 0.86;
      }

      // Update MovementMode enum
      const speedNow = Math.hypot(this.body.vx, this.body.vz);
      if (this.wallRunSide !== 0) {
        this.mode = 'wallrun';
      } else if (!this.grounded) {
        this.mode = 'air';
      } else if (this.slideTimer > 0) {
        this.mode = 'slide';
      } else if (input.crouch) {
        this.mode = 'crouch';
      } else if (speedNow > 8.6) {
        this.mode = 'sprint';
      } else if (speedNow > 0.6) {
        this.mode = 'walk';
      } else {
        this.mode = 'idle';
      }
    }

    // Footstep cadence synced to distance traveled
    const speedAfter = Math.hypot(this.body.vx, this.body.vz);
    if ((this.grounded && this.slideTimer <= 0 && speedAfter > 1.2) || this.wallRunSide !== 0) {
      this.stepAccumulator += speedAfter * moveDt;
      const stride = this.wallRunSide !== 0 ? 2.1 : this.mode === 'sprint' ? 2.65 : 2.35;
      if (this.stepAccumulator >= stride) {
        this.stepAccumulator = 0;
        const surface =
          this.wallRunSide !== 0
            ? 'wallrun'
            : Math.abs(this.body.x) < 13.5 && Math.abs(this.body.z) < 13.5
              ? 'obsidian'
              : 'concrete';
        this.audio.playFootstep(surface);
      }
    }

    // Smooth eye height interpolation
    const targetEye =
      this.mode === 'slide'
        ? SLIDE_EYE_HEIGHT
        : this.mode === 'crouch'
          ? CROUCH_EYE_HEIGHT
          : STAND_EYE_HEIGHT;
    this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, 14, realDt);

    // Camera roll tilt (wall-run 12 deg, slide 6 deg, strafe 1.6 deg)
    let targetRoll = 0;
    if (this.wallRunSide !== 0) {
      targetRoll = this.wallRunSide * THREE.MathUtils.degToRad(12);
    } else if (this.mode === 'slide') {
      targetRoll = THREE.MathUtils.degToRad(-6.5);
    } else {
      const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      targetRoll = -strafe * THREE.MathUtils.degToRad(1.4);
    }
    this.roll = THREE.MathUtils.damp(this.roll, targetRoll, 10, realDt);

    // Spring recovery for landing dip & weapon recoil
    const springK = 140;
    const springD = 18;
    this.landingDipVel += (-springK * this.landingDip - springD * this.landingDipVel) * realDt;
    this.landingDip += this.landingDipVel * realDt;

    this.recoilPitchVel += (-180 * this.recoilPitchOffset - 22 * this.recoilPitchVel) * realDt;
    this.recoilPitchOffset += this.recoilPitchVel * realDt;

    this.recoilYawVel += (-160 * this.recoilYawOffset - 20 * this.recoilYawVel) * realDt;
    this.recoilYawOffset += this.recoilYawVel * realDt;

    this.trauma = Math.max(0, this.trauma - realDt * 2.4);
    const shakeAmp = this.trauma * this.trauma * 0.018 * THREE.MathUtils.clamp(screenShakeIntensity, 0, 1);
    const shakeX = (Math.random() - 0.5) * shakeAmp;
    const shakeY = (Math.random() - 0.5) * shakeAmp;

    // Weight-shifted headbob
    let moveBobX = 0;
    let moveBobY = 0;
    if (this.grounded && this.slideTimer <= 0 && speedAfter > 0.8) {
      this.headbobPhase += speedAfter * moveDt * 1.42;
      const bobScale = (this.mode === 'sprint' ? 1.15 : 0.72) * (1 - adsProgress * 0.75);
      moveBobX = Math.cos(this.headbobPhase * 0.5) * 0.022 * bobScale;
      moveBobY = Math.abs(Math.sin(this.headbobPhase)) * 0.036 * bobScale;
    }

    const camBobX = headbobEnabled ? moveBobX : 0;
    const camBobY = headbobEnabled ? moveBobY : 0;

    camera.position.set(
      this.body.x + rightX * camBobX,
      this.body.y + this.currentEyeHeight + this.landingDip + camBobY,
      this.body.z + rightZ * camBobX
    );

    camera.rotation.order = 'YXZ';
    camera.rotation.y = this.yaw + this.recoilYawOffset + shakeX;
    camera.rotation.x = THREE.MathUtils.clamp(
      this.pitch + this.recoilPitchOffset + shakeY,
      -Math.PI * 0.49,
      Math.PI * 0.49
    );
    camera.rotation.z = this.roll;

    // Dynamic FOV (sprint/slide kick + ADS zoom or explicit sniper target FOV)
    const speedFactor = THREE.MathUtils.clamp((speedAfter - 7.5) / 7.5, 0, 1);
    const hipFov = baseFov + speedFactor * 8.5;
    const zoomedFov = adsTargetFov !== undefined ? adsTargetFov : hipFov - adsFovDelta;
    const targetFov = THREE.MathUtils.lerp(hipFov, zoomedFov, adsProgress);
    const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 14, realDt);
    if (Math.abs(nextFov - camera.fov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    return { speedFactor, moveBobX, moveBobY };
  }

  public getState(chronoEnergy: number, chronoActive: boolean, timeScale: number): PlayerState {
    return {
      position: { x: this.body.x, y: this.body.y, z: this.body.z },
      velocity: { x: this.body.vx, y: this.body.vy, z: this.body.vz },
      speed: Math.hypot(this.body.vx, this.body.vz),
      yaw: this.yaw,
      pitch: this.pitch,
      roll: this.roll,
      grounded: this.grounded,
      mode: this.mode,
      wallRunSide: this.wallRunSide,
      chronoEnergy,
      chronoActive,
      timeScale,
    };
  }
}
