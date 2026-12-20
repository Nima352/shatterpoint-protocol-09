import * as THREE from 'three';
import type {
  ActiveCommsHUD,
  CampaignHUDState,
  CampaignWaypoint,
  CommsTransmission,
  EndingCinematicState,
  EndingType,
  Sector04Choice,
  SectorId,
} from '../../types/campaign';
import {
  COMMS_SCRIPT,
  DATA_LOGS_BY_ID,
  ENDING_SCRIPTS,
  hasAllDataCores,
  SECTOR_MANIFESTS,
} from './CampaignData';
import type { SectorBuildResult, SectorInteractable } from './SectorBuilder';

export interface CampaignManagerCallbacks {
  onPlayCommsAudio: (speaker: CommsTransmission['speaker']) => void;
  onElevatorBrake: () => void;
  onElevatorGlassShatter: () => void;
  onLockdownGateOpen: () => void;
  onJumpPadLaunch: (vx: number, vy: number, vz: number) => void;
  onDataCoreCollected: (logId: string) => void;
  onSector04ChoiceMade: (choice: Exclude<Sector04Choice, 'NONE'>) => void;
  onSectorCompleted: (sectorId: Exclude<SectorId, 0>) => void;
  onRequestNextSector: (nextSectorId: SectorId) => void;
  onVoidChronoRewind: () => void;
  onEndingTriggered: (ending: EndingType) => void;
  onSpawnZoneEnemies: (zoneIndex: number) => void;
  onSpawnSector04Wave: (choice: Exclude<Sector04Choice, 'NONE'>, waveIndex: number) => void;
  onAddPlayerTrauma: (amount: number) => void;
  onSetMovementLocked: (locked: boolean) => void;
  onStyleEvent: (label: string, points: number, color: 'white' | 'crimson' | 'cyan' | 'gold') => void;
  getAliveEnemyCount: () => number;
  getDiscoveredLogs: () => string[];
  getSector04Choice: () => Sector04Choice;
}

const ELEVATOR_TOTAL_SEC = 12.0;
const ELEVATOR_BRAKE_SEC = 9.0;

export class CampaignManager {
  private callbacks: CampaignManagerCallbacks;
  private sectorId: SectorId = 0;
  private sector: SectorBuildResult | null = null;

  // Zone progression (1..3 for story sectors, 0 for Sector 00)
  private currentZoneIndex = 0;
  private zoneStarted: boolean[] = [];
  private zoneCleared: boolean[] = [];
  private sectorCompleted = false;

  // Sector 01 Drop-Elevator Opening Sequence
  private elevatorActive = false;
  private elevatorTimer = 0;
  private elevatorBrakeTriggered = false;
  private elevatorGlassBroken = false;

  // Sector 04 Moral Choice & 60s Holdout state
  private s4ChoiceChamberActive = false;
  private s4ChoiceResolved = false;
  private s4HoldoutActive = false;
  private s4HoldoutTimer = 0;
  private s4HoldoutWaveTick = 0;

  // Sector 06 Ending Nexus & Cinematic Epilogue
  private endingNexusActive = false;
  private endingCinematic: EndingCinematicState | null = null;

  // Jump Pad debounce & Void Rewind flash
  private jumpPadCooldown = 0;
  private chronoRewindCooldown = 0;
  private chronoRewindFlash = 0;
  private choiceFlashColor: 'none' | 'cyan' | 'gold' = 'none';
  private choiceFlashAlpha = 0;

  // Radio Comms Queue
  private commsQueue: CommsTransmission[] = [];
  private activeComms: { item: CommsTransmission; elapsed: number } | null = null;

  // Sector Completion Banner
  private sectorCompleteBanner: CampaignHUDState['sectorCompleteBanner'] = null;
  private sectorCompleteBannerTimer = 0;

  constructor(callbacks: CampaignManagerCallbacks) {
    this.callbacks = callbacks;
  }

  public initSector(
    sectorId: SectorId,
    sectorBuild: SectorBuildResult | null,
    options?: { skipElevator?: boolean }
  ): void {
    this.sectorId = sectorId;
    this.sector = sectorBuild;
    this.sectorCompleted = false;
    this.endingNexusActive = false;
    this.endingCinematic = null;
    this.s4ChoiceChamberActive = false;
    this.s4ChoiceResolved = false;
    this.s4HoldoutActive = false;
    this.s4HoldoutTimer = 0;
    this.s4HoldoutWaveTick = 0;
    this.sectorCompleteBanner = null;
    this.sectorCompleteBannerTimer = 0;
    this.commsQueue = [];
    this.activeComms = null;
    this.jumpPadCooldown = 0;
    this.chronoRewindCooldown = 0;
    this.chronoRewindFlash = 0;
    this.choiceFlashColor = 'none';
    this.choiceFlashAlpha = 0;

    if (sectorId === 0 || !sectorBuild) {
      this.currentZoneIndex = 0;
      this.zoneStarted = [];
      this.zoneCleared = [];
      this.elevatorActive = false;
      this.callbacks.onSetMovementLocked(false);
      return;
    }

    const manifest = SECTOR_MANIFESTS[sectorId];
    this.zoneStarted = manifest.zones.map(() => false);
    this.zoneCleared = manifest.zones.map(() => false);
    this.currentZoneIndex = 1;

    // Hide already-collected Data Core if player already owns this sector's log
    const ownedLogs = this.callbacks.getDiscoveredLogs();
    for (const inter of sectorBuild.interactables) {
      if (inter.kind === 'data_core' && ownedLogs.includes(inter.id)) {
        inter.used = true;
        inter.enabled = false;
        inter.meshGroup.visible = false;
      }
    }

    if (sectorId === 1 && !options?.skipElevator) {
      this.elevatorActive = true;
      this.elevatorTimer = 0;
      this.elevatorBrakeTriggered = false;
      this.elevatorGlassBroken = false;
      this.callbacks.onSetMovementLocked(true);
      this.enqueueCommsById('s1_elevator_start');
    } else {
      this.elevatorActive = false;
      this.callbacks.onSetMovementLocked(false);
      if (sectorId === 1 && sectorBuild) {
        sectorBuild.setElevatorCabinVisible(false);
        this.callbacks.onElevatorGlassShatter();
      }
      this.startSectorInitialComms(sectorId);
      this.startZone(0);
    }
  }

  private startSectorInitialComms(sectorId: SectorId): void {
    const startMap: Partial<Record<SectorId, string>> = {
      2: 's2_start',
      3: 's3_start',
      4: 's4_start',
      5: 's5_start',
      6: 's6_start',
    };
    const cid = startMap[sectorId];
    if (cid) this.enqueueCommsById(cid);
  }

  public enqueueCommsById(id: string): void {
    const t = COMMS_SCRIPT[id];
    if (t) this.enqueueComms(t);
  }

  public enqueueComms(transmission: CommsTransmission): void {
    if (this.activeComms?.item.id === transmission.id) return;
    if (this.commsQueue.some((c) => c.id === transmission.id)) return;
    this.commsQueue.push(transmission);
  }

  public startZone(zoneArrayIdx: number): void {
    if (this.sectorId === 0 || !this.sector) return;
    const manifest = SECTOR_MANIFESTS[this.sectorId];
    const zone = manifest.zones[zoneArrayIdx];
    if (!zone || this.zoneStarted[zoneArrayIdx]) return;

    this.zoneStarted[zoneArrayIdx] = true;
    this.currentZoneIndex = zone.zoneIndex;

    if (zone.onStartCommsId) {
      this.enqueueCommsById(zone.onStartCommsId);
    }
    if (zone.bossHook) {
      this.enqueueCommsById(zone.bossHook.introCommsId);
      if (this.sectorId === 6) {
        this.sector.setCoreOverdrive(true);
        this.sector.setDecorativeCoreVisible(false);
      }
    }

    // Sector 04 Zone 3 is the Moral Choice Vault!
    if (this.sectorId === 4 && zone.zoneIndex === 3) {
      this.s4ChoiceChamberActive = true;
      for (const inter of this.sector.interactables) {
        if (inter.kind === 's4_save_matrix' || inter.kind === 's4_drain_core') {
          inter.enabled = true;
        }
      }
      this.enqueueCommsById('s4_choice_prompt');
      return;
    }

    // Sector 06 Zone 3 is the Ending Nexus!
    if (this.sectorId === 6 && zone.zoneIndex === 3) {
      this.activateEndingNexus();
      return;
    }

    this.callbacks.onSpawnZoneEnemies(zoneArrayIdx);
  }

  private activateEndingNexus(): void {
    if (!this.sector) return;
    this.endingNexusActive = true;
    this.sector.setCoreOverdrive(false);
    this.sector.setCoreArenaMorphPhase(0);
    this.sector.setDecorativeCoreVisible(true);
    const hasSecret = hasAllDataCores(this.callbacks.getDiscoveredLogs());
    this.sector.setEndingNexusVisible(true, hasSecret);
    this.enqueueCommsById(hasSecret ? 's6_nexus_secret' : 's6_nexus_ready');
  }

  public forceJumpToBossZone(): number | null {
    if (this.sectorId === 0 || !this.sector) return null;
    const manifest = SECTOR_MANIFESTS[this.sectorId];
    const bossZoneIdx = manifest.zones.findIndex((z) => !!z.bossHook);
    if (bossZoneIdx < 0) return null;
    for (let i = 0; i < bossZoneIdx; i++) {
      this.zoneStarted[i] = true;
      this.zoneCleared[i] = true;
      const gId = manifest.zones[i].gateIdToOpen;
      if (gId) this.sector.openGate(gId);
    }
    this.startZone(bossZoneIdx);
    return bossZoneIdx;
  }

  public triggerEnding(ending: EndingType): void {
    const script = ENDING_SCRIPTS[ending];
    if (!script) return;
    this.endingNexusActive = false;
    if (this.sector) {
      this.sector.setEndingVisualState(ending);
    }
    this.endingCinematic = {
      active: true,
      ending,
      code: script.code,
      title: script.title,
      subtitle: script.subtitle,
      classification: script.classification,
      epilogueLines: [...script.lines],
      unlockedRewardLabel: script.rewardLabel,
      elapsedSec: 0,
    };
    this.callbacks.onEndingTriggered(ending);
  }

  public clearEndingCinematic(): void {
    this.endingCinematic = null;
  }

  public update(realDt: number, playerPos: { x: number; y: number; z: number }): void {
    // 1. Step Radio Comms Queue
    if (this.activeComms) {
      this.activeComms.elapsed += realDt;
      if (this.activeComms.elapsed >= this.activeComms.item.durationSec) {
        this.activeComms = null;
      }
    }
    if (!this.activeComms && this.commsQueue.length > 0) {
      const next = this.commsQueue.shift()!;
      this.activeComms = { item: next, elapsed: 0 };
      this.callbacks.onPlayCommsAudio(next.speaker);
    }

    if (this.jumpPadCooldown > 0) this.jumpPadCooldown = Math.max(0, this.jumpPadCooldown - realDt);
    if (this.chronoRewindCooldown > 0) {
      this.chronoRewindCooldown = Math.max(0, this.chronoRewindCooldown - realDt);
    }
    if (this.chronoRewindFlash > 0) {
      this.chronoRewindFlash = Math.max(0, this.chronoRewindFlash - realDt * 1.9);
    }
    if (this.choiceFlashAlpha > 0) {
      this.choiceFlashAlpha = Math.max(0, this.choiceFlashAlpha - realDt * 1.15);
    }
    if (this.sectorCompleteBannerTimer > 0) {
      this.sectorCompleteBannerTimer = Math.max(0, this.sectorCompleteBannerTimer - realDt);
      if (this.sectorCompleteBannerTimer <= 0) {
        this.sectorCompleteBanner = null;
      }
    }

    if (this.endingCinematic?.active) {
      this.endingCinematic.elapsedSec += realDt;
      return;
    }

    if (this.sectorId === 0 || !this.sector) return;

    // 2. Sector 01 Playable Drop-Elevator Opening Sequence (12s total)
    if (this.elevatorActive) {
      this.elevatorTimer += realDt;
      const braking = this.elevatorTimer >= ELEVATOR_BRAKE_SEC;
      this.sector.setElevatorProgress(this.elevatorTimer, braking);

      if (braking && !this.elevatorBrakeTriggered) {
        this.elevatorBrakeTriggered = true;
        this.callbacks.onElevatorBrake();
        this.callbacks.onAddPlayerTrauma(0.88);
        this.enqueueCommsById('s1_elevator_brake');
      }

      if (this.elevatorTimer >= 10.2 && !this.elevatorGlassBroken) {
        this.elevatorGlassBroken = true;
        this.callbacks.onElevatorGlassShatter();
        this.callbacks.onAddPlayerTrauma(0.72);
      }

      if (this.elevatorTimer >= ELEVATOR_TOTAL_SEC) {
        this.elevatorActive = false;
        this.sector.setElevatorCabinVisible(false);
        this.callbacks.onSetMovementLocked(false);
        this.startZone(0);
      }
      return;
    }

    // 3. Low-Gravity Kinetic Jump Pads (Sector 03 & Sector 05)
    if (this.jumpPadCooldown <= 0 && this.sector.jumpPads.length > 0) {
      for (let i = 0; i < this.sector.jumpPads.length; i++) {
        const pad = this.sector.jumpPads[i];
        const dx = playerPos.x - pad.position[0];
        const dz = playerPos.z - pad.position[2];
        const dy = Math.abs(playerPos.y - pad.position[1]);
        if (dx * dx + dz * dz <= pad.radius * pad.radius && dy < 1.35) {
          this.jumpPadCooldown = 0.55;
          this.callbacks.onJumpPadLaunch(
            pad.launchVelocity[0],
            pad.launchVelocity[1],
            pad.launchVelocity[2]
          );
          break;
        }
      }
    }

    // 4. Sector 05 Void Chrono-Rewind (y < -12m -> safe ledge return, zero instant pit deaths!)
    if (this.sector.hasVoidRewind && playerPos.y < -12.0 && this.chronoRewindCooldown <= 0) {
      this.chronoRewindCooldown = 1.0;
      this.chronoRewindFlash = 1.0;
      this.callbacks.onVoidChronoRewind();
    }

    // 5. Zone Trigger & Completion Evaluation
    const manifest = SECTOR_MANIFESTS[this.sectorId];
    const aliveEnemies = this.callbacks.getAliveEnemyCount();

    // Check if player crossed triggerZ for next zone
    for (let i = 1; i < manifest.zones.length; i++) {
      const z = manifest.zones[i];
      if (!this.zoneStarted[i] && this.zoneCleared[i - 1]) {
        if (z.triggerZ === undefined || playerPos.z <= z.triggerZ) {
          this.startZone(i);
        }
      }
    }

    // Sector 04 Holdout Timer logic (60s overload holdout if SAVE_MATRIX chosen)
    if (this.s4HoldoutActive) {
      this.s4HoldoutTimer = Math.max(0, this.s4HoldoutTimer - realDt);
      this.s4HoldoutWaveTick += realDt;
      if (this.s4HoldoutWaveTick >= 18.0 && this.s4HoldoutTimer > 8.0 && aliveEnemies < 6) {
        this.s4HoldoutWaveTick = 0;
        this.callbacks.onSpawnSector04Wave('SAVE_MATRIX', 2);
      }
      if (this.s4HoldoutTimer <= 0 && aliveEnemies === 0) {
        this.s4HoldoutActive = false;
        this.markZoneCleared(2);
      }
      return;
    }

    // Evaluate active zone completion
    for (let i = 0; i < manifest.zones.length; i++) {
      if (!this.zoneStarted[i] || this.zoneCleared[i]) continue;
      const z = manifest.zones[i];

      // Sector 04 Zone 3 waits for choice before checking enemies
      if (this.sectorId === 4 && z.zoneIndex === 3 && !this.s4ChoiceResolved) {
        continue;
      }
      // Sector 06 Zone 3 waits for Ending Console interaction
      if (this.sectorId === 6 && z.zoneIndex === 3) {
        continue;
      }

      if (aliveEnemies === 0) {
        this.markZoneCleared(i);
      }
    }
  }

  private markZoneCleared(zoneIdx: number): void {
    if (!this.sector || this.sectorId === 0 || this.zoneCleared[zoneIdx]) return;
    const manifest = SECTOR_MANIFESTS[this.sectorId];
    const zone = manifest.zones[zoneIdx];
    if (!zone) return;

    this.zoneCleared[zoneIdx] = true;

    if (zone.bossHook?.defeatCommsId) {
      this.enqueueCommsById(zone.bossHook.defeatCommsId);
    } else if (zone.onClearCommsId) {
      this.enqueueCommsById(zone.onClearCommsId);
    }

    if (zone.gateIdToOpen && this.sector.openGate(zone.gateIdToOpen)) {
      this.callbacks.onLockdownGateOpen();
      this.callbacks.onStyleEvent(`LOCKDOWN GATE ${zone.zoneIndex} OPEN`, 250, 'cyan');
    }

    // Sector 06 Zone 2 Boss defeated -> immediately lower Ending Nexus!
    if (this.sectorId === 6 && zone.zoneIndex === 2) {
      this.startZone(2);
      return;
    }

    // Final combat zone cleared -> unlock Extraction Lift & award sector completion!
    const isFinalCombatZone = zoneIdx === manifest.zones.length - 1;
    if (isFinalCombatZone && this.sectorId !== 6) {
      for (const inter of this.sector.interactables) {
        if (inter.kind === 'extraction_lift') {
          inter.enabled = true;
        }
      }
      if (!this.sectorCompleted) {
        this.sectorCompleted = true;
        this.callbacks.onSectorCompleted(this.sectorId);
        const nextId = this.sectorId < 6 ? ((this.sectorId + 1) as SectorId) : null;
        this.sectorCompleteBanner = {
          sectorCode: manifest.code,
          sectorName: manifest.name,
          shardsAwarded: manifest.completionRewardShards,
          xpAwarded: manifest.completionRewardXp,
          coresAwarded: manifest.completionRewardCores,
          nextSectorId: nextId,
        };
        this.sectorCompleteBannerTimer = 7.5;
      }
    }
  }

  public getNearestInteractable(playerPos: { x: number; y: number; z: number }): SectorInteractable | null {
    if (!this.sector || this.elevatorActive || this.endingCinematic?.active) return null;
    let best: SectorInteractable | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.sector.interactables.length; i++) {
      const inter = this.sector.interactables[i];
      if (!inter.enabled || inter.used) continue;
      const dx = inter.position.x - playerPos.x;
      const dy = inter.position.y - (playerPos.y + 1.0);
      const dz = inter.position.z - playerPos.z;
      const dist = Math.hypot(dx, dy * 0.65, dz);
      if (dist <= inter.radius && dist < bestDist) {
        bestDist = dist;
        best = inter;
      }
    }
    return best;
  }

  public tryInteract(playerPos: { x: number; y: number; z: number }): boolean {
    const target = this.getNearestInteractable(playerPos);
    if (!target || !this.sector) return false;

    if (target.kind === 'data_core') {
      target.used = true;
      target.enabled = false;
      target.meshGroup.visible = false;
      this.callbacks.onDataCoreCollected(target.id);
      const log = DATA_LOGS_BY_ID[target.id as keyof typeof DATA_LOGS_BY_ID];
      if (log) {
        this.enqueueComms({
          id: `decrypted_${log.id}`,
          speaker: 'LOG',
          speakerName: `${log.code} // DECRYPTED`,
          channelTag: log.killSwitchFragment,
          text: `${log.title} — ${log.summary}`,
          durationSec: 6.4,
          accent: 'gold',
        });
      }
      // If player grabs LOG_06 in Sector 06 while Nexus is already lowered, materialize secret console!
      if (this.sectorId === 6 && this.endingNexusActive && hasAllDataCores(this.callbacks.getDiscoveredLogs())) {
        this.sector.setEndingNexusVisible(true, true);
        this.enqueueCommsById('s6_nexus_secret');
      }
      return true;
    }

    if (target.kind === 's2_blackbox') {
      target.used = true;
      target.enabled = false;
      this.enqueueCommsById('s2_blackbox_twist');
      this.callbacks.onStyleEvent('BLACK-BOX DECRYPTED', 350, 'gold');
      return true;
    }

    if (target.kind === 's4_save_matrix' || target.kind === 's4_drain_core') {
      const choice: Exclude<Sector04Choice, 'NONE'> =
        target.kind === 's4_save_matrix' ? 'SAVE_MATRIX' : 'DRAIN_CORE';
      this.s4ChoiceChamberActive = false;
      this.s4ChoiceResolved = true;
      for (const inter of this.sector.interactables) {
        if (inter.kind === 's4_save_matrix' || inter.kind === 's4_drain_core') {
          inter.used = true;
          inter.enabled = false;
        }
      }
      this.callbacks.onSector04ChoiceMade(choice);
      if (choice === 'SAVE_MATRIX') {
        this.choiceFlashColor = 'cyan';
        this.choiceFlashAlpha = 0.85;
        this.s4HoldoutActive = true;
        this.s4HoldoutTimer = 60.0;
        this.s4HoldoutWaveTick = 0;
        this.enqueueCommsById('s4_choice_save');
        this.callbacks.onSpawnSector04Wave('SAVE_MATRIX', 1);
      } else {
        this.choiceFlashColor = 'gold';
        this.choiceFlashAlpha = 0.95;
        this.sector.shatterMatrixPods();
        this.callbacks.onAddPlayerTrauma(0.62);
        this.enqueueCommsById('s4_choice_drain');
        this.callbacks.onSpawnSector04Wave('DRAIN_CORE', 1);
      }
      return true;
    }

    if (target.kind === 'extraction_lift') {
      target.used = true;
      target.enabled = false;
      const nextId = this.sectorId < 6 ? ((this.sectorId + 1) as SectorId) : 0;
      this.callbacks.onRequestNextSector(nextId);
      return true;
    }

    if (
      target.kind === 's6_ending_shatter' ||
      target.kind === 's6_ending_override' ||
      target.kind === 's6_ending_blackout'
    ) {
      for (const inter of this.sector.interactables) {
        if (
          inter.kind === 's6_ending_shatter' ||
          inter.kind === 's6_ending_override' ||
          inter.kind === 's6_ending_blackout'
        ) {
          inter.used = true;
          inter.enabled = false;
        }
      }
      const ending: EndingType =
        target.kind === 's6_ending_shatter'
          ? 'SHATTER'
          : target.kind === 's6_ending_override'
            ? 'OVERRIDE'
            : 'BLACKOUT';
      this.triggerEnding(ending);
      return true;
    }

    return false;
  }

  public getActiveWaypoint(): CampaignWaypoint | null {
    if (this.sectorId === 0 || !this.sector || this.elevatorActive || this.endingCinematic?.active) {
      return null;
    }
    const manifest = SECTOR_MANIFESTS[this.sectorId];

    // If Ending Nexus is active, point to Center Nexus
    if (this.endingNexusActive) {
      return {
        active: true,
        worldX: 0,
        worldY: 2.2,
        worldZ: -15.5,
        label: 'ENDING NEXUS',
        color: 'gold',
      };
    }

    // If Sector 04 Choice Chamber waiting, point to Vault Center
    if (this.s4ChoiceChamberActive && !this.s4ChoiceResolved) {
      return {
        active: true,
        worldX: 0,
        worldY: 2.4,
        worldZ: -28.5,
        label: 'NEURAL MATRIX CHOICE',
        color: 'gold',
      };
    }

    // If Extraction Lift is enabled, point straight to it!
    const lift = this.sector.interactables.find((i) => i.kind === 'extraction_lift' && i.enabled && !i.used);
    if (lift) {
      return {
        active: true,
        worldX: lift.position.x,
        worldY: lift.position.y + 1.4,
        worldZ: lift.position.z,
        label: 'EXTRACTION LIFT',
        color: 'cyan',
      };
    }

    // Otherwise point to the next unopened Lockdown Gate or active zone center
    const nextGate = this.sector.lockdownGates.find((g) => !g.open);
    if (nextGate) {
      return {
        active: true,
        worldX: (nextGate.collider.minX + nextGate.collider.maxX) * 0.5,
        worldY: 2.8,
        worldZ: (nextGate.collider.minZ + nextGate.collider.maxZ) * 0.5,
        label: `ZONE 0${Math.min(manifest.zones.length, this.currentZoneIndex)} OBJECTIVE`,
        color: 'crimson',
      };
    }

    return null;
  }

  public getEndingCinematic(): EndingCinematicState | null {
    return this.endingCinematic;
  }

  public isElevatorActive(): boolean {
    return this.elevatorActive;
  }

  public getHUDState(bossBar: CampaignHUDState['bossBar']): CampaignHUDState {
    const manifest = SECTOR_MANIFESTS[this.sectorId];
    const zoneTotal = manifest.zones.length;
    const zoneDef =
      zoneTotal > 0 ? manifest.zones[Math.max(0, Math.min(zoneTotal - 1, this.currentZoneIndex - 1))] : null;

    let objectiveTitle = zoneDef?.objectiveTitle ?? 'PROVING ATRIUM SANDBOX';
    let objectiveDetail =
      zoneDef?.objectiveDetail ?? 'Access central console [E] for 5-Wave Tactical Simulation or Contracts.';

    if (this.elevatorActive) {
      objectiveTitle = 'DROP-CAGE DESCENT // -120M';
      objectiveDetail = 'Look around [MOUSE] or inspect weapon [V]. Brace for Atrium breach.';
    } else if (this.s4HoldoutActive) {
      objectiveTitle = `PRESERVE MATRIX // HOLDOUT ${Math.ceil(this.s4HoldoutTimer)}S`;
      objectiveDetail = 'Survive Architect-0 purge wave until extraction bulkhead unlocks.';
    } else if (this.sectorCompleted && this.sectorId !== 6) {
      objectiveTitle = 'SECTOR SECURED // PROCEED TO EXTRACTION LIFT';
      objectiveDetail = 'Follow the cyan Extraction Lift waypoint at the north bulkhead.';
    } else if (this.endingNexusActive) {
      objectiveTitle = 'CORE ZERO // EXECUTE FINAL PROTOCOL';
      objectiveDetail = hasAllDataCores(this.callbacks.getDiscoveredLogs())
        ? 'Choose SHATTER (A), OVERRIDE (B), or secret BLACKOUT KILL-SWITCH (C).'
        : 'Choose SHATTER PROTOCOL (Cyan) or OVERRIDE PROTOCOL (Gold).';
    }

    const activeCommsHUD: ActiveCommsHUD | null = this.activeComms
      ? {
          id: this.activeComms.item.id,
          speaker: this.activeComms.item.speaker,
          speakerName: this.activeComms.item.speakerName,
          channelTag: this.activeComms.item.channelTag,
          text: this.activeComms.item.text,
          accent: this.activeComms.item.accent,
          progress: Math.min(1, this.activeComms.elapsed / this.activeComms.item.durationSec),
          elapsedSec: this.activeComms.elapsed,
        }
      : null;

    const elevatorDepth = this.elevatorActive
      ? Math.round(THREE.MathUtils.lerp(0, -120, Math.min(1, this.elevatorTimer / ELEVATOR_BRAKE_SEC)))
      : manifest.depthMeters;

    const elevatorStatusText = this.elevatorActive
      ? this.elevatorTimer >= 10.2
        ? 'BREACH DOORS SHATTERED // ENGAGE HOSTILES'
        : this.elevatorTimer >= ELEVATOR_BRAKE_SEC
          ? 'WARNING // EMERGENCY MAGNETIC CLAMPS ENGAGED'
          : `DESCENT VELOCITY 18.4 M/S // TARGET DEPTH -120M`
      : null;

    return {
      sectorId: this.sectorId,
      sectorCode: manifest.code,
      sectorName: manifest.name,
      depthMeters: manifest.depthMeters,
      zoneIndex: this.currentZoneIndex,
      zoneTotal,
      zoneName: zoneDef?.name ?? 'SANDBOX ATRIUM',
      objectiveTitle,
      objectiveDetail,
      elevatorActive: this.elevatorActive,
      elevatorDepthMeters: elevatorDepth,
      elevatorStatusText,
      holdoutTimerSec: this.s4HoldoutActive ? Math.ceil(this.s4HoldoutTimer) : 0,
      sector04Choice: this.callbacks.getSector04Choice(),
      choiceChamberActive: this.s4ChoiceChamberActive && !this.s4ChoiceResolved,
      endingNexusActive: this.endingNexusActive,
      blackoutConsoleUnlocked: hasAllDataCores(this.callbacks.getDiscoveredLogs()),
      bossBar,
      activeComms: activeCommsHUD,
      endingCinematic: this.endingCinematic ? { ...this.endingCinematic } : null,
      discoveredLogsCount: this.callbacks.getDiscoveredLogs().length,
      sectorCompleteBanner: this.sectorCompleteBanner,
      chronoRewindFlash: this.chronoRewindFlash,
      choiceFlashColor: this.choiceFlashColor,
      choiceFlashAlpha: this.choiceFlashAlpha,
    };
  }
}
