import * as THREE from 'three';
import type {
  ArsenalSlotHUD,
  MovementMode,
  WeaponConfig,
  WeaponId,
  WeaponState,
} from '../types/game';
import type { DerivedCombatStats, DerivedWeaponStats, PlayerProfile } from '../types/progression';
import type { ProceduralTextureLibrary } from '../engine/ProceduralTextures';
import type { AudioEngine } from '../engine/AudioEngine';
import { computeReloadTransfer, WEAPON_CONFIGS, WEAPON_ORDER } from './rules';
import { buildAllWeaponRigs, type WeaponBuilderContext, type WeaponRig } from './WeaponMeshBuilder';
import { computeDerivedCombatStats } from './rpg/ProgressionSystem';
import { createDefaultPlayerProfile } from './rpg/SaveManager';

export interface FiredShotInfo {
  fired: boolean;
  config: WeaponConfig;
  derived: DerivedWeaponStats;
  overdriveActive: boolean;
  muzzleWorld: THREE.Vector3;
  ejectWorld: THREE.Vector3;
  ejectRight: THREE.Vector3;
  ejectUp: THREE.Vector3;
  ejectForward: THREE.Vector3;
  spread: number;
  chargeLevel: number;
}

export interface ShotgunPumpEjectEvent {
  ejectWorld: THREE.Vector3;
  ejectRight: THREE.Vector3;
  ejectUp: THREE.Vector3;
  ejectForward: THREE.Vector3;
}

const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _forward = new THREE.Vector3();

export class WeaponSystem {
  private rigAnchor: THREE.Group;
  private builder: WeaponBuilderContext;
  private rigs: Record<WeaponId, WeaponRig>;
  private states: Record<WeaponId, WeaponState>;
  private activeId: WeaponId = 'vx47_carbine';
  private muzzleLight: THREE.PointLight;
  private muzzleFlashTimer = 0;

  // RPG Derived Stats & Unlocks
  private derivedStats: DerivedCombatStats;
  private unlockedMap: Record<WeaponId, boolean>;
  private overdriveActive = false;
  private ammoRefundFlashTimer = 0;

  // Procedural motion springs
  private swayX = 0;
  private swayY = 0;
  private kickZ = 0;
  private kickPitch = 0;
  private kickRoll = 0;
  private slideOffset = 0;
  private equipProgress = 1;

  // Weapon inspection animation (V key)
  private inspectActive = false;
  private inspectTimer = 0;
  private readonly inspectDuration = 2.4;

  // M88 shotgun pump cycle & delayed crimson hull ejection
  private pumpCycleTimer = 0;
  private pumpEjectedThisCycle = true;

  // Prism-Arc Launcher 4-chamber rotating hexagonal drum
  private drumCurrentAngle = 0;
  private drumTargetAngle = 0;

  // Reload stage triggers
  private reloadStage1Played = false;
  private reloadStage2Played = false;
  private reloadStage3Played = false;

  private audio: AudioEngine;

  constructor(
    camera: THREE.PerspectiveCamera,
    textures: ProceduralTextureLibrary,
    audio: AudioEngine
  ) {
    this.audio = audio;
    this.rigAnchor = new THREE.Group();
    camera.add(this.rigAnchor);

    this.muzzleLight = new THREE.PointLight(0xffb86c, 0, 14, 1.8);
    this.muzzleLight.position.set(0.14, -0.06, -0.95);
    camera.add(this.muzzleLight);

    const defaultProfile = createDefaultPlayerProfile();
    this.derivedStats = computeDerivedCombatStats(defaultProfile);
    this.unlockedMap = {
      k9_spectre: true,
      vx47_carbine: true,
      m88_shardbreaker: false,
      rail_lance: false,
      prism_launcher: false,
    };

    this.builder = buildAllWeaponRigs(textures);
    this.rigs = this.builder.rigs;

    const states = {} as Record<WeaponId, WeaponState>;
    for (const id of WEAPON_ORDER) {
      this.rigAnchor.add(this.rigs[id].root);
      this.rigs[id].root.visible = id === this.activeId;
      const d = this.derivedStats.weapons[id];
      states[id] = {
        id,
        ammo: d.magSize,
        reserve: d.reserveMax,
        isReloading: false,
        reloadProgress: 0,
        adsProgress: 0,
        fireCooldown: 0,
        spreadCurrent: d.hipSpread,
        chargeLevel: 0,
        isCharging: false,
      };
    }
    this.states = states;

    for (const id of WEAPON_ORDER) {
      this.redrawAmmoDisplay(id);
    }
  }

  public syncProgression(profile: PlayerProfile, derived: DerivedCombatStats): void {
    const prevDerived = this.derivedStats;
    this.derivedStats = derived;

    for (const wid of WEAPON_ORDER) {
      const wState = profile.weapons[wid];
      this.unlockedMap[wid] = wState.unlocked;
      this.rigs[wid].applyLoadoutVisuals(wState.equipped);

      const st = this.states[wid];
      const nextD = derived.weapons[wid];
      const prevD = prevDerived.weapons[wid];
      if (nextD.magSize > prevD.magSize && st.ammo === prevD.magSize) {
        st.ammo = nextD.magSize;
      } else {
        st.ammo = Math.min(st.ammo, nextD.magSize);
      }
      if (nextD.reserveMax > prevD.reserveMax) {
        st.reserve = Math.min(nextD.reserveMax, st.reserve + (nextD.reserveMax - prevD.reserveMax));
      } else {
        st.reserve = Math.min(st.reserve, nextD.reserveMax);
      }
      this.redrawAmmoDisplay(wid);
    }

    // If active weapon became locked (e.g., turning off sandbox), fall back to VX-47
    if (!this.unlockedMap[this.activeId]) {
      this.switchWeapon('vx47_carbine');
    }
  }

  public setOverdriveActive(active: boolean): void {
    this.overdriveActive = active;
  }

  public isWeaponUnlocked(id: WeaponId): boolean {
    return !!this.unlockedMap[id];
  }

  // K2: Tactical Slide-Load (reloads fraction of magazine from reserve on slide initiation)
  public applySlideReload(): boolean {
    const frac = this.derivedStats.slideReloadFraction;
    if (frac <= 0) return false;
    const st = this.states[this.activeId];
    const d = this.derivedStats.weapons[this.activeId];
    if (st.ammo >= d.magSize || st.reserve <= 0) return false;

    const addTarget = Math.max(1, Math.ceil(d.magSize * frac));
    const needed = d.magSize - st.ammo;
    const transfer = Math.min(addTarget, needed, st.reserve);
    if (transfer <= 0) return false;

    st.ammo += transfer;
    st.reserve -= transfer;
    if (st.ammo >= d.magSize && st.isReloading) {
      st.isReloading = false;
      st.reloadProgress = 0;
    }
    this.ammoRefundFlashTimer = 0.42;
    this.redrawAmmoDisplay(this.activeId);
    return true;
  }

  // B4: Resonance Refund (Crit Kill refunds 2 rounds / 1 heavy round from reserve directly to chamber)
  public refundCritKillAmmo(): number {
    if (!this.derivedStats.critKillRefundActive) return 0;
    const st = this.states[this.activeId];
    const d = this.derivedStats.weapons[this.activeId];
    const amount =
      this.activeId === 'm88_shardbreaker' ||
      this.activeId === 'rail_lance' ||
      this.activeId === 'prism_launcher'
        ? 1
        : 2;
    const needed = Math.max(0, d.magSize - st.ammo);
    const transfer = Math.min(amount, needed, st.reserve);
    if (transfer <= 0) return 0;

    st.ammo += transfer;
    st.reserve -= transfer;
    this.ammoRefundFlashTimer = 0.48;
    this.redrawAmmoDisplay(this.activeId);
    return transfer;
  }

  private redrawAmmoDisplay(id: WeaponId): void {
    const rig = this.rigs[id];
    const st = this.states[id];
    const cfg = WEAPON_CONFIGS[id];
    const d = this.derivedStats.weapons[id];
    const ctx = rig.ammoCtx;

    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, 128, 64);

    const coreAccent =
      d.elementalType === 'cryo'
        ? '#00F0FF'
        : d.elementalType === 'volt'
          ? '#FFB800'
          : cfg.accentColor;

    const lowAmmo = st.ammo <= Math.max(1, Math.ceil(d.magSize * 0.25));
    const refundFlash = id === this.activeId && this.ammoRefundFlashTimer > 0;

    ctx.fillStyle = refundFlash
      ? '#FFB800'
      : st.isReloading
        ? '#FFB800'
        : lowAmmo
          ? '#FF1E42'
          : coreAccent;
    ctx.fillRect(4, 4, 120, 4);

    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = refundFlash
      ? '#FFB800'
      : st.isReloading
        ? '#FFB800'
        : lowAmmo
          ? '#FF1E42'
          : '#E4E6EB';

    let displayText = String(st.ammo).padStart(2, '0');
    if (st.isReloading) {
      displayText = cfg.shellByShellReload ? `+${st.ammo}` : 'RLD';
    } else if (id === 'rail_lance' && st.chargeLevel > 0.04) {
      displayText = `${Math.round(st.chargeLevel * 100)}%`;
      ctx.fillStyle = st.chargeLevel >= 0.75 ? '#00F0FF' : '#FFB800';
    }
    ctx.fillText(displayText, 64, 36);

    const ratio =
      id === 'rail_lance' && st.chargeLevel > 0.04
        ? st.chargeLevel
        : Math.min(1, st.ammo / Math.max(1, d.magSize));
    ctx.fillStyle = 'rgba(228,230,235,0.16)';
    ctx.fillRect(8, 54, 112, 5);
    ctx.fillStyle = lowAmmo && st.chargeLevel < 0.04 ? '#FF1E42' : coreAccent;
    ctx.fillRect(8, 54, Math.round(112 * ratio), 5);

    rig.ammoTex.needsUpdate = true;

    if (id === 'prism_launcher' && rig.drumCanisters) {
      for (let i = 0; i < rig.drumCanisters.length; i++) {
        rig.drumCanisters[i].visible = i < Math.min(4, st.ammo);
      }
    }
  }

  public switchWeapon(targetId: WeaponId): boolean {
    if (!this.unlockedMap[targetId]) return false;
    if (targetId === this.activeId) return true;
    const prev = this.states[this.activeId];
    prev.isReloading = false;
    prev.reloadProgress = 0;
    prev.isCharging = false;
    prev.chargeLevel = 0;
    this.audio.setRailChargeTone(0);

    this.inspectActive = false;
    this.inspectTimer = 0;
    this.pumpCycleTimer = 0;
    this.pumpEjectedThisCycle = true;

    this.rigs[this.activeId].root.visible = false;
    this.activeId = targetId;
    this.rigs[this.activeId].root.visible = true;
    this.equipProgress = 0;
    this.audio.playReloadStage('mag_in');
    this.redrawAmmoDisplay(this.activeId);
    return true;
  }

  public cycleWeapon(dir: 1 | -1 = 1): void {
    const unlockedList = WEAPON_ORDER.filter((id) => this.unlockedMap[id]);
    if (unlockedList.length <= 1) return;
    const idx = unlockedList.indexOf(this.activeId);
    const nextIdx = (idx + dir + unlockedList.length) % unlockedList.length;
    this.switchWeapon(unlockedList[nextIdx]);
  }

  public startInspect(): void {
    const st = this.states[this.activeId];
    if (st.isReloading || st.isCharging || st.adsProgress > 0.15) return;
    this.inspectActive = true;
    this.inspectTimer = 0;
  }

  public startReload(): void {
    const st = this.states[this.activeId];
    const d = this.derivedStats.weapons[this.activeId];
    if (st.isReloading || st.ammo >= d.magSize || st.reserve <= 0) return;

    this.inspectActive = false;
    st.isCharging = false;
    st.chargeLevel = 0;
    this.audio.setRailChargeTone(0);

    st.isReloading = true;
    st.reloadProgress = 0;
    this.reloadStage1Played = false;
    this.reloadStage2Played = false;
    this.reloadStage3Played = false;
    this.redrawAmmoDisplay(this.activeId);
  }

  public refillAllAmmo(): void {
    for (const id of WEAPON_ORDER) {
      const d = this.derivedStats.weapons[id];
      this.states[id].ammo = d.magSize;
      this.states[id].reserve = d.reserveMax;
      this.states[id].isReloading = false;
      this.states[id].reloadProgress = 0;
      this.states[id].chargeLevel = 0;
      this.states[id].isCharging = false;
      this.redrawAmmoDisplay(id);
    }
    this.audio.setRailChargeTone(0);
  }

  public addSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00016, -0.032, 0.032);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00016, -0.026, 0.026);
  }

  public tryFire(
    triggerHeld: boolean,
    triggerJustPressed: boolean,
    triggerJustReleased: boolean,
    realDt: number
  ): FiredShotInfo | null {
    const cfg = WEAPON_CONFIGS[this.activeId];
    const d = this.derivedStats.weapons[this.activeId];
    const st = this.states[this.activeId];

    if (cfg.shellByShellReload && st.isReloading && triggerJustPressed && st.ammo > 0) {
      st.isReloading = false;
      st.reloadProgress = 0;
      this.redrawAmmoDisplay(this.activeId);
    }

    if (st.isReloading || st.fireCooldown > 0 || this.equipProgress < 0.72) {
      if (this.activeId === 'rail_lance' && st.isCharging) {
        st.isCharging = false;
        st.chargeLevel = 0;
        this.audio.setRailChargeTone(0);
      }
      return null;
    }

    if (cfg.fireMode === 'charge') {
      if (st.ammo <= 0) {
        if (triggerJustPressed) {
          this.audio.playDryFire();
          this.startReload();
        }
        st.isCharging = false;
        st.chargeLevel = 0;
        this.audio.setRailChargeTone(0);
        return null;
      }

      if (triggerHeld) {
        this.inspectActive = false;
        st.isCharging = true;
        const chargeSpeed = this.overdriveActive ? 1.25 : 1.0;
        st.chargeLevel = Math.min(1.0, st.chargeLevel + (realDt * chargeSpeed) / 0.45);
        this.audio.setRailChargeTone(st.chargeLevel);
        this.redrawAmmoDisplay(this.activeId);
        return null;
      }

      if (st.isCharging && triggerJustReleased) {
        const releasedCharge = st.chargeLevel;
        st.isCharging = false;
        st.chargeLevel = 0;
        this.audio.setRailChargeTone(0);
        this.redrawAmmoDisplay(this.activeId);

        if (releasedCharge < 0.3) {
          this.audio.playDryFire();
          return null;
        }
        return this.executeShot(cfg, d, st, releasedCharge);
      }

      if (st.isCharging && !triggerHeld) {
        const releasedCharge = st.chargeLevel;
        st.isCharging = false;
        st.chargeLevel = 0;
        this.audio.setRailChargeTone(0);
        this.redrawAmmoDisplay(this.activeId);
        if (releasedCharge >= 0.3) {
          return this.executeShot(cfg, d, st, releasedCharge);
        }
      }
      return null;
    }

    const wantsFire = cfg.fireMode === 'auto' ? triggerHeld : triggerJustPressed;
    if (!wantsFire) return null;

    if (st.ammo <= 0) {
      if (triggerJustPressed) {
        this.audio.playDryFire();
        this.startReload();
      }
      return null;
    }

    return this.executeShot(cfg, d, st, 1.0);
  }

  private executeShot(
    cfg: WeaponConfig,
    d: DerivedWeaponStats,
    st: WeaponState,
    chargeLevel: number
  ): FiredShotInfo {
    this.inspectActive = false;
    st.ammo -= 1;

    // B6: Overdrive Cascade grants +25% fire rate!
    const effectiveRpm = this.overdriveActive ? d.rpm * 1.25 : d.rpm;
    st.fireCooldown = 60 / Math.max(20, effectiveRpm);

    const spread = THREE.MathUtils.lerp(d.hipSpread, d.adsSpread, st.adsProgress);
    st.spreadCurrent = Math.min(0.11, st.spreadCurrent + spread * 0.55);

    const recoilMult = this.overdriveActive ? 0.35 : 1.0;
    this.kickZ = Math.min(0.14, this.kickZ + cfg.recoilKickZ * recoilMult);
    this.kickPitch = Math.min(0.32, this.kickPitch + d.recoilPitch * 2.25 * recoilMult);
    this.kickRoll = (Math.random() - 0.5) * 0.16 * recoilMult;
    this.slideOffset = 0.068;

    if (cfg.id === 'm88_shardbreaker') {
      this.pumpCycleTimer = 0.52;
      this.pumpEjectedThisCycle = false;
    } else if (cfg.id === 'prism_launcher') {
      this.drumTargetAngle += Math.PI * 0.5;
    }

    // Dynamic muzzle flash (dimmer if suppressed, colored by Resonance Core / Overdrive)
    this.muzzleFlashTimer = d.suppressed ? 0.028 : cfg.id === 'rail_lance' ? 0.075 : 0.048;
    const baseFlash =
      cfg.id === 'm88_shardbreaker'
        ? 16
        : cfg.id === 'rail_lance'
          ? 18
          : cfg.id === 'prism_launcher'
            ? 14
            : cfg.id === 'vx47_carbine'
              ? 11.5
              : 8.5;
    this.muzzleLight.intensity = d.suppressed ? baseFlash * 0.32 : baseFlash;
    this.muzzleLight.color.setHex(
      this.overdriveActive
        ? 0xff5a22
        : d.elementalType === 'cryo'
          ? 0x48f5ff
          : d.elementalType === 'volt'
            ? 0xffd24c
            : cfg.id === 'rail_lance' || cfg.id === 'k9_spectre'
              ? 0x70f6ff
              : cfg.id === 'prism_launcher'
                ? 0xff5a28
                : 0xffb86c
    );

    const rig = this.rigs[this.activeId];
    rig.muzzleFlashMesh.visible = !d.suppressed || Math.random() < 0.35;
    rig.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
    const fScale = (d.suppressed ? 0.42 : 0.85) + Math.random() * 0.38;
    rig.muzzleFlashMesh.scale.set(fScale, fScale, fScale * 1.25);

    this.audio.playGunshot(this.activeId, chargeLevel, d.equipped.barrel);
    this.redrawAmmoDisplay(this.activeId);

    rig.root.updateMatrixWorld(true);
    const muzzleWorld = new THREE.Vector3();
    rig.muzzlePoint.getWorldPosition(muzzleWorld);

    const ejectWorld = new THREE.Vector3();
    rig.ejectPoint.getWorldPosition(ejectWorld);
    rig.root.getWorldQuaternion(_worldQuat);
    const ejectRight = _right.set(1, 0, 0).applyQuaternion(_worldQuat).clone();
    const ejectUp = _up.set(0, 1, 0).applyQuaternion(_worldQuat).clone();
    const ejectForward = _forward.set(0, 0, -1).applyQuaternion(_worldQuat).clone();

    if (st.ammo === 0 && st.reserve > 0) {
      const idAtFire = this.activeId;
      setTimeout(() => {
        if (
          this.activeId === idAtFire &&
          this.states[idAtFire].ammo === 0 &&
          !this.states[idAtFire].isReloading
        ) {
          this.startReload();
        }
      }, cfg.id === 'm88_shardbreaker' ? 540 : 190);
    }

    return {
      fired: true,
      config: cfg,
      derived: d,
      overdriveActive: this.overdriveActive,
      muzzleWorld,
      ejectWorld,
      ejectRight,
      ejectUp,
      ejectForward,
      spread,
      chargeLevel,
    };
  }

  public update(
    realDt: number,
    adsHeld: boolean,
    movementMode: MovementMode,
    bobX: number,
    bobY: number,
    visible: boolean
  ): { shotgunPumpEject: ShotgunPumpEjectEvent | null } {
    this.rigAnchor.visible = visible;
    const st = this.states[this.activeId];
    const cfg = WEAPON_CONFIGS[this.activeId];
    const d = this.derivedStats.weapons[this.activeId];
    const rig = this.rigs[this.activeId];
    let shotgunPumpEject: ShotgunPumpEjectEvent | null = null;

    if (this.ammoRefundFlashTimer > 0) {
      this.ammoRefundFlashTimer = Math.max(0, this.ammoRefundFlashTimer - realDt);
      if (this.ammoRefundFlashTimer === 0) {
        this.redrawAmmoDisplay(this.activeId);
      }
    }

    if (adsHeld || movementMode === 'sprint') {
      this.inspectActive = false;
    }

    st.fireCooldown = Math.max(0, st.fireCooldown - realDt);
    const baseSpread = THREE.MathUtils.lerp(d.hipSpread, d.adsSpread, st.adsProgress);
    const wallStability =
      movementMode === 'wallrun' ? 1 - this.derivedStats.wallRunStabilityBonus : 1;
    const movePenalty =
      movementMode === 'sprint' || movementMode === 'air'
        ? 0.014
        : movementMode === 'slide' || movementMode === 'wallrun'
          ? 0.007 * wallStability
          : 0;
    st.spreadCurrent = THREE.MathUtils.damp(st.spreadCurrent, baseSpread + movePenalty, 12, realDt);

    const targetAds = adsHeld && !st.isReloading && movementMode !== 'sprint' ? 1 : 0;
    const adsRate = 16 * d.adsSpeedMult;
    st.adsProgress = THREE.MathUtils.damp(st.adsProgress, targetAds, adsRate, realDt);

    // B2: Quick-Mag Drills accelerates weapon swap speed +35%
    this.equipProgress = Math.min(
      1,
      this.equipProgress + realDt * 6.5 * this.derivedStats.swapSpeedMult
    );
    const equipDrop = (1 - Math.pow(this.equipProgress, 2)) * -0.18;

    let inspectPosX = 0;
    let inspectPosY = 0;
    let inspectPosZ = 0;
    let inspectRotX = 0;
    let inspectRotY = 0;
    let inspectRotZ = 0;

    if (this.inspectActive) {
      this.inspectTimer += realDt;
      const t = Math.min(1, this.inspectTimer / this.inspectDuration);
      const env = Math.sin(t * Math.PI);
      const swing = Math.sin(t * Math.PI * 2);
      inspectPosX = -0.09 * env;
      inspectPosY = 0.045 * env;
      inspectPosZ = 0.04 * env;
      inspectRotX = 0.22 * env + 0.1 * swing;
      inspectRotY = 0.68 * env + 0.24 * swing;
      inspectRotZ = -0.46 * env + 0.18 * swing;
      if (t >= 1) {
        this.inspectActive = false;
        this.inspectTimer = 0;
      }
    }

    let pumpOffset = 0;
    if (this.activeId === 'm88_shardbreaker' && this.pumpCycleTimer > 0) {
      this.pumpCycleTimer = Math.max(0, this.pumpCycleTimer - realDt);
      const elapsedPump = 0.52 - this.pumpCycleTimer;
      if (elapsedPump >= 0.14 && elapsedPump <= 0.48) {
        const pNorm = (elapsedPump - 0.14) / 0.34;
        pumpOffset = Math.sin(pNorm * Math.PI) * 0.125;
        if (!this.pumpEjectedThisCycle && pNorm >= 0.35) {
          this.pumpEjectedThisCycle = true;
          this.audio.playShotgunPump();
          rig.root.updateMatrixWorld(true);
          const ejectWorld = new THREE.Vector3();
          rig.ejectPoint.getWorldPosition(ejectWorld);
          rig.root.getWorldQuaternion(_worldQuat);
          shotgunPumpEject = {
            ejectWorld,
            ejectRight: _right.set(1, 0, 0).applyQuaternion(_worldQuat).clone(),
            ejectUp: _up.set(0, 1, 0).applyQuaternion(_worldQuat).clone(),
            ejectForward: _forward.set(0, 0, -1).applyQuaternion(_worldQuat).clone(),
          };
        }
      }
    }
    if (rig.pumpForend && rig.pumpRestZ !== undefined) {
      rig.pumpForend.position.z = rig.pumpRestZ + pumpOffset;
    }

    let chargeVibX = 0;
    let chargeVibY = 0;
    if (this.activeId === 'rail_lance' && rig.railCoilMats) {
      const c = st.chargeLevel;
      for (let i = 0; i < rig.railCoilMats.length; i++) {
        const threshold = i * 0.24;
        const lit = THREE.MathUtils.clamp((c - threshold) / 0.28, 0, 1);
        rig.railCoilMats[i].emissiveIntensity = 0.75 + lit * 4.2 + (c >= 0.75 ? 0.8 : 0);
      }
      if (c > 0.08) {
        const amp = 0.0022 * c * c;
        chargeVibX = (Math.random() - 0.5) * amp;
        chargeVibY = (Math.random() - 0.5) * amp;
      }
    }

    if (this.activeId === 'prism_launcher' && rig.drumGroup) {
      this.drumCurrentAngle = THREE.MathUtils.damp(
        this.drumCurrentAngle,
        this.drumTargetAngle,
        14,
        realDt
      );
      rig.drumGroup.rotation.z = this.drumCurrentAngle;
    }

    let reloadTiltX = 0;
    let reloadTiltZ = 0;
    let reloadDropY = 0;
    let magDrop = 0;

    if (st.isReloading) {
      st.reloadProgress += realDt / Math.max(0.2, d.reloadTime);
      const p = st.reloadProgress;

      if (cfg.shellByShellReload) {
        const env = Math.sin(Math.min(1, p) * Math.PI);
        reloadTiltX = 0.34 + env * 0.18;
        reloadTiltZ = 0.52;
        reloadDropY = -0.045 - env * 0.025;

        if (p >= 1) {
          if (st.ammo < d.magSize && st.reserve > 0) {
            st.ammo += 1;
            st.reserve -= 1;
            this.audio.playShotgunShellInsert();
            this.redrawAmmoDisplay(this.activeId);
          }
          if (st.ammo < d.magSize && st.reserve > 0) {
            st.reloadProgress = 0;
          } else {
            st.isReloading = false;
            st.reloadProgress = 0;
            this.audio.playShotgunPump();
            this.redrawAmmoDisplay(this.activeId);
          }
        }
      } else {
        if (p > 0.14 && !this.reloadStage1Played) {
          this.reloadStage1Played = true;
          this.audio.playReloadStage('mag_out');
        }
        if (p > 0.56 && !this.reloadStage2Played) {
          this.reloadStage2Played = true;
          this.audio.playReloadStage('mag_in');
        }
        if (p > 0.8 && !this.reloadStage3Played) {
          this.reloadStage3Played = true;
          this.audio.playReloadStage('rack');
          this.slideOffset = 0.055;
        }

        const envelope = Math.sin(Math.min(1, p) * Math.PI);
        reloadTiltX = envelope * 0.42;
        reloadTiltZ = envelope * 0.52;
        reloadDropY = -envelope * 0.055;

        if (p > 0.15 && p < 0.62) {
          const mp = (p - 0.15) / 0.47;
          magDrop = -Math.sin(mp * Math.PI) * 0.18;
        }

        if (st.reloadProgress >= 1) {
          const next = computeReloadTransfer(st.ammo, d.magSize, st.reserve);
          st.ammo = next.ammo;
          st.reserve = next.reserve;
          st.isReloading = false;
          st.reloadProgress = 0;
          this.redrawAmmoDisplay(this.activeId);
        }
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= realDt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleLight.intensity = 0;
        rig.muzzleFlashMesh.visible = false;
      }
    }

    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 12, realDt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 12, realDt);
    this.kickZ = THREE.MathUtils.damp(this.kickZ, 0, 18, realDt);
    this.kickPitch = THREE.MathUtils.damp(this.kickPitch, 0, 16, realDt);
    this.kickRoll = THREE.MathUtils.damp(this.kickRoll, 0, 14, realDt);
    this.slideOffset = THREE.MathUtils.damp(this.slideOffset, 0, 26, realDt);

    const sprintTuck = movementMode === 'sprint' && !st.isReloading ? 1 : 0;
    const slideCant = movementMode === 'slide' ? 1 : 0;

    if (this.activeId === 'rail_lance') {
      rig.root.visible = visible && st.adsProgress < 0.82;
    }

    _worldPos.lerpVectors(rig.hipPos, rig.adsPos, st.adsProgress);
    const adsDamp = 1 - st.adsProgress * 0.85;

    rig.root.position.set(
      _worldPos.x +
        this.swayX * adsDamp +
        bobX * 0.55 * adsDamp -
        sprintTuck * 0.04 +
        inspectPosX +
        chargeVibX,
      _worldPos.y +
        this.swayY * adsDamp -
        bobY * 0.65 * adsDamp +
        equipDrop +
        reloadDropY -
        sprintTuck * 0.045 +
        inspectPosY +
        chargeVibY,
      _worldPos.z + this.kickZ + inspectPosZ
    );

    rig.root.rotation.set(
      this.kickPitch + reloadTiltX - sprintTuck * 0.22 + inspectRotX,
      this.swayX * 1.4 * adsDamp + sprintTuck * 0.34 + inspectRotY,
      this.kickRoll + reloadTiltZ + slideCant * 0.22 - sprintTuck * 0.14 + inspectRotZ
    );

    rig.slideOrBolt.position.z = rig.slideRestZ + this.slideOffset;
    if (this.activeId !== 'prism_launcher') {
      rig.magazine.position.y = rig.magRestY + magDrop;
    }

    return { shotgunPumpEject };
  }

  public getActiveConfig(): WeaponConfig {
    return WEAPON_CONFIGS[this.activeId];
  }

  public getActiveDerivedStats(): DerivedWeaponStats {
    return this.derivedStats.weapons[this.activeId];
  }

  public getActiveState(): WeaponState {
    return this.states[this.activeId];
  }

  public getArsenalSlotsHUD(): ArsenalSlotHUD[] {
    return WEAPON_ORDER.map((id) => {
      const cfg = WEAPON_CONFIGS[id];
      const d = this.derivedStats.weapons[id];
      const st = this.states[id];
      return {
        id,
        slot: cfg.slot,
        shortName: cfg.shortName,
        ammo: st.ammo,
        magSize: d.magSize,
        accentColor:
          d.elementalType === 'cryo'
            ? '#00F0FF'
            : d.elementalType === 'volt'
              ? '#FFB800'
              : cfg.accentColor,
        unlocked: !!this.unlockedMap[id],
        romanLevel: d.romanLevel,
        coreMod: d.equipped.core,
      };
    });
  }

  public dispose(): void {
    this.builder.dispose();
  }
}
