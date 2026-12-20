import type { WeaponId } from '../../types/game';
import type {
  AttachmentDef,
  AttachmentId,
  AttachmentSlot,
  BarrelModId,
  CoreModId,
  MagazineModId,
  OpticModId,
  WeaponUpgradeState,
} from '../../types/progression';

export const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'] as const;

export function toRomanMark(level: number): string {
  const clamped = Math.max(1, Math.min(10, Math.round(level)));
  return `MK.${ROMAN_NUMERALS[clamped - 1]}`;
}

export interface WeaponUnlockRequirement {
  weaponId: WeaponId;
  requiredLevel: number;
  shardCost: number;
  prismCoreCost: number;
  starterUnlocked: boolean;
}

export const WEAPON_UNLOCK_REQUIREMENTS: Record<WeaponId, WeaponUnlockRequirement> = {
  k9_spectre: {
    weaponId: 'k9_spectre',
    requiredLevel: 1,
    shardCost: 0,
    prismCoreCost: 0,
    starterUnlocked: true,
  },
  vx47_carbine: {
    weaponId: 'vx47_carbine',
    requiredLevel: 1,
    shardCost: 0,
    prismCoreCost: 0,
    starterUnlocked: true,
  },
  m88_shardbreaker: {
    weaponId: 'm88_shardbreaker',
    requiredLevel: 2,
    shardCost: 350,
    prismCoreCost: 0,
    starterUnlocked: false,
  },
  rail_lance: {
    weaponId: 'rail_lance',
    requiredLevel: 4,
    shardCost: 750,
    prismCoreCost: 1,
    starterUnlocked: false,
  },
  prism_launcher: {
    weaponId: 'prism_launcher',
    requiredLevel: 6,
    shardCost: 1200,
    prismCoreCost: 2,
    starterUnlocked: false,
  },
};

export interface WeaponUpgradeCost {
  nextLevel: number;
  shardCost: number;
  prismCoreCost: number;
}

export function getWeaponUpgradeCost(currentLevel: number): WeaponUpgradeCost | null {
  if (currentLevel >= 10) return null;
  const nextLevel = currentLevel + 1;
  const shardCost = Math.round(140 * Math.pow(nextLevel - 1, 1.38) + 60);
  const prismCoreCost = nextLevel === 5 || nextLevel === 10 ? 1 : 0;
  return { nextLevel, shardCost, prismCoreCost };
}

export interface WeaponLevelScaling {
  damageMult: number;
  rpmMult: number;
  recoilMult: number;
  reloadSpeedMult: number;
}

export function getWeaponLevelScaling(level: number): WeaponLevelScaling {
  const step = Math.max(0, Math.min(9, level - 1));
  return {
    damageMult: 1 + step * 0.085, // Up to +76.5% at MK.X
    rpmMult: 1 + step * 0.022, // Up to +19.8% fire rate
    recoilMult: Math.max(0.68, 1 - step * 0.032), // Up to -28.8% recoil
    reloadSpeedMult: 1 + step * 0.028, // Up to +25.2% reload speed
  };
}

export const ATTACHMENT_SLOT_ORDER: AttachmentSlot[] = ['barrel', 'optic', 'magazine', 'core'];

export const ATTACHMENT_SLOT_LABELS: Record<AttachmentSlot, string> = {
  barrel: 'BARREL MUZZLE',
  optic: 'OPTIC MODULE',
  magazine: 'MAGAZINE FEED',
  core: 'RESONANCE CORE',
};

export const ATTACHMENTS: Record<AttachmentId, AttachmentDef> = {
  // ---- BARREL ----
  barrel_standard: {
    id: 'barrel_standard',
    slot: 'barrel',
    name: 'STANDARD BARREL',
    shortLabel: 'STANDARD',
    description: 'Factory-balanced fluted kinetic barrel.',
    shardCost: 0,
    prismCoreCost: 0,
    modifiers: {},
    visual: { barrelStyle: 'standard' },
  },
  barrel_suppressor: {
    id: 'barrel_suppressor',
    slot: 'barrel',
    name: 'TAC-SUPPRESSOR',
    shortLabel: 'SUPPRESSOR',
    description:
      'Cylindrical matte-black acoustic damper. Muffles audio signature, reduces recoil -20%, and adds +12% crit precision.',
    shardCost: 240,
    prismCoreCost: 0,
    modifiers: {
      recoilMult: 0.8,
      critMultBonus: 0.12,
      spreadMult: 0.9,
      suppressed: true,
    },
    visual: { barrelStyle: 'suppressor' },
  },
  barrel_compensator: {
    id: 'barrel_compensator',
    slot: 'barrel',
    name: 'KINETIC COMPENSATOR',
    shortLabel: 'COMPENSATOR',
    description:
      'Aggressive vented angular muzzle brake. Cuts recoil -35%, boosts velocity +10%, and sharpens muzzle report.',
    shardCost: 310,
    prismCoreCost: 0,
    modifiers: {
      recoilMult: 0.65,
      damageMult: 1.05,
      projectileSpeedMult: 1.1,
    },
    visual: { barrelStyle: 'compensator' },
  },

  // ---- OPTIC ----
  optic_factory: {
    id: 'optic_factory',
    slot: 'optic',
    name: 'FACTORY IRON / HOLO',
    shortLabel: 'FACTORY',
    description: 'Standard issue monolith alignment sights.',
    shardCost: 0,
    prismCoreCost: 0,
    modifiers: {},
    visual: { opticStyle: 'factory' },
  },
  optic_reflex: {
    id: 'optic_reflex',
    slot: 'optic',
    name: 'PRISM REFLEX SIGHT',
    shortLabel: 'REFLEX',
    description:
      'Open-frame cyan holographic sight housing mounted on the top rail. Accelerates ADS transition +20% and tightens ADS spread.',
    shardCost: 220,
    prismCoreCost: 0,
    modifiers: {
      adsSpeedMult: 1.2,
      spreadMult: 0.86,
    },
    visual: { opticStyle: 'reflex' },
  },
  optic_thermal: {
    id: 'optic_thermal',
    slot: 'optic',
    name: 'THERMAL RECON OPTIC',
    shortLabel: 'THERMAL',
    description:
      'Armored digital recon box-optic. While ADS, highlights enemy weakpoints in high-contrast crimson-gold through dust and mist.',
    shardCost: 380,
    prismCoreCost: 1,
    modifiers: {
      critMultBonus: 0.15,
      spreadMult: 0.82,
      thermalHighlights: true,
    },
    visual: { opticStyle: 'thermal' },
  },

  // ---- MAGAZINE ----
  mag_standard: {
    id: 'mag_standard',
    slot: 'magazine',
    name: 'STANDARD MAG',
    shortLabel: 'STANDARD',
    description: 'Standard-capacity brushed alloy feed housing.',
    shardCost: 0,
    prismCoreCost: 0,
    modifiers: {},
    visual: { magazineStyle: 'standard' },
  },
  mag_quick: {
    id: 'mag_quick',
    slot: 'magazine',
    name: 'QUICK-EJECT MAG',
    shortLabel: 'QUICK-EJECT',
    description:
      'Skeletonized tactical mag with flared pull-loop geometry. Accelerates reload speed by +28%.',
    shardCost: 230,
    prismCoreCost: 0,
    modifiers: {
      reloadSpeedMult: 1.28,
    },
    visual: { magazineStyle: 'quick' },
  },
  mag_extended: {
    id: 'mag_extended',
    slot: 'magazine',
    name: 'EXTENDED DRUM / CELL',
    shortLabel: 'EXTENDED +50%',
    description:
      'High-capacity enlarged drum / capacitor cell geometry. Increases magazine capacity by +50%.',
    shardCost: 340,
    prismCoreCost: 0,
    modifiers: {
      magSizeMult: 1.5,
      reloadSpeedMult: 0.94,
    },
    visual: { magazineStyle: 'extended' },
  },

  // ---- RESONANCE CORE ----
  core_kinetic: {
    id: 'core_kinetic',
    slot: 'core',
    name: 'STANDARD KINETIC',
    shortLabel: 'KINETIC',
    description: 'Pure high-mass kinetic impact slugs with classic warm-crimson tracers.',
    shardCost: 0,
    prismCoreCost: 0,
    modifiers: { elementalType: 'kinetic' },
    visual: { coreTintHex: 0xff1e42, tracerHex: 0xffc86b },
  },
  core_cryo: {
    id: 'core_cryo',
    slot: 'core',
    name: 'CRYO-LATTICE CORE',
    shortLabel: 'CRYO-LATTICE',
    description:
      'Weapon accents & tracers glow frost-cyan. Hits inflict CRYO-CHILL (40% slow + 35% bonus shatter damage).',
    shardCost: 420,
    prismCoreCost: 1,
    modifiers: { elementalType: 'cryo', damageMult: 1.06 },
    visual: { coreTintHex: 0x00f0ff, tracerHex: 0x48f5ff },
  },
  core_volt: {
    id: 'core_volt',
    slot: 'core',
    name: 'VOLT-ARC CORE',
    shortLabel: 'VOLT-ARC',
    description:
      'Weapon accents & tracers glow electric gold-cyan. Crits & kills arc 3D lightning to up to 2 nearby hostiles (5.5m) and disrupt shields.',
    shardCost: 480,
    prismCoreCost: 1,
    modifiers: { elementalType: 'volt', damageMult: 1.08 },
    visual: { coreTintHex: 0xffb800, tracerHex: 0xffe46b },
  },
};

export const SLOT_ATTACHMENT_OPTIONS: {
  barrel: BarrelModId[];
  optic: OpticModId[];
  magazine: MagazineModId[];
  core: CoreModId[];
} = {
  barrel: ['barrel_standard', 'barrel_suppressor', 'barrel_compensator'],
  optic: ['optic_factory', 'optic_reflex', 'optic_thermal'],
  magazine: ['mag_standard', 'mag_quick', 'mag_extended'],
  core: ['core_kinetic', 'core_cryo', 'core_volt'],
};

export function createDefaultWeaponUpgradeState(weaponId: WeaponId): WeaponUpgradeState {
  return {
    unlocked: WEAPON_UNLOCK_REQUIREMENTS[weaponId].starterUnlocked,
    level: 1,
    ownedAttachments: ['barrel_standard', 'optic_factory', 'mag_standard', 'core_kinetic'],
    equipped: {
      barrel: 'barrel_standard',
      optic: 'optic_factory',
      magazine: 'mag_standard',
      core: 'core_kinetic',
    },
  };
}
