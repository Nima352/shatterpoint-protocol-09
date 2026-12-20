import * as THREE from 'three';
import type { WeaponId } from '../types/game';
import type { PlayerProfile } from '../types/progression';
import type { ProceduralTextureLibrary } from '../engine/ProceduralTextures';
import { buildAllWeaponRigs, type WeaponBuilderContext } from './WeaponMeshBuilder';
import { WEAPON_ORDER } from './rules';

export interface DioramaMood {
  sectorIndex: number; // 1..6
  code: string;
  label: string;
  bgHex: number;
  fogHex: number;
  accentHex: number;
  secondaryHex: number;
  keyLightHex: number;
  showGoldenRings: boolean;
}

export const DIORAMA_MOODS: DioramaMood[] = [
  {
    sectorIndex: 1,
    code: 'SECTOR 01',
    label: 'THE BREACH ATRIUM',
    bgHex: 0x07080c,
    fogHex: 0x080a10,
    accentHex: 0xff1e42,
    secondaryHex: 0x00f0ff,
    keyLightHex: 0xeaf2ff,
    showGoldenRings: false,
  },
  {
    sectorIndex: 2,
    code: 'SECTOR 02',
    label: 'BALLISTICS FOUNDRY',
    bgHex: 0x0b0807,
    fogHex: 0x100b08,
    accentHex: 0xff8a1e,
    secondaryHex: 0xffb800,
    keyLightHex: 0xffe4c4,
    showGoldenRings: false,
  },
  {
    sectorIndex: 3,
    code: 'SECTOR 03',
    label: 'THE PRISM ARCHIVE',
    bgHex: 0x060a10,
    fogHex: 0x070d16,
    accentHex: 0x00f0ff,
    secondaryHex: 0x8ef8ff,
    keyLightHex: 0xdff8ff,
    showGoldenRings: false,
  },
  {
    sectorIndex: 4,
    code: 'SECTOR 04',
    label: 'CRYO-CONDUIT',
    bgHex: 0x060c12,
    fogHex: 0x08131d,
    accentHex: 0x38d8ff,
    secondaryHex: 0xbef5ff,
    keyLightHex: 0xd4f0ff,
    showGoldenRings: false,
  },
  {
    sectorIndex: 5,
    code: 'SECTOR 05',
    label: 'THE FRACTURED SPIRE',
    bgHex: 0x09070f,
    fogHex: 0x0e0918,
    accentHex: 0xff2868,
    secondaryHex: 0x00f0ff,
    keyLightHex: 0xeee0ff,
    showGoldenRings: false,
  },
  {
    sectorIndex: 6,
    code: 'SECTOR 06',
    label: 'CORE ZERO SANCTUM',
    bgHex: 0x080706,
    fogHex: 0x0d0b08,
    accentHex: 0xffb800,
    secondaryHex: 0xfff0b8,
    keyLightHex: 0xfff3d4,
    showGoldenRings: true,
  },
];

// Pre-allocated zero-GC scratch objects
const _dummy = new THREE.Object3D();
const _targetLook = new THREE.Vector3();

interface FloatingShardData {
  baseX: number;
  baseY: number;
  baseZ: number;
  radius: number;
  phase: number;
  speed: number;
  rotSpeedX: number;
  rotSpeedY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export class MenuDiorama {
  public readonly scene: THREE.Scene;
  private root: THREE.Group;
  private weaponBuilder: WeaponBuilderContext;
  private weaponAnchor: THREE.Group;
  private activeWeaponId: WeaponId = 'vx47_carbine';

  // Pedestal & Architecture
  private accentStripMats: THREE.MeshStandardMaterial[] = [];
  private hologramBeamMat: THREE.MeshBasicMaterial;
  private shaftMats: THREE.MeshBasicMaterial[] = [];
  private goldenRingsGroup: THREE.Group;
  private goldenRings: THREE.Mesh[] = [];

  // Lighting
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.SpotLight;
  private pedestalLight: THREE.PointLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  // Floating Instanced Shards (zero GC)
  private shardInstanced: THREE.InstancedMesh;
  private shardData: FloatingShardData[] = [];
  private shardMat: THREE.MeshStandardMaterial;

  // Mood & Mouse Parallax
  private moodIndex = 0;
  private mouseNormX = 0;
  private mouseNormY = 0;
  private smoothMouseX = 0;
  private smoothMouseY = 0;
  private elapsed = 0;

  // 0.45s Launch Camera Surge
  private launchSurgeActive = false;
  private launchSurgeTimer = 0;
  private readonly launchSurgeDuration = 0.45;
  private onLaunchComplete: (() => void) | null = null;

  private geometriesToDispose: THREE.BufferGeometry[] = [];
  private materialsToDispose: THREE.Material[] = [];

  constructor(textures: ProceduralTextureLibrary, envTexture: THREE.Texture | null) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(DIORAMA_MOODS[0].bgHex);
    this.fog = new THREE.FogExp2(DIORAMA_MOODS[0].fogHex, 0.042);
    this.scene.fog = this.fog;
    if (envTexture) {
      this.scene.environment = envTexture;
    }

    this.root = new THREE.Group();
    this.scene.add(this.root);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometriesToDispose.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materialsToDispose.push(m);
      return m;
    };

    // 1. Studio 3-Point Brutalist Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0xd8e6ff, 0x0b0e14, 0.72);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xeaf2ff, 1.85);
    this.keyLight.position.set(5.5, 9.5, 6.2);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.SpotLight(0xff1e42, 3.6, 22, Math.PI * 0.3, 0.5, 1.2);
    this.rimLight.position.set(-4.5, 6.0, -5.5);
    this.rimLight.target.position.set(1.35, 1.45, 0);
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    this.pedestalLight = new THREE.PointLight(0x00f0ff, 2.2, 8.5, 1.5);
    this.pedestalLight.position.set(1.35, 2.15, 0.6);
    this.scene.add(this.pedestalLight);

    // 2. Polished Obsidian Chamber Floor & Monolithic Backdrop Slabs
    const obsidianTex = textures.getTextureSet('obsidian');
    const concreteTex = textures.getTextureSet('concrete');
    const gunmetalTex = textures.getTextureSet('gunmetal');

    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: obsidianTex.map,
        bumpMap: obsidianTex.bumpMap,
        bumpScale: 0.015,
        roughnessMap: obsidianTex.roughnessMap,
        roughness: 0.16,
        metalness: 0.42,
      })
    );
    const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(42, 42)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    this.root.add(floor);

    const concreteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: concreteTex.map,
        bumpMap: concreteTex.bumpMap,
        bumpScale: 0.025,
        roughnessMap: concreteTex.roughnessMap,
        roughness: 0.78,
        metalness: 0.08,
      })
    );

    const gunmetalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: gunmetalTex.map,
        bumpMap: gunmetalTex.bumpMap,
        bumpScale: 0.014,
        roughnessMap: gunmetalTex.roughnessMap,
        roughness: 0.28,
        metalness: 0.88,
      })
    );

    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff1e42,
        emissive: 0xff1e42,
        emissiveIntensity: 2.2,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    this.accentStripMats.push(accentMat);

    // Brutalist monolithic colonnade slabs framing the right-center focal depth
    const columnGeo = trackGeo(new THREE.BoxGeometry(1.4, 14, 1.4));
    const colPositions: Array<[number, number]> = [
      [-6.5, -9.5],
      [-2.2, -11.0],
      [2.8, -11.5],
      [7.2, -9.2],
      [8.8, -3.5],
      [-7.8, -2.8],
    ];
    for (const [cx, cz] of colPositions) {
      const col = new THREE.Mesh(columnGeo, concreteMat);
      col.position.set(cx, 7, cz);
      this.root.add(col);
    }

    // Back monolithic altar wall with razor-thin glowing accent seam
    const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(24, 15, 1.2)), concreteMat);
    backWall.position.set(1.2, 7.5, -13.5);
    this.root.add(backWall);

    const wallSeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 0.06, 0.08)), accentMat);
    wallSeam.position.set(1.2, 2.8, -12.85);
    this.root.add(wallSeam);

    const vertSeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 11, 0.08)), accentMat);
    vertSeam.position.set(1.35, 5.5, -12.85);
    this.root.add(vertSeam);

    // 3. Multi-Part Illuminated Brutalist Weapon Showcase Pedestal (positioned right-of-center at x=1.35)
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(1.35, 0, 0);
    this.root.add(pedestalGroup);

    const basePlinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.55, 1.82, 0.26, 8)), concreteMat);
    basePlinth.position.y = 0.13;
    pedestalGroup.add(basePlinth);

    const midTier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.08, 1.28, 0.56, 8)), gunmetalMat);
    midTier.position.y = 0.54;
    pedestalGroup.add(midTier);

    const topCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.02, 0.12, 8)), gunmetalMat);
    topCollar.position.y = 0.88;
    pedestalGroup.add(topCollar);

    const glowRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.98, 0.024, 8, 32)), accentMat);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.94;
    pedestalGroup.add(glowRing);

    const outerFloorRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.92, 0.016, 8, 48)), accentMat);
    outerFloorRing.rotation.x = Math.PI / 2;
    outerFloorRing.position.y = 0.025;
    pedestalGroup.add(outerFloorRing);

    // Vertical holographic containment beam rising from pedestal
    this.hologramBeamMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const beamMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.86, 0.92, 2.2, 24, 1, true)),
      this.hologramBeamMat
    );
    beamMesh.position.y = 2.02;
    pedestalGroup.add(beamMesh);

    // 4. Live Forged Weapon Showcase Mount (exact PBR + attachment builder from WeaponMeshBuilder!)
    this.weaponBuilder = buildAllWeaponRigs(textures);
    this.weaponAnchor = new THREE.Group();
    this.weaponAnchor.position.set(1.35, 1.52, 0);
    this.root.add(this.weaponAnchor);

    for (const wid of WEAPON_ORDER) {
      const rig = this.weaponBuilder.rigs[wid];
      rig.root.position.set(0, 0, 0);
      rig.root.rotation.set(0, 0, 0);
      rig.root.scale.setScalar(2.35);
      rig.muzzleFlashMesh.visible = false;
      rig.root.visible = wid === this.activeWeaponId;
      this.weaponAnchor.add(rig.root);
    }

    // 5. Sector 06 Concentric Rotating Golden Architect Rings (shown when S6 mood is active)
    this.goldenRingsGroup = new THREE.Group();
    this.goldenRingsGroup.position.set(1.35, 2.2, -5.8);
    this.goldenRingsGroup.visible = false;
    this.root.add(this.goldenRingsGroup);

    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd066,
        emissive: 0xffa800,
        emissiveIntensity: 0.95,
        roughness: 0.22,
        metalness: 0.94,
      })
    );
    const radii = [2.4, 3.25, 4.15];
    for (let i = 0; i < radii.length; i++) {
      const ring = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(radii[i], 0.07 - i * 0.01, 10, 56)),
        goldMat
      );
      this.goldenRings.push(ring);
      this.goldenRingsGroup.add(ring);
    }

    // 6. Volumetric Overhead Brutalist Light Shafts
    const shaftGeo = trackGeo(new THREE.ConeGeometry(2.6, 13.5, 16, 1, true));
    const shaftCoords: Array<[number, number, number]> = [
      [1.35, 6.2, -0.3],
      [-1.8, 6.6, -6.4],
      [4.9, 6.4, -6.2],
    ];
    for (const [sx, sy, sz] of shaftCoords) {
      const sMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x00f0ff,
          transparent: true,
          opacity: 0.045,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      this.shaftMats.push(sMat);
      const mesh = new THREE.Mesh(shaftGeo, sMat);
      mesh.position.set(sx, sy, sz);
      mesh.rotation.z = sx > 0 ? -0.14 : 0.12;
      this.root.add(mesh);
    }

    // 7. InstancedMesh Floating Fractured Obsidian & Prism Shards (56 instances, zero GC)
    const shardCount = 56;
    const shardGeo = trackGeo(new THREE.OctahedronGeometry(0.16, 0));
    this.shardMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x161a24,
        emissive: 0xff1e42,
        emissiveIntensity: 0.55,
        roughness: 0.22,
        metalness: 0.78,
      })
    );
    this.shardInstanced = new THREE.InstancedMesh(shardGeo, this.shardMat, shardCount);
    this.shardInstanced.frustumCulled = false;

    for (let i = 0; i < shardCount; i++) {
      const angle = (i / shardCount) * Math.PI * 2 + (i % 5) * 0.37;
      const dist = 2.4 + (i % 9) * 0.85;
      const baseY = 0.65 + (i % 7) * 0.68;
      this.shardData.push({
        baseX: 1.35 + Math.cos(angle) * dist,
        baseY,
        baseZ: -1.8 + Math.sin(angle) * dist * 0.85,
        radius: 0.22 + (i % 4) * 0.12,
        phase: i * 0.73,
        speed: 0.35 + (i % 5) * 0.12,
        rotSpeedX: 0.35 + (i % 3) * 0.25,
        rotSpeedY: 0.45 + (i % 4) * 0.2,
        scaleX: 0.55 + (i % 4) * 0.22,
        scaleY: 1.15 + (i % 5) * 0.36,
        scaleZ: 0.55 + (i % 3) * 0.22,
      });
    }
    this.root.add(this.shardInstanced);

    this.applyMood(0);
  }

  public syncWeaponFromProfile(profile: PlayerProfile, preferredWeapon?: WeaponId): void {
    // Pick the player's currently equipped or highest-level unlocked weapon to showcase on the pedestal
    let bestId: WeaponId = preferredWeapon && profile.weapons[preferredWeapon]?.unlocked
      ? preferredWeapon
      : 'vx47_carbine';

    if (!preferredWeapon) {
      let bestLevel = -1;
      for (const wid of WEAPON_ORDER) {
        const w = profile.weapons[wid];
        if (w.unlocked && w.level > bestLevel) {
          bestLevel = w.level;
          bestId = wid;
        }
      }
    }

    this.activeWeaponId = bestId;
    for (const wid of WEAPON_ORDER) {
      const rig = this.weaponBuilder.rigs[wid];
      const wState = profile.weapons[wid];
      rig.applyLoadoutVisuals(wState.equipped);
      rig.root.visible = wid === bestId;
    }
  }

  public setMoodForUnlockedSectors(unlockedSectors: number[], sandboxOverride: boolean): void {
    const highest = sandboxOverride
      ? 6
      : Math.max(1, ...unlockedSectors.filter((s) => s >= 1 && s <= 6));
    this.applyMood(Math.max(0, Math.min(DIORAMA_MOODS.length - 1, highest - 1)));
  }

  public cycleMood(): DioramaMood {
    const nextIdx = (this.moodIndex + 1) % DIORAMA_MOODS.length;
    this.applyMood(nextIdx);
    return DIORAMA_MOODS[nextIdx];
  }

  public getCurrentMood(): DioramaMood {
    return DIORAMA_MOODS[this.moodIndex];
  }

  public applyMood(index: number): void {
    this.moodIndex = Math.max(0, Math.min(DIORAMA_MOODS.length - 1, index));
    const m = DIORAMA_MOODS[this.moodIndex];
    (this.scene.background as THREE.Color).setHex(m.bgHex);
    this.fog.color.setHex(m.fogHex);
    this.keyLight.color.setHex(m.keyLightHex);
    this.rimLight.color.setHex(m.accentHex);
    this.pedestalLight.color.setHex(m.secondaryHex);
    this.hologramBeamMat.color.setHex(m.secondaryHex);
    this.shardMat.emissive.setHex(m.accentHex);

    for (const mat of this.accentStripMats) {
      mat.color.setHex(m.accentHex);
      mat.emissive.setHex(m.accentHex);
    }
    for (let i = 0; i < this.shaftMats.length; i++) {
      this.shaftMats[i].color.setHex(i === 0 ? m.secondaryHex : m.accentHex);
    }
    this.goldenRingsGroup.visible = m.showGoldenRings;
  }

  public setPointerNormalized(nx: number, ny: number): void {
    this.mouseNormX = THREE.MathUtils.clamp(nx, -1, 1);
    this.mouseNormY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  public triggerLaunchSurge(onComplete: () => void): void {
    this.launchSurgeActive = true;
    this.launchSurgeTimer = 0;
    this.onLaunchComplete = onComplete;
  }

  public isLaunchSurgeActive(): boolean {
    return this.launchSurgeActive;
  }

  public getLaunchSurgeProgress(): number {
    return this.launchSurgeActive
      ? Math.min(1, this.launchSurgeTimer / this.launchSurgeDuration)
      : 0;
  }

  public cancelLaunchSurge(): void {
    this.launchSurgeActive = false;
    this.launchSurgeTimer = 0;
    this.onLaunchComplete = null;
  }

  public update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.elapsed += dt;

    // Smooth exponential damping for mouse-parallax camera
    this.smoothMouseX = THREE.MathUtils.damp(this.smoothMouseX, this.mouseNormX, 4.5, dt);
    this.smoothMouseY = THREE.MathUtils.damp(this.smoothMouseY, this.mouseNormY, 4.5, dt);

    // Weapon showcase hover & slow turntable rotation
    this.weaponAnchor.position.y = 1.54 + Math.sin(this.elapsed * 1.45) * 0.065;
    this.weaponAnchor.rotation.y = this.elapsed * 0.42 + this.smoothMouseX * 0.22;
    this.weaponAnchor.rotation.z = Math.sin(this.elapsed * 0.9) * 0.045;
    this.weaponAnchor.rotation.x = 0.06 - this.smoothMouseY * 0.08;

    // Rotate concentric Sector 06 golden Architect rings when visible
    if (this.goldenRingsGroup.visible) {
      this.goldenRings[0].rotation.set(this.elapsed * 0.45, this.elapsed * 0.25, 0);
      this.goldenRings[1].rotation.set(-this.elapsed * 0.3, this.elapsed * 0.5, this.elapsed * 0.15);
      this.goldenRings[2].rotation.set(this.elapsed * 0.2, -this.elapsed * 0.35, this.elapsed * 0.4);
    }

    // Update InstancedMesh floating fractured prism shards (zero per-frame allocations)
    for (let i = 0; i < this.shardData.length; i++) {
      const s = this.shardData[i];
      const t = this.elapsed * s.speed + s.phase;
      _dummy.position.set(
        s.baseX + Math.sin(t) * s.radius,
        s.baseY + Math.cos(t * 1.15) * s.radius,
        s.baseZ + Math.sin(t * 0.7) * s.radius
      );
      _dummy.rotation.set(this.elapsed * s.rotSpeedX + s.phase, this.elapsed * s.rotSpeedY, s.phase);
      _dummy.scale.set(s.scaleX, s.scaleY, s.scaleZ);
      _dummy.updateMatrix();
      this.shardInstanced.setMatrixAt(i, _dummy.matrix);
    }
    this.shardInstanced.instanceMatrix.needsUpdate = true;

    // Camera framing: offset left so the weapon pedestal sits cleanly in the right 55% focal window
    let surgeEase = 0;
    if (this.launchSurgeActive) {
      this.launchSurgeTimer += dt;
      const p = Math.min(1, this.launchSurgeTimer / this.launchSurgeDuration);
      surgeEase = p * p * (3 - 2 * p);
      if (p >= 1) {
        const cb = this.onLaunchComplete;
        this.launchSurgeActive = false;
        this.launchSurgeTimer = 0;
        this.onLaunchComplete = null;
        if (cb) cb();
      }
    }

    const baseX = -0.35 + this.smoothMouseX * 0.55 + Math.sin(this.elapsed * 0.28) * 0.14;
    const baseY = 1.98 - this.smoothMouseY * 0.28 + Math.cos(this.elapsed * 0.35) * 0.06;
    const baseZ = 4.35 - surgeEase * 3.15;

    camera.position.set(baseX, baseY - surgeEase * 0.25, baseZ);
    _targetLook.set(0.55 + this.smoothMouseX * 0.16, 1.52 - this.smoothMouseY * 0.1, -0.4 - surgeEase * 4.0);
    camera.lookAt(_targetLook);

    const targetFov = 52 + surgeEase * 24;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.weaponBuilder.dispose();
    for (const g of this.geometriesToDispose) g.dispose();
    for (const m of this.materialsToDispose) m.dispose();
    this.geometriesToDispose.length = 0;
    this.materialsToDispose.length = 0;
  }
}
