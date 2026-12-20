import * as THREE from 'three';
import type { ProceduralTextureLibrary, DecalKind } from './ProceduralTextures';
import type { AudioEngine } from './AudioEngine';

const MAX_SHARDS_CAPACITY = 1200;
const MAX_GLASS_SHARDS = 600;
const MAX_RUBBLE_CHUNKS = 420;
const MAX_CASINGS = 200;
const MAX_SHOTGUN_HULLS = 120;
const MAX_TRACERS = 110;
const MAX_SPARKS = 420;
const MAX_MIST_PUFFS = 360;
const MAX_PICKUPS = 64;
const MAX_PRISM_CORES = 12;
const MAX_VOLT_ARCS = 24;
const VOLT_ARC_SEGMENTS = 8;

const DECAL_CAPACITIES: Record<DecalKind, number> = {
  concrete: 110,
  obsidian: 80,
  metal: 70,
  explosion: 36,
  cryo: 36,
};

const _dummy = new THREE.Object3D();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _color = new THREE.Color();

interface PhysicsDebris {
  active: boolean;
  resting: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  sx: number;
  sy: number;
  sz: number;
  age: number;
  maxAge: number;
  baseColor: THREE.Color;
  glow: number;
}

interface CasingInstance {
  active: boolean;
  resting: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  age: number;
  clinked: boolean;
}

interface TracerInstance {
  active: boolean;
  sx: number;
  sy: number;
  sz: number;
  ex: number;
  ey: number;
  ez: number;
  age: number;
  duration: number;
  color: THREE.Color;
}

interface SparkInstance {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  duration: number;
  scale: number;
}

interface MistPuffInstance {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  duration: number;
  baseScale: number;
  growth: number;
  color: THREE.Color;
}

interface ResonancePickup {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  value: number;
}

interface DecalPoolEntry {
  mesh: THREE.InstancedMesh;
  capacity: number;
  cursor: number;
  activeCount: number;
}

interface PrismCorePickup {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

interface VoltArcInstance {
  active: boolean;
  line: THREE.Line;
  positions: Float32Array;
  mat: THREE.LineBasicMaterial;
  age: number;
  duration: number;
}

export class ObjectPools {
  private shardMesh: THREE.InstancedMesh;
  private shards: PhysicsDebris[] = [];
  private shardCursor = 0;
  private maxShardsBudget = MAX_SHARDS_CAPACITY;

  private glassMesh: THREE.InstancedMesh;
  private glassShards: PhysicsDebris[] = [];
  private glassCursor = 0;
  private maxGlassBudget = MAX_GLASS_SHARDS;

  private rubbleMesh: THREE.InstancedMesh;
  private rubbleChunks: PhysicsDebris[] = [];
  private rubbleCursor = 0;
  private maxRubbleBudget = MAX_RUBBLE_CHUNKS;

  private casingMesh: THREE.InstancedMesh;
  private casings: CasingInstance[] = [];
  private casingCursor = 0;

  private hullMesh: THREE.InstancedMesh;
  private hulls: CasingInstance[] = [];
  private hullCursor = 0;

  private tracerMesh: THREE.InstancedMesh;
  private tracers: TracerInstance[] = [];
  private tracerCursor = 0;

  private sparkMesh: THREE.InstancedMesh;
  private sparks: SparkInstance[] = [];
  private sparkCursor = 0;

  private mistMesh: THREE.InstancedMesh;
  private mists: MistPuffInstance[] = [];
  private mistCursor = 0;

  private decalPools: Record<DecalKind, DecalPoolEntry>;

  private pickupMesh: THREE.InstancedMesh;
  private pickups: ResonancePickup[] = [];
  private pickupCursor = 0;

  // Phase 4: Rare Prism Core Pickups (Octahedron + Vertical Cyan Light Beam) & 3D Volt-Arc Bolts
  private prismCoreMesh: THREE.InstancedMesh;
  private prismBeamMesh: THREE.InstancedMesh;
  private prismCores: PrismCorePickup[] = [];
  private prismCoreCursor = 0;

  private voltArcs: VoltArcInstance[] = [];
  private voltArcCursor = 0;
  private sceneRef: THREE.Scene;

  private audio: AudioEngine;

  constructor(scene: THREE.Scene, textures: ProceduralTextureLibrary, audio: AudioEngine) {
    this.sceneRef = scene;
    this.audio = audio;
    const crystalTex = textures.getTextureSet('crystal');
    const concreteTex = textures.getTextureSet('concrete');

    // 1. Crystal Fracture Shard Pool
    const shardGeo = new THREE.OctahedronGeometry(0.14, 0);
    shardGeo.scale(0.65, 1.45, 0.42);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: crystalTex.map,
      bumpMap: crystalTex.bumpMap,
      bumpScale: 0.03,
      roughnessMap: crystalTex.roughnessMap,
      roughness: 0.16,
      metalness: 0.42,
      emissive: new THREE.Color(0x40101c),
      emissiveIntensity: 0.7,
    });
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, MAX_SHARDS_CAPACITY);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.receiveShadow = true;
    scene.add(this.shardMesh);

    for (let i = 0; i < MAX_SHARDS_CAPACITY; i++) {
      this.shards.push(this.createDebrisItem(0xff1e42));
      this.hideInstance(this.shardMesh, i);
      this.shardMesh.setColorAt(i, _color.setHex(0xff1e42));
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;

    // 2. Tempered Architectural Glass Shard Pool (thin sharp specular shards)
    const glassGeo = new THREE.OctahedronGeometry(0.16, 0);
    glassGeo.scale(1.25, 0.95, 0.14);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff5ff,
      roughness: 0.08,
      metalness: 0.18,
      transparent: true,
      opacity: 0.74,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      emissive: new THREE.Color(0x285a72),
      emissiveIntensity: 0.32,
    });
    this.glassMesh = new THREE.InstancedMesh(glassGeo, glassMat, MAX_GLASS_SHARDS);
    this.glassMesh.frustumCulled = false;
    scene.add(this.glassMesh);

    for (let i = 0; i < MAX_GLASS_SHARDS; i++) {
      this.glassShards.push(this.createDebrisItem(0xdff5ff));
      this.hideInstance(this.glassMesh, i);
    }
    this.glassMesh.instanceMatrix.needsUpdate = true;

    // 3. Concrete Rubble Debris Pool
    const rubbleGeo = new THREE.DodecahedronGeometry(0.15, 0);
    rubbleGeo.scale(1.15, 0.85, 0.95);
    const rubbleMat = new THREE.MeshStandardMaterial({
      color: 0xc2c8d2,
      map: concreteTex.map,
      bumpMap: concreteTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: concreteTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.08,
    });
    this.rubbleMesh = new THREE.InstancedMesh(rubbleGeo, rubbleMat, MAX_RUBBLE_CHUNKS);
    this.rubbleMesh.frustumCulled = false;
    this.rubbleMesh.receiveShadow = true;
    scene.add(this.rubbleMesh);

    for (let i = 0; i < MAX_RUBBLE_CHUNKS; i++) {
      this.rubbleChunks.push(this.createDebrisItem(0xc2c8d2));
      this.hideInstance(this.rubbleMesh, i);
    }
    this.rubbleMesh.instanceMatrix.needsUpdate = true;

    // 4. 3D Brass Shell Casing Pool
    const casingGeo = new THREE.CylinderGeometry(0.0085, 0.0095, 0.034, 7);
    const casingMat = new THREE.MeshStandardMaterial({
      color: 0xd9a94c,
      roughness: 0.24,
      metalness: 0.92,
    });
    this.casingMesh = new THREE.InstancedMesh(casingGeo, casingMat, MAX_CASINGS);
    this.casingMesh.frustumCulled = false;
    scene.add(this.casingMesh);

    for (let i = 0; i < MAX_CASINGS; i++) {
      this.casings.push(this.createCasingItem());
      this.hideInstance(this.casingMesh, i);
    }
    this.casingMesh.instanceMatrix.needsUpdate = true;

    // 5. Crimson 12-Gauge Shotgun Hull Pool
    const hullGeo = new THREE.CylinderGeometry(0.014, 0.0145, 0.062, 8);
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xd41c34,
      roughness: 0.36,
      metalness: 0.28,
      emissive: new THREE.Color(0x2e040c),
      emissiveIntensity: 0.4,
    });
    this.hullMesh = new THREE.InstancedMesh(hullGeo, hullMat, MAX_SHOTGUN_HULLS);
    this.hullMesh.frustumCulled = false;
    scene.add(this.hullMesh);

    for (let i = 0; i < MAX_SHOTGUN_HULLS; i++) {
      this.hulls.push(this.createCasingItem());
      this.hideInstance(this.hullMesh, i);
    }
    this.hullMesh.instanceMatrix.needsUpdate = true;

    // 6. Bullet Tracer Pool
    const tracerGeo = new THREE.CylinderGeometry(0.011, 0.011, 1.0, 5, 1, true);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, MAX_TRACERS);
    this.tracerMesh.frustumCulled = false;
    scene.add(this.tracerMesh);

    for (let i = 0; i < MAX_TRACERS; i++) {
      this.tracers.push({
        active: false,
        sx: 0,
        sy: -50,
        sz: 0,
        ex: 0,
        ey: -50,
        ez: 0,
        age: 0,
        duration: 0.22,
        color: new THREE.Color(0x00f0ff),
      });
      this.hideInstance(this.tracerMesh, i);
      this.tracerMesh.setColorAt(i, _color.setHex(0x00f0ff));
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;

    // 7. Impact Spark Pool
    const sparkGeo = new THREE.BoxGeometry(0.022, 0.022, 0.14);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffd27d,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    scene.add(this.sparkMesh);

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        px: 0,
        py: -50,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        duration: 0.25,
        scale: 1,
      });
      this.hideInstance(this.sparkMesh, i);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 8. Cryo Mist / Concrete Dust / Blast Smoke Puff Pool
    const mistGeo = new THREE.IcosahedronGeometry(0.24, 1);
    const mistMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, MAX_MIST_PUFFS);
    this.mistMesh.frustumCulled = false;
    scene.add(this.mistMesh);

    for (let i = 0; i < MAX_MIST_PUFFS; i++) {
      this.mists.push({
        active: false,
        px: 0,
        py: -50,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        duration: 0.8,
        baseScale: 1,
        growth: 1.5,
        color: new THREE.Color(0xa0eeff),
      });
      this.hideInstance(this.mistMesh, i);
      this.mistMesh.setColorAt(i, _color.setHex(0xa0eeff));
    }
    this.mistMesh.instanceMatrix.needsUpdate = true;
    if (this.mistMesh.instanceColor) this.mistMesh.instanceColor.needsUpdate = true;

    // 9. Surface-Aware Decal Pools (5 material-matched procedural alpha textures with polygonOffset)
    const decalPlaneGeo = new THREE.PlaneGeometry(0.32, 0.32);
    const makeDecalPool = (kind: DecalKind, emissiveHex: number, emissiveIntensity: number, roughness: number): DecalPoolEntry => {
      const cap = DECAL_CAPACITIES[kind];
      const tex = textures.getDecalTexture(kind);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        opacity: kind === 'explosion' ? 0.92 : 0.88,
        roughness,
        metalness: kind === 'metal' ? 0.4 : 0.05,
        emissive: new THREE.Color(emissiveHex),
        emissiveIntensity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -3,
      });
      const mesh = new THREE.InstancedMesh(decalPlaneGeo, mat, cap);
      mesh.frustumCulled = false;
      scene.add(mesh);
      for (let i = 0; i < cap; i++) {
        this.hideInstance(mesh, i);
      }
      mesh.instanceMatrix.needsUpdate = true;
      return { mesh, capacity: cap, cursor: 0, activeCount: 0 };
    };

    this.decalPools = {
      concrete: makeDecalPool('concrete', 0x050608, 0.0, 0.96),
      obsidian: makeDecalPool('obsidian', 0x8aa8cc, 0.25, 0.28),
      metal: makeDecalPool('metal', 0xff5a18, 1.35, 0.4),
      explosion: makeDecalPool('explosion', 0x26080a, 0.32, 0.98),
      cryo: makeDecalPool('cryo', 0x3ce8ff, 0.95, 0.24),
    };

    // 10. Resonance Shard Pickups Pool
    const pickupGeo = new THREE.OctahedronGeometry(0.16, 0);
    pickupGeo.scale(0.8, 1.35, 0.8);
    const pickupMat = new THREE.MeshStandardMaterial({
      color: 0xffc83d,
      roughness: 0.14,
      metalness: 0.6,
      emissive: new THREE.Color(0xff9900),
      emissiveIntensity: 1.35,
    });
    this.pickupMesh = new THREE.InstancedMesh(pickupGeo, pickupMat, MAX_PICKUPS);
    this.pickupMesh.frustumCulled = false;
    scene.add(this.pickupMesh);

    for (let i = 0; i < MAX_PICKUPS; i++) {
      this.pickups.push({
        active: false,
        px: 0,
        py: -50,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        value: 1,
      });
      this.hideInstance(this.pickupMesh, i);
    }
    this.pickupMesh.instanceMatrix.needsUpdate = true;

    // 11. Rare Prism Core Pickups (Glowing Cyan-Gold Octahedron + Tall Vertical Cyan Beacon Beam)
    const coreGeo = new THREE.OctahedronGeometry(0.28, 0);
    coreGeo.scale(0.95, 1.45, 0.95);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      roughness: 0.1,
      metalness: 0.72,
      emissive: new THREE.Color(0x00d8ff),
      emissiveIntensity: 2.2,
    });
    this.prismCoreMesh = new THREE.InstancedMesh(coreGeo, coreMat, MAX_PRISM_CORES);
    this.prismCoreMesh.frustumCulled = false;
    scene.add(this.prismCoreMesh);

    const beamGeo = new THREE.CylinderGeometry(0.055, 0.14, 4.8, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.prismBeamMesh = new THREE.InstancedMesh(beamGeo, beamMat, MAX_PRISM_CORES);
    this.prismBeamMesh.frustumCulled = false;
    scene.add(this.prismBeamMesh);

    for (let i = 0; i < MAX_PRISM_CORES; i++) {
      this.prismCores.push({
        active: false,
        px: 0,
        py: -50,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
      });
      this.hideInstance(this.prismCoreMesh, i);
      this.hideInstance(this.prismBeamMesh, i);
    }
    this.prismCoreMesh.instanceMatrix.needsUpdate = true;
    this.prismBeamMesh.instanceMatrix.needsUpdate = true;

    // 12. Procedural 3D Jagged Chain-Lightning Bolts (VOLT-ARC CORE)
    for (let i = 0; i < MAX_VOLT_ARCS; i++) {
      const positions = new Float32Array((VOLT_ARC_SEGMENTS + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xffd24c,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.voltArcs.push({
        active: false,
        line,
        positions,
        mat,
        age: 0,
        duration: 0.24,
      });
    }
  }

  private createDebrisItem(hex: number): PhysicsDebris {
    return {
      active: false,
      resting: false,
      px: 0,
      py: -50,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      age: 0,
      maxAge: 34,
      baseColor: new THREE.Color(hex),
      glow: 1,
    };
  }

  private createCasingItem(): CasingInstance {
    return {
      active: false,
      resting: false,
      px: 0,
      py: -50,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      age: 0,
      clinked: false,
    };
  }

  public setMaxShardsBudget(budget: number): void {
    this.maxShardsBudget = Math.max(120, Math.min(MAX_SHARDS_CAPACITY, budget));
    const ratio = this.maxShardsBudget / MAX_SHARDS_CAPACITY;
    this.maxGlassBudget = Math.max(120, Math.floor(MAX_GLASS_SHARDS * ratio));
    this.maxRubbleBudget = Math.max(90, Math.floor(MAX_RUBBLE_CHUNKS * ratio));
  }

  private hideInstance(mesh: THREE.InstancedMesh, index: number): void {
    _dummy.position.set(0, -100, 0);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(0.0001, 0.0001, 0.0001);
    _dummy.updateMatrix();
    mesh.setMatrixAt(index, _dummy.matrix);
  }

  public spawnCrystalShatter(
    origin: THREE.Vector3,
    bulletDir: THREE.Vector3,
    count: number,
    primaryHex: number,
    accentHex: number,
    spreadRadius = 0.75
  ): void {
    const actualCount = Math.min(count, Math.floor(this.maxShardsBudget * 0.18));
    for (let i = 0; i < actualCount; i++) {
      const idx = this.shardCursor % this.maxShardsBudget;
      this.shardCursor = (this.shardCursor + 1) % this.maxShardsBudget;
      const s = this.shards[idx];

      s.active = true;
      s.resting = false;
      s.px = origin.x + (Math.random() - 0.5) * spreadRadius;
      s.py = Math.max(0.15, origin.y + (Math.random() - 0.35) * spreadRadius * 1.4);
      s.pz = origin.z + (Math.random() - 0.5) * spreadRadius;

      const blast = 3.2 + Math.random() * 6.5;
      const forwardBoost = 4.5 + Math.random() * 6.5;
      s.vx = bulletDir.x * forwardBoost + (Math.random() - 0.5) * blast * 2.0;
      s.vy = 2.4 + Math.random() * 5.8 + bulletDir.y * 2.2;
      s.vz = bulletDir.z * forwardBoost + (Math.random() - 0.5) * blast * 2.0;

      s.rx = Math.random() * Math.PI * 2;
      s.ry = Math.random() * Math.PI * 2;
      s.rz = Math.random() * Math.PI * 2;
      s.avx = (Math.random() - 0.5) * 16;
      s.avy = (Math.random() - 0.5) * 16;
      s.avz = (Math.random() - 0.5) * 16;

      const scaleBase = 0.55 + Math.random() * 1.35;
      s.sx = scaleBase * (0.7 + Math.random() * 0.6);
      s.sy = scaleBase * (0.8 + Math.random() * 0.9);
      s.sz = scaleBase * (0.6 + Math.random() * 0.5);
      s.age = 0;
      s.maxAge = 28 + Math.random() * 18;
      s.glow = 1.0;
      s.baseColor.setHex(Math.random() < 0.72 ? primaryHex : accentHex);
    }

    const dropCount = 2 + (Math.random() > 0.5 ? 1 : 0);
    for (let i = 0; i < dropCount; i++) {
      const idx = this.pickupCursor % MAX_PICKUPS;
      this.pickupCursor = (this.pickupCursor + 1) % MAX_PICKUPS;
      const p = this.pickups[idx];
      p.active = true;
      p.px = origin.x + (Math.random() - 0.5) * 0.6;
      p.py = Math.max(0.5, origin.y + 0.3);
      p.pz = origin.z + (Math.random() - 0.5) * 0.6;
      p.vx = (Math.random() - 0.5) * 4.5;
      p.vy = 3.2 + Math.random() * 2.4;
      p.vz = (Math.random() - 0.5) * 4.5;
      p.age = 0;
      p.value = 1;
    }
  }

  public spawnGlassShatter(
    origin: THREE.Vector3,
    momentumDir: THREE.Vector3,
    count = 54,
    spreadW = 1.8,
    spreadH = 2.0
  ): void {
    const scaledCount = Math.min(count, Math.floor(this.maxGlassBudget * 0.25));
    for (let i = 0; i < scaledCount; i++) {
      const idx = this.glassCursor % this.maxGlassBudget;
      this.glassCursor = (this.glassCursor + 1) % this.maxGlassBudget;
      const g = this.glassShards[idx];
      g.active = true;
      g.resting = false;
      g.px = origin.x + (Math.random() - 0.5) * spreadW;
      g.py = Math.max(0.15, origin.y + (Math.random() - 0.5) * spreadH);
      g.pz = origin.z + (Math.random() - 0.5) * spreadW;

      const fwd = 4.2 + Math.random() * 7.5;
      const scatter = 2.8 + Math.random() * 4.8;
      g.vx = momentumDir.x * fwd + (Math.random() - 0.5) * scatter * 2;
      g.vy = 1.4 + Math.random() * 4.8 + momentumDir.y * 2.0;
      g.vz = momentumDir.z * fwd + (Math.random() - 0.5) * scatter * 2;

      g.rx = Math.random() * Math.PI * 2;
      g.ry = Math.random() * Math.PI * 2;
      g.rz = Math.random() * Math.PI * 2;
      g.avx = (Math.random() - 0.5) * 24;
      g.avy = (Math.random() - 0.5) * 24;
      g.avz = (Math.random() - 0.5) * 24;

      const sc = 0.5 + Math.random() * 1.45;
      g.sx = sc * (0.7 + Math.random() * 0.9);
      g.sy = sc * (0.6 + Math.random() * 0.8);
      g.sz = sc * (0.4 + Math.random() * 0.4);
      g.age = 0;
      g.maxAge = 24 + Math.random() * 14;
      g.glow = 1;
    }
  }

  public spawnConcreteRubble(
    origin: THREE.Vector3,
    impulseDir: THREE.Vector3,
    count = 30,
    spread = 0.85
  ): void {
    const scaledCount = Math.min(count, Math.floor(this.maxRubbleBudget * 0.25));
    for (let i = 0; i < scaledCount; i++) {
      const idx = this.rubbleCursor % this.maxRubbleBudget;
      this.rubbleCursor = (this.rubbleCursor + 1) % this.maxRubbleBudget;
      const r = this.rubbleChunks[idx];
      r.active = true;
      r.resting = false;
      r.px = origin.x + (Math.random() - 0.5) * spread;
      r.py = Math.max(0.18, origin.y + (Math.random() - 0.4) * spread);
      r.pz = origin.z + (Math.random() - 0.5) * spread;

      const push = 2.6 + Math.random() * 5.6;
      r.vx = impulseDir.x * push + (Math.random() - 0.5) * 6.5;
      r.vy = 2.2 + Math.random() * 5.2;
      r.vz = impulseDir.z * push + (Math.random() - 0.5) * 6.5;

      r.rx = Math.random() * Math.PI * 2;
      r.ry = Math.random() * Math.PI * 2;
      r.rz = Math.random() * Math.PI * 2;
      r.avx = (Math.random() - 0.5) * 14;
      r.avy = (Math.random() - 0.5) * 14;
      r.avz = (Math.random() - 0.5) * 14;

      const sc = 0.48 + Math.random() * 1.15;
      r.sx = sc * (0.8 + Math.random() * 0.5);
      r.sy = sc * (0.7 + Math.random() * 0.5);
      r.sz = sc * (0.8 + Math.random() * 0.5);
      r.age = 0;
      r.maxAge = 28 + Math.random() * 16;
      r.glow = 1;
    }

    // Concrete dust cloud
    for (let i = 0; i < 6; i++) {
      this.spawnMistPuff(
        origin,
        new THREE.Vector3(
          (Math.random() - 0.5) * 3.4,
          1.2 + Math.random() * 2.2,
          (Math.random() - 0.5) * 3.4
        ),
        0xb4bcc8,
        0.95 + Math.random() * 0.85,
        1.15 + Math.random() * 0.65,
        2.2
      );
    }
  }

  public spawnMistPuff(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    baseScale = 0.7,
    duration = 1.1,
    growth = 2.2
  ): void {
    const idx = this.mistCursor % MAX_MIST_PUFFS;
    this.mistCursor = (this.mistCursor + 1) % MAX_MIST_PUFFS;
    const m = this.mists[idx];
    m.active = true;
    m.px = origin.x;
    m.py = origin.y;
    m.pz = origin.z;
    m.vx = vel.x;
    m.vy = vel.y;
    m.vz = vel.z;
    m.age = 0;
    m.duration = duration;
    m.baseScale = baseScale;
    m.growth = growth;
    m.color.setHex(colorHex);
    this.mistMesh.setColorAt(idx, m.color);
    if (this.mistMesh.instanceColor) this.mistMesh.instanceColor.needsUpdate = true;
  }

  public spawnShellCasing(
    origin: THREE.Vector3,
    rightDir: THREE.Vector3,
    upDir: THREE.Vector3,
    forwardDir: THREE.Vector3,
    playerVel: { x: number; y: number; z: number }
  ): void {
    const idx = this.casingCursor % MAX_CASINGS;
    this.casingCursor = (this.casingCursor + 1) % MAX_CASINGS;
    this.initCasing(this.casings[idx], origin, rightDir, upDir, forwardDir, playerVel, 1.0);
  }

  public spawnShotgunHull(
    origin: THREE.Vector3,
    rightDir: THREE.Vector3,
    upDir: THREE.Vector3,
    forwardDir: THREE.Vector3,
    playerVel: { x: number; y: number; z: number }
  ): void {
    const idx = this.hullCursor % MAX_SHOTGUN_HULLS;
    this.hullCursor = (this.hullCursor + 1) % MAX_SHOTGUN_HULLS;
    this.initCasing(this.hulls[idx], origin, rightDir, upDir, forwardDir, playerVel, 1.25);
  }

  private initCasing(
    c: CasingInstance,
    origin: THREE.Vector3,
    rightDir: THREE.Vector3,
    upDir: THREE.Vector3,
    forwardDir: THREE.Vector3,
    playerVel: { x: number; y: number; z: number },
    speedMult: number
  ): void {
    c.active = true;
    c.resting = false;
    c.clinked = false;
    c.age = 0;
    c.px = origin.x;
    c.py = origin.y;
    c.pz = origin.z;

    const ejectSpeed = (2.4 + Math.random() * 1.1) * speedMult;
    const upSpeed = (1.5 + Math.random() * 0.8) * speedMult;
    c.vx = playerVel.x * 0.45 + rightDir.x * ejectSpeed + upDir.x * upSpeed - forwardDir.x * 0.4;
    c.vy = playerVel.y * 0.45 + rightDir.y * ejectSpeed + upDir.y * upSpeed;
    c.vz = playerVel.z * 0.45 + rightDir.z * ejectSpeed + upDir.z * upSpeed - forwardDir.z * 0.4;

    c.rx = Math.random() * Math.PI;
    c.ry = Math.random() * Math.PI;
    c.rz = Math.random() * Math.PI;
    c.avx = (Math.random() - 0.5) * 26;
    c.avy = (Math.random() - 0.5) * 26;
    c.avz = (Math.random() - 0.5) * 26;
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number, duration = 0.24): void {
    const idx = this.tracerCursor % MAX_TRACERS;
    this.tracerCursor = (this.tracerCursor + 1) % MAX_TRACERS;
    const t = this.tracers[idx];
    t.active = true;
    t.sx = start.x;
    t.sy = start.y;
    t.sz = start.z;
    t.ex = end.x;
    t.ey = end.y;
    t.ez = end.z;
    t.age = 0;
    t.duration = duration;
    t.color.setHex(colorHex);
  }

  public spawnImpactSparks(point: THREE.Vector3, normal: THREE.Vector3, count = 10): void {
    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor % MAX_SPARKS;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      const sp = this.sparks[idx];
      sp.active = true;
      sp.px = point.x + normal.x * 0.03;
      sp.py = point.y + normal.y * 0.03;
      sp.pz = point.z + normal.z * 0.03;
      const spd = 2.8 + Math.random() * 7.5;
      sp.vx = (normal.x + (Math.random() - 0.5) * 1.4) * spd;
      sp.vy = (normal.y + Math.random() * 0.9) * spd;
      sp.vz = (normal.z + (Math.random() - 0.5) * 1.4) * spd;
      sp.age = 0;
      sp.duration = 0.18 + Math.random() * 0.24;
      sp.scale = 0.7 + Math.random() * 1.1;
    }
  }

  public spawnSparks(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    _colorHex: number,
    count = 10
  ): void {
    this.spawnImpactSparks(point, normal, count);
  }

  public spawnResonancePickups(origin: THREE.Vector3, count: number): void {
    for (let i = 0; i < count; i++) {
      const idx = this.pickupCursor % MAX_PICKUPS;
      this.pickupCursor = (this.pickupCursor + 1) % MAX_PICKUPS;
      const p = this.pickups[idx];
      p.active = true;
      p.px = origin.x + (Math.random() - 0.5) * 0.7;
      p.py = Math.max(0.5, origin.y + 0.3);
      p.pz = origin.z + (Math.random() - 0.5) * 0.7;
      p.vx = (Math.random() - 0.5) * 5.2;
      p.vy = 3.4 + Math.random() * 2.6;
      p.vz = (Math.random() - 0.5) * 5.2;
      p.age = 0;
      p.value = 1;
    }
  }

  public spawnPrismCorePickup(origin: THREE.Vector3, count = 1): void {
    for (let i = 0; i < count; i++) {
      const idx = this.prismCoreCursor % MAX_PRISM_CORES;
      this.prismCoreCursor = (this.prismCoreCursor + 1) % MAX_PRISM_CORES;
      const c = this.prismCores[idx];
      c.active = true;
      c.px = origin.x + (Math.random() - 0.5) * 0.8;
      c.py = Math.max(0.9, origin.y + 0.45);
      c.pz = origin.z + (Math.random() - 0.5) * 0.8;
      c.vx = (Math.random() - 0.5) * 3.8;
      c.vy = 4.6 + Math.random() * 1.8;
      c.vz = (Math.random() - 0.5) * 3.8;
      c.age = 0;
    }
  }

  public spawnVoltArc(from: THREE.Vector3, to: THREE.Vector3, colorHex = 0xffd24c): void {
    const idx = this.voltArcCursor % MAX_VOLT_ARCS;
    this.voltArcCursor = (this.voltArcCursor + 1) % MAX_VOLT_ARCS;
    const arc = this.voltArcs[idx];
    arc.active = true;
    arc.age = 0;
    arc.duration = 0.24;
    arc.mat.color.setHex(colorHex);
    arc.mat.opacity = 1.0;

    const pos = arc.positions;
    for (let s = 0; s <= VOLT_ARC_SEGMENTS; s++) {
      const t = s / VOLT_ARC_SEGMENTS;
      const jitter = s === 0 || s === VOLT_ARC_SEGMENTS ? 0 : 0.34;
      pos[s * 3] = THREE.MathUtils.lerp(from.x, to.x, t) + (Math.random() - 0.5) * jitter;
      pos[s * 3 + 1] = THREE.MathUtils.lerp(from.y, to.y, t) + (Math.random() - 0.5) * jitter;
      pos[s * 3 + 2] = THREE.MathUtils.lerp(from.z, to.z, t) + (Math.random() - 0.5) * jitter;
    }
    const attr = arc.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
    arc.line.visible = true;
  }

  public spawnSurfaceDecal(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    kind: DecalKind,
    scaleMultiplier = 1.0
  ): void {
    const pool = this.decalPools[kind];
    const idx = pool.cursor % pool.capacity;
    pool.cursor = (pool.cursor + 1) % pool.capacity;
    pool.activeCount = Math.min(pool.capacity, pool.activeCount + 1);

    const offset = kind === 'explosion' || kind === 'cryo' ? 0.024 : 0.018;
    _dummy.position.set(
      point.x + normal.x * offset,
      point.y + normal.y * offset,
      point.z + normal.z * offset
    );
    _vecA.set(0, 0, 1);
    _quat.setFromUnitVectors(_vecA, normal);
    _dummy.quaternion.copy(_quat);
    _dummy.rotateZ(Math.random() * Math.PI * 2);

    const baseScale =
      kind === 'explosion'
        ? 6.4
        : kind === 'cryo'
          ? 8.5
          : kind === 'obsidian'
            ? 1.15
            : 0.95;
    const s = baseScale * scaleMultiplier * (0.85 + Math.random() * 0.35);
    _dummy.scale.set(s, s, 1);
    _dummy.updateMatrix();
    pool.mesh.setMatrixAt(idx, _dummy.matrix);
    pool.mesh.instanceMatrix.needsUpdate = true;
  }

  public clearDecals(): void {
    const kinds: DecalKind[] = ['concrete', 'obsidian', 'metal', 'explosion', 'cryo'];
    for (const kind of kinds) {
      const pool = this.decalPools[kind];
      for (let i = 0; i < pool.capacity; i++) {
        this.hideInstance(pool.mesh, i);
      }
      pool.cursor = 0;
      pool.activeCount = 0;
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public applyRadialImpulse(origin: THREE.Vector3, radius: number, strength: number): void {
    const rSq = radius * radius;
    const kickArray = (items: Array<{ active: boolean; resting: boolean; px: number; py: number; pz: number; vx: number; vy: number; vz: number; avx: number; avy: number; avz: number }>) => {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it.active) continue;
        const dx = it.px - origin.x;
        const dy = it.py - origin.y;
        const dz = it.pz - origin.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > rSq) continue;
        const dist = Math.sqrt(distSq) || 0.25;
        const falloff = 1 - dist / radius;
        const push = strength * falloff;
        it.resting = false;
        it.vx += (dx / dist) * push;
        it.vy += Math.max(2.6, (dy / dist) * push + push * 0.55);
        it.vz += (dz / dist) * push;
        it.avx += (Math.random() - 0.5) * 18 * falloff;
        it.avy += (Math.random() - 0.5) * 18 * falloff;
        it.avz += (Math.random() - 0.5) * 18 * falloff;
      }
    };

    kickArray(this.shards);
    kickArray(this.glassShards);
    kickArray(this.rubbleChunks);
    kickArray(this.casings);
    kickArray(this.hulls);
  }

  private updateDebrisArray(
    items: PhysicsDebris[],
    mesh: THREE.InstancedMesh,
    simDt: number,
    gravity: number,
    bounceDamp: number,
    updateColorGlow: boolean
  ): number {
    let activeCount = 0;
    let dirty = false;
    let colorsDirty = false;

    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      if (!s.active) continue;

      s.age += simDt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.hideInstance(mesh, i);
        dirty = true;
        continue;
      }

      activeCount++;
      if (!s.resting) {
        s.vy -= gravity * simDt;
        s.px += s.vx * simDt;
        s.py += s.vy * simDt;
        s.pz += s.vz * simDt;
        s.rx += s.avx * simDt;
        s.ry += s.avy * simDt;
        s.rz += s.avz * simDt;

        const floorY =
          Math.abs(s.px) < 4.5 && Math.abs(s.pz) < 4.5
            ? -1.55
            : Math.abs(s.px) > 15.8 && s.py > 3.8
              ? 4.28
              : 0.05;

        if (s.py <= floorY) {
          s.py = floorY;
          if (Math.abs(s.vy) > 1.05) {
            s.vy = -s.vy * bounceDamp;
            s.vx *= 0.72;
            s.vz *= 0.72;
            s.avx *= 0.65;
            s.avy *= 0.65;
            s.avz *= 0.65;
          } else {
            s.vy = 0;
            s.vx *= 0.84;
            s.vz *= 0.84;
            if (s.vx * s.vx + s.vz * s.vz < 0.04) {
              s.resting = true;
            }
          }
        }

        if (s.px > 28.8 || s.px < -28.8) {
          s.px = Math.sign(s.px) * 28.8;
          s.vx *= -0.5;
        }
        if (s.pz > 28.8 || s.pz < -28.8) {
          s.pz = Math.sign(s.pz) * 28.8;
          s.vz *= -0.5;
        }

        _dummy.position.set(s.px, s.py, s.pz);
        _dummy.rotation.set(s.rx, s.ry, s.rz);
        const fade = s.age > s.maxAge - 2 ? Math.max(0.01, (s.maxAge - s.age) / 2) : 1;
        _dummy.scale.set(s.sx * fade, s.sy * fade, s.sz * fade);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        dirty = true;
      } else if (s.age > s.maxAge - 2) {
        const fade = Math.max(0.01, (s.maxAge - s.age) / 2);
        _dummy.position.set(s.px, s.py, s.pz);
        _dummy.rotation.set(s.rx, s.ry, s.rz);
        _dummy.scale.set(s.sx * fade, s.sy * fade, s.sz * fade);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        dirty = true;
      }

      if (updateColorGlow) {
        const nextGlow = Math.max(0.32, Math.exp(-s.age * 0.7));
        if (Math.abs(nextGlow - s.glow) > 0.03) {
          s.glow = nextGlow;
          _color.copy(s.baseColor).multiplyScalar(0.55 + s.glow * 0.95);
          mesh.setColorAt(i, _color);
          colorsDirty = true;
        }
      }
    }

    if (dirty) mesh.instanceMatrix.needsUpdate = true;
    if (colorsDirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return activeCount;
  }

  private updateCasingArray(
    items: CasingInstance[],
    mesh: THREE.InstancedMesh,
    simDt: number,
    gravity: number,
    isShotgunHull: boolean
  ): number {
    let activeCount = 0;
    let dirty = false;

    for (let i = 0; i < items.length; i++) {
      const c = items[i];
      if (!c.active) continue;
      c.age += simDt;
      if (c.age > 16) {
        c.active = false;
        this.hideInstance(mesh, i);
        dirty = true;
        continue;
      }
      activeCount++;
      if (!c.resting) {
        c.vy -= gravity * simDt;
        c.px += c.vx * simDt;
        c.py += c.vy * simDt;
        c.pz += c.vz * simDt;
        c.rx += c.avx * simDt;
        c.ry += c.avy * simDt;
        c.rz += c.avz * simDt;

        const floorY = Math.abs(c.px) > 15.8 && c.py > 3.9 ? 4.23 : 0.02;
        if (c.py <= floorY) {
          c.py = floorY;
          if (!c.clinked) {
            c.clinked = true;
            this.audio.playShellClink(0.85, { x: c.px, y: c.py, z: c.pz }, isShotgunHull);
          }
          if (Math.abs(c.vy) > 0.7) {
            c.vy = -c.vy * 0.44;
            c.vx *= 0.68;
            c.vz *= 0.68;
            c.avx *= 0.6;
            c.avy *= 0.6;
            c.avz *= 0.6;
          } else {
            c.vy = 0;
            c.resting = true;
          }
        }
        _dummy.position.set(c.px, c.py, c.pz);
        _dummy.rotation.set(c.rx, c.ry, c.rz);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        dirty = true;
      }
    }

    if (dirty) mesh.instanceMatrix.needsUpdate = true;
    return activeCount;
  }

  public update(
    simDt: number,
    playerPos: { x: number; y: number; z: number },
    onPickupCollected: (value: number) => void,
    onPrismCoreCollected?: () => void
  ): {
    activeShards: number;
    activeDebrisAndGlass: number;
    activeCasings: number;
    activeTracers: number;
    activeDecals: number;
  } {
    const gravity = 20.5;
    const activeShards = this.updateDebrisArray(this.shards, this.shardMesh, simDt, gravity, 0.42, true);
    const activeGlass = this.updateDebrisArray(this.glassShards, this.glassMesh, simDt, gravity * 0.92, 0.36, false);
    const activeRubble = this.updateDebrisArray(this.rubbleChunks, this.rubbleMesh, simDt, gravity * 1.08, 0.28, false);
    const activeBrass = this.updateCasingArray(this.casings, this.casingMesh, simDt, gravity, false);
    const activeHulls = this.updateCasingArray(this.hulls, this.hullMesh, simDt, gravity, true);

    // Update bullet tracers
    let activeTracers = 0;
    let tracersDirty = false;
    let tracerColorsDirty = false;
    for (let i = 0; i < MAX_TRACERS; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.age += simDt;
      if (t.age >= t.duration) {
        t.active = false;
        this.hideInstance(this.tracerMesh, i);
        tracersDirty = true;
        continue;
      }
      activeTracers++;
      const lifeRatio = 1 - t.age / t.duration;
      _vecA.set(t.sx, t.sy, t.sz);
      _vecB.set(t.ex, t.ey, t.ez);
      const dist = Math.max(0.05, _vecA.distanceTo(_vecB));
      _dummy.position.lerpVectors(_vecA, _vecB, 0.5);
      _vecB.sub(_vecA).normalize();
      _quat.setFromUnitVectors(_up, _vecB);
      _dummy.quaternion.copy(_quat);
      const radiusScale = Math.max(0.15, lifeRatio * 1.4);
      _dummy.scale.set(radiusScale, dist, radiusScale);
      _dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, _dummy.matrix);
      _color.copy(t.color).multiplyScalar(lifeRatio);
      this.tracerMesh.setColorAt(i, _color);
      tracersDirty = true;
      tracerColorsDirty = true;
    }
    if (tracersDirty) this.tracerMesh.instanceMatrix.needsUpdate = true;
    if (tracerColorsDirty && this.tracerMesh.instanceColor) {
      this.tracerMesh.instanceColor.needsUpdate = true;
    }

    // Update impact sparks
    let sparksDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      sp.age += simDt;
      if (sp.age >= sp.duration) {
        sp.active = false;
        this.hideInstance(this.sparkMesh, i);
        sparksDirty = true;
        continue;
      }
      sp.vy -= gravity * 0.7 * simDt;
      sp.px += sp.vx * simDt;
      sp.py += sp.vy * simDt;
      sp.pz += sp.vz * simDt;
      const life = 1 - sp.age / sp.duration;
      _dummy.position.set(sp.px, sp.py, sp.pz);
      _vecA.set(sp.vx, sp.vy, sp.vz).normalize();
      _quat.setFromUnitVectors(_up, _vecA);
      _dummy.quaternion.copy(_quat);
      _dummy.scale.set(sp.scale * life, sp.scale * life, sp.scale * life * 1.6);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      sparksDirty = true;
    }
    if (sparksDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // Update mist / dust puffs
    let mistDirty = false;
    for (let i = 0; i < MAX_MIST_PUFFS; i++) {
      const m = this.mists[i];
      if (!m.active) continue;
      m.age += simDt;
      if (m.age >= m.duration) {
        m.active = false;
        this.hideInstance(this.mistMesh, i);
        mistDirty = true;
        continue;
      }
      const drag = Math.exp(-2.2 * simDt);
      m.vx *= drag;
      m.vy *= drag;
      m.vz *= drag;
      m.px += m.vx * simDt;
      m.py = Math.max(0.14, m.py + m.vy * simDt);
      m.pz += m.vz * simDt;
      const t = m.age / m.duration;
      const envelope = t < 0.2 ? t / 0.2 : Math.max(0.01, 1 - (t - 0.2) / 0.8);
      const sc = m.baseScale * (1 + t * m.growth) * envelope;
      _dummy.position.set(m.px, m.py, m.pz);
      _dummy.rotation.set(m.age * 0.8 + i, m.age * 0.5, 0);
      _dummy.scale.set(sc, sc * 0.72, sc);
      _dummy.updateMatrix();
      this.mistMesh.setMatrixAt(i, _dummy.matrix);
      mistDirty = true;
    }
    if (mistDirty) this.mistMesh.instanceMatrix.needsUpdate = true;

    // Update magnetic Resonance Shard pickups
    let pickupsDirty = false;
    for (let i = 0; i < MAX_PICKUPS; i++) {
      const p = this.pickups[i];
      if (!p.active) continue;
      p.age += simDt;

      const dx = playerPos.x - p.px;
      const dy = playerPos.y + 1.0 - p.py;
      const dz = playerPos.z - p.pz;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq < 1.35 * 1.35) {
        p.active = false;
        this.hideInstance(this.pickupMesh, i);
        pickupsDirty = true;
        this.audio.playResonancePickup();
        onPickupCollected(p.value);
        continue;
      }

      if (distSq < 12 * 12) {
        const dist = Math.sqrt(distSq) || 1;
        const pull = 22.0 * (1 - dist / 12) + 8.0;
        p.vx += (dx / dist) * pull * simDt * 3.5;
        p.vy += (dy / dist) * pull * simDt * 3.5;
        p.vz += (dz / dist) * pull * simDt * 3.5;
        p.vx *= 0.92;
        p.vy *= 0.92;
        p.vz *= 0.92;
      } else {
        p.vy -= 14 * simDt;
        p.vx *= 0.96;
        p.vz *= 0.96;
      }

      p.px += p.vx * simDt;
      p.py += p.vy * simDt;
      p.pz += p.vz * simDt;
      const minFloor = 0.45 + Math.sin(p.age * 4.2 + i) * 0.1;
      if (p.py < minFloor) {
        p.py = minFloor;
        p.vy = Math.max(0, p.vy);
      }

      _dummy.position.set(p.px, p.py, p.pz);
      _dummy.rotation.set(0.3, p.age * 3.2 + i, 0.2);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.pickupMesh.setMatrixAt(i, _dummy.matrix);
      pickupsDirty = true;
    }
    if (pickupsDirty) this.pickupMesh.instanceMatrix.needsUpdate = true;

    // Update Rare Prism Core Pickups (spinning cyan-gold octahedron + tall beacon beam + magnetic pull)
    let coresDirty = false;
    for (let i = 0; i < MAX_PRISM_CORES; i++) {
      const c = this.prismCores[i];
      if (!c.active) continue;
      c.age += simDt;

      const dx = playerPos.x - c.px;
      const dy = playerPos.y + 1.1 - c.py;
      const dz = playerPos.z - c.pz;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq < 1.85 * 1.85) {
        c.active = false;
        this.hideInstance(this.prismCoreMesh, i);
        this.hideInstance(this.prismBeamMesh, i);
        coresDirty = true;
        this.audio.playPrismCorePickup();
        onPrismCoreCollected?.();
        continue;
      }

      if (distSq < 14.5 * 14.5) {
        const dist = Math.sqrt(distSq) || 1;
        const pull = 20.0 * (1 - dist / 14.5) + 7.5;
        c.vx += (dx / dist) * pull * simDt * 3.2;
        c.vy += (dy / dist) * pull * simDt * 3.2;
        c.vz += (dz / dist) * pull * simDt * 3.2;
        c.vx *= 0.92;
        c.vy *= 0.92;
        c.vz *= 0.92;
      } else {
        c.vy -= 13.5 * simDt;
        c.vx *= 0.95;
        c.vz *= 0.95;
      }

      c.px += c.vx * simDt;
      c.py += c.vy * simDt;
      c.pz += c.vz * simDt;
      const minFloor = 0.85 + Math.sin(c.age * 3.6 + i) * 0.18;
      if (c.py < minFloor) {
        c.py = minFloor;
        c.vy = Math.max(0, c.vy);
      }

      _dummy.position.set(c.px, c.py, c.pz);
      _dummy.rotation.set(0.25, c.age * 2.8 + i, 0.35);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.prismCoreMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(c.px, c.py + 2.0, c.pz);
      _dummy.rotation.set(0, c.age * 1.4, 0);
      const pulse = 0.85 + Math.sin(c.age * 7.0) * 0.2;
      _dummy.scale.set(pulse, 1, pulse);
      _dummy.updateMatrix();
      this.prismBeamMesh.setMatrixAt(i, _dummy.matrix);
      coresDirty = true;
    }
    if (coresDirty) {
      this.prismCoreMesh.instanceMatrix.needsUpdate = true;
      this.prismBeamMesh.instanceMatrix.needsUpdate = true;
    }

    // Update 3D Volt-Arc Chain-Lightning Bolts
    for (let i = 0; i < MAX_VOLT_ARCS; i++) {
      const arc = this.voltArcs[i];
      if (!arc.active) continue;
      arc.age += simDt;
      if (arc.age >= arc.duration) {
        arc.active = false;
        arc.line.visible = false;
      } else {
        arc.mat.opacity = Math.max(0, 1 - arc.age / arc.duration);
      }
    }

    const totalDecals =
      this.decalPools.concrete.activeCount +
      this.decalPools.obsidian.activeCount +
      this.decalPools.metal.activeCount +
      this.decalPools.explosion.activeCount +
      this.decalPools.cryo.activeCount;

    return {
      activeShards,
      activeDebrisAndGlass: activeGlass + activeRubble,
      activeCasings: activeBrass + activeHulls,
      activeTracers,
      activeDecals: totalDecals,
    };
  }

  public dispose(): void {
    const meshes = [
      this.shardMesh,
      this.glassMesh,
      this.rubbleMesh,
      this.casingMesh,
      this.hullMesh,
      this.tracerMesh,
      this.sparkMesh,
      this.mistMesh,
      this.pickupMesh,
      this.prismCoreMesh,
      this.prismBeamMesh,
      this.decalPools.concrete.mesh,
      this.decalPools.obsidian.mesh,
      this.decalPools.metal.mesh,
      this.decalPools.explosion.mesh,
      this.decalPools.cryo.mesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mat.dispose());
      } else {
        m.material.dispose();
      }
    }
    for (const arc of this.voltArcs) {
      this.sceneRef.remove(arc.line);
      arc.line.geometry.dispose();
      arc.mat.dispose();
    }
  }
}
