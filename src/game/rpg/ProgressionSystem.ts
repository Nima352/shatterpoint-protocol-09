import type { WeaponId } from '../../types/game';
import type {
  AttachmentId,
  ContractDefinition,
  ContractTierId,
  DerivedCombatStats,
  DerivedWeaponStats,
  LevelUpBannerEvent,
  PlayerProfile,
  SkillNodeId,
  WeaponUpgradeState,
} from '../../types/progression';
import { WEAPON_CONFIGS, WEAPON_ORDER } from '../rules';
import { SKILL_NODE_MAP } from './SkillTreeData';
import {
  ATTACHMENTS,
  getWeaponLevelScaling,
  getWeaponUpgradeCost,
  toRomanMark,
  WEAPON_UNLOCK_REQUIREMENTS,
} from './WeaponForgeData';

export const MAX_OPERATIVE_LEVEL = 25;
export const SHIELD_PER_LEVEL = 4;
export const HEALTH_PER_LEVEL = 4;
export const BASE_SHIELD = 100;
export const BASE_HEALTH = 100;

export const CONTRACT_DEFINITIONS: Record<ContractTierId, ContractDefinition> = {
  standard: {
    id: 'standard',
    name: 'STANDARD ESCALATION',
    subtitle: 'WAVE 01 ENTRY · BALANCED PROTOCOL',
    startingWave: 1,
    minEnemyLevel: 1,
    shardMultiplier: 1.0,
    guaranteedPrismCores: 0,
    recommendedLevel: 1,
  },
  bounty_t2: {
    id: 'bounty_t2',
    name: 'BOUNTY CONTRACT // TIER II',
    subtitle: 'LV 06+ HOSTILES · 1.8X SHARDS · +1 PRISM CORE',
    startingWave: 4,
    minEnemyLevel: 6,
    shardMultiplier: 1.8,
    guaranteedPrismCores: 1,
    recommendedLevel: 6,
  },
  bounty_t3: {
    id: 'bounty_t3',
    name: 'BOUNTY CONTRACT // TIER III',
    subtitle: 'LV 12+ ELITE HOSTILES · 3.0X SHARDS · +2 PRISM CORES',
    startingWave: 7,
    minEnemyLevel: 12,
    shardMultiplier: 3.0,
    guaranteedPrismCores: 2,
    recommendedLevel: 12,
  },
};

export const CONTRACT_ORDER: ContractTierId[] = ['standard', 'bounty_t2', 'bounty_t3'];

export function xpForNextLevel(level: number): number {
  const clamped = Math.max(1, Math.floor(level));
  if (clamped >= MAX_OPERATIVE_LEVEL) return 0;
  return Math.round(180 * Math.pow(clamped, 1.48));
}

export function applyXpGain(
  profile: PlayerProfile,
  amount: number
): { profile: PlayerProfile; levelUps: LevelUpBannerEvent[] } {
  const gain = Math.max(0, Math.round(amount));
  if (gain <= 0) {
    return { profile, levelUps: [] };
  }

  let level = Math.max(1, Math.min(MAX_OPERATIVE_LEVEL, profile.level));
  let xp = profile.xp + gain;
  let skillPointsEarned = profile.skillPointsEarned;
  const levelUps: LevelUpBannerEvent[] = [];

  while (level < MAX_OPERATIVE_LEVEL) {
    const needed = xpForNextLevel(level);
    if (needed <= 0 || xp < needed) break;
    xp -= needed;
    level += 1;
    skillPointsEarned += 1;
    levelUps.push({
      newLevel: level,
      skillPointsGranted: 1,
      shieldBonus: SHIELD_PER_LEVEL,
      healthBonus: HEALTH_PER_LEVEL,
    });
  }

  if (level >= MAX_OPERATIVE_LEVEL) {
    xp = 0;
  }

  return {
    profile: {
      ...profile,
      level,
      xp,
      totalXp: profile.totalXp + gain,
      skillPointsEarned,
    },
    levelUps,
  };
}

export function getSpentSkillPoints(profile: PlayerProfile): number {
  let spent = 0;
  for (const id of profile.unlockedSkills) {
    const node = SKILL_NODE_MAP[id];
    if (node) spent += node.spCost;
  }
  return spent;
}

export function getSpentSkillPrismCores(profile: PlayerProfile): number {
  let spent = 0;
  for (const id of profile.unlockedSkills) {
    const node = SKILL_NODE_MAP[id];
    if (node) spent += node.prismCoreCost;
  }
  return spent;
}

export function getAvailableSkillPoints(profile: PlayerProfile): number {
  return Math.max(0, profile.skillPointsEarned - getSpentSkillPoints(profile));
}

export function canUnlockSkill(
  profile: PlayerProfile,
  nodeId: SkillNodeId
): { ok: boolean; reason?: string } {
  const node = SKILL_NODE_MAP[nodeId];
  if (!node) return { ok: false, reason: 'UNKNOWN NODE' };
  if (profile.unlockedSkills.includes(nodeId)) {
    return { ok: false, reason: 'ALREADY ACTIVE' };
  }
  for (const req of node.requires) {
    if (!profile.unlockedSkills.includes(req)) {
      const reqNode = SKILL_NODE_MAP[req];
      return { ok: false, reason: `REQUIRES ${reqNode ? reqNode.name : req}` };
    }
  }
  const availSp = getAvailableSkillPoints(profile);
  if (availSp < node.spCost) {
    return { ok: false, reason: `NEED ${node.spCost} SP` };
  }
  if (profile.prismCores < node.prismCoreCost) {
    return { ok: false, reason: `NEED ${node.prismCoreCost} PRISM CORE` };
  }
  return { ok: true };
}

export function unlockSkill(
  profile: PlayerProfile,
  nodeId: SkillNodeId
): { profile: PlayerProfile; unlocked: boolean; reason?: string } {
  const check = canUnlockSkill(profile, nodeId);
  if (!check.ok) {
    return { profile, unlocked: false, reason: check.reason };
  }
  const node = SKILL_NODE_MAP[nodeId];
  return {
    profile: {
      ...profile,
      prismCores: Math.max(0, profile.prismCores - node.prismCoreCost),
      unlockedSkills: [...profile.unlockedSkills, nodeId],
    },
    unlocked: true,
  };
}

export function respecSkills(profile: PlayerProfile): {
  profile: PlayerProfile;
  refundedSp: number;
  refundedCores: number;
} {
  const refundedSp = getSpentSkillPoints(profile);
  const refundedCores = getSpentSkillPrismCores(profile);
  if (profile.unlockedSkills.length === 0) {
    return { profile, refundedSp: 0, refundedCores: 0 };
  }
  return {
    profile: {
      ...profile,
      prismCores: profile.prismCores + refundedCores,
      unlockedSkills: [],
    },
    refundedSp,
    refundedCores,
  };
}

export function canFabricateWeapon(
  profile: PlayerProfile,
  weaponId: WeaponId
): { ok: boolean; reason?: string } {
  const state = profile.weapons[weaponId];
  const req = WEAPON_UNLOCK_REQUIREMENTS[weaponId];
  if (!state || !req) return { ok: false, reason: 'INVALID WEAPON' };
  if (state.unlocked) return { ok: false, reason: 'ALREADY FABRICATED' };
  if (profile.level < req.requiredLevel) {
    return { ok: false, reason: `REQUIRES LV ${String(req.requiredLevel).padStart(2, '0')}` };
  }
  if (profile.resonanceShards < req.shardCost) {
    return { ok: false, reason: `NEED ${req.shardCost} SHARDS` };
  }
  if (profile.prismCores < req.prismCoreCost) {
    return { ok: false, reason: `NEED ${req.prismCoreCost} PRISM CORE` };
  }
  return { ok: true };
}

export function fabricateWeapon(
  profile: PlayerProfile,
  weaponId: WeaponId
): { profile: PlayerProfile; ok: boolean; reason?: string } {
  const check = canFabricateWeapon(profile, weaponId);
  if (!check.ok) return { profile, ok: false, reason: check.reason };
  const req = WEAPON_UNLOCK_REQUIREMENTS[weaponId];
  const cur = profile.weapons[weaponId];
  return {
    ok: true,
    profile: {
      ...profile,
      resonanceShards: Math.max(0, profile.resonanceShards - req.shardCost),
      prismCores: Math.max(0, profile.prismCores - req.prismCoreCost),
      weapons: {
        ...profile.weapons,
        [weaponId]: {
          ...cur,
          unlocked: true,
        },
      },
    },
  };
}

export function canUpgradeWeapon(
  profile: PlayerProfile,
  weaponId: WeaponId
): { ok: boolean; reason?: string } {
  const state = profile.weapons[weaponId];
  if (!state) return { ok: false, reason: 'INVALID WEAPON' };
  if (!state.unlocked) return { ok: false, reason: 'FABRICATE FIRST' };
  const cost = getWeaponUpgradeCost(state.level);
  if (!cost) return { ok: false, reason: 'MAX LEVEL MK.X' };
  if (profile.resonanceShards < cost.shardCost) {
    return { ok: false, reason: `NEED ${cost.shardCost} SHARDS` };
  }
  if (profile.prismCores < cost.prismCoreCost) {
    return { ok: false, reason: `NEED ${cost.prismCoreCost} PRISM CORE` };
  }
  return { ok: true };
}

export function upgradeWeapon(
  profile: PlayerProfile,
  weaponId: WeaponId
): { profile: PlayerProfile; ok: boolean; reason?: string } {
  const check = canUpgradeWeapon(profile, weaponId);
  if (!check.ok) return { profile, ok: false, reason: check.reason };
  const state = profile.weapons[weaponId];
  const cost = getWeaponUpgradeCost(state.level)!;
  return {
    ok: true,
    profile: {
      ...profile,
      resonanceShards: Math.max(0, profile.resonanceShards - cost.shardCost),
      prismCores: Math.max(0, profile.prismCores - cost.prismCoreCost),
      weapons: {
        ...profile.weapons,
        [weaponId]: {
          ...state,
          level: cost.nextLevel,
        },
      },
    },
  };
}

export function canUnlockOrEquipAttachment(
  profile: PlayerProfile,
  weaponId: WeaponId,
  attachmentId: AttachmentId
): { ok: boolean; owned: boolean; equipped: boolean; reason?: string } {
  const state = profile.weapons[weaponId];
  const def = ATTACHMENTS[attachmentId];
  if (!state || !def) {
    return { ok: false, owned: false, equipped: false, reason: 'INVALID MODULE' };
  }
  if (!state.unlocked) {
    return { ok: false, owned: false, equipped: false, reason: 'WEAPON LOCKED' };
  }
  const owned = state.ownedAttachments.includes(attachmentId);
  const equipped = state.equipped[def.slot] === attachmentId;
  if (equipped) {
    return { ok: true, owned: true, equipped: true };
  }
  if (owned) {
    return { ok: true, owned: true, equipped: false };
  }
  if (profile.resonanceShards < def.shardCost) {
    return {
      ok: false,
      owned: false,
      equipped: false,
      reason: `NEED ${def.shardCost} SHARDS`,
    };
  }
  if (profile.prismCores < def.prismCoreCost) {
    return {
      ok: false,
      owned: false,
      equipped: false,
      reason: `NEED ${def.prismCoreCost} PRISM CORE`,
    };
  }
  return { ok: true, owned: false, equipped: false };
}

export function unlockOrEquipAttachment(
  profile: PlayerProfile,
  weaponId: WeaponId,
  attachmentId: AttachmentId
): { profile: PlayerProfile; ok: boolean; purchased: boolean; reason?: string } {
  const check = canUnlockOrEquipAttachment(profile, weaponId, attachmentId);
  if (!check.ok) {
    return { profile, ok: false, purchased: false, reason: check.reason };
  }
  const state = profile.weapons[weaponId];
  const def = ATTACHMENTS[attachmentId];
  if (check.equipped) {
    return { profile, ok: true, purchased: false };
  }

  const nextOwned = check.owned
    ? state.ownedAttachments
    : [...state.ownedAttachments, attachmentId];
  const nextShards = check.owned
    ? profile.resonanceShards
    : Math.max(0, profile.resonanceShards - def.shardCost);
  const nextCores = check.owned
    ? profile.prismCores
    : Math.max(0, profile.prismCores - def.prismCoreCost);

  const nextEquipped: WeaponUpgradeState['equipped'] = {
    ...state.equipped,
    [def.slot]: attachmentId,
  };

  return {
    ok: true,
    purchased: !check.owned,
    profile: {
      ...profile,
      resonanceShards: nextShards,
      prismCores: nextCores,
      weapons: {
        ...profile.weapons,
        [weaponId]: {
          ...state,
          ownedAttachments: nextOwned,
          equipped: nextEquipped,
        },
      },
    },
  };
}

export function computeDerivedWeaponStats(
  weaponId: WeaponId,
  upgrade: WeaponUpgradeState,
  skillSet: Set<SkillNodeId>,
  levelOverride?: number,
  globalDamageMult = 1.0
): DerivedWeaponStats {
  const base = WEAPON_CONFIGS[weaponId];
  const level = Math.max(1, Math.min(10, levelOverride ?? upgrade.level));
  const scale = getWeaponLevelScaling(level);

  const barrel = ATTACHMENTS[upgrade.equipped.barrel] ?? ATTACHMENTS.barrel_standard;
  const optic = ATTACHMENTS[upgrade.equipped.optic] ?? ATTACHMENTS.optic_factory;
  const mag = ATTACHMENTS[upgrade.equipped.magazine] ?? ATTACHMENTS.mag_standard;
  const core = ATTACHMENTS[upgrade.equipped.core] ?? ATTACHMENTS.core_kinetic;

  const mods = [barrel.modifiers, optic.modifiers, mag.modifiers, core.modifiers];

  let damageMult = scale.damageMult * globalDamageMult;
  let rpmMult = scale.rpmMult;
  let recoilMult = scale.recoilMult;
  let spreadMult = 1.0;
  let adsSpeedMult = skillSet.has('B1') ? 1.25 : 1.0;
  let reloadSpeedMult = scale.reloadSpeedMult * (skillSet.has('B2') ? 1.3 : 1.0);
  let magSizeMult = 1.0;
  let critMultBonus = skillSet.has('B1') ? 0.25 : 0.0;
  let projectileSpeedMult = 1.0;
  let suppressed = false;
  let thermalHighlights = false;

  for (const m of mods) {
    if (m.damageMult) damageMult *= m.damageMult;
    if (m.recoilMult) recoilMult *= m.recoilMult;
    if (m.spreadMult) spreadMult *= m.spreadMult;
    if (m.adsSpeedMult) adsSpeedMult *= m.adsSpeedMult;
    if (m.reloadSpeedMult) reloadSpeedMult *= m.reloadSpeedMult;
    if (m.magSizeMult) magSizeMult *= m.magSizeMult;
    if (m.critMultBonus) critMultBonus += m.critMultBonus;
    if (m.projectileSpeedMult) projectileSpeedMult *= m.projectileSpeedMult;
    if (m.suppressed) suppressed = true;
    if (m.thermalHighlights) thermalHighlights = true;
  }

  const magSize = Math.max(1, Math.round(base.magSize * magSizeMult));
  const reserveMax = Math.max(magSize * 4, Math.round(base.reserveMax * magSizeMult));
  const elementalType = core.modifiers.elementalType ?? 'kinetic';

  return {
    weaponId,
    level,
    romanLevel: toRomanMark(level),
    damage: Math.round(base.damage * damageMult),
    rpm: Math.round(base.rpm * rpmMult),
    reloadTime: Math.max(0.22, Number((base.reloadTime / reloadSpeedMult).toFixed(2))),
    magSize,
    reserveMax,
    recoilPitch: Number((base.recoilPitch * recoilMult).toFixed(4)),
    recoilYaw: Number((base.recoilYaw * recoilMult).toFixed(4)),
    hipSpread: Number((base.hipSpread * spreadMult).toFixed(4)),
    adsSpread: Number((base.adsSpread * spreadMult).toFixed(4)),
    adsSpeedMult: Number(adsSpeedMult.toFixed(2)),
    critMultiplierBonus: Number(critMultBonus.toFixed(2)),
    armorShieldDamageMult: skillSet.has('B3') ? 1.45 : 1.0,
    projectileSpeedMult: Number(projectileSpeedMult.toFixed(2)),
    suppressed,
    thermalHighlights,
    elementalType,
    coreTintHex: core.visual.coreTintHex ?? base.tracerColor,
    tracerHex: core.visual.tracerHex ?? base.tracerColor,
    equipped: { ...upgrade.equipped },
  };
}

export function computeDerivedCombatStats(
  profile: PlayerProfile,
  sector04Choice: 'NONE' | 'SAVE_MATRIX' | 'DRAIN_CORE' = 'NONE'
): DerivedCombatStats {
  const skills = new Set<SkillNodeId>(profile.unlockedSkills);
  const lvlBonus = Math.max(0, profile.level - 1);
  const neuralOverloadActive = sector04Choice === 'DRAIN_CORE';
  const weaponDamageBonus = neuralOverloadActive ? 1.15 : 1.0;

  const weapons = {} as Record<WeaponId, DerivedWeaponStats>;
  for (const wid of WEAPON_ORDER) {
    weapons[wid] = computeDerivedWeaponStats(
      wid,
      profile.weapons[wid],
      skills,
      undefined,
      weaponDamageBonus
    );
  }

  const rawShield = BASE_SHIELD + lvlBonus * SHIELD_PER_LEVEL;
  const maxShield = neuralOverloadActive ? Math.round(rawShield * 0.9) : rawShield;

  return {
    level: profile.level,
    maxShield,
    maxHealth: BASE_HEALTH + lvlBonus * HEALTH_PER_LEVEL,
    maxChronoEnergy: skills.has('C1') ? 140 : 100,
    chronoRechargeMult: skills.has('C1') ? 1.25 : 1.0,
    chronoTimeScale: skills.has('C2') ? 0.18 : 0.25,
    chronoPlayerNimbleBlend: skills.has('C2') ? 0.62 : 0.45,
    slideDurationMult: skills.has('K1') ? 1.35 : 1.0,
    slideSpeedMult: skills.has('K1') ? 1.18 : 1.0,
    slideZeroDrag: skills.has('K1'),
    slideReloadFraction: skills.has('K2') ? 0.4 : 0,
    wallRunDurationMult: skills.has('K3') ? 1.6 : 1.0,
    wallRunSpeedMult: skills.has('K3') ? 1.2 : 1.0,
    wallRunStabilityBonus: skills.has('K3') ? 0.25 : 0,
    airDashUnlocked: skills.has('K4'),
    siphonMomentumShield: skills.has('K5') ? 22 : 0,
    siphonMomentumSpeedBoost: skills.has('K5') ? 0.15 : 0,
    kineticSlamUnlocked: skills.has('K6'),
    critDamageBonus: skills.has('B1') ? 0.25 : 0,
    adsTransitionMult: skills.has('B1') ? 1.25 : 1.0,
    reloadSpeedMult: skills.has('B2') ? 1.3 : 1.0,
    swapSpeedMult: skills.has('B2') ? 1.35 : 1.0,
    armorShieldDamageMult: skills.has('B3') ? 1.45 : 1.0,
    critKillRefundActive: skills.has('B4'),
    crystalShrapnelActive: skills.has('B5'),
    overdriveCascadeActive: skills.has('B6'),
    thermalOpticsInChrono: skills.has('C3'),
    chronoKillEnergyRefund: skills.has('C4') ? 22 : 0,
    chronoHeadshotEnergyRefund: skills.has('C4') ? 35 : 0,
    phaseBufferActive: skills.has('C5'),
    chronoRepulseWaveActive: skills.has('C6'),
    neuralOverloadActive,
    activeSkillCount: skills.size,
    weapons,
  };
}

export function getWaveEnemyLevel(waveNumber: number, contractId: ContractTierId): number {
  const contract = CONTRACT_DEFINITIONS[contractId] ?? CONTRACT_DEFINITIONS.standard;
  const w = Math.max(1, Math.floor(waveNumber));
  const waveBase = w <= 1 ? 1 : Math.min(30, (w - 1) * 2);
  return Math.max(contract.minEnemyLevel, waveBase);
}

export interface EnemyLevelScaling {
  enemyLevel: number;
  hpMult: number;
  damageMult: number;
  xpMult: number;
  shardMult: number;
  highThreat: boolean;
  armorDamageReduction: number;
}

export function getEnemyLevelScaling(enemyLevel: number, playerLevel: number): EnemyLevelScaling {
  const eLvl = Math.max(1, Math.floor(enemyLevel));
  const pLvl = Math.max(1, Math.floor(playerLevel));
  const highThreat = eLvl - pLvl >= 3;
  return {
    enemyLevel: eLvl,
    hpMult: Number((1 + (eLvl - 1) * 0.16).toFixed(3)),
    damageMult: Number((1 + (eLvl - 1) * 0.09).toFixed(3)),
    xpMult: Number((1 + (eLvl - 1) * 0.14).toFixed(3)),
    shardMult: Number((1 + (eLvl - 1) * 0.12).toFixed(3)),
    highThreat,
    armorDamageReduction: highThreat ? 0.18 : 0,
  };
}
