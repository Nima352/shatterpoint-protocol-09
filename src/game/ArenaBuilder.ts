import * as THREE from 'three';
import type { AABB, ShatterTarget, TargetArchetype } from '../types/game';
import type { ProceduralTextureLibrary } from '../engine/ProceduralTextures';

export interface TargetEntity {
  data: ShatterTarget;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  weakpointMesh: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  weakMat: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
}

export interface ArenaBuildResult {
  colliders: AABB[];
  targets: TargetEntity[];
  shootableMeshes: THREE.Object3D[];
  consolePosition: THREE.Vector3;
  consoleScreenMesh: THREE.Mesh;
  consoleScreenCtx: CanvasRenderingContext2D;
  consoleScreenTex: THREE.CanvasTexture;
  volumetricGroup: THREE.Group;
  dustPoints: THREE.Points;
  monolithGroup: THREE.Group;
  monolithCoreLight: THREE.PointLight;
  keyLight: THREE.DirectionalLight;
  updateDynamicElements: (simDt: number, elapsed: number) => void;
  updateConsoleDisplay: (drillActive: boolean, timeLeft: number, score: number, aliveCount: number, totalCount: number) => void;
  respawnAllTargets: () => void;
  dispose: () => void;
}

export function buildMonolithAtrium(
  scene: THREE.Scene,
  textures: ProceduralTextureLibrary,
  isSoftwareGl: boolean
): ArenaBuildResult {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'sector_00_root';
  scene.add(rootGroup);

  const colliders: AABB[] = [];
  const shootableMeshes: THREE.Object3D[] = [];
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

  const addStaticBox = (
    id: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    tag: AABB['tag'],
    castShadow = true,
    receiveShadow = true
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow && !isSoftwareGl;
    mesh.receiveShadow = receiveShadow;
    const surfaceMaterial =
      mat === obsidianFloorMat
        ? 'OBSIDIAN'
        : mat === darkMetalMat || mat === wallRunMat
          ? 'METAL'
          : 'CONCRETE';
    mesh.userData = { surfaceType: tag, surfaceMaterial };
    rootGroup.add(mesh);
    shootableMeshes.push(mesh);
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
    return mesh;
  };

  // --- PROCEDURAL PBR MATERIALS ---
  const concreteWallTex = textures.cloneWithRepeat('concrete', 4, 2.5);
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteWallTex.map,
      bumpMap: concreteWallTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: concreteWallTex.roughnessMap,
      roughness: 0.84,
      metalness: 0.08,
    })
  );

  const concretePillarTex = textures.cloneWithRepeat('concrete', 1.2, 3.2);
  const concretePillarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e9ef,
      map: concretePillarTex.map,
      bumpMap: concretePillarTex.bumpMap,
      bumpScale: 0.045,
      roughnessMap: concretePillarTex.roughnessMap,
      roughness: 0.82,
      metalness: 0.1,
    })
  );

  const concreteCoverTex = textures.cloneWithRepeat('concrete', 1.2, 0.7);
  const coverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4d9e2,
      map: concreteCoverTex.map,
      bumpMap: concreteCoverTex.bumpMap,
      bumpScale: 0.035,
      roughnessMap: concreteCoverTex.roughnessMap,
      roughness: 0.78,
      metalness: 0.14,
    })
  );

  const obsidianTex = textures.cloneWithRepeat('obsidian', 7, 7);
  const obsidianFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: obsidianTex.map,
      bumpMap: obsidianTex.bumpMap,
      bumpScale: 0.015,
      roughnessMap: obsidianTex.roughnessMap,
      roughness: 0.18,
      metalness: 0.34,
      envMapIntensity: 1.45,
    })
  );

  const outerConcreteFloorTex = textures.cloneWithRepeat('concrete', 10, 10);
  const outerFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8c93a0,
      map: outerConcreteFloorTex.map,
      bumpMap: outerConcreteFloorTex.bumpMap,
      bumpScale: 0.025,
      roughnessMap: outerConcreteFloorTex.roughnessMap,
      roughness: 0.72,
      metalness: 0.14,
    })
  );

  const hazardTex = textures.cloneWithRepeat('hazardTrim', 3.5, 1.2);
  const wallRunMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hazardTex.map,
      bumpMap: hazardTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: hazardTex.roughnessMap,
      roughness: 0.62,
      metalness: 0.28,
    })
  );

  const gunmetalTex = textures.getTextureSet('gunmetal');
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gunmetalTex.map,
      bumpMap: gunmetalTex.bumpMap,
      bumpScale: 0.02,
      roughnessMap: gunmetalTex.roughnessMap,
      roughness: 0.32,
      metalness: 0.88,
    })
  );

  const warmStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5e4,
      emissive: new THREE.Color(0xfff0d8),
      emissiveIntensity: 2.1,
      roughness: 0.2,
    })
  );
  const crimsonStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff1e42,
      emissive: new THREE.Color(0xff1e42),
      emissiveIntensity: 2.6,
      roughness: 0.2,
    })
  );
  const cyanStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: new THREE.Color(0x00f0ff),
      emissiveIntensity: 2.4,
      roughness: 0.2,
    })
  );

  const crystalTex = textures.getTextureSet('crystal');

  // --- LIGHTING RIG (Warm skylight key + Cool Hemisphere fill + Strategic Accent PointLights) ---
  const hemiLight = new THREE.HemisphereLight(0x9ab8de, 0x111520, 0.58);
  hemiLight.position.set(0, 22, 0);
  rootGroup.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
  keyLight.position.set(16, 30, 14);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 72;
  const shadowBound = 32;
  keyLight.shadow.camera.left = -shadowBound;
  keyLight.shadow.camera.right = shadowBound;
  keyLight.shadow.camera.top = shadowBound;
  keyLight.shadow.camera.bottom = -shadowBound;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  rootGroup.add(keyLight);

  // Subtle cool rim directional light from opposite skylight bay
  const rimLight = new THREE.DirectionalLight(0x7fb4e8, 0.65);
  rimLight.position.set(-18, 16, -20);
  rootGroup.add(rimLight);

  // Central crimson PRISM Monolith point light
  const monolithCoreLight = new THREE.PointLight(0xff1e42, 34, 24, 1.7);
  monolithCoreLight.position.set(0, 4.6, 0);
  rootGroup.add(monolithCoreLight);

  // Strategic cyan console & north/south architectural accent lights (total <= 4 unshadowed point lights)
  const consoleLight = new THREE.PointLight(0x00f0ff, 14, 15, 1.8);
  consoleLight.position.set(0, 2.5, 14.5);
  rootGroup.add(consoleLight);

  const northLight = new THREE.PointLight(0xdbe8ff, 18, 28, 1.6);
  northLight.position.set(0, 10.5, -18);
  rootGroup.add(northLight);

  // --- FLOOR STRUCTURE (60m x 60m with Wet Polished Obsidian Center & Recessed Monolith Pit) ---
  // Outer concrete floor slabs surrounding the central 9m x 9m pit
  addStaticBox('floor_south', 60, 1.0, 25.5, 0, -0.5, 17.25, outerFloorMat, 'floor', false, true);
  addStaticBox('floor_north', 60, 1.0, 25.5, 0, -0.5, -17.25, outerFloorMat, 'floor', false, true);
  addStaticBox('floor_west', 25.5, 1.0, 9.0, -17.25, -0.5, 0, outerFloorMat, 'floor', false, true);
  addStaticBox('floor_east', 25.5, 1.0, 9.0, 17.25, -0.5, 0, outerFloorMat, 'floor', false, true);

  // Wet polished reflective obsidian central atrium court (raised +0.02 to prevent Z-fighting)
  const obsidianRingPieces: Array<[number, number, number, number]> = [
    [28, 9.5, 0, 9.25],
    [28, 9.5, 0, -9.25],
    [9.5, 9.0, -9.25, 0],
    [9.5, 9.0, 9.25, 0],
  ];
  for (let i = 0; i < obsidianRingPieces.length; i++) {
    const [w, d, x, z] = obsidianRingPieces[i];
    const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.04, d)), obsidianFloorMat);
    slab.position.set(x, 0.01, z);
    slab.receiveShadow = true;
    slab.userData = { surfaceType: 'floor', surfaceMaterial: 'OBSIDIAN' };
    rootGroup.add(slab);
    shootableMeshes.push(slab);
  }

  // Recessed central containment pit (y = -1.6)
  addStaticBox('pit_floor', 9.2, 0.6, 9.2, 0, -1.9, 0, obsidianFloorMat, 'floor', false, true);
  // Pit curbing & crimson recessed glow lips
  const pitCurbs: Array<[number, number, number, number]> = [
    [9.4, 0.35, 0, 4.65],
    [9.4, 0.35, 0, -4.65],
    [0.35, 9.0, -4.65, 0],
    [0.35, 9.0, 4.65, 0],
  ];
  for (let i = 0; i < pitCurbs.length; i++) {
    const [w, d, x, z] = pitCurbs[i];
    addStaticBox(`pit_curb_${i}`, w, 0.24, d, x, 0.12, z, darkMetalMat, 'stairs', true, true);
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.96, 0.06, d * 0.96)), crimsonStripMat);
    strip.position.set(x, -0.35, z);
    rootGroup.add(strip);
  }

  // --- PERIMETER MONUMENTAL BRUTALIST WALLS (60m x 60m x 18m) ---
  addStaticBox('wall_north', 60, 18, 1.5, 0, 9, -30, concreteMat, 'wall', false, true);
  addStaticBox('wall_south', 60, 18, 1.5, 0, 9, 30, concreteMat, 'wall', false, true);
  addStaticBox('wall_west', 1.5, 18, 60, -30, 9, 0, concreteMat, 'wall', false, true);
  addStaticBox('wall_east', 1.5, 18, 60, 30, 9, 0, concreteMat, 'wall', false, true);

  // Monumental Structural Concrete Ribs & Vaulted Skylight Roof Beams
  for (let z = -24; z <= 24; z += 12) {
    // West & East perimeter pilasters
    addStaticBox(`rib_w_${z}`, 2.4, 18, 2.2, -28.4, 9, z, concretePillarMat, 'pillar');
    addStaticBox(`rib_e_${z}`, 2.4, 18, 2.2, 28.4, 9, z, concretePillarMat, 'pillar');

    // Overhead soaring concrete roof trusses framing skylights
    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(60, 2.2, 2.4)), concretePillarMat);
    beam.position.set(0, 17.4, z);
    beam.castShadow = !isSoftwareGl;
    beam.receiveShadow = true;
    rootGroup.add(beam);

    // Warm architectural recessed strip lights along wall ribs
    const lightStripW = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 7.5, 0.22)), warmStripMat);
    lightStripW.position.set(-27.15, 7.6, z);
    rootGroup.add(lightStripW);
    const lightStripE = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 7.5, 0.22)), warmStripMat);
    lightStripE.position.set(27.15, 7.6, z);
    rootGroup.add(lightStripE);
  }

  // Skylight perimeter ceiling baffles (leaving dramatic open luminous central skylight bays)
  const roofLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(19, 1.2, 60)), concreteMat);
  roofLeft.position.set(-20.5, 18.2, 0);
  roofLeft.castShadow = !isSoftwareGl;
  rootGroup.add(roofLeft);

  const roofRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(19, 1.2, 60)), concreteMat);
  roofRight.position.set(20.5, 18.2, 0);
  roofRight.castShadow = !isSoftwareGl;
  rootGroup.add(roofRight);

  // Luminous frosted skylight diffuser panels overhead
  const skylightMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdbe6f6,
      side: THREE.DoubleSide,
    })
  );
  const skylightPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(24, 58)), skylightMat);
  skylightPlane.rotation.x = Math.PI / 2;
  skylightPlane.position.set(0, 18.7, 0);
  rootGroup.add(skylightPlane);

  // 4 Hero Interior Brutalist Columns framing the central obsidian court
  const heroColumnCoords: Array<[number, number]> = [
    [-12.5, -12.5],
    [12.5, -12.5],
    [-12.5, 12.5],
    [12.5, 12.5],
  ];
  for (let i = 0; i < heroColumnCoords.length; i++) {
    const [cx, cz] = heroColumnCoords[i];
    addStaticBox(`col_main_${i}`, 2.4, 17.5, 2.4, cx, 8.75, cz, concretePillarMat, 'pillar');
    // Plinth collar at base
    addStaticBox(`col_base_${i}`, 3.0, 0.65, 3.0, cx, 0.325, cz, darkMetalMat, 'pillar');
    // Vertical cyan architectural accent hairline facing center
    const inwardX = cx > 0 ? cx - 1.24 : cx + 1.24;
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 12.0, 0.16)), cyanStripMat);
    strip.position.set(inwardX, 7.2, cz);
    rootGroup.add(strip);
  }

  // --- TWO ELEVATED MEZZANINE WALKWAYS (West & East, y = 4.2m) + CLIMBABLE STAIRS ---
  // West Mezzanine Deck (x from -29 to -16, z from -18 to 18)
  addStaticBox('mezz_west', 13.0, 0.7, 36.0, -22.5, 3.85, 0, concreteMat, 'floor');
  // East Mezzanine Deck (x from 16 to 29, z from -18 to 18)
  addStaticBox('mezz_east', 13.0, 0.7, 36.0, 22.5, 3.85, 0, concreteMat, 'floor');
  // North Connecting Skybridge (z = -21, y = 4.2m)
  addStaticBox('mezz_north_bridge', 34.0, 0.7, 6.0, 0, 3.85, -21.0, concreteMat, 'floor');

  // Waist-high brutalist parapet rails on mezzanines (with open shooting gaps)
  addStaticBox('rail_w_1', 0.45, 1.05, 10.0, -16.25, 4.72, -10.5, coverMat, 'cover');
  addStaticBox('rail_w_2', 0.45, 1.05, 10.0, -16.25, 4.72, 10.5, coverMat, 'cover');
  addStaticBox('rail_e_1', 0.45, 1.05, 10.0, 16.25, 4.72, -10.5, coverMat, 'cover');
  addStaticBox('rail_e_2', 0.45, 1.05, 10.0, 16.25, 4.72, 10.5, coverMat, 'cover');

  // Climbable Brutalist Stairs (12 steps each, 0.35m rise <= 0.52m step-up height)
  const buildStaircase = (prefix: string, xPos: number, startZ: number, dirZ: number) => {
    const steps = 12;
    const stepRise = 4.2 / steps;
    const stepDepth = 0.68;
    for (let s = 0; s < steps; s++) {
      const h = (s + 1) * stepRise;
      const z = startZ + dirZ * (s * stepDepth + stepDepth * 0.5);
      addStaticBox(
        `${prefix}_step_${s}`,
        4.4,
        h,
        stepDepth + 0.04,
        xPos,
        h * 0.5,
        z,
        concretePillarMat,
        'stairs'
      );
    }
  };
  // South stairs climbing north onto West & East Mezzanines
  buildStaircase('stairs_sw', -21.5, 26.2, -1);
  buildStaircase('stairs_se', 21.5, 26.2, -1);

  // --- DEDICATED WALL-RUN CORRIDORS (Dark-striped architectural panels with crimson guide band) ---
  addStaticBox('wallrun_west_lane', 0.9, 5.4, 18.0, -15.6, 2.8, 0, wallRunMat, 'wallrun');
  addStaticBox('wallrun_east_lane', 0.9, 5.4, 18.0, 15.6, 2.8, 0, wallRunMat, 'wallrun');
  // Upper wall-run billboards along outer west/east flanks for elevated traversal
  addStaticBox('wallrun_upper_w', 0.9, 4.6, 16.0, -28.6, 6.8, 0, wallRunMat, 'wallrun');
  addStaticBox('wallrun_upper_e', 0.9, 4.6, 16.0, 28.6, 6.8, 0, wallRunMat, 'wallrun');

  // --- WAIST-HIGH VAULTABLE TACTICAL COVER BLOCKS ---
  const coverSpecs: Array<[string, number, number, number, number, number, number]> = [
    ['cover_s_left', 4.2, 1.15, 0.85, -7.2, 0.575, 14.5],
    ['cover_s_right', 4.2, 1.15, 0.85, 7.2, 0.575, 14.5],
    ['cover_mid_w', 1.0, 1.15, 4.8, -8.8, 0.575, 0],
    ['cover_mid_e', 1.0, 1.15, 4.8, 8.8, 0.575, 0],
    ['cover_n_left', 4.6, 1.15, 0.85, -6.8, 0.575, -11.5],
    ['cover_n_right', 4.6, 1.15, 0.85, 6.8, 0.575, -11.5],
    ['cover_bridge_c', 4.0, 1.12, 0.7, 0, 4.76, -18.35],
  ];
  for (const [id, w, h, d, x, y, z] of coverSpecs) {
    addStaticBox(id, w, h, d, x, y, z, coverMat, 'cover');
    // Sleek dark metallic cap rail on each cover block
    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.04, 0.08, d + 0.04)), darkMetalMat);
    cap.position.set(x, y + h * 0.5 + 0.04, z);
    rootGroup.add(cap);
  }

  // --- HERO CENTERPIECE: SUSPENDED CRIMSON PRISM CONTAINMENT MONOLITH ---
  const monolithGroup = new THREE.Group();
  monolithGroup.position.set(0, 4.8, 0);

  const monolithCrystalMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xff1e42,
      map: crystalTex.map,
      bumpMap: crystalTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: crystalTex.roughnessMap,
      roughness: 0.14,
      metalness: 0.35,
      emissive: new THREE.Color(0xc40e2d),
      emissiveIntensity: 1.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
  );

  // Core faceted diamond obelisk (composite 7-part centerpiece)
  const coreMain = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.75, 0)), monolithCrystalMat);
  coreMain.scale.set(0.85, 2.2, 0.85);
  monolithGroup.add(coreMain);

  // Outer rotating containment rings
  const ring1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.75, 0.08, 8, 6)), darkMetalMat);
  ring1.rotation.x = Math.PI * 0.35;
  monolithGroup.add(ring1);

  const ring2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.25, 0.06, 8, 8)), darkMetalMat);
  ring2.rotation.y = Math.PI * 0.25;
  ring2.rotation.x = -Math.PI * 0.22;
  monolithGroup.add(ring2);

  // Glowing crimson containment pylons orbiting the monolith
  const satellites: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const sat = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.42, 0)), monolithCrystalMat);
    sat.scale.set(0.55, 1.85, 0.55);
    const a = (i / 4) * Math.PI * 2;
    sat.position.set(Math.cos(a) * 2.5, 0, Math.sin(a) * 2.5);
    monolithGroup.add(sat);
    satellites.push(sat);
  }
  rootGroup.add(monolithGroup);

  // Grounded pit energy emitter beneath monolith
  const emitterBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.1, 2.6, 0.45, 8)), darkMetalMat);
  emitterBase.position.set(0, -1.38, 0);
  rootGroup.add(emitterBase);
  const emitterGlow = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.5, 1.5, 0.1, 8)), crimsonStripMat);
  emitterGlow.position.set(0, -1.12, 0);
  rootGroup.add(emitterGlow);

  // --- INTERACTABLE [E] KINETIC DRILL / RESPAWN CONSOLE ---
  const consolePos = new THREE.Vector3(0, 0, 14.8);
  const consoleGroup = new THREE.Group();
  consoleGroup.position.copy(consolePos);

  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 1.15, 0.9)), darkMetalMat);
  plinth.position.set(0, 0.575, 0);
  consoleGroup.add(plinth);
  colliders.push({
    id: 'drill_console',
    minX: -0.85,
    maxX: 0.85,
    minY: 0,
    maxY: 1.2,
    minZ: 14.3,
    maxZ: 15.3,
    tag: 'console',
  });

  const consoleFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.88, 0.12)), gunmetalTex ? darkMetalMat : coverMat);
  consoleFrame.position.set(0, 1.55, -0.05);
  consoleFrame.rotation.x = -0.26;
  consoleGroup.add(consoleFrame);

  const consoleCanvas = document.createElement('canvas');
  consoleCanvas.width = 512;
  consoleCanvas.height = 256;
  const consoleScreenCtx = consoleCanvas.getContext('2d')!;
  const consoleScreenTex = new THREE.CanvasTexture(consoleCanvas);
  consoleScreenTex.colorSpace = THREE.SRGBColorSpace;
  const consoleScreenMat = trackMat(new THREE.MeshBasicMaterial({ map: consoleScreenTex }));
  const consoleScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.36, 0.76)), consoleScreenMat);
  consoleScreenMesh.position.set(0, 1.55, 0.02);
  consoleScreenMesh.rotation.x = -0.26;
  consoleGroup.add(consoleScreenMesh);

  const consoleTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.64, 0.06, 0.94)), cyanStripMat);
  consoleTrim.position.set(0, 1.16, 0);
  consoleGroup.add(consoleTrim);
  rootGroup.add(consoleGroup);

  const updateConsoleDisplay = (
    drillActive: boolean,
    timeLeft: number,
    score: number,
    aliveCount: number,
    totalCount: number
  ) => {
    const ctx = consoleScreenCtx;
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = drillActive ? '#FF1E42' : '#00F0FF';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 240);

    ctx.fillStyle = drillActive ? '#FF1E42' : '#00F0FF';
    ctx.font = '700 26px "Chakra Petch", sans-serif';
    ctx.fillText(drillActive ? 'KINETIC DRILL // ACTIVE' : 'MONOLITH PROVING CONSOLE', 28, 52);

    ctx.fillStyle = '#E4E6EB';
    ctx.font = '600 44px "JetBrains Mono", monospace';
    ctx.fillText(
      drillActive ? `${timeLeft.toFixed(1)}S  |  ${score}` : `TARGETS ${aliveCount}/${totalCount}`,
      28,
      128
    );

    ctx.fillStyle = 'rgba(228, 230, 235, 0.72)';
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.fillText(
      drillActive ? '[E] RESTART WAVE & TIMER' : '[E] LAUNCH 60S KINETIC DRILL / RESPAWN',
      28,
      204
    );
    consoleScreenTex.needsUpdate = true;
  };

  // --- VOLUMETRIC SKYLIGHT SHAFTS & DRIFTING ATMOSPHERIC DUST MOTES ---
  const volumetricGroup = new THREE.Group();
  const shaftMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdce9ff,
      transparent: true,
      opacity: 0.048,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const shaftCoords: Array<[number, number]> = [
    [-4.5, -14],
    [4.5, -6],
    [-4.5, 4],
    [4.5, 11],
  ];
  for (const [sx, sz] of shaftCoords) {
    const cone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.1, 5.4, 24, 12, 1, true)), shaftMat);
    cone.position.set(sx, 11.4, sz);
    cone.rotation.z = -0.22;
    cone.rotation.x = -0.14;
    volumetricGroup.add(cone);
  }
  rootGroup.add(volumetricGroup);

  // Floating dust motes in the skylight volume
  const dustCount = 220;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 44;
    dustPositions[i * 3 + 1] = 0.8 + Math.random() * 14.5;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xd8e5f8,
      map: textures.getDustSpriteTexture(),
      size: 0.22,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  rootGroup.add(dustPoints);

  // --- INTERACTIVE CRYSTALLINE TACTICAL CONSTRUCTS (20 TARGETS ACROSS ALL LANES) ---
  const targets: TargetEntity[] = [];
  const contactShadowGeo = trackGeo(new THREE.CircleGeometry(0.92, 16));
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.getContactShadowTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );

  interface TargetSpawnDef {
    id: string;
    archetype: TargetArchetype;
    x: number;
    y: number;
    z: number;
    patrolAxis?: 'x' | 'z';
    patrolRange?: number;
    patrolSpeed?: number;
  }

  const spawnDefs: TargetSpawnDef[] = [
    // Immediate sightline targets framing the central monolith
    { id: 't_front_l', archetype: 'sentinel', x: -5.8, y: 0.02, z: 7.4 },
    { id: 't_front_r', archetype: 'sentinel', x: 5.8, y: 0.02, z: 7.4 },
    { id: 't_pillar_l', archetype: 'pillar', x: -9.8, y: 0.02, z: 9.2 },
    { id: 't_pillar_r', archetype: 'pillar', x: 9.8, y: 0.02, z: 9.2 },
    // Mid-court flanking constructs
    { id: 't_mid_w1', archetype: 'sentinel', x: -11.2, y: 0.02, z: 2.2 },
    { id: 't_mid_e1', archetype: 'sentinel', x: 11.2, y: 0.02, z: 2.2 },
    { id: 't_mid_w2', archetype: 'pillar', x: -10.4, y: 0.02, z: -5.8 },
    { id: 't_mid_e2', archetype: 'pillar', x: 10.4, y: 0.02, z: -5.8 },
    // North arena constructs behind cover
    { id: 't_north_l', archetype: 'sentinel', x: -6.4, y: 0.02, z: -14.2 },
    { id: 't_north_r', archetype: 'sentinel', x: 6.4, y: 0.02, z: -14.2 },
    { id: 't_north_c', archetype: 'pillar', x: 0, y: 0.02, z: -15.4 },
    // Patrolling aerial rail runners
    { id: 't_rail_n', archetype: 'rail_runner', x: 0, y: 2.6, z: -9.8, patrolAxis: 'x', patrolRange: 7.2, patrolSpeed: 1.55 },
    { id: 't_rail_s', archetype: 'rail_runner', x: 0, y: 2.8, z: 9.8, patrolAxis: 'x', patrolRange: 5.8, patrolSpeed: 1.35 },
    { id: 't_rail_w', archetype: 'rail_runner', x: -13.2, y: 2.9, z: -1.5, patrolAxis: 'z', patrolRange: 6.5, patrolSpeed: 1.65 },
    { id: 't_rail_e', archetype: 'rail_runner', x: 13.2, y: 2.9, z: 1.5, patrolAxis: 'z', patrolRange: 6.5, patrolSpeed: 1.65 },
    // Elevated West & East Mezzanine & North Skybridge constructs
    { id: 't_mezz_w1', archetype: 'sentinel', x: -19.2, y: 4.22, z: -6.5 },
    { id: 't_mezz_w2', archetype: 'pillar', x: -19.2, y: 4.22, z: 6.5 },
    { id: 't_mezz_e1', archetype: 'sentinel', x: 19.2, y: 4.22, z: -6.5 },
    { id: 't_mezz_e2', archetype: 'pillar', x: 19.2, y: 4.22, z: 6.5 },
    { id: 't_bridge_top', archetype: 'sentinel', x: 0, y: 4.22, z: -20.8 },
  ];

  const basePedestalGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.68, 0.22, 6));
  const sentinelTorsoGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.5, 1.48, 6));
  const sentinelHeadGeo = trackGeo(new THREE.OctahedronGeometry(0.32, 0));
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.44, 2.35, 5));
  const pillarCapGeo = trackGeo(new THREE.OctahedronGeometry(0.34, 0));
  const runnerWingGeo = trackGeo(new THREE.OctahedronGeometry(0.46, 0));
  const runnerCoreGeo = trackGeo(new THREE.OctahedronGeometry(0.26, 0));

  for (let i = 0; i < spawnDefs.length; i++) {
    const def = spawnDefs[i];
    const group = new THREE.Group();
    group.position.set(def.x, def.y, def.z);

    const isSentinel = def.archetype === 'sentinel';
    const isPillar = def.archetype === 'pillar';

    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isPillar ? 0x99d6ff : isSentinel ? 0x2a3140 : 0x1f2838,
        map: crystalTex.map,
        bumpMap: crystalTex.bumpMap,
        bumpScale: 0.04,
        roughnessMap: crystalTex.roughnessMap,
        roughness: isPillar ? 0.16 : 0.28,
        metalness: isPillar ? 0.4 : 0.65,
        emissive: new THREE.Color(isPillar ? 0x006688 : 0x1c2538),
        emissiveIntensity: isPillar ? 0.65 : 0.35,
      })
    );

    const weakMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff1e42,
        map: crystalTex.map,
        roughness: 0.12,
        metalness: 0.25,
        emissive: new THREE.Color(0xff1e42),
        emissiveIntensity: 1.9,
      })
    );

    let bodyMesh: THREE.Mesh;
    let weakpointMesh: THREE.Mesh;

    if (isSentinel) {
      // Composite 5-part Armored Crystal Sentinel
      const ped = new THREE.Mesh(basePedestalGeo, darkMetalMat);
      ped.position.set(0, 0.11, 0);
      group.add(ped);

      bodyMesh = new THREE.Mesh(sentinelTorsoGeo, bodyMat);
      bodyMesh.position.set(0, 0.96, 0);
      bodyMesh.castShadow = !isSoftwareGl;
      group.add(bodyMesh);

      // Shoulder armor plates
      const pauldronL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.42, 0.46)), darkMetalMat);
      pauldronL.position.set(-0.46, 1.38, 0);
      pauldronL.rotation.z = 0.2;
      const pauldronR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.42, 0.46)), darkMetalMat);
      pauldronR.position.set(0.46, 1.38, 0);
      pauldronR.rotation.z = -0.2;
      group.add(pauldronL, pauldronR);

      // Glowing crimson crystal weakpoint head
      weakpointMesh = new THREE.Mesh(sentinelHeadGeo, weakMat);
      weakpointMesh.position.set(0, 2.02, 0);
      weakpointMesh.scale.set(0.95, 1.25, 0.95);
      group.add(weakpointMesh);
    } else if (isPillar) {
      // Tall fragile resonance prism obelisk
      const ped = new THREE.Mesh(basePedestalGeo, darkMetalMat);
      ped.position.set(0, 0.11, 0);
      group.add(ped);

      bodyMesh = new THREE.Mesh(pillarGeo, bodyMat);
      bodyMesh.position.set(0, 1.38, 0);
      bodyMesh.castShadow = !isSoftwareGl;
      group.add(bodyMesh);

      weakpointMesh = new THREE.Mesh(pillarCapGeo, weakMat);
      weakpointMesh.position.set(0, 2.78, 0);
      weakpointMesh.scale.set(0.85, 1.4, 0.85);
      group.add(weakpointMesh);
    } else {
      // Hovering patrolling crystal drone
      bodyMesh = new THREE.Mesh(runnerWingGeo, bodyMat);
      bodyMesh.scale.set(1.65, 0.55, 0.72);
      bodyMesh.castShadow = !isSoftwareGl;
      group.add(bodyMesh);

      const stabilizer = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.58, 0.04, 6, 6)), darkMetalMat);
      stabilizer.rotation.x = Math.PI / 2;
      group.add(stabilizer);

      weakpointMesh = new THREE.Mesh(runnerCoreGeo, weakMat);
      weakpointMesh.position.set(0, 0.36, 0);
      group.add(weakpointMesh);
    }

    // Contact shadow disc grounded under standing targets
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, def.archetype === 'rail_runner' ? -def.y + 0.03 : 0.025, 0);
    group.add(contactShadow);

    bodyMesh.userData = { targetId: def.id, isWeakpoint: false };
    weakpointMesh.userData = { targetId: def.id, isWeakpoint: true };
    shootableMeshes.push(bodyMesh, weakpointMesh);
    rootGroup.add(group);

    const maxHp = isSentinel ? 110 : isPillar ? 70 : 85;
    targets.push({
      data: {
        id: def.id,
        archetype: def.archetype,
        position: { x: def.x, y: def.y, z: def.z },
        hp: maxHp,
        maxHp,
        alive: true,
        crackedRatio: 0,
        cryoTimer: 0,
        shardCount: isPillar ? 65 : isSentinel ? 52 : 44,
        scoreValue: isSentinel ? 250 : def.archetype === 'rail_runner' ? 300 : 180,
        hitFlashTimer: 0,
        patrolOrigin: { x: def.x, y: def.y, z: def.z },
        patrolAxis: def.patrolAxis,
        patrolRange: def.patrolRange,
        patrolSpeed: def.patrolSpeed,
        patrolPhase: i * 1.17,
      },
      group,
      bodyMesh,
      weakpointMesh,
      bodyMat,
      weakMat,
      contactShadow,
    });
  }

  updateConsoleDisplay(false, 60, 0, targets.length, targets.length);

  const respawnAllTargets = () => {
    for (const t of targets) {
      t.data.hp = t.data.maxHp;
      t.data.alive = true;
      t.data.crackedRatio = 0;
      t.data.cryoTimer = 0;
      t.data.hitFlashTimer = 0;
      t.group.visible = true;
      t.bodyMat.color.setHex(
        t.data.archetype === 'pillar' ? 0x99d6ff : t.data.archetype === 'sentinel' ? 0x2a3140 : 0x1f2838
      );
      t.bodyMat.emissive.setHex(t.data.archetype === 'pillar' ? 0x006688 : 0x1c2538);
      t.bodyMat.emissiveIntensity = t.data.archetype === 'pillar' ? 0.65 : 0.35;
      t.weakMat.emissive.setHex(0xff1e42);
      t.weakMat.emissiveIntensity = 1.9;
    }
  };

  let dynamicTime = 0;
  const updateDynamicElements = (simDt: number, elapsed: number) => {
    dynamicTime += simDt;

    // Central Prism Monolith rotation & levitation
    monolithGroup.position.y = 4.8 + Math.sin(dynamicTime * 1.35) * 0.32;
    coreMain.rotation.y = dynamicTime * 0.42;
    ring1.rotation.z = dynamicTime * 0.65;
    ring1.rotation.y = dynamicTime * 0.28;
    ring2.rotation.x = -Math.PI * 0.22 + dynamicTime * 0.45;
    ring2.rotation.z = -dynamicTime * 0.52;
    monolithCoreLight.intensity = 30 + Math.sin(elapsed * 3.1) * 6;

    for (let i = 0; i < satellites.length; i++) {
      const a = dynamicTime * 0.72 + (i / satellites.length) * Math.PI * 2;
      satellites[i].position.set(
        Math.cos(a) * 2.55,
        Math.sin(dynamicTime * 2.0 + i) * 0.45,
        Math.sin(a) * 2.55
      );
      satellites[i].rotation.y = -a * 1.6;
    }

    // Drift dust motes gently downward and laterally
    const posAttr = dustGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dustCount; i++) {
      let y = posAttr.getY(i) - simDt * 0.14;
      let x = posAttr.getX(i) + Math.sin(dynamicTime * 0.4 + i) * simDt * 0.08;
      if (y < 0.6) y = 15.2;
      if (x > 22) x = -22;
      if (x < -22) x = 22;
      posAttr.setXY(i, x, y);
    }
    posAttr.needsUpdate = true;

    // Update patrolling rail runners, Cryo-Brittle state & hit flash decay
    for (const t of targets) {
      if (!t.data.alive) continue;
      const isFrozen = t.data.cryoTimer > 0;
      if (isFrozen) {
        t.data.cryoTimer = Math.max(0, t.data.cryoTimer - simDt);
        if (t.data.cryoTimer === 0) {
          t.bodyMat.color.setHex(
            t.data.archetype === 'pillar' ? 0x99d6ff : t.data.archetype === 'sentinel' ? 0x2a3140 : 0x1f2838
          );
          t.bodyMat.emissive.setHex(t.data.archetype === 'pillar' ? 0x006688 : 0x1c2538);
          t.bodyMat.emissiveIntensity = t.data.archetype === 'pillar' ? 0.65 : 0.35;
        }
      }

      const speedMult = isFrozen ? 0.2 : 1.0;
      t.weakpointMesh.rotation.y += simDt * 1.6 * speedMult;

      if (t.data.archetype === 'rail_runner' && t.data.patrolOrigin && t.data.patrolRange) {
        t.data.patrolPhase = (t.data.patrolPhase ?? 0) + simDt * (t.data.patrolSpeed ?? 1.5) * speedMult;
        const offset = Math.sin(t.data.patrolPhase) * t.data.patrolRange;
        const nx = t.data.patrolOrigin.x + (t.data.patrolAxis === 'x' ? offset : 0);
        const nz = t.data.patrolOrigin.z + (t.data.patrolAxis === 'z' ? offset : 0);
        const ny = t.data.patrolOrigin.y + Math.sin(t.data.patrolPhase * 1.8) * 0.22;
        t.group.position.set(nx, ny, nz);
        t.data.position.x = nx;
        t.data.position.y = ny;
        t.data.position.z = nz;
        t.contactShadow.position.y = -ny + 0.03;
      }

      if (t.data.hitFlashTimer > 0) {
        t.data.hitFlashTimer = Math.max(0, t.data.hitFlashTimer - simDt * 2.2);
        const flash = t.data.hitFlashTimer > 0 ? 1 : 0;
        const crackGlow = t.data.crackedRatio * 2.2;
        t.bodyMat.emissive.setHex(flash > 0 ? 0xffffff : isFrozen ? 0x4ae8ff : 0xff1e42);
        t.bodyMat.emissiveIntensity = flash > 0 ? 2.8 : (isFrozen ? 1.55 : 0.35) + crackGlow;
      } else if (isFrozen) {
        t.bodyMat.color.setHex(0x88f4ff);
        t.bodyMat.emissive.setHex(0x28c8ff);
        t.bodyMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 8) * 0.2;
      }
    }
  };

  return {
    colliders,
    targets,
    shootableMeshes,
    consolePosition: consolePos,
    consoleScreenMesh,
    consoleScreenCtx,
    consoleScreenTex,
    volumetricGroup,
    dustPoints,
    monolithGroup,
    monolithCoreLight,
    keyLight,
    updateDynamicElements,
    updateConsoleDisplay,
    respawnAllTargets,
    dispose: () => {
      scene.remove(rootGroup);
      consoleScreenTex.dispose();
      for (const g of disposablesGeo) g.dispose();
      for (const m of disposablesMat) m.dispose();
    },
  };
}
