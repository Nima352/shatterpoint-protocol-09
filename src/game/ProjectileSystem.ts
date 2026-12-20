import * as THREE from 'three';
import type { AudioEngine } from '../engine/AudioEngine';
import type { ObjectPools } from '../engine/ObjectPools';

interface CanisterEntity {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  bounces: number;
  fuseTimer: number;
  age: number;
  trailTimer: number;
  active: boolean;
}

interface ShockwaveEntity {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  light: THREE.PointLight;
  age: number;
  duration: number;
  maxRadius: number;
  active: boolean;
}

interface RailBeamEntity {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  helixMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

interface ResetPulseEntity {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

const SHOCKWAVE_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SHOCKWAVE_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float fresnel = pow(1.0 - abs(dot(N, V)), 2.25);
    float ripple = 0.5 + 0.5 * sin(vLocalPos.y * 16.0 - uProgress * 22.0);
    float fade = pow(max(0.0, 1.0 - uProgress), 1.45);
    vec3 col = mix(uColorA, uColorB, fresnel * 0.7 + ripple * 0.3);
    float alpha = (fresnel * 0.85 + 0.14 * ripple) * fade;
    gl_FragColor = vec4(col * (1.35 + fresnel * 1.4), alpha);
  }
`;

const _raycaster = new THREE.Raycaster();
const _stepVec = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _normalMat = new THREE.Matrix3();
const _worldNormal = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

export class ProjectileSystem {
  private scene: THREE.Scene;
  private audio: AudioEngine;
  private pools: ObjectPools;

  private canisters: CanisterEntity[] = [];
  private shockwaves: ShockwaveEntity[] = [];
  private railBeams: RailBeamEntity[] = [];
  private resetPulses: ResetPulseEntity[] = [];

  private canisterShellGeo: THREE.CylinderGeometry;
  private canisterRingGeo: THREE.TorusGeometry;
  private shockwaveGeo: THREE.SphereGeometry;
  private darkMetalMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, audio: AudioEngine, pools: ObjectPools) {
    this.scene = scene;
    this.audio = audio;
    this.pools = pools;

    this.canisterShellGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.24, 6);
    this.canisterRingGeo = new THREE.TorusGeometry(0.092, 0.016, 6, 6);
    this.shockwaveGeo = new THREE.SphereGeometry(1.0, 22, 16);
    this.darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x1d232d,
      roughness: 0.34,
      metalness: 0.86,
    });

    // Pre-allocate shockwave pool (6 concurrent shockwaves)
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHOCKWAVE_VERT,
        fragmentShader: SHOCKWAVE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uProgress: { value: 1 },
          uColorA: { value: new THREE.Color(0xff1e42) },
          uColorB: { value: new THREE.Color(0xffb800) },
        },
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);

      const light = new THREE.PointLight(0xff5522, 0, 18, 1.6);
      light.visible = false;
      this.scene.add(light);

      this.shockwaves.push({
        mesh,
        mat,
        light,
        age: 0,
        duration: 0.38,
        maxRadius: 6.5,
        active: false,
      });
    }
  }

  public launchCanister(origin: THREE.Vector3, direction: THREE.Vector3): void {
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.canisterShellGeo, this.darkMetalMat);
    body.rotation.x = Math.PI / 2;
    group.add(body);

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff3b1f,
      emissive: new THREE.Color(0xff1e42),
      emissiveIntensity: 2.6,
      roughness: 0.18,
    });
    const ringF = new THREE.Mesh(this.canisterRingGeo, coreMat);
    ringF.position.z = 0.05;
    const ringB = new THREE.Mesh(this.canisterRingGeo, coreMat);
    ringB.position.z = -0.05;
    group.add(ringF, ringB);

    group.position.copy(origin);
    this.scene.add(group);

    const launchSpeed = 27.5;
    const vel = direction.clone().normalize().multiplyScalar(launchSpeed);
    vel.y += 3.6;

    this.canisters.push({
      group,
      coreMat,
      pos: origin.clone(),
      vel,
      bounces: 0,
      fuseTimer: -1,
      age: 0,
      trailTimer: 0,
      active: true,
    });
  }

  public spawnShockwave(
    origin: THREE.Vector3,
    maxRadius: number,
    colorAHex: number,
    colorBHex: number,
    duration = 0.38
  ): void {
    let slot = this.shockwaves.find((s) => !s.active);
    if (!slot) slot = this.shockwaves[0];

    slot.active = true;
    slot.age = 0;
    slot.duration = duration;
    slot.maxRadius = maxRadius;
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uColorA.value.setHex(colorAHex);
    slot.mat.uniforms.uColorB.value.setHex(colorBHex);
    slot.mesh.position.copy(origin);
    slot.mesh.scale.setScalar(0.25);
    slot.mesh.visible = true;

    slot.light.color.setHex(colorBHex);
    slot.light.position.set(origin.x, origin.y + 0.6, origin.z);
    slot.light.intensity = 60;
    slot.light.visible = true;
  }

  public spawnRailBeam(start: THREE.Vector3, end: THREE.Vector3, chargeLevel: number): void {
    const group = new THREE.Group();
    const diff = end.clone().sub(start);
    const length = Math.max(0.5, diff.length());
    const dir = diff.clone().normalize();

    // Inner bright ionized plasma cylinder
    const coreRadius = 0.022 + chargeLevel * 0.028;
    const coreGeo = new THREE.CylinderGeometry(coreRadius, coreRadius, length, 6, 1, true);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xb8fbff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.set(0, length * 0.5, 0);
    group.add(coreMesh);

    // Outer corkscrew electromagnetic helix spiral
    const pts: THREE.Vector3[] = [];
    const turns = Math.max(4, Math.min(22, Math.floor(length * 0.65)));
    const steps = Math.max(24, Math.min(84, turns * 6));
    const spiralRadius = 0.075 + chargeLevel * 0.065;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = t * turns * Math.PI * 2;
      const taper = Math.sin(t * Math.PI);
      const r = spiralRadius * (0.35 + 0.65 * taper);
      pts.push(new THREE.Vector3(Math.cos(angle) * r, t * length, Math.sin(angle) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const helixGeo = new THREE.TubeGeometry(curve, steps, 0.016, 4, false);
    const helixMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const helixMesh = new THREE.Mesh(helixGeo, helixMat);
    group.add(helixMesh);

    group.position.copy(start);
    _quat.setFromUnitVectors(_up, dir);
    group.quaternion.copy(_quat);
    this.scene.add(group);

    this.railBeams.push({
      group,
      coreMat,
      helixMat,
      age: 0,
      duration: 1.2,
    });
  }

  public spawnResetScanPulse(origin: THREE.Vector3): void {
    const geo = new THREE.RingGeometry(0.85, 1.0, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(origin.x, 0.16, origin.z);
    this.scene.add(mesh);
    this.resetPulses.push({ mesh, mat, age: 0, duration: 1.15 });
  }

  public update(
    simDt: number,
    shootableMeshes: THREE.Object3D[],
    onCanisterDetonate: (pos: THREE.Vector3, surfaceNormal: THREE.Vector3) => void
  ): void {
    const gravity = 21.0;

    // 1. Update launched Prism-Arc canisters
    for (let i = this.canisters.length - 1; i >= 0; i--) {
      const c = this.canisters[i];
      c.age += simDt;
      c.vel.y -= gravity * simDt;

      // Spin canister in flight
      c.group.rotation.x += simDt * 10;
      c.group.rotation.z += simDt * 7;

      // Glowing comet trail
      c.trailTimer += simDt;
      if (c.trailTimer >= 0.025) {
        c.trailTimer = 0;
        this.pools.spawnMistPuff(
          c.pos,
          new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.5, (Math.random() - 0.5) * 0.8),
          c.fuseTimer > 0 ? 0xffb800 : 0xff2b4f,
          0.32,
          0.34,
          1.4
        );
      }

      // Fuse countdown after first bounce
      if (c.fuseTimer > 0) {
        c.fuseTimer -= simDt;
        const blink = Math.sin(c.age * 45) > 0 ? 4.2 : 1.0;
        c.coreMat.emissive.setHex(0xffb800);
        c.coreMat.emissiveIntensity = blink;
        if (c.fuseTimer <= 0) {
          this.detonateCanister(i, new THREE.Vector3(0, 1, 0), onCanisterDetonate);
          continue;
        }
      }

      // Raycast step along velocity to avoid tunneling
      _stepVec.copy(c.vel).multiplyScalar(simDt);
      const stepDist = _stepVec.length();
      if (stepDist > 0.001) {
        _dirVec.copy(_stepVec).divideScalar(stepDist);
        _raycaster.set(c.pos, _dirVec);
        _raycaster.far = stepDist + 0.14;
        const hits = _raycaster.intersectObjects(shootableMeshes, false);

        let hitValid: THREE.Intersection | null = null;
        for (const h of hits) {
          if (h.object.visible && (!h.object.parent || h.object.parent.visible)) {
            hitValid = h;
            break;
          }
        }

        if (hitValid) {
          const ud = hitValid.object.userData as {
            targetId?: string;
            enemyId?: string;
            destructibleType?: string;
          };

          _worldNormal.set(0, 1, 0);
          if (hitValid.face) {
            _normalMat.getNormalMatrix(hitValid.object.matrixWorld);
            _worldNormal.copy(hitValid.face.normal).applyMatrix3(_normalMat).normalize();
          }

          c.pos.copy(hitValid.point).addScaledVector(_worldNormal, 0.1);

          // Direct hit on crystal construct, enemy combatant, or Cryo Tank -> Instant detonation!
          const isDirectEntity =
            Boolean(ud.targetId) || Boolean(ud.enemyId) || ud.destructibleType === 'cryo';
          if (isDirectEntity || c.bounces >= 1) {
            this.detonateCanister(i, _worldNormal.clone(), onCanisterDetonate);
            continue;
          } else {
            // Bounce once off concrete/obsidian/metal with metallic clank + 0.55s armed fuse
            c.bounces++;
            c.fuseTimer = 0.55;
            c.vel.reflect(_worldNormal).multiplyScalar(0.52);
            this.audio.playGrenadeBounce({ x: c.pos.x, y: c.pos.y, z: c.pos.z });
            this.pools.spawnImpactSparks(hitValid.point, _worldNormal, 7);
          }
        } else {
          c.pos.add(_stepVec);
        }
      }

      // Failsafe floor / max age
      if (c.pos.y < 0.08 && Math.abs(c.pos.x) >= 4.5 && Math.abs(c.pos.z) >= 4.5) {
        c.pos.y = 0.08;
        if (c.bounces === 0) {
          c.bounces = 1;
          c.fuseTimer = 0.55;
          c.vel.y = Math.abs(c.vel.y) * 0.48;
          c.vel.x *= 0.65;
          c.vel.z *= 0.65;
          this.audio.playGrenadeBounce({ x: c.pos.x, y: c.pos.y, z: c.pos.z });
        } else {
          this.detonateCanister(i, new THREE.Vector3(0, 1, 0), onCanisterDetonate);
          continue;
        }
      }

      c.group.position.copy(c.pos);

      if (c.age > 5.0) {
        this.detonateCanister(i, new THREE.Vector3(0, 1, 0), onCanisterDetonate);
      }
    }

    // 2. Update Shockwave Spheres
    for (const s of this.shockwaves) {
      if (!s.active) continue;
      s.age += simDt;
      const t = Math.min(1, s.age / s.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      s.mesh.scale.setScalar(0.35 + eased * s.maxRadius);
      s.mat.uniforms.uProgress.value = t;
      s.light.intensity = Math.max(0, 60 * (1 - t) * (1 - t));
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
        s.light.visible = false;
      }
    }

    // 3. Update Lingering Rail-Lance Corkscrew Beams
    for (let i = this.railBeams.length - 1; i >= 0; i--) {
      const b = this.railBeams[i];
      b.age += simDt;
      const t = Math.min(1, b.age / b.duration);
      const fade = Math.pow(1 - t, 1.5);
      b.coreMat.opacity = 0.95 * fade;
      b.helixMat.opacity = 0.88 * fade;
      b.group.rotateY(simDt * 4.5);
      if (t >= 1) {
        this.scene.remove(b.group);
        b.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
          }
        });
        b.coreMat.dispose();
        b.helixMat.dispose();
        this.railBeams.splice(i, 1);
      }
    }

    // 4. Update Arena Reset Scan Pulses
    for (let i = this.resetPulses.length - 1; i >= 0; i--) {
      const p = this.resetPulses[i];
      p.age += simDt;
      const t = Math.min(1, p.age / p.duration);
      const radius = 1.2 + (1 - Math.pow(1 - t, 2.2)) * 38.0;
      p.mesh.scale.set(radius, 1, radius);
      p.mat.opacity = 0.85 * (1 - t);
      if (t >= 1) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mat.dispose();
        this.resetPulses.splice(i, 1);
      }
    }
  }

  private detonateCanister(
    index: number,
    normal: THREE.Vector3,
    onCanisterDetonate: (pos: THREE.Vector3, surfaceNormal: THREE.Vector3) => void
  ): void {
    const c = this.canisters[index];
    const detPos = c.pos.clone();
    this.scene.remove(c.group);
    c.coreMat.dispose();
    this.canisters.splice(index, 1);

    this.spawnShockwave(detPos, 6.2, 0xff1e42, 0xffb800, 0.36);
    onCanisterDetonate(detPos, normal);
  }

  public clearAll(): void {
    for (const c of this.canisters) {
      this.scene.remove(c.group);
      c.coreMat.dispose();
    }
    this.canisters.length = 0;
  }

  public dispose(): void {
    this.clearAll();
    this.canisterShellGeo.dispose();
    this.canisterRingGeo.dispose();
    this.shockwaveGeo.dispose();
    this.darkMetalMat.dispose();

    for (const s of this.shockwaves) {
      this.scene.remove(s.mesh);
      this.scene.remove(s.light);
      s.mat.dispose();
    }
    for (const b of this.railBeams) {
      this.scene.remove(b.group);
      b.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      b.coreMat.dispose();
      b.helixMat.dispose();
    }
    for (const p of this.resetPulses) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mat.dispose();
    }
  }
}
