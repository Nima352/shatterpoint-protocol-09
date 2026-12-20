import type { GraphicsSettings, StyleRank, WeaponId } from '../../types/game';
import type {
  AttachmentId,
  BarrelModId,
  CoreModId,
  LifetimeTelemetry,
  MagazineModId,
  OpticModId,
  PlayerProfile,
  SaveDataV1,
  SkillNodeId,
  WeaponUpgradeState,
} from '../../types/progression';
import { createDefaultSettings, STYLE_RANK_ORDER, WEAPON_ORDER } from '../rules';
import { createDefaultKeybinds, sanitizeKeybinds } from '../InputManager';
import { SKILL_NODE_MAP } from './SkillTreeData';
import { ATTACHMENTS, createDefaultWeaponUpgradeState } from './WeaponForgeData';
import { MAX_OPERATIVE_LEVEL } from './ProgressionSystem';

export const SAVE_STORAGE_KEY = 'shatterpoint_save_v1';
const LEGACY_STORAGE_KEY = 'shatterpoint_p09_save_v1';

export function createDefaultLifetimeTelemetry(): LifetimeTelemetry {
  return {
    totalEnemiesShattered: 0,
    highestWaveCleared: 0,
    peakStyleRank: 'D',
    totalCrits: 0,
    totalGlassAndConcreteDestroyed: 0,
    killsByWeapon: {
      k9_spectre: 0,
      vx47_carbine: 0,
      m88_shardbreaker: 0,
      rail_lance: 0,
      prism_launcher: 0,
    },
    bestDrillScore: 0,
    endlessBestWave: 0,
    endlessHighScore: 0,
    bossesDefeated: 0,
    bountiesCompleted: 0,
  };
}

export function createDefaultPlayerProfile(): PlayerProfile {
  const weapons = {} as Record<WeaponId, WeaponUpgradeState>;
  for (const wid of WEAPON_ORDER) {
    weapons[wid] = createDefaultWeaponUpgradeState(wid);
  }
  return {
    callsign: 'UNIT-09 // VANGUARD',
    level: 1,
    xp: 0,
    totalXp: 0,
    skillPointsEarned: 1, // 1 starter tactical point at LV 01; +1 per level up through LV 25
    resonanceShards: 180,
    prismCores: 0,
    unlockedSkills: [],
    weapons,
    telemetry: createDefaultLifetimeTelemetry(),
  };
}

export function createDefaultSaveData(settingsOverride?: GraphicsSettings): SaveDataV1 {
  return {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    profile: createDefaultPlayerProfile(),
    settings: settingsOverride ? { ...settingsOverride } : createDefaultSettings('ULTRA'),
    sandboxOverride: false,
    unlockedSectors: [1],
    completedSectors: [],
    discoveredLogs: [],
    sector04Choice: 'NONE',
    unlockedEndings: [],
    goldenVisorUnlocked: false,
    goldenVisorEnabled: false,
    endlessBestWave: 0,
    endlessHighScore: 0,
    defeatedBossIds: [],
    bountiesCompleted: 0,
    keybinds: createDefaultKeybinds(),
  };
}

export function createSandboxProfile(baseTelemetry?: LifetimeTelemetry): PlayerProfile {
  const weapons = {} as Record<WeaponId, WeaponUpgradeState>;
  for (const wid of WEAPON_ORDER) {
    weapons[wid] = {
      unlocked: true,
      level: 5,
      ownedAttachments: Object.keys(ATTACHMENTS) as AttachmentId[],
      equipped: {
        barrel: 'barrel_standard',
        optic: 'optic_factory',
        magazine: 'mag_standard',
        core: 'core_kinetic',
      },
    };
  }
  return {
    callsign: 'UNIT-09 // SANDBOX',
    level: MAX_OPERATIVE_LEVEL,
    xp: 0,
    totalXp: 0,
    skillPointsEarned: 36, // Enough to test every single skill node simultaneously
    resonanceShards: 99999,
    prismCores: 50,
    unlockedSkills: [],
    weapons,
    telemetry: baseTelemetry ? cloneTelemetry(baseTelemetry) : createDefaultLifetimeTelemetry(),
  };
}

function cloneTelemetry(t: LifetimeTelemetry): LifetimeTelemetry {
  return {
    ...t,
    killsByWeapon: { ...t.killsByWeapon },
  };
}

export function cloneProfile(profile: PlayerProfile): PlayerProfile {
  const weapons = {} as Record<WeaponId, WeaponUpgradeState>;
  for (const wid of WEAPON_ORDER) {
    const w = profile.weapons[wid];
    weapons[wid] = {
      unlocked: w.unlocked,
      level: w.level,
      ownedAttachments: [...w.ownedAttachments],
      equipped: { ...w.equipped },
    };
  }
  return {
    ...profile,
    unlockedSkills: [...profile.unlockedSkills],
    weapons,
    telemetry: cloneTelemetry(profile.telemetry),
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeWeaponState(wid: WeaponId, raw: unknown): WeaponUpgradeState {
  const def = createDefaultWeaponUpgradeState(wid);
  if (!isObject(raw)) return def;

  const ownedRaw = Array.isArray(raw.ownedAttachments) ? raw.ownedAttachments : def.ownedAttachments;
  const ownedSet = new Set<AttachmentId>(def.ownedAttachments);
  for (const item of ownedRaw) {
    if (typeof item === 'string' && item in ATTACHMENTS) {
      ownedSet.add(item as AttachmentId);
    }
  }

  const eqRaw = isObject(raw.equipped) ? raw.equipped : {};
  const pickMod = <T extends AttachmentId>(val: unknown, slot: string, fallback: T): T => {
    if (typeof val === 'string' && val in ATTACHMENTS) {
      const mod = ATTACHMENTS[val as AttachmentId];
      if (mod.slot === slot) {
        ownedSet.add(val as AttachmentId);
        return val as T;
      }
    }
    return fallback;
  };

  return {
    unlocked: typeof raw.unlocked === 'boolean' ? raw.unlocked || def.unlocked : def.unlocked,
    level: Math.round(clampNum(raw.level, 1, 10, def.level)),
    ownedAttachments: Array.from(ownedSet),
    equipped: {
      barrel: pickMod<BarrelModId>(eqRaw.barrel, 'barrel', 'barrel_standard'),
      optic: pickMod<OpticModId>(eqRaw.optic, 'optic', 'optic_factory'),
      magazine: pickMod<MagazineModId>(eqRaw.magazine, 'magazine', 'mag_standard'),
      core: pickMod<CoreModId>(eqRaw.core, 'core', 'core_kinetic'),
    },
  };
}

function sanitizeProfile(raw: unknown): PlayerProfile {
  const def = createDefaultPlayerProfile();
  if (!isObject(raw)) return def;

  const level = Math.round(clampNum(raw.level, 1, MAX_OPERATIVE_LEVEL, def.level));
  const skillPointsEarned = Math.round(
    clampNum(raw.skillPointsEarned, level, 60, Math.max(def.skillPointsEarned, level))
  );

  const unlockedSkills: SkillNodeId[] = [];
  if (Array.isArray(raw.unlockedSkills)) {
    const seen = new Set<SkillNodeId>();
    for (const s of raw.unlockedSkills) {
      if (typeof s === 'string' && s in SKILL_NODE_MAP && !seen.has(s as SkillNodeId)) {
        seen.add(s as SkillNodeId);
        unlockedSkills.push(s as SkillNodeId);
      }
    }
  }

  const weaponsRaw = isObject(raw.weapons) ? raw.weapons : {};
  const weapons = {} as Record<WeaponId, WeaponUpgradeState>;
  for (const wid of WEAPON_ORDER) {
    weapons[wid] = sanitizeWeaponState(wid, weaponsRaw[wid]);
  }

  const telRaw = isObject(raw.telemetry) ? raw.telemetry : {};
  const killsRaw = isObject(telRaw.killsByWeapon) ? telRaw.killsByWeapon : {};
  const peakRaw = telRaw.peakStyleRank;
  const peakStyleRank: StyleRank =
    typeof peakRaw === 'string' && STYLE_RANK_ORDER.includes(peakRaw as StyleRank)
      ? (peakRaw as StyleRank)
      : 'D';

  const telemetry: LifetimeTelemetry = {
    totalEnemiesShattered: Math.round(clampNum(telRaw.totalEnemiesShattered, 0, 9999999, 0)),
    highestWaveCleared: Math.round(clampNum(telRaw.highestWaveCleared, 0, 9999, 0)),
    peakStyleRank,
    totalCrits: Math.round(clampNum(telRaw.totalCrits, 0, 9999999, 0)),
    totalGlassAndConcreteDestroyed: Math.round(
      clampNum(telRaw.totalGlassAndConcreteDestroyed, 0, 9999999, 0)
    ),
    killsByWeapon: {
      k9_spectre: Math.round(clampNum(killsRaw.k9_spectre, 0, 9999999, 0)),
      vx47_carbine: Math.round(clampNum(killsRaw.vx47_carbine, 0, 9999999, 0)),
      m88_shardbreaker: Math.round(clampNum(killsRaw.m88_shardbreaker, 0, 9999999, 0)),
      rail_lance: Math.round(clampNum(killsRaw.rail_lance, 0, 9999999, 0)),
      prism_launcher: Math.round(clampNum(killsRaw.prism_launcher, 0, 9999999, 0)),
    },
    bestDrillScore: Math.round(clampNum(telRaw.bestDrillScore, 0, 99999999, 0)),
    endlessBestWave: Math.round(clampNum(telRaw.endlessBestWave, 0, 9999, 0)),
    endlessHighScore: Math.round(clampNum(telRaw.endlessHighScore, 0, 999999999, 0)),
    bossesDefeated: Math.round(clampNum(telRaw.bossesDefeated, 0, 999999, 0)),
    bountiesCompleted: Math.round(clampNum(telRaw.bountiesCompleted, 0, 999999, 0)),
  };

  return {
    callsign:
      typeof raw.callsign === 'string' && raw.callsign.trim().length > 0
        ? raw.callsign.trim().slice(0, 32)
        : def.callsign,
    level,
    xp: Math.round(clampNum(raw.xp, 0, 9999999, 0)),
    totalXp: Math.round(clampNum(raw.totalXp, 0, 999999999, 0)),
    skillPointsEarned,
    resonanceShards: Math.round(clampNum(raw.resonanceShards, 0, 99999999, def.resonanceShards)),
    prismCores: Math.round(clampNum(raw.prismCores, 0, 99999, 0)),
    unlockedSkills,
    weapons,
    telemetry,
  };
}

function sanitizeSettings(raw: unknown): GraphicsSettings {
  const def = createDefaultSettings('ULTRA');
  if (!isObject(raw)) return def;
  return {
    ...def,
    preset:
      raw.preset === 'LOW' ||
      raw.preset === 'HIGH' ||
      raw.preset === 'ULTRA' ||
      raw.preset === 'OVERDRIVE_RTX'
        ? raw.preset
        : def.preset,
    resolutionScale:
      raw.resolutionScale === 0.75 || raw.resolutionScale === 1.0 || raw.resolutionScale === 1.5
        ? raw.resolutionScale
        : def.resolutionScale,
    fov: clampNum(raw.fov, 75, 110, def.fov),
    mouseSensitivity: clampNum(raw.mouseSensitivity, 0.1, 3.0, def.mouseSensitivity),
    adsSensitivityMult: clampNum(raw.adsSensitivityMult, 0.3, 1.2, def.adsSensitivityMult),
    invertY: typeof raw.invertY === 'boolean' ? raw.invertY : def.invertY,
    adsMode: raw.adsMode === 'hold' || raw.adsMode === 'toggle' ? raw.adsMode : def.adsMode,
    crouchMode:
      raw.crouchMode === 'hold' || raw.crouchMode === 'toggle' ? raw.crouchMode : def.crouchMode,
    screenShakeIntensity: clampNum(raw.screenShakeIntensity, 0, 1, def.screenShakeIntensity),
    bloomEnabled: typeof raw.bloomEnabled === 'boolean' ? raw.bloomEnabled : def.bloomEnabled,
    bloomIntensity: clampNum(raw.bloomIntensity, 0, 1.5, def.bloomIntensity),
    shadowResolution:
      raw.shadowResolution === 512 ||
      raw.shadowResolution === 1024 ||
      raw.shadowResolution === 2048 ||
      raw.shadowResolution === 4096
        ? raw.shadowResolution
        : def.shadowResolution,
    filmGrainAndChromatic:
      typeof raw.filmGrainAndChromatic === 'boolean'
        ? raw.filmGrainAndChromatic
        : def.filmGrainAndChromatic,
    masterVolume: clampNum(raw.masterVolume, 0, 1, def.masterVolume),
    sfxVolume: clampNum(raw.sfxVolume, 0, 1, def.sfxVolume),
    ambientVolume: clampNum(raw.ambientVolume, 0, 1, def.ambientVolume),
    musicVolume: clampNum(raw.musicVolume, 0, 1, def.musicVolume),
    adaptiveMusicEnabled:
      typeof raw.adaptiveMusicEnabled === 'boolean'
        ? raw.adaptiveMusicEnabled
        : def.adaptiveMusicEnabled,
    commsVolume: clampNum(raw.commsVolume, 0, 1, def.commsVolume),
    spatialAudioEnabled:
      typeof raw.spatialAudioEnabled === 'boolean'
        ? raw.spatialAudioEnabled
        : def.spatialAudioEnabled,
    headbobEnabled: typeof raw.headbobEnabled === 'boolean' ? raw.headbobEnabled : def.headbobEnabled,
    damageNumbersEnabled:
      typeof raw.damageNumbersEnabled === 'boolean'
        ? raw.damageNumbersEnabled
        : def.damageNumbersEnabled,
    telemetryFeedEnabled:
      typeof raw.telemetryFeedEnabled === 'boolean'
        ? raw.telemetryFeedEnabled
        : def.telemetryFeedEnabled,
    crosshairPreset:
      raw.crosshairPreset === 'DYNAMIC' ||
      raw.crosshairPreset === 'STATIC_DOT' ||
      raw.crosshairPreset === 'MINIMAL_BRACKET'
        ? raw.crosshairPreset
        : def.crosshairPreset,
    crosshairColor:
      raw.crosshairColor === 'WHITE' ||
      raw.crosshairColor === 'CYAN' ||
      raw.crosshairColor === 'CRIMSON' ||
      raw.crosshairColor === 'GOLD'
        ? raw.crosshairColor
        : def.crosshairColor,
    volumetricShafts:
      typeof raw.volumetricShafts === 'boolean' ? raw.volumetricShafts : def.volumetricShafts,
    maxShards: clampNum(raw.maxShards, 100, 2000, def.maxShards),
    dprCap: clampNum(raw.dprCap, 1.0, 2.0, def.dprCap),
  };
}

export function parseAndValidateSaveJson(
  rawJson: string
): { ok: true; data: SaveDataV1 } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'INVALID JSON SYNTAX' };
  }

  if (!isObject(parsed)) {
    return { ok: false, error: 'SAVE PAYLOAD MUST BE AN OBJECT' };
  }

  if (parsed.schemaVersion !== 1) {
    return { ok: false, error: 'UNSUPPORTED SCHEMA VERSION (EXPECTED V1)' };
  }

  if (!isObject(parsed.profile)) {
    return { ok: false, error: 'MISSING OPERATIVE PROFILE BLOCK' };
  }

  const sector04 = parsed.sector04Choice;
  const safeChoice: SaveDataV1['sector04Choice'] =
    sector04 === 'SAVE_MATRIX' || sector04 === 'DRAIN_CORE' ? sector04 : 'NONE';

  const data: SaveDataV1 = {
    schemaVersion: 1,
    savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    profile: sanitizeProfile(parsed.profile),
    settings: sanitizeSettings(parsed.settings),
    sandboxOverride: typeof parsed.sandboxOverride === 'boolean' ? parsed.sandboxOverride : false,
    unlockedSectors: Array.isArray(parsed.unlockedSectors)
      ? parsed.unlockedSectors.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [1],
    completedSectors: Array.isArray(parsed.completedSectors)
      ? parsed.completedSectors.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [],
    discoveredLogs: Array.isArray(parsed.discoveredLogs)
      ? parsed.discoveredLogs.filter((s): s is string => typeof s === 'string')
      : [],
    sector04Choice: safeChoice,
    unlockedEndings: Array.isArray(parsed.unlockedEndings)
      ? parsed.unlockedEndings.filter((s): s is string => typeof s === 'string')
      : [],
    goldenVisorUnlocked:
      typeof parsed.goldenVisorUnlocked === 'boolean'
        ? parsed.goldenVisorUnlocked
        : Array.isArray(parsed.unlockedEndings) && parsed.unlockedEndings.includes('OVERRIDE'),
    goldenVisorEnabled: typeof parsed.goldenVisorEnabled === 'boolean' ? parsed.goldenVisorEnabled : false,
    endlessBestWave: Math.round(
      clampNum(parsed.endlessBestWave, 0, 9999, sanitizeProfile(parsed.profile).telemetry.endlessBestWave)
    ),
    endlessHighScore: Math.round(
      clampNum(parsed.endlessHighScore, 0, 999999999, sanitizeProfile(parsed.profile).telemetry.endlessHighScore)
    ),
    defeatedBossIds: Array.isArray(parsed.defeatedBossIds)
      ? parsed.defeatedBossIds.filter((s): s is string => typeof s === 'string')
      : [],
    bountiesCompleted: Math.round(clampNum(parsed.bountiesCompleted, 0, 999999, 0)),
    keybinds: sanitizeKeybinds(parsed.keybinds),
  };

  if (data.unlockedSectors.length === 0) {
    data.unlockedSectors = [1];
  }

  return { ok: true, data };
}

export function exportSaveJson(save: SaveDataV1): string {
  const snapshot: SaveDataV1 = {
    ...save,
    savedAt: new Date().toISOString(),
  };
  return JSON.stringify(snapshot, null, 2);
}

export function resetSaveProfile(current: SaveDataV1): SaveDataV1 {
  return {
    ...createDefaultSaveData(current.settings),
    keybinds: { ...current.keybinds },
    sandboxOverride: false,
  };
}

export function loadSaveFromStorage(storage?: Pick<Storage, 'getItem'>): SaveDataV1 {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return createDefaultSaveData();

  try {
    const raw = store.getItem(SAVE_STORAGE_KEY);
    if (raw) {
      const result = parseAndValidateSaveJson(raw);
      if (result.ok) return result.data;
    }

    // Attempt gentle migration from Phase 1-3 key if present
    const legacyRaw = store.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (isObject(legacy)) {
        const migrated = createDefaultSaveData(sanitizeSettings(legacy.settings));
        if (typeof legacy.bestDrillScore === 'number' && Number.isFinite(legacy.bestDrillScore)) {
          migrated.profile.telemetry.bestDrillScore = Math.max(0, Math.round(legacy.bestDrillScore));
        }
        if (typeof legacy.bestWaveReached === 'number' && Number.isFinite(legacy.bestWaveReached)) {
          migrated.profile.telemetry.highestWaveCleared = Math.max(
            0,
            Math.round(legacy.bestWaveReached)
          );
        }
        if (
          typeof legacy.totalResonanceShards === 'number' &&
          Number.isFinite(legacy.totalResonanceShards)
        ) {
          migrated.profile.resonanceShards = Math.max(
            migrated.profile.resonanceShards,
            Math.round(legacy.totalResonanceShards)
          );
        }
        return migrated;
      }
    }
  } catch {
    // Corrupted localStorage payload -> fall back cleanly without crashing
  }

  return createDefaultSaveData();
}

export function persistSaveToStorage(
  save: SaveDataV1,
  storage?: Pick<Storage, 'setItem'>
): SaveDataV1 {
  const updated: SaveDataV1 = {
    ...save,
    savedAt: new Date().toISOString(),
  };
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (store) {
    try {
      store.setItem(SAVE_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return updated;
}
