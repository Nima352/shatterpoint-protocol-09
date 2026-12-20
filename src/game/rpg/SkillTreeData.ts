import type { SkillBranch, SkillNodeDef, SkillNodeId } from '../../types/progression';

export const SKILL_BRANCH_META: Record<
  SkillBranch,
  {
    title: string;
    subtitle: string;
    accentHex: string;
    dimHex: string;
  }
> = {
  KINETIC: {
    title: 'KINETIC',
    subtitle: 'MOBILITY · IMPACT · AGGRESSION',
    accentHex: '#E4E6EB',
    dimHex: 'rgba(228, 230, 235, 0.25)',
  },
  BALLISTICS: {
    title: 'BALLISTICS',
    subtitle: 'LETHALITY · SHATTER · OVERDRIVE',
    accentHex: '#FF1E42',
    dimHex: 'rgba(255, 30, 66, 0.28)',
  },
  CHRONO: {
    title: 'CHRONO',
    subtitle: 'TIME DILATION · OPTICS · DEFLECTION',
    accentHex: '#00F0FF',
    dimHex: 'rgba(0, 240, 255, 0.28)',
  },
};

export const SKILL_TREE_NODES: SkillNodeDef[] = [
  // ================= BRANCH I: KINETIC (Mobility & Aggression) =================
  {
    id: 'K1',
    branch: 'KINETIC',
    tier: 1,
    column: 1,
    name: 'FRICTIONLESS SLIDE',
    shortTag: 'SLIDE +35%',
    description:
      'Increases momentum slide duration by +35%, slide velocity by +18%, and eliminates obsidian floor slide drag.',
    spCost: 1,
    prismCoreCost: 0,
    requires: [],
  },
  {
    id: 'K2',
    branch: 'KINETIC',
    tier: 2,
    column: 0,
    name: 'TACTICAL SLIDE-LOAD',
    shortTag: 'SLIDE RELOAD 40%',
    description:
      'Initiating a Momentum Slide automatically reloads 40% of your active magazine from reserve with a kinetic zip-lock cue.',
    spCost: 1,
    prismCoreCost: 0,
    requires: ['K1'],
  },
  {
    id: 'K3',
    branch: 'KINETIC',
    tier: 2,
    column: 2,
    name: 'WALL-GRIP SERVOS',
    shortTag: 'WALL-RUN +60%',
    description:
      'Extends Wall-Run duration by +60%, increases Wall-Run speed by +20%, and improves weapon stability by +25% on walls.',
    spCost: 1,
    prismCoreCost: 0,
    requires: ['K1'],
  },
  {
    id: 'K4',
    branch: 'KINETIC',
    tier: 3,
    column: 0,
    name: 'DUAL-VECTOR AIR DASH',
    shortTag: 'AIR SHIFT DASH',
    description:
      'Unlocks a directional mid-air Kinetic Dash (tap Shift while airborne, 2.2s cooldown) to dodge sniper locks or clear atrium chasms.',
    spCost: 2,
    prismCoreCost: 0,
    requires: ['K2'],
  },
  {
    id: 'K5',
    branch: 'KINETIC',
    tier: 3,
    column: 2,
    name: 'SIPHON MOMENTUM',
    shortTag: '+22 SHIELD ON MOVE KILL',
    description:
      'Eliminating any hostile while Sliding, Wall-Running, or Airborne restores +22 Kinetic Shield and grants +15% speed for 3s.',
    spCost: 2,
    prismCoreCost: 0,
    requires: ['K3'],
  },
  {
    id: 'K6',
    branch: 'KINETIC',
    tier: 4,
    column: 1,
    name: 'KINETIC SLAM',
    shortTag: 'AIR [C] SHOCKWAVE SLAM',
    description:
      'CAPSTONE: Press C/Ctrl while airborne (>=2.2m) to slam downward, shattering nearby glass and unleashing a 7m stagger shockwave scaled by fall height.',
    spCost: 3,
    prismCoreCost: 1,
    requires: ['K4', 'K5'],
    isCapstone: true,
  },

  // ================= BRANCH II: BALLISTICS (Lethality & Shattering) =================
  {
    id: 'B1',
    branch: 'BALLISTICS',
    tier: 1,
    column: 1,
    name: 'PRECISION FRACTURE',
    shortTag: 'CRIT +25% · ADS +25%',
    description:
      'Increases Critical / Weakpoint damage multiplier by +25% and accelerates Aim-Down-Sights transition speed by +25%.',
    spCost: 1,
    prismCoreCost: 0,
    requires: [],
  },
  {
    id: 'B2',
    branch: 'BALLISTICS',
    tier: 2,
    column: 0,
    name: 'QUICK-MAG DRILLS',
    shortTag: 'RELOAD +30% · SWAP +35%',
    description:
      'Increases reload speed by +30% across all five firearms and boosts tactical weapon swap speed by +35%.',
    spCost: 1,
    prismCoreCost: 0,
    requires: ['B1'],
  },
  {
    id: 'B3',
    branch: 'BALLISTICS',
    tier: 2,
    column: 2,
    name: 'ARMOR PIERCER',
    shortTag: 'SHIELD / COVER +45%',
    description:
      'Ballistic impacts deal +45% bonus damage to AEGIS-V riot shield cores, OBELISK-WARDEN orbiting nodes, and reinforced concrete cover.',
    spCost: 1,
    prismCoreCost: 0,
    requires: ['B1'],
  },
  {
    id: 'B4',
    branch: 'BALLISTICS',
    tier: 3,
    column: 0,
    name: 'RESONANCE REFUND',
    shortTag: 'CRIT KILL AMMO REFUND',
    description:
      'Critical Shatter Kills instantly refund 2 rounds (1 shell/rail/canister) from reserve directly into the active chamber.',
    spCost: 2,
    prismCoreCost: 0,
    requires: ['B2'],
  },
  {
    id: 'B5',
    branch: 'BALLISTICS',
    tier: 3,
    column: 2,
    name: 'CRYSTAL SHRAPNEL',
    shortTag: '5 LETHAL SHARDS (5.5M)',
    description:
      'Shattering any hostile launches 5 high-velocity crimson crystal shards radially (5.5m) that damage hostiles and trigger Cryo Tanks and glass.',
    spCost: 2,
    prismCoreCost: 0,
    requires: ['B3'],
  },
  {
    id: 'B6',
    branch: 'BALLISTICS',
    tier: 4,
    column: 1,
    name: 'OVERDRIVE CASCADE',
    shortTag: 'S+ RANK WEAPON SURGE',
    description:
      'CAPSTONE: Maintaining Style Rank S, SS, or APEX supercharges your weapon (+25% fire rate, +20% damage, crimson-gold tracers, zero recoil climb).',
    spCost: 3,
    prismCoreCost: 1,
    requires: ['B4', 'B5'],
    isCapstone: true,
  },

  // ================= BRANCH III: CHRONO (Time Manipulation) =================
  {
    id: 'C1',
    branch: 'CHRONO',
    tier: 1,
    column: 1,
    name: 'EXPANDED CAPACITOR',
    shortTag: 'FOCUS +40% · REGEN +25%',
    description:
      'Expands maximum Chrono-Focus capacitor energy by +40% and accelerates passive capacitor recharge rate by +25%.',
    spCost: 1,
    prismCoreCost: 0,
    requires: [],
  },
  {
    id: 'C2',
    branch: 'CHRONO',
    tier: 2,
    column: 0,
    name: 'DEEP DILATION',
    shortTag: '0.18X TIME · +30% NIMBLE',
    description:
      'Deepens Chrono-Focus time dilation from 0.25x to 0.18x while keeping operative movement and weapon cycling 30% snappier.',
    spCost: 1,
    prismCoreCost: 0,
    requires: ['C1'],
  },
  {
    id: 'C3',
    branch: 'CHRONO',
    tier: 2,
    column: 2,
    name: 'THERMAL RESONANCE OPTICS',
    shortTag: 'CHRONO WEAKPOINT GLOW',
    description:
      'While Chrono-Focus is active, all enemy weakpoints (heads, shield cores, Warden heart) and Cryo Tanks ignite with high-contrast thermal highlights.',
    spCost: 1,
    prismCoreCost: 0,
    requires: ['C1'],
  },
  {
    id: 'C4',
    branch: 'CHRONO',
    tier: 3,
    column: 0,
    name: 'CHRONO HARVEST',
    shortTag: '+22% / +35% FOCUS ON KILL',
    description:
      'Every hostile shattered during Chrono-Focus refunds +22% Focus energy (+35% on critical kills) for extended slow-motion chains.',
    spCost: 2,
    prismCoreCost: 0,
    requires: ['C2'],
  },
  {
    id: 'C5',
    branch: 'CHRONO',
    tier: 3,
    column: 2,
    name: 'PHASE BUFFER',
    shortTag: 'AUTO REFLEX ON SHIELD BREAK',
    description:
      'Incoming damage that breaks your Kinetic Shield automatically triggers a 1.2s Emergency Chrono-Reflex slow-motion window (18s cooldown).',
    spCost: 2,
    prismCoreCost: 0,
    requires: ['C3'],
  },
  {
    id: 'C6',
    branch: 'CHRONO',
    tier: 4,
    column: 1,
    name: 'CHRONO REPULSE WAVE',
    shortTag: 'DEFLECT BOLTS AT 2.2X',
    description:
      'CAPSTONE: Activating Chrono-Focus emits a 6.5m cyan pulse that reflects nearby enemy plasma bolts back at 2.2x speed and staggers Stalkers.',
    spCost: 3,
    prismCoreCost: 1,
    requires: ['C4', 'C5'],
    isCapstone: true,
  },
];

export const SKILL_NODE_MAP: Record<SkillNodeId, SkillNodeDef> = SKILL_TREE_NODES.reduce(
  (acc, node) => {
    acc[node.id] = node;
    return acc;
  },
  {} as Record<SkillNodeId, SkillNodeDef>
);

export const SKILL_BRANCH_ORDER: SkillBranch[] = ['KINETIC', 'BALLISTICS', 'CHRONO'];

export function getSkillsByBranch(branch: SkillBranch): SkillNodeDef[] {
  return SKILL_TREE_NODES.filter((n) => n.branch === branch);
}
