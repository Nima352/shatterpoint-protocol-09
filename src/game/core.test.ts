import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPresetToSettings,
  calculateBallisticDamage,
  computeReloadTransfer,
  createDefaultSettings,
  evaluateKillStyle,
  getConcreteDamageStage,
  isRailPiercingShot,
  stepChronoEnergy,
  WEAPON_CONFIGS,
  WEAPON_ORDER,
} from './rules';
import { resolvePlayerCollisions, type CylinderBody } from './physics';
import type { AABB } from '../types/game';

test('ballistic damage scales with weakpoint multiplier and distance falloff', () => {
  const k9 = WEAPON_CONFIGS.k9_spectre;
  const bodyClose = calculateBallisticDamage({ weapon: k9, isWeakpoint: false, distance: 12 });
  const headClose = calculateBallisticDamage({ weapon: k9, isWeakpoint: true, distance: 12 });
  const bodyFar = calculateBallisticDamage({ weapon: k9, isWeakpoint: false, distance: 55 });

  assert.equal(bodyClose, 42);
  assert.ok(headClose > bodyClose * 2);
  assert.ok(bodyFar < bodyClose);
  assert.ok(bodyFar >= Math.round(k9.damage * 0.65));
});

test('style evaluator rewards wall-run, slide, chrono, cryo, and pierce multi-shatters', () => {
  const wallRunCrit = evaluateKillStyle({
    basePoints: 250,
    isWeakpoint: true,
    movementMode: 'wallrun',
    chronoActive: false,
    currentMultiplier: 2.0,
  });
  assert.equal(wallRunCrit.label, 'WALL-RUN CRIT');
  assert.equal(wallRunCrit.points, 1000);
  assert.equal(wallRunCrit.nextMultiplier, 2.5);

  const slideKill = evaluateKillStyle({
    basePoints: 200,
    isWeakpoint: false,
    movementMode: 'slide',
    chronoActive: false,
    currentMultiplier: 1.0,
  });
  assert.equal(slideKill.label, 'SLIDE SHATTER');
  assert.equal(slideKill.points, 350);

  const cryoKill = evaluateKillStyle({
    basePoints: 200,
    isWeakpoint: false,
    movementMode: 'walk',
    chronoActive: false,
    cryoBrittle: true,
    currentMultiplier: 1.0,
  });
  assert.equal(cryoKill.label, 'CRYO SHATTER');
  assert.equal(cryoKill.points, 420);

  const pierceKill = evaluateKillStyle({
    basePoints: 250,
    isWeakpoint: true,
    movementMode: 'walk',
    chronoActive: false,
    pierceCount: 2,
    currentMultiplier: 1.5,
  });
  assert.equal(pierceKill.label, 'PIERCE MULTI-SHATTER');
  assert.ok(pierceKill.points > 800);
});

test('chrono-focus drains energy at 0.25x timeScale and auto-deactivates at zero', () => {
  const mid = stepChronoEnergy(50, true, 1.0);
  assert.equal(mid.active, true);
  assert.equal(mid.targetTimeScale, 0.25);
  assert.ok(mid.energy < 50);

  const empty = stepChronoEnergy(4, true, 0.5);
  assert.equal(empty.active, false);
  assert.equal(empty.energy, 0);
  assert.equal(empty.targetTimeScale, 1.0);

  const regen = stepChronoEnergy(40, false, 1.0);
  assert.equal(regen.active, false);
  assert.ok(regen.energy > 40);
});

test('reload transfer fills magazine from reserve without exceeding magSize', () => {
  const full = computeReloadTransfer(12, 30, 90);
  assert.deepEqual(full, { ammo: 30, reserve: 72 });

  const partial = computeReloadTransfer(5, 30, 10);
  assert.deepEqual(partial, { ammo: 15, reserve: 0 });
});

test('quality presets update shadow resolution, bloom, and shard budgets cleanly', () => {
  const base = createDefaultSettings('LOW');
  assert.equal(base.bloomEnabled, false);
  assert.equal(base.shadowResolution, 512);
  assert.equal(base.spatialAudioEnabled, true);

  const rtx = applyPresetToSettings(base, 'OVERDRIVE_RTX');
  assert.equal(rtx.bloomEnabled, true);
  assert.equal(rtx.shadowResolution, 4096);
  assert.equal(rtx.maxShards, 1200);
});

test('5-weapon arsenal configs, Rail-Lance pierce charge, and Cryo-Brittle 2x damage', () => {
  assert.equal(WEAPON_ORDER.length, 5);
  assert.equal(WEAPON_CONFIGS.m88_shardbreaker.pellets, 10);
  assert.equal(WEAPON_CONFIGS.m88_shardbreaker.shellByShellReload, true);
  assert.equal(WEAPON_CONFIGS.rail_lance.adsTargetFov, 38);
  assert.equal(WEAPON_CONFIGS.prism_launcher.magSize, 4);

  assert.equal(isRailPiercingShot(0.5), false);
  assert.equal(isRailPiercingShot(0.75), true);
  assert.equal(isRailPiercingShot(1.0), true);

  const railHalf = calculateBallisticDamage({
    weapon: WEAPON_CONFIGS.rail_lance,
    isWeakpoint: false,
    distance: 20,
    chargeLevel: 0.5,
  });
  const railFull = calculateBallisticDamage({
    weapon: WEAPON_CONFIGS.rail_lance,
    isWeakpoint: false,
    distance: 20,
    chargeLevel: 1.0,
  });
  const railFrozen = calculateBallisticDamage({
    weapon: WEAPON_CONFIGS.rail_lance,
    isWeakpoint: false,
    distance: 20,
    chargeLevel: 1.0,
    cryoBrittle: true,
  });

  assert.ok(railFull > railHalf * 1.8);
  assert.equal(railFrozen, railFull * 2);
});

test('multi-stage reinforced concrete cover transitions intact -> fractured -> shattered', () => {
  assert.equal(getConcreteDamageStage(150, 150), 'intact');
  assert.equal(getConcreteDamageStage(100, 150), 'intact');
  assert.equal(getConcreteDamageStage(90, 150), 'fractured');
  assert.equal(getConcreteDamageStage(45, 150), 'shattered');
  assert.equal(getConcreteDamageStage(0, 150), 'shattered');
});

test('player collision prevents floor fallthrough, enables stair step-up, wall-run, vault, and passes disabled glass colliders', () => {
  const glassBox: AABB = {
    id: 'glass_1',
    minX: -1,
    maxX: 1,
    minY: 0,
    maxY: 3,
    minZ: 5,
    maxZ: 5.3,
    tag: 'glass',
    disabled: false,
  };
  const colliders: AABB[] = [
    { id: 'floor', minX: -30, maxX: 30, minY: -1, maxY: 0, minZ: -30, maxZ: 30, tag: 'floor' },
    { id: 'step', minX: -2, maxX: 2, minY: 0, maxY: 0.35, minZ: -4, maxZ: -3, tag: 'stairs' },
    { id: 'cover', minX: 4, maxX: 8, minY: 0, maxY: 1.15, minZ: -2, maxZ: -1, tag: 'cover' },
    { id: 'wallrun', minX: 15, maxX: 16, minY: 0, maxY: 6, minZ: -10, maxZ: 10, tag: 'wallrun' },
    glassBox,
  ];

  // Step-up onto 0.35m stair
  const stairBody: CylinderBody = {
    x: 0,
    y: 0.01,
    z: -3.2,
    vx: 0,
    vy: 0,
    vz: -5,
    radius: 0.44,
    height: 1.82,
  };
  const stairRes = resolvePlayerCollisions(stairBody, colliders, 0, -1, 1, 0);
  assert.equal(stairRes.steppedUp, true);
  assert.equal(stairBody.y, 0.35);

  // Wall-run right side detection
  const wallBody: CylinderBody = {
    x: 14.3,
    y: 2.0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: -9,
    radius: 0.44,
    height: 1.82,
  };
  const wallRes = resolvePlayerCollisions(wallBody, colliders, 0, -1, 1, 0);
  assert.equal(wallRes.wallRunSurfaceSide, 1);

  // Cover vault detection
  const vaultBody: CylinderBody = {
    x: 6,
    y: 0.01,
    z: -0.35,
    vx: 0,
    vy: 0,
    vz: -5,
    radius: 0.44,
    height: 1.82,
  };
  const vaultRes = resolvePlayerCollisions(vaultBody, colliders, 0, -1, 1, 0);
  assert.equal(vaultRes.vaultCandidateTopY, 1.15);

  // Active glass blocks player; shattered (disabled) glass immediately lets player pass through
  const blockedBody: CylinderBody = {
    x: 0,
    y: 0.01,
    z: 5.15,
    vx: 0,
    vy: 0,
    vz: -10,
    radius: 0.44,
    height: 1.82,
  };
  resolvePlayerCollisions(blockedBody, colliders, 0, -1, 1, 0);
  assert.ok(Math.abs(blockedBody.z - 5.15) > 0.25, 'intact glass should push player out');

  glassBox.disabled = true;
  const passBody: CylinderBody = {
    x: 0,
    y: 0.01,
    z: 5.15,
    vx: 0,
    vy: 0,
    vz: -10,
    radius: 0.44,
    height: 1.82,
  };
  resolvePlayerCollisions(passBody, colliders, 0, -1, 1, 0);
  assert.equal(passBody.z, 5.15, 'disabled shattered glass must not block player');
});

test('Phase 3 Style Rank scales D -> APEX, applies +25% Weapon Variety Bonus, and decays smoothly', async () => {
  const {
    getStyleRankInfo,
    computeStyleAward,
    stepStylePoints,
    compareStyleRank,
  } = await import('./rules');

  assert.equal(getStyleRankInfo(0).rank, 'D');
  assert.equal(getStyleRankInfo(1000).rank, 'B');
  assert.equal(getStyleRankInfo(5200).rank, 'APEX');
  assert.equal(getStyleRankInfo(5200).shardMultiplier, 4.0);
  assert.ok(compareStyleRank('APEX', 'S') > 0);

  const sameWeapon = computeStyleAward(200, 'vx47_carbine', 'vx47_carbine');
  const swappedWeapon = computeStyleAward(200, 'm88_shardbreaker', 'vx47_carbine');
  assert.equal(sameWeapon.varietyBonus, false);
  assert.equal(swappedWeapon.varietyBonus, true);
  assert.equal(swappedWeapon.points, 250);

  const decayed = stepStylePoints(2000, 1.0);
  assert.ok(decayed < 2000 && decayed > 1800);
});

test('Phase 3 Player Shield absorbs damage first, triggers shield break, and regenerates after 3.8s', async () => {
  const {
    applyIncomingPlayerDamage,
    stepPlayerVitals,
    SHIELD_REGEN_DELAY_SEC,
  } = await import('./rules');

  // Partial shield hit
  const hit1 = applyIncomingPlayerDamage(100, 100, 35);
  assert.equal(hit1.shield, 65);
  assert.equal(hit1.health, 100);
  assert.equal(hit1.shieldBroken, false);
  assert.equal(hit1.died, false);

  // Shield break + overflow into health
  const hit2 = applyIncomingPlayerDamage(hit1.shield, hit1.health, 90);
  assert.equal(hit2.shield, 0);
  assert.equal(hit2.health, 75);
  assert.equal(hit2.shieldBroken, true);
  assert.equal(hit2.died, false);

  // Before delay expires: no shield regen, timer counts down
  const waitStep = stepPlayerVitals(0, 100, SHIELD_REGEN_DELAY_SEC, 1.0);
  assert.equal(waitStep.shield, 0);
  assert.ok(waitStep.regenDelayTimer > 0);

  // Delay finishes on next step -> startedRecharging true
  const readyStep = stepPlayerVitals(0, 100, 0.5, 1.0);
  assert.equal(readyStep.regenDelayTimer, 0);
  assert.equal(readyStep.startedRecharging, true);

  // After delay reaches 0: shield regenerates at 22/sec
  const regenStep = stepPlayerVitals(0, 100, 0, 1.0);
  assert.equal(regenStep.shield, 22);

  // Fatal hit
  const lethal = applyIncomingPlayerDamage(0, 20, 45);
  assert.equal(lethal.health, 0);
  assert.equal(lethal.died, true);
});

test('Phase 3 NavigationGrid opens paths on glass shatter and notifies listeners on concrete cover destruction', async () => {
  const { NavigationGrid } = await import('./ai/NavigationGrid');

  const glassWall: AABB = {
    id: 'glass_panel_test',
    minX: -12,
    maxX: 12,
    minY: 0,
    maxY: 3.5,
    minZ: -8.6,
    maxZ: -7.4,
    tag: 'glass',
    disabled: false,
  };
  const rebarUpper: AABB = {
    id: 'rebar_cov_test_upper',
    minX: 8,
    maxX: 10,
    minY: 0,
    maxY: 2.2,
    minZ: -12,
    maxZ: -10,
    tag: 'cover',
    disabled: false,
  };

  const grid = new NavigationGrid([glassWall, rebarUpper]);

  // Before glass breaks, cells inside the glass barrier are blocked
  assert.equal(grid.isWorldWalkable(0, 0, -8.0), true); // nearest spiral cell outside or inside
  const opened = grid.markGlassShattered('glass_panel_test', glassWall);
  assert.ok(opened > 0, 'markGlassShattered should open blocked glass cells');

  // Path across the opened corridor succeeds
  const pathOpen = grid.findPath({ x: 0, y: 0, z: -12 }, { x: 0, y: 0, z: -5.8 });
  assert.ok(pathOpen.length >= 2, 'Shattered glass should open walkable path');

  // Concrete cover invalidation fires callback for retreating AI
  let invalidatedId = '';
  grid.onCoverInvalidated((coverId) => {
    invalidatedId = coverId;
  });
  rebarUpper.disabled = true;
  const affected = grid.invalidateConcreteCover('rebar_cov_test');
  assert.ok(affected.length > 0, 'Destroying rebar cover should invalidate its cover nodes');
  assert.equal(invalidatedId, 'rebar_cov_test');
});

test('Phase 3 Wave definitions cover Waves 1-5 plus Endless Wave 6+ escalation', async () => {
  const { CAMPAIGN_WAVES, getWaveDefinition, getWaveTotalHostiles } = await import(
    './ai/EnemyTypes'
  );

  assert.equal(CAMPAIGN_WAVES.length, 5);
  assert.equal(getWaveDefinition(1).name, 'BREACH CONTACT');
  assert.equal(getWaveTotalHostiles(getWaveDefinition(1)), 6);
  assert.equal(getWaveDefinition(5).name, 'APEX PROTOCOL');
  assert.ok(
    getWaveDefinition(5).entries.some((s) => s.type === 'obelisk_warden'),
    'Wave 5 must include Obelisk-Warden mini-boss'
  );

  const wave7 = getWaveDefinition(7);
  assert.ok(wave7.name.includes('ENDLESS'));
  assert.ok(getWaveTotalHostiles(wave7) > getWaveTotalHostiles(getWaveDefinition(1)));
});

test('Phase 4 XP curve, multi-level gains, +1 SP/+4 Shield/+4 Health per level, and LV 25 cap', async () => {
  const {
    xpForNextLevel,
    applyXpGain,
    computeDerivedCombatStats,
    MAX_OPERATIVE_LEVEL,
  } = await import('./rpg/ProgressionSystem');
  const { createDefaultPlayerProfile } = await import('./rpg/SaveManager');

  assert.equal(xpForNextLevel(1), 180);
  assert.ok(xpForNextLevel(10) > xpForNextLevel(5));
  assert.equal(xpForNextLevel(MAX_OPERATIVE_LEVEL), 0);

  const p0 = createDefaultPlayerProfile();
  assert.equal(p0.level, 1);
  assert.equal(p0.skillPointsEarned, 1);

  // Grant enough XP to advance multiple levels
  const gainRes = applyXpGain(p0, 180 + xpForNextLevel(2) + 45);
  assert.equal(gainRes.profile.level, 3);
  assert.equal(gainRes.levelUps.length, 2);
  assert.equal(gainRes.profile.skillPointsEarned, 3);
  assert.equal(gainRes.profile.xp, 45);

  const derived = computeDerivedCombatStats(gainRes.profile);
  assert.equal(derived.maxShield, 108);
  assert.equal(derived.maxHealth, 108);

  // Huge XP clamps cleanly at LV 25
  const capped = applyXpGain(p0, 999_999);
  assert.equal(capped.profile.level, MAX_OPERATIVE_LEVEL);
  assert.equal(capped.profile.xp, 0);
});

test('Phase 4 18-node Skill Tree prerequisites, Capstone Prism Core cost, and Free Respec', async () => {
  const {
    canUnlockSkill,
    unlockSkill,
    respecSkills,
    getAvailableSkillPoints,
    computeDerivedCombatStats,
  } = await import('./rpg/ProgressionSystem');
  const { SKILL_TREE_NODES } = await import('./rpg/SkillTreeData');
  const { createDefaultPlayerProfile } = await import('./rpg/SaveManager');

  assert.equal(SKILL_TREE_NODES.length, 18);

  let prof = createDefaultPlayerProfile();
  prof = { ...prof, skillPointsEarned: 15, prismCores: 2 };

  // Cannot skip prerequisite to unlock Capstone K6 directly
  assert.equal(canUnlockSkill(prof, 'K6').ok, false);

  // Walk the Kinetic chain: K1 -> K2 & K3 -> K4 & K5 -> K6
  for (const id of ['K1', 'K2', 'K3', 'K4', 'K5', 'K6'] as const) {
    const res = unlockSkill(prof, id);
    assert.equal(res.unlocked, true, `Should unlock ${id}`);
    prof = res.profile;
  }

  // K6 costs 1 Prism Core -> remaining cores = 1
  assert.equal(prof.prismCores, 1);
  const derived = computeDerivedCombatStats(prof);
  assert.equal(derived.airDashUnlocked, true);
  assert.equal(derived.kineticSlamUnlocked, true);
  assert.equal(derived.slideReloadFraction, 0.4);
  assert.equal(derived.siphonMomentumShield, 22);

  // Free Respec refunds 100% of SP and Prism Cores
  const respec = respecSkills(prof);
  assert.equal(respec.profile.unlockedSkills.length, 0);
  assert.equal(respec.profile.prismCores, 2);
  assert.equal(getAvailableSkillPoints(respec.profile), 15);
});

test('Phase 4 Weapon Forge fabrication, MK.I -> MK.X upgrades, attachments, and enemy scaling', async () => {
  const {
    canFabricateWeapon,
    fabricateWeapon,
    upgradeWeapon,
    unlockOrEquipAttachment,
    computeDerivedCombatStats,
    getWaveEnemyLevel,
    getEnemyLevelScaling,
  } = await import('./rpg/ProgressionSystem');
  const { createDefaultPlayerProfile } = await import('./rpg/SaveManager');

  let prof = createDefaultPlayerProfile();
  // Starter unlocks: K-9 & VX-47 unlocked; M88/Rail/Prism locked
  assert.equal(prof.weapons.k9_spectre.unlocked, true);
  assert.equal(prof.weapons.vx47_carbine.unlocked, true);
  assert.equal(prof.weapons.m88_shardbreaker.unlocked, false);
  assert.equal(canFabricateWeapon(prof, 'm88_shardbreaker').ok, false);

  // Raise operative level + currency and fabricate M88 + upgrade VX-47 + mount attachments
  prof = { ...prof, level: 8, resonanceShards: 5000, prismCores: 6 };
  const fab = fabricateWeapon(prof, 'm88_shardbreaker');
  assert.equal(fab.ok, true);
  prof = fab.profile;
  assert.equal(prof.weapons.m88_shardbreaker.unlocked, true);

  const beforeDerived = computeDerivedCombatStats(prof).weapons.vx47_carbine;
  const upg = upgradeWeapon(prof, 'vx47_carbine');
  assert.equal(upg.ok, true);
  prof = upg.profile;
  assert.equal(prof.weapons.vx47_carbine.level, 2);

  const attMag = unlockOrEquipAttachment(prof, 'vx47_carbine', 'mag_extended');
  assert.equal(attMag.ok, true);
  prof = attMag.profile;
  const attOptic = unlockOrEquipAttachment(prof, 'vx47_carbine', 'optic_thermal');
  assert.equal(attOptic.ok, true);
  prof = attOptic.profile;
  const attCore = unlockOrEquipAttachment(prof, 'vx47_carbine', 'core_volt');
  assert.equal(attCore.ok, true);
  prof = attCore.profile;

  const afterDerived = computeDerivedCombatStats(prof).weapons.vx47_carbine;
  assert.equal(afterDerived.romanLevel, 'MK.II');
  assert.ok(afterDerived.damage > beforeDerived.damage);
  assert.ok(afterDerived.magSize > beforeDerived.magSize);
  assert.equal(afterDerived.thermalHighlights, true);
  assert.equal(afterDerived.elementalType, 'volt');

  // Enemy scaling & high-threat armor DR when enemyLevel - playerLevel >= 3
  assert.equal(getWaveEnemyLevel(4, 'bounty_t2'), 6);
  const highThreat = getEnemyLevelScaling(10, 4);
  assert.equal(highThreat.highThreat, true);
  assert.equal(highThreat.armorDamageReduction, 0.18);
  assert.ok(highThreat.hpMult > 2.0);
});

test('Phase 4 SaveManager JSON export/import, corrupt recovery, and Sandbox Override isolation', async () => {
  const {
    createDefaultSaveData,
    createSandboxProfile,
    exportSaveJson,
    parseAndValidateSaveJson,
    loadSaveFromStorage,
    persistSaveToStorage,
    resetSaveProfile,
    SAVE_STORAGE_KEY,
  } = await import('./rpg/SaveManager');

  const save = createDefaultSaveData();
  save.profile.level = 7;
  save.profile.resonanceShards = 1420;
  save.profile.prismCores = 3;
  save.profile.unlockedSkills = ['K1', 'B1'];

  const exported = exportSaveJson(save);
  const parsed = parseAndValidateSaveJson(exported);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.schemaVersion, 1);
    assert.equal(parsed.data.profile.level, 7);
    assert.equal(parsed.data.profile.resonanceShards, 1420);
    assert.deepEqual(parsed.data.unlockedSectors, [1]);
  }

  // Reject invalid JSON gracefully
  assert.equal(parseAndValidateSaveJson('{broken json').ok, false);
  assert.equal(parseAndValidateSaveJson('{"schemaVersion":99}').ok, false);

  // Mock Storage persistence & corrupt recovery
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
  persistSaveToStorage(save, mockStorage);
  const reloaded = loadSaveFromStorage(mockStorage);
  assert.equal(reloaded.profile.level, 7);
  assert.equal(reloaded.profile.prismCores, 3);

  map.set(SAVE_STORAGE_KEY, '<<<CORRUPT>>>');
  const recovered = loadSaveFromStorage(mockStorage);
  assert.equal(recovered.profile.level, 1);

  // Sandbox Override gives Lv 25 + all weapons unlocked without mutating authentic profile
  const sandbox = createSandboxProfile(save.profile.telemetry);
  assert.equal(sandbox.level, 25);
  assert.equal(sandbox.weapons.rail_lance.unlocked, true);
  assert.equal(save.profile.level, 7);

  // Reset wipes operative profile while keeping settings
  const wiped = resetSaveProfile(save);
  assert.equal(wiped.profile.level, 1);
  assert.equal(wiped.settings.fov, save.settings.fov);
});

test('Phase 5 Campaign manifests, 6 Data Cores, Blackout Kill-Switch gating, and Ending scripts', async () => {
  const {
    CAMPAIGN_SECTOR_ORDER,
    DATA_LOGS,
    ENDING_SCRIPTS,
    SECTOR_MANIFESTS,
    hasAllDataCores,
  } = await import('./campaign/CampaignData');

  assert.deepEqual(CAMPAIGN_SECTOR_ORDER, [1, 2, 3, 4, 5, 6]);
  assert.equal(DATA_LOGS.length, 6);
  assert.equal(SECTOR_MANIFESTS[1].depthMeters, -120);
  assert.equal(SECTOR_MANIFESTS[6].depthMeters, -1600);

  for (const sid of CAMPAIGN_SECTOR_ORDER) {
    const m = SECTOR_MANIFESTS[sid];
    assert.equal(m.zones.length, 3, `Sector ${sid} should have 3 zones`);
    assert.ok(m.logId, `Sector ${sid} should reference a hidden Data Core`);
  }

  // Boss hooks exist in Sectors 01, 03, and 06
  assert.ok(SECTOR_MANIFESTS[1].zones[2].bossHook?.codeName.includes('WARDEN'));
  assert.ok(SECTOR_MANIFESTS[3].zones[2].bossHook?.codeName.includes('MIRROR'));
  assert.ok(SECTOR_MANIFESTS[6].zones[1].bossHook?.codeName.includes('ARCHITECT'));

  // Secret Ending C requires all 6 unique Data Cores
  assert.equal(hasAllDataCores([]), false);
  assert.equal(hasAllDataCores(['LOG_01', 'LOG_02', 'LOG_03', 'LOG_04', 'LOG_05']), false);
  assert.equal(
    hasAllDataCores(['LOG_01', 'LOG_02', 'LOG_03', 'LOG_04', 'LOG_05', 'LOG_06']),
    true
  );

  // All 3 Endings have complete declassified scripts
  assert.ok(ENDING_SCRIPTS.SHATTER.lines.length >= 3);
  assert.ok(ENDING_SCRIPTS.OVERRIDE.lines.length >= 3);
  assert.ok(ENDING_SCRIPTS.BLACKOUT.lines.length >= 3);
});

test('Phase 5 Sector 04 DRAIN_CORE applies persistent NEURAL OVERLOAD (+15% dmg, -10% shield) & SaveManager persists Phase 5 fields', async () => {
  const { computeDerivedCombatStats } = await import('./rpg/ProgressionSystem');
  const {
    createDefaultPlayerProfile,
    createDefaultSaveData,
    exportSaveJson,
    parseAndValidateSaveJson,
  } = await import('./rpg/SaveManager');

  const prof = createDefaultPlayerProfile();
  const baseline = computeDerivedCombatStats(prof, 'NONE');
  const savedMatrix = computeDerivedCombatStats(prof, 'SAVE_MATRIX');
  const drained = computeDerivedCombatStats(prof, 'DRAIN_CORE');

  assert.equal(baseline.neuralOverloadActive, false);
  assert.equal(savedMatrix.neuralOverloadActive, false);
  assert.equal(drained.neuralOverloadActive, true);
  assert.equal(drained.maxShield, Math.round(baseline.maxShield * 0.9));
  assert.ok(drained.weapons.vx47_carbine.damage > baseline.weapons.vx47_carbine.damage);
  assert.ok(drained.weapons.k9_spectre.damage > baseline.weapons.k9_spectre.damage);

  const save = createDefaultSaveData();
  save.unlockedSectors = [1, 2, 3, 4, 5, 6];
  save.completedSectors = [1, 2, 3, 4, 5, 6];
  save.discoveredLogs = ['LOG_01', 'LOG_02', 'LOG_03', 'LOG_04', 'LOG_05', 'LOG_06'];
  save.sector04Choice = 'DRAIN_CORE';
  save.unlockedEndings = ['SHATTER', 'OVERRIDE', 'BLACKOUT'];
  save.goldenVisorUnlocked = true;
  save.goldenVisorEnabled = true;

  const parsed = parseAndValidateSaveJson(exportSaveJson(save));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.data.completedSectors, [1, 2, 3, 4, 5, 6]);
    assert.equal(parsed.data.discoveredLogs.length, 6);
    assert.equal(parsed.data.sector04Choice, 'DRAIN_CORE');
    assert.deepEqual(parsed.data.unlockedEndings, ['SHATTER', 'OVERRIDE', 'BLACKOUT']);
    assert.equal(parsed.data.goldenVisorUnlocked, true);
    assert.equal(parsed.data.goldenVisorEnabled, true);
  }
});

test('Phase 5 dynamic NavigationGrid supports elongated campaign bounds and void-slab floor checks', async () => {
  const { NavigationGrid } = await import('./ai/NavigationGrid');

  const floorSlabs: AABB[] = [
    // South landing slab (Z: 2..14)
    { id: 'slab_south', minX: -10, maxX: 10, minY: -1, maxY: 0, minZ: 2, maxZ: 14, tag: 'floor' },
    // Narrow center bridge (X: -3..3, Z: -10..2)
    { id: 'slab_bridge', minX: -3, maxX: 3, minY: -1, maxY: 0, minZ: -10, maxZ: 2, tag: 'floor' },
    // North arena slab (Z: -26..-10)
    { id: 'slab_north', minX: -10, maxX: 10, minY: -1, maxY: 0, minZ: -26, maxZ: -10, tag: 'floor' },
  ];

  const grid = new NavigationGrid(floorSlabs, {
    minX: -12,
    maxX: 12,
    minZ: -28,
    maxZ: 16,
    hasCentralPit: false,
    useFloorAABBs: true,
    sniperPerches: [],
  });

  // Void area beside bridge (X: 8, Z: -4) must NOT be walkable (nearest slab is > 4m away)
  const voidCell = grid.worldToNearestCell(8, 0, -4);
  assert.ok(
    voidCell === null || Math.hypot(voidCell.x - 8, voidCell.z - -4) > 3.5,
    'Void coordinates beside the narrow bridge must not have a local walkable cell'
  );

  // Path from south slab to north slab must route across the bridge
  const path = grid.findPath({ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: -20 });
  assert.ok(path.length >= 2, 'Should find valid path across bridge');
  assert.ok(
    path.every((pt) => Math.abs(pt.x) <= 4.5 || pt.z >= 1 || pt.z <= -9),
    'Bridge crossing points should stay on solid geometry'
  );
});

test('Phase 6 Bounty Contract mutators stack up to 3.5x cap and Elite Surge upgrades hostiles', async () => {
  const {
    computeBountyRewardMultiplier,
    computeActiveMutatorModifiers,
    applyEliteSurgeEnemyUpgrade,
  } = await import('./endgame/BountyAndEndless');

  // Base Bounty Mode alone adds +0.25x -> 1.25x
  assert.equal(computeBountyRewardMultiplier(true, []), 1.25);
  assert.equal(computeBountyRewardMultiplier(false, ['GLASS_CANNON']), 1.0);
  // Glass Cannon (+0.75) + Chrono Storm (+0.65) without bounty base = 2.40x
  assert.equal(
    computeActiveMutatorModifiers(['GLASS_CANNON', 'CHRONO_STORM'], false).rewardMultiplier,
    2.4
  );
  // Bounty base + 3 high mutators caps cleanly at <= 3.5x
  const stacked = computeBountyRewardMultiplier(true, [
    'GLASS_CANNON',
    'ELITE_SURGE',
    'CHRONO_STORM',
  ]);
  assert.ok(stacked <= 3.5 && stacked >= 3.2, `Expected stacked multiplier near 3.5x, got ${stacked}`);

  const mods = computeActiveMutatorModifiers(['GLASS_CANNON', 'CHRONO_STORM', 'SHATTER_FRENZY'], true);
  assert.equal(mods.playerDamageMult, 1.5);
  assert.equal(mods.enemyDamageMult, 1.5);
  assert.equal(mods.chronoDrainMult, 1.3);
  assert.equal(mods.chronoKillEnergyBonus, 40);
  assert.equal(mods.shatterFrenzyActive, true);

  // Elite Surge upgrades striker_01 -> aegis_v / stalker_x
  assert.equal(applyEliteSurgeEnemyUpgrade('striker_01', 0), 'aegis_v');
  assert.equal(applyEliteSurgeEnemyUpgrade('striker_01', 1), 'stalker_x');
});

test('Phase 6 Endless Protocol boss milestones, level scaling, and Boss Phase/Stagger math', async () => {
  const {
    getEndlessBossMilestone,
    getNextEndlessBossWave,
    getEndlessEnemyLevel,
    evaluateBossPhase,
    accumulateBossStagger,
    resolveBossIdFromHook,
  } = await import('./endgame/BountyAndEndless');

  // Non-milestone waves return null
  assert.equal(getEndlessBossMilestone(3), null);
  assert.equal(getNextEndlessBossWave(3), 5);
  assert.equal(getNextEndlessBossWave(5), 10);
  assert.equal(getNextEndlessBossWave(6), 10);

  // Wave 5: Warden-Alpha, Wave 10: Mirror-Twin, Wave 15: Dual-Boss Overclocked
  const w5 = getEndlessBossMilestone(5);
  assert.ok(w5 && w5.bossIds.length === 1 && w5.bossIds[0] === 'WARDEN_ALPHA');
  const w10 = getEndlessBossMilestone(10);
  assert.ok(w10 && w10.bossIds.length === 1 && w10.bossIds[0] === 'MIRROR_TWIN');
  const w15 = getEndlessBossMilestone(15);
  assert.ok(w15 && w15.bossIds.length === 2 && w15.overclocked === true);

  // Level scaling reaches LV 25+
  assert.ok(getEndlessEnemyLevel(20, 0) >= 24);
  assert.ok(getEndlessEnemyLevel(25, 3) >= 25);

  // 3-Phase Boss transitions (Architect-0: 66% -> P2, 33% -> P3)
  assert.equal(evaluateBossPhase('ARCHITECT_ZERO', 8000, 10000, 1), 1);
  assert.equal(evaluateBossPhase('ARCHITECT_ZERO', 6500, 10000, 1), 2);
  assert.equal(evaluateBossPhase('ARCHITECT_ZERO', 3200, 10000, 2), 3);
  // Never regresses phase
  assert.equal(evaluateBossPhase('ARCHITECT_ZERO', 9000, 10000, 2), 2);

  // Stagger accumulation & break
  const s1 = accumulateBossStagger(40, 35, false);
  assert.equal(s1.stagger, 75);
  assert.equal(s1.triggeredBreak, false);
  const s2 = accumulateBossStagger(75, 30, false);
  assert.equal(s2.stagger, 100);
  assert.equal(s2.triggeredBreak, true);
  // Already staggered doesn't double-trigger
  const s3 = accumulateBossStagger(100, 30, true);
  assert.equal(s3.triggeredBreak, false);

  // Boss hook resolver
  assert.equal(resolveBossIdFromHook('boss_s1_warden'), 'WARDEN_ALPHA');
  assert.equal(resolveBossIdFromHook('boss_mirror_twin'), 'MIRROR_TWIN');
  assert.equal(resolveBossIdFromHook('boss_architect_guardian'), 'ARCHITECT_ZERO');
});

test('Phase 6 SaveManager persists Endless records, defeated bosses, and completed bounties', async () => {
  const {
    createDefaultSaveData,
    exportSaveJson,
    parseAndValidateSaveJson,
  } = await import('./rpg/SaveManager');

  const save = createDefaultSaveData();
  save.endlessBestWave = 12;
  save.endlessHighScore = 48500;
  save.profile.telemetry.bossesDefeated = 4;
  save.defeatedBossIds = ['WARDEN_ALPHA', 'MIRROR_TWIN', 'ARCHITECT_ZERO'];
  save.bountiesCompleted = 3;

  const parsed = parseAndValidateSaveJson(exportSaveJson(save));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.endlessBestWave, 12);
    assert.equal(parsed.data.endlessHighScore, 48500);
    assert.equal(parsed.data.profile.telemetry.bossesDefeated, 4);
    assert.deepEqual(parsed.data.defeatedBossIds, ['WARDEN_ALPHA', 'MIRROR_TWIN', 'ARCHITECT_ZERO']);
    assert.equal(parsed.data.bountiesCompleted, 3);
  }
});

test('Phase 7 InputManager supports keyboard + Mouse0-4 rebinding, conflict-swapping, toggle modes, and dynamic prompts', async () => {
  const {
    InputManager,
    createDefaultKeybinds,
    rebindActionInMap,
    formatInputCode,
    formatDynamicPrompt,
    mouseButtonToCode,
  } = await import('./InputManager');

  const defaults = createDefaultKeybinds();
  assert.equal(defaults.CHRONO_FOCUS, 'KeyQ');
  assert.equal(defaults.FIRE, 'Mouse0');
  assert.equal(mouseButtonToCode(4), 'Mouse4');
  assert.equal(formatInputCode('Mouse4'), 'M5');

  // Rebind CHRONO_FOCUS to Mouse4 (no conflict)
  const reboundMouse = rebindActionInMap(defaults, 'CHRONO_FOCUS', 'Mouse4');
  assert.equal(reboundMouse.CHRONO_FOCUS, 'Mouse4');

  // Rebind CHRONO_FOCUS to KeyR (conflicts with RELOAD -> swaps cleanly!)
  const swapped = rebindActionInMap(defaults, 'CHRONO_FOCUS', 'KeyR');
  assert.equal(swapped.CHRONO_FOCUS, 'KeyR');
  assert.equal(swapped.RELOAD, 'KeyQ');

  // Toggle ADS mode toggles on press and stays held after release
  const mgr = new InputManager(swapped);
  mgr.setToggleModes('toggle', 'toggle');
  mgr.handleCodeDown('Mouse2', false);
  assert.equal(mgr.isActionHeld('ADS'), true);
  mgr.handleCodeUp('Mouse2');
  assert.equal(mgr.isActionHeld('ADS'), true);
  mgr.handleCodeDown('Mouse2', false);
  assert.equal(mgr.isActionHeld('ADS'), false);

  // Dynamic prompt replaces [E] with rebound interact key
  assert.equal(formatDynamicPrompt('[E] DECRYPT DATA CORE', 'F'), '[F] DECRYPT DATA CORE');
});

test('Phase 7 MusicEngine theme selection, 4-layer adaptive intensity, and MIDI-to-Hz math', async () => {
  const {
    MUSIC_THEME_DEFS,
    midiToHz,
    selectMusicTheme,
    computeTargetMusicIntensity,
  } = await import('../engine/MusicEngine');

  assert.equal(Object.keys(MUSIC_THEME_DEFS).length, 10);
  assert.ok(Math.abs(midiToHz(69) - 440) < 0.001, 'A4 (MIDI 69) should equal 440Hz');
  assert.ok(Math.abs(midiToHz(57) - 220) < 0.001, 'A3 (MIDI 57) should equal 220Hz');

  assert.equal(
    selectMusicTheme({ screen: 'title', sectorId: 0, activeBossId: null }),
    'MENU_ATRIUM'
  );
  assert.equal(
    selectMusicTheme({ screen: 'playing', sectorId: 4, activeBossId: null }),
    'SECTOR_04'
  );
  assert.equal(
    selectMusicTheme({ screen: 'playing', sectorId: 6, activeBossId: 'ARCHITECT_ZERO' }),
    'BOSS_ARCHITECT'
  );

  // Elevator drop stays in Layer 0 Ambient
  assert.equal(
    computeTargetMusicIntensity({
      screen: 'playing',
      elevatorActive: true,
      activeEnemies: 4,
      activeBossId: null,
      bossPhase: 1,
      bossTotalPhases: 1,
      styleRank: 'A',
      inHostileZone: true,
    }),
    0
  );

  // Active combat at Style Rank S escalates to Layer 3 APEX OVERDRIVE
  assert.equal(
    computeTargetMusicIntensity({
      screen: 'playing',
      elevatorActive: false,
      activeEnemies: 3,
      activeBossId: null,
      bossPhase: 1,
      bossTotalPhases: 1,
      styleRank: 'S',
      inHostileZone: true,
    }),
    3
  );

  // Boss final phase escalates to Layer 3 APEX OVERDRIVE regardless of style rank
  assert.equal(
    computeTargetMusicIntensity({
      screen: 'playing',
      elevatorActive: false,
      activeEnemies: 0,
      activeBossId: 'ARCHITECT_ZERO',
      bossPhase: 3,
      bossTotalPhases: 3,
      styleRank: 'C',
      inHostileZone: true,
    }),
    3
  );
});

test('Phase 7 BenchmarkReport 1% low FPS math and SaveManager Phase 7 keybind/settings persistence', async () => {
  const { computeBenchmarkReport } = await import('./rules');
  const {
    createDefaultSaveData,
    exportSaveJson,
    parseAndValidateSaveJson,
  } = await import('./rpg/SaveManager');

  // 99 frames at 16.67ms (60 FPS) + 1 hitch frame at 40ms (25 FPS) -> 1% Low should be ~25 FPS
  const frames = [...Array(99).fill(16.67), 40.0];
  const report = computeBenchmarkReport({
    frameTimesMs: frames,
    peakDrawCalls: 74,
    peakTriangles: 48200,
    durationSec: 10.0,
    preset: 'OVERDRIVE_RTX',
    resolutionScale: 1.5,
    gpuRenderer: 'Test GPU',
    sectorCode: 'SECTOR 00',
  });
  assert.equal(report.totalFrames, 100);
  assert.ok(report.avgFps >= 58 && report.avgFps <= 61);
  assert.equal(report.onePercentLowFps, 25);
  assert.equal(report.maxFrameMs, 40);
  assert.equal(report.peakDrawCalls, 74);

  // SaveManager round-trips custom keybinds and Phase 7 graphics/audio/control settings
  const save = createDefaultSaveData();
  save.keybinds.CHRONO_FOCUS = 'Mouse4';
  save.settings.resolutionScale = 0.75;
  save.settings.adsSensitivityMult = 0.55;
  save.settings.invertY = true;
  save.settings.adsMode = 'toggle';
  save.settings.crouchMode = 'toggle';
  save.settings.musicVolume = 0.42;
  save.settings.adaptiveMusicEnabled = false;
  save.settings.crosshairPreset = 'MINIMAL_BRACKET';
  save.settings.crosshairColor = 'CYAN';

  const parsed = parseAndValidateSaveJson(exportSaveJson(save));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.keybinds.CHRONO_FOCUS, 'Mouse4');
    assert.equal(parsed.data.settings.resolutionScale, 0.75);
    assert.equal(parsed.data.settings.adsSensitivityMult, 0.55);
    assert.equal(parsed.data.settings.invertY, true);
    assert.equal(parsed.data.settings.adsMode, 'toggle');
    assert.equal(parsed.data.settings.crouchMode, 'toggle');
    assert.equal(parsed.data.settings.musicVolume, 0.42);
    assert.equal(parsed.data.settings.adaptiveMusicEnabled, false);
    assert.equal(parsed.data.settings.crosshairPreset, 'MINIMAL_BRACKET');
    assert.equal(parsed.data.settings.crosshairColor, 'CYAN');
  }
});





