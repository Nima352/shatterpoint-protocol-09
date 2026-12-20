import * as THREE from 'three';
import type { AABB } from '../../types/game';
import type { EndingType, JumpPadDef, SectorId } from '../../types/campaign';
import type { ProceduralTextureLibrary } from '../../engine/ProceduralTextures';
import type { DestructionLayoutSpec } from '../DestructionSystem';
import type { NavGridConfig, NavVec3 } from '../ai/NavigationGrid';

export type SectorInteractableKind =
  | 'data_core'
  | 'extraction_lift'
  | 's2_blackbox'
  | 's4_save_matrix'
  | 's4_drain_core'
  | 's6_ending_shatter'
  | 's6_ending_override'
  | 's6_ending_blackout';

export interface SectorInteractable {
  id: string;
  kind: SectorInteractableKind;
  position: THREE.Vector3;
  radius: number;
  prompt: string;
  enabled: boolean;
  used: boolean;
  meshGroup: THREE.Group;
}

export interface LockdownGateRuntime {
  id: string;
  collider: AABB;
  beamGroup: THREE.Group;
  open: boolean;
}

export interface SectorBuildResult {
  sectorId: SectorId;
  rootGroup: THREE.Group;
  colliders: AABB[];
  shootableMeshes: THREE.Object3D[];
  destructionLayout: DestructionLayoutSpec;
  navConfig: Partial<NavGridConfig>;
  sectorBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawnPos: { x: number; y: number; z: number; yaw: number };
  elevatedSpawns: NavVec3[];
  jumpPads: JumpPadDef[];
  lockdownGates: LockdownGateRuntime[];
  interactables: SectorInteractable[];
  keyLight: THREE.DirectionalLight;
  fogColor: number;
  fogDensity: number;
  backgroundHex: number;
  hasVoidRewind: boolean;
  // Dynamic visual hooks for CampaignManager
  openGate: (gateId: string) => boolean;
  setElevatorProgress: (t: number, braking: boolean) => void;
  setElevatorCabinVisible: (visible: boolean) => void;
  shatterMatrixPods: () => void;
  setCoreOverdrive: (active: boolean) => void;
  setCoreArenaMorphPhase: (phase: 0 | 2 | 3) => void;
  setDecorativeCoreVisible: (visible: boolean) => void;
  setEndingNexusVisible: (visible: boolean, showBlackout: boolean) => void;
  setEndingVisualState: (ending: EndingType) => void;
  updateDynamicElements: (simDt: number, elapsed: number) => void;
  dispose: () => void;
}

export function buildCampaignSector(
  sectorId: Exclude<SectorId, 0>,
  scene: THREE.Scene,
  textures: ProceduralTextureLibrary,
  isSoftwareGl: boolean
): SectorBuildResult {
  const rootGroup = new THREE.Group();
  rootGroup.name = `sector_0${sectorId}_root`;
  scene.add(rootGroup);

  const colliders: AABB[] = [];
  const shootableMeshes: THREE.Object3D[] = [];
  const lockdownGates: LockdownGateRuntime[] = [];
  const interactables: SectorInteractable[] = [];
  const jumpPads: JumpPadDef[] = [];
  const elevatedSpawns: NavVec3[] = [];
  const sniperPerches: Array<{ id: string; x: number; y: number; z: number }> = [];
  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposablesGeo.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposablesMat.push(m);
    return m;
  };

  // --- THEME PALETTES PER SECTOR ---
  const themeMap: Record<
    Exclude<SectorId, 0>,
    {
      bg: number;
      fog: number;
      fogDensity: number;
      wallTint: number;
      floorTint: number;
      accentHex: number;
      secondaryHex: number;
      hemiSky: number;
      hemiGround: number;
      keyColor: number;
      keyIntensity: number;
    }
  > = {
    1: {
      bg: 0x0b0e16,
      fog: 0x0e131e,
      fogDensity: 0.011,
      wallTint: 0xeff2f8,
      floorTint: 0x1a202c,
      accentHex: 0x00f0ff,
      secondaryHex: 0xff1e42,
      hemiSky: 0xa6c4e8,
      hemiGround: 0x161b26,
      keyColor: 0xfff4e4,
      keyIntensity: 2.1,
    },
    2: {
      bg: 0x120b07,
      fog: 0x1b1008,
      fogDensity: 0.014,
      wallTint: 0x3b3e46,
      floorTint: 0x1d1a19,
      accentHex: 0xff8c1a,
      secondaryHex: 0xff3b1f,
      hemiSky: 0xffb36b,
      hemiGround: 0x1a0e08,
      keyColor: 0xffa64d,
      keyIntensity: 2.2,
    },
    3: {
      bg: 0x070815,
      fog: 0x0a0d22,
      fogDensity: 0.011,
      wallTint: 0x192034,
      floorTint: 0x0e1424,
      accentHex: 0x00f0ff,
      secondaryHex: 0x9b4dff,
      hemiSky: 0x70d6ff,
      hemiGround: 0x150c2b,
      keyColor: 0x99e8ff,
      keyIntensity: 1.9,
    },
    4: {
      bg: 0x07131c,
      fog: 0x0d2130,
      fogDensity: 0.015,
      wallTint: 0xcbe5f2,
      floorTint: 0x182b3a,
      accentHex: 0x6be0ff,
      secondaryHex: 0x00f0ff,
      hemiSky: 0xa3ecff,
      hemiGround: 0x0b1c29,
      keyColor: 0xd9f6ff,
      keyIntensity: 2.0,
    },
    5: {
      bg: 0x0d0711,
      fog: 0x150a18,
      fogDensity: 0.012,
      wallTint: 0xb8beca,
      floorTint: 0x202330,
      accentHex: 0xff1e42,
      secondaryHex: 0x00f0ff,
      hemiSky: 0x9cb4e0,
      hemiGround: 0x240b18,
      keyColor: 0xffd7df,
      keyIntensity: 1.95,
    },
    6: {
      bg: 0x090807,
      fog: 0x120f0a,
      fogDensity: 0.009,
      wallTint: 0x16171d,
      floorTint: 0x0e0f14,
      accentHex: 0xffb800,
      secondaryHex: 0x00f0ff,
      hemiSky: 0xffe29c,
      hemiGround: 0x14100a,
      keyColor: 0xffd778,
      keyIntensity: 2.25,
    },
  };

  const th = themeMap[sectorId];

  // --- SHARED PROCEDURAL PBR MATERIALS ---
  const concreteTex = textures.cloneWithRepeat('concrete', 3.5, 2.2);
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: th.wallTint,
      map: concreteTex.map,
      bumpMap: concreteTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: concreteTex.roughnessMap,
      roughness: sectorId === 2 ? 0.65 : 0.82,
      metalness: sectorId === 2 ? 0.45 : sectorId === 6 ? 0.35 : 0.1,
    })
  );

  const obsidianTex = textures.cloneWithRepeat('obsidian', 5, 10);
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: th.floorTint,
      map: obsidianTex.map,
      bumpMap: obsidianTex.bumpMap,
      bumpScale: 0.018,
      roughnessMap: obsidianTex.roughnessMap,
      roughness: sectorId === 4 ? 0.22 : 0.28,
      metalness: sectorId === 6 ? 0.55 : 0.36,
    })
  );

  const gunmetalTex = textures.cloneWithRepeat('gunmetal', 2.5, 2.5);
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x232936,
      map: gunmetalTex.map,
      bumpMap: gunmetalTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.34,
      metalness: 0.86,
    })
  );

  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffc640,
      map: gunmetalTex.map,
      roughness: 0.22,
      metalness: 0.94,
      emissive: new THREE.Color(0x523400),
      emissiveIntensity: 0.45,
    })
  );

  const wallRunTex = textures.cloneWithRepeat('hazardTrim', 2.4, 1.0);
  const wallRunMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallRunTex.map,
      bumpMap: wallRunTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.44,
      metalness: 0.55,
      emissive: new THREE.Color(th.accentHex),
      emissiveIntensity: 0.28,
    })
  );

  const accentGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: th.accentHex,
      emissive: new THREE.Color(th.accentHex),
      emissiveIntensity: 2.3,
      roughness: 0.18,
    })
  );

  const secondaryGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: th.secondaryHex,
      emissive: new THREE.Color(th.secondaryHex),
      emissiveIntensity: 2.2,
      roughness: 0.18,
    })
  );

  const crimsonLaserMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff1e42,
      transparent: true,
      opacity: 0.82,
    })
  );

  // --- LIGHTING RIG (Per-Sector Atmospheric Palette) ---
  const hemiLight = new THREE.HemisphereLight(th.hemiSky, th.hemiGround, 0.72);
  hemiLight.position.set(0, 24, -10);
  rootGroup.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(th.keyColor, th.keyIntensity);
  keyLight.position.set(16, 32, 12);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 110;
  keyLight.shadow.camera.left = -36;
  keyLight.shadow.camera.right = 36;
  keyLight.shadow.camera.top = 48;
  keyLight.shadow.camera.bottom = -58;
  keyLight.shadow.bias = -0.0005;
  rootGroup.add(keyLight);

  const zoneLights: THREE.PointLight[] = [
    new THREE.PointLight(th.accentHex, 26, 36, 1.5),
    new THREE.PointLight(th.secondaryHex, 24, 38, 1.5),
    new THREE.PointLight(th.accentHex, 30, 42, 1.4),
  ];
  zoneLights[0].position.set(0, 8.5, 16);
  zoneLights[1].position.set(0, 9.5, -10);
  zoneLights[2].position.set(0, 10.5, -36);
  for (const l of zoneLights) rootGroup.add(l);

  // --- GEOMETRY HELPERS ---
  const addBox = (
    id: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    tag: AABB['tag'],
    addCollider = true
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = !isSoftwareGl && tag !== 'floor';
    mesh.receiveShadow = true;
    const surfMat =
      mat === floorMat ? 'OBSIDIAN' : mat === darkMetalMat || mat === goldMat ? 'METAL' : 'CONCRETE';
    mesh.userData = { surfaceType: tag, surfaceMaterial: surfMat };
    rootGroup.add(mesh);
    shootableMeshes.push(mesh);
    if (addCollider) {
      colliders.push({
        id,
        minX: x - w * 0.5,
        maxX: x + w * 0.5,
        minY: y - h * 0.5,
        maxY: y + h * 0.5,
        minZ: z - d * 0.5,
        maxZ: z + d * 0.5,
        tag,
      });
    }
    return mesh;
  };

  const addStaircase = (
    prefix: string,
    x: number,
    zStart: number,
    zEnd: number,
    yStart: number,
    yEnd: number,
    width: number,
    steps = 12
  ) => {
    const totalZ = zEnd - zStart;
    const totalY = yEnd - yStart;
    const stepD = Math.abs(totalZ) / steps + 0.14;
    for (let i = 0; i < steps; i++) {
      const t = (i + 1) / steps;
      const stepH = yStart + totalY * t;
      const sz = zStart + totalZ * ((i + 0.5) / steps);
      addBox(`${prefix}_${i}`, width, stepH, stepD, x, stepH * 0.5, sz, darkMetalMat, 'stairs', true);
    }
  };

  const addLockdownGate = (id: string, x: number, y: number, z: number, width: number, height = 5.4) => {
    const beamGroup = new THREE.Group();
    beamGroup.position.set(x, y, z);

    // Emitter pylons left & right
    const pylonGeo = trackGeo(new THREE.BoxGeometry(0.45, height, 0.45));
    const pL = new THREE.Mesh(pylonGeo, darkMetalMat);
    pL.position.set(-width * 0.5, height * 0.5, 0);
    const pR = new THREE.Mesh(pylonGeo, darkMetalMat);
    pR.position.set(width * 0.5, height * 0.5, 0);
    rootGroup.add(pL, pR);
    pL.position.x += x;
    pL.position.y += y;
    pL.position.z += z;
    pR.position.x += x;
    pR.position.y += y;
    pR.position.z += z;

    // Horizontal crimson laser beams
    const barGeo = trackGeo(new THREE.BoxGeometry(width, 0.08, 0.08));
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(barGeo, crimsonLaserMat);
      bar.position.set(0, 0.65 + i * ((height - 1.1) / 5), 0);
      beamGroup.add(bar);
    }
    const veilGeo = trackGeo(new THREE.PlaneGeometry(width, height));
    const veilMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff1e42,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const veil = new THREE.Mesh(veilGeo, veilMat);
    veil.position.set(0, height * 0.5, 0);
    beamGroup.add(veil);
    rootGroup.add(beamGroup);

    const collider: AABB = {
      id,
      minX: x - width * 0.5,
      maxX: x + width * 0.5,
      minY: y,
      maxY: y + height,
      minZ: z - 0.32,
      maxZ: z + 0.32,
      tag: 'wall',
      disabled: false,
    };
    colliders.push(collider);
    lockdownGates.push({ id, collider, beamGroup, open: false });
  };

  const animatedSpinners: THREE.Object3D[] = [];
  const animatedJumpRings: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  const addJumpPad = (
    id: string,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    label: string
  ) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.45, 1.65, 0.18, 12)), darkMetalMat);
    base.position.y = 0.09;
    group.add(base);

    const padGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: new THREE.Color(0x00f0ff),
        emissiveIntensity: 2.6,
        roughness: 0.15,
      })
    );
    const coreDisc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.12, 1.12, 0.06, 12)), padGlowMat);
    coreDisc.position.y = 0.19;
    group.add(coreDisc);

    // Rising animated chevron energy rings
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      })
    );
    for (let r = 0; r < 2; r++) {
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.92, 0.04, 6, 16)), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.35 + r * 0.65;
      group.add(ring);
      animatedJumpRings.push({ mesh: ring, baseY: 0.25, phase: r * 0.5 });
    }

    rootGroup.add(group);
    jumpPads.push({
      id,
      position: [x, y, z],
      radius: 1.75,
      launchVelocity: [vx, vy, vz],
      label,
    });
  };

  const addDataCorePickup = (logId: string, x: number, y: number, z: number) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.58, 0.9, 6)), darkMetalMat);
    plinth.position.y = 0.45;
    group.add(plinth);

    const coreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd24d,
        emissive: new THREE.Color(0xffb800),
        emissiveIntensity: 2.5,
        roughness: 0.1,
        metalness: 0.6,
      })
    );
    const crystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.38, 0)), coreMat);
    crystal.position.y = 1.48;
    group.add(crystal);
    animatedSpinners.push(crystal);

    const haloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.72,
      })
    );
    const halo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.56, 0.03, 6, 18)), haloMat);
    halo.position.y = 1.48;
    group.add(halo);
    animatedSpinners.push(halo);

    // Tall subtle light beacon so players can spot hidden Data Cores when exploring!
    const beaconMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd24d,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const beacon = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.34, 4.2, 8, 1, true)), beaconMat);
    beacon.position.y = 2.6;
    group.add(beacon);

    rootGroup.add(group);
    interactables.push({
      id: logId,
      kind: 'data_core',
      position: new THREE.Vector3(x, y + 1.1, z),
      radius: 3.1,
      prompt: `[E] DECRYPT DATA CORE // ${logId.replace('_', ' ')}`,
      enabled: true,
      used: false,
      meshGroup: group,
    });
  };

  const addConsolePedestal = (
    id: string,
    kind: SectorInteractableKind,
    x: number,
    y: number,
    z: number,
    accentHex: number,
    prompt: string,
    enabled = true
  ): THREE.Group => {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 1.15, 0.85)), darkMetalMat);
    base.position.y = 0.575;
    group.add(base);

    const screenMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 2.1,
        roughness: 0.15,
      })
    );
    const screen = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.24, 0.68, 0.08)), screenMat);
    screen.position.set(0, 1.46, 0.04);
    screen.rotation.x = -0.24;
    group.add(screen);

    const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.06, 0.9)), screenMat);
    trim.position.y = 1.16;
    group.add(trim);

    rootGroup.add(group);
    interactables.push({
      id,
      kind,
      position: new THREE.Vector3(x, y + 1.1, z),
      radius: 3.4,
      prompt,
      enabled,
      used: false,
      meshGroup: group,
    });
    return group;
  };

  const addExtractionLift = (x: number, y: number, z: number, label: string) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.18, 5.2)), darkMetalMat);
    pad.position.y = 0.09;
    group.add(pad);

    const archL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 5.4, 0.6)), darkMetalMat);
    archL.position.set(-2.7, 2.7, 0);
    const archR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 5.4, 0.6)), darkMetalMat);
    archR.position.set(2.7, 2.7, 0);
    const archTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.9, 0.5, 0.7)), darkMetalMat);
    archTop.position.set(0, 5.4, 0);
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.14, 0.76)), accentGlowMat);
    strip.position.set(0, 5.1, 0);
    group.add(archL, archR, archTop, strip);

    const beamMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const beam = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.9, 2.1, 5.0, 12, 1, true)), beamMat);
    beam.position.y = 2.6;
    group.add(beam);

    rootGroup.add(group);
    interactables.push({
      id: `extract_s${sectorId}`,
      kind: 'extraction_lift',
      position: new THREE.Vector3(x, y + 1.2, z),
      radius: 4.0,
      prompt: `[E] ${label}`,
      enabled: false,
      used: false,
      meshGroup: group,
    });
  };

  // --- DYNAMIC HOOKS (Sector 01 Elevator, Sector 04 Matrix Pods, Sector 06 Golden Rings & Nexus) ---
  let elevatorGroup: THREE.Group | null = null;
  let elevatorShaftGroup: THREE.Group | null = null;
  let elevatorStrobeLight: THREE.PointLight | null = null;
  let matrixPodsGroup: THREE.Group | null = null;
  let matrixCoreMesh: THREE.Mesh | null = null;
  const goldenRings: THREE.Mesh[] = [];
  let decorativeCoreGroup: THREE.Group | null = null;
  let singularityMesh: THREE.Mesh | null = null;
  let singularityLight: THREE.PointLight | null = null;
  const s6RetractSlabs: Array<{ mesh: THREE.Mesh; collider: AABB; restY: number; targetY: number }> = [];
  const s6RiseMonoliths: Array<{ mesh: THREE.Mesh; collider: AABB; restY: number; targetY: number }> = [];
  const s6MorphJumpPadMeshes: THREE.Group[] = [];
  let s6AbyssGlowMesh: THREE.Mesh | null = null;
  let s6ArenaMorphPhase: 0 | 2 | 3 = 0;
  let coreOverdrive = false;
  let endingNexusGroup: THREE.Group | null = null;
  let endingNexusTargetY = 6.5;
  let blackoutConsoleGroup: THREE.Group | null = null;
  let activeEndingVisual: EndingType | null = null;

  // --- DEFAULT DESTRUCTION LAYOUT & BOUNDS ---
  const destructionLayout: DestructionLayoutSpec = {
    glassPanels: [],
    concreteCovers: [],
    cryoTanks: [],
  };
  let spawnPos = { x: 0, y: 0.05, z: 24.5, yaw: 0 };
  let sectorBounds = { minX: -17.5, maxX: 17.5, minZ: -50, maxZ: 31 };
  let hasVoidRewind = false;

  // --- BUILD SECTOR-SPECIFIC ARCHITECTURE ---
  if (sectorId === 1) {
    // =========================================================================
    // SECTOR 01: THE BREACH ATRIUM (-120m) — Drop Elevator + White Concrete Hall
    // =========================================================================
    spawnPos = { x: 0, y: 0.05, z: 25.8, yaw: 0 };
    // Continuous 3-Zone floor (Z: +30 down to -50)
    addBox('s1_floor_main', 36, 1.0, 82, 0, -0.5, -10, floorMat, 'floor');
    // Perimeter walls
    addBox('s1_wall_w', 1.2, 16, 82, -18, 8, -10, concreteMat, 'wall');
    addBox('s1_wall_e', 1.2, 16, 82, 18, 8, -10, concreteMat, 'wall');
    addBox('s1_wall_s', 36, 16, 1.2, 0, 8, 30.5, concreteMat, 'wall');
    addBox('s1_wall_n', 36, 16, 1.2, 0, 8, -50.5, concreteMat, 'wall');
    // Brutalist ceiling coffers & skylight ribs
    for (let z = 22; z >= -44; z -= 11) {
      addBox(`s1_rib_${z}`, 36, 1.1, 1.6, 0, 15.6, z, concreteMat, 'wall', false);
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 8.5, 0.24)), accentGlowMat);
      strip.position.set(-17.2, 7.5, z);
      const stripE = strip.clone();
      stripE.position.x = 17.2;
      rootGroup.add(strip, stripE);
    }

    // Playable Drop-Elevator Cabin at Z = 25.8 (front glass panel at Z = 23.4 breaks at 9s!)
    elevatorGroup = new THREE.Group();
    elevatorGroup.position.set(0, 0, 25.8);
    const cageFrameMat = darkMetalMat;
    const cageL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 3.8, 4.6)), cageFrameMat);
    cageL.position.set(-2.3, 1.9, 0);
    const cageR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 3.8, 4.6)), cageFrameMat);
    cageR.position.set(2.3, 1.9, 0);
    const cageRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.8, 0.22, 4.6)), cageFrameMat);
    cageRoof.position.set(0, 3.8, 0);
    const cageBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 3.8, 0.22)), cageFrameMat);
    cageBack.position.set(0, 1.9, 2.3);
    elevatorGroup.add(cageL, cageR, cageRoof, cageBack);

    elevatorStrobeLight = new THREE.PointLight(0xff1e42, 18, 12, 1.8);
    elevatorStrobeLight.position.set(0, 3.4, 0);
    elevatorGroup.add(elevatorStrobeLight);
    rootGroup.add(elevatorGroup);

    // Moving vertical shaft marker stripes visible outside the glass cage during descent
    elevatorShaftGroup = new THREE.Group();
    elevatorShaftGroup.position.set(0, 0, 22.8);
    const shaftStripMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xff1e42, transparent: true, opacity: 0.78 })
    );
    for (let i = 0; i < 14; i++) {
      const bL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.35, 0.22, 0.35)), shaftStripMat);
      bL.position.set(-2.6, -4 + i * 2.2, 0);
      const bR = bL.clone();
      bR.position.x = 2.6;
      elevatorShaftGroup.add(bL, bR);
    }
    rootGroup.add(elevatorShaftGroup);

    // Zone 1 -> Zone 2 Divider + Lockdown Gate 1 (Z = 4)
    addBox('s1_div1_w', 12, 12, 1.2, -12, 6, 4, concreteMat, 'wall');
    addBox('s1_div1_e', 12, 12, 1.2, 12, 6, 4, concreteMat, 'wall');
    addLockdownGate('s1_gate_1', 0, 0, 4, 12);

    // Zone 2 Elevated Mezzanines (y = 4.2m) + Stairs + Wall-Run Plates + Hidden LOG_01 Security Booth!
    addBox('s1_mezz_w', 6.5, 0.6, 20, -14.2, 3.9, -8, concreteMat, 'floor');
    addBox('s1_mezz_e', 6.5, 0.6, 20, 14.2, 3.9, -8, concreteMat, 'floor');
    addStaircase('s1_stair_w', -14.2, 2.2, -2.5, 0, 4.2, 3.4, 10);
    addStaircase('s1_stair_e', 14.2, 2.2, -2.5, 0, 4.2, 3.4, 10);
    addBox('s1_wallrun_w', 0.4, 4.2, 12, -17.1, 2.6, 14, wallRunMat, 'wallrun');
    addBox('s1_wallrun_e', 0.4, 4.2, 12, 17.1, 2.6, 14, wallRunMat, 'wallrun');
    elevatedSpawns.push(
      { x: -13.5, y: 4.2, z: -12 },
      { x: 13.5, y: 4.2, z: -12 },
      { x: -13.5, y: 4.2, z: -5 }
    );
    sniperPerches.push(
      { id: 's1_p1', x: -13.5, y: 4.2, z: -12 },
      { id: 's1_p2', x: 13.5, y: 4.2, z: -12 }
    );

    // LOG_01 inside shatterable glass security booth on West Mezzanine
    addDataCorePickup('LOG_01', -15.2, 4.2, -15.5);

    // Zone 2 -> Zone 3 Divider + Lockdown Gate 2 (Z = -20.5)
    addBox('s1_div2_w', 12, 12, 1.2, -12, 6, -20.5, concreteMat, 'wall');
    addBox('s1_div2_e', 12, 12, 1.2, 12, 6, -20.5, concreteMat, 'wall');
    addLockdownGate('s1_gate_2', 0, 0, -20.5, 12);

    // Zone 3 Warden Rotunda Columns & Extraction Lift
    addBox('s1_col_nw', 2.0, 15, 2.0, -9.5, 7.5, -34, concreteMat, 'pillar');
    addBox('s1_col_ne', 2.0, 15, 2.0, 9.5, 7.5, -34, concreteMat, 'pillar');
    addLockdownGate('s1_gate_3', 0, 0, -44.2, 7.2);
    addExtractionLift(0, 0, -47.2, 'DESCEND TO SECTOR 02 // BALLISTICS FOUNDRY');

    destructionLayout.glassPanels = [
      { id: 's1_elevator_glass', x: 0, y: 1.65, z: 23.4, w: 4.4, h: 3.1, d: 0.12, ground: true },
      { id: 's1_lobby_g1', x: -4.6, y: 1.55, z: 16.5, w: 3.4, h: 3.0, d: 0.1, ground: true },
      { id: 's1_lobby_g2', x: 4.6, y: 1.55, z: 16.5, w: 3.4, h: 3.0, d: 0.1, ground: true },
      { id: 's1_booth_glass', x: -11.4, y: 5.75, z: -15.5, w: 0.1, h: 3.0, d: 4.2, ground: false },
      { id: 's1_z3_g1', x: -4.5, y: 1.55, z: -28, w: 3.2, h: 3.0, d: 0.1, ground: true },
      { id: 's1_z3_g2', x: 4.5, y: 1.55, z: -28, w: 3.2, h: 3.0, d: 0.1, ground: true },
    ];
    destructionLayout.concreteCovers = [
      { id: 'rebar_cov_s1_1', x: -5.5, y: 0, z: 11.5, rotY: 0 },
      { id: 'rebar_cov_s1_2', x: 5.5, y: 0, z: 11.5, rotY: 0 },
      { id: 'rebar_cov_s1_3', x: -4.8, y: 0, z: -6.5, rotY: 0 },
      { id: 'rebar_cov_s1_4', x: 4.8, y: 0, z: -6.5, rotY: 0 },
      { id: 'rebar_cov_s1_5', x: -6.2, y: 0, z: -31, rotY: Math.PI / 2 },
      { id: 'rebar_cov_s1_6', x: 6.2, y: 0, z: -31, rotY: Math.PI / 2 },
    ];
    destructionLayout.cryoTanks = [
      { id: 'cryo_s1_1', x: -8.5, y: 0, z: 13.5 },
      { id: 'cryo_s1_2', x: 8.5, y: 0, z: -11.5 },
      { id: 'cryo_s1_3', x: -4.2, y: 0, z: -36.5 },
      { id: 'cryo_s1_4', x: 4.2, y: 0, z: -36.5 },
    ];
  } else if (sectorId === 2) {
    // =========================================================================
    // SECTOR 02: BALLISTICS FOUNDRY (-340m) — Molten Amber + Wall-Run Chasm + Black-Box
    // =========================================================================
    spawnPos = { x: 0, y: 0.05, z: 25.5, yaw: 0 };
    // Zone 1 floor (Z: +30..+4)
    addBox('s2_floor_z1', 34, 1.0, 27, 0, -0.5, 17, floorMat, 'floor');
    // Zone 2 central steel bridge + side wall-run flanks over glowing molten trough (Z: +4..-22)
    addBox('s2_bridge_c', 7.4, 1.0, 26.5, 0, -0.5, -9, darkMetalMat, 'floor');
    // Glowing molten furnace floor far below the side chasms
    const moltenMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a00,
        emissive: new THREE.Color(0xff4400),
        emissiveIntensity: 2.2,
        roughness: 0.3,
      })
    );
    addBox('s2_molten_bed', 34, 0.5, 26, 0, -4.6, -9, moltenMat, 'floor', false);
    // Twin Wall-Run Gantries on West & East of Zone 2 Chasm
    addBox('s2_wallrun_w', 0.45, 4.6, 20, -14.2, 2.5, -9, wallRunMat, 'wallrun');
    addBox('s2_wallrun_e', 0.45, 4.6, 20, 14.2, 2.5, -9, wallRunMat, 'wallrun');
    // Eastern Wall-Run Gantry Shelf holding LOG_02!
    addBox('s2_gantry_e', 5.2, 0.5, 16, 11.8, 2.6, -9, darkMetalMat, 'floor');
    addStaircase('s2_gantry_step', 11.8, 3.2, -0.5, 0, 2.85, 3.4, 8);
    addDataCorePickup('LOG_02', 12.2, 2.85, -15.2);

    // Zone 2 Western Sniper Overlook
    addBox('s2_gantry_w', 5.2, 0.5, 16, -11.8, 3.8, -9, darkMetalMat, 'floor');
    elevatedSpawns.push(
      { x: -11.8, y: 4.05, z: -13 },
      { x: 11.8, y: 2.85, z: -12 }
    );
    sniperPerches.push(
      { id: 's2_p1', x: -11.8, y: 4.05, z: -13 },
      { id: 's2_p2', x: 11.8, y: 2.85, z: -12 }
    );

    // Interactive Black-Box Telemetry Terminal (Plot Twist #1!) at mid-bridge
    addConsolePedestal(
      's2_blackbox',
      's2_blackbox',
      0,
      0,
      -9.5,
      0xff8c1a,
      '[E] DECRYPT VANGUARD BLACK-BOX TELEMETRY'
    );

    // Zone 3 Smelting Crucible Floor (Z: -22..-50)
    addBox('s2_floor_z3', 34, 1.0, 29, 0, -0.5, -36, floorMat, 'floor');

    // Perimeter Industrial Walls & Overhead Gantry Trusses
    addBox('s2_wall_w', 1.2, 16, 82, -17, 8, -10, concreteMat, 'wall');
    addBox('s2_wall_e', 1.2, 16, 82, 17, 8, -10, concreteMat, 'wall');
    addBox('s2_wall_s', 34, 16, 1.2, 0, 8, 30.5, concreteMat, 'wall');
    addBox('s2_wall_n', 34, 16, 1.2, 0, 8, -50.5, concreteMat, 'wall');
    for (let z = 22; z >= -44; z -= 10) {
      addBox(`s2_truss_${z}`, 34, 0.9, 1.2, 0, 14.5, z, darkMetalMat, 'wall', false);
      const glow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10, 0.2, 0.3)), accentGlowMat);
      glow.position.set(0, 13.8, z);
      rootGroup.add(glow);
    }

    // Lockdown Gates
    addBox('s2_div1_w', 11, 10, 1.2, -11.5, 5, 4, darkMetalMat, 'wall');
    addBox('s2_div1_e', 11, 10, 1.2, 11.5, 5, 4, darkMetalMat, 'wall');
    addLockdownGate('s2_gate_1', 0, 0, 4, 12);

    addBox('s2_div2_w', 11, 10, 1.2, -11.5, 5, -22, darkMetalMat, 'wall');
    addBox('s2_div2_e', 11, 10, 1.2, 11.5, 5, -22, darkMetalMat, 'wall');
    addLockdownGate('s2_gate_2', 0, 0, -22, 12);

    addLockdownGate('s2_gate_3', 0, 0, -44.2, 7.2);
    addExtractionLift(0, 0, -47.2, 'DESCEND TO SECTOR 03 // THE PRISM ARCHIVE');

    destructionLayout.glassPanels = [
      { id: 's2_g1', x: -4.2, y: 1.55, z: 15, w: 3.0, h: 3.0, d: 0.1, ground: true },
      { id: 's2_g2', x: 4.2, y: 1.55, z: 15, w: 3.0, h: 3.0, d: 0.1, ground: true },
      { id: 's2_g3', x: 0, y: 1.55, z: -29, w: 4.2, h: 3.0, d: 0.1, ground: true },
    ];
    destructionLayout.concreteCovers = [
      { id: 'rebar_cov_s2_1', x: -5.8, y: 0, z: 10.5, rotY: 0 },
      { id: 'rebar_cov_s2_2', x: 5.8, y: 0, z: 10.5, rotY: 0 },
      { id: 'rebar_cov_s2_3', x: -2.0, y: 0, z: -3.5, rotY: 0 },
      { id: 'rebar_cov_s2_4', x: 2.0, y: 0, z: -15.5, rotY: 0 },
      { id: 'rebar_cov_s2_5', x: -6.5, y: 0, z: -34, rotY: 0 },
      { id: 'rebar_cov_s2_6', x: 6.5, y: 0, z: -34, rotY: 0 },
    ];
    destructionLayout.cryoTanks = [
      { id: 'cryo_s2_1', x: -8.2, y: 0, z: 12.2 },
      { id: 'cryo_s2_2', x: 8.2, y: 0, z: 12.2 },
      { id: 'cryo_s2_3', x: -5.5, y: 0, z: -37.5 },
      { id: 'cryo_s2_4', x: 5.5, y: 0, z: -37.5 },
    ];
  } else if (sectorId === 3) {
    // =========================================================================
    // SECTOR 03: THE PRISM ARCHIVE (-620m) — Obsidian Data-Cathedral + Jump Pads
    // =========================================================================
    spawnPos = { x: 0, y: 0.05, z: 25.5, yaw: 0 };
    addBox('s3_floor_main', 36, 1.0, 82, 0, -0.5, -10, floorMat, 'floor');
    addBox('s3_wall_w', 1.2, 20, 82, -18, 10, -10, concreteMat, 'wall');
    addBox('s3_wall_e', 1.2, 20, 82, 18, 10, -10, concreteMat, 'wall');
    addBox('s3_wall_s', 36, 20, 1.2, 0, 10, 30.5, concreteMat, 'wall');
    addBox('s3_wall_n', 36, 20, 1.2, 0, 10, -50.5, concreteMat, 'wall');

    // Towering Obsidian & Cyan/Ultraviolet Server Monoliths
    const monolithCoords: Array<[number, number, number, number]> = [
      [-11, 14, 15, 0],
      [11, 14, 15, 1],
      [-11, 16, -6, 1],
      [11, 16, -6, 0],
      [-12, 16, -34, 0],
      [12, 16, -34, 1],
    ];
    for (let i = 0; i < monolithCoords.length; i++) {
      const [mx, mh, mz, colIdx] = monolithCoords[i];
      addBox(`s3_mono_${i}`, 2.6, mh, 3.4, mx, mh * 0.5, mz, darkMetalMat, 'pillar');
      const strip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.18, mh - 1.2, 0.25)),
        colIdx === 0 ? accentGlowMat : secondaryGlowMat
      );
      strip.position.set(mx > 0 ? mx - 1.35 : mx + 1.35, mh * 0.5, mz);
      rootGroup.add(strip);
    }

    // Elevated Server Tier Decks (y = 5.0m & Apex Platform y = 8.4m for LOG_03!)
    addBox('s3_tier_w', 6.4, 0.5, 14, -12.5, 4.75, -10, darkMetalMat, 'floor');
    addBox('s3_tier_e', 6.4, 0.5, 14, 12.5, 4.75, -10, darkMetalMat, 'floor');
    addBox('s3_apex_monolith', 6.2, 0.5, 6.2, 0, 8.15, -11.5, darkMetalMat, 'floor');
    addDataCorePickup('LOG_03', 0, 8.4, -11.5);

    elevatedSpawns.push(
      { x: -12.5, y: 5.0, z: -12 },
      { x: 12.5, y: 5.0, z: -12 },
      { x: 0, y: 8.4, z: -11.5 }
    );
    sniperPerches.push(
      { id: 's3_p1', x: -12.5, y: 5.0, z: -12 },
      { id: 's3_p2', x: 12.5, y: 5.0, z: -12 },
      { id: 's3_p3', x: 0, y: 8.4, z: -11.5 }
    );

    // 4 Low-Gravity Kinetic Jump Pads!
    addJumpPad('s3_jp_1', -7.2, 0, -2.5, -3.5, 16.5, -3.8, 'WEST SERVER TIER');
    addJumpPad('s3_jp_2', 7.2, 0, -2.5, 3.5, 16.5, -3.8, 'EAST SERVER TIER');
    addJumpPad('s3_jp_3', -10.8, 5.0, -11.5, 7.6, 13.5, 0, 'APEX DATA MONOLITH');
    addJumpPad('s3_jp_4', 0, 0, -28.5, 0, 15.8, -5.5, 'MIRROR SANCTUARY LAUNCH');

    // Lockdown Gates
    addBox('s3_div1_w', 12, 12, 1.2, -12, 6, 4, concreteMat, 'wall');
    addBox('s3_div1_e', 12, 12, 1.2, 12, 6, 4, concreteMat, 'wall');
    addLockdownGate('s3_gate_1', 0, 0, 4, 12);

    addBox('s3_div2_w', 12, 12, 1.2, -12, 6, -22, concreteMat, 'wall');
    addBox('s3_div2_e', 12, 12, 1.2, 12, 6, -22, concreteMat, 'wall');
    addLockdownGate('s3_gate_2', 0, 0, -22, 12);

    addLockdownGate('s3_gate_3', 0, 0, -44.2, 7.2);
    addExtractionLift(0, 0, -47.2, 'DESCEND TO SECTOR 04 // CRYO-CONDUIT');

    destructionLayout.glassPanels = [
      { id: 's3_g1', x: -3.5, y: 1.55, z: 14, w: 3.4, h: 3.0, d: 0.1, ground: true },
      { id: 's3_g2', x: 3.5, y: 1.55, z: 14, w: 3.4, h: 3.0, d: 0.1, ground: true },
      { id: 's3_g3', x: -5.5, y: 1.55, z: -11, w: 0.1, h: 3.0, d: 4.0, ground: true },
      { id: 's3_g4', x: 5.5, y: 1.55, z: -11, w: 0.1, h: 3.0, d: 4.0, ground: true },
    ];
    destructionLayout.concreteCovers = [
      { id: 'rebar_cov_s3_1', x: -5.2, y: 0, z: 9.5, rotY: 0 },
      { id: 'rebar_cov_s3_2', x: 5.2, y: 0, z: 9.5, rotY: 0 },
      { id: 'rebar_cov_s3_3', x: -6.2, y: 0, z: -33, rotY: Math.PI / 2 },
      { id: 'rebar_cov_s3_4', x: 6.2, y: 0, z: -33, rotY: Math.PI / 2 },
    ];
    destructionLayout.cryoTanks = [
      { id: 'cryo_s3_1', x: -3.0, y: 0, z: 17.5 },
      { id: 'cryo_s3_2', x: 3.0, y: 0, z: 17.5 },
      { id: 'cryo_s3_3', x: -5.5, y: 0, z: -37.5 },
      { id: 'cryo_s3_4', x: 5.5, y: 0, z: -37.5 },
    ];
  } else if (sectorId === 4) {
    // =========================================================================
    // SECTOR 04: CRYO-CONDUIT (-910m) — Sub-Zero Pipes + Neural Matrix Choice Vault
    // =========================================================================
    spawnPos = { x: 0, y: 0.05, z: 25.5, yaw: 0 };
    addBox('s4_floor_main', 34, 1.0, 82, 0, -0.5, -10, floorMat, 'floor');
    addBox('s4_wall_w', 1.2, 14, 82, -17, 7, -10, concreteMat, 'wall');
    addBox('s4_wall_e', 1.2, 14, 82, 17, 7, -10, concreteMat, 'wall');
    addBox('s4_wall_s', 34, 14, 1.2, 0, 7, 30.5, concreteMat, 'wall');
    addBox('s4_wall_n', 34, 14, 1.2, 0, 7, -50.5, concreteMat, 'wall');

    // Sub-zero overhead cryogenic coolant pipes
    const pipeGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 78, 10));
    pipeGeo.rotateX(Math.PI / 2);
    for (const px of [-10.5, -4.5, 4.5, 10.5]) {
      const pipe = new THREE.Mesh(pipeGeo, darkMetalMat);
      pipe.position.set(px, 11.4, -10);
      rootGroup.add(pipe);
      const frostStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.14, 76)), accentGlowMat);
      frostStrip.position.set(px, 10.9, -10);
      rootGroup.add(frostStrip);
    }

    // Zone 1 Frozen Observation Alcove holding LOG_04 behind shatterable glass
    addBox('s4_alcove_n', 5.2, 4.5, 0.5, -14.0, 2.25, 13.5, concreteMat, 'wall');
    addBox('s4_alcove_s', 5.2, 4.5, 0.5, -14.0, 2.25, 19.5, concreteMat, 'wall');
    addDataCorePickup('LOG_04', -14.2, 0, 16.5);

    // Zone 2 elevated condenser deck
    addBox('s4_deck_e', 5.2, 0.5, 14, 13.5, 3.75, -10, darkMetalMat, 'floor');
    elevatedSpawns.push({ x: 13.5, y: 4.0, z: -13 }, { x: 13.5, y: 4.0, z: -7 });
    sniperPerches.push({ id: 's4_p1', x: 13.5, y: 4.0, z: -13 });

    // Zone 3: NEURAL MATRIX VAULT (6 Cryogenic Stasis Pods + Dual Choice Consoles!)
    matrixPodsGroup = new THREE.Group();
    matrixPodsGroup.position.set(0, 0, -35.5);
    const podGlassMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x99f4ff,
        transparent: true,
        opacity: 0.45,
        roughness: 0.1,
        metalness: 0.2,
        emissive: new THREE.Color(0x0088aa),
        emissiveIntensity: 0.6,
      })
    );
    const podGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.68, 3.6, 12));
    const podCapGeo = trackGeo(new THREE.CylinderGeometry(0.82, 0.88, 0.42, 12));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * 5.2;
      const pz = Math.sin(a) * 5.2;
      const pod = new THREE.Mesh(podGeo, podGlassMat);
      pod.position.set(px, 2.0, pz);
      const capB = new THREE.Mesh(podCapGeo, darkMetalMat);
      capB.position.set(px, 0.21, pz);
      const capT = new THREE.Mesh(podCapGeo, darkMetalMat);
      capT.position.set(px, 3.9, pz);
      matrixPodsGroup.add(pod, capB, capT);
    }
    const coreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: new THREE.Color(0x00f0ff),
        emissiveIntensity: 2.6,
        roughness: 0.12,
      })
    );
    matrixCoreMesh = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.35, 1)), coreMat);
    matrixCoreMesh.position.set(0, 3.2, 0);
    matrixPodsGroup.add(matrixCoreMesh);
    animatedSpinners.push(matrixCoreMesh);
    rootGroup.add(matrixPodsGroup);

    // LEFT CONSOLE (Cyan): PRESERVE NEURAL MATRIX
    addConsolePedestal(
      's4_console_save',
      's4_save_matrix',
      -5.4,
      0,
      -28.5,
      0x00f0ff,
      '[E] PRESERVE NEURAL MATRIX (60S OVERLOAD HOLDOUT)',
      false
    );
    // RIGHT CONSOLE (Gold-Crimson): DRAIN CORE ENERGY
    addConsolePedestal(
      's4_console_drain',
      's4_drain_core',
      5.4,
      0,
      -28.5,
      0xffb800,
      '[E] DRAIN CORE ENERGY (+1,800 SHARDS, +3 CORES, +15% DMG / -10% SHIELD)',
      false
    );

    // Lockdown Gates
    addBox('s4_div1_w', 11, 10, 1.2, -11.5, 5, 4, concreteMat, 'wall');
    addBox('s4_div1_e', 11, 10, 1.2, 11.5, 5, 4, concreteMat, 'wall');
    addLockdownGate('s4_gate_1', 0, 0, 4, 12);

    addBox('s4_div2_w', 11, 10, 1.2, -11.5, 5, -22, concreteMat, 'wall');
    addBox('s4_div2_e', 11, 10, 1.2, 11.5, 5, -22, concreteMat, 'wall');
    addLockdownGate('s4_gate_2', 0, 0, -22, 12);

    addLockdownGate('s4_gate_3', 0, 0, -44.2, 7.2);
    addExtractionLift(0, 0, -47.2, 'DESCEND TO SECTOR 05 // THE FRACTURED SPIRE');

    destructionLayout.glassPanels = [
      { id: 's4_alcove_glass', x: -11.3, y: 1.55, z: 16.5, w: 0.12, h: 3.0, d: 5.4, ground: true },
      { id: 's4_g2', x: -3.5, y: 1.55, z: -8, w: 3.2, h: 3.0, d: 0.1, ground: true },
      { id: 's4_g3', x: 3.5, y: 1.55, z: -8, w: 3.2, h: 3.0, d: 0.1, ground: true },
    ];
    destructionLayout.concreteCovers = [
      { id: 'rebar_cov_s4_1', x: -5.2, y: 0, z: 10.5, rotY: 0 },
      { id: 'rebar_cov_s4_2', x: 5.2, y: 0, z: 10.5, rotY: 0 },
      { id: 'rebar_cov_s4_3', x: -5.5, y: 0, z: -13.5, rotY: 0 },
      { id: 'rebar_cov_s4_4', x: 5.5, y: 0, z: -13.5, rotY: 0 },
    ];
    // Dense pressurized Cryo-Conduit Tanks across Sectors 04!
    destructionLayout.cryoTanks = [
      { id: 'cryo_s4_1', x: -6.8, y: 0, z: 15.5 },
      { id: 'cryo_s4_2', x: 6.8, y: 0, z: 15.5 },
      { id: 'cryo_s4_3', x: -2.6, y: 0, z: 9.2 },
      { id: 'cryo_s4_4', x: 2.6, y: 0, z: 9.2 },
      { id: 'cryo_s4_5', x: -7.5, y: 0, z: -4.5 },
      { id: 'cryo_s4_6', x: 7.5, y: 0, z: -4.5 },
      { id: 'cryo_s4_7', x: -3.2, y: 0, z: -15.5 },
      { id: 'cryo_s4_8', x: 3.2, y: 0, z: -15.5 },
      { id: 'cryo_s4_9', x: -8.5, y: 0, z: -33.5 },
      { id: 'cryo_s4_10', x: 8.5, y: 0, z: -33.5 },
    ];
  } else if (sectorId === 5) {
    // =========================================================================
    // SECTOR 05: THE FRACTURED SPIRE (-1,280m) — Floating Slabs over Abyss + Void Rewind
    // =========================================================================
    hasVoidRewind = true;
    spawnPos = { x: 0, y: 0.05, z: 25.5, yaw: 0 };
    sectorBounds = { minX: -22, maxX: 22, minZ: -52, maxZ: 31 };

    // Zone 1 Floating Slab (Z: +29..+5)
    addBox('s5_slab_z1', 26, 1.4, 24, 0, -0.7, 17, floorMat, 'floor');
    // Narrow central shattered bridge + Wall-Run Void Walls across Abyssal Chasm 1 (Z: +5..-3)
    addBox('s5_void_bridge_1', 4.6, 0.8, 9, 0, -0.4, 1, darkMetalMat, 'floor');
    addBox('s5_wallrun_1w', 0.45, 4.4, 12, -8.5, 2.2, 0.5, wallRunMat, 'wallrun');
    addBox('s5_wallrun_1e', 0.45, 4.4, 12, 8.5, 2.2, 0.5, wallRunMat, 'wallrun');

    // Zone 2 Fractured Slab (Z: -3..-22)
    addBox('s5_slab_z2', 28, 1.4, 19.5, 0, -0.7, -12.5, floorMat, 'floor');
    // Isolated hidden side slab holding LOG_05 reachable via Jump Pad or Air-Dash!
    addBox('s5_secret_slab', 6.4, 1.0, 6.4, 18.8, 2.6, -12.5, concreteMat, 'floor');
    addDataCorePickup('LOG_05', 18.8, 3.1, -12.5);
    addJumpPad('s5_jp_secret', 11.2, 0, -12.5, 7.6, 12.2, 0, 'SIDE SLAB // LOG 05');

    // Sniper Pillar Slabs in Zone 2
    addBox('s5_sniper_w', 5.2, 0.8, 8.5, -13.2, 4.0, -14, darkMetalMat, 'floor');
    elevatedSpawns.push(
      { x: -13.2, y: 4.4, z: -15 },
      { x: -13.2, y: 4.4, z: -12 }
    );
    sniperPerches.push({ id: 's5_p1', x: -13.2, y: 4.4, z: -14 });

    // Void Chasm 2 -> Jump Pad + Wall-Run Bridge to Zone 3 Apex Spire (Z: -22..-26)
    addBox('s5_void_bridge_2', 5.2, 0.8, 6, 0, -0.4, -24, darkMetalMat, 'floor');
    addJumpPad('s5_jp_z3', -5.5, 0, -20.5, 2.2, 13.0, -9.2, 'APEX SPIRE VAULT');

    // Zone 3 Apex Spire Platform (Z: -26..-50)
    addBox('s5_slab_z3', 32, 1.4, 24.5, 0, -0.7, -38, floorMat, 'floor');

    // Dramatic tilted structural concrete beams frozen mid-collapse around the abyss!
    const beamDefs: Array<[number, number, number, number, number]> = [
      [-17, 6, 12, 0.28, -0.35],
      [17, 7, 14, -0.32, 0.25],
      [-19, 4, -8, 0.42, 0.22],
      [18, 9, -28, -0.38, -0.28],
      [-18, 8, -36, 0.24, 0.4],
    ];
    for (let i = 0; i < beamDefs.length; i++) {
      const [bx, by, bz, rx, rz] = beamDefs[i];
      const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 16, 2.2)), concreteMat);
      beam.position.set(bx, by, bz);
      beam.rotation.set(rx, 0.2 * i, rz);
      rootGroup.add(beam);
      const glow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 12, 0.18)), i % 2 === 0 ? accentGlowMat : secondaryGlowMat);
      glow.position.set(bx, by, bz);
      glow.rotation.copy(beam.rotation);
      rootGroup.add(glow);
    }

    // Abyssal glow horizon plane far below
    const abyssMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x3b0820,
        transparent: true,
        opacity: 0.65,
      })
    );
    const abyssPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(140, 140)), abyssMat);
    abyssPlane.rotation.x = -Math.PI / 2;
    abyssPlane.position.set(0, -22, -12);
    rootGroup.add(abyssPlane);

    // Lockdown Gates
    addLockdownGate('s5_gate_1', 0, 0, 4.6, 10.5);
    addLockdownGate('s5_gate_2', 0, 0, -22.2, 11.5);
    addLockdownGate('s5_gate_3', 0, 0, -44.2, 7.2);
    addExtractionLift(0, 0, -47.2, 'ENTER SECTOR 06 // CORE ZERO');

    destructionLayout.glassPanels = [
      { id: 's5_g1', x: -3.6, y: 1.55, z: 14, w: 3.2, h: 3.0, d: 0.1, ground: true },
      { id: 's5_g2', x: 3.6, y: 1.55, z: 14, w: 3.2, h: 3.0, d: 0.1, ground: true },
      { id: 's5_g3', x: 0, y: 1.55, z: -12, w: 4.4, h: 3.0, d: 0.1, ground: true },
    ];
    destructionLayout.concreteCovers = [
      { id: 'rebar_cov_s5_1', x: -5.4, y: 0, z: 10.5, rotY: 0 },
      { id: 'rebar_cov_s5_2', x: 5.4, y: 0, z: 10.5, rotY: 0 },
      { id: 'rebar_cov_s5_3', x: -6.0, y: 0, z: -33.5, rotY: 0 },
      { id: 'rebar_cov_s5_4', x: 6.0, y: 0, z: -33.5, rotY: 0 },
    ];
    destructionLayout.cryoTanks = [
      { id: 'cryo_s5_1', x: -6.5, y: 0, z: -10.5 },
      { id: 'cryo_s5_2', x: 6.5, y: 0, z: -10.5 },
      { id: 'cryo_s5_3', x: -3.2, y: 0, z: -37.5 },
      { id: 'cryo_s5_4', x: 3.2, y: 0, z: -37.5 },
    ];
  } else {
    // =========================================================================
    // SECTOR 06: CORE ZERO (-1,600m) — Obsidian & Brushed Gold Octagonal Sanctum
    // =========================================================================
    hasVoidRewind = true; // Protects player if they slip into retracted golden abyss during Phase 2/3!
    spawnPos = { x: 0, y: 0.05, z: 26.5, yaw: 0 };
    sectorBounds = { minX: -21, maxX: 21, minZ: -39, maxZ: 31 };

    // Approach Bridge (Zone 1: Z: +30..+6)
    addBox('s6_floor_z1', 28, 1.0, 26, 0, -0.5, 18, floorMat, 'floor');
    // Sanctum Solid Cross-Spine Floor (always stays intact for fair footing & Ending Nexus!)
    addBox('s6_floor_spine_ns', 14, 1.0, 44, 0, -0.5, -16, floorMat, 'floor');
    addBox('s6_floor_spine_ew_w', 15, 1.0, 12, -14.5, -0.5, -16, floorMat, 'floor');
    addBox('s6_floor_spine_ew_e', 15, 1.0, 12, 14.5, -0.5, -16, floorMat, 'floor');

    // 4 Real-Time Retractable Outer Obsidian Floor Slabs (sink into golden abyss in ARCHITECT-0 Phase 2!)
    const retractSpecs: Array<[string, number, number]> = [
      ['s6_retract_nw', -14.5, -30],
      ['s6_retract_ne', 14.5, -30],
      ['s6_retract_sw', -14.5, -2],
      ['s6_retract_se', 14.5, -2],
    ];
    for (const [rid, rx, rz] of retractSpecs) {
      const geo = trackGeo(new THREE.BoxGeometry(14.6, 1.0, 15.6));
      const mesh = new THREE.Mesh(geo, floorMat);
      mesh.position.set(rx, -0.5, rz);
      mesh.receiveShadow = true;
      rootGroup.add(mesh);
      shootableMeshes.push(mesh);
      const col: AABB = {
        id: rid,
        minX: rx - 7.3,
        maxX: rx + 7.3,
        minY: -1.0,
        maxY: 0,
        minZ: rz - 7.8,
        maxZ: rz + 7.8,
        tag: 'floor',
      };
      colliders.push(col);
      s6RetractSlabs.push({ mesh, collider: col, restY: -0.5, targetY: -0.5 });
    }

    // Glowing Golden Abyss Plane far beneath the retractable slabs
    const abyssMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb800,
        transparent: true,
        opacity: 0.24,
      })
    );
    s6AbyssGlowMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(46, 46)), abyssMat);
    s6AbyssGlowMesh.rotation.x = -Math.PI / 2;
    s6AbyssGlowMesh.position.set(0, -10.5, -16);
    rootGroup.add(s6AbyssGlowMesh);

    // 4 Rising Obsidian Monolith Cover Pillars (emerge in Phase 2/3 for Resonance Nova cover!)
    const riseSpecs: Array<[string, number, number]> = [
      ['s6_rise_nw', -7.4, -9.2],
      ['s6_rise_ne', 7.4, -9.2],
      ['s6_rise_sw', -7.4, -22.8],
      ['s6_rise_se', 7.4, -22.8],
    ];
    for (const [mid, mx, mz] of riseSpecs) {
      const geo = trackGeo(new THREE.BoxGeometry(2.6, 3.8, 1.2));
      const mesh = new THREE.Mesh(geo, darkMetalMat);
      mesh.position.set(mx, -2.4, mz);
      rootGroup.add(mesh);
      shootableMeshes.push(mesh);
      const col: AABB = {
        id: mid,
        minX: mx - 1.3,
        maxX: mx + 1.3,
        minY: 0,
        maxY: 3.6,
        minZ: mz - 0.6,
        maxZ: mz + 0.6,
        tag: 'pillar',
        disabled: true,
      };
      colliders.push(col);
      s6RiseMonoliths.push({ mesh, collider: col, restY: -2.4, targetY: -2.4 });
    }

    // 4 Golden Kinetic Jump Pads around Core Zero (materialize visually in Phase 2/3 for aerial traversal!)
    const s6PadCoords: Array<[string, number, number, number, number, string]> = [
      ['s6_jp_w', -12.5, -16, 4.5, 16.0, 'CORE ZERO WEST PAD'],
      ['s6_jp_e', 12.5, -16, -4.5, 16.0, 'CORE ZERO EAST PAD'],
      ['s6_jp_s', 0, -4.2, 0, 16.2, 'CORE ZERO SOUTH PAD'],
      ['s6_jp_n', 0, -27.8, 0, 16.2, 'CORE ZERO NORTH PAD'],
    ];
    for (const [pid, px, pz, vx, vy, label] of s6PadCoords) {
      const beforeLen = rootGroup.children.length;
      addJumpPad(pid, px, 0, pz, vx, vy, 0, label);
      const added = rootGroup.children[beforeLen] as THREE.Group | undefined;
      if (added) {
        added.visible = false;
        s6MorphJumpPadMeshes.push(added);
      }
    }

    // Perimeter Octagonal Sanctum Walls & Brushed Gold Fluted Pillars
    addBox('s6_wall_s', 30, 20, 1.2, 0, 10, 31, concreteMat, 'wall');
    addBox('s6_wall_w1', 1.2, 20, 26, -14.5, 10, 18, concreteMat, 'wall');
    addBox('s6_wall_e1', 1.2, 20, 26, 14.5, 10, 18, concreteMat, 'wall');
    addBox('s6_wall_w2', 1.2, 24, 46, -22, 12, -16, concreteMat, 'wall');
    addBox('s6_wall_e2', 1.2, 24, 46, 22, 12, -16, concreteMat, 'wall');
    addBox('s6_wall_n', 45, 24, 1.2, 0, 12, -39, concreteMat, 'wall');

    // 8 Monumental Brushed-Gold Sanctum Columns around (0, -16)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const cx = Math.cos(a) * 18.2;
      const cz = -16 + Math.sin(a) * 18.2;
      addBox(`s6_gold_col_${i}`, 1.9, 22, 1.9, cx, 11, cz, concreteMat, 'pillar');
      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.08, 0.35, 2.08)), goldMat);
      trim.position.set(cx, 2.2, cz);
      const trim2 = trim.clone();
      trim2.position.y = 14.5;
      rootGroup.add(trim, trim2);
    }

    // Hidden LOG_06 behind the northern golden monolith alcove!
    addDataCorePickup('LOG_06', 17.5, 0, -34.2);

    // Elevated Golden Sniper Balconies
    addBox('s6_balc_w', 4.8, 0.5, 10, -18.5, 4.5, -16, darkMetalMat, 'floor');
    addBox('s6_balc_e', 4.8, 0.5, 10, 18.5, 4.5, -16, darkMetalMat, 'floor');
    elevatedSpawns.push({ x: -18.5, y: 4.75, z: -16 }, { x: 18.5, y: 4.75, z: -16 });
    sniperPerches.push(
      { id: 's6_p1', x: -18.5, y: 4.75, z: -16 },
      { id: 's6_p2', x: 18.5, y: 4.75, z: -16 }
    );

    // HERO CENTERPIECE: 3 GIGANTIC CONCENTRIC ROTATING GOLDEN PRISM RINGS + ARCHITECT-0 SINGULARITY!
    const singGroup = new THREE.Group();
    decorativeCoreGroup = singGroup;
    singGroup.position.set(0, 11.2, -16);
    const ringSpecs: Array<[number, number]> = [
      [6.8, 0.32],
      [10.8, 0.38],
      [14.8, 0.44],
    ];
    for (let i = 0; i < ringSpecs.length; i++) {
      const [rad, tube] = ringSpecs[i];
      const ringMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffc640,
          roughness: 0.18,
          metalness: 0.94,
          emissive: new THREE.Color(0xffb800),
          emissiveIntensity: 0.85,
        })
      );
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(rad, tube, 10, 48)), ringMat);
      ring.rotation.x = i * 0.65;
      ring.rotation.y = i * 0.42;
      singGroup.add(ring);
      goldenRings.push(ring);
    }

    const singMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x050608,
        emissive: new THREE.Color(0xffb800),
        emissiveIntensity: 2.2,
        roughness: 0.08,
        metalness: 0.9,
      })
    );
    singularityMesh = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(2.6, 1)), singMat);
    singGroup.add(singularityMesh);

    singularityLight = new THREE.PointLight(0xffb800, 48, 46, 1.3);
    singGroup.add(singularityLight);
    rootGroup.add(singGroup);

    // LOWERING ENDING NEXUS (starts suspended at y = 6.5m, lowers to y = 0 when Core Guardian falls!)
    endingNexusGroup = new THREE.Group();
    endingNexusGroup.position.set(0, 6.5, -16);
    endingNexusGroup.visible = false;
    const nexusDisc = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.4, 6.8, 0.32, 8)), darkMetalMat);
    nexusDisc.position.y = 0.16;
    endingNexusGroup.add(nexusDisc);
    const nexusGoldRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(6.45, 0.09, 6, 32)), goldMat);
    nexusGoldRim.rotation.x = Math.PI / 2;
    nexusGoldRim.position.y = 0.34;
    endingNexusGroup.add(nexusGoldRim);
    rootGroup.add(endingNexusGroup);

    // Console 1 (Cyan — SHATTER PROTOCOL)
    const cShatter = addConsolePedestal(
      's6_console_shatter',
      's6_ending_shatter',
      -3.8,
      0.32,
      -13.2,
      0x00f0ff,
      '[E] EXECUTE SHATTER PROTOCOL (ENDING A)',
      false
    );
    cShatter.visible = false;

    // Console 2 (Gold — OVERRIDE PROTOCOL)
    const cOverride = addConsolePedestal(
      's6_console_override',
      's6_ending_override',
      3.8,
      0.32,
      -13.2,
      0xffb800,
      '[E] EXECUTE OVERRIDE PROTOCOL (ENDING B // GOLDEN VISOR)',
      false
    );
    cOverride.visible = false;

    // Console 3 (Obsidian-White — SECRET BLACKOUT KILL-SWITCH, only materializes if 6/6 logs found!)
    blackoutConsoleGroup = addConsolePedestal(
      's6_console_blackout',
      's6_ending_blackout',
      0,
      0.32,
      -19.2,
      0xffffff,
      '[E] EXECUTE BLACKOUT KILL-SWITCH (SECRET ENDING C)',
      false
    );
    blackoutConsoleGroup.visible = false;

    // Lockdown Gate between Approach & Core Zero Sanctum
    addBox('s6_div1_w', 8, 12, 1.2, -10.5, 6, 5.5, concreteMat, 'wall');
    addBox('s6_div1_e', 8, 12, 1.2, 10.5, 6, 5.5, concreteMat, 'wall');
    addLockdownGate('s6_gate_1', 0, 0, 5.5, 13);

    destructionLayout.glassPanels = [
      { id: 's6_g1', x: -3.5, y: 1.55, z: 16, w: 3.2, h: 3.0, d: 0.1, ground: true },
      { id: 's6_g2', x: 3.5, y: 1.55, z: 16, w: 3.2, h: 3.0, d: 0.1, ground: true },
    ];
    destructionLayout.concreteCovers = [
      { id: 'rebar_cov_s6_1', x: -5.2, y: 0, z: 11, rotY: 0 },
      { id: 'rebar_cov_s6_2', x: 5.2, y: 0, z: 11, rotY: 0 },
      { id: 'rebar_cov_s6_3', x: -9.5, y: 0, z: -8, rotY: 0 },
      { id: 'rebar_cov_s6_4', x: 9.5, y: 0, z: -8, rotY: 0 },
      { id: 'rebar_cov_s6_5', x: -9.5, y: 0, z: -24, rotY: 0 },
      { id: 'rebar_cov_s6_6', x: 9.5, y: 0, z: -24, rotY: 0 },
    ];
    destructionLayout.cryoTanks = [
      { id: 'cryo_s6_1', x: -6.8, y: 0, z: -16 },
      { id: 'cryo_s6_2', x: 6.8, y: 0, z: -16 },
      { id: 'cryo_s6_3', x: 0, y: 0, z: -5.2 },
      { id: 'cryo_s6_4', x: 0, y: 0, z: -26.8 },
    ];
  }

  // --- ATMOSPHERIC FLOATING PARTICLES (Frost in S4, Gold Motes in S6, Sparks in S2, Dust elsewhere) ---
  const dustCount = 180;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 34;
    dustPositions[i * 3 + 1] = 0.6 + Math.random() * 14.0;
    dustPositions[i * 3 + 2] = -46 + Math.random() * 74;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: sectorId === 4 ? 0xbef4ff : sectorId === 2 ? 0xffae52 : sectorId === 6 ? 0xffd56b : 0xd2e4ff,
      map: textures.getDustSpriteTexture(),
      size: sectorId === 4 ? 0.26 : 0.2,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  rootGroup.add(dustPoints);

  // --- RUNTIME HOOKS ---
  const openGate = (gateId: string): boolean => {
    const g = lockdownGates.find((item) => item.id === gateId);
    if (!g || g.open) return false;
    g.open = true;
    g.collider.disabled = true;
    g.beamGroup.visible = false;
    return true;
  };

  const setElevatorProgress = (t: number, braking: boolean) => {
    if (!elevatorShaftGroup) return;
    // Scroll shaft markers rapidly upward to convey high-speed plunge!
    const speed = braking ? 5.0 : 28.0;
    elevatorShaftGroup.position.y = ((t * speed) % 2.2) - 1.1;
    if (elevatorStrobeLight) {
      const flash = Math.sin(t * (braking ? 34 : 14)) > 0;
      elevatorStrobeLight.intensity = flash ? (braking ? 38 : 22) : 4;
    }
  };

  const setElevatorCabinVisible = (visible: boolean) => {
    if (elevatorShaftGroup) elevatorShaftGroup.visible = visible;
    if (elevatorStrobeLight) elevatorStrobeLight.intensity = visible ? 18 : 2;
  };

  const shatterMatrixPods = () => {
    if (matrixPodsGroup) {
      matrixPodsGroup.visible = false;
    }
    if (zoneLights[2]) {
      zoneLights[2].color.setHex(0xffb800);
      zoneLights[2].intensity = 42;
    }
  };

  const setCoreOverdrive = (active: boolean) => {
    coreOverdrive = active;
    for (const r of goldenRings) {
      const m = r.material as THREE.MeshStandardMaterial;
      m.emissive.setHex(active ? 0xff1e42 : 0xffb800);
      m.emissiveIntensity = active ? 2.1 : 0.85;
    }
    if (singularityLight) {
      singularityLight.color.setHex(active ? 0xff1e42 : 0xffb800);
      singularityLight.intensity = active ? 68 : 48;
    }
  };

  const setDecorativeCoreVisible = (visible: boolean) => {
    if (decorativeCoreGroup) {
      decorativeCoreGroup.visible = visible;
    }
  };

  const setCoreArenaMorphPhase = (phase: 0 | 2 | 3) => {
    s6ArenaMorphPhase = phase;
    const fractured = phase === 2 || phase === 3;
    for (const slab of s6RetractSlabs) {
      slab.targetY = fractured ? -7.2 : slab.restY;
      slab.collider.disabled = fractured;
    }
    for (const mono of s6RiseMonoliths) {
      mono.targetY = fractured ? 1.85 : mono.restY;
      mono.collider.disabled = !fractured;
    }
    for (const padMesh of s6MorphJumpPadMeshes) {
      padMesh.visible = fractured;
    }
    if (s6AbyssGlowMesh) {
      const mat = s6AbyssGlowMesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(phase === 3 ? 0xff1e42 : 0xffb800);
      mat.opacity = phase === 3 ? 0.52 : phase === 2 ? 0.42 : 0.22;
    }
    if (phase === 3) {
      keyLight.color.setHex(0xff3855);
      keyLight.intensity = 3.2;
      hemiLight.color.setHex(0xffb800);
      hemiLight.intensity = 1.05;
    } else if (phase === 2) {
      keyLight.color.setHex(0xffd24d);
      keyLight.intensity = 2.8;
      hemiLight.color.setHex(0xffc864);
      hemiLight.intensity = 0.95;
    } else {
      keyLight.color.setHex(th.keyColor);
      keyLight.intensity = th.keyIntensity;
      hemiLight.color.setHex(th.hemiSky);
      hemiLight.intensity = 0.85;
    }
  };

  const setEndingNexusVisible = (visible: boolean, showBlackout: boolean) => {
    if (endingNexusGroup) {
      endingNexusGroup.visible = visible;
      endingNexusTargetY = visible ? 0 : 6.5;
    }
    for (const inter of interactables) {
      if (inter.kind === 's6_ending_shatter' || inter.kind === 's6_ending_override') {
        inter.enabled = visible;
        inter.meshGroup.visible = visible;
      } else if (inter.kind === 's6_ending_blackout') {
        inter.enabled = visible && showBlackout;
        inter.meshGroup.visible = visible && showBlackout;
      }
    }
  };

  const setEndingVisualState = (ending: EndingType) => {
    activeEndingVisual = ending;
    if (ending === 'SHATTER') {
      // Fracture rings outward & flood sanctum with crisp warm alpine daylight
      keyLight.color.setHex(0xfff5e6);
      keyLight.intensity = 3.2;
      hemiLight.color.setHex(0xd4ebff);
      hemiLight.intensity = 1.4;
      if (singularityMesh) singularityMesh.visible = false;
      if (singularityLight) singularityLight.intensity = 8;
    } else if (ending === 'OVERRIDE') {
      // Sovereign gold harmonic glow
      keyLight.color.setHex(0xffcf59);
      keyLight.intensity = 3.0;
      for (const r of goldenRings) {
        const m = r.material as THREE.MeshStandardMaterial;
        m.emissive.setHex(0xffb800);
        m.emissiveIntensity = 2.4;
      }
      if (singularityLight) {
        singularityLight.color.setHex(0xffb800);
        singularityLight.intensity = 80;
      }
    } else if (ending === 'BLACKOUT') {
      // Kill-switch blackout: power down singularity & lights to stark high-contrast moonlight
      keyLight.color.setHex(0xdce6f5);
      keyLight.intensity = 0.8;
      hemiLight.color.setHex(0x6b788f);
      hemiLight.intensity = 0.35;
      for (const r of goldenRings) {
        const m = r.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = 0.05;
      }
      if (singularityLight) singularityLight.intensity = 0;
    }
  };

  let animTime = 0;
  const updateDynamicElements = (simDt: number, elapsed: number) => {
    animTime += simDt;
    for (let i = 0; i < animatedSpinners.length; i++) {
      animatedSpinners[i].rotation.y += simDt * 1.4;
      animatedSpinners[i].rotation.x = Math.sin(elapsed * 1.6 + i) * 0.25;
    }
    for (let i = 0; i < animatedJumpRings.length; i++) {
      const jr = animatedJumpRings[i];
      const cycle = (elapsed * 1.25 + jr.phase) % 1;
      jr.mesh.position.y = jr.baseY + cycle * 1.35;
      const sc = 0.85 + cycle * 0.35;
      jr.mesh.scale.set(sc, sc, 1);
      (jr.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.82;
    }

    // Sector 06 Golden Prism Rings & Ending Nexus descent
    if (goldenRings.length > 0) {
      const speedMult =
        activeEndingVisual === 'BLACKOUT'
          ? 0.04
          : activeEndingVisual === 'SHATTER'
            ? 0.25
            : coreOverdrive
              ? 3.2
              : 0.72;
      goldenRings[0].rotation.x += simDt * 0.52 * speedMult;
      goldenRings[0].rotation.y += simDt * 0.38 * speedMult;
      if (goldenRings[1]) {
        goldenRings[1].rotation.y -= simDt * 0.44 * speedMult;
        goldenRings[1].rotation.z += simDt * 0.29 * speedMult;
      }
      if (goldenRings[2]) {
        goldenRings[2].rotation.x -= simDt * 0.26 * speedMult;
        goldenRings[2].rotation.z -= simDt * 0.34 * speedMult;
      }
      if (activeEndingVisual === 'SHATTER') {
        for (let i = 0; i < goldenRings.length; i++) {
          goldenRings[i].scale.lerp(new THREE.Vector3(1.35 + i * 0.15, 1.35 + i * 0.15, 1.35), simDt * 0.8);
        }
      }
    }
    if (singularityMesh && singularityMesh.visible) {
      singularityMesh.rotation.y += simDt * (coreOverdrive ? 2.4 : 0.7);
      singularityMesh.rotation.x += simDt * 0.45;
      const pulse = 1 + Math.sin(elapsed * (coreOverdrive ? 9 : 3)) * 0.07;
      singularityMesh.scale.setScalar(pulse);
    }
    if (endingNexusGroup && endingNexusGroup.visible) {
      endingNexusGroup.position.y = THREE.MathUtils.damp(
        endingNexusGroup.position.y,
        endingNexusTargetY,
        4.2,
        simDt
      );
    }

    // Smoothly animate Sector 06 Phase 2/3 real-time arena morphing floor slabs & cover monoliths
    for (let i = 0; i < s6RetractSlabs.length; i++) {
      const s = s6RetractSlabs[i];
      s.mesh.position.y = THREE.MathUtils.damp(s.mesh.position.y, s.targetY, 3.6, simDt);
    }
    for (let i = 0; i < s6RiseMonoliths.length; i++) {
      const m = s6RiseMonoliths[i];
      m.mesh.position.y = THREE.MathUtils.damp(m.mesh.position.y, m.targetY, 4.4, simDt);
    }
    void s6ArenaMorphPhase;

    // Drift atmospheric motes
    const posAttr = dustGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dustCount; i++) {
      let y = posAttr.getY(i) - simDt * (sectorId === 4 ? 0.42 : 0.14);
      if (y < 0.4) y = 14.5;
      posAttr.setY(i, y);
    }
    posAttr.needsUpdate = true;
    void animTime;
  };

  return {
    sectorId,
    rootGroup,
    colliders,
    shootableMeshes,
    destructionLayout,
    navConfig: {
      minX: sectorBounds.minX,
      maxX: sectorBounds.maxX,
      minZ: sectorBounds.minZ,
      maxZ: sectorBounds.maxZ,
      hasCentralPit: false,
      useFloorAABBs: true,
      sniperPerches,
    },
    sectorBounds,
    spawnPos,
    elevatedSpawns,
    jumpPads,
    lockdownGates,
    interactables,
    keyLight,
    fogColor: th.fog,
    fogDensity: th.fogDensity,
    backgroundHex: th.bg,
    hasVoidRewind,
    openGate,
    setElevatorProgress,
    setElevatorCabinVisible,
    shatterMatrixPods,
    setCoreOverdrive,
    setCoreArenaMorphPhase,
    setDecorativeCoreVisible,
    setEndingNexusVisible,
    setEndingVisualState,
    updateDynamicElements,
    dispose: () => {
      scene.remove(rootGroup);
      for (const g of disposablesGeo) g.dispose();
      for (const m of disposablesMat) m.dispose();
      disposablesGeo.length = 0;
      disposablesMat.length = 0;
    },
  };
}
