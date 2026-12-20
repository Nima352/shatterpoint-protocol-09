import { useEffect, useRef, useState } from 'react';
import type {
  GameScreenState,
  GraphicsSettings,
  HUDTelemetry,
  ProfilerStats,
  WeaponId,
} from './types/game';
import type { EndingType, SectorId } from './types/campaign';
import type { BountyMutatorId } from './types/boss';
import type {
  ContractTierId,
  DerivedCombatStats,
  PlayerProfile,
  SaveDataV1,
} from './types/progression';
import { GameEngine, type EngineArchitectureSpecs } from './game/GameEngine';
import { DIORAMA_MOODS, type DioramaMood } from './game/MenuDiorama';
import { formatInputCode, type ActionId, type KeybindMap } from './game/InputManager';
import { createSandboxProfile, loadSaveFromStorage } from './game/rpg/SaveManager';
import {
  CONTRACT_DEFINITIONS,
  CONTRACT_ORDER,
  computeDerivedCombatStats,
  getAvailableSkillPoints,
  xpForNextLevel,
} from './game/rpg/ProgressionSystem';
import {
  BOUNTY_MUTATOR_ORDER,
  createBountyContractConfig,
} from './game/endgame/BountyAndEndless';
import { MainMenu } from './ui/MainMenu';
import { HUD } from './ui/HUD';
import { SettingsModal, type SettingsTabId } from './ui/SettingsModal';
import { ControlsModal } from './ui/ControlsModal';
import { ProfilerOverlay } from './ui/ProfilerOverlay';
import { TacticalTerminalModal, type TerminalTabId } from './ui/TacticalTerminalModal';
import { CampaignMapModal, type SectorDeployOptions } from './ui/CampaignMapModal';
import { EndingCinematicOverlay } from './ui/EndingCinematicOverlay';
import { BootPreloader, type BootStepItem } from './ui/BootPreloader';
import { ArchitectureModal } from './ui/ArchitectureModal';

const INITIAL_SAVE: SaveDataV1 = loadSaveFromStorage();
const INITIAL_ACTIVE_PROFILE: PlayerProfile = INITIAL_SAVE.sandboxOverride
  ? createSandboxProfile(INITIAL_SAVE.profile.telemetry)
  : INITIAL_SAVE.profile;
const INITIAL_DERIVED: DerivedCombatStats = computeDerivedCombatStats(
  INITIAL_ACTIVE_PROFILE,
  INITIAL_SAVE.sector04Choice
);

const INITIAL_HUD: HUDTelemetry = {
  screen: 'title',
  pointerLocked: false,
  weaponId: 'vx47_carbine',
  weaponName: 'VX-47 PULSE CARBINE',
  weaponDesignation: 'CARBINE // FULL-AUTO',
  weaponRole: 'Tactical Holo Assault',
  crosshairStyle: 'classic',
  ammo: INITIAL_DERIVED.weapons.vx47_carbine.magSize,
  magSize: INITIAL_DERIVED.weapons.vx47_carbine.magSize,
  reserve: INITIAL_DERIVED.weapons.vx47_carbine.reserveMax,
  isReloading: false,
  reloadProgress: 0,
  adsProgress: 0,
  railCharge: 0,
  adsRangeMeters: null,
  crosshairSpread: 0.019,
  arsenalSlots: [
    {
      id: 'k9_spectre',
      slot: 1,
      shortName: 'K-9',
      ammo: 15,
      magSize: 15,
      accentColor: '#00F0FF',
      unlocked: INITIAL_ACTIVE_PROFILE.weapons.k9_spectre.unlocked,
      romanLevel: INITIAL_DERIVED.weapons.k9_spectre.romanLevel,
      coreMod: INITIAL_ACTIVE_PROFILE.weapons.k9_spectre.equipped.core,
    },
    {
      id: 'vx47_carbine',
      slot: 2,
      shortName: 'VX-47',
      ammo: 30,
      magSize: 30,
      accentColor: '#FF1E42',
      unlocked: INITIAL_ACTIVE_PROFILE.weapons.vx47_carbine.unlocked,
      romanLevel: INITIAL_DERIVED.weapons.vx47_carbine.romanLevel,
      coreMod: INITIAL_ACTIVE_PROFILE.weapons.vx47_carbine.equipped.core,
    },
    {
      id: 'm88_shardbreaker',
      slot: 3,
      shortName: 'M88',
      ammo: 8,
      magSize: 8,
      accentColor: '#FFB800',
      unlocked: INITIAL_ACTIVE_PROFILE.weapons.m88_shardbreaker.unlocked,
      romanLevel: INITIAL_DERIVED.weapons.m88_shardbreaker.romanLevel,
      coreMod: INITIAL_ACTIVE_PROFILE.weapons.m88_shardbreaker.equipped.core,
    },
    {
      id: 'rail_lance',
      slot: 4,
      shortName: 'RAIL-IV',
      ammo: 5,
      magSize: 5,
      accentColor: '#00F0FF',
      unlocked: INITIAL_ACTIVE_PROFILE.weapons.rail_lance.unlocked,
      romanLevel: INITIAL_DERIVED.weapons.rail_lance.romanLevel,
      coreMod: INITIAL_ACTIVE_PROFILE.weapons.rail_lance.equipped.core,
    },
    {
      id: 'prism_launcher',
      slot: 5,
      shortName: 'PRISM-4',
      ammo: 4,
      magSize: 4,
      accentColor: '#FF1E42',
      unlocked: INITIAL_ACTIVE_PROFILE.weapons.prism_launcher.unlocked,
      romanLevel: INITIAL_DERIVED.weapons.prism_launcher.romanLevel,
      coreMod: INITIAL_ACTIVE_PROFILE.weapons.prism_launcher.equipped.core,
    },
  ],
  chronoEnergy: INITIAL_DERIVED.maxChronoEnergy,
  chronoMaxEnergy: INITIAL_DERIVED.maxChronoEnergy,
  chronoActive: false,
  movementMode: 'idle',
  speedMps: 0,
  shield: INITIAL_DERIVED.maxShield,
  maxShield: INITIAL_DERIVED.maxShield,
  health: INITIAL_DERIVED.maxHealth,
  maxHealth: INITIAL_DERIVED.maxHealth,
  shieldBrokenFlash: 0,
  damageIndicatorAngle: null,
  damageIndicatorAlpha: 0,
  score: 0,
  styleRank: 'D',
  stylePoints: 0,
  styleRankProgress: 0,
  shardDropMultiplier: 1.0,
  styleMultiplier: 1.0,
  styleTimer: 0,
  resonanceShards: INITIAL_ACTIVE_PROFILE.resonanceShards,
  prismCores: INITIAL_ACTIVE_PROFILE.prismCores,
  sessionXP: INITIAL_ACTIVE_PROFILE.xp,
  operativeLevel: INITIAL_ACTIVE_PROFILE.level,
  operativeXp: INITIAL_ACTIVE_PROFILE.xp,
  operativeXpToNext: xpForNextLevel(INITIAL_ACTIVE_PROFILE.level),
  unspentSkillPoints: getAvailableSkillPoints(INITIAL_ACTIVE_PROFILE),
  levelUpBanner: null,
  levelUpFlash: 0,
  overdriveCascadeActive: false,
  airDashUnlocked: INITIAL_DERIVED.airDashUnlocked,
  airDashCooldownRatio: 1,
  kineticSlamUnlocked: INITIAL_DERIVED.kineticSlamUnlocked,
  activeContractId: 'standard',
  activeWeaponMark: INITIAL_DERIVED.weapons.vx47_carbine.romanLevel,
  activeWeaponCore: INITIAL_ACTIVE_PROFILE.weapons.vx47_carbine.equipped.core,
  terminalOpen: false,
  sandboxOverride: INITIAL_SAVE.sandboxOverride,
  waveActive: false,
  waveNumber: 0,
  waveName: 'ATRIUM SANDBOX',
  waveEnemiesRemaining: 0,
  waveEnemiesTotal: 0,
  waveIntermissionSec: 0,
  waveBannerText: null,
  waveBannerSubtext: null,
  compassBlips: [],
  playerYaw: 0,
  targetsRemaining: 20,
  targetsTotal: 20,
  hitmarkerType: 'none',
  hitmarkerTimer: 0,
  interactPrompt: null,
  styleFeed: [],
  drill: {
    active: false,
    timeRemaining: 60,
    duration: 60,
    targetsDestroyed: 0,
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    score: 0,
    bestScore: INITIAL_ACTIVE_PROFILE.telemetry.bestDrillScore,
    completedSnapshot: null,
  },
  deathSummary: null,
  muted: false,
  campaign: {
    sectorId: 0,
    sectorCode: 'SECTOR 00',
    sectorName: 'PROVING ATRIUM',
    depthMeters: 0,
    zoneIndex: 0,
    zoneTotal: 0,
    zoneName: 'SANDBOX ATRIUM',
    objectiveTitle: 'PROVING ATRIUM SANDBOX',
    objectiveDetail: 'Access central console [E] for Tactical Simulation or Contracts.',
    elevatorActive: false,
    elevatorDepthMeters: 0,
    elevatorStatusText: null,
    holdoutTimerSec: 0,
    sector04Choice: INITIAL_SAVE.sector04Choice,
    choiceChamberActive: false,
    endingNexusActive: false,
    blackoutConsoleUnlocked: INITIAL_SAVE.discoveredLogs.length >= 6,
    bossBar: null,
    activeComms: null,
    endingCinematic: null,
    discoveredLogsCount: INITIAL_SAVE.discoveredLogs.length,
    sectorCompleteBanner: null,
    chronoRewindFlash: 0,
    choiceFlashColor: 'none',
    choiceFlashAlpha: 0,
  },
  goldenVisorEnabled:
    INITIAL_SAVE.goldenVisorEnabled &&
    (INITIAL_SAVE.goldenVisorUnlocked || INITIAL_SAVE.sandboxOverride),
  neuralOverloadActive: INITIAL_DERIVED.neuralOverloadActive,
  activeMutators: [],
  bountyActive: false,
  bountyRewardMultiplier: 1.0,
  endlessModeActive: false,
  endlessBestWave: INITIAL_SAVE.endlessBestWave,
  endlessHighScore: INITIAL_SAVE.endlessHighScore,
  nextEndlessBossWave: 5,
  musicTrackToast: null,
  benchmarkRunning: false,
  benchmarkProgress: 0,
};

const INITIAL_PROFILER: ProfilerStats = {
  fps: 60,
  frameTimeMs: 16.6,
  fpsHistory: [60],
  drawCalls: 0,
  triangles: 0,
  activeShards: 0,
  activeDebrisAndGlass: 0,
  activeCasings: 0,
  activeTracers: 0,
  activeDecals: 0,
  destroyedProps: 0,
  totalDestructibles: 30,
  activeEnemies: 0,
  activeEnemyProjectiles: 0,
  aiUpdateMs: 0,
  waveNumber: 0,
  styleRank: 'D',
  sessionXP: INITIAL_ACTIVE_PROFILE.xp,
  resonanceShards: INITIAL_ACTIVE_PROFILE.resonanceShards,
  operativeLevel: INITIAL_ACTIVE_PROFILE.level,
  prismCores: INITIAL_ACTIVE_PROFILE.prismCores,
  activeSkillsCount: INITIAL_ACTIVE_PROFILE.unlockedSkills.length,
  activeWeaponMark: INITIAL_DERIVED.weapons.vx47_carbine.romanLevel,
  activeWeaponCore: INITIAL_ACTIVE_PROFILE.weapons.vx47_carbine.equipped.core,
  sandboxOverride: INITIAL_SAVE.sandboxOverride,
  qualityTier: INITIAL_SAVE.settings.preset,
  gpuRenderer: 'Initializing WebGL2...',
  isSoftwareGl: false,
  activeSectorId: 0,
  activeSectorCode: 'SECTOR 00',
  activeZoneProgress: 'SANDBOX',
  discoveredLogsCount: INITIAL_SAVE.discoveredLogs.length,
  activeBossId: null,
  activeBossPhase: null,
  activeBossStaggerPct: 0,
  activeMutators: [],
  activeMusicTheme: 'MONOLITH RESONANCE',
  activeMusicLayer: 0,
  resolutionScale: INITIAL_SAVE.settings.resolutionScale,
  benchmarkRunning: false,
  benchmarkProgress: 0,
  lastBenchmarkReport: null,
};

function shouldSkipBootPreloader(): boolean {
  try {
    const p = new URLSearchParams(window.location.search);
    return (
      p.get('skipBoot') === '1' ||
      p.get('autostart') === '1' ||
      p.get('map') === '1' ||
      p.get('settings') === '1' ||
      p.get('arch') === '1' ||
      p.get('benchmark') === '1' ||
      p.has('terminal') ||
      p.has('sector') ||
      p.has('ending')
    );
  } catch {
    return false;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [screen, setScreen] = useState<GameScreenState>('title');
  const [hud, setHud] = useState<HUDTelemetry>(INITIAL_HUD);
  const [profiler, setProfiler] = useState<ProfilerStats>(INITIAL_PROFILER);
  const [settings, setSettings] = useState<GraphicsSettings>(INITIAL_SAVE.settings);
  const [keybinds, setKeybinds] = useState<KeybindMap>(INITIAL_SAVE.keybinds);
  const [dioramaMood, setDioramaMood] = useState<DioramaMood>(DIORAMA_MOODS[0]);

  const [profile, setProfile] = useState<PlayerProfile>(INITIAL_ACTIVE_PROFILE);
  const [saveData, setSaveData] = useState<SaveDataV1>(INITIAL_SAVE);
  const [derivedStats, setDerivedStats] = useState<DerivedCombatStats>(INITIAL_DERIVED);

  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('video');
  const [showControls, setShowControls] = useState(false);
  const [showArchitecture, setShowArchitecture] = useState(false);
  const [archSpecs, setArchSpecs] = useState<EngineArchitectureSpecs | null>(null);
  const [showProfiler, setShowProfiler] = useState(false);
  const [showContractModal, setShowContractModal] = useState(false);
  const [showCampaignMap, setShowCampaignMap] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalInitialTab, setTerminalInitialTab] = useState<TerminalTabId>('skills');
  const [keybindCaptureActive, setKeybindCaptureActive] = useState(false);
  const [webglContextLost, setWebglContextLost] = useState(false);

  const [bootDone, setBootDone] = useState<boolean>(() => shouldSkipBootPreloader());
  const [bootFading, setBootFading] = useState(false);
  const [bootProgress, setBootProgress] = useState(0.18);
  const [bootSteps, setBootSteps] = useState<BootStepItem[]>([
    {
      id: 'webgl',
      label: 'INITIALIZING WEBGL2 CONTEXT & PMREM IBL',
      detail: 'STAGE 01',
      done: false,
    },
    {
      id: 'pbr',
      label: 'SYNTHESIZING PROCEDURAL PBR TEXTURES & NORMAL MAPS',
      detail: 'STAGE 02',
      done: false,
    },
    {
      id: 'audio',
      label: 'PRIMING 3D HRTF CONVOLUTION & 10-THEME SYNTH DSP',
      detail: 'STAGE 03',
      done: false,
    },
    {
      id: 'diorama',
      label: 'ASSEMBLING LIVE 3D FORGED WEAPON DIORAMA',
      detail: 'STAGE 04',
      done: false,
    },
  ]);

  // Mount WebGL2 GameEngine once inside isolated ref container with genuine async Boot Preloader milestones
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const skipBoot = shouldSkipBootPreloader();
    let cancelled = false;
    let bootTimers: number[] = [];

    const mountEngine = () => {
      if (cancelled) return;
      const engine = new GameEngine(container, {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onProfilerUpdate: (nextStats) => setProfiler(nextStats),
        onScreenChange: (nextScreen) => setScreen(nextScreen),
        onProfileChange: (nextProfile, nextSave, nextDerived) => {
          setProfile(nextProfile);
          setSaveData(nextSave);
          setDerivedStats(nextDerived);
        },
        onTerminalToggle: (open) => {
          setTerminalOpen(open);
          if (open) {
            setShowSettings(false);
            setShowControls(false);
            setShowArchitecture(false);
            setShowContractModal(false);
            setShowCampaignMap(false);
          }
        },
        onOpenContractSelector: () => {
          setShowContractModal(true);
        },
        onWebGLContextChange: (lost) => {
          setWebglContextLost(lost);
        },
        onKeybindsChange: (nextBinds) => {
          setKeybinds(nextBinds);
        },
        onDioramaMoodChange: (nextMood) => {
          setDioramaMood(nextMood);
        },
      });
      engineRef.current = engine;
      setKeybinds(engine.getKeybinds());
      setDioramaMood(engine.getMenuDioramaMood());
      setArchSpecs(engine.getArchitectureSpecs());
      engine.start();

      const params = new URLSearchParams(window.location.search);
      if (params.get('sandbox') === '1' && !engine.getSaveData().sandboxOverride) {
        engine.toggleSandboxOverride();
      }
      if (params.get('profiler') === '1') {
        setShowProfiler(true);
      }
      if (params.get('map') === '1') {
        setShowCampaignMap(true);
      }
      if (params.get('settings') === '1') {
        const sTab = params.get('settingsTab');
        if (sTab === 'video' || sTab === 'audio' || sTab === 'controls' || sTab === 'gameplay') {
          setSettingsInitialTab(sTab);
        }
        setShowSettings(true);
      }
      if (params.get('arch') === '1') {
        setArchSpecs(engine.getArchitectureSpecs());
        setShowArchitecture(true);
      }

      const sectorParam = params.get('sector');
      const skipElevator = params.get('skipElevator') === '1';
      const jumpToBoss = params.get('boss') === '1';
      const bossPhaseRaw = Number(params.get('bossPhase') || '1');
      const initialBossPhase = (
        bossPhaseRaw === 2 ? 2 : bossPhaseRaw === 3 ? 3 : 1
      ) as 1 | 2 | 3;
      const startEndless = params.get('endless') === '1';
      const endlessStartWave = Math.max(1, Number(params.get('endlessWave') || '1') || 1);
      const mutatorsParam = params.get('mutators') || '';
      const parsedMutators = mutatorsParam
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s): s is BountyMutatorId =>
          (BOUNTY_MUTATOR_ORDER as string[]).includes(s)
        )
        .slice(0, 3);
      const bountyParam = params.get('bounty') === '1';

      const endingParam = params.get('ending') as EndingType | null;
      if (endingParam === 'SHATTER' || endingParam === 'OVERRIDE' || endingParam === 'BLACKOUT') {
        engine.triggerEndingPreview(endingParam);
      } else if (params.get('benchmark') === '1') {
        setShowProfiler(true);
        const benchSec = Number(params.get('benchSec') || '10') || 10;
        engine.startBenchmark(benchSec);
      } else if (sectorParam !== null) {
        const parsedSector = Number(sectorParam);
        if (Number.isInteger(parsedSector) && parsedSector >= 0 && parsedSector <= 6) {
          engine.loadSector(parsedSector as SectorId, {
            autoPlay: params.get('autostart') === '1',
            skipElevator,
            requestLock: false,
            jumpToBoss,
            initialBossPhase,
            startEndless,
            endlessMutators: parsedMutators,
            endlessStartWave,
            bountyConfig:
              bountyParam && parsedSector > 0
                ? createBountyContractConfig(parsedSector as SectorId, true, parsedMutators)
                : undefined,
          });
        }
      } else if (params.get('autostart') === '1') {
        if (startEndless) {
          engine.startEndlessProtocol(parsedMutators, endlessStartWave, false);
        } else {
          engine.enterArena(false);
          const contractParam = params.get('contract');
          if (contractParam === 'bounty_t2' || contractParam === 'bounty_t3') {
            engine.startCombatSimulation(contractParam);
          } else if (params.get('wave') === '1') {
            engine.startCombatSimulation('standard');
          }
        }
      }

      const termParam = params.get('terminal');
      if (
        termParam === 'skills' ||
        termParam === 'forge' ||
        termParam === 'dossier' ||
        termParam === 'intel'
      ) {
        setTerminalInitialTab(termParam);
        engine.openTerminal();
      }

      if (!skipBoot) {
        setBootProgress(0.76);
        setBootSteps((prev) =>
          prev.map((s) =>
            s.id === 'webgl' || s.id === 'pbr' || s.id === 'audio' ? { ...s, done: true } : s
          )
        );
        bootTimers.push(
          window.setTimeout(() => {
            if (cancelled) return;
            setBootProgress(1.0);
            setBootSteps((prev) => prev.map((s) => ({ ...s, done: true })));
            setBootFading(true);
            bootTimers.push(
              window.setTimeout(() => {
                if (!cancelled) setBootDone(true);
              }, 300)
            );
          }, 180)
        );
      }
    };

    if (skipBoot) {
      mountEngine();
    } else {
      setBootProgress(0.38);
      setBootSteps((prev) =>
        prev.map((s) => (s.id === 'webgl' ? { ...s, done: true } : s))
      );
      const raf1 = requestAnimationFrame(() => {
        const raf2 = requestAnimationFrame(() => {
          mountEngine();
        });
        bootTimers.push(raf2);
      });
      bootTimers.push(raf1);
    }

    return () => {
      cancelled = true;
      for (const id of bootTimers) {
        clearTimeout(id);
        cancelAnimationFrame(id);
      }
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  // Global keyboard shortcuts honoring dynamic Keybinds for Profiler, Title Start, Death Redeploy & Modal ESC
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (keybindCaptureActive) return;

      if (e.code === keybinds.TOGGLE_PROFILER) {
        e.preventDefault();
        setShowProfiler((prev) => !prev);
        return;
      }

      if (showArchitecture && e.code === 'Escape') {
        e.preventDefault();
        setShowArchitecture(false);
        return;
      }
      if (showCampaignMap && e.code === 'Escape') {
        e.preventDefault();
        setShowCampaignMap(false);
        return;
      }
      if (showContractModal && e.code === 'Escape') {
        e.preventDefault();
        setShowContractModal(false);
        return;
      }
      if (showSettings && e.code === 'Escape') {
        e.preventDefault();
        setShowSettings(false);
        return;
      }
      if (showControls && e.code === 'Escape') {
        e.preventDefault();
        setShowControls(false);
        return;
      }

      if (screen === 'dead' && e.code === keybinds.RELOAD) {
        e.preventDefault();
        engineRef.current?.redeployAfterDeath();
        return;
      }

      if (
        bootDone &&
        screen === 'title' &&
        !showSettings &&
        !showControls &&
        !showArchitecture &&
        !showCampaignMap &&
        !terminalOpen
      ) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur?.();
          engineRef.current?.triggerTitleLaunchSurge(() => {
            engineRef.current?.continueCampaign(true);
          });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bootDone,
    screen,
    showSettings,
    showControls,
    showArchitecture,
    showContractModal,
    showCampaignMap,
    terminalOpen,
    keybindCaptureActive,
    keybinds,
  ]);

  const handleSettingsChange = (next: GraphicsSettings) => {
    setSettings(next);
    engineRef.current?.applyGraphicsSettings(next, true);
  };

  const handleRebindAction = (action: ActionId, code: string) => {
    const updated = engineRef.current?.rebindAction(action, code);
    if (updated) setKeybinds(updated);
  };

  const handleResetKeybinds = () => {
    const updated = engineRef.current?.resetKeybinds();
    if (updated) setKeybinds(updated);
  };

  const handleKeybindCaptureChange = (capturing: boolean) => {
    setKeybindCaptureActive(capturing);
    engineRef.current?.setKeybindCaptureActive(capturing);
  };

  const handleContinueCampaign = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setShowSettings(false);
    setShowControls(false);
    setShowArchitecture(false);
    setShowCampaignMap(false);
    engineRef.current?.triggerTitleLaunchSurge(() => {
      engineRef.current?.continueCampaign(true);
    });
  };

  const handleDeploySector = (sectorId: SectorId, options?: SectorDeployOptions) => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setShowSettings(false);
    setShowControls(false);
    setShowArchitecture(false);
    setShowCampaignMap(false);
    engineRef.current?.loadSector(sectorId, {
      autoPlay: true,
      requestLock: true,
      bountyConfig: options?.bountyConfig,
      startEndless: options?.endless,
      endlessMutators: options?.endlessMutators,
    });
  };

  const handleEnterArena = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setShowSettings(false);
    setShowControls(false);
    setShowArchitecture(false);
    setShowCampaignMap(false);
    engineRef.current?.triggerTitleLaunchSurge(() => {
      engineRef.current?.enterArena(true);
    });
  };

  const handleOpenSettings = (tab: SettingsTabId = 'video') => {
    setSettingsInitialTab(tab);
    setShowControls(false);
    setShowArchitecture(false);
    setShowSettings(true);
  };

  const handleOpenArchitecture = () => {
    setShowSettings(false);
    setShowControls(false);
    setArchSpecs(engineRef.current?.getArchitectureSpecs() ?? null);
    setShowArchitecture(true);
  };

  const handleRunBenchmark = () => {
    setShowArchitecture(false);
    setShowSettings(false);
    setShowControls(false);
    setShowCampaignMap(false);
    setShowProfiler(true);
    engineRef.current?.startBenchmark(10);
  };

  const handleResume = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setShowSettings(false);
    setShowControls(false);
    setShowArchitecture(false);
    setShowContractModal(false);
    setShowCampaignMap(false);
    engineRef.current?.resumeGame();
  };

  const handleSwitchWeapon = (id: WeaponId) => {
    engineRef.current?.switchWeapon(id);
  };

  const handleOpenTerminal = (tab: TerminalTabId = 'skills') => {
    setTerminalInitialTab(tab);
    engineRef.current?.openTerminal();
  };

  const handleDeployContract = (contractId: ContractTierId) => {
    setShowContractModal(false);
    engineRef.current?.startCombatSimulation(contractId);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#07080C]">
      {/* Isolated WebGL2 Viewport Container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* REAL ASYNC SWISS-BRUTALIST BOOT PRELOADER */}
      {!bootDone && (
        <BootPreloader steps={bootSteps} progress={bootProgress} fadingOut={bootFading} />
      )}

      {/* TITLE SCREEN OVER LIVE 3D TITLE DIORAMA */}
      {screen === 'title' && !showCampaignMap && !terminalOpen && (
        <MainMenu
          onContinueCampaign={handleContinueCampaign}
          onOpenCampaignMap={() => setShowCampaignMap(true)}
          onEnterArena={handleEnterArena}
          onOpenTerminal={() => handleOpenTerminal('forge')}
          onOpenSettings={() => handleOpenSettings('video')}
          onOpenArchitecture={handleOpenArchitecture}
          onCycleDioramaMood={() => {
            const mood = engineRef.current?.cycleMenuDioramaMood();
            if (mood) setDioramaMood(mood);
          }}
          dioramaMood={dioramaMood}
          qualityPreset={settings.preset}
          keybinds={keybinds}
          saveData={saveData}
          profile={profile}
        />
      )}

      {/* ACTIVE GAMEPLAY HUD */}
      {screen === 'playing' && !terminalOpen && (
        <HUD
          hud={hud}
          keybinds={keybinds}
          settings={settings}
          onPause={() => engineRef.current?.pauseGame()}
          onOpenTerminal={() => handleOpenTerminal('skills')}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSwitchWeapon={handleSwitchWeapon}
          onRequestLock={() => engineRef.current?.requestPointerLock()}
        />
      )}

      {/* PHASE 5: REAL-TIME 3D ENDING CINEMATIC DECLASSIFIED REPORT OVERLAY */}
      {screen === 'playing' && hud.campaign.endingCinematic?.active && !showCampaignMap && (
        <EndingCinematicOverlay
          cinematic={hud.campaign.endingCinematic}
          onOpenDeploymentMap={() => setShowCampaignMap(true)}
          onReplayCoreZero={() => handleDeploySector(6)}
          onReturnToTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* PHASE 4: SWISS-BRUTALIST 3-TAB TACTICAL TERMINAL */}
      {terminalOpen && (
        <TacticalTerminalModal
          profile={profile}
          saveData={saveData}
          derivedStats={derivedStats}
          initialTab={terminalInitialTab}
          activeWeaponId={hud.weaponId}
          onClose={() => engineRef.current?.closeTerminal()}
          onUnlockSkill={(id) =>
            engineRef.current?.unlockSkillNode(id) ?? { ok: false, reason: 'ENGINE OFFLINE' }
          }
          onRespecSkills={() => engineRef.current?.respecAllSkills()}
          onFabricateWeapon={(id) =>
            engineRef.current?.fabricateWeaponBlueprint(id) ?? {
              ok: false,
              reason: 'ENGINE OFFLINE',
            }
          }
          onUpgradeWeapon={(id) =>
            engineRef.current?.upgradeWeaponLevel(id) ?? { ok: false, reason: 'ENGINE OFFLINE' }
          }
          onUnlockOrEquipAttachment={(wId, attId) =>
            engineRef.current?.unlockOrEquipWeaponAttachment(wId, attId) ?? {
              ok: false,
              reason: 'ENGINE OFFLINE',
            }
          }
          onExportJson={() => engineRef.current?.exportProfileJson() ?? '{}'}
          onImportJson={(raw) =>
            engineRef.current?.importProfileJson(raw) ?? { ok: false, error: 'ENGINE OFFLINE' }
          }
          onResetProfile={() => engineRef.current?.resetOperativeProfile()}
        />
      )}

      {/* PAUSE OVERLAY */}
      {screen === 'paused' &&
        !showSettings &&
        !showControls &&
        !showContractModal &&
        !showCampaignMap &&
        !terminalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Game Paused"
            className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07080C]/80"
          >
            <div className="w-full max-w-md bg-[#0c0f17] border border-white/20 p-6">
              <div className="border-b border-white/15 pb-4 mb-5 flex items-end justify-between">
                <div>
                  <div className="font-mono-tech text-[11px] tracking-[0.2em] text-[#FF1E42]">
                    SIMULATION SUSPENDED
                  </div>
                  <h2 className="font-display font-bold text-3xl tracking-[0.08em] text-[#E4E6EB] mt-1">
                    PAUSED
                  </h2>
                </div>
                <div className="font-mono-tech text-right text-[11px]">
                  <div className="text-[#FFB800] font-bold">
                    LV {String(profile.level).padStart(2, '0')}
                  </div>
                  <div className="text-[#00F0FF]">{profile.prismCores} CORES</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-5 font-mono-tech text-center">
                <div className="bg-[#121622] border border-white/10 p-2.5">
                  <div className="text-[10px] text-[#E4E6EB]/55">
                    {hud.waveActive ? 'WAVE' : 'SCORE'}
                  </div>
                  <div className="text-base font-bold text-[#E4E6EB] mt-0.5">
                    {hud.waveActive
                      ? `W${String(hud.waveNumber).padStart(2, '0')}`
                      : Math.round(hud.score)}
                  </div>
                </div>
                <div className="bg-[#121622] border border-white/10 p-2.5">
                  <div className="text-[10px] text-[#E4E6EB]/55">STYLE RANK</div>
                  <div className="text-base font-bold text-[#00F0FF] mt-0.5">{hud.styleRank}</div>
                </div>
                <div className="bg-[#121622] border border-white/10 p-2.5">
                  <div className="text-[10px] text-[#E4E6EB]/55">SHARDS</div>
                  <div className="text-base font-bold text-[#FFB800] mt-0.5">
                    {hud.resonanceShards}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleResume}
                  className="w-full py-3.5 bg-[#FF1E42] hover:bg-[#ff3656] text-[#07080C] font-display font-bold text-sm tracking-[0.16em] cursor-pointer"
                >
                  RESUME
                </button>
                <button
                  type="button"
                  data-testid="pause-open-terminal"
                  onClick={() => handleOpenTerminal('skills')}
                  className="w-full py-3 bg-[#121622] hover:bg-[#1a2032] border border-[#00F0FF]/70 text-[#00F0FF] font-display font-bold text-xs tracking-[0.14em] cursor-pointer"
                >
                  [TAB] TACTICAL TERMINAL (SKILLS &amp; 3D FORGE)
                </button>
                <button
                  type="button"
                  data-testid="pause-open-campaign-map"
                  onClick={() => setShowCampaignMap(true)}
                  className="w-full py-3 bg-[#121622] hover:bg-[#1a2032] border border-[#00F0FF]/55 text-[#E4E6EB] font-display font-bold text-xs tracking-[0.14em] cursor-pointer"
                >
                  MONOLITH DEPLOYMENT MAP (SECTORS 00-06)
                </button>
                <button
                  type="button"
                  data-testid="launch-combat-sim"
                  onClick={() => setShowContractModal(true)}
                  className="w-full py-3 bg-[#121622] hover:bg-[#1a2032] border border-[#FFB800]/65 text-[#FFB800] font-display font-bold text-xs tracking-[0.14em] cursor-pointer"
                >
                  DEPLOY COMBAT / BOUNTY CONTRACTS
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.startKineticDrill()}
                  className="w-full py-3 bg-[#121622] hover:bg-[#1a2032] border border-white/20 text-[#E4E6EB] font-display font-semibold text-xs tracking-[0.14em] cursor-pointer"
                >
                  LAUNCH 60S KINETIC DRILL
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenSettings('video')}
                  className="w-full py-3 bg-[#121622] hover:bg-[#1a2032] border border-white/20 text-[#E4E6EB] font-display font-semibold text-xs tracking-[0.14em] cursor-pointer"
                >
                  SETTINGS &amp; KEYBIND MATRIX
                </button>
                <button
                  type="button"
                  onClick={() => setShowControls(true)}
                  className="w-full py-3 bg-[#121622] hover:bg-[#1a2032] border border-white/20 text-[#E4E6EB] font-display font-semibold text-xs tracking-[0.14em] cursor-pointer"
                >
                  CONTROLS BRIEFING
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToTitle()}
                  className="w-full py-2.5 border border-white/15 hover:border-white/40 text-[#E4E6EB]/70 hover:text-[#E4E6EB] font-mono-tech text-xs tracking-[0.14em] cursor-pointer mt-1"
                >
                  RETURN TO TITLE
                </button>
              </div>
            </div>
          </div>
        )}

      {/* PHASE 4: BOUNTY CONTRACT DEPLOYMENT MODAL */}
      {showContractModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Combat Deployment Console"
          data-testid="contract-selector-modal"
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#07080C]/88"
        >
          <div className="w-full max-w-2xl bg-[#0c0f17] border border-white/20 p-6 font-mono-tech">
            <div className="flex items-start justify-between border-b border-white/15 pb-4 mb-5">
              <div>
                <div className="text-[10px] tracking-[0.22em] text-[#00F0FF]">
                  ATRIUM COMBAT CONSOLE // ESCALATION MATRIX
                </div>
                <h2 className="font-display font-bold text-2xl tracking-[0.1em] text-[#E4E6EB] mt-1">
                  SELECT DEPLOYMENT CONTRACT
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowContractModal(false)}
                className="px-3 py-1.5 border border-white/25 hover:border-[#FF1E42] hover:text-[#FF1E42] text-xs cursor-pointer"
              >
                CLOSE [ESC]
              </button>
            </div>

            <div className="space-y-3">
              {CONTRACT_ORDER.map((cId) => {
                const c = CONTRACT_DEFINITIONS[cId];
                const underleveled = profile.level + 2 < c.recommendedLevel;
                return (
                  <div
                    key={cId}
                    className={`border p-4 flex flex-wrap items-center justify-between gap-4 ${
                      cId === 'bounty_t3'
                        ? 'border-[#FF1E42]/50 bg-[#FF1E42]/8'
                        : cId === 'bounty_t2'
                          ? 'border-[#FFB800]/45 bg-[#FFB800]/6'
                          : 'border-white/15 bg-[#111622]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-display font-bold text-base tracking-[0.1em] text-[#E4E6EB]">
                          {c.name}
                        </span>
                        {underleveled && (
                          <span className="px-1.5 py-0.5 text-[9px] bg-[#FF1E42]/20 border border-[#FF1E42] text-[#FF1E42]">
                            HIGH THREAT ▲
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#9AA4B8] mt-1">{c.subtitle}</div>
                      <div className="flex items-center gap-4 text-[10px] mt-2 text-[#CBD5E1]">
                        <span>REC LV {String(c.recommendedLevel).padStart(2, '0')}+</span>
                        <span>WAVE {String(c.startingWave).padStart(2, '0')} START</span>
                        <span className="text-[#FFB800]">{c.shardMultiplier.toFixed(1)}X SHARDS</span>
                        {c.guaranteedPrismCores > 0 && (
                          <span className="text-[#00F0FF]">
                            +{c.guaranteedPrismCores} PRISM CORE
                            {c.guaranteedPrismCores > 1 ? 'S' : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`deploy-contract-${cId}`}
                      onClick={() => handleDeployContract(cId)}
                      className={`px-4 py-2.5 text-xs font-bold tracking-[0.16em] cursor-pointer ${
                        cId === 'bounty_t3'
                          ? 'bg-[#FF1E42] text-[#07080C] hover:bg-[#ff3b5c]'
                          : cId === 'bounty_t2'
                            ? 'bg-[#FFB800] text-[#07080C] hover:bg-[#ffd04c]'
                            : 'bg-[#E4E6EB] text-[#07080C] hover:bg-[#00F0FF]'
                      }`}
                    >
                      DEPLOY
                    </button>
                  </div>
                );
              })}
              {/* Phase 6: Endless Protocol Quick-Launch inside Atrium Combat Console */}
              <div className="border border-[#00F0FF]/55 bg-[#00F0FF]/8 p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-display font-bold text-base tracking-[0.1em] text-[#00F0FF]">
                      SECTOR 00 // ENDLESS PROTOCOL
                    </span>
                    <span className="px-1.5 py-0.5 text-[9px] bg-[#FFB800]/20 border border-[#FFB800] text-[#FFB800]">
                      APEX BOSSES EVERY 5 WAVES
                    </span>
                  </div>
                  <div className="text-[11px] text-[#9AA4B8] mt-1">
                    Infinite escalation up to LV 25+. Wave 05 WARDEN-ALPHA, Wave 10 MIRROR-TWIN, Wave 15+ Dual-Boss.
                  </div>
                  <div className="flex items-center gap-4 text-[10px] mt-2 text-[#CBD5E1]">
                    <span>BEST WAVE W-{String(saveData.endlessBestWave).padStart(2, '0')}</span>
                    <span className="text-[#FFB800]">HIGH SCORE {saveData.endlessHighScore.toLocaleString()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="deploy-console-endless"
                  onClick={() => {
                    setShowContractModal(false);
                    engineRef.current?.startEndlessProtocol([], 1, true);
                  }}
                  className="px-4 py-2.5 text-xs font-bold tracking-[0.16em] bg-[#00F0FF] text-[#07080C] hover:bg-white cursor-pointer"
                >
                  LAUNCH ENDLESS
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SIGNAL LOST // VANGUARD-7 OFFLINE DEATH SCREEN */}
      {screen === 'dead' && hud.deathSummary && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Signal Lost"
          data-testid="death-screen"
          className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07080C]/88"
        >
          <div className="w-full max-w-lg bg-[#0c0f17] border border-[#FF1E42]/60 p-7">
            <div className="border-b border-[#FF1E42]/30 pb-4 mb-6">
              <div className="font-mono-tech text-[11px] tracking-[0.24em] text-[#FF1E42]">
                CRITICAL SYSTEM FAILURE // CORE BREACH
              </div>
              <h2 className="font-display font-bold text-3xl tracking-[0.08em] text-[#E4E6EB] mt-1">
                SIGNAL LOST // VANGUARD-7 OFFLINE
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6 font-mono-tech">
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">WAVE REACHED</div>
                <div className="text-xl font-bold text-[#FF1E42] mt-1">
                  WAVE {String(hud.deathSummary.waveReached).padStart(2, '0')}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">HOSTILES SHATTERED</div>
                <div className="text-xl font-bold text-[#E4E6EB] mt-1">
                  {hud.deathSummary.enemiesShattered}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">PEAK STYLE</div>
                <div className="text-xl font-bold text-[#FFB800] mt-1">
                  {hud.deathSummary.peakStyleRank}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">ACCURACY</div>
                <div className="text-lg font-bold text-[#00F0FF] mt-1">
                  {hud.deathSummary.accuracy}%
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">SHARDS EARNED</div>
                <div className="text-lg font-bold text-[#FFB800] mt-1">
                  +{hud.deathSummary.shardsEarned}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">XP EARNED</div>
                <div className="text-lg font-bold text-[#00F0FF] mt-1">
                  +{hud.deathSummary.xpEarned}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                data-testid="redeploy-btn"
                onClick={() => engineRef.current?.redeployAfterDeath()}
                className="flex-1 py-3.5 bg-[#FF1E42] hover:bg-[#ff3656] text-[#07080C] font-display font-bold text-sm tracking-[0.14em] cursor-pointer"
              >
                [{formatInputCode(keybinds.RELOAD)}] REDEPLOY INSTANTLY
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToAtriumSandbox()}
                className="flex-1 py-3.5 bg-[#121622] hover:bg-[#1a2032] border border-white/20 text-[#E4E6EB] font-display font-semibold text-xs tracking-[0.14em] cursor-pointer"
              >
                RETURN TO ATRIUM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KINETIC DRILL COMPLETE / GAMEOVER MODAL */}
      {screen === 'gameover' && hud.drill.completedSnapshot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kinetic Drill Complete"
          className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07080C]/85"
        >
          <div className="w-full max-w-lg bg-[#0c0f17] border border-white/20 p-7">
            <div className="border-b border-white/15 pb-4 mb-6">
              <div className="font-mono-tech text-[11px] tracking-[0.22em] text-[#00F0FF]">
                SECTOR 00 · 60S EVALUATION COMPLETE
              </div>
              <h2 className="font-display font-bold text-3xl tracking-[0.08em] text-[#E4E6EB] mt-1">
                KINETIC DRILL REPORT
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6 font-mono-tech">
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">FINAL SCORE</div>
                <div className="text-xl font-bold text-[#FF1E42] mt-1">
                  {hud.drill.completedSnapshot.score.toLocaleString()}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">BEST SCORE</div>
                <div className="text-xl font-bold text-[#FFB800] mt-1">
                  {hud.drill.completedSnapshot.bestScore.toLocaleString()}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">ACCURACY</div>
                <div className="text-xl font-bold text-[#00F0FF] mt-1">
                  {hud.drill.completedSnapshot.accuracy}%
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">SHATTERS</div>
                <div className="text-lg font-bold text-[#E4E6EB] mt-1">
                  {hud.drill.completedSnapshot.targetsDestroyed}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">CRIT HITS</div>
                <div className="text-lg font-bold text-[#E4E6EB] mt-1">
                  {hud.drill.completedSnapshot.headshots}
                </div>
              </div>
              <div className="bg-[#121622] border border-white/10 p-3">
                <div className="text-[10px] text-[#E4E6EB]/55">PEAK MULT</div>
                <div className="text-lg font-bold text-[#FFB800] mt-1">
                  {hud.drill.completedSnapshot.maxMultiplier.toFixed(1)}X
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => engineRef.current?.startKineticDrill()}
                className="flex-1 py-3.5 bg-[#FF1E42] hover:bg-[#ff3656] text-[#07080C] font-display font-bold text-sm tracking-[0.14em] cursor-pointer"
              >
                RUN DRILL AGAIN
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.enterArena(true)}
                className="flex-1 py-3.5 bg-[#121622] hover:bg-[#1a2032] border border-white/20 text-[#E4E6EB] font-display font-semibold text-xs tracking-[0.14em] cursor-pointer"
              >
                FREE ROAM ATRIUM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PHASE 5: MONOLITH SUBTERRANEAN DEPLOYMENT MAP MODAL */}
      <CampaignMapModal
        open={showCampaignMap}
        saveData={saveData}
        profile={profile}
        activeSectorId={hud.campaign.sectorId}
        onDeploySector={handleDeploySector}
        onOpenIntelArchive={() => {
          setShowCampaignMap(false);
          handleOpenTerminal('intel');
        }}
        onClose={() => setShowCampaignMap(false)}
      />

      {/* GRAPHICS, AUDIO & KEYBIND MATRIX SETTINGS MODAL */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          keybinds={keybinds}
          initialTab={settingsInitialTab}
          sandboxOverride={saveData.sandboxOverride}
          onToggleSandboxOverride={() => engineRef.current?.toggleSandboxOverride()}
          goldenVisorUnlocked={saveData.goldenVisorUnlocked}
          goldenVisorEnabled={saveData.goldenVisorEnabled}
          onToggleGoldenVisor={(enabled) => engineRef.current?.setGoldenVisorEnabled(enabled)}
          onChange={handleSettingsChange}
          onRebindAction={handleRebindAction}
          onResetKeybinds={handleResetKeybinds}
          onKeybindCaptureChange={handleKeybindCaptureChange}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* ENGINE ARCHITECTURE & BENCHMARK MODAL */}
      {showArchitecture && archSpecs && (
        <ArchitectureModal
          specs={archSpecs}
          lastBenchmark={profiler.lastBenchmarkReport}
          onRunBenchmark={handleRunBenchmark}
          onClose={() => setShowArchitecture(false)}
        />
      )}

      {/* CONTROLS BRIEFING MODAL */}
      {showControls && (
        <ControlsModal
          keybinds={keybinds}
          onOpenRebindSettings={() => handleOpenSettings('controls')}
          onClose={() => setShowControls(false)}
        />
      )}

      {/* F3 ENGINEERING PROFILER OVERLAY */}
      {showProfiler && (
        <ProfilerOverlay
          stats={profiler}
          onRunBenchmark={handleRunBenchmark}
          onCancelBenchmark={() => engineRef.current?.cancelBenchmark()}
        />
      )}

      {/* WEBGL2 CONTEXT LOSS RECOVERY OVERLAY */}
      {webglContextLost && (
        <div
          role="alertdialog"
          aria-modal="true"
          data-testid="webgl-context-lost-overlay"
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#07080C]/95"
        >
          <div className="w-full max-w-md bg-[#0c0f17] border border-[#FF1E42] p-6 font-mono-tech text-[#E4E6EB]">
            <div className="text-[10px] tracking-[0.22em] text-[#FF1E42]">
              WEBGL2 GRAPHICS CONTEXT INTERRUPTED
            </div>
            <h2 className="font-display font-bold text-2xl tracking-[0.1em] mt-1">
              RESTORING GPU PIPELINE
            </h2>
            <p className="text-xs text-[#E4E6EB]/70 mt-2 leading-relaxed">
              The browser suspended the WebGL2 rendering context. Your operative profile and sector
              progress are preserved in local storage.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full py-3 bg-[#FF1E42] hover:bg-[#ff3656] text-[#07080C] font-display font-bold text-xs tracking-[0.16em] cursor-pointer"
            >
              RELOAD RENDERING ENGINE
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
