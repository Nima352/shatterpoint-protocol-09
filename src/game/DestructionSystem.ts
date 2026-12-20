import * as THREE from 'three';
import type { AABB, MovementMode } from '../types/game';
import type { ProceduralTextureLibrary } from '../engine/ProceduralTextures';
import type { AudioEngine } from '../engine/AudioEngine';
import type { ObjectPools } from '../engine/ObjectPools';
import { getConcreteDamageStage } from './rules';

interface GlassPanelEntity {
  id: string;
  mesh: THREE.Mesh;
  frameMesh: THREE.Mesh;
  collider: AABB;
  stage: 'intact' | 'cracked' | 'shattered';
  center: THREE.Vector3;
  width: number;
  height: number;
  groundLevel: boolean;
}

interface ConcreteCoverEntity {
  id: string;
  hp: number;
  maxHp: number;
  stage: 'intact' | 'fractured' | 'shattered';
  upperBlock: THREE.Mesh;
  cornerChunk: THREE.Mesh;
  rebarGroup: THREE.Group;
  upperCollider: AABB;
  center: THREE.Vector3;
}

interface CryoTankEntity {
  id: string;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  collider: AABB;
  state: 'intact' | 'venting' | 'detonated';
  ventTimer: number;
  ventDir: THREE.Vector3;
  ventParticleAcc: number;
  basePos: THREE.Vector3;
}

export interface DestructionHitResult {
  destroyed: boolean;
  breachedGlass: boolean;
  shatteredConcrete: boolean;
  puncturedCryo: boolean;
  detonatedCryo: boolean;
  pierceThrough: boolean;
}

export interface DestructionCallbacks {
  onGlassShattered?: (id: string, box: AABB) => void;
  onConcreteShattered?: (id: string, center: THREE.Vector3) => void;
  onAllReset?: () => void;
}

export interface GlassPanelSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  ground: boolean;
}

export interface ConcreteCoverSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface CryoTankSpec {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface DestructionLayoutSpec {
  glassPanels: GlassPanelSpec[];
  concreteCovers: ConcreteCoverSpec[];
  cryoTanks: CryoTankSpec[];
}

export class DestructionSystem {
  private scene: THREE.Scene;
  private rootGroup: THREE.Group;
  private audio: AudioEngine;
  private pools: ObjectPools;
  private callbacks: DestructionCallbacks = {};

  private glassPanels: GlassPanelEntity[] = [];
  private concreteCovers: ConcreteCoverEntity[] = [];
  private cryoTanks: CryoTankEntity[] = [];

  private frostedGlassMat: THREE.MeshPhysicalMaterial;
  private crackedGlassMat: THREE.MeshPhysicalMaterial;
  private darkFrameMat: THREE.MeshStandardMaterial;
  private concreteMat: THREE.MeshStandardMaterial;
  private rebarMat: THREE.MeshStandardMaterial;
  private cryoBodyMat: THREE.MeshStandardMaterial;
  private cryoGlowMat: THREE.MeshStandardMaterial;

  private disposablesGeo: THREE.BufferGeometry[] = [];
  private disposablesMat: THREE.Material[] = [];

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureLibrary,
    audio: AudioEngine,
    pools: ObjectPools,
    colliders: AABB[],
    shootableMeshes: THREE.Object3D[],
    isSoftwareGl: boolean,
    customLayout?: DestructionLayoutSpec
  ) {
    this.scene = scene;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'destruction_root';
    this.scene.add(this.rootGroup);
    this.audio = audio;
    this.pools = pools;

    const glassTex = textures.getTextureSet('frostedGlass');
    const crackedTex = textures.getTextureSet('crackedGlass');
    const concreteTex = textures.cloneWithRepeat('concrete', 1.1, 1.1);
    const rebarTex = textures.getTextureSet('rustyRebar');
    const cryoTex = textures.getTextureSet('cryoTank');
    const gunmetalTex = textures.getTextureSet('gunmetal');

    this.frostedGlassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdff4ff,
        map: glassTex.map,
        bumpMap: glassTex.bumpMap,
        bumpScale: 0.015,
        roughnessMap: glassTex.roughnessMap,
        roughness: 0.12,
        metalness: 0.14,
        transparent: true,
        opacity: 0.56,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        emissive: new THREE.Color(0x0c2432),
        emissiveIntensity: 0.28,
        side: THREE.DoubleSide,
      })
    );

    this.crackedGlassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf0f9ff,
        map: crackedTex.map,
        bumpMap: crackedTex.bumpMap,
        bumpScale: 0.045,
        roughnessMap: crackedTex.roughnessMap,
        roughness: 0.28,
        metalness: 0.18,
        transparent: true,
        opacity: 0.78,
        clearcoat: 0.8,
        emissive: new THREE.Color(0x285a72),
        emissiveIntensity: 0.45,
        side: THREE.DoubleSide,
      })
    );

    this.darkFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x202631,
        map: gunmetalTex.map,
        roughness: 0.34,
        metalness: 0.85,
      })
    );

    this.concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4d9e2,
        map: concreteTex.map,
        bumpMap: concreteTex.bumpMap,
        bumpScale: 0.042,
        roughnessMap: concreteTex.roughnessMap,
        roughness: 0.82,
        metalness: 0.1,
      })
    );

    this.rebarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb86646,
        map: rebarTex.map,
        bumpMap: rebarTex.bumpMap,
        bumpScale: 0.05,
        roughnessMap: rebarTex.roughnessMap,
        roughness: 0.74,
        metalness: 0.72,
      })
    );

    this.cryoBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6f2ff,
        map: cryoTex.map,
        bumpMap: cryoTex.bumpMap,
        bumpScale: 0.03,
        roughnessMap: cryoTex.roughnessMap,
        roughness: 0.36,
        metalness: 0.58,
      })
    );

    this.cryoGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: new THREE.Color(0x00f0ff),
        emissiveIntensity: 2.3,
        roughness: 0.18,
      })
    );

    this.buildGlassPanels(colliders, shootableMeshes, customLayout?.glassPanels);
    this.buildConcreteCoverPillars(colliders, shootableMeshes, isSoftwareGl, customLayout?.concreteCovers);
    this.buildCryoTanks(colliders, shootableMeshes, isSoftwareGl, customLayout?.cryoTanks);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposablesGeo.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposablesMat.push(m);
    return m;
  }

  private buildGlassPanels(
    colliders: AABB[],
    shootableMeshes: THREE.Object3D[],
    customSpecs?: GlassPanelSpec[]
  ): void {
    // 14 Shatterable Architectural Glass Panels (Sector 00 default or custom campaign layout)
    const specs: GlassPanelSpec[] = customSpecs ?? [
      // Ground-level breach glass walls flanking the player spawn lane (instant slide-breach showcase!)
      { id: 'glass_breach_sw', x: -4.2, y: 1.55, z: 10.6, w: 3.1, h: 3.0, d: 0.1, ground: true },
      { id: 'glass_breach_se', x: 4.2, y: 1.55, z: 10.6, w: 3.1, h: 3.0, d: 0.1, ground: true },
      // Central containment gallery viewing panes (West & East of monolith pit)
      { id: 'glass_court_w1', x: -6.4, y: 1.55, z: 3.2, w: 0.1, h: 3.0, d: 3.2, ground: true },
      { id: 'glass_court_w2', x: -6.4, y: 1.55, z: -3.2, w: 0.1, h: 3.0, d: 3.2, ground: true },
      { id: 'glass_court_e1', x: 6.4, y: 1.55, z: 3.2, w: 0.1, h: 3.0, d: 3.2, ground: true },
      { id: 'glass_court_e2', x: 6.4, y: 1.55, z: -3.2, w: 0.1, h: 3.0, d: 3.2, ground: true },
      // North corridor breach partitions
      { id: 'glass_north_w', x: -3.6, y: 1.55, z: -8.6, w: 3.2, h: 3.0, d: 0.1, ground: true },
      { id: 'glass_north_e', x: 3.6, y: 1.55, z: -8.6, w: 3.2, h: 3.0, d: 0.1, ground: true },
      // Wall-run flank breach windows
      { id: 'glass_flank_w', x: -13.2, y: 1.55, z: 7.4, w: 2.8, h: 3.0, d: 0.1, ground: true },
      { id: 'glass_flank_e', x: 13.2, y: 1.55, z: 7.4, w: 2.8, h: 3.0, d: 0.1, ground: true },
      // Elevated Mezzanine Glass Guardrails (central open gaps along West & East decks + North Bridge)
      { id: 'glass_mezz_w1', x: -16.1, y: 4.95, z: -2.5, w: 0.1, h: 1.45, d: 4.8, ground: false },
      { id: 'glass_mezz_w2', x: -16.1, y: 4.95, z: 2.5, w: 0.1, h: 1.45, d: 4.8, ground: false },
      { id: 'glass_mezz_e1', x: 16.1, y: 4.95, z: -2.5, w: 0.1, h: 1.45, d: 4.8, ground: false },
      { id: 'glass_mezz_e2', x: 16.1, y: 4.95, z: 2.5, w: 0.1, h: 1.45, d: 4.8, ground: false },
    ];

    for (const s of specs) {
      const geo = this.trackGeo(new THREE.BoxGeometry(s.w, s.h, s.d));
      const mesh = new THREE.Mesh(geo, this.frostedGlassMat);
      mesh.position.set(s.x, s.y, s.z);
      mesh.userData = {
        surfaceType: 'glass',
        surfaceMaterial: 'GLASS',
        destructibleType: 'glass',
        destructibleId: s.id,
      };
      this.rootGroup.add(mesh);
      shootableMeshes.push(mesh);

      // Minimalist gunmetal base channel rail so shattered panes leave architectural hardware
      const frameGeo = this.trackGeo(
        new THREE.BoxGeometry(s.w + 0.08, 0.12, s.d + 0.08)
      );
      const frameMesh = new THREE.Mesh(frameGeo, this.darkFrameMat);
      frameMesh.position.set(s.x, s.y - s.h * 0.5 + 0.06, s.z);
      this.rootGroup.add(frameMesh);

      const collider: AABB = {
        id: s.id,
        minX: s.x - Math.max(s.w * 0.5, 0.18),
        maxX: s.x + Math.max(s.w * 0.5, 0.18),
        minY: s.y - s.h * 0.5,
        maxY: s.y + s.h * 0.5,
        minZ: s.z - Math.max(s.d * 0.5, 0.18),
        maxZ: s.z + Math.max(s.d * 0.5, 0.18),
        tag: 'glass',
        disabled: false,
      };
      colliders.push(collider);

      this.glassPanels.push({
        id: s.id,
        mesh,
        frameMesh,
        collider,
        stage: 'intact',
        center: new THREE.Vector3(s.x, s.y, s.z),
        width: Math.max(s.w, s.d),
        height: s.h,
        groundLevel: s.ground,
      });
    }
  }

  private buildConcreteCoverPillars(
    colliders: AABB[],
    shootableMeshes: THREE.Object3D[],
    isSoftwareGl: boolean,
    customCoords?: ConcreteCoverSpec[]
  ): void {
    // 8 Multi-Stage Reinforced Rebar Concrete Cover Pillars around central court & firing lanes
    const coords: ConcreteCoverSpec[] = customCoords ?? [
      { id: 'rebar_cov_1', x: -8.6, y: 0, z: 6.4, rotY: 0 },
      { id: 'rebar_cov_2', x: 8.6, y: 0, z: 6.4, rotY: 0 },
      { id: 'rebar_cov_3', x: -9.6, y: 0, z: -4.2, rotY: Math.PI / 2 },
      { id: 'rebar_cov_4', x: 9.6, y: 0, z: -4.2, rotY: Math.PI / 2 },
      { id: 'rebar_cov_5', x: -3.8, y: 0, z: -13.2, rotY: 0 },
      { id: 'rebar_cov_6', x: 3.8, y: 0, z: -13.2, rotY: 0 },
      { id: 'rebar_cov_7', x: -18.8, y: 4.2, z: -1.2, rotY: Math.PI / 2 },
      { id: 'rebar_cov_8', x: 18.8, y: 4.2, z: -1.2, rotY: Math.PI / 2 },
    ];

    const baseGeo = this.trackGeo(new THREE.BoxGeometry(2.1, 0.85, 0.92));
    const upperGeo = this.trackGeo(new THREE.BoxGeometry(1.96, 1.32, 0.84));
    const cornerGeo = this.trackGeo(new THREE.BoxGeometry(0.68, 0.72, 0.88));
    const barGeo = this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.28, 6));
    const crossBarGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 1.68, 6));

    for (const c of coords) {
      const root = new THREE.Group();
      root.position.set(c.x, c.y, c.z);
      root.rotation.y = c.rotY;
      this.rootGroup.add(root);

      const isRotated = Math.abs(c.rotY) > 0.5;
      const halfW = isRotated ? 0.46 : 1.05;
      const halfD = isRotated ? 1.05 : 0.46;

      // Indestructible lower concrete plinth (y: 0..0.85)
      const baseMesh = new THREE.Mesh(baseGeo, this.concreteMat);
      baseMesh.position.set(0, 0.425, 0);
      baseMesh.castShadow = !isSoftwareGl;
      baseMesh.receiveShadow = true;
      baseMesh.userData = { surfaceType: 'cover', surfaceMaterial: 'CONCRETE' };
      root.add(baseMesh);
      shootableMeshes.push(baseMesh);

      colliders.push({
        id: `${c.id}_base`,
        minX: c.x - halfW,
        maxX: c.x + halfW,
        minY: c.y,
        maxY: c.y + 0.86,
        minZ: c.z - halfD,
        maxZ: c.z + halfD,
        tag: 'cover',
      });

      // Hidden internal bent rusty steel rebar cage revealed on Stage 2 & Stage 3!
      const rebarGroup = new THREE.Group();
      rebarGroup.position.set(0, 0.82, 0);
      for (let b = -2; b <= 2; b++) {
        const bar = new THREE.Mesh(barGeo, this.rebarMat);
        bar.position.set(b * 0.36, 0.56, (b % 2 === 0 ? 1 : -1) * 0.14);
        bar.rotation.z = (b * 0.09) + (b % 2 === 0 ? 0.12 : -0.14);
        bar.rotation.x = (b % 2 === 0 ? 0.08 : -0.1);
        rebarGroup.add(bar);
      }
      const tie1 = new THREE.Mesh(crossBarGeo, this.rebarMat);
      tie1.rotation.z = Math.PI / 2 + 0.05;
      tie1.position.set(0, 0.35, 0.12);
      const tie2 = new THREE.Mesh(crossBarGeo, this.rebarMat);
      tie2.rotation.z = Math.PI / 2 - 0.07;
      tie2.position.set(0, 0.78, -0.12);
      rebarGroup.add(tie1, tie2);
      root.add(rebarGroup);

      // Destructible upper cover concrete block (y: 0.85..2.17)
      const upperBlock = new THREE.Mesh(upperGeo, this.concreteMat);
      upperBlock.position.set(0, 1.51, 0);
      upperBlock.castShadow = !isSoftwareGl;
      upperBlock.receiveShadow = true;
      upperBlock.userData = {
        surfaceType: 'cover',
        surfaceMaterial: 'CONCRETE',
        destructibleType: 'concrete',
        destructibleId: c.id,
      };
      root.add(upperBlock);
      shootableMeshes.push(upperBlock);

      // Side corner cap that blasts off first in Stage 2 (Fractured)
      const cornerChunk = new THREE.Mesh(cornerGeo, this.concreteMat);
      cornerChunk.position.set(0.72, 1.84, 0);
      cornerChunk.castShadow = !isSoftwareGl;
      cornerChunk.userData = {
        surfaceType: 'cover',
        surfaceMaterial: 'CONCRETE',
        destructibleType: 'concrete',
        destructibleId: c.id,
      };
      root.add(cornerChunk);
      shootableMeshes.push(cornerChunk);

      const upperCollider: AABB = {
        id: `${c.id}_upper`,
        minX: c.x - halfW,
        maxX: c.x + halfW,
        minY: c.y + 0.86,
        maxY: c.y + 2.2,
        minZ: c.z - halfD,
        maxZ: c.z + halfD,
        tag: 'cover',
        disabled: false,
      };
      colliders.push(upperCollider);

      this.concreteCovers.push({
        id: c.id,
        hp: 150,
        maxHp: 150,
        stage: 'intact',
        upperBlock,
        cornerChunk,
        rebarGroup,
        upperCollider,
        center: new THREE.Vector3(c.x, c.y + 1.45, c.z),
      });
    }
  }

  private buildCryoTanks(
    colliders: AABB[],
    shootableMeshes: THREE.Object3D[],
    isSoftwareGl: boolean,
    customCoords?: CryoTankSpec[]
  ): void {
    // 8 Pressurized Cryo-Conduit Tanks strategically placed near crystal targets & chain-reaction pairs
    const coords: CryoTankSpec[] = customCoords ?? [
      { id: 'cryo_front_l', x: -5.2, y: 0, z: 8.6 },
      { id: 'cryo_front_r', x: 5.2, y: 0, z: 8.6 },
      { id: 'cryo_mid_w1', x: -10.8, y: 0, z: 3.4 },
      { id: 'cryo_mid_w2', x: -10.6, y: 0, z: -2.2 },
      { id: 'cryo_mid_e1', x: 10.8, y: 0, z: 3.4 },
      { id: 'cryo_mid_e2', x: 10.6, y: 0, z: -2.2 },
      { id: 'cryo_north_c', x: -1.6, y: 0, z: -14.2 },
      { id: 'cryo_mezz_e', x: 18.6, y: 4.2, z: 5.4 },
    ];

    const bodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 1.48, 12));
    const domeGeo = this.trackGeo(new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));
    const baseGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.44, 0.16, 12));
    const collarGeo = this.trackGeo(new THREE.TorusGeometry(0.37, 0.032, 6, 12));
    const gaugeGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.72, 0.08));
    const valveGeo = this.trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8));

    for (const c of coords) {
      const group = new THREE.Group();
      group.position.set(c.x, c.y, c.z);

      const base = new THREE.Mesh(baseGeo, this.darkFrameMat);
      base.position.y = 0.08;
      group.add(base);

      const bodyMesh = new THREE.Mesh(bodyGeo, this.cryoBodyMat);
      bodyMesh.position.y = 0.9;
      bodyMesh.castShadow = !isSoftwareGl;
      bodyMesh.receiveShadow = true;
      bodyMesh.userData = {
        surfaceType: 'prop',
        surfaceMaterial: 'CRYO',
        destructibleType: 'cryo',
        destructibleId: c.id,
      };
      group.add(bodyMesh);
      shootableMeshes.push(bodyMesh);

      const dome = new THREE.Mesh(domeGeo, this.cryoBodyMat);
      dome.position.y = 1.64;
      group.add(dome);

      const collarTop = new THREE.Mesh(collarGeo, this.darkFrameMat);
      collarTop.rotation.x = Math.PI / 2;
      collarTop.position.y = 1.56;
      const collarBot = new THREE.Mesh(collarGeo, this.darkFrameMat);
      collarBot.rotation.x = Math.PI / 2;
      collarBot.position.y = 0.32;
      group.add(collarTop, collarBot);

      // Glowing cyan liquid-nitrogen level gauge bars
      const gaugeF = new THREE.Mesh(gaugeGeo, this.cryoGlowMat);
      gaugeF.position.set(0, 0.96, 0.36);
      const gaugeB = new THREE.Mesh(gaugeGeo, this.cryoGlowMat);
      gaugeB.position.set(0, 0.96, -0.36);
      group.add(gaugeF, gaugeB);

      const valve = new THREE.Mesh(valveGeo, this.darkFrameMat);
      valve.position.y = 2.02;
      group.add(valve);

      this.rootGroup.add(group);

      const collider: AABB = {
        id: c.id,
        minX: c.x - 0.44,
        maxX: c.x + 0.44,
        minY: c.y,
        maxY: c.y + 2.08,
        minZ: c.z - 0.44,
        maxZ: c.z + 0.44,
        tag: 'cover',
        disabled: false,
      };
      colliders.push(collider);

      this.cryoTanks.push({
        id: c.id,
        group,
        bodyMesh,
        collider,
        state: 'intact',
        ventTimer: 0,
        ventDir: new THREE.Vector3(0, 0.4, 1),
        ventParticleAcc: 0,
        basePos: new THREE.Vector3(c.x, c.y, c.z),
      });
    }
  }

  public handleBallisticHit(
    destructibleType: 'glass' | 'concrete' | 'cryo',
    destructibleId: string,
    damage: number,
    hitPoint: THREE.Vector3,
    shotDir: THREE.Vector3,
    isHeavyOrBreachWeapon: boolean,
    onCryoDetonate: (pos: THREE.Vector3, radius: number) => void
  ): DestructionHitResult {
    const result: DestructionHitResult = {
      destroyed: false,
      breachedGlass: false,
      shatteredConcrete: false,
      puncturedCryo: false,
      detonatedCryo: false,
      pierceThrough: false,
    };

    if (destructibleType === 'glass') {
      const panel = this.glassPanels.find((g) => g.id === destructibleId);
      if (!panel || panel.stage === 'shattered') return result;

      if (panel.stage === 'intact' && !isHeavyOrBreachWeapon) {
        panel.stage = 'cracked';
        panel.mesh.material = this.crackedGlassMat;
        this.pools.spawnGlassShatter(hitPoint, shotDir, 10, 0.45, 0.45);
        this.audio.playGlassShatter({ x: hitPoint.x, y: hitPoint.y, z: hitPoint.z }, 0.45);
      } else {
        this.shatterGlassPanel(panel, shotDir);
        result.destroyed = true;
        result.breachedGlass = true;
        result.pierceThrough = true;
      }
      return result;
    }

    if (destructibleType === 'concrete') {
      const cov = this.concreteCovers.find((c) => c.id === destructibleId);
      if (!cov || cov.stage === 'shattered') return result;

      cov.hp = Math.max(0, cov.hp - damage);
      const nextStage = getConcreteDamageStage(cov.hp, cov.maxHp);
      if (nextStage !== cov.stage) {
        this.transitionConcreteStage(cov, nextStage, shotDir);
        if (nextStage === 'shattered') {
          result.destroyed = true;
          result.shatteredConcrete = true;
        }
      } else {
        this.pools.spawnConcreteRubble(hitPoint, shotDir, 6, 0.35);
      }
      return result;
    }

    if (destructibleType === 'cryo') {
      const tank = this.cryoTanks.find((t) => t.id === destructibleId);
      if (!tank || tank.state === 'detonated') return result;

      if (tank.state === 'intact') {
        if (isHeavyOrBreachWeapon || damage >= 85) {
          this.detonateCryoTank(tank, onCryoDetonate);
          result.destroyed = true;
          result.detonatedCryo = true;
        } else {
          this.punctureCryoTank(tank, shotDir, 1.3);
          result.puncturedCryo = true;
        }
      } else if (tank.state === 'venting') {
        // Second shot or high damage triggers immediate detonation!
        this.detonateCryoTank(tank, onCryoDetonate);
        result.destroyed = true;
        result.detonatedCryo = true;
      }
      return result;
    }

    return result;
  }

  private shatterGlassPanel(panel: GlassPanelEntity, momentumDir: THREE.Vector3): void {
    if (panel.stage === 'shattered') return;
    panel.stage = 'shattered';
    panel.mesh.visible = false;
    panel.collider.disabled = true;
    this.pools.spawnGlassShatter(panel.center, momentumDir, 56, panel.width * 0.85, panel.height * 0.85);
    this.audio.playGlassShatter({ x: panel.center.x, y: panel.center.y, z: panel.center.z }, 1.0);
    this.callbacks.onGlassShattered?.(panel.id, panel.collider);
  }

  private transitionConcreteStage(
    cov: ConcreteCoverEntity,
    nextStage: 'intact' | 'fractured' | 'shattered',
    impulseDir: THREE.Vector3
  ): void {
    cov.stage = nextStage;
    if (nextStage === 'fractured') {
      cov.cornerChunk.visible = false;
      cov.upperBlock.scale.set(0.92, 0.84, 0.94);
      cov.upperBlock.position.y = 1.4;
      this.pools.spawnConcreteRubble(cov.center, impulseDir, 26, 0.9);
      this.audio.playConcreteCrumble({ x: cov.center.x, y: cov.center.y, z: cov.center.z }, false);
    } else if (nextStage === 'shattered') {
      cov.cornerChunk.visible = false;
      cov.upperBlock.visible = false;
      cov.upperCollider.disabled = true;
      this.pools.spawnConcreteRubble(cov.center, impulseDir, 44, 1.2);
      this.audio.playConcreteCrumble({ x: cov.center.x, y: cov.center.y, z: cov.center.z }, true);
      this.callbacks.onConcreteShattered?.(cov.id, cov.center.clone());
    }
  }

  private punctureCryoTank(tank: CryoTankEntity, shotDir: THREE.Vector3, duration: number): void {
    tank.state = 'venting';
    tank.ventTimer = duration;
    tank.ventDir.set(-shotDir.x, 0.35, -shotDir.z).normalize();
    this.audio.playCryoHiss(
      { x: tank.basePos.x, y: tank.basePos.y + 1.1, z: tank.basePos.z },
      duration
    );
  }

  private detonateCryoTank(
    tank: CryoTankEntity,
    onCryoDetonate: (pos: THREE.Vector3, radius: number) => void
  ): void {
    if (tank.state === 'detonated') return;
    tank.state = 'detonated';
    tank.group.visible = false;
    tank.collider.disabled = true;

    const detPos = tank.basePos.clone().add(new THREE.Vector3(0, 1.05, 0));
    this.audio.playCryoNova({ x: detPos.x, y: detPos.y, z: detPos.z });

    // Low-lying creeping liquid-nitrogen ground mist burst
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 2.8 + Math.random() * 4.5;
      this.pools.spawnMistPuff(
        new THREE.Vector3(detPos.x, tank.basePos.y + 0.35, detPos.z),
        new THREE.Vector3(Math.cos(a) * spd, 0.35 + Math.random() * 0.9, Math.sin(a) * spd),
        0x82f4ff,
        1.25 + Math.random() * 0.9,
        2.6 + Math.random() * 1.4,
        2.8
      );
    }

    // Frost ring floor decal
    this.pools.spawnSurfaceDecal(
      new THREE.Vector3(detPos.x, tank.basePos.y + 0.02, detPos.z),
      new THREE.Vector3(0, 1, 0),
      'cryo',
      1.15
    );

    // Trigger 0.22s staggered chain reactions on nearby Cryo Tanks within 8.5m!
    for (const other of this.cryoTanks) {
      if (other.id === tank.id || other.state === 'detonated') continue;
      const dist = other.basePos.distanceTo(tank.basePos);
      if (dist <= 8.5) {
        if (other.state === 'intact') {
          this.punctureCryoTank(other, other.basePos.clone().sub(tank.basePos).normalize(), 0.22);
        } else {
          other.ventTimer = Math.min(other.ventTimer, 0.22);
        }
      }
    }

    onCryoDetonate(detPos, 7.5);
  }

  public applyBlastDamage(
    origin: THREE.Vector3,
    radius: number,
    damage: number,
    onCryoDetonate: (pos: THREE.Vector3, radius: number) => void
  ): void {
    // Shatter glass in blast radius
    for (const g of this.glassPanels) {
      if (g.stage === 'shattered') continue;
      const dist = g.center.distanceTo(origin);
      if (dist <= radius + 1.5) {
        const dir = g.center.clone().sub(origin).normalize();
        this.shatterGlassPanel(g, dir);
      }
    }

    // Damage / demolish concrete cover in blast radius
    for (const c of this.concreteCovers) {
      if (c.stage === 'shattered') continue;
      const dist = c.center.distanceTo(origin);
      if (dist <= radius + 1.2) {
        const falloff = Math.max(0.35, 1 - dist / (radius + 1.2));
        c.hp = Math.max(0, c.hp - damage * falloff * 1.35);
        const nextStage = getConcreteDamageStage(c.hp, c.maxHp);
        if (nextStage !== c.stage) {
          const dir = c.center.clone().sub(origin).normalize();
          this.transitionConcreteStage(c, nextStage, dir);
        }
      }
    }

    // Trigger Cryo Tanks in blast radius (staggered 0.14s chain feel)
    for (const t of this.cryoTanks) {
      if (t.state === 'detonated') continue;
      const dist = t.basePos.distanceTo(origin);
      if (dist <= radius + 0.8) {
        const dir = t.basePos.clone().sub(origin).normalize();
        if (dist < 3.2) {
          this.detonateCryoTank(t, onCryoDetonate);
        } else if (t.state === 'intact') {
          this.punctureCryoTank(t, dir, 0.22);
        } else {
          t.ventTimer = Math.min(t.ventTimer, 0.22);
        }
      }
    }
  }

  public checkPlayerBreach(
    playerPos: { x: number; y: number; z: number },
    playerVel: { x: number; y: number; z: number },
    mode: MovementMode
  ): boolean {
    if (mode !== 'slide' && mode !== 'wallrun') return false;
    const speed = Math.hypot(playerVel.x, playerVel.z);
    if (speed < 5.2) return false;

    let breached = false;
    const breachMargin = 0.88;
    const dir = new THREE.Vector3(playerVel.x, 0.25, playerVel.z).normalize();

    for (const g of this.glassPanels) {
      if (g.stage === 'shattered' || !g.groundLevel) continue;
      const box = g.collider;
      if (
        playerPos.x >= box.minX - breachMargin &&
        playerPos.x <= box.maxX + breachMargin &&
        playerPos.z >= box.minZ - breachMargin &&
        playerPos.z <= box.maxZ + breachMargin &&
        playerPos.y <= box.maxY &&
        playerPos.y + 1.4 >= box.minY
      ) {
        this.shatterGlassPanel(g, dir);
        breached = true;
      }
    }
    return breached;
  }

  public update(simDt: number, onCryoDetonate: (pos: THREE.Vector3, radius: number) => void): void {
    for (const tank of this.cryoTanks) {
      if (tank.state !== 'venting') continue;
      tank.ventTimer -= simDt;

      // Wild pressurized rattle & tipping before detonation
      const intensity = 1 - Math.max(0, tank.ventTimer / 1.3);
      tank.group.position.set(
        tank.basePos.x + (Math.random() - 0.5) * (0.08 + intensity * 0.14),
        tank.basePos.y,
        tank.basePos.z + (Math.random() - 0.5) * (0.08 + intensity * 0.14)
      );
      tank.group.rotation.z = Math.sin(tank.ventTimer * 48) * (0.09 + intensity * 0.14);
      tank.group.rotation.x = Math.cos(tank.ventTimer * 42) * (0.07 + intensity * 0.12);

      // Screaming directional liquid-nitrogen mist jet
      tank.ventParticleAcc += simDt;
      if (tank.ventParticleAcc >= 0.03) {
        tank.ventParticleAcc = 0;
        const nozzle = new THREE.Vector3(
          tank.group.position.x,
          tank.basePos.y + 1.25,
          tank.group.position.z
        );
        this.pools.spawnMistPuff(
          nozzle,
          tank.ventDir
            .clone()
            .multiplyScalar(7.5 + Math.random() * 4.5)
            .add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.2, (Math.random() - 0.5) * 1.4)),
          0x94f6ff,
          0.42,
          0.55,
          2.4
        );
      }

      if (tank.ventTimer <= 0) {
        this.detonateCryoTank(tank, onCryoDetonate);
      }
    }
  }

  public resetAll(): void {
    for (const g of this.glassPanels) {
      g.stage = 'intact';
      g.mesh.material = this.frostedGlassMat;
      g.mesh.visible = true;
      g.collider.disabled = false;
    }

    for (const c of this.concreteCovers) {
      c.hp = c.maxHp;
      c.stage = 'intact';
      c.upperBlock.visible = true;
      c.upperBlock.scale.set(1, 1, 1);
      c.upperBlock.position.set(0, 1.51, 0);
      c.cornerChunk.visible = true;
      c.upperCollider.disabled = false;
    }

    for (const t of this.cryoTanks) {
      t.state = 'intact';
      t.ventTimer = 0;
      t.group.visible = true;
      t.group.position.copy(t.basePos);
      t.group.rotation.set(0, 0, 0);
      t.collider.disabled = false;
    }

    this.callbacks.onAllReset?.();
  }

  public setCallbacks(callbacks: DestructionCallbacks): void {
    this.callbacks = callbacks;
  }

  public respawnCryoTanksOnly(): number {
    let respawned = 0;
    for (const t of this.cryoTanks) {
      if (t.state !== 'intact') {
        t.state = 'intact';
        t.ventTimer = 0;
        t.group.visible = true;
        t.group.position.copy(t.basePos);
        t.group.rotation.set(0, 0, 0);
        t.collider.disabled = false;
        respawned++;
      }
    }
    return respawned;
  }

  public getGlassPanelColliders(): AABB[] {
    return this.glassPanels.map((g) => g.collider);
  }

  public getConcreteCoverInfos(): Array<{
    id: string;
    center: { x: number; y: number; z: number };
    shattered: boolean;
    collider: AABB;
  }> {
    return this.concreteCovers.map((c) => ({
      id: c.id,
      center: { x: c.center.x, y: c.center.y - 1.45, z: c.center.z },
      shattered: c.stage === 'shattered',
      collider: c.upperCollider,
    }));
  }

  public getActiveCryoHazards(): Array<{ id: string; x: number; y: number; z: number; venting: boolean }> {
    const out: Array<{ id: string; x: number; y: number; z: number; venting: boolean }> = [];
    for (const t of this.cryoTanks) {
      if (t.state === 'detonated') continue;
      out.push({
        id: t.id,
        x: t.basePos.x,
        y: t.basePos.y,
        z: t.basePos.z,
        venting: t.state === 'venting',
      });
    }
    return out;
  }

  public getCounts(): { destroyed: number; total: number } {
    let destroyed = 0;
    for (const g of this.glassPanels) {
      if (g.stage === 'shattered') destroyed++;
    }
    for (const c of this.concreteCovers) {
      if (c.stage === 'shattered') destroyed++;
    }
    for (const t of this.cryoTanks) {
      if (t.state === 'detonated') destroyed++;
    }
    const total = this.glassPanels.length + this.concreteCovers.length + this.cryoTanks.length;
    return { destroyed, total };
  }

  public shatterGlassById(id: string, dir = new THREE.Vector3(0, 0, -1)): boolean {
    const panel = this.glassPanels.find((g) => g.id === id);
    if (!panel || panel.stage === 'shattered') return false;
    this.shatterGlassPanel(panel, dir);
    return true;
  }

  public dispose(): void {
    this.scene.remove(this.rootGroup);
    this.glassPanels = [];
    this.concreteCovers = [];
    this.cryoTanks = [];
    for (const g of this.disposablesGeo) g.dispose();
    for (const m of this.disposablesMat) m.dispose();
    this.disposablesGeo = [];
    this.disposablesMat = [];
  }
}
