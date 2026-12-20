import type { EnemyType } from './game';

export type SectorId = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Sector04Choice = 'NONE' | 'SAVE_MATRIX' | 'DRAIN_CORE';

export type EndingType = 'SHATTER' | 'OVERRIDE' | 'BLACKOUT';

export type CommsSpeaker = 'VEX' | 'ARCHITECT' | 'LOG' | 'SYSTEM';

export interface CommsTransmission {
  id: string;
  speaker: CommsSpeaker;
  speakerName: string;
  channelTag: string;
  text: string;
  durationSec: number;
  accent: 'cyan' | 'crimson' | 'gold' | 'white';
}

export interface DataLogEntry {
  id: 'LOG_01' | 'LOG_02' | 'LOG_03' | 'LOG_04' | 'LOG_05' | 'LOG_06';
  sectorId: 1 | 2 | 3 | 4 | 5 | 6;
  code: string;
  title: string;
  author: string;
  timestamp: string;
  locationHint: string;
  summary: string;
  body: string[];
  killSwitchFragment: string;
}

export interface ZoneEnemySpawn {
  type: EnemyType;
  count: number;
  levelOffset?: number;
  elevated?: boolean;
}

export interface BossEncounterHook {
  id: string;
  codeName: string;
  subtitle: string;
  baseArchetype: EnemyType;
  hpMultiplier: number;
  shieldMultiplier: number;
  levelOffset: number;
  scale: number;
  accentColor: number;
  spawnPos: [number, number, number];
  escorts: ZoneEnemySpawn[];
  introCommsId: string;
  defeatCommsId: string;
}

export interface EncounterZoneDef {
  id: string;
  zoneIndex: number; // 1, 2, 3
  name: string;
  objectiveTitle: string;
  objectiveDetail: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  triggerZ?: number; // Player crosses Z <= triggerZ to start encounter
  spawns: ZoneEnemySpawn[];
  bossHook?: BossEncounterHook;
  onStartCommsId?: string;
  onClearCommsId?: string;
  gateIdToOpen?: string;
}

export interface JumpPadDef {
  id: string;
  position: [number, number, number];
  radius: number;
  launchVelocity: [number, number, number];
  label: string;
}

export interface SectorManifest {
  id: SectorId;
  code: string;
  name: string;
  subtitle: string;
  depthMeters: number;
  recommendedLevelMin: number;
  recommendedLevelMax: number;
  accentHex: string;
  logId: DataLogEntry['id'] | null;
  briefing: string;
  biomeTag: string;
  completionRewardShards: number;
  completionRewardXp: number;
  completionRewardCores: number;
  zones: EncounterZoneDef[];
}

export interface BossHealthBarState {
  active: boolean;
  bossId: 'WARDEN_ALPHA' | 'MIRROR_TWIN' | 'ARCHITECT_ZERO';
  codeName: string;
  subtitle: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  level: number;
  phase: 1 | 2 | 3;
  totalPhases: 2 | 3;
  phaseName: string;
  stagger: number; // 0..100
  isStaggered: boolean;
  invulnerable: boolean;
  telegraphWarning: string | null;
  telegraphAccent: 'crimson' | 'cyan' | 'gold' | 'white';
  accent: 'crimson' | 'cyan' | 'gold';
}

export interface CampaignWaypoint {
  active: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  label: string;
  color: 'cyan' | 'gold' | 'crimson' | 'white';
}

export interface ActiveCommsHUD {
  id: string;
  speaker: CommsSpeaker;
  speakerName: string;
  channelTag: string;
  text: string;
  accent: 'cyan' | 'crimson' | 'gold' | 'white';
  progress: number; // 0..1 elapsed
  elapsedSec: number;
}

export interface EndingCinematicState {
  active: boolean;
  ending: EndingType;
  code: string;
  title: string;
  subtitle: string;
  classification: string;
  epilogueLines: string[];
  unlockedRewardLabel: string | null;
  elapsedSec: number;
}

export interface CampaignHUDState {
  sectorId: SectorId;
  sectorCode: string;
  sectorName: string;
  depthMeters: number;
  zoneIndex: number; // 0 for Proving Atrium, 1..3 for Campaign
  zoneTotal: number;
  zoneName: string;
  objectiveTitle: string;
  objectiveDetail: string;
  elevatorActive: boolean;
  elevatorDepthMeters: number;
  elevatorStatusText: string | null;
  holdoutTimerSec: number;
  sector04Choice: Sector04Choice;
  choiceChamberActive: boolean;
  endingNexusActive: boolean;
  blackoutConsoleUnlocked: boolean;
  bossBar: BossHealthBarState | null;
  activeComms: ActiveCommsHUD | null;
  endingCinematic: EndingCinematicState | null;
  discoveredLogsCount: number;
  sectorCompleteBanner: {
    sectorCode: string;
    sectorName: string;
    shardsAwarded: number;
    xpAwarded: number;
    coresAwarded: number;
    nextSectorId: SectorId | null;
  } | null;
  chronoRewindFlash: number; // 0..1
  choiceFlashColor: 'none' | 'cyan' | 'gold';
  choiceFlashAlpha: number; // 0..1
}
