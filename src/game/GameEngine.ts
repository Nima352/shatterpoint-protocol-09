import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AABB,
  BenchmarkReport,
  DrillState,
  EnemyHitZone,
  GameScreenState,
  GraphicsSettings,
  HUDTelemetry,
  MusicTrackToast,
  ProfilerStats,
  StyleEvent,
  SurfaceMaterialType,
  WeaponId,
} from '../types/game';
import type { EndingType, SectorId } from '../types/campaign';
import type {
  BossHitResult,
  BossId,
  BountyContractConfig,
  BountyMutatorId,
} from '../types/boss';
import type {
  AttachmentId,
  ContractTierId,
  DerivedCombatStats,
  LevelUpBannerEvent,
  PlayerProfile,
  SaveDataV1,
  SkillNodeId,
} from '../types/progression';
import { BossManager, type BossDefeatedCallbackPayload } from './bosses/BossManager';
import type { BossContext, BossHitTag } from './bosses/BaseBoss';
import {
  applyEliteSurgeEnemyUpgrade,
  computeActiveMutatorModifiers,
  getNextEndlessBossWave,
  resolveBossIdFromHook,
  type ActiveMutatorModifiers,
} from './endgame/BountyAndEndless';
import { ProceduralTextureLibrary, type DecalKind } from '../engine/ProceduralTextures';
import { PostProcessPipeline } from '../engine/PostProcessPipeline';
import { ObjectPools } from '../engine/ObjectPools';
import { AudioEngine } from '../engine/AudioEngine';
import {
  MusicEngine,
  computeTargetMusicIntensity,
  selectMusicTheme,
} from '../engine/MusicEngine';
import { MenuDiorama, type DioramaMood } from './MenuDiorama';
import {
  InputManager,
  formatDynamicPrompt,
  mouseButtonToCode,
  type ActionId,
  type KeybindMap,
} from './InputManager';
import { PlayerController, type PlayerInputState } from './PlayerController';
import { WeaponSystem, type FiredShotInfo } from './WeaponSystem';
import { buildMonolithAtrium, type ArenaBuildResult, type TargetEntity } from './ArenaBuilder';
import { DestructionSystem } from './DestructionSystem';
import { ProjectileSystem } from './ProjectileSystem';
import { NavigationGrid } from './ai/NavigationGrid';
import { EnemyManager, type EnemyHitOutcome } from './ai/EnemyManager';
import { CombatDirector } from './CombatDirector';
import { CombatCanvasOverlay } from '../ui/CombatCanvasOverlay';
import { buildCampaignSector, type SectorBuildResult } from './campaign/SectorBuilder';
import { CampaignManager } from './campaign/CampaignManager';
import { SECTOR_MANIFESTS } from './campaign/CampaignData';
import {
  calculateBallisticDamage,
  compareStyleRank,
  computeBenchmarkReport,
  evaluateKillStyle,
  isRailPiercingShot,
} from './rules';
import {
  CONTRACT_DEFINITIONS,
  applyXpGain,
  computeDerivedCombatStats,
  fabricateWeapon,
  getAvailableSkillPoints,
  respecSkills,
  unlockOrEquipAttachment,
  unlockSkill,
  upgradeWeapon,
  xpForNextLevel,
} from './rpg/ProgressionSystem';
import {
  cloneProfile,
  createSandboxProfile,
  exportSaveJson,
  loadSaveFromStorage,
  parseAndValidateSaveJson,
  persistSaveToStorage,
  resetSaveProfile,
} from './rpg/SaveManager';

const DRILL_DURATION_SEC = 60;

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _camQuat = new THREE.Quaternion();
const _camForward = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _normalMat = new THREE.Matrix3();
const _hitNormal = new THREE.Vector3();
const _targetWorldPos = new THREE.Vector3();
const _endPoint = new THREE.Vector3();
const _benchVec = new THREE.Vector3();
const _benchDir = new THREE.Vector3(0, 0, -1);

export interface EngineArchitectureSpecs {
  gpuRenderer: string;
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  maxTextureSize: number;
  qualityPreset: string;
  resolutionScale: number;
  shadowResolution: number;
  maxShardsBudget: number;
  activeMusicTheme: string;
  activeMusicLayer: number;
  poolCapacities: {
    crystalShards: number;
    glassAndDebris: number;
    casings: number;
    tracers: number;
    decals: number;
  };
}

function probeWebGLInfo(): { gpuRenderer: string; isSoftwareGl: boolean } {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) {
      return { gpuRenderer: 'Software Fallback (No WebGL2)', isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpuRenderer = String(gl.getParameter(param) || 'WebGL2 Device');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
    return { gpuRenderer, isSoftwareGl };
  } catch {
    return { gpuRenderer: 'WebGL2 Device', isSoftwareGl: false };
  }
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget;
  private textures: ProceduralTextureLibrary;
  private postProcess: PostProcessPipeline;
  private audio: AudioEngine;
  private music: MusicEngine;
  private menuDiorama: MenuDiorama;
  private inputManager: InputManager;
  private pools: ObjectPools;
  private arena: ArenaBuildResult | null = null;
  private activeSector: SectorBuildResult | null = null;
  private currentSectorId: SectorId = 0;
  private campaign!: CampaignManager;
  private destruction: DestructionSystem;
  private projectiles: ProjectileSystem;
  private navGrid: NavigationGrid;
  private enemies: EnemyManager;
  private bosses!: BossManager;
  private director: CombatDirector;
  private combatOverlay: CombatCanvasOverlay;
  private player: PlayerController;
  private weapons: WeaponSystem;
  private raycaster = new THREE.Raycaster();
  private combinedShootables: THREE.Object3D[] = [];

  // Phase 6: Bounty Contracts, Tactical Mutators & Endless Protocol
  private activeBountyConfig: BountyContractConfig | null = null;
  private activeMutatorMods: ActiveMutatorModifiers = computeActiveMutatorModifiers([], false);
  private endlessRunScore = 0;
  private pendingInitialBossPhase: 1 | 2 | 3 | null = null;

  private isSoftwareGl: boolean;
  private gpuRenderer: string;
  private settings: GraphicsSettings;
  private saveData: SaveDataV1;
  private sandboxProfile: PlayerProfile | null = null;
  private derivedStats: DerivedCombatStats;

  private screen: GameScreenState = 'title';
  private terminalOpen = false;
  private screenBeforeTerminal: GameScreenState = 'playing';
  private pointerLocked = false;
  private wasPointerLocked = false;

  // Timing & Time-Dilation
  private running = false;
  private disposed = false;
  private frameHandle = 0;
  private lastPerfTime = 0;
  private elapsedSec = 0;
  private timeScale = 1.0;
  private chronoActive = false;
  private chronoEnergy = 100;
  private chronoBlend = 0;
  private hitstopTimer = 0;
  private impactPulse = 0;
  private adsRangeMeters: number | null = null;
  private dyingTimer = 0;
  private dyingRoll = 0;
  private aimedEnemyId: string | null = null;
  private nearMissCooldown = 0;

  // Phase 4 RPG Runtime Feedback & Skill Timers
  private levelUpBanner: LevelUpBannerEvent | null = null;
  private levelUpBannerTimer = 0;
  private levelUpFlash = 0;
  private phaseBufferCooldown = 0;
  private emergencyChronoTimer = 0;
  private bountyCoreAwardedThisRun = false;

  // Gameplay scoring & drill state
  private score = 0;
  private styleMultiplier = 1.0;
  private styleTimer = 0;
  private maxRunMultiplier = 1.0;
  private hitmarkerType: 'none' | 'body' | 'crit' | 'shatter' | 'blocked' = 'none';
  private hitmarkerTimer = 0;
  private styleFeed: StyleEvent[] = [];
  private styleEventId = 1;
  private drill: DrillState;

  // Phase 7: Input, Adaptive Music, Benchmark & WebGL Context Recovery
  private keybindCaptureActive = false;
  private webglContextLost = false;
  private musicTrackToast: MusicTrackToast | null = null;
  private musicSyncAccum = 0;

  private benchmarkActive = false;
  private benchmarkElapsed = 0;
  private benchmarkDuration = 10;
  private benchmarkFrameTimesMs: number[] = [];
  private benchmarkPeakDrawCalls = 0;
  private benchmarkPeakTriangles = 0;
  private benchmarkStageFlags = { glass: false, cryo: false, chronoOn: false, chronoOff: false };
  private benchmarkReturnScreen: GameScreenState = 'title';
  private lastBenchmarkReport: BenchmarkReport | null = null;

  // Subscribers & telemetry throttling
  private onHudUpdate: (hud: HUDTelemetry) => void;
  private onProfilerUpdate: (stats: ProfilerStats) => void;
  private onScreenChange: (screen: GameScreenState) => void;
  private onProfileChange?: (profile: PlayerProfile, save: SaveDataV1, derived: DerivedCombatStats) => void;
  private onTerminalToggle?: (open: boolean) => void;
  private onOpenContractSelector?: () => void;
  private onWebGLContextChange?: (lost: boolean) => void;
  private onKeybindsChange?: (keybinds: KeybindMap) => void;
  private onDioramaMoodChange?: (mood: DioramaMood) => void;
  private hudSyncAccum = 0;
  private profilerSyncAccum = 0;
  private fpsHistory: number[] = [];
  private smoothedFps = 60;
  private lastPoolCounts = {
    activeShards: 0,
    activeDebrisAndGlass: 0,
    activeCasings: 0,
    activeTracers: 0,
    activeDecals: 0,
  };

  private targetLookup = new Map<string, TargetEntity>();

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (hud: HUDTelemetry) => void;
      onProfilerUpdate: (stats: ProfilerStats) => void;
      onScreenChange: (screen: GameScreenState) => void;
      onProfileChange?: (profile: PlayerProfile, save: SaveDataV1, derived: DerivedCombatStats) => void;
      onTerminalToggle?: (open: boolean) => void;
      onOpenContractSelector?: () => void;
      onWebGLContextChange?: (lost: boolean) => void;
      onKeybindsChange?: (keybinds: KeybindMap) => void;
      onDioramaMoodChange?: (mood: DioramaMood) => void;
    }
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onProfilerUpdate = callbacks.onProfilerUpdate;
    this.onScreenChange = callbacks.onScreenChange;
    this.onProfileChange = callbacks.onProfileChange;
    this.onTerminalToggle = callbacks.onTerminalToggle;
    this.onOpenContractSelector = callbacks.onOpenContractSelector;
    this.onWebGLContextChange = callbacks.onWebGLContextChange;
    this.onKeybindsChange = callbacks.onKeybindsChange;
    this.onDioramaMoodChange = callbacks.onDioramaMoodChange;

    this.saveData = loadSaveFromStorage();
    this.settings = { ...this.saveData.settings };
    if (this.saveData.sandboxOverride) {
      this.sandboxProfile = createSandboxProfile(this.saveData.profile.telemetry);
    }
    this.derivedStats = computeDerivedCombatStats(
      this.getActiveProfile(),
      this.saveData.sector04Choice
    );
    this.chronoEnergy = this.derivedStats.maxChronoEnergy;

    const glInfo = probeWebGLInfo();
    this.isSoftwareGl = glInfo.isSoftwareGl;
    this.gpuRenderer = glInfo.gpuRenderer;

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.settings.dprCap)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'shatterpoint-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090b11);
    this.scene.fog = new THREE.FogExp2(0x0b0e16, 0.0145);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, width / height, 0.05, 160);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = new ProceduralTextureLibrary(maxAniso);
    this.inputManager = new InputManager(this.saveData.keybinds);
    this.inputManager.setToggleModes(this.settings.adsMode, this.settings.crouchMode);

    this.audio = new AudioEngine();
    this.audio.applySettings(this.settings);
    this.music = new MusicEngine();
    this.music.setVolume(this.settings.musicVolume);
    this.music.setEnabled(this.settings.adaptiveMusicEnabled);
    this.music.setOnTrackChange((toast) => {
      this.musicTrackToast = {
        themeId: toast.themeId,
        title: toast.title,
        subtitle: toast.subtitle,
        shownAtMs: performance.now(),
      };
      this.pushHudTelemetry();
    });
    this.audio.setOnContextReady((ctx, master) => {
      this.music.initWithContext(ctx, master);
      this.music.setVolume(this.settings.musicVolume);
      this.music.setEnabled(this.settings.adaptiveMusicEnabled);
      this.music.setMuted(this.audio.isMuted());
      this.syncAdaptiveMusic(true);
    });

    this.menuDiorama = new MenuDiorama(this.textures, this.envRT.texture);
    this.menuDiorama.setMoodForUnlockedSectors(
      this.saveData.unlockedSectors,
      this.saveData.sandboxOverride
    );

    this.pools = new ObjectPools(this.scene, this.textures, this.audio);
    this.arena = buildMonolithAtrium(this.scene, this.textures, this.isSoftwareGl);
    for (const t of this.arena.targets) {
      this.targetLookup.set(t.data.id, t);
    }

    // Phase 2: Interactive Environmental Destruction & Physical Projectiles / Beams
    this.destruction = new DestructionSystem(
      this.scene,
      this.textures,
      this.audio,
      this.pools,
      this.arena.colliders,
      this.arena.shootableMeshes,
      this.isSoftwareGl
    );
    this.projectiles = new ProjectileSystem(this.scene, this.audio, this.pools);

    // Phase 3: Destruction-Aware Navigation Grid, Combat Director, 6-Archetype Enemy Manager & Zero-GC Canvas Overlay
    this.navGrid = new NavigationGrid(this.arena.colliders);
    this.destruction.setCallbacks({
      onGlassShattered: (id, box) => {
        this.navGrid.markGlassShattered(id, box);
        this.recordStructureDestroyed();
      },
      onConcreteShattered: (id) => {
        this.navGrid.invalidateConcreteCover(id);
        this.recordStructureDestroyed();
      },
      onAllReset: () => {
        this.navGrid.rebuild(this.getActiveColliders(), this.activeSector?.navConfig);
      },
    });

    this.combatOverlay = new CombatCanvasOverlay(container);

    this.director = new CombatDirector(
      {
        onSpawnWave: (wave, enemyLevel) => {
          const pPos = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale).position;
          const adjustedWave = this.activeMutatorMods.eliteUpgradeActive
            ? {
                ...wave,
                entries: wave.entries.map((entry, idx) => ({
                  ...entry,
                  type: applyEliteSurgeEnemyUpgrade(entry.type, idx),
                })),
              }
            : wave;
          return this.enemies.spawnWave(adjustedWave, pPos, enemyLevel, this.getActiveProfile().level);
        },
        onSpawnEndlessBossMilestone: (spec, enemyLevel) => {
          this.bosses.updateContext(this.buildBossContext());
          const bossPositions =
            spec.bossIds.length === 1
              ? [{ x: 0, y: 0, z: -13.5 }]
              : [
                  { x: -7.5, y: 0, z: -13.5 },
                  { x: 7.5, y: 0, z: -13.5 },
                ];
          spec.bossIds.forEach((bossId, idx) => {
            this.bosses.spawnBoss({
              bossId,
              level: enemyLevel,
              spawnPos: bossPositions[idx % bossPositions.length],
              overclocked: spec.overclocked,
            });
          });
          spec.escortTypes.forEach((escortType, idx) => {
            const angle = (idx / Math.max(1, spec.escortTypes.length)) * Math.PI * 2;
            const upgraded = this.activeMutatorMods.eliteUpgradeActive
              ? applyEliteSurgeEnemyUpgrade(escortType, idx)
              : escortType;
            this.enemies.spawnBossEscort(
              upgraded,
              {
                x: Math.cos(angle) * 14,
                y: upgraded === 'wasp_drone' ? 4.8 : 0,
                z: -10 + Math.sin(angle) * 6,
              },
              enemyLevel,
              this.getActiveProfile().level
            );
          });
        },
        onBetweenWaveBreather: (clearedWaveNumber, contractId) => {
          // Replenish Cryo Tanks & ammo via holographic scan pulse while keeping battle scars!
          this.destruction.respawnCryoTanksOnly();
          this.weapons.refillAllAmmo();
          if (this.arena) {
            this.projectiles.spawnResetScanPulse(this.arena.consolePosition);
          }
          this.audio.playConsoleBeep();

          // Phase 4 & 6 Wave Clear Rewards: Shards + XP + Rare Prism Core drops!
          const contract = CONTRACT_DEFINITIONS[contractId];
          const totalMult = contract.shardMultiplier * this.activeMutatorMods.rewardMultiplier;
          const waveShardBonus = Math.round((80 + clearedWaveNumber * 45) * totalMult);
          const waveXpBonus = Math.round((200 + clearedWaveNumber * 75) * Math.max(1, totalMult * 0.85));
          this.grantShards(waveShardBonus);
          this.grantXp(waveXpBonus);

          // Drop guaranteed Prism Cores on every 3rd wave OR Endless Boss Milestones OR Bounty Tiers!
          let coreDropCount = clearedWaveNumber % 3 === 0 ? 1 : 0;
          if (this.director.endlessModeActive && clearedWaveNumber % 5 === 0) {
            coreDropCount += 1;
          }
          if (!this.bountyCoreAwardedThisRun && contract.guaranteedPrismCores > 0) {
            this.bountyCoreAwardedThisRun = true;
            coreDropCount += contract.guaranteedPrismCores;
          }
          if (coreDropCount > 0) {
            this.pools.spawnPrismCorePickup(new THREE.Vector3(0, 1.8, -4.5), coreDropCount);
            this.pushStyleEvent(`PRISM CORE CACHE +${coreDropCount}`, 300 * coreDropCount, 'cyan');
          }
          const prof = this.getActiveProfile();
          if (clearedWaveNumber > prof.telemetry.highestWaveCleared) {
            prof.telemetry.highestWaveCleared = clearedWaveNumber;
          }
          if (this.director.endlessModeActive) {
            this.recordEndlessProgress(clearedWaveNumber, this.endlessRunScore + waveShardBonus);
          }
          this.persistActiveSave();
        },
        onWaveHorn: (isBoss) => this.audio.playWaveHorn(isBoss),
        onPlayerDamagedAudio: (shieldBroken) => {
          this.audio.playPlayerDamage(shieldBroken);
          this.player.addTrauma(shieldBroken ? 0.55 : 0.28);
          this.impactPulse = Math.min(1.0, this.impactPulse + (shieldBroken ? 0.5 : 0.25));
        },
        onShieldBroken: () => {
          // C5: Phase Buffer — automatically triggers 1.2s emergency Chrono-Focus when Shield shatters!
          if (this.derivedStats.phaseBufferActive && this.phaseBufferCooldown <= 0) {
            this.phaseBufferCooldown = 18.0;
            this.emergencyChronoTimer = 1.2;
            if (!this.chronoActive) {
              this.chronoActive = true;
              this.audio.playChronoTransition(true);
            }
            this.pushStyleEvent('PHASE BUFFER // REFLEX', 220, 'cyan');
          }
        },
        onShieldRechargeAudio: () => this.audio.playShieldRecharge(),
        onLowHealthHeartbeat: () => this.audio.playLowHealthHeartbeat(),
        onPlayerDied: (summary) => {
          this.dyingTimer = 1.25;
          this.dyingRoll = 0;
          this.chronoActive = false;
          this.emergencyChronoTimer = 0;
          this.clearHeldInputs();
          this.audio.setChronoFactor(0.9);
          this.audio.setRailChargeTone(0);
          this.impactPulse = 1.0;
          const prof = this.getActiveProfile();
          prof.telemetry.highestWaveCleared = Math.max(prof.telemetry.highestWaveCleared, summary.waveReached);
          if (compareStyleRank(summary.peakStyleRank, prof.telemetry.peakStyleRank) > 0) {
            prof.telemetry.peakStyleRank = summary.peakStyleRank;
          }
          this.persistActiveSave();
        },
        onPushStyleFeed: (ev) => this.pushStyleEvent(ev.label, ev.points, ev.color),
      },
      this.getActiveProfile().xp,
      this.getActiveProfile().telemetry.highestWaveCleared
    );

    this.director.onEnemyKilledHook((ev) => {
      this.grantShards(ev.shardReward);
      this.grantXp(ev.xpReward);
      const prof = this.getActiveProfile();
      prof.telemetry.totalEnemiesShattered += 1;
      prof.telemetry.killsByWeapon[ev.weaponId] = (prof.telemetry.killsByWeapon[ev.weaponId] ?? 0) + 1;
      if (compareStyleRank(this.director.styleRank, prof.telemetry.peakStyleRank) > 0) {
        prof.telemetry.peakStyleRank = this.director.styleRank;
      }
      this.persistActiveSave();
    });

    this.enemies = new EnemyManager(
      this.scene,
      this.textures,
      this.audio,
      this.pools,
      this.projectiles,
      this.navGrid,
      this.arena.colliders,
      this.isSoftwareGl,
      {
        onPlayerDamaged: (damage, attackerPos) => {
          if (this.screen !== 'playing' || this.dyingTimer > 0) return;
          this.director.applyDamageToPlayer(
            Math.round(damage * this.activeMutatorMods.enemyDamageMult),
            attackerPos
          );
        },
        onNearMissDodge: () => {
          if (this.nearMissCooldown > 0) return;
          this.nearMissCooldown = 1.6;
          this.director.addStyleAction('NEAR-MISS DODGE', 85, 'cyan');
        },
        onEnemyKilled: (enemy, weaponId, killTags, wasCrit, wasCryo) => {
          const pState = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale);
          const reward = this.director.registerEnemyKill({
            enemyId: enemy.id,
            enemyType: enemy.type,
            baseXp: enemy.config.xpReward,
            baseShards: enemy.config.shardReward,
            baseStylePoints: enemy.config.baseStylePoints,
            weaponId,
            movementMode: pState.mode,
            chronoActive: this.chronoActive,
            wasCrit,
            wasCryo,
            extraTags: killTags,
            worldPos: { x: enemy.position.x, y: enemy.position.y + 1.1, z: enemy.position.z },
          });

          // Track crits in Operative Dossier telemetry
          if (wasCrit) {
            this.getActiveProfile().telemetry.totalCrits += 1;
            // B4: Resonance Refund — Crit kills return rounds directly to chamber!
            const refunded = this.weapons.refundCritKillAmmo();
            if (refunded > 0) {
              this.pushStyleEvent(`RESONANCE REFUND +${refunded}`, 75, 'gold');
            }
          }

          // K5: Siphon Momentum — Slide / Wall-Run / Airborne kills grant Shield + 3s +18% move boost!
          if (
            this.derivedStats.siphonMomentumShield > 0 &&
            (pState.mode === 'slide' || pState.mode === 'wallrun' || pState.mode === 'air')
          ) {
            this.director.addShield(this.derivedStats.siphonMomentumShield);
            this.player.triggerMomentumBoost(3.0);
          }

          // C4: Chrono Harvest — Kills in Chrono-Focus refund Chrono energy!
          if (this.chronoActive) {
            const refund = wasCrit
              ? this.derivedStats.chronoHeadshotEnergyRefund
              : this.derivedStats.chronoKillEnergyRefund;
            if (refund > 0) {
              this.chronoEnergy = Math.min(
                this.derivedStats.maxChronoEnergy,
                this.chronoEnergy + refund
              );
            }
          }

          // Phase 6 Mutator: CHRONO_STORM — kills refund +40 Chrono & grant +25% move speed burst!
          if (this.activeMutatorMods.chronoKillEnergyBonus > 0) {
            this.chronoEnergy = Math.min(
              this.derivedStats.maxChronoEnergy,
              this.chronoEnergy + this.activeMutatorMods.chronoKillEnergyBonus
            );
            this.player.triggerMutatorSpeedBoost(
              this.activeMutatorMods.chronoKillSpeedBoostMult,
              this.activeMutatorMods.chronoKillSpeedDurationSec
            );
          }

          // Phase 6 Mutator: SHATTER_FRENZY — enemies explode violently in a 4.4m crystal detonation!
          if (this.activeMutatorMods.shatterFrenzyActive) {
            const deathPos = new THREE.Vector3(enemy.position.x, enemy.position.y + 1.0, enemy.position.z);
            this.pools.spawnCrystalShatter(deathPos, new THREE.Vector3(0, 1, 0), 22, 0xff1e42, 0xffb800, 1.15);
            this.projectiles.spawnShockwave(deathPos, 4.4, 0xff1e42, 0xffb800, 0.36);
            this.destruction.applyBlastDamage(deathPos, 4.4, 70, this.handleCryoNova);
            const frenzyBossHits = this.bosses.applyRadialHit({
              center: deathPos,
              radius: 4.4,
              damage: Math.round(65 * this.activeMutatorMods.playerDamageMult),
              weaponId: 'airburst',
            });
            for (const bh of frenzyBossHits) this.recordBossHitFeedback(bh);
            const pDist = Math.hypot(pState.position.x - deathPos.x, pState.position.z - deathPos.z);
            if (pDist < 4.4 && this.screen === 'playing' && this.dyingTimer <= 0) {
              this.director.applyDamageToPlayer(
                Math.round(24 * this.activeMutatorMods.enemyDamageMult),
                deathPos
              );
            }
          }

          this.score += reward.styleAwarded;
          if (this.director.endlessModeActive) {
            this.endlessRunScore += reward.styleAwarded;
            this.recordEndlessProgress(this.director.waveNumber, this.endlessRunScore);
          }
          this.styleMultiplier = Math.min(8, Number((this.styleMultiplier + 0.5).toFixed(1)));
          this.styleTimer = 1.0;
          this.hitstopTimer = Math.max(this.hitstopTimer, weaponId === 'rail_lance' ? 0.05 : 0.035);
          this.impactPulse = Math.min(1.0, this.impactPulse + (wasCrit ? 0.45 : 0.28));
          this.player.addTrauma(wasCrit ? 0.35 : 0.22);
        },
        onSpecialEvent: (label, points, color) => {
          this.score += points;
          this.director.addStyleAction(label, points, color);
        },
        onShrapnelBurst: (center, radius) => {
          this.destruction.applyBlastDamage(center, radius, 65, this.handleCryoNova);
        },
      }
    );

    this.player = new PlayerController(this.audio, 0, 0.02, 22.0, 0);
    this.player.setSlideSparkCallback((x, y, z) => {
      _rayOrigin.set(x, y, z);
      _hitNormal.set(0, 1, 0);
      this.pools.spawnImpactSparks(_rayOrigin, _hitNormal, 2);
    });
    this.player.setSkillCallbacks({
      onSlideStarted: () => {
        // K2: Tactical Slide-Load
        if (this.weapons.applySlideReload()) {
          this.audio.playSlideReloadZip();
        }
      },
      onAirDash: () => {
        this.impactPulse = Math.min(0.65, this.impactPulse + 0.2);
      },
      onKineticSlamImpact: (pos, fallHeight) => {
        // K6: Kinetic Slam shockwave!
        const slamOrigin = new THREE.Vector3(pos.x, pos.y + 0.35, pos.z);
        this.projectiles.spawnShockwave(slamOrigin, 7.0, 0x00f0ff, 0xffb800, 0.42);
        this.pools.applyRadialImpulse(slamOrigin, 8.5, 14.5);
        this.pools.spawnImpactSparks(slamOrigin, new THREE.Vector3(0, 1, 0), 26);
        this.impactPulse = Math.min(1.0, this.impactPulse + 0.55);
        this.destruction.applyBlastDamage(slamOrigin, 7.0, 120, this.handleCryoNova);
        const slamHits = this.enemies.applyKineticSlam(slamOrigin, 7.0, fallHeight, this.elapsedSec);
        for (const o of slamHits) {
          this.combatOverlay.spawnDamageNumber(o.worldPos, o.popupText, 'cyan', false);
        }
        const slamBossHits = this.bosses.applyRadialHit({
          center: slamOrigin,
          radius: 7.0,
          damage: Math.round((130 + fallHeight * 12) * this.activeMutatorMods.playerDamageMult),
          weaponId: 'kinetic_slam',
        });
        for (const bh of slamBossHits) {
          this.recordBossHitFeedback(bh);
        }
        const totalSlam = slamHits.length + slamBossHits.length;
        if (totalSlam > 0) {
          this.director.addStyleAction(`KINETIC SLAM x${totalSlam}`, 200 * totalSlam, 'cyan');
        }
      },
    });

    this.weapons = new WeaponSystem(this.camera, this.textures, this.audio);

    this.campaign = new CampaignManager({
      onPlayCommsAudio: (speaker) => this.audio.playRadioCommsCue(speaker),
      onElevatorBrake: () => this.audio.playElevatorBrakeShriek(),
      onElevatorGlassShatter: () => {
        this.destruction.shatterGlassById(
          's1_elevator_front_glass',
          new THREE.Vector3(0, 0.25, -1)
        );
      },
      onLockdownGateOpen: () => this.audio.playLockdownDeactivate(),
      onJumpPadLaunch: (vx, vy, vz) => {
        this.player.applyJumpPadImpulse(vx, vy, vz);
        this.audio.playJumpPadLaunch();
        this.impactPulse = Math.min(0.6, this.impactPulse + 0.18);
      },
      onDataCoreCollected: (logId) => {
        if (!this.saveData.discoveredLogs.includes(logId)) {
          this.saveData.discoveredLogs = [...this.saveData.discoveredLogs, logId];
          this.grantShards(250);
          this.grantXp(400);
          this.persistActiveSave();
          this.notifyProfileSubscribers();
        }
        this.audio.playDataCoreDecrypt();
        this.pushStyleEvent(`DATA CORE ${logId} DECRYPTED`, 350, 'gold');
      },
      onSector04ChoiceMade: (choice) => {
        this.saveData.sector04Choice = choice;
        if (choice === 'DRAIN_CORE') {
          this.grantShards(1800);
          this.grantPrismCores(3);
          this.pushStyleEvent('NEURAL OVERLOAD // +15% DMG', 600, 'gold');
        } else {
          this.pushStyleEvent('MATRIX PRESERVED // 60S HOLDOUT', 400, 'cyan');
        }
        this.syncProgressionToSystems();
        this.persistActiveSave();
        this.notifyProfileSubscribers();
      },
      onSectorCompleted: (sectorId) => {
        const m = SECTOR_MANIFESTS[sectorId];
        if (!this.saveData.completedSectors.includes(sectorId)) {
          this.saveData.completedSectors = [...this.saveData.completedSectors, sectorId];
        }
        const nextId = sectorId < 6 ? ((sectorId + 1) as SectorId) : 6;
        if (!this.saveData.unlockedSectors.includes(nextId)) {
          this.saveData.unlockedSectors = [...this.saveData.unlockedSectors, nextId];
        }
        const bountyActive = Boolean(this.activeBountyConfig?.enabled);
        const rewardMult = bountyActive ? this.activeMutatorMods.rewardMultiplier : 1.0;
        const shardGrant = Math.round(m.completionRewardShards * rewardMult);
        const xpGrant = Math.round(m.completionRewardXp * Math.max(1, rewardMult * 0.9));
        const bonusCores = bountyActive ? 1 : 0;

        this.grantShards(shardGrant);
        this.grantXp(xpGrant);
        if (m.completionRewardCores + bonusCores > 0) {
          this.grantPrismCores(m.completionRewardCores + bonusCores);
        }
        if (bountyActive) {
          this.saveData.bountiesCompleted += 1;
          this.getActiveProfile().telemetry.bountiesCompleted += 1;
          this.pushStyleEvent(
            `BOUNTY CONTRACT CLEARED // ${rewardMult.toFixed(2)}X +1 CORE`,
            1000,
            'gold'
          );
        }
        this.audio.playLevelUpChord();
        this.persistActiveSave();
        this.notifyProfileSubscribers();
      },
      onRequestNextSector: (nextId) => {
        this.loadSector(nextId, { autoPlay: true });
      },
      onVoidChronoRewind: () => {
        const safe = this.player.getLastSafePosition();
        this.player.setPosition(safe.x, safe.y + 0.25, safe.z);
        this.director.shield = Math.max(0, this.director.shield - 20);
        this.audio.playChronoRewind();
        this.impactPulse = Math.min(0.85, this.impactPulse + 0.35);
        this.pushStyleEvent('CHRONO-REWIND // -20 SHIELD', 0, 'cyan');
      },
      onEndingTriggered: (ending) => {
        if (!this.saveData.unlockedEndings.includes(ending)) {
          this.saveData.unlockedEndings = [...this.saveData.unlockedEndings, ending];
        }
        if (!this.saveData.completedSectors.includes(6)) {
          this.saveData.completedSectors = [...this.saveData.completedSectors, 6];
        }
        if (ending === 'OVERRIDE') {
          this.saveData.goldenVisorUnlocked = true;
          this.saveData.goldenVisorEnabled = true;
        }
        this.clearHeldInputs();
        this.chronoActive = false;
        this.audio.setChronoFactor(0);
        this.audio.setRailChargeTone(0);
        this.audio.playEndingChord(ending);
        this.exitPointerLock();
        this.persistActiveSave();
        this.notifyProfileSubscribers();
        this.pushHudTelemetry();
      },
      onSpawnZoneEnemies: (zoneIdx) => {
        const manifest = SECTOR_MANIFESTS[this.currentSectorId];
        const zone = manifest.zones[zoneIdx];
        if (!zone || !this.activeSector) return;
        const baseLv = manifest.recommendedLevelMin + this.activeMutatorMods.enemyLevelBonus;
        const adjustedSpawns = this.activeMutatorMods.eliteUpgradeActive
          ? zone.spawns.map((s, idx) => ({
              ...s,
              type: applyEliteSurgeEnemyUpgrade(s.type, idx),
            }))
          : zone.spawns;
        this.enemies.spawnCampaignZone({
          spawns: adjustedSpawns,
          bossHook: zone.bossHook,
          zoneBounds: zone.bounds,
          baseEnemyLevel: baseLv,
          playerLevel: this.getActiveProfile().level,
          elevatedSpawns: this.activeSector.elevatedSpawns,
        });
        if (zone.bossHook) {
          this.bosses.updateContext(this.buildBossContext());
          const bossId = resolveBossIdFromHook(zone.bossHook.id);
          const initialPhase = this.pendingInitialBossPhase ?? undefined;
          this.pendingInitialBossPhase = null;
          const sp = zone.bossHook.spawnPos;
          this.bosses.spawnBoss({
            bossId,
            level: baseLv + zone.bossHook.levelOffset,
            spawnPos: { x: sp[0], y: sp[1], z: sp[2] },
            overclocked: Boolean(
              this.activeBountyConfig?.enabled && this.activeMutatorMods.eliteUpgradeActive
            ),
            initialPhase,
          });
          this.audio.playWaveHorn(true);
        }
      },
      onSpawnSector04Wave: (choice, waveIdx) => {
        if (!this.activeSector) return;
        const baseLv = SECTOR_MANIFESTS[4].recommendedLevelMin + 1 + this.activeMutatorMods.enemyLevelBonus;
        const spawns =
          choice === 'SAVE_MATRIX'
            ? waveIdx === 1
              ? [
                  { type: 'striker_01' as const, count: 3 },
                  { type: 'stalker_x' as const, count: 2 },
                  { type: 'wasp_drone' as const, count: 2 },
                ]
              : [
                  { type: 'aegis_v' as const, count: 1 },
                  { type: 'striker_01' as const, count: 2 },
                  { type: 'stalker_x' as const, count: 2 },
                ]
            : [
                { type: 'aegis_v' as const, count: 2 },
                { type: 'stalker_x' as const, count: 3 },
                { type: 'specter_9' as const, count: 2, elevated: true },
              ];
        this.enemies.spawnCampaignZone({
          spawns,
          zoneBounds: { minX: -14, maxX: 14, minZ: -38, maxZ: -20 },
          baseEnemyLevel: baseLv,
          playerLevel: this.getActiveProfile().level,
          elevatedSpawns: this.activeSector.elevatedSpawns,
        });
      },
      onAddPlayerTrauma: (amount) => this.player.addTrauma(amount),
      onSetMovementLocked: (locked) => this.player.setMovementLocked(locked),
      onStyleEvent: (label, points, color) => this.pushStyleEvent(label, points, color),
      getAliveEnemyCount: () => this.enemies.getAliveCount() + this.bosses.getAliveCount(),
      getDiscoveredLogs: () => this.saveData.discoveredLogs,
      getSector04Choice: () => this.saveData.sector04Choice,
    });

    this.bosses = new BossManager(this.buildBossContext(), (payload) =>
      this.handleBossDefeated(payload)
    );

    this.syncProgressionToSystems();

    this.postProcess = new PostProcessPipeline(
      this.renderer,
      this.scene,
      this.camera,
      width,
      height,
      this.isSoftwareGl
    );

    this.drill = {
      active: false,
      timeRemaining: DRILL_DURATION_SEC,
      duration: DRILL_DURATION_SEC,
      targetsDestroyed: 0,
      shotsFired: 0,
      shotsHit: 0,
      headshots: 0,
      score: 0,
      bestScore: this.getActiveProfile().telemetry.bestDrillScore,
      completedSnapshot: null,
    };

    this.applyGraphicsSettings(this.settings, false);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.setScreenState('title');
    this.notifyProfileSubscribers();
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastPerfTime = performance.now();
    this.tick();
  }

  public getSettings(): GraphicsSettings {
    return { ...this.settings };
  }

  private getActiveColliders(): AABB[] {
    if (this.activeSector) return this.activeSector.colliders;
    if (this.arena) return this.arena.colliders;
    return [];
  }

  private getActiveShootables(): THREE.Object3D[] {
    if (this.activeSector) return this.activeSector.shootableMeshes;
    if (this.arena) return this.arena.shootableMeshes;
    return [];
  }

  private getActiveKeyLight(): THREE.DirectionalLight | null {
    if (this.activeSector) return this.activeSector.keyLight;
    if (this.arena) return this.arena.keyLight;
    return null;
  }

  private getActiveTargets(): TargetEntity[] {
    return this.arena ? this.arena.targets : [];
  }

  public getCurrentSectorId(): SectorId {
    return this.currentSectorId;
  }

  private buildBossContext(): BossContext {
    const arenaBounds = this.activeSector
      ? this.activeSector.sectorBounds
      : { minX: -26, maxX: 26, minZ: -26, maxZ: 26 };
    const jumpPads = (this.activeSector?.jumpPads ?? []).map((jp) => ({
      x: jp.position[0],
      y: jp.position[1],
      z: jp.position[2],
      launchY: jp.launchVelocity[1],
    }));

    return {
      scene: this.scene,
      textures: this.textures,
      arenaBounds,
      jumpPads,
      getColliders: () => this.getActiveColliders(),
      getPlayerPosition: () => {
        const p = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale).position;
        return new THREE.Vector3(p.x, p.y, p.z);
      },
      getPlayerVelocity: () => {
        const v = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale).velocity;
        return new THREE.Vector3(v.x, v.y, v.z);
      },
      isPlayerChronoActive: () => this.chronoActive,
      getEnemyDamageMultiplier: () => this.activeMutatorMods.enemyDamageMult,
      damagePlayer: (damage, sourcePos) => {
        if (this.screen !== 'playing' || this.dyingTimer > 0) return;
        this.director.applyDamageToPlayer(damage, sourcePos);
      },
      applyPlayerKnockback: (vx, vy, vz) => {
        this.player.applyJumpPadImpulse(vx, vy, vz);
      },
      spawnEnemyBolt: (params) => {
        this.enemies.spawnBossProjectile(
          params.origin,
          params.direction,
          params.speed,
          params.damage,
          params.colorHex
        );
      },
      spawnCrystalBurst: (pos, count, colorHex, scale = 1.0) => {
        this.pools.spawnCrystalShatter(
          pos,
          new THREE.Vector3(0, 1, 0),
          count,
          colorHex,
          0xffffff,
          scale
        );
      },
      spawnShockwaveVfx: (pos, colorHex, radius = 8.0) => {
        this.projectiles.spawnShockwave(pos, radius, colorHex, 0xffffff, 0.46);
      },
      spawnBeamTracer: (from, to, colorHex) => {
        this.pools.spawnTracer(from, to, colorHex);
      },
      damageDestructiblesAlongRay: (origin, dir, maxDist, damage) => {
        const dRay = new THREE.Raycaster(origin, dir.clone().normalize(), 0.2, maxDist);
        const hits = dRay.intersectObjects(this.getActiveShootables(), false);
        for (let i = 0; i < hits.length; i++) {
          const h = hits[i];
          if (!h.object.visible) continue;
          const ud = h.object.userData as {
            destructibleType?: 'glass' | 'concrete' | 'cryo';
            destructibleId?: string;
          };
          if (ud.destructibleType && ud.destructibleId) {
            this.destruction.handleBallisticHit(
              ud.destructibleType,
              ud.destructibleId,
              damage,
              h.point,
              dir,
              true,
              this.handleCryoNova
            );
          }
        }
      },
      spawnEscortEnemy: (type, pos, level) => {
        this.enemies.spawnBossEscort(type, pos, level, this.getActiveProfile().level);
      },
      enqueueCommsById: (commsId) => this.campaign.enqueueCommsById(commsId),
      addCameraTrauma: (amount) => {
        this.player.addTrauma(amount);
        this.impactPulse = Math.min(1.0, this.impactPulse + amount * 0.65);
      },
      triggerHitStop: (durationSec) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, durationSec);
      },
      pushStyleEvent: (label, points, color) => {
        this.score += points;
        if (this.director.endlessModeActive) {
          this.endlessRunScore += points;
        }
        this.director.addStyleAction(label, points, color);
      },
      setCoreArenaMorphPhase: (phase) => {
        this.activeSector?.setCoreArenaMorphPhase(phase);
        this.player.setGravityMultiplier(phase >= 2 ? 0.82 : 1.0);
        if (this.activeSector) {
          this.navGrid.rebuild(this.activeSector.colliders, this.activeSector.navConfig);
        }
      },
      playAudio: (cue, pos) => this.audio.playBossCue(cue, pos),
    };
  }

  private handleBossDefeated(payload: BossDefeatedCallbackPayload): void {
    const mult = this.activeMutatorMods.rewardMultiplier;
    const xpAward = Math.round(payload.xpReward * Math.max(1, mult * 0.9));
    const shardAward = Math.round(payload.shardReward * mult);
    this.grantXp(xpAward);
    this.grantShards(shardAward);
    this.grantPrismCores(payload.prismCoreReward);

    this.score += 1500;
    const prof = this.getActiveProfile();
    prof.telemetry.bossesDefeated += 1;
    prof.telemetry.totalEnemiesShattered += 1;
    if (!this.saveData.defeatedBossIds.includes(payload.bossId)) {
      this.saveData.defeatedBossIds = [...this.saveData.defeatedBossIds, payload.bossId];
    }

    if (this.director.endlessModeActive) {
      this.endlessRunScore += 2500;
      this.recordEndlessProgress(this.director.waveNumber, this.endlessRunScore);
    }

    this.director.addStyleAction(
      `APEX SHATTERED // ${payload.codeName} +${payload.prismCoreReward} CORE`,
      1500,
      'gold'
    );
    this.audio.playLevelUpChord();
    this.persistActiveSave();
    this.notifyProfileSubscribers();
    this.pushHudTelemetry();
  }

  private recordBossHitFeedback(res: BossHitResult): void {
    this.director.recordShot(!res.wasBlocked);
    const popupText = res.wasBlocked
      ? 'SHIELDED'
      : res.triggeredStaggerBreak
        ? `STAGGER! ${res.damageDealt}`
        : res.armorPlateDestroyed
          ? `PLATE BREAK ${res.damageDealt}`
          : res.anchorDestroyed
            ? `ANCHOR BREAK ${res.damageDealt}`
            : res.wasCrit
              ? `${res.damageDealt}!`
              : `${res.damageDealt}`;
    const popupColor: 'white' | 'gold' | 'cyan' | 'crimson' = res.wasBlocked
      ? 'cyan'
      : res.wasCrit || res.triggeredStaggerBreak || res.armorPlateDestroyed || res.anchorDestroyed
        ? 'gold'
        : 'white';

    this.combatOverlay.spawnDamageNumber(
      new THREE.Vector3(res.hitPoint.x, res.hitPoint.y, res.hitPoint.z),
      popupText,
      popupColor,
      res.wasCrit || res.armorPlateDestroyed || res.triggeredStaggerBreak
    );
    if (res.wasBlocked) {
      this.hitmarkerType = 'blocked';
      this.hitmarkerTimer = 0.16;
    } else if (res.killed || res.armorPlateDestroyed || res.triggeredStaggerBreak || res.anchorDestroyed) {
      this.hitmarkerType = 'shatter';
      this.hitmarkerTimer = 0.25;
      this.audio.playHitConfirm(true);
    } else if (res.wasCrit) {
      this.hitmarkerType = 'crit';
      this.hitmarkerTimer = 0.18;
      this.audio.playHitConfirm(true);
    } else {
      this.hitmarkerType = 'body';
      this.hitmarkerTimer = 0.14;
      this.audio.playHitConfirm(false);
    }
  }

  private recordEndlessProgress(wave: number, runScore: number): void {
    const prof = this.getActiveProfile();
    if (wave > this.saveData.endlessBestWave) {
      this.saveData.endlessBestWave = wave;
    }
    if (wave > prof.telemetry.endlessBestWave) {
      prof.telemetry.endlessBestWave = wave;
    }
    if (runScore > this.saveData.endlessHighScore) {
      this.saveData.endlessHighScore = runScore;
    }
    if (runScore > prof.telemetry.endlessHighScore) {
      prof.telemetry.endlessHighScore = runScore;
    }
  }

  private disposeCurrentSector(): void {
    this.bosses.clearAll();
    this.player.setGravityMultiplier(1.0);
    this.enemies.clearAll();
    this.projectiles.clearAll();
    this.pools.clearDecals();
    this.combatOverlay.clear();
    this.destruction.dispose();
    this.targetLookup.clear();

    if (this.arena) {
      this.arena.dispose();
      this.arena = null;
    }
    if (this.activeSector) {
      this.activeSector.dispose();
      this.activeSector = null;
    }
  }

  public loadSector(
    sectorId: SectorId,
    options?: {
      autoPlay?: boolean;
      skipElevator?: boolean;
      requestLock?: boolean;
      bountyConfig?: BountyContractConfig;
      jumpToBoss?: boolean;
      initialBossPhase?: 1 | 2 | 3;
      startEndless?: boolean;
      endlessMutators?: BountyMutatorId[];
      endlessStartWave?: number;
    }
  ): void {
    this.audio.init();
    this.clearHeldInputs();
    this.chronoActive = false;
    this.emergencyChronoTimer = 0;
    this.dyingTimer = 0;
    this.drill.active = false;
    this.drill.completedSnapshot = null;
    this.director.stopWaveSimulation();
    this.audio.setChronoFactor(0);
    this.audio.setRailChargeTone(0);

    // Phase 6: Configure Bounty Contract & Tactical Mutators for this deployment
    if (options?.bountyConfig?.enabled) {
      this.activeBountyConfig = { ...options.bountyConfig };
      this.activeMutatorMods = computeActiveMutatorModifiers(options.bountyConfig.mutators, true);
    } else if (options?.startEndless) {
      this.activeBountyConfig = null;
      this.activeMutatorMods = computeActiveMutatorModifiers(options.endlessMutators ?? [], false);
    } else {
      this.activeBountyConfig = null;
      this.activeMutatorMods = computeActiveMutatorModifiers([], false);
    }

    if (this.terminalOpen) {
      this.terminalOpen = false;
      this.onTerminalToggle?.(false);
    }

    this.disposeCurrentSector();
    this.currentSectorId = sectorId;

    if (sectorId === 0) {
      this.scene.background = new THREE.Color(0x090b11);
      this.scene.fog = new THREE.FogExp2(0x0b0e16, 0.0145);
      this.arena = buildMonolithAtrium(this.scene, this.textures, this.isSoftwareGl);
      for (const t of this.arena.targets) {
        this.targetLookup.set(t.data.id, t);
      }
      this.destruction = new DestructionSystem(
        this.scene,
        this.textures,
        this.audio,
        this.pools,
        this.arena.colliders,
        this.arena.shootableMeshes,
        this.isSoftwareGl
      );
      this.navGrid.rebuild(this.arena.colliders);
      this.enemies.setSectorEnvironment(
        this.arena.colliders,
        { minX: -27.2, maxX: 27.2, minZ: -27.2, maxZ: 27.2 },
        true
      );
      this.player.resetToSpawn(0, 0.02, 22.0, 0);
      this.campaign.initSector(0, null);
    } else {
      const sector = buildCampaignSector(sectorId, this.scene, this.textures, this.isSoftwareGl);
      this.activeSector = sector;
      this.scene.background = new THREE.Color(sector.backgroundHex);
      this.scene.fog = new THREE.FogExp2(sector.fogColor, sector.fogDensity);
      this.destruction = new DestructionSystem(
        this.scene,
        this.textures,
        this.audio,
        this.pools,
        sector.colliders,
        sector.shootableMeshes,
        this.isSoftwareGl,
        sector.destructionLayout
      );
      this.navGrid.rebuild(sector.colliders, sector.navConfig);
      this.enemies.setSectorEnvironment(sector.colliders, sector.sectorBounds, false);
      this.player.resetToSpawn(
        sector.spawnPos.x,
        sector.spawnPos.y,
        sector.spawnPos.z,
        sector.spawnPos.yaw
      );
      this.campaign.initSector(sectorId, sector, { skipElevator: options?.skipElevator });
    }

    this.bosses.updateContext(this.buildBossContext());

    this.destruction.setCallbacks({
      onGlassShattered: (id, box) => {
        this.navGrid.markGlassShattered(id, box);
        this.recordStructureDestroyed();
      },
      onConcreteShattered: (id) => {
        this.navGrid.invalidateConcreteCover(id);
        this.recordStructureDestroyed();
      },
      onAllReset: () => {
        this.navGrid.rebuild(this.getActiveColliders(), this.activeSector?.navConfig);
      },
    });

    this.weapons.refillAllAmmo();
    this.chronoEnergy = this.derivedStats.maxChronoEnergy;
    this.syncProgressionToSystems();
    this.applyGraphicsSettings(this.settings, false);

    // Phase 6: Direct Boss Arena Jump (for QA / Boss Rush deep links)
    if (options?.jumpToBoss && (sectorId === 1 || sectorId === 3 || sectorId === 6)) {
      this.enemies.clearAll();
      this.bosses.clearAll();
      this.pendingInitialBossPhase = options.initialBossPhase ?? null;
      if (sectorId === 1) {
        this.player.resetToSpawn(0, 0.05, -23.5, 0);
      } else if (sectorId === 3) {
        this.player.resetToSpawn(0, 0.05, -24.5, 0);
      } else if (sectorId === 6) {
        this.player.resetToSpawn(3.4, 0.05, -4.4, 0.19);
      }
      this.campaign.forceJumpToBossZone();
    }

    if (options?.autoPlay) {
      this.setScreenState('playing');
      this.weapons.update(0.016, false, 'idle', 0, 0, true);
      if (options.requestLock !== false) {
        this.requestPointerLock();
      }
    }

    if (sectorId === 0 && options?.startEndless) {
      this.startEndlessProtocol(
        options.endlessMutators ?? [],
        options.endlessStartWave ?? 1,
        options.requestLock !== false
      );
      return;
    }

    this.pushHudTelemetry();
    this.profilerSyncAccum = 0.16;
    this.pushProfilerStats(16.6);
  }

  public startEndlessProtocol(
    mutators: BountyMutatorId[] = [],
    startWave = 1,
    requestLock = true
  ): void {
    if (this.currentSectorId !== 0 || !this.arena) {
      this.loadSector(0, {
        autoPlay: true,
        requestLock,
        startEndless: true,
        endlessMutators: mutators,
        endlessStartWave: startWave,
      });
      return;
    }
    this.audio.init();
    this.audio.playConsoleBeep();
    this.dyingTimer = 0;
    this.bountyCoreAwardedThisRun = false;
    this.activeBountyConfig = null;
    this.activeMutatorMods = computeActiveMutatorModifiers(mutators, false);
    this.endlessRunScore = 0;
    this.drill.active = false;
    this.drill.completedSnapshot = null;
    this.bosses.clearAll();
    this.enemies.clearAll();
    this.combatOverlay.clear();
    this.destruction.resetAll();
    this.pools.clearDecals();
    this.projectiles.clearAll();
    if (this.arena) {
      this.projectiles.spawnResetScanPulse(this.arena.consolePosition);
      for (const t of this.arena.targets) {
        t.data.alive = false;
        t.group.visible = false;
      }
    }
    this.weapons.refillAllAmmo();
    this.score = 0;
    this.styleMultiplier = 1.0;
    this.maxRunMultiplier = 1.0;
    this.styleTimer = 0;
    this.styleFeed = [];
    this.chronoEnergy = this.derivedStats.maxChronoEnergy;
    this.chronoActive = false;
    this.emergencyChronoTimer = 0;

    if (this.terminalOpen) {
      this.terminalOpen = false;
      this.onTerminalToggle?.(false);
    }

    this.player.resetToSpawn(0, 0.02, 22.0, 0);
    this.setScreenState('playing');
    if (requestLock) {
      this.requestPointerLock();
    }
    this.weapons.update(0.016, false, 'idle', 0, 0, true);
    this.director.startWaveSimulation('standard', {
      endless: true,
      mutators,
      startWave,
    });
    this.syncConsoleScreen();
    this.pushHudTelemetry();
    this.profilerSyncAccum = 0.16;
    this.pushProfilerStats(16.6);
  }

  public continueCampaign(requestLock = true): void {
    const unlocked = this.saveData.sandboxOverride
      ? [1, 2, 3, 4, 5, 6]
      : this.saveData.unlockedSectors.filter((id) => id >= 1 && id <= 6);
    const highestUnlocked = unlocked.length > 0 ? Math.max(...unlocked) : 1;
    const nextUnfinished = [1, 2, 3, 4, 5, 6].find(
      (id) => unlocked.includes(id) && !this.saveData.completedSectors.includes(id)
    );
    const targetSector = (nextUnfinished ?? highestUnlocked) as SectorId;
    this.loadSector(targetSector, { autoPlay: true, requestLock });
  }

  public setGoldenVisorEnabled(enabled: boolean): void {
    if (!this.saveData.goldenVisorUnlocked && !this.saveData.sandboxOverride) return;
    this.saveData.goldenVisorEnabled = enabled;
    this.persistActiveSave();
    this.notifyProfileSubscribers();
    this.pushHudTelemetry();
  }

  public triggerEndingPreview(ending: EndingType): void {
    if (this.currentSectorId !== 6) {
      this.loadSector(6, { autoPlay: true, skipElevator: true, requestLock: false });
    }
    this.enemies.clearAll();
    this.campaign.triggerEnding(ending);
    this.pushHudTelemetry();
  }

  public applyGraphicsSettings(next: GraphicsSettings, persist = true): void {
    this.settings = { ...next };
    this.postProcess.applySettings(this.settings);
    this.audio.applySettings(this.settings);
    this.music.setVolume(this.settings.musicVolume);
    this.music.setEnabled(this.settings.adaptiveMusicEnabled);
    this.inputManager.setToggleModes(this.settings.adsMode, this.settings.crouchMode);
    this.pools.setMaxShardsBudget(this.settings.maxShards);

    const keyLight = this.getActiveKeyLight();
    if (!this.isSoftwareGl) {
      const baseDpr = Math.min(window.devicePixelRatio, this.settings.dprCap);
      const effDpr =
        this.settings.resolutionScale >= 1.4
          ? Math.min(window.devicePixelRatio, Math.max(this.settings.dprCap, 2.0))
          : Math.max(0.5, baseDpr * this.settings.resolutionScale);
      this.renderer.setPixelRatio(effDpr);
      const shadowRes = this.settings.shadowResolution;
      if (keyLight && keyLight.shadow.mapSize.width !== shadowRes) {
        keyLight.shadow.mapSize.set(shadowRes, shadowRes);
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }
      if (keyLight) {
        keyLight.castShadow = this.settings.preset !== 'LOW';
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.025;
      }
    }
    if (this.arena) {
      this.arena.volumetricGroup.visible = this.settings.volumetricShafts;
      this.arena.dustPoints.visible = this.settings.volumetricShafts;
    }

    if (this.screen === 'title') {
      this.camera.fov = Math.min(82, this.settings.fov);
      this.camera.updateProjectionMatrix();
    }

    if (persist) {
      this.saveData.settings = { ...this.settings };
      this.persistActiveSave();
    }
  }

  // ==================== PHASE 7: KEYBINDS, DIORAMA, BENCHMARK & ARCHITECTURE ====================

  public getKeybinds(): KeybindMap {
    return this.inputManager.getBindings();
  }

  public setKeybindCaptureActive(active: boolean): void {
    this.keybindCaptureActive = active;
    if (active) {
      this.clearHeldInputs();
    }
  }

  public rebindAction(action: ActionId, code: string): KeybindMap {
    const updated = this.inputManager.rebind(action, code);
    this.saveData.keybinds = { ...updated };
    this.persistActiveSave();
    this.onKeybindsChange?.(updated);
    this.pushHudTelemetry();
    return updated;
  }

  public resetKeybinds(): KeybindMap {
    const updated = this.inputManager.resetToDefaults();
    this.saveData.keybinds = { ...updated };
    this.persistActiveSave();
    this.onKeybindsChange?.(updated);
    this.pushHudTelemetry();
    return updated;
  }

  public cycleMenuDioramaMood(): DioramaMood {
    const mood = this.menuDiorama.cycleMood();
    this.audio.playConsoleBeep();
    this.onDioramaMoodChange?.(mood);
    return mood;
  }

  public getMenuDioramaMood(): DioramaMood {
    return this.menuDiorama.getCurrentMood();
  }

  public triggerTitleLaunchSurge(onComplete: () => void): void {
    this.audio.unlockFromUserGesture();
    this.audio.playChronoTransition(true);
    if (this.screen !== 'title') {
      onComplete();
      return;
    }
    this.menuDiorama.triggerLaunchSurge(onComplete);
  }

  public unlockAudioFromGesture(): void {
    this.audio.unlockFromUserGesture();
  }

  public getArchitectureSpecs(): EngineArchitectureSpecs {
    return {
      gpuRenderer: this.gpuRenderer,
      isSoftwareGl: this.isSoftwareGl,
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      maxTextureSize: this.renderer.capabilities.maxTextureSize,
      qualityPreset: this.settings.preset,
      resolutionScale: this.settings.resolutionScale,
      shadowResolution: this.settings.shadowResolution,
      maxShardsBudget: this.settings.maxShards,
      activeMusicTheme: this.music.getThemeDef().title,
      activeMusicLayer: this.music.getCurrentIntensity(),
      poolCapacities: {
        crystalShards: this.settings.maxShards,
        glassAndDebris: 380,
        casings: 120,
        tracers: 48,
        decals: 140,
      },
    };
  }

  public startBenchmark(durationSec = 10): void {
    if (this.benchmarkActive) return;
    this.audio.playConsoleBeep();
    this.benchmarkReturnScreen = this.screen === 'playing' ? 'playing' : 'title';
    this.terminalOpen = false;
    this.onTerminalToggle?.(false);
    this.exitPointerLock();
    this.clearHeldInputs();

    if (this.currentSectorId !== 0 || !this.arena) {
      this.loadSector(0, { autoPlay: false, requestLock: false });
    } else {
      this.enemies.clearAll();
      this.bosses.clearAll();
      this.director.stopWaveSimulation();
      this.arena.respawnAllTargets();
      this.destruction.resetAll();
      this.pools.clearDecals();
      this.projectiles.clearAll();
    }

    this.benchmarkActive = true;
    this.benchmarkElapsed = 0;
    this.benchmarkDuration = Math.max(3, Math.min(15, durationSec));
    this.benchmarkFrameTimesMs = [];
    this.benchmarkPeakDrawCalls = 0;
    this.benchmarkPeakTriangles = 0;
    this.benchmarkStageFlags = { glass: false, cryo: false, chronoOn: false, chronoOff: false };
    this.chronoActive = false;
    this.chronoBlend = 0;
    this.setScreenState('playing');
    this.pushHudTelemetry();
    this.pushProfilerStats(16.6);
  }

  public cancelBenchmark(): void {
    if (!this.benchmarkActive) return;
    this.finishBenchmark(true);
  }

  private finishBenchmark(cancelled: boolean): void {
    this.benchmarkActive = false;
    this.chronoActive = false;
    this.chronoBlend = 0;
    this.audio.setChronoFactor(0);
    this.music.setChronoActive(false);

    if (!cancelled) {
      this.lastBenchmarkReport = computeBenchmarkReport({
        frameTimesMs: this.benchmarkFrameTimesMs,
        peakDrawCalls: this.benchmarkPeakDrawCalls,
        peakTriangles: this.benchmarkPeakTriangles,
        durationSec: this.benchmarkElapsed,
        preset: this.settings.preset,
        resolutionScale: this.settings.resolutionScale,
        gpuRenderer: this.gpuRenderer,
        sectorCode: 'SECTOR 00 // ATRIUM BENCHMARK',
      });
      this.audio.playLevelUpChord();
    }

    this.arena?.respawnAllTargets();
    this.destruction.resetAll();
    this.pools.clearDecals();
    this.projectiles.clearAll();
    this.player.resetToSpawn(0, 0.02, 22.0, 0);

    if (this.benchmarkReturnScreen === 'title') {
      this.setScreenState('title');
    } else {
      this.setScreenState('playing');
    }
    this.pushHudTelemetry();
    this.pushProfilerStats(16.6);
  }

  private syncAdaptiveMusic(notify = true): void {
    const primaryBoss = this.bosses.getPrimaryTelemetry();
    const theme = selectMusicTheme({
      screen: this.screen,
      sectorId: this.currentSectorId,
      activeBossId: primaryBoss ? primaryBoss.bossId : null,
    });
    this.music.setTheme(theme, notify);
    this.music.setBossPhase(primaryBoss ? primaryBoss.phase : 1);
    const campaignHud = this.campaign.getHUDState(null);
    const intensity = computeTargetMusicIntensity({
      screen: this.screen,
      elevatorActive: this.campaign.isElevatorActive(),
      activeEnemies: this.enemies.getAliveCount(),
      activeBossId: primaryBoss ? primaryBoss.bossId : null,
      bossPhase: primaryBoss ? primaryBoss.phase : 1,
      bossTotalPhases: primaryBoss ? primaryBoss.totalPhases : 1,
      styleRank: this.director.styleRank,
      inHostileZone: this.currentSectorId > 0 && campaignHud.zoneIndex > 0,
    });
    this.music.setIntensity(intensity);
    this.music.setChronoActive(this.chronoActive);
  }

  // ==================== PHASE 4: RPG PROGRESSION, FORGE, TERMINAL & SAVE API ====================

  public getSaveData(): SaveDataV1 {
    return this.saveData;
  }

  public getActiveProfile(): PlayerProfile {
    if (this.saveData.sandboxOverride && this.sandboxProfile) {
      return this.sandboxProfile;
    }
    return this.saveData.profile;
  }

  public getDerivedStats(): DerivedCombatStats {
    return this.derivedStats;
  }

  private setActiveProfile(next: PlayerProfile): void {
    if (this.saveData.sandboxOverride) {
      this.sandboxProfile = next;
    } else {
      this.saveData.profile = next;
    }
    this.syncProgressionToSystems();
    this.persistActiveSave();
    this.notifyProfileSubscribers();
    this.pushHudTelemetry();
  }

  private syncProgressionToSystems(): void {
    const profile = this.getActiveProfile();
    this.derivedStats = computeDerivedCombatStats(profile, this.saveData.sector04Choice);
    this.weapons.syncProgression(profile, this.derivedStats);
    this.player.setDerivedStats(this.derivedStats);
    this.director.syncMaxVitals(this.derivedStats.maxShield, this.derivedStats.maxHealth);
    this.chronoEnergy = Math.min(this.chronoEnergy, this.derivedStats.maxChronoEnergy);
    this.menuDiorama.syncWeaponFromProfile(profile, this.weapons.getActiveConfig().id);
  }

  private persistActiveSave(): void {
    this.saveData = persistSaveToStorage(this.saveData);
  }

  private notifyProfileSubscribers(): void {
    this.onProfileChange?.(cloneProfile(this.getActiveProfile()), { ...this.saveData }, this.derivedStats);
  }

  private recordStructureDestroyed(): void {
    this.getActiveProfile().telemetry.totalGlassAndConcreteDestroyed += 1;
  }

  private grantShards(amount: number): void {
    if (amount <= 0) return;
    const prof = this.getActiveProfile();
    prof.resonanceShards += amount;
    this.notifyProfileSubscribers();
  }

  private grantPrismCores(count: number): void {
    if (count <= 0) return;
    const prof = this.getActiveProfile();
    prof.prismCores += count;
    this.notifyProfileSubscribers();
  }

  private grantXp(amount: number): void {
    if (amount <= 0) return;
    const prof = this.getActiveProfile();
    const res = applyXpGain(prof, amount);
    if (this.saveData.sandboxOverride) {
      this.sandboxProfile = res.profile;
    } else {
      this.saveData.profile = res.profile;
    }
    if (res.levelUps.length > 0) {
      this.syncProgressionToSystems();
      this.audio.playLevelUpChord();
      this.levelUpFlash = 1.0;
      this.levelUpBannerTimer = 4.2;
      const spSum = res.levelUps.reduce((acc, ev) => acc + ev.skillPointsGranted, 0);
      const shSum = res.levelUps.reduce((acc, ev) => acc + ev.shieldBonus, 0);
      const hpSum = res.levelUps.reduce((acc, ev) => acc + ev.healthBonus, 0);
      this.levelUpBanner = {
        newLevel: res.profile.level,
        skillPointsGranted: spSum,
        shieldBonus: shSum,
        healthBonus: hpSum,
      };
    }
    this.notifyProfileSubscribers();
  }

  public openTerminal(): void {
    if (this.terminalOpen || this.dyingTimer > 0) return;
    this.screenBeforeTerminal = this.screen;
    this.terminalOpen = true;
    this.clearHeldInputs();
    this.chronoActive = false;
    this.audio.setChronoFactor(0);
    this.audio.setRailChargeTone(0);
    this.exitPointerLock();
    this.audio.playConsoleBeep();
    this.onTerminalToggle?.(true);
    this.pushHudTelemetry();
  }

  public closeTerminal(): void {
    if (!this.terminalOpen) return;
    this.terminalOpen = false;
    this.syncProgressionToSystems();
    this.onTerminalToggle?.(false);
    if (this.screenBeforeTerminal === 'playing') {
      this.setScreenState('playing');
      this.requestPointerLock();
    }
    this.pushHudTelemetry();
  }

  public unlockSkillNode(skillId: SkillNodeId): { ok: boolean; reason?: string } {
    const res = unlockSkill(this.getActiveProfile(), skillId);
    if (res.unlocked) {
      this.audio.playForgeSnap();
      this.setActiveProfile(res.profile);
    }
    return { ok: res.unlocked, reason: res.reason };
  }

  public respecAllSkills(): void {
    const res = respecSkills(this.getActiveProfile());
    this.audio.playConsoleBeep();
    this.setActiveProfile(res.profile);
  }

  public fabricateWeaponBlueprint(weaponId: WeaponId): { ok: boolean; reason?: string } {
    const res = fabricateWeapon(this.getActiveProfile(), weaponId);
    if (res.ok) {
      this.audio.playForgeSnap();
      this.setActiveProfile(res.profile);
    }
    return { ok: res.ok, reason: res.reason };
  }

  public upgradeWeaponLevel(weaponId: WeaponId): { ok: boolean; reason?: string } {
    const res = upgradeWeapon(this.getActiveProfile(), weaponId);
    if (res.ok) {
      this.audio.playForgeSnap();
      this.setActiveProfile(res.profile);
    }
    return { ok: res.ok, reason: res.reason };
  }

  public unlockOrEquipWeaponAttachment(
    weaponId: WeaponId,
    attachmentId: AttachmentId
  ): { ok: boolean; reason?: string } {
    const res = unlockOrEquipAttachment(this.getActiveProfile(), weaponId, attachmentId);
    if (res.ok) {
      this.audio.playForgeSnap();
      this.setActiveProfile(res.profile);
    }
    return { ok: res.ok, reason: res.reason };
  }

  public toggleSandboxOverride(): boolean {
    const next = !this.saveData.sandboxOverride;
    this.saveData.sandboxOverride = next;
    if (next) {
      this.sandboxProfile = createSandboxProfile(this.saveData.profile.telemetry);
    } else {
      this.sandboxProfile = null;
    }
    this.syncProgressionToSystems();
    this.persistActiveSave();
    this.notifyProfileSubscribers();
    this.pushHudTelemetry();
    return next;
  }

  public exportProfileJson(): string {
    return exportSaveJson(this.saveData);
  }

  public importProfileJson(raw: string): { ok: boolean; error?: string } {
    const parsed = parseAndValidateSaveJson(raw);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    this.saveData = parsed.data;
    this.settings = { ...this.saveData.settings };
    this.inputManager.setBindings(this.saveData.keybinds);
    this.onKeybindsChange?.(this.inputManager.getBindings());
    this.sandboxProfile = this.saveData.sandboxOverride
      ? createSandboxProfile(this.saveData.profile.telemetry)
      : null;
    this.applyGraphicsSettings(this.settings, false);
    this.syncProgressionToSystems();
    this.menuDiorama.setMoodForUnlockedSectors(
      this.saveData.unlockedSectors,
      this.saveData.sandboxOverride
    );
    this.onDioramaMoodChange?.(this.menuDiorama.getCurrentMood());
    this.persistActiveSave();
    this.notifyProfileSubscribers();
    this.pushHudTelemetry();
    return { ok: true };
  }

  public resetOperativeProfile(): void {
    this.saveData = persistSaveToStorage(resetSaveProfile(this.saveData));
    this.sandboxProfile = null;
    this.inputManager.setBindings(this.saveData.keybinds);
    this.onKeybindsChange?.(this.inputManager.getBindings());
    this.syncProgressionToSystems();
    this.menuDiorama.setMoodForUnlockedSectors(
      this.saveData.unlockedSectors,
      this.saveData.sandboxOverride
    );
    this.onDioramaMoodChange?.(this.menuDiorama.getCurrentMood());
    this.notifyProfileSubscribers();
    this.pushHudTelemetry();
  }

  public enterArena(requestLock = true): void {
    if (this.currentSectorId !== 0 || !this.arena) {
      this.loadSector(0, { autoPlay: true, requestLock });
      return;
    }
    this.audio.init();
    this.clearHeldInputs();
    this.drill.completedSnapshot = null;
    this.setScreenState('playing');
    this.weapons.update(0.016, false, 'idle', 0, 0, true);
    if (requestLock) {
      this.requestPointerLock();
    }
    this.pushHudTelemetry();
  }

  public resumeGame(): void {
    this.audio.init();
    this.clearHeldInputs();
    this.setScreenState('playing');
    this.requestPointerLock();
    this.pushHudTelemetry();
  }

  public pauseGame(): void {
    if (this.screen !== 'playing') return;
    if (this.campaign.getEndingCinematic()?.active) return;
    this.clearHeldInputs();
    this.chronoActive = false;
    this.audio.setChronoFactor(0);
    this.audio.setRailChargeTone(0);
    this.exitPointerLock();
    this.setScreenState('paused');
    this.pushHudTelemetry();
  }

  public returnToTitle(): void {
    this.benchmarkActive = false;
    this.menuDiorama.cancelLaunchSurge();
    this.clearHeldInputs();
    this.chronoActive = false;
    this.dyingTimer = 0;
    this.drill.active = false;
    this.drill.completedSnapshot = null;
    this.director.stopWaveSimulation();
    this.campaign.clearEndingCinematic();
    this.audio.setChronoFactor(0);
    this.music.setChronoActive(false);
    this.audio.setRailChargeTone(0);
    this.exitPointerLock();
    if (this.currentSectorId !== 0 || !this.arena) {
      this.loadSector(0, { autoPlay: false });
    } else {
      this.enemies.clearAll();
      this.combatOverlay.clear();
      this.player.resetToSpawn(0, 0.02, 22.0, 0);
      this.arena.respawnAllTargets();
      this.destruction.resetAll();
      this.pools.clearDecals();
      this.projectiles.clearAll();
      this.weapons.refillAllAmmo();
    }
    this.menuDiorama.syncWeaponFromProfile(
      this.getActiveProfile(),
      this.weapons.getActiveConfig().id
    );
    this.setScreenState('title');
    this.syncAdaptiveMusic(true);
    this.pushHudTelemetry();
  }

  public startCombatSimulation(contractId: ContractTierId = 'standard'): void {
    if (this.currentSectorId !== 0 || !this.arena) {
      this.loadSector(0, { autoPlay: false });
    }
    this.audio.init();
    this.audio.playConsoleBeep();
    this.dyingTimer = 0;
    this.bountyCoreAwardedThisRun = false;
    this.drill.active = false;
    this.drill.completedSnapshot = null;
    this.enemies.clearAll();
    this.combatOverlay.clear();
    this.destruction.resetAll();
    this.pools.clearDecals();
    this.projectiles.clearAll();
    if (this.arena) {
      this.projectiles.spawnResetScanPulse(this.arena.consolePosition);
      // Hide static training targets during live Combat Simulation for crystal-clear silhouettes
      for (const t of this.arena.targets) {
        t.data.alive = false;
        t.group.visible = false;
      }
    }
    this.weapons.refillAllAmmo();

    this.score = 0;
    this.styleMultiplier = 1.0;
    this.maxRunMultiplier = 1.0;
    this.styleTimer = 0;
    this.styleFeed = [];
    this.chronoEnergy = this.derivedStats.maxChronoEnergy;
    this.chronoActive = false;
    this.emergencyChronoTimer = 0;

    if (this.terminalOpen) {
      this.terminalOpen = false;
      this.onTerminalToggle?.(false);
    }

    if (this.screen !== 'playing') {
      this.player.resetToSpawn(0, 0.02, 22.0, 0);
      this.setScreenState('playing');
      this.requestPointerLock();
    }

    this.weapons.update(0.016, false, 'idle', 0, 0, true);
    this.director.startWaveSimulation(contractId);
    this.syncConsoleScreen();
    this.pushHudTelemetry();
  }

  public redeployAfterDeath(): void {
    if (this.currentSectorId > 0) {
      this.loadSector(this.currentSectorId, {
        autoPlay: true,
        skipElevator: true,
        bountyConfig: this.activeBountyConfig ?? undefined,
      });
      return;
    }
    this.player.resetToSpawn(0, 0.02, 22.0, 0);
    if (this.director.endlessModeActive) {
      this.startEndlessProtocol(this.director.activeMutators, 1);
    } else {
      this.startCombatSimulation(this.director.activeContractId);
    }
  }

  public returnToAtriumSandbox(): void {
    if (this.currentSectorId !== 0 || !this.arena) {
      this.loadSector(0, { autoPlay: true });
      return;
    }
    this.audio.init();
    this.dyingTimer = 0;
    this.enemies.clearAll();
    this.director.stopWaveSimulation();
    this.combatOverlay.clear();
    this.arena.respawnAllTargets();
    this.destruction.resetAll();
    this.pools.clearDecals();
    this.projectiles.clearAll();
    this.weapons.refillAllAmmo();
    this.player.resetToSpawn(0, 0.02, 22.0, 0);
    this.setScreenState('playing');
    this.requestPointerLock();
    this.syncConsoleScreen();
    this.pushHudTelemetry();
  }

  public startKineticDrill(): void {
    if (this.currentSectorId !== 0 || !this.arena) {
      this.loadSector(0, { autoPlay: false });
    }
    this.audio.init();
    this.audio.playConsoleBeep();
    this.dyingTimer = 0;
    this.enemies.clearAll();
    this.director.stopWaveSimulation();
    this.combatOverlay.clear();
    if (this.arena) {
      this.arena.respawnAllTargets();
      this.projectiles.spawnResetScanPulse(this.arena.consolePosition);
    }
    this.destruction.resetAll();
    this.pools.clearDecals();
    this.projectiles.clearAll();
    this.weapons.refillAllAmmo();
    this.score = 0;
    this.styleMultiplier = 1.0;
    this.maxRunMultiplier = 1.0;
    this.styleTimer = 0;
    this.styleFeed = [];
    this.chronoEnergy = this.derivedStats.maxChronoEnergy;
    this.chronoActive = false;
    this.drill = {
      active: true,
      timeRemaining: DRILL_DURATION_SEC,
      duration: DRILL_DURATION_SEC,
      targetsDestroyed: 0,
      shotsFired: 0,
      shotsHit: 0,
      headshots: 0,
      score: 0,
      bestScore: this.getActiveProfile().telemetry.bestDrillScore,
      completedSnapshot: null,
    };
    this.pushStyleEvent('ATRIUM RECONSTRUCTED // DRILL LIVE', 0, 'cyan');
    if (this.screen === 'gameover' || this.screen === 'paused' || this.screen === 'dead') {
      this.player.resetToSpawn(0, 0.02, 22.0, 0);
      this.setScreenState('playing');
      this.requestPointerLock();
    }
    this.syncConsoleScreen();
    this.pushHudTelemetry();
  }

  public toggleMute(): void {
    this.audio.unlockFromUserGesture();
    const nextMuted = !this.audio.isMuted();
    this.audio.setMuted(nextMuted);
    this.music.setMuted(nextMuted);
    this.pushHudTelemetry();
  }

  public toggleChronoFocus(): void {
    if (this.screen !== 'playing' || this.terminalOpen) return;
    if (!this.chronoActive && this.chronoEnergy < 14) return;
    this.chronoActive = !this.chronoActive;
    this.audio.playChronoTransition(this.chronoActive);

    // C6: Chrono Repulse Wave — reflects nearby enemy bolts & counters boss Chrono Blitz!
    if (this.chronoActive && this.derivedStats.chronoRepulseWaveActive) {
      const pState = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale);
      const origin = new THREE.Vector3(pState.position.x, pState.position.y + 1.15, pState.position.z);
      this.projectiles.spawnShockwave(origin, 6.5, 0x00f0ff, 0xffffff, 0.35);
      this.audio.playChronoRepulseWave();
      const deflected = this.enemies.deflectProjectilesNear(origin, 6.5);
      if (deflected > 0) {
        this.director.addStyleAction(`REPULSE DEFLECT x${deflected}`, 150 * deflected, 'cyan');
      }
      const repulseBossHits = this.bosses.applyRadialHit({
        center: origin,
        radius: 6.5,
        damage: Math.round(90 * this.activeMutatorMods.playerDamageMult),
        weaponId: 'chrono_repulse',
      });
      for (const bh of repulseBossHits) {
        this.recordBossHitFeedback(bh);
      }
    }
    this.pushHudTelemetry();
  }

  public switchWeapon(id: WeaponId): void {
    if (this.screen !== 'playing') return;
    this.weapons.switchWeapon(id);
    this.pushHudTelemetry();
  }

  public requestPointerLock(): void {
    try {
      const el = this.renderer.domElement;
      if (document.pointerLockElement === el) return;
      const promise = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          // Ignore pointer lock rejection in headless environments
        });
      }
    } catch {
      // Ignore pointer lock errors
    }
  }

  private exitPointerLock(): void {
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  private setScreenState(next: GameScreenState): void {
    this.screen = next;
    document.body.dataset.state = next;
    this.onScreenChange(next);
  }

  private clearHeldInputs(): void {
    this.inputManager.clearAll();
  }

  private handleWebGLContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglContextLost = true;
    this.clearHeldInputs();
    this.exitPointerLock();
    this.onWebGLContextChange?.(true);
  };

  private handleWebGLContextRestored = (): void => {
    this.webglContextLost = false;
    this.applyGraphicsSettings(this.settings, false);
    this.onWebGLContextChange?.(false);
  };

  private handleFirstUserGesture = (e: Event): void => {
    if (e.isTrusted) {
      this.audio.unlockFromUserGesture();
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('pointerdown', this.handleFirstUserGesture, { passive: true });
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleWebGLContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleWebGLContextRestored);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('pointerdown', this.handleFirstUserGesture);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleWebGLContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleWebGLContextRestored);
  }

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.postProcess.resize(width, height);
    this.combatOverlay.resize(width, height);
  };

  private handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLocked = locked;
    if (locked) {
      this.wasPointerLocked = true;
    } else if (
      this.wasPointerLocked &&
      this.screen === 'playing' &&
      !this.terminalOpen &&
      !this.benchmarkActive
    ) {
      this.wasPointerLocked = false;
      this.pauseGame();
    }
    this.pushHudTelemetry();
  };

  private handleWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearHeldInputs();
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.screen === 'playing' && !this.terminalOpen) {
      e.preventDefault();
    }
  };

  private dispatchTriggeredActions(triggered: ActionId[], preventDefault?: () => void): void {
    for (const action of triggered) {
      switch (action) {
        case 'RELOAD':
          this.weapons.startReload();
          break;
        case 'INSPECT_WEAPON':
          this.weapons.startInspect();
          break;
        case 'WEAPON_1':
          this.weapons.switchWeapon('k9_spectre');
          break;
        case 'WEAPON_2':
          this.weapons.switchWeapon('vx47_carbine');
          break;
        case 'WEAPON_3':
          this.weapons.switchWeapon('m88_shardbreaker');
          break;
        case 'WEAPON_4':
          this.weapons.switchWeapon('rail_lance');
          break;
        case 'WEAPON_5':
          this.weapons.switchWeapon('prism_launcher');
          break;
        case 'CHRONO_FOCUS':
          preventDefault?.();
          this.toggleChronoFocus();
          break;
        case 'INTERACT':
          this.handleInteract();
          break;
        default:
          break;
      }
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (e.isTrusted) this.audio.unlockFromUserGesture();

    if (this.keybindCaptureActive) {
      return;
    }

    if (this.benchmarkActive && code === 'Escape') {
      e.preventDefault();
      this.cancelBenchmark();
      return;
    }

    // Ignore typing inside input / textarea elements (e.g. JSON import box in Dossier)
    if (
      e.target instanceof HTMLElement &&
      (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')
    ) {
      if (code === 'Escape' && this.terminalOpen) {
        e.preventDefault();
        this.closeTerminal();
      }
      return;
    }

    // Bound Tactical Terminal key (default Tab) toggles from playing or paused
    if (
      this.inputManager.isCodeBoundTo(code, 'TACTICAL_TERMINAL') &&
      (this.screen === 'playing' || this.screen === 'paused') &&
      !this.benchmarkActive
    ) {
      e.preventDefault();
      if (this.terminalOpen) {
        this.closeTerminal();
      } else {
        this.openTerminal();
      }
      return;
    }

    if (this.terminalOpen) {
      if (code === 'Escape') {
        e.preventDefault();
        this.closeTerminal();
      }
      return;
    }

    if (this.screen === 'playing' && !this.benchmarkActive) {
      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        this.pauseGame();
        return;
      }
      if (code === 'KeyM' && !e.repeat) {
        this.toggleMute();
      }
      if (this.inputManager.isCodeBoundTo(code, 'JUMP')) {
        e.preventDefault();
      }
      const triggered = this.inputManager.handleCodeDown(code, e.repeat);
      if (!e.repeat && triggered.length > 0) {
        this.dispatchTriggeredActions(triggered, () => e.preventDefault());
      }
    } else if (this.screen === 'paused') {
      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        this.resumeGame();
      }
    } else if (this.screen === 'dead') {
      if (this.inputManager.isCodeBoundTo(code, 'RELOAD') && !e.repeat) {
        e.preventDefault();
        this.redeployAfterDeath();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.inputManager.handleCodeUp(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.screen === 'title') {
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
        this.menuDiorama.setPointerNormalized(nx, ny);
      }
      return;
    }
    if (this.screen !== 'playing' || this.terminalOpen || this.benchmarkActive) return;
    if (!this.pointerLocked) return;
    const dx = THREE.MathUtils.clamp(e.movementX, -140, 140);
    const dy = THREE.MathUtils.clamp(e.movementY, -140, 140);
    const ads = this.weapons.getActiveState().adsProgress;
    this.player.applyMouseLook(
      dx,
      dy,
      this.settings.mouseSensitivity,
      ads,
      this.settings.adsSensitivityMult,
      this.settings.invertY
    );
    this.weapons.addSway(dx, dy);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.isTrusted) this.audio.unlockFromUserGesture();
    if (this.keybindCaptureActive) return;
    if (this.screen !== 'playing' || this.terminalOpen || this.benchmarkActive) return;
    if (e.target instanceof Element && e.target.closest('button, [data-ui-modal]')) return;

    if (!this.pointerLocked) {
      this.requestPointerLock();
    }

    const code = mouseButtonToCode(e.button);
    const triggered = this.inputManager.handleCodeDown(code, false);
    if (triggered.length > 0) {
      this.dispatchTriggeredActions(triggered, () => e.preventDefault());
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    const code = mouseButtonToCode(e.button);
    this.inputManager.handleCodeUp(code);
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.screen !== 'playing' || this.terminalOpen || this.benchmarkActive) return;
    if (Math.abs(e.deltaY) > 4) {
      this.weapons.cycleWeapon(e.deltaY > 0 ? 1 : -1);
      this.pushHudTelemetry();
    }
  };

  private isNearConsole(): boolean {
    if (!this.arena) return false;
    const p = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale).position;
    const dx = p.x - this.arena.consolePosition.x;
    const dz = p.z - this.arena.consolePosition.z;
    return dx * dx + dz * dz < 4.8 * 4.8;
  }

  private handleInteract(): void {
    if (this.currentSectorId > 0) {
      const pPos = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale).position;
      this.campaign.tryInteract(pPos);
      this.pushHudTelemetry();
      return;
    }

    const targets = this.getActiveTargets();
    const aliveCount = targets.filter((t) => t.data.alive).length;
    const dCounts = this.destruction.getCounts();
    if (this.isNearConsole()) {
      if (this.onOpenContractSelector) {
        this.pauseGame();
        this.onOpenContractSelector();
      } else {
        this.startCombatSimulation('standard');
      }
      return;
    }
    if (!this.director.waveActive && (aliveCount === 0 || dCounts.destroyed > 0)) {
      this.startCombatSimulation('standard');
    }
  }

  private pushStyleEvent(
    label: string,
    points: number,
    color: 'white' | 'crimson' | 'cyan' | 'gold'
  ): void {
    this.styleFeed.unshift({
      id: this.styleEventId++,
      label,
      points,
      color,
      createdAt: performance.now(),
    });
    if (this.styleFeed.length > 4) {
      this.styleFeed.pop();
    }
  }

  private syncConsoleScreen(): void {
    if (!this.arena) return;
    const aliveCount = this.arena.targets.filter((t) => t.data.alive).length;
    this.arena.updateConsoleDisplay(
      this.drill.active,
      this.drill.timeRemaining,
      this.drill.score,
      aliveCount,
      this.arena.targets.length
    );
  }

  private handleCryoNova = (pos: THREE.Vector3, radius: number): void => {
    this.projectiles.spawnShockwave(pos, radius, 0x00c8ff, 0xa8fcff, 0.44);
    this.pools.applyRadialImpulse(pos, radius * 1.15, 11.5);
    this.player.addTrauma(0.36);
    this.impactPulse = Math.min(0.85, this.impactPulse + 0.34);

    let frozenCount = 0;
    for (const t of this.getActiveTargets()) {
      if (!t.data.alive) continue;
      t.bodyMesh.getWorldPosition(_targetWorldPos);
      if (_targetWorldPos.distanceTo(pos) <= radius) {
        t.data.cryoTimer = 8.0; // CRYO-BRITTLE: 20% speed, 2.0x shatter damage
        t.bodyMat.color.setHex(0x88f4ff);
        t.bodyMat.emissive.setHex(0x28c8ff);
        t.bodyMat.emissiveIntensity = 1.5;
        frozenCount++;
      }
    }

    // Phase 3 Synergy: Freeze all enemy combatants inside Cryo-Nova radius into CRYO-BRITTLE!
    const cryoEnemyHits = this.enemies.applyCryoNova(pos, radius, this.elapsedSec);
    frozenCount += cryoEnemyHits.length;
    for (const o of cryoEnemyHits) {
      this.combatOverlay.spawnDamageNumber(o.worldPos, `CRYO ${o.damageApplied}`, 'cyan', false);
    }

    if (frozenCount > 0) {
      this.pushStyleEvent(`CRYO NOVA // ${frozenCount} FROZEN`, frozenCount * 120, 'cyan');
      this.score += frozenCount * 120;
      if (this.drill.active) this.drill.score += frozenCount * 120;
    }
  };

  private handleLauncherDetonation = (pos: THREE.Vector3, surfaceNormal: THREE.Vector3): void => {
    const blastRadius = 6.5;
    this.audio.playLauncherDetonation({ x: pos.x, y: pos.y, z: pos.z });
    this.pools.spawnSurfaceDecal(pos, surfaceNormal, 'explosion', 1.1);
    this.pools.applyRadialImpulse(pos, blastRadius * 1.35, 16.5);
    this.pools.spawnImpactSparks(pos, surfaceNormal, 24);
    this.player.addTrauma(0.55);
    this.impactPulse = Math.min(1.0, this.impactPulse + 0.45);

    // Blast smoke puffs
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.pools.spawnMistPuff(
        pos,
        new THREE.Vector3(Math.cos(a) * 3.8, 1.8 + Math.random() * 2.5, Math.sin(a) * 3.8),
        i % 2 === 0 ? 0x3b2c32 : 0xff6230,
        1.1,
        1.1 + Math.random() * 0.5,
        2.5
      );
    }

    // Apply blast to destructible glass, rebar concrete cover, and Cryo Tanks
    this.destruction.applyBlastDamage(pos, blastRadius, 150, this.handleCryoNova);

    // Phase 3 & 6: Apply explosive splash to enemies & bosses (bypasses AEGIS-V front shield!)
    const enemyBlastHits = this.enemies.applyExplosionDamage(
      pos,
      blastRadius,
      Math.round(155 * this.activeMutatorMods.playerDamageMult),
      'prism_launcher',
      this.elapsedSec
    );
    for (const o of enemyBlastHits) {
      this.combatOverlay.spawnDamageNumber(o.worldPos, o.popupText, o.popupColor, o.isCrit);
      this.hitmarkerType = o.killed ? 'shatter' : 'body';
      this.hitmarkerTimer = 0.2;
    }
    const bossBlastHits = this.bosses.applyRadialHit({
      center: pos,
      radius: blastRadius,
      damage: Math.round(165 * this.activeMutatorMods.playerDamageMult),
      weaponId: 'airburst',
    });
    for (const bh of bossBlastHits) {
      this.recordBossHitFeedback(bh);
    }

    // Damage crystal targets inside blast radius
    const launcherCfg = this.weapons.getActiveConfig();
    for (const t of this.getActiveTargets()) {
      if (!t.data.alive) continue;
      t.bodyMesh.getWorldPosition(_targetWorldPos);
      const dist = _targetWorldPos.distanceTo(pos);
      if (dist <= blastRadius) {
        const dir = _targetWorldPos.clone().sub(pos).normalize();
        const falloff = Math.max(0.4, 1 - dist / blastRadius);
        const dmg = Math.round(145 * falloff * (t.data.cryoTimer > 0 ? 2.0 : 1.0));
        this.applyTargetDamage(t, false, _targetWorldPos.clone(), dir.clone().negate(), dir, dmg, 1, launcherCfg.id);
      }
    }
  };

  private getAllShootableMeshes(): THREE.Object3D[] {
    this.combinedShootables.length = 0;
    const arenaMeshes = this.getActiveShootables();
    for (let i = 0; i < arenaMeshes.length; i++) {
      this.combinedShootables.push(arenaMeshes[i]);
    }
    const enemyMeshes = this.enemies.getHitMeshes();
    for (let i = 0; i < enemyMeshes.length; i++) {
      this.combinedShootables.push(enemyMeshes[i]);
    }
    const bossMeshes = this.bosses.getAllHitMeshes();
    for (let i = 0; i < bossMeshes.length; i++) {
      this.combinedShootables.push(bossMeshes[i]);
    }
    return this.combinedShootables;
  }

  private recordEnemyHitFeedback(outcome: EnemyHitOutcome): void {
    this.director.recordShot(!outcome.blocked);
    this.combatOverlay.spawnDamageNumber(
      outcome.worldPos,
      outcome.popupText,
      outcome.popupColor,
      outcome.isCrit
    );
    if (outcome.blocked) {
      this.hitmarkerType = 'blocked';
      this.hitmarkerTimer = 0.16;
    } else if (outcome.killed) {
      this.hitmarkerType = 'shatter';
      this.hitmarkerTimer = 0.24;
      this.audio.playHitConfirm(true);
    } else if (outcome.isCrit) {
      this.hitmarkerType = 'crit';
      this.hitmarkerTimer = 0.18;
      this.audio.playHitConfirm(true);
    } else {
      this.hitmarkerType = 'body';
      this.hitmarkerTimer = 0.14;
      this.audio.playHitConfirm(false);
    }
  }

  private spawnSurfaceImpactVfx(
    hit: THREE.Intersection,
    hitNormal: THREE.Vector3
  ): void {
    const surf = (hit.object.userData?.surfaceMaterial as SurfaceMaterialType | undefined) ?? 'CONCRETE';
    let decalKind: DecalKind = 'concrete';
    if (surf === 'OBSIDIAN') {
      decalKind = 'obsidian';
      this.pools.spawnImpactSparks(hit.point, hitNormal, 10);
    } else if (surf === 'METAL') {
      decalKind = 'metal';
      this.pools.spawnImpactSparks(hit.point, hitNormal, 18);
    } else if (surf === 'CONCRETE') {
      decalKind = 'concrete';
      this.pools.spawnImpactSparks(hit.point, hitNormal, 7);
      this.pools.spawnMistPuff(
        hit.point,
        hitNormal.clone().multiplyScalar(2.4).add(new THREE.Vector3(0, 0.8, 0)),
        0xb4bcc8,
        0.48,
        0.65,
        2.0
      );
    }
    this.pools.spawnSurfaceDecal(hit.point, hitNormal, decalKind, 1.0);
  }

  private processWeaponFire(realDt: number): void {
    const fireHeld = this.inputManager.isActionHeld('FIRE');
    const fireJustPressed = this.inputManager.consumeJustPressed('FIRE');
    const fireJustReleased = this.inputManager.consumeJustReleased('FIRE');
    const shot = this.weapons.tryFire(
      fireHeld,
      fireJustPressed,
      fireJustReleased,
      realDt
    );
    if (!shot) return;

    const pState = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale);
    if (this.drill.active) {
      this.drill.shotsFired += 1;
    }

    const yawDir = (Math.random() - 0.5) * 2 * shot.derived.recoilYaw;
    this.player.addRecoil(shot.derived.recoilPitch, yawDir);
    this.impactPulse = Math.min(0.75, this.impactPulse + (shot.config.id === 'rail_lance' ? 0.35 : 0.16));

    // Eject standard brass casings immediately for K-9 & VX-47 (M88 ejects red hull on pump!)
    if (shot.config.id === 'k9_spectre' || shot.config.id === 'vx47_carbine') {
      this.pools.spawnShellCasing(
        shot.ejectWorld,
        shot.ejectRight,
        shot.ejectUp,
        shot.ejectForward,
        pState.velocity
      );
    }

    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldQuaternion(_camQuat);

    // 1. PRISM-ARC LAUNCHER: Launch physical bouncing 3D grenade canister
    if (shot.config.fireMode === 'projectile') {
      _rayDir.set(0, 0, -1).applyQuaternion(_camQuat).normalize();
      const spawnOrigin = shot.muzzleWorld.clone().lerp(_rayOrigin, 0.25);
      this.projectiles.launchCanister(spawnOrigin, _rayDir);
      return;
    }

    // 2. RAIL-LANCE MK.IV: Piercing electromagnetic slug + corkscrew ionized plasma beam
    if (shot.config.fireMode === 'charge') {
      this.fireRailLanceShot(shot);
      return;
    }

    // 3. M88 SHARD-BREAKER (10 pellets) OR K-9 / VX-47 (1 bullet)
    const pellets = shot.config.pellets;
    for (let p = 0; p < pellets; p++) {
      this.fireSingleHitscanRay(shot, p === 0);
    }
  }

  private fireRailLanceShot(shot: FiredShotInfo): void {
    const canPierce = isRailPiercingShot(shot.chargeLevel);
    const dmgScale = shot.derived.damage / Math.max(1, shot.config.damage);
    const critExtra = 1 + shot.derived.critMultiplierBonus;
    const playerLv = this.getActiveProfile().level;

    _rayDir
      .set((Math.random() - 0.5) * shot.spread, (Math.random() - 0.5) * shot.spread, -1)
      .applyQuaternion(_camQuat)
      .normalize();

    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.far = 135;
    const hits = this.raycaster.intersectObjects(this.getAllShootableMeshes(), false);

    let beamEnd = _rayOrigin.clone().addScaledVector(_rayDir, 115);
    const hitTargetIds = new Set<string>();
    const hitEnemyIds = new Set<string>();
    let totalKills = 0;

    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.object.visible || (h.object.parent && !h.object.parent.visible)) continue;

      if (h.face) {
        _normalMat.getNormalMatrix(h.object.matrixWorld);
        _hitNormal.copy(h.face.normal).applyMatrix3(_normalMat).normalize();
      } else {
        _hitNormal.copy(_rayDir).negate();
      }

      const ud = h.object.userData as {
        targetId?: string;
        enemyId?: string;
        bossTag?: BossHitTag;
        hitZone?: EnemyHitZone;
        orbiterIndex?: number;
        isWeakpoint?: boolean;
        destructibleType?: 'glass' | 'concrete' | 'cryo';
        destructibleId?: string;
      };

      if (ud.bossTag) {
        const rawDmg =
          calculateBallisticDamage({
            weapon: shot.config,
            isWeakpoint: false,
            distance: h.distance,
            chargeLevel: shot.chargeLevel,
          }) *
          dmgScale *
          this.activeMutatorMods.playerDamageMult;
        const bossRes = this.bosses.applyRaycastHit({
          hitMesh: h.object,
          hitPoint: h.point,
          baseDamage: rawDmg,
          weaponId: 'rail_lance',
          armorShieldMult: this.derivedStats.armorShieldDamageMult,
        });
        if (bossRes) {
          this.recordBossHitFeedback(bossRes);
          this.pools.spawnImpactSparks(h.point, _hitNormal, bossRes.wasCrit ? 20 : 12);
          if (bossRes.killed) totalKills++;
          beamEnd = h.point.clone();
          if (!canPierce) break;
        }
        continue;
      }

      if (ud.enemyId && ud.hitZone) {
        if (hitEnemyIds.has(ud.enemyId)) continue;
        const rawDmg =
          calculateBallisticDamage({
            weapon: shot.config,
            isWeakpoint: false,
            distance: h.distance,
            chargeLevel: shot.chargeLevel,
          }) *
          dmgScale *
          this.activeMutatorMods.playerDamageMult;
        const outcome = this.enemies.applyBallisticHit({
          enemyId: ud.enemyId,
          hitZone: ud.hitZone,
          orbiterIndex: ud.orbiterIndex,
          baseDamage: rawDmg,
          weaponId: 'rail_lance',
          hitPoint: h.point,
          shotDir: _rayDir,
          railPiercing: canPierce,
          nowSec: this.elapsedSec,
          critBonusMult: critExtra,
          armorShieldDamageMult: this.derivedStats.armorShieldDamageMult,
          elementalType: shot.derived.elementalType,
          playerLevel: playerLv,
          overdriveActive: shot.overdriveActive,
          crystalShrapnel: this.derivedStats.crystalShrapnelActive,
        });
        if (outcome) {
          hitEnemyIds.add(ud.enemyId);
          this.recordEnemyHitFeedback(outcome);
          this.pools.spawnImpactSparks(h.point, _hitNormal, outcome.isCrit ? 18 : 10);
          if (outcome.killed) totalKills++;
          beamEnd = h.point.clone();
          if (!canPierce || hitEnemyIds.size + hitTargetIds.size >= 4) break;
        }
        continue;
      }

      if (ud.targetId) {
        const entity = this.targetLookup.get(ud.targetId);
        if (!entity || !entity.data.alive || hitTargetIds.has(ud.targetId)) continue;
        hitTargetIds.add(ud.targetId);

        const dmg = Math.round(
          calculateBallisticDamage({
            weapon: shot.config,
            isWeakpoint: Boolean(ud.isWeakpoint),
            distance: h.distance,
            chargeLevel: shot.chargeLevel,
            cryoBrittle: entity.data.cryoTimer > 0,
          }) * dmgScale
        );

        const killed = this.applyTargetDamage(
          entity,
          Boolean(ud.isWeakpoint),
          h.point,
          _hitNormal,
          _rayDir,
          dmg,
          hitTargetIds.size,
          'rail_lance'
        );
        if (killed) totalKills++;
        beamEnd = h.point.clone();
        if (!canPierce || hitTargetIds.size + hitEnemyIds.size >= 4) break;
        continue;
      }

      if (ud.destructibleType && ud.destructibleId) {
        const concreteMult = ud.destructibleType === 'concrete' ? this.derivedStats.armorShieldDamageMult : 1.0;
        this.destruction.handleBallisticHit(
          ud.destructibleType,
          ud.destructibleId,
          shot.derived.damage * shot.chargeLevel * concreteMult,
          h.point,
          _rayDir,
          true,
          this.handleCryoNova
        );
        beamEnd = h.point.clone();
        if (canPierce && (ud.destructibleType === 'glass' || ud.destructibleType === 'concrete')) {
          continue;
        }
        break;
      }

      this.spawnSurfaceImpactVfx(h, _hitNormal);
      beamEnd = h.point.clone();
      break;
    }

    this.projectiles.spawnRailBeam(shot.muzzleWorld, beamEnd, shot.chargeLevel);

    if (totalKills >= 2) {
      this.director.addStyleAction(`PIERCE MULTI-KILL x${totalKills}`, 350 * totalKills, 'cyan');
      this.score += 350 * totalKills;
      if (this.drill.active) this.drill.score += 350 * totalKills;
    }
  }

  private fireSingleHitscanRay(shot: FiredShotInfo, emitFullVfx: boolean): void {
    const isHeavy = shot.config.id === 'm88_shardbreaker';
    const dmgScale = shot.derived.damage / Math.max(1, shot.config.damage);
    const critExtra = 1 + shot.derived.critMultiplierBonus;
    const playerLv = this.getActiveProfile().level;
    const tracerHex = shot.overdriveActive
      ? 0xff4820
      : shot.derived.elementalType === 'cryo'
        ? 0x00f0ff
        : shot.derived.elementalType === 'volt'
          ? 0xffd24c
          : shot.config.tracerColor;

    const angle = Math.random() * Math.PI * 2;
    const radius = isHeavy ? Math.sqrt(Math.random()) * shot.spread : Math.random() * shot.spread;
    _rayDir
      .set(Math.cos(angle) * radius, Math.sin(angle) * radius, -1)
      .applyQuaternion(_camQuat)
      .normalize();

    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.far = isHeavy ? 52 : 110;
    const hits = this.raycaster.intersectObjects(this.getAllShootableMeshes(), false);

    let resolvedHit: THREE.Intersection | null = null;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.object.visible || (h.object.parent && !h.object.parent.visible)) continue;
      if (h.object.parent?.parent && !h.object.parent.parent.visible) continue;
      const tid = h.object.userData?.targetId as string | undefined;
      if (tid) {
        const entity = this.targetLookup.get(tid);
        if (!entity || !entity.data.alive) continue;
      }
      resolvedHit = h;
      break;
    }

    if (resolvedHit) {
      _endPoint.copy(resolvedHit.point);
      if (emitFullVfx || Math.random() < 0.45) {
        this.pools.spawnTracer(shot.muzzleWorld, _endPoint, tracerHex);
      }

      if (resolvedHit.face) {
        _normalMat.getNormalMatrix(resolvedHit.object.matrixWorld);
        _hitNormal.copy(resolvedHit.face.normal).applyMatrix3(_normalMat).normalize();
      } else {
        _hitNormal.copy(_rayDir).negate();
      }

      const ud = resolvedHit.object.userData as {
        targetId?: string;
        enemyId?: string;
        bossTag?: BossHitTag;
        hitZone?: EnemyHitZone;
        orbiterIndex?: number;
        isWeakpoint?: boolean;
        destructibleType?: 'glass' | 'concrete' | 'cryo';
        destructibleId?: string;
      };

      if (ud.bossTag) {
        const rawDmg =
          calculateBallisticDamage({
            weapon: shot.config,
            isWeakpoint: false,
            distance: resolvedHit.distance,
          }) *
          dmgScale *
          this.activeMutatorMods.playerDamageMult;
        const bossRes = this.bosses.applyRaycastHit({
          hitMesh: resolvedHit.object,
          hitPoint: resolvedHit.point,
          baseDamage: rawDmg,
          weaponId: shot.config.id,
          armorShieldMult: this.derivedStats.armorShieldDamageMult,
        });
        if (bossRes) {
          this.recordBossHitFeedback(bossRes);
          if (!bossRes.wasBlocked) {
            this.pools.spawnImpactSparks(resolvedHit.point, _hitNormal, bossRes.wasCrit ? 16 : 9);
          }
        }
      } else if (ud.enemyId && ud.hitZone) {
        const rawDmg =
          calculateBallisticDamage({
            weapon: shot.config,
            isWeakpoint: false,
            distance: resolvedHit.distance,
          }) *
          dmgScale *
          this.activeMutatorMods.playerDamageMult;
        const outcome = this.enemies.applyBallisticHit({
          enemyId: ud.enemyId,
          hitZone: ud.hitZone,
          orbiterIndex: ud.orbiterIndex,
          baseDamage: rawDmg,
          weaponId: shot.config.id,
          hitPoint: resolvedHit.point,
          shotDir: _rayDir,
          railPiercing: false,
          nowSec: this.elapsedSec,
          critBonusMult: critExtra,
          armorShieldDamageMult: this.derivedStats.armorShieldDamageMult,
          elementalType: shot.derived.elementalType,
          playerLevel: playerLv,
          overdriveActive: shot.overdriveActive,
          crystalShrapnel: this.derivedStats.crystalShrapnelActive,
        });
        if (outcome) {
          this.recordEnemyHitFeedback(outcome);
          if (!outcome.blocked) {
            this.pools.spawnImpactSparks(resolvedHit.point, _hitNormal, outcome.isCrit ? 14 : 8);
          }
        }
      } else if (ud.targetId) {
        const entity = this.targetLookup.get(ud.targetId);
        if (entity && entity.data.alive) {
          const dmg = Math.round(
            calculateBallisticDamage({
              weapon: shot.config,
              isWeakpoint: Boolean(ud.isWeakpoint),
              distance: resolvedHit.distance,
              cryoBrittle: entity.data.cryoTimer > 0,
            }) * dmgScale
          );
          this.combatOverlay.spawnDamageNumber(
            resolvedHit.point,
            ud.isWeakpoint ? `${dmg}!` : `${dmg}`,
            ud.isWeakpoint ? 'gold' : entity.data.cryoTimer > 0 ? 'cyan' : 'white',
            Boolean(ud.isWeakpoint)
          );
          this.applyTargetDamage(
            entity,
            Boolean(ud.isWeakpoint),
            resolvedHit.point,
            _hitNormal,
            _rayDir,
            dmg,
            1,
            shot.config.id
          );
        }
      } else if (ud.destructibleType && ud.destructibleId) {
        const concreteMult = ud.destructibleType === 'concrete' ? this.derivedStats.armorShieldDamageMult : 1.0;
        this.destruction.handleBallisticHit(
          ud.destructibleType,
          ud.destructibleId,
          shot.derived.damage * concreteMult,
          resolvedHit.point,
          _rayDir,
          isHeavy,
          this.handleCryoNova
        );
        if (ud.destructibleType === 'concrete' && emitFullVfx) {
          this.pools.spawnSurfaceDecal(resolvedHit.point, _hitNormal, 'concrete', 0.9);
        }
      } else if (emitFullVfx || Math.random() < 0.35) {
        this.spawnSurfaceImpactVfx(resolvedHit, _hitNormal);
      }
    } else if (emitFullVfx || Math.random() < 0.4) {
      _endPoint.copy(_rayOrigin).addScaledVector(_rayDir, isHeavy ? 42 : 85);
      this.pools.spawnTracer(shot.muzzleWorld, _endPoint, tracerHex);
    }
  }

  private applyTargetDamage(
    entity: TargetEntity,
    isWeakpoint: boolean,
    hitPoint: THREE.Vector3,
    hitNormal: THREE.Vector3,
    bulletDir: THREE.Vector3,
    dmg: number,
    pierceCount: number,
    weaponId: WeaponId
  ): boolean {
    if (!entity.data.alive) return false;

    if (this.drill.active) {
      this.drill.shotsHit += 1;
      if (isWeakpoint) this.drill.headshots += 1;
    }

    const wasFrozen = entity.data.cryoTimer > 0;
    entity.data.hp -= dmg;
    entity.data.crackedRatio = Math.min(1, 1 - Math.max(0, entity.data.hp) / entity.data.maxHp);
    entity.data.hitFlashTimer = 0.14;
    entity.bodyMat.emissive.setHex(0xffffff);
    entity.bodyMat.emissiveIntensity = 3.0;

    this.pools.spawnImpactSparks(hitPoint, hitNormal, isWeakpoint ? 16 : 9);

    if (entity.data.hp <= 0) {
      entity.data.alive = false;
      entity.group.visible = false;

      // Visceral Hit-Stop (55ms for Rail-Lance, 35ms standard)
      this.hitstopTimer = Math.max(this.hitstopTimer, weaponId === 'rail_lance' ? 0.055 : 0.035);
      this.impactPulse = Math.min(1.0, this.impactPulse + (isWeakpoint ? 0.55 : 0.34));
      this.player.addTrauma(isWeakpoint ? 0.42 : 0.28);
      this.hitmarkerType = 'shatter';
      this.hitmarkerTimer = 0.24;

      entity.bodyMesh.getWorldPosition(_targetWorldPos);
      const primaryColor = wasFrozen
        ? 0x6ef6ff
        : entity.data.archetype === 'pillar'
          ? 0x00d9ff
          : 0xff1e42;
      const accentColor = wasFrozen ? 0xffffff : isWeakpoint ? 0xffb800 : 0xffffff;
      this.pools.spawnCrystalShatter(
        _targetWorldPos,
        bulletDir,
        entity.data.shardCount,
        primaryColor,
        accentColor,
        entity.data.archetype === 'pillar' ? 1.15 : 0.8
      );
      this.audio.playCrystalShatter(isWeakpoint ? 1.15 : 0.95, {
        x: _targetWorldPos.x,
        y: _targetWorldPos.y,
        z: _targetWorldPos.z,
      });
      this.audio.playHitConfirm(true);

      const pState = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale);
      const style = evaluateKillStyle({
        basePoints: entity.data.scoreValue,
        isWeakpoint,
        movementMode: pState.mode,
        chronoActive: this.chronoActive,
        cryoBrittle: wasFrozen,
        pierceCount,
        currentMultiplier: this.styleMultiplier,
      });

      this.score += style.points;
      this.styleMultiplier = style.nextMultiplier;
      this.maxRunMultiplier = Math.max(this.maxRunMultiplier, this.styleMultiplier);
      this.styleTimer = 1.0;
      this.pushStyleEvent(style.label, style.points, style.color);

      if (this.drill.active && this.arena) {
        this.drill.targetsDestroyed += 1;
        this.drill.score += style.points;
        const remaining = this.arena.targets.filter((t) => t.data.alive).length;
        if (remaining === 0) {
          this.arena.respawnAllTargets();
          this.pushStyleEvent('WAVE CLEARED // +1000', 1000, 'gold');
          this.score += 1000;
          this.drill.score += 1000;
          this.audio.playConsoleBeep();
        }
      }
      this.syncConsoleScreen();
      return true;
    }

    this.hitmarkerType = isWeakpoint ? 'crit' : 'body';
    this.hitmarkerTimer = 0.16;
    this.audio.playHitConfirm(isWeakpoint);
    return false;
  }

  private completeDrill(): void {
    this.drill.active = false;
    this.chronoActive = false;
    this.audio.setChronoFactor(0);
    this.audio.setRailChargeTone(0);
    this.audio.playConsoleBeep();

    const accuracy =
      this.drill.shotsFired > 0
        ? Math.round((this.drill.shotsHit / this.drill.shotsFired) * 100)
        : 0;
    const prof = this.getActiveProfile();
    const bestScore = Math.max(prof.telemetry.bestDrillScore, this.drill.score);
    prof.telemetry.bestDrillScore = bestScore;
    this.grantXp(Math.round(this.drill.score * 0.08));
    this.persistActiveSave();

    this.drill.bestScore = bestScore;
    this.drill.completedSnapshot = {
      score: this.drill.score,
      bestScore,
      accuracy,
      targetsDestroyed: this.drill.targetsDestroyed,
      headshots: this.drill.headshots,
      resonanceCollected: prof.resonanceShards,
      maxMultiplier: this.maxRunMultiplier,
      clearTimeSec: this.drill.duration,
    };

    this.exitPointerLock();
    this.clearHeldInputs();
    this.setScreenState('gameover');
    this.syncConsoleScreen();
    this.pushHudTelemetry();
  }

  private scheduleNextFrame(): void {
    if (!this.running || this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (!this.running || this.disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.frameHandle = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameHandle = window.setTimeout(this.tick, 80);
        }
      };
      this.frameHandle = window.setTimeout(poll, 5);
    } else {
      this.frameHandle = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (!this.running || this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastPerfTime) / 1000);
    this.lastPerfTime = now;
    const realDt = Math.min(rawDt, 0.05);
    this.elapsedSec += realDt;

    const instFps = Math.min(240, 1 / Math.max(0.001, rawDt));
    this.smoothedFps = this.smoothedFps * 0.9 + instFps * 0.1;

    this.impactPulse = Math.max(0, this.impactPulse - realDt * 3.2);
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - realDt);
      if (this.hitmarkerTimer === 0) this.hitmarkerType = 'none';
    }

    if (this.levelUpFlash > 0) {
      this.levelUpFlash = Math.max(0, this.levelUpFlash - realDt * 1.4);
    }
    if (this.levelUpBannerTimer > 0) {
      this.levelUpBannerTimer = Math.max(0, this.levelUpBannerTimer - realDt);
      if (this.levelUpBannerTimer <= 0) {
        this.levelUpBanner = null;
      }
    }
    if (this.phaseBufferCooldown > 0) {
      this.phaseBufferCooldown = Math.max(0, this.phaseBufferCooldown - realDt);
    }

    if (this.webglContextLost) {
      this.scheduleNextFrame();
      return;
    }

    if (this.musicTrackToast && now - this.musicTrackToast.shownAtMs > 3500) {
      this.musicTrackToast = null;
    }
    this.musicSyncAccum += realDt;
    if (this.musicSyncAccum >= 0.25) {
      this.musicSyncAccum = 0;
      this.syncAdaptiveMusic(true);
    }

    const goldenVisorActive =
      this.saveData.goldenVisorEnabled &&
      (this.saveData.goldenVisorUnlocked || this.saveData.sandboxOverride);
    const endingState = this.campaign.getEndingCinematic();
    const endingModeNum =
      endingState?.active
        ? endingState.ending === 'SHATTER'
          ? 1
          : endingState.ending === 'OVERRIDE'
            ? 2
            : 3
        : 0;
    this.postProcess.setVisualMode(goldenVisorActive, endingModeNum);

    if (this.benchmarkActive) {
      // Deterministic 10-second Engine Stress Benchmark in Monolith Atrium
      this.benchmarkElapsed += Math.min(rawDt, 0.25);
      this.benchmarkFrameTimesMs.push(rawDt * 1000);

      const tNorm = Math.min(1, this.benchmarkElapsed / this.benchmarkDuration);
      const angle = tNorm * Math.PI * 2.15 + 0.35;
      const radius = 15.2 - Math.sin(tNorm * Math.PI) * 4.5;
      this.camera.position.set(
        Math.sin(angle) * radius,
        4.8 + Math.sin(tNorm * Math.PI * 2.5) * 1.6,
        Math.cos(angle) * radius
      );
      this.camera.lookAt(0, 2.8, 0);
      this.camera.fov = Math.min(92, this.settings.fov);
      this.camera.updateProjectionMatrix();

      if (!this.benchmarkStageFlags.glass && this.benchmarkElapsed >= this.benchmarkDuration * 0.2) {
        this.benchmarkStageFlags.glass = true;
        const panels = this.destruction.getGlassPanelColliders();
        for (let i = 0; i < Math.min(2, panels.length); i++) {
          this.destruction.shatterGlassById(panels[i].id, _benchDir);
        }
        _benchVec.set(0, 3.2, -3.5);
        this.pools.spawnCrystalShatter(_benchVec, _benchDir, 42, 0xff1e42, 0xffb800, 1.15);
        this.impactPulse = 0.45;
      }
      if (!this.benchmarkStageFlags.cryo && this.benchmarkElapsed >= this.benchmarkDuration * 0.46) {
        this.benchmarkStageFlags.cryo = true;
        const hazards = this.destruction.getActiveCryoHazards();
        if (hazards.length > 0) {
          _benchVec.set(hazards[0].x, hazards[0].y + 0.8, hazards[0].z);
          this.destruction.applyBlastDamage(_benchVec, 6.5, 220, this.handleCryoNova);
          this.handleCryoNova(_benchVec, 8.5);
        } else {
          _benchVec.set(3.5, 2.0, -2.0);
          this.pools.spawnCrystalShatter(_benchVec, _benchDir, 48, 0x00f0ff, 0xffffff, 1.2);
        }
        this.impactPulse = 0.65;
      }
      if (!this.benchmarkStageFlags.chronoOn && this.benchmarkElapsed >= this.benchmarkDuration * 0.62) {
        this.benchmarkStageFlags.chronoOn = true;
        this.chronoActive = true;
        this.audio.playChronoTransition(true);
      }
      if (!this.benchmarkStageFlags.chronoOff && this.benchmarkElapsed >= this.benchmarkDuration * 0.84) {
        this.benchmarkStageFlags.chronoOff = true;
        this.chronoActive = false;
        this.audio.playChronoTransition(false);
      }

      const benchScale = this.chronoActive ? 0.35 : 1.0;
      this.chronoBlend = THREE.MathUtils.damp(this.chronoBlend, this.chronoActive ? 1.0 : 0.0, 10, realDt);
      this.audio.setChronoFactor(this.chronoBlend);
      this.music.setChronoActive(this.chronoActive);
      const benchSimDt = realDt * benchScale;

      this.weapons.update(realDt, false, 'idle', 0, 0, false);
      this.arena?.updateDynamicElements(benchSimDt, this.elapsedSec);
      this.destruction.update(benchSimDt, this.handleCryoNova);
      this.projectiles.update(benchSimDt, this.getAllShootableMeshes(), this.handleLauncherDetonation);
      this.lastPoolCounts = this.pools.update(benchSimDt, this.camera.position, () => {});
      this.postProcess.updateUniforms(this.elapsedSec, this.chronoBlend, 0.35, this.impactPulse);

      if (this.benchmarkElapsed >= this.benchmarkDuration) {
        this.finishBenchmark(false);
      }
    } else if (this.screen === 'title') {
      this.menuDiorama.update(realDt, this.camera);
      this.weapons.update(realDt, false, 'idle', 0, 0, false);
      const surgeP = this.menuDiorama.getLaunchSurgeProgress();
      this.postProcess.updateUniforms(this.elapsedSec, surgeP * 0.35, surgeP * 0.9, surgeP * 0.4);
    } else if (this.screen === 'playing' && !this.terminalOpen && endingState?.active) {
      // Real-Time 3D Orbital Epilogue Camera over Core Zero Singularity!
      const angle = this.elapsedSec * 0.22;
      const radius = 15.8;
      this.camera.position.set(
        Math.sin(angle) * radius,
        7.8 + Math.sin(this.elapsedSec * 0.45) * 1.1,
        -16.0 + Math.cos(angle) * radius
      );
      this.camera.lookAt(0, 4.4, -16.0);
      this.weapons.update(realDt, false, 'idle', 0, 0, false);
      this.activeSector?.updateDynamicElements(realDt, this.elapsedSec);
      this.campaign.update(realDt, { x: 0, y: 0, z: 0 });
      this.postProcess.updateUniforms(this.elapsedSec, 0.25, 0, 0.18);
    } else if (this.screen === 'playing' && !this.terminalOpen) {
      if (this.nearMissCooldown > 0) {
        this.nearMissCooldown = Math.max(0, this.nearMissCooldown - realDt);
      }

      // Dramatic 0.15x slow-mo camera tilt-down death sequence -> SIGNAL LOST screen
      if (this.dyingTimer > 0) {
        this.dyingTimer = Math.max(0, this.dyingTimer - realDt);
        this.dyingRoll = Math.min(0.62, this.dyingRoll + realDt * 0.72);
        this.camera.rotation.z = this.dyingRoll;
        this.camera.position.y = Math.max(0.35, this.camera.position.y - realDt * 0.85);
        const slowDt = realDt * 0.15;
        this.arena?.updateDynamicElements(slowDt, this.elapsedSec);
        this.activeSector?.updateDynamicElements(slowDt, this.elapsedSec);
        this.enemies.update(
          slowDt,
          this.elapsedSec,
          this.player.getState(this.chronoEnergy, false, 0.15).position,
          { x: 0, y: 0, z: 0 },
          this.destruction.getActiveCryoHazards()
        );
        this.postProcess.updateUniforms(this.elapsedSec, 0.75, 0, 0.9);
        if (this.dyingTimer <= 0) {
          this.exitPointerLock();
          this.audio.setChronoFactor(0);
          this.setScreenState('dead');
          this.pushHudTelemetry();
        }
      } else {
        // Phase 4 Chrono-Focus Energy Stepping (honors C1 Expanded Capacitor, C2 Deep Dilation, C5 Phase Buffer)
        const maxChrono = this.derivedStats.maxChronoEnergy;
        if (this.emergencyChronoTimer > 0) {
          this.emergencyChronoTimer = Math.max(0, this.emergencyChronoTimer - realDt);
          this.chronoActive = true;
          if (this.emergencyChronoTimer <= 0 && this.chronoEnergy < 14) {
            this.chronoActive = false;
            this.audio.playChronoTransition(false);
          }
        } else if (this.chronoActive) {
          this.chronoEnergy = Math.max(
            0,
            this.chronoEnergy - 24 * this.activeMutatorMods.chronoDrainMult * realDt
          );
          if (this.chronoEnergy <= 0.5) {
            this.chronoEnergy = 0;
            this.chronoActive = false;
            this.audio.playChronoTransition(false);
          }
        } else {
          this.chronoEnergy = Math.min(
            maxChrono,
            this.chronoEnergy + 16 * this.derivedStats.chronoRechargeMult * realDt
          );
        }

        const targetScale = this.chronoActive ? this.derivedStats.chronoTimeScale : 1.0;
        this.timeScale = THREE.MathUtils.damp(this.timeScale, targetScale, 12, realDt);
        this.chronoBlend = THREE.MathUtils.damp(
          this.chronoBlend,
          this.chronoActive ? 1.0 : 0.0,
          10,
          realDt
        );
        this.audio.setChronoFactor(this.chronoBlend);

        let simDt = realDt * this.timeScale;
        if (this.hitstopTimer > 0) {
          this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
          simDt = 0;
        }

        if (this.styleTimer > 0) {
          this.styleTimer = Math.max(0, this.styleTimer - realDt * 0.16);
          if (this.styleTimer === 0) {
            this.styleMultiplier = 1.0;
          }
        }

        if (this.drill.active) {
          this.drill.timeRemaining = Math.max(0, this.drill.timeRemaining - realDt);
          if (Math.floor(this.drill.timeRemaining * 4) !== Math.floor((this.drill.timeRemaining + realDt) * 4)) {
            this.syncConsoleScreen();
          }
          if (this.drill.timeRemaining <= 0) {
            this.completeDrill();
          }
        }

        const input: PlayerInputState = {
          forward: this.inputManager.isActionHeld('MOVE_FORWARD'),
          backward: this.inputManager.isActionHeld('MOVE_BACK'),
          left: this.inputManager.isActionHeld('MOVE_LEFT'),
          right: this.inputManager.isActionHeld('MOVE_RIGHT'),
          sprint: this.inputManager.isActionHeld('SPRINT'),
          sprintJustPressed: this.inputManager.consumeJustPressed('SPRINT'),
          crouch: this.inputManager.isActionHeld('CROUCH_SLIDE'),
          crouchJustPressed: this.inputManager.consumeJustPressed('CROUCH_SLIDE'),
          jumpHeld: this.inputManager.isActionHeld('JUMP'),
          jumpJustPressed: this.inputManager.consumeJustPressed('JUMP'),
        };

        // B6: Overdrive Cascade — activates at S / SS / APEX Style Rank!
        const overdriveNow =
          this.derivedStats.overdriveCascadeActive &&
          (this.director.styleRank === 'S' ||
            this.director.styleRank === 'SS' ||
            this.director.styleRank === 'APEX');
        this.weapons.setOverdriveActive(overdriveNow);

        const activeWeaponCfg = this.weapons.getActiveConfig();
        const activeWeaponState = this.weapons.getActiveState();
        const activeWeaponDerived = this.weapons.getActiveDerivedStats();

        const camMetrics = this.player.update(
          simDt,
          realDt,
          input,
          this.getActiveColliders(),
          this.settings.headbobEnabled,
          this.settings.fov,
          activeWeaponState.adsProgress,
          activeWeaponCfg.adsFovDelta,
          this.camera,
          activeWeaponCfg.adsTargetFov,
          this.settings.screenShakeIntensity
        );

        // Sync Web Audio HRTF 3D Spatial Listener with live FPS camera
        this.camera.getWorldPosition(_rayOrigin);
        this.camera.getWorldDirection(_camForward);
        _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
        this.audio.updateListener(_rayOrigin, _camForward, _camUp);

        const pState = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale);

        // Phase 5 Campaign Orchestrator (Drop-Elevator, Zones, Jump Pads, Void Rewind, Comms)
        this.campaign.update(realDt, pState.position);

        // C3 Thermal Resonance Optics (Chrono-Focus) OR Thermal Recon Optic (ADS) highlights enemies!
        const thermalOn =
          (this.chronoActive && this.derivedStats.thermalOpticsInChrono) ||
          (activeWeaponState.adsProgress > 0.35 && activeWeaponDerived.thermalHighlights);
        this.enemies.setThermalHighlights(thermalOn);

        // Check Momentum Slide / Wall-Run Glass Breach!
        if (this.destruction.checkPlayerBreach(pState.position, pState.velocity, pState.mode)) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.03);
          this.impactPulse = Math.min(0.8, this.impactPulse + 0.35);
          this.player.addTrauma(0.32);
          const pts = Math.round(300 * this.styleMultiplier);
          this.score += pts;
          if (this.drill.active) this.drill.score += pts;
          this.styleMultiplier = Math.min(8, Number((this.styleMultiplier + 0.5).toFixed(1)));
          this.styleTimer = 1.0;
          this.director.addStyleAction('BREACH SLIDE', pts, 'cyan');
        }

        const adsActive = this.inputManager.isActionHeld('ADS');
        const weaponUpdate = this.weapons.update(
          realDt,
          adsActive,
          pState.mode,
          camMetrics.moveBobX,
          camMetrics.moveBobY,
          true
        );
        if (weaponUpdate.shotgunPumpEject) {
          this.pools.spawnShotgunHull(
            weaponUpdate.shotgunPumpEject.ejectWorld,
            weaponUpdate.shotgunPumpEject.ejectRight,
            weaponUpdate.shotgunPumpEject.ejectUp,
            weaponUpdate.shotgunPumpEject.ejectForward,
            pState.velocity
          );
        }

        if (!this.campaign.isElevatorActive()) {
          this.processWeaponFire(realDt);
        } else {
          this.inputManager.consumeJustPressed('FIRE');
          this.inputManager.consumeJustReleased('FIRE');
        }

        // Live Rail-Lance Tactical Rangefinder + Aimed Enemy Detection
        const enemyHitMeshes = this.enemies.getHitMeshes();
        if (enemyHitMeshes.length > 0) {
          this.raycaster.set(_rayOrigin, _camForward);
          this.raycaster.far = 75;
          const eHits = this.raycaster.intersectObjects(enemyHitMeshes, false);
          this.aimedEnemyId =
            eHits.length > 0 ? ((eHits[0].object.userData?.enemyId as string) ?? null) : null;
        } else {
          this.aimedEnemyId = null;
        }

        if (activeWeaponCfg.id === 'rail_lance' && activeWeaponState.adsProgress > 0.35) {
          this.raycaster.set(_rayOrigin, _camForward);
          this.raycaster.far = 140;
          const rHits = this.raycaster.intersectObjects(this.getAllShootableMeshes(), false);
          const visibleHit = rHits.find((h) => h.object.visible && (!h.object.parent || h.object.parent.visible));
          this.adsRangeMeters = visibleHit ? Number(visibleHit.distance.toFixed(1)) : null;
        } else {
          this.adsRangeMeters = null;
        }

        if (simDt > 0) {
          this.arena?.updateDynamicElements(simDt, this.elapsedSec);
          this.activeSector?.updateDynamicElements(simDt, this.elapsedSec);
          this.destruction.update(simDt, this.handleCryoNova);
          this.projectiles.update(simDt, this.getAllShootableMeshes(), this.handleLauncherDetonation);
          this.enemies.update(
            simDt,
            this.elapsedSec,
            pState.position,
            pState.velocity,
            this.destruction.getActiveCryoHazards()
          );
          this.bosses.update(simDt, realDt);
          this.lastPoolCounts = this.pools.update(
            simDt,
            pState.position,
            (val) => {
              this.grantShards(val);
              this.director.registerShardPickupSiphon();
              this.persistActiveSave();
            },
            () => {
              this.grantPrismCores(1);
              this.audio.playPrismCorePickup();
              this.director.addStyleAction('PRISM CORE ACQUIRED +1', 250, 'cyan');
              this.persistActiveSave();
            }
          );
        }

        this.director.update(
          realDt,
          pState.position,
          pState.yaw,
          this.enemies.getAliveCount() + this.bosses.getAliveCount()
        );

        this.postProcess.updateUniforms(
          this.elapsedSec,
          this.chronoBlend,
          camMetrics.speedFactor,
          this.impactPulse
        );
      }
    } else {
      this.postProcess.updateUniforms(this.elapsedSec, 0, 0, 0);
    }

    if (!this.terminalOpen) {
      const renderScene =
        this.screen === 'title' && !this.benchmarkActive ? this.menuDiorama.scene : this.scene;
      this.postProcess.render(renderScene, this.camera);

      if (this.benchmarkActive) {
        if (this.renderer.info.render.calls > this.benchmarkPeakDrawCalls) {
          this.benchmarkPeakDrawCalls = this.renderer.info.render.calls;
        }
        if (this.renderer.info.render.triangles > this.benchmarkPeakTriangles) {
          this.benchmarkPeakTriangles = this.renderer.info.render.triangles;
        }
      }

      // Zero-React-churn 2D Canvas Overlay for Floating Damage Numbers, Enemy HP bars & 3D Objective Waypoints
      const overlaySnapshots = this.enemies.getHudOverlaySnapshots(
        this.aimedEnemyId,
        this.elapsedSec,
        this.getActiveProfile().level
      );
      this.combatOverlay.render(
        realDt,
        this.camera,
        overlaySnapshots,
        this.settings.damageNumbersEnabled,
        this.screen === 'playing' &&
          !this.benchmarkActive &&
          this.dyingTimer <= 0 &&
          !endingState?.active,
        this.campaign.getActiveWaypoint()
      );
    }

    this.hudSyncAccum += realDt;
    if (this.hudSyncAccum >= 0.05) {
      this.hudSyncAccum = 0;
      this.pushHudTelemetry();
    }

    this.profilerSyncAccum += realDt;
    if (this.profilerSyncAccum >= 0.16) {
      this.profilerSyncAccum = 0;
      this.pushProfilerStats(rawDt * 1000);
    }

    this.scheduleNextFrame();
  };

  private pushHudTelemetry(): void {
    const pState = this.player.getState(this.chronoEnergy, this.chronoActive, this.timeScale);
    const wCfg = this.weapons.getActiveConfig();
    const wSt = this.weapons.getActiveState();
    const wDerived = this.weapons.getActiveDerivedStats();
    const profile = this.getActiveProfile();
    const targets = this.getActiveTargets();
    const aliveCount = targets.filter((t) => t.data.alive).length;

    const nowMs = performance.now();
    this.styleFeed = this.styleFeed.filter((ev) => nowMs - ev.createdAt < 2800);

    let interactPrompt: string | null = null;
    if (this.screen === 'playing' && !this.terminalOpen && this.dyingTimer <= 0) {
      if (this.currentSectorId > 0) {
        const nearest = this.campaign.getNearestInteractable(pState.position);
        if (nearest) {
          interactPrompt = nearest.prompt;
        }
      } else if (this.isNearConsole()) {
        interactPrompt = this.director.waveActive
          ? '[E] SELECT BOUNTY CONTRACT / RESTART SIMULATION'
          : '[E] ACCESS COMBAT DEPLOYMENT CONSOLE';
      } else if (!this.director.waveActive && aliveCount === 0 && targets.length > 0) {
        interactPrompt = '[E] LAUNCH 5-WAVE TACTICAL SIMULATION';
      }
    }

    const overdriveActive =
      this.derivedStats.overdriveCascadeActive &&
      (this.director.styleRank === 'S' ||
        this.director.styleRank === 'SS' ||
        this.director.styleRank === 'APEX');

    const activeBossBar =
      this.bosses.getPrimaryHealthBarState() ?? this.enemies.getActiveBossBarState();
    const campaignHud = this.campaign.getHUDState(activeBossBar);
    const goldenVisorEnabled =
      this.saveData.goldenVisorEnabled &&
      (this.saveData.goldenVisorUnlocked || this.saveData.sandboxOverride);
    const activeMutators = this.activeMutatorMods.mutators;
    const bountyActive = Boolean(this.activeBountyConfig?.enabled);

    this.onHudUpdate({
      screen: this.screen,
      pointerLocked: this.pointerLocked,
      weaponId: wCfg.id,
      weaponName: wCfg.name,
      weaponDesignation: wCfg.designation,
      weaponRole: wCfg.role,
      crosshairStyle: wCfg.crosshairStyle,
      ammo: wSt.ammo,
      magSize: wDerived.magSize,
      reserve: wSt.reserve,
      isReloading: wSt.isReloading,
      reloadProgress: wSt.reloadProgress,
      adsProgress: wSt.adsProgress,
      railCharge: wSt.chargeLevel,
      adsRangeMeters: this.adsRangeMeters,
      crosshairSpread: wSt.spreadCurrent,
      arsenalSlots: this.weapons.getArsenalSlotsHUD(),
      chronoEnergy: this.chronoEnergy,
      chronoMaxEnergy: this.derivedStats.maxChronoEnergy,
      chronoActive: this.chronoActive,
      movementMode: pState.mode,
      speedMps: pState.speed,
      shield: this.director.shield,
      maxShield: this.director.maxShield,
      health: this.director.health,
      maxHealth: this.director.maxHealth,
      shieldBrokenFlash: this.director.shieldBrokenFlash,
      damageIndicatorAngle: this.director.damageIndicatorAngle,
      damageIndicatorAlpha: this.director.damageIndicatorAlpha,
      score: this.drill.active ? this.drill.score : this.score,
      styleRank: this.director.styleRank,
      stylePoints: Math.round(this.director.stylePoints),
      styleRankProgress: this.director.styleRankProgress,
      shardDropMultiplier: this.director.shardDropMultiplier,
      styleMultiplier: this.styleMultiplier,
      styleTimer: this.styleTimer,
      resonanceShards: profile.resonanceShards,
      prismCores: profile.prismCores,
      sessionXP: profile.xp,
      operativeLevel: profile.level,
      operativeXp: profile.xp,
      operativeXpToNext: xpForNextLevel(profile.level),
      unspentSkillPoints: getAvailableSkillPoints(profile),
      levelUpBanner: this.levelUpBanner,
      levelUpFlash: this.levelUpFlash,
      overdriveCascadeActive: overdriveActive,
      airDashUnlocked: this.derivedStats.airDashUnlocked,
      airDashCooldownRatio: this.player.getAirDashCooldownRatio(),
      kineticSlamUnlocked: this.derivedStats.kineticSlamUnlocked,
      activeContractId: this.director.activeContractId,
      activeWeaponMark: wDerived.romanLevel,
      activeWeaponCore: wDerived.equipped.core,
      terminalOpen: this.terminalOpen,
      sandboxOverride: this.saveData.sandboxOverride,
      waveActive: this.director.waveActive,
      waveNumber: this.director.waveNumber,
      waveName: this.director.waveName,
      waveEnemiesRemaining: this.enemies.getAliveCount() + this.bosses.getAliveCount(),
      waveEnemiesTotal: this.director.waveEnemiesTotal,
      waveIntermissionSec: this.director.waveIntermissionSec,
      waveBannerText: this.director.waveBannerText,
      waveBannerSubtext: this.director.waveBannerSubtext,
      compassBlips: [
        ...this.enemies.getCompassBlips(pState.position, pState.yaw),
        ...this.bosses.getCompassBlips(pState.position, pState.yaw),
      ],
      playerYaw: pState.yaw,
      targetsRemaining: aliveCount,
      targetsTotal: targets.length,
      hitmarkerType: this.hitmarkerType,
      hitmarkerTimer: this.hitmarkerTimer,
      interactPrompt: formatDynamicPrompt(
        interactPrompt,
        this.inputManager.getActionDisplayKey('INTERACT')
      ),
      styleFeed: [...this.styleFeed],
      drill: { ...this.drill },
      deathSummary: this.director.deathSummary,
      muted: this.audio.isMuted(),
      campaign: campaignHud,
      goldenVisorEnabled,
      neuralOverloadActive: this.derivedStats.neuralOverloadActive,
      activeMutators,
      bountyActive,
      bountyRewardMultiplier: this.activeMutatorMods.rewardMultiplier,
      endlessModeActive: this.director.endlessModeActive,
      endlessBestWave: this.saveData.endlessBestWave,
      endlessHighScore: this.saveData.endlessHighScore,
      nextEndlessBossWave: getNextEndlessBossWave(this.director.waveNumber),
      musicTrackToast: this.musicTrackToast ? { ...this.musicTrackToast } : null,
      benchmarkRunning: this.benchmarkActive,
      benchmarkProgress: this.benchmarkActive
        ? Math.min(1, this.benchmarkElapsed / Math.max(1, this.benchmarkDuration))
        : 0,
    });
  }

  private pushProfilerStats(frameTimeMs: number): void {
    const roundedFps = Math.round(this.smoothedFps);
    this.fpsHistory.push(roundedFps);
    if (this.fpsHistory.length > 36) this.fpsHistory.shift();
    const dCounts = this.destruction.getCounts();
    const profile = this.getActiveProfile();
    const wDerived = this.weapons.getActiveDerivedStats();
    const campaignHud = this.campaign.getHUDState(null);
    const primaryBoss = this.bosses.getPrimaryTelemetry();

    this.onProfilerUpdate({
      fps: roundedFps,
      frameTimeMs: Number(frameTimeMs.toFixed(1)),
      fpsHistory: [...this.fpsHistory],
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      activeShards: this.lastPoolCounts.activeShards,
      activeDebrisAndGlass: this.lastPoolCounts.activeDebrisAndGlass,
      activeCasings: this.lastPoolCounts.activeCasings,
      activeTracers: this.lastPoolCounts.activeTracers,
      activeDecals: this.lastPoolCounts.activeDecals,
      destroyedProps: dCounts.destroyed,
      totalDestructibles: dCounts.total,
      activeEnemies: this.enemies.getAliveCount() + this.bosses.getAliveCount(),
      activeEnemyProjectiles: this.enemies.getActiveProjectileCount(),
      aiUpdateMs: Number(this.enemies.getLastAiUpdateMs().toFixed(2)),
      waveNumber: this.director.waveNumber,
      styleRank: this.director.styleRank,
      sessionXP: profile.xp,
      resonanceShards: profile.resonanceShards,
      operativeLevel: profile.level,
      prismCores: profile.prismCores,
      activeSkillsCount: profile.unlockedSkills.length,
      activeWeaponMark: wDerived.romanLevel,
      activeWeaponCore: wDerived.equipped.core,
      sandboxOverride: this.saveData.sandboxOverride,
      qualityTier: this.settings.preset,
      gpuRenderer: this.gpuRenderer,
      isSoftwareGl: this.isSoftwareGl,
      activeSectorId: this.currentSectorId,
      activeSectorCode: campaignHud.sectorCode,
      activeZoneProgress:
        this.currentSectorId === 0
          ? this.director.endlessModeActive
            ? `ENDLESS W${String(this.director.waveNumber).padStart(2, '0')}`
            : 'SANDBOX'
          : `ZONE 0${campaignHud.zoneIndex} / 0${campaignHud.zoneTotal}`,
      discoveredLogsCount: this.saveData.discoveredLogs.length,
      activeBossId: primaryBoss ? primaryBoss.bossId : null,
      activeBossPhase: primaryBoss ? `P${primaryBoss.phase}/${primaryBoss.totalPhases}` : null,
      activeBossStaggerPct: primaryBoss ? Math.round(primaryBoss.stagger) : 0,
      activeMutators: [...this.activeMutatorMods.mutators],
      activeMusicTheme: this.music.getThemeDef().title,
      activeMusicLayer: this.music.getCurrentIntensity(),
      resolutionScale: this.settings.resolutionScale,
      benchmarkRunning: this.benchmarkActive,
      benchmarkProgress: this.benchmarkActive
        ? Math.min(1, this.benchmarkElapsed / Math.max(1, this.benchmarkDuration))
        : 0,
      lastBenchmarkReport: this.lastBenchmarkReport ? { ...this.lastBenchmarkReport } : null,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.frameHandle);
    clearTimeout(this.frameHandle);
    this.unbindEvents();
    this.exitPointerLock();

    this.combatOverlay.dispose();
    this.bosses.clearAll();
    this.enemies.dispose();
    this.weapons.dispose();
    this.projectiles.dispose();
    this.destruction.dispose();
    this.pools.dispose();
    this.arena?.dispose();
    this.activeSector?.dispose();
    this.menuDiorama.dispose();
    this.textures.dispose();
    this.postProcess.dispose();
    this.envRT.dispose();
    this.music.dispose();
    this.audio.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
