import type { StyleRank } from '../types/game';
import type { SectorId } from '../types/campaign';

export type MusicThemeId =
  | 'MENU_ATRIUM'
  | 'SECTOR_01'
  | 'SECTOR_02'
  | 'SECTOR_03'
  | 'SECTOR_04'
  | 'SECTOR_05'
  | 'SECTOR_06'
  | 'BOSS_WARDEN'
  | 'BOSS_MIRROR'
  | 'BOSS_ARCHITECT';

export type MusicIntensityLayer = 0 | 1 | 2 | 3; // 0: AMBIENT, 1: TENSION, 2: COMBAT, 3: APEX OVERDRIVE

export interface MusicThemeDef {
  id: MusicThemeId;
  title: string;
  subtitle: string;
  bpm: number;
  rootMidi: number; // Base root note in MIDI (e.g. D2 = 38)
  scale: number[]; // Semitone intervals
  bassWave: OscillatorType;
  leadWave: OscillatorType;
  padWave: OscillatorType;
  bassPattern: number[]; // 16 steps (-1 = rest, >=0 = scale degree)
  arpPattern: number[]; // 16 steps (-1 = rest, >=0 = scale degree)
  leadPattern: number[]; // 16 steps
  kickPattern: number[]; // 16 steps (0..1 velocity)
  snarePattern: number[]; // 16 steps (0..1 velocity)
  hatPattern: number[]; // 16 steps (0..1 velocity)
  metallicAccent: boolean;
  glitchHats: boolean;
  cathedralChords: boolean;
}

export const MUSIC_THEME_DEFS: Record<MusicThemeId, MusicThemeDef> = {
  MENU_ATRIUM: {
    id: 'MENU_ATRIUM',
    title: 'MONOLITH OVERTURE',
    subtitle: 'SECTOR 00 // D MINOR · 112 BPM',
    bpm: 112,
    rootMidi: 38, // D2
    scale: [0, 2, 3, 5, 7, 8, 10, 12],
    bassWave: 'triangle',
    leadWave: 'sine',
    padWave: 'sawtooth',
    bassPattern: [0, -1, -1, 0, -1, -1, 4, -1, 0, -1, -1, 3, -1, 2, -1, -1],
    arpPattern: [0, 4, 7, 4, 2, 4, 7, 5, 0, 4, 7, 6, 4, 2, 3, 4],
    leadPattern: [7, -1, -1, -1, 5, -1, 4, -1, 3, -1, -1, 2, 0, -1, -1, -1],
    kickPattern: [0.85, 0, 0, 0, 0, 0, 0.5, 0, 0.8, 0, 0, 0, 0, 0, 0.4, 0],
    snarePattern: [0, 0, 0, 0, 0.65, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0, 0.25],
    hatPattern: [0.3, 0, 0.45, 0, 0.3, 0, 0.5, 0.25, 0.3, 0, 0.45, 0, 0.3, 0.2, 0.55, 0.3],
    metallicAccent: false,
    glitchHats: false,
    cathedralChords: false,
  },
  SECTOR_01: {
    id: 'SECTOR_01',
    title: 'KINETIC BREACH',
    subtitle: 'SECTOR 01 // C MINOR · 124 BPM',
    bpm: 124,
    rootMidi: 36, // C2
    scale: [0, 2, 3, 5, 7, 8, 10, 12],
    bassWave: 'sawtooth',
    leadWave: 'triangle',
    padWave: 'sawtooth',
    bassPattern: [0, 0, -1, 0, 3, -1, 4, -1, 0, 0, -1, 2, 5, -1, 4, 3],
    arpPattern: [0, 2, 4, 7, 4, 2, 0, 4, 5, 4, 2, 0, 7, 5, 4, 2],
    leadPattern: [4, -1, 5, -1, 7, -1, 4, 3, 2, -1, 3, -1, 4, -1, 0, -1],
    kickPattern: [1, 0, 0, 0.45, 0, 0, 0.85, 0, 1, 0, 0.55, 0, 0, 0, 0.7, 0],
    snarePattern: [0, 0, 0, 0, 0.9, 0, 0, 0.2, 0, 0, 0, 0, 0.95, 0, 0, 0.35],
    hatPattern: [0.4, 0.2, 0.6, 0.2, 0.45, 0.2, 0.65, 0.35, 0.4, 0.2, 0.6, 0.3, 0.45, 0.25, 0.7, 0.4],
    metallicAccent: false,
    glitchHats: false,
    cathedralChords: false,
  },
  SECTOR_02: {
    id: 'SECTOR_02',
    title: 'MOLTEN FOUNDRY',
    subtitle: 'SECTOR 02 // F MINOR · 128 BPM',
    bpm: 128,
    rootMidi: 41, // F2
    scale: [0, 1, 3, 5, 7, 8, 10, 12],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    padWave: 'sawtooth',
    bassPattern: [0, 0, 0, -1, 1, -1, 0, 0, 3, -1, 0, 1, 4, -1, 3, 1],
    arpPattern: [0, 4, 1, 4, 0, 5, 4, 1, 0, 4, 3, 4, 7, 5, 4, 1],
    leadPattern: [0, -1, 1, 4, -1, 3, 1, -1, 4, -1, 5, 4, 1, -1, 0, -1],
    kickPattern: [1, 0, 0.6, 0, 1, 0, 0, 0.5, 1, 0, 0.7, 0, 1, 0.4, 0, 0.55],
    snarePattern: [0, 0, 0, 0, 1, 0, 0, 0.3, 0, 0, 0, 0.25, 1, 0, 0.4, 0],
    hatPattern: [0.5, 0.25, 0.7, 0.25, 0.5, 0.3, 0.75, 0.4, 0.5, 0.25, 0.7, 0.3, 0.55, 0.35, 0.8, 0.45],
    metallicAccent: true,
    glitchHats: false,
    cathedralChords: false,
  },
  SECTOR_03: {
    id: 'SECTOR_03',
    title: 'GLASS REVERIE',
    subtitle: 'SECTOR 03 // A DORIAN · 122 BPM',
    bpm: 122,
    rootMidi: 45, // A2
    scale: [0, 2, 3, 5, 7, 9, 10, 12],
    bassWave: 'triangle',
    leadWave: 'sine',
    padWave: 'triangle',
    bassPattern: [0, -1, 4, -1, 0, -1, 5, 4, 2, -1, 4, -1, 3, -1, 2, 0],
    arpPattern: [0, 3, 5, 7, 5, 3, 2, 4, 6, 7, 4, 2, 0, 5, 7, 6],
    leadPattern: [7, -1, 5, 4, -1, 2, 5, -1, 6, -1, 4, 3, 2, -1, 0, -1],
    kickPattern: [0.9, 0, 0, 0.4, 0, 0.5, 0, 0, 0.9, 0, 0, 0.45, 0, 0, 0.6, 0],
    snarePattern: [0, 0, 0, 0, 0.75, 0, 0, 0.25, 0, 0, 0, 0, 0.8, 0, 0.2, 0.3],
    hatPattern: [0.35, 0.5, 0.35, 0.6, 0.35, 0.5, 0.45, 0.65, 0.35, 0.5, 0.35, 0.6, 0.4, 0.55, 0.5, 0.7],
    metallicAccent: false,
    glitchHats: false,
    cathedralChords: false,
  },
  SECTOR_04: {
    id: 'SECTOR_04',
    title: 'SUB-ZERO CONDUIT',
    subtitle: 'SECTOR 04 // E MINOR · 118 BPM',
    bpm: 118,
    rootMidi: 40, // E2
    scale: [0, 2, 3, 5, 7, 8, 10, 12],
    bassWave: 'sine',
    leadWave: 'triangle',
    padWave: 'sine',
    bassPattern: [0, -1, -1, 0, 2, -1, -1, 0, 5, -1, -1, 4, 3, -1, 2, -1],
    arpPattern: [7, -1, 4, 2, 7, -1, 5, 4, 6, -1, 3, 2, 5, 4, 2, 0],
    leadPattern: [7, -1, -1, 5, 4, -1, -1, 2, 3, -1, 4, -1, 0, -1, -1, -1],
    kickPattern: [1, 0, 0, 0, 0, 0, 0.7, 0, 0.95, 0, 0, 0.35, 0, 0, 0.55, 0],
    snarePattern: [0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0, 0, 0, 0.85, 0, 0, 0.25],
    hatPattern: [0.25, 0, 0.5, 0.2, 0.25, 0, 0.55, 0.2, 0.25, 0, 0.5, 0.25, 0.3, 0, 0.6, 0.3],
    metallicAccent: false,
    glitchHats: false,
    cathedralChords: false,
  },
  SECTOR_05: {
    id: 'SECTOR_05',
    title: 'FRACTURED SPIRE',
    subtitle: 'SECTOR 05 // G# MINOR · 134 BPM',
    bpm: 134,
    rootMidi: 44, // G#2
    scale: [0, 2, 3, 5, 7, 8, 11, 12],
    bassWave: 'sawtooth',
    leadWave: 'square',
    padWave: 'sawtooth',
    bassPattern: [0, -1, 0, 6, 0, -1, 3, 2, 0, 0, -1, 5, 4, -1, 6, 3],
    arpPattern: [0, 6, 3, 7, 2, 6, 4, 0, 7, 3, 6, 2, 5, 4, 6, 7],
    leadPattern: [6, 7, -1, 4, 3, -1, 6, 5, 4, -1, 2, 3, 7, -1, 6, -1],
    kickPattern: [1, 0, 0, 0.75, 0, 0.6, 0, 0.4, 1, 0, 0.7, 0, 0, 0.65, 0, 0.5],
    snarePattern: [0, 0, 0.3, 0, 0.95, 0, 0.25, 0, 0, 0.35, 0, 0, 1, 0, 0.4, 0.25],
    hatPattern: [0.6, 0.4, 0.8, 0.25, 0.5, 0.75, 0.35, 0.8, 0.6, 0.3, 0.85, 0.45, 0.55, 0.75, 0.9, 0.5],
    metallicAccent: true,
    glitchHats: true,
    cathedralChords: false,
  },
  SECTOR_06: {
    id: 'SECTOR_06',
    title: 'CORE ZERO SANCTUM',
    subtitle: 'SECTOR 06 // D HARMONIC · 130 BPM',
    bpm: 130,
    rootMidi: 38, // D2
    scale: [0, 1, 4, 5, 7, 8, 11, 12],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    padWave: 'sawtooth',
    bassPattern: [0, 0, -1, 1, 0, -1, 4, 5, 0, 0, -1, 6, 5, 4, 1, 0],
    arpPattern: [0, 4, 7, 6, 4, 1, 0, 4, 5, 7, 6, 4, 7, 6, 5, 4],
    leadPattern: [7, -1, 6, 5, 4, -1, 1, 0, 4, -1, 5, 6, 7, -1, 4, -1],
    kickPattern: [1, 0, 0, 0, 0.8, 0, 0.65, 0, 1, 0, 0.55, 0, 0.85, 0, 0.7, 0],
    snarePattern: [0, 0, 0, 0, 0.95, 0, 0, 0.3, 0, 0, 0, 0, 1, 0, 0.25, 0.45],
    hatPattern: [0.45, 0.25, 0.65, 0.3, 0.5, 0.25, 0.7, 0.4, 0.45, 0.3, 0.65, 0.35, 0.55, 0.3, 0.75, 0.45],
    metallicAccent: true,
    glitchHats: false,
    cathedralChords: true,
  },
  BOSS_WARDEN: {
    id: 'BOSS_WARDEN',
    title: 'WARDEN-ALPHA // CONTAINMENT',
    subtitle: 'APEX BOSS // C PHRYGIAN · 136 BPM',
    bpm: 136,
    rootMidi: 36, // C2
    scale: [0, 1, 3, 5, 7, 8, 10, 12],
    bassWave: 'sawtooth',
    leadWave: 'square',
    padWave: 'sawtooth',
    bassPattern: [0, 0, 1, 0, 0, 3, 1, 0, 0, 0, 4, 3, 1, 0, 1, 3],
    arpPattern: [0, 1, 4, 7, 4, 1, 3, 4, 0, 5, 4, 1, 7, 5, 4, 1],
    leadPattern: [0, 1, -1, 4, 3, -1, 1, 0, 5, 4, -1, 3, 1, 0, 4, -1],
    kickPattern: [1, 0.5, 0, 0.7, 1, 0, 0.8, 0, 1, 0.5, 0.7, 0, 1, 0, 0.85, 0.4],
    snarePattern: [0, 0, 0, 0, 1, 0, 0, 0.4, 0, 0, 0.3, 0, 1, 0, 0.45, 0.2],
    hatPattern: [0.6, 0.35, 0.8, 0.35, 0.6, 0.4, 0.85, 0.5, 0.6, 0.35, 0.8, 0.4, 0.65, 0.45, 0.9, 0.55],
    metallicAccent: true,
    glitchHats: false,
    cathedralChords: false,
  },
  BOSS_MIRROR: {
    id: 'BOSS_MIRROR',
    title: 'MIRROR-TWIN // VANGUARD-6',
    subtitle: 'APEX BOSS // F# MINOR · 148 BPM',
    bpm: 148,
    rootMidi: 42, // F#2
    scale: [0, 2, 3, 5, 7, 8, 10, 12],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    padWave: 'triangle',
    bassPattern: [0, 0, 4, 0, 2, 0, 5, 4, 0, 0, 6, 4, 3, 2, 4, 5],
    arpPattern: [7, 4, 2, 0, 7, 5, 4, 2, 6, 4, 3, 0, 7, 6, 5, 4],
    leadPattern: [7, -1, 4, 7, 5, -1, 4, 2, 6, -1, 4, 3, 7, 5, 4, -1],
    kickPattern: [1, 0, 0.65, 0, 0.85, 0, 0.7, 0.4, 1, 0, 0.75, 0, 0.9, 0.45, 0.7, 0.5],
    snarePattern: [0, 0, 0, 0.3, 1, 0, 0.35, 0, 0, 0.3, 0, 0.25, 1, 0, 0.5, 0.3],
    hatPattern: [0.65, 0.45, 0.85, 0.5, 0.65, 0.5, 0.9, 0.6, 0.65, 0.45, 0.85, 0.55, 0.7, 0.55, 0.95, 0.65],
    metallicAccent: false,
    glitchHats: true,
    cathedralChords: false,
  },
  BOSS_ARCHITECT: {
    id: 'BOSS_ARCHITECT',
    title: 'ARCHITECT-0 // SINGULARITY REQUIEM',
    subtitle: 'FINAL APEX // D PHRYGIAN · 138-154 BPM',
    bpm: 138,
    rootMidi: 38, // D2
    scale: [0, 1, 4, 5, 7, 8, 11, 12],
    bassWave: 'sawtooth',
    leadWave: 'sawtooth',
    padWave: 'sawtooth',
    bassPattern: [0, 0, 4, 1, 0, 5, 4, 1, 0, 0, 6, 5, 4, 1, 6, 7],
    arpPattern: [0, 4, 7, 6, 5, 4, 1, 0, 4, 7, 6, 7, 5, 4, 6, 7],
    leadPattern: [7, 6, -1, 4, 5, 7, -1, 6, 4, 1, -1, 4, 7, 6, 5, 4],
    kickPattern: [1, 0, 0.5, 0.5, 1, 0, 0.75, 0, 1, 0.45, 0.65, 0, 1, 0.5, 0.85, 0.5],
    snarePattern: [0, 0, 0, 0.25, 1, 0, 0.3, 0.35, 0, 0, 0.35, 0, 1, 0.25, 0.5, 0.4],
    hatPattern: [0.6, 0.4, 0.85, 0.45, 0.65, 0.45, 0.9, 0.55, 0.65, 0.45, 0.85, 0.5, 0.7, 0.55, 0.95, 0.65],
    metallicAccent: true,
    glitchHats: true,
    cathedralChords: true,
  },
};

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function selectMusicTheme(params: {
  screen: 'title' | 'playing' | 'paused' | 'gameover' | 'dead';
  sectorId: SectorId;
  activeBossId: string | null;
}): MusicThemeId {
  if (params.screen === 'title') return 'MENU_ATRIUM';
  if (params.activeBossId === 'WARDEN_ALPHA') return 'BOSS_WARDEN';
  if (params.activeBossId === 'MIRROR_TWIN') return 'BOSS_MIRROR';
  if (params.activeBossId === 'ARCHITECT_ZERO') return 'BOSS_ARCHITECT';
  switch (params.sectorId) {
    case 1:
      return 'SECTOR_01';
    case 2:
      return 'SECTOR_02';
    case 3:
      return 'SECTOR_03';
    case 4:
      return 'SECTOR_04';
    case 5:
      return 'SECTOR_05';
    case 6:
      return 'SECTOR_06';
    default:
      return 'MENU_ATRIUM';
  }
}

export function computeTargetMusicIntensity(params: {
  screen: 'title' | 'playing' | 'paused' | 'gameover' | 'dead';
  elevatorActive: boolean;
  activeEnemies: number;
  activeBossId: string | null;
  bossPhase: number;
  bossTotalPhases: number;
  styleRank: StyleRank;
  inHostileZone: boolean;
}): MusicIntensityLayer {
  if (params.screen !== 'playing') return 0;
  if (params.elevatorActive) return 0;
  if (params.activeBossId) {
    if (params.bossPhase >= params.bossTotalPhases && params.bossTotalPhases > 1) return 3;
    if (params.styleRank === 'S' || params.styleRank === 'SS' || params.styleRank === 'APEX') return 3;
    return 2;
  }
  if (params.activeEnemies > 0) {
    if (params.styleRank === 'S' || params.styleRank === 'SS' || params.styleRank === 'APEX') {
      return 3;
    }
    return 2;
  }
  if (params.inHostileZone) return 1;
  return 0;
}

export interface MusicTrackNotification {
  themeId: MusicThemeId;
  title: string;
  subtitle: string;
  timestampMs: number;
}

export class MusicEngine {
  private ctx: AudioContext | null = null;
  private musicMasterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private chronoLowpass: BiquadFilterNode | null = null;
  private delayL: DelayNode | null = null;
  private delayR: DelayNode | null = null;
  private delaySend: GainNode | null = null;

  // 4 Beat-Synced Layer Gain Buses for smooth 0.8s crossfades
  private layerGains: [GainNode | null, GainNode | null, GainNode | null, GainNode | null] = [
    null,
    null,
    null,
    null,
  ];
  private noiseBuffer: AudioBuffer | null = null;

  private initialized = false;
  private enabled = true;
  private muted = false;
  private volume = 0.58;
  private chronoActive = false;

  private currentTheme: MusicThemeId = 'MENU_ATRIUM';
  private currentIntensity: MusicIntensityLayer = 0;
  private bossPhase = 1;

  // Look-ahead scheduler state
  private schedulerTimer: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0;
  private readonly scheduleAheadSec = 0.11;
  private readonly lookaheadMs = 25;

  private onTrackChange?: (toast: MusicTrackNotification) => void;

  public setOnTrackChange(cb: (toast: MusicTrackNotification) => void): void {
    this.onTrackChange = cb;
  }

  public initWithContext(ctx: AudioContext, destination: AudioNode): void {
    if (this.initialized) {
      if (ctx.state === 'running' && this.schedulerTimer === null) {
        this.startScheduler();
      }
      return;
    }
    this.ctx = ctx;

    try {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 5.5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      const chronoFilter = ctx.createBiquadFilter();
      chronoFilter.type = 'lowpass';
      chronoFilter.frequency.value = 18000;
      chronoFilter.Q.value = 1.1;

      const master = ctx.createGain();
      master.gain.value = this.getEffectiveMasterGain();

      // Subtle stereo ping-pong delay send for glassy crystalline arps & leads
      const delaySend = ctx.createGain();
      delaySend.gain.value = 0.24;
      const delayL = ctx.createDelay(1.0);
      const delayR = ctx.createDelay(1.0);
      delayL.delayTime.value = 0.22;
      delayR.delayTime.value = 0.33;
      const fbL = ctx.createGain();
      const fbR = ctx.createGain();
      fbL.gain.value = 0.28;
      fbR.gain.value = 0.26;
      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'bandpass';
      delayFilter.frequency.value = 1900;
      delayFilter.Q.value = 0.8;

      const panL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const panR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (panL) panL.pan.value = -0.55;
      if (panR) panR.pan.value = 0.55;

      delaySend.connect(delayFilter);
      delayFilter.connect(delayL);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);

      if (panL && panR) {
        delayL.connect(panL);
        delayR.connect(panR);
        panL.connect(compressor);
        panR.connect(compressor);
      } else {
        delayL.connect(compressor);
        delayR.connect(compressor);
      }

      // 4 intensity layers routed into compressor -> chrono lowpass -> music master -> destination
      for (let i = 0; i < 4; i++) {
        const g = ctx.createGain();
        g.gain.value = i <= this.currentIntensity ? this.layerTargetGain(i as MusicIntensityLayer) : 0.0001;
        g.connect(compressor);
        this.layerGains[i] = g;
      }

      compressor.connect(chronoFilter);
      chronoFilter.connect(master);
      master.connect(destination);

      // Shared white noise buffer for percussion (hi-hats, snares, industrial clicks)
      const len = Math.floor(ctx.sampleRate * 0.45);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }

      this.compressor = compressor;
      this.chronoLowpass = chronoFilter;
      this.musicMasterGain = master;
      this.delaySend = delaySend;
      this.delayL = delayL;
      this.delayR = delayR;
      this.noiseBuffer = buf;
      this.initialized = true;

      this.startScheduler();
    } catch {
      // Ignore if AudioContext cannot initialize nodes
    }
  }

  private getEffectiveMasterGain(): number {
    if (!this.enabled || this.muted) return 0.0001;
    return Math.max(0.0001, this.volume * 0.42);
  }

  private layerTargetGain(layer: MusicIntensityLayer): number {
    if (layer > this.currentIntensity) return 0.0001;
    // Slightly duck percussion during Chrono-Focus so slow-mo SFX pop cinematically
    if (layer === 2 && this.chronoActive) return 0.56;
    if (layer === 3 && this.chronoActive) return 0.65;
    switch (layer) {
      case 0:
        return 0.72;
      case 1:
        return 0.74;
      case 2:
        return 0.88;
      case 3:
        return 0.78;
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.applyMasterGainRamp(0.25);
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.applyMasterGainRamp(0.12);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGainRamp(0.08);
  }

  public setChronoActive(active: boolean): void {
    if (this.chronoActive === active) return;
    this.chronoActive = active;
    if (!this.ctx || !this.chronoLowpass) return;
    const now = this.ctx.currentTime;
    this.chronoLowpass.frequency.cancelScheduledValues(now);
    this.chronoLowpass.frequency.setTargetAtTime(active ? 520 : 18000, now, active ? 0.08 : 0.1);
    this.chronoLowpass.Q.setTargetAtTime(active ? 2.4 : 1.0, now, 0.08);
    this.applyLayerCrossfade(0.22);
  }

  public setTheme(theme: MusicThemeId, notify = true): void {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    const def = MUSIC_THEME_DEFS[theme];
    // Sync stereo delay times to dotted-eighth & quarter feel of current theme BPM
    if (this.ctx && this.delayL && this.delayR) {
      const beatSec = 60 / this.getEffectiveBpm();
      const now = this.ctx.currentTime;
      this.delayL.delayTime.setTargetAtTime(beatSec * 0.5, now, 0.2);
      this.delayR.delayTime.setTargetAtTime(beatSec * 0.75, now, 0.2);
    }
    if (notify && this.onTrackChange) {
      this.onTrackChange({
        themeId: theme,
        title: def.title,
        subtitle: def.subtitle,
        timestampMs: performance.now(),
      });
    }
  }

  public setBossPhase(phase: number): void {
    this.bossPhase = Math.max(1, Math.min(3, Math.floor(phase)));
  }

  public setIntensity(layer: MusicIntensityLayer): void {
    if (this.currentIntensity === layer) return;
    this.currentIntensity = layer;
    this.applyLayerCrossfade(0.8);
  }

  public getCurrentTheme(): MusicThemeId {
    return this.currentTheme;
  }

  public getCurrentIntensity(): MusicIntensityLayer {
    return this.currentIntensity;
  }

  public getThemeDef(): MusicThemeDef {
    return MUSIC_THEME_DEFS[this.currentTheme];
  }

  private getEffectiveBpm(): number {
    const def = MUSIC_THEME_DEFS[this.currentTheme];
    if (this.currentTheme === 'BOSS_ARCHITECT') {
      if (this.bossPhase === 2) return 146;
      if (this.bossPhase >= 3) return 154;
    }
    if (this.currentTheme === 'BOSS_WARDEN' && this.bossPhase >= 2) {
      return def.bpm + 6;
    }
    if (this.currentTheme === 'BOSS_MIRROR' && this.bossPhase >= 2) {
      return def.bpm + 6;
    }
    return def.bpm;
  }

  private applyMasterGainRamp(timeConst: number): void {
    if (!this.ctx || !this.musicMasterGain) return;
    const now = this.ctx.currentTime;
    this.musicMasterGain.gain.cancelScheduledValues(now);
    this.musicMasterGain.gain.setTargetAtTime(this.getEffectiveMasterGain(), now, timeConst);
  }

  private applyLayerCrossfade(durationSec: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tc = Math.max(0.05, durationSec * 0.35);
    for (let i = 0; i < 4; i++) {
      const g = this.layerGains[i];
      if (!g) continue;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(this.layerTargetGain(i as MusicIntensityLayer), now, tc);
    }
  }

  private startScheduler(): void {
    if (!this.ctx || this.schedulerTimer !== null) return;
    this.nextNoteTime = this.ctx.currentTime + 0.06;
    this.currentStep = 0;
    this.schedulerTimer = window.setInterval(() => this.schedulerTick(), this.lookaheadMs);
  }

  private schedulerTick(): void {
    if (!this.ctx || !this.initialized) return;
    if (this.ctx.state !== 'running') {
      // Keep nextNoteTime synced while suspended so resuming never bursts notes
      this.nextNoteTime = this.ctx.currentTime + 0.06;
      return;
    }
    if (!this.enabled || this.muted || this.volume <= 0.005) {
      this.nextNoteTime = this.ctx.currentTime + 0.08;
      return;
    }

    // Guard against tab-backgrounding drift
    if (this.nextNoteTime < this.ctx.currentTime - 0.25) {
      this.nextNoteTime = this.ctx.currentTime + 0.04;
    }

    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadSec) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      const stepSec = 60 / this.getEffectiveBpm() / 4; // 16th note
      this.nextNoteTime += stepSec;
      this.currentStep = (this.currentStep + 1) % 16;
    }
  }

  private scaleNoteMidi(def: MusicThemeDef, degree: number, octaveShift = 0): number {
    const len = def.scale.length;
    const oct = Math.floor(degree / len) + octaveShift;
    const idx = ((degree % len) + len) % len;
    // Boss Phase 2 harmonic shift on Architect / Warden
    let shift = 0;
    if (this.currentTheme === 'BOSS_ARCHITECT' && this.bossPhase === 2) {
      shift = 6; // G# diminished tension
    } else if (this.currentTheme === 'BOSS_WARDEN' && this.bossPhase >= 2) {
      shift = 2;
    }
    return def.rootMidi + shift + def.scale[idx] + oct * 12;
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.ctx) return;
    const def = MUSIC_THEME_DEFS[this.currentTheme];
    const stepDur = 60 / this.getEffectiveBpm() / 4;

    // LAYER 0 — AMBIENT: Sub-bass pad chord on downbeats + sparse crystalline glass plucks
    const l0 = this.layerGains[0];
    if (l0) {
      if (step === 0 || (def.cathedralChords && step === 8)) {
        const root = this.scaleNoteMidi(def, step === 0 ? 0 : 4, 0);
        this.triggerPadChord(time, root, def.scale, stepDur * 8.2, def.padWave, def.cathedralChords, l0);
      }
      if (step === 0 || step === 6 || step === 11) {
        const arpDeg = def.arpPattern[step];
        if (arpDeg >= 0) {
          const midi = this.scaleNoteMidi(def, arpDeg, 2);
          this.triggerCrystalBell(time, midi, stepDur * 2.8, 0.14, l0);
        }
      }
    }

    // LAYER 1 — TENSION: Muted pulse bassline + rhythmic industrial hi-hat ticks
    const l1 = this.layerGains[1];
    if (l1 && this.currentIntensity >= 1) {
      const bDeg = def.bassPattern[step];
      if (bDeg >= 0) {
        const midi = this.scaleNoteMidi(def, bDeg, 0);
        this.triggerMutedPulseBass(time, midi, stepDur * 0.85, def.bassWave, l1);
      }
      const hatVel = def.hatPattern[step];
      if (hatVel > 0.25) {
        this.triggerHiHat(time, hatVel * 0.38, def.glitchHats && step % 3 === 1, l1);
      }
    }

    // LAYER 2 — COMBAT: Full driving kick/snare/industrial groove + sequenced synth bass + lead motif
    const l2 = this.layerGains[2];
    if (l2 && this.currentIntensity >= 2) {
      const kickVel = def.kickPattern[step];
      if (kickVel > 0) {
        this.triggerKick(time, kickVel, l2);
      }
      const snareVel = def.snarePattern[step];
      if (snareVel > 0) {
        this.triggerSnare(time, snareVel, def.metallicAccent, l2);
      }
      const bDeg = def.bassPattern[step];
      if (bDeg >= 0) {
        const midi = this.scaleNoteMidi(def, bDeg, 0);
        this.triggerDrivingBass(time, midi, stepDur * 0.92, def.bassWave, l2);
      }
      const leadDeg = def.leadPattern[step];
      if (leadDeg >= 0) {
        const midi = this.scaleNoteMidi(def, leadDeg, 2);
        this.triggerLeadNote(time, midi, stepDur * 1.45, def.leadWave, l2);
      }
    }

    // LAYER 3 — APEX OVERDRIVE: High-octave crystalline arpeggios + double-time hat energy
    const l3 = this.layerGains[3];
    if (l3 && this.currentIntensity >= 3) {
      const arpDeg = def.arpPattern[step];
      if (arpDeg >= 0) {
        const midi = this.scaleNoteMidi(def, arpDeg, 3);
        this.triggerCrystalBell(time, midi, stepDur * 1.15, 0.22, l3);
      }
      // Double-time energetic shimmer hats
      this.triggerHiHat(time, 0.34, def.glitchHats, l3);
      this.triggerHiHat(time + stepDur * 0.5, 0.22, true, l3);
    }
  }

  private triggerPadChord(
    time: number,
    rootMidi: number,
    scale: number[],
    dur: number,
    wave: OscillatorType,
    cathedral: boolean,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const intervals = cathedral ? [0, scale[2] ?? 3, scale[4] ?? 7, 12] : [0, scale[4] ?? 7];
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cathedral ? 760 : 380, time);
    filter.frequency.exponentialRampToValueAtTime(cathedral ? 420 : 210, time + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(cathedral ? 0.14 : 0.16, time + 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    filter.connect(env);
    env.connect(dest);

    for (let i = 0; i < intervals.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : wave;
      osc.frequency.setValueAtTime(midiToHz(rootMidi + intervals[i]), time);
      osc.detune.setValueAtTime((i - 1) * 4, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.05);
      osc.onended = () => {
        try {
          osc.disconnect();
        } catch {
          // ignore
        }
      };
    }

    window.setTimeout(() => {
      try {
        filter.disconnect();
        env.disconnect();
      } catch {
        // ignore
      }
    }, Math.ceil((dur + 0.15) * 1000));
  }

  private triggerCrystalBell(
    time: number,
    midi: number,
    dur: number,
    peakGain: number,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const env = this.ctx.createGain();

    const freq = midiToHz(midi);
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 2.0, time);
    modGain.gain.setValueAtTime(freq * 0.45, time);
    modGain.gain.exponentialRampToValueAtTime(1.0, time + dur * 0.6);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(dest);
    if (this.delaySend) env.connect(this.delaySend);

    carrier.start(time);
    mod.start(time);
    carrier.stop(time + dur + 0.03);
    mod.stop(time + dur + 0.03);
    carrier.onended = () => {
      try {
        carrier.disconnect();
        mod.disconnect();
        modGain.disconnect();
        env.disconnect();
      } catch {
        // ignore
      }
    };
  }

  private triggerMutedPulseBass(
    time: number,
    midi: number,
    dur: number,
    wave: OscillatorType,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(midiToHz(midi), time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, time);
    filter.frequency.exponentialRampToValueAtTime(140, time + dur);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.22, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
    osc.onended = () => {
      try {
        osc.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // ignore
      }
    };
  }

  private triggerDrivingBass(
    time: number,
    midi: number,
    dur: number,
    wave: OscillatorType,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    const freq = midiToHz(midi);
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1180, time);
    filter.frequency.exponentialRampToValueAtTime(220, time + dur);
    filter.Q.value = 2.4;

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.26, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(env);
    env.connect(dest);

    osc.start(time);
    sub.start(time);
    osc.stop(time + dur + 0.03);
    sub.stop(time + dur + 0.03);
    osc.onended = () => {
      try {
        osc.disconnect();
        sub.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // ignore
      }
    };
  }

  private triggerLeadNote(
    time: number,
    midi: number,
    dur: number,
    wave: OscillatorType,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(midiToHz(midi), time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, time);
    filter.frequency.exponentialRampToValueAtTime(750, time + dur);
    filter.Q.value = 1.6;

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.15, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    if (this.delaySend) env.connect(this.delaySend);

    osc.start(time);
    osc.stop(time + dur + 0.03);
    osc.onended = () => {
      try {
        osc.disconnect();
        filter.disconnect();
        env.disconnect();
      } catch {
        // ignore
      }
    };
  }

  private triggerKick(time: number, velocity: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.46 * velocity, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);

    osc.connect(env);
    env.connect(dest);
    osc.start(time);
    osc.stop(time + 0.21);
    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // ignore
      }
    };
  }

  private triggerSnare(time: number, velocity: number, metallic: boolean, dest: AudioNode): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(metallic ? 2400 : 1650, time);
    filter.Q.value = metallic ? 2.4 : 1.1;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.28 * velocity, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    src.connect(filter);
    filter.connect(env);
    env.connect(dest);

    // Body punch
    const body = this.ctx.createOscillator();
    const bodyEnv = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(metallic ? 290 : 195, time);
    body.frequency.exponentialRampToValueAtTime(95, time + 0.07);
    bodyEnv.gain.setValueAtTime(0.22 * velocity, time);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
    body.connect(bodyEnv);
    bodyEnv.connect(dest);

    src.start(time);
    src.stop(time + 0.16);
    body.start(time);
    body.stop(time + 0.1);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        env.disconnect();
        body.disconnect();
        bodyEnv.disconnect();
      } catch {
        // ignore
      }
    };
  }

  private triggerHiHat(time: number, velocity: number, crisp: boolean, dest: AudioNode): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(crisp ? 8200 : 6400, time);

    const env = this.ctx.createGain();
    const dur = crisp ? 0.032 : 0.055;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.14 * velocity, time + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(hp);
    hp.connect(env);
    env.connect(dest);

    src.start(time);
    src.stop(time + dur + 0.015);
    src.onended = () => {
      try {
        src.disconnect();
        hp.disconnect();
        env.disconnect();
      } catch {
        // ignore
      }
    };
  }

  public dispose(): void {
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    try {
      for (const g of this.layerGains) g?.disconnect();
      this.delaySend?.disconnect();
      this.delayL?.disconnect();
      this.delayR?.disconnect();
      this.compressor?.disconnect();
      this.chronoLowpass?.disconnect();
      this.musicMasterGain?.disconnect();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}
