import * as THREE from 'three';
import type { EnemyHitZone, EnemyType } from '../../types/game';
import type { ProceduralTextureLibrary } from '../../engine/ProceduralTextures';
import { ENEMY_ARCHETYPES, type EnemyArchetypeConfig } from './EnemyTypes';
import type { CoverNode, NavVec3 } from './NavigationGrid';

export type EnemyAIState =
  | 'advance'
  | 'seek_cover'
  | 'in_cover'
  | 'peek_fire'
  | 'flank'
  | 'dash_charge'
  | 'dashing'
  | 'sniper_lock'
  | 'staggered'
  | 'kamikaze';

export interface EnemySharedResources {
  textures: ProceduralTextureLibrary;
  isSoftwareGl: boolean;
  obsidianGeo: {
    boxSmall: THREE.BoxGeometry;
    boxMed: THREE.BoxGeometry;
    octa: THREE.OctahedronGeometry;
    cyl: THREE.CylinderGeometry;
  };
}

export class EnemyEntity {
  public readonly id: string;
  public readonly type: EnemyType;
  public readonly config: EnemyArchetypeConfig;

  public readonly root: THREE.Group;
  public readonly torsoGroup: THREE.Group;
  public readonly headMesh: THREE.Mesh;
  public readonly hitMeshes: THREE.Object3D[] = [];

  // Archetype-specific rig handles
  private legL: THREE.Object3D | null = null;
  private legR: THREE.Object3D | null = null;
  private detachableArmor: THREE.Object3D | null = null;
  private weaponMuzzleLocal = new THREE.Vector3(0.32, 1.35, 0.55);

  // AEGIS-V Riot Shield & Capacitor Core
  public shieldIntact = false;
  public shieldCoreHp = 0;
  public shieldCoreMaxHp = 0;
  private shieldGroup: THREE.Group | null = null;
  private shieldCoreMat: THREE.MeshStandardMaterial | null = null;

  // SPECTER-9 3D Volumetric Targeting Laser
  private laserBeamMesh: THREE.Mesh | null = null;
  private laserBeamMat: THREE.MeshBasicMaterial | null = null;
  public sniperLockTimer = 0; // 0..1.4s
  public sniperPulseAcc = 0;

  // STALKER-X Phase-Dash Hologram Clones
  public dashTarget = new THREE.Vector3();
  public dashDir = new THREE.Vector3();
  public dashTimer = 0;
  public dashHitApplied = false;
  private bladeL: THREE.Object3D | null = null;
  private bladeR: THREE.Object3D | null = null;
  private afterimageMeshes: THREE.Mesh[] = [];
  private afterimageTimer = 0;

  // WASP-DRONE Fins & Kamikaze
  private finGroup: THREE.Group | null = null;
  public kamikazeTriggered = false;
  private hoverPhase = Math.random() * Math.PI * 2;
  private hoverAltitude = 3.4 + Math.random() * 2.4;

  // OBELISK-WARDEN 3 Rotating Shield Nodes & 2 Resonance Tether Beams
  public orbiterHp: number[] = [];
  public orbiterMaxHp = 0;
  private orbiterMeshes: THREE.Mesh[] = [];
  private orbiterGroup: THREE.Group | null = null;
  private tetherBeams: THREE.Mesh[] = [];
  public tetheredAllyIds: string[] = [];

  // Shared Overshield Aura (when tethered by Warden)
  public tetheredByWarden = false;
  private overshieldRing: THREE.Mesh | null = null;

  // Dynamic Combat State
  public hp: number;
  public maxHp: number;
  public alive = true;
  public state: EnemyAIState = 'advance';
  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  public yaw = 0;

  public path: NavVec3[] = [];
  public pathIndex = 0;
  public repathTimer = 0;
  public assignedCover: CoverNode | null = null;
  public coverStayTimer = 0;
  public flankSign: -1 | 1 = Math.random() < 0.5 ? -1 : 1;

  public attackCooldown = 0.7 + Math.random() * 0.9;
  public burstRemaining = 0;
  public burstSubTimer = 0;
  public hasAttackToken = false;

  public cryoTimer = 0;
  public cryoChillTimer = 0; // Phase 4 Cryo-Lattice Core (40% slow + 35% bonus damage)
  public enemyLevel = 1;
  public damageScale = 1.0;
  public isBossOverride = false;
  public customCodeName: string | null = null;
  public bossSubtitle: string | null = null;
  public bossAccent: 'crimson' | 'cyan' | 'gold' = 'crimson';
  private thermalHighlight = false;
  public staggerTimer = 0;
  public hitFlashTimer = 0;
  public hitFlinchTimer = 0;
  public armorDetached = false;
  public lastDamagedTime = -999;

  private stridePhase = Math.random() * Math.PI * 2;
  private crouchAmount = 0;

  // Materials owned by this entity so hit-flash / cryo-tint / damage states work independently
  private bodyMat: THREE.MeshStandardMaterial;
  private crystalMat: THREE.MeshStandardMaterial;
  private baseBodyHex: number;
  private baseCrystalHex: number;
  private disposablesGeo: THREE.BufferGeometry[] = [];
  private disposablesMat: THREE.Material[] = [];

  constructor(
    id: string,
    type: EnemyType,
    spawnPos: NavVec3,
    hpScale: number,
    textures: ProceduralTextureLibrary,
    isSoftwareGl: boolean,
    enemyLevel = 1,
    damageScale = 1.0,
    bossOverride?: {
      codeName: string;
      subtitle: string;
      scale?: number;
      accentHex?: number;
    }
  ) {
    this.id = id;
    this.type = type;
    this.config = ENEMY_ARCHETYPES[type];
    this.enemyLevel = enemyLevel;
    this.damageScale = damageScale;
    this.maxHp = Math.round(this.config.maxHp * hpScale);
    this.hp = this.maxHp;

    if (bossOverride) {
      this.isBossOverride = true;
      this.customCodeName = bossOverride.codeName;
      this.bossSubtitle = bossOverride.subtitle;
      this.bossAccent =
        bossOverride.accentHex === 0x00f0ff
          ? 'cyan'
          : bossOverride.accentHex === 0xffb800
            ? 'gold'
            : 'crimson';
    }

    this.root = new THREE.Group();
    this.position.set(spawnPos.x, spawnPos.y, spawnPos.z);
    this.root.position.copy(this.position);
    if (bossOverride?.scale && bossOverride.scale !== 1) {
      this.root.scale.setScalar(bossOverride.scale);
    }

    this.torsoGroup = new THREE.Group();
    this.root.add(this.torsoGroup);

    const gunmetalTex = textures.getTextureSet('gunmetal');
    const crystalTex = textures.getTextureSet('crystal');

    this.baseBodyHex =
      type === 'obelisk_warden'
        ? 0x171b24
        : type === 'aegis_v'
          ? 0x202633
          : type === 'specter_9'
            ? 0x1b202b
            : 0x242b38;
    this.baseCrystalHex = bossOverride?.accentHex ?? this.config.accentHex;

    this.bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.baseBodyHex,
        map: gunmetalTex.map,
        bumpMap: gunmetalTex.bumpMap,
        bumpScale: 0.025,
        roughnessMap: gunmetalTex.roughnessMap,
        roughness: 0.34,
        metalness: 0.84,
        emissive: new THREE.Color(0x0b1018),
        emissiveIntensity: 0.25,
      })
    );

    this.crystalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.baseCrystalHex,
        map: crystalTex.map,
        bumpMap: crystalTex.bumpMap,
        bumpScale: 0.035,
        roughness: 0.16,
        metalness: 0.32,
        emissive: new THREE.Color(this.baseCrystalHex),
        emissiveIntensity: 1.85,
      })
    );

    this.headMesh = this.buildArchetypeMesh(isSoftwareGl);

    // Overshield tether halo ring (visible only when tethered by OBELISK-WARDEN)
    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb800,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    this.overshieldRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(this.config.radius * 1.45, 0.032, 6, 16)),
      ringMat
    );
    this.overshieldRing.rotation.x = Math.PI / 2;
    this.overshieldRing.position.y = this.type === 'wasp_drone' ? 0 : 1.15;
    this.overshieldRing.visible = false;
    this.root.add(this.overshieldRing);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposablesGeo.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposablesMat.push(m);
    return m;
  }

  private registerHitMesh(mesh: THREE.Mesh, hitZone: EnemyHitZone, orbiterIndex?: number): void {
    mesh.userData = {
      enemyId: this.id,
      enemyType: this.type,
      hitZone,
      orbiterIndex,
      surfaceMaterial: hitZone === 'shield' || hitZone === 'orbiter_node' ? 'CRYSTAL' : 'METAL',
    };
    this.hitMeshes.push(mesh);
  }

  private buildArchetypeMesh(isSoftwareGl: boolean): THREE.Mesh {
    const cast = !isSoftwareGl;

    if (this.type === 'striker_01') {
      // Legs
      const legGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.84, 0.22));
      const legL = new THREE.Mesh(legGeo, this.bodyMat);
      legL.position.set(-0.18, 0.42, 0);
      legL.castShadow = cast;
      this.registerHitMesh(legL, 'body');
      const legR = new THREE.Mesh(legGeo, this.bodyMat);
      legR.position.set(0.18, 0.42, 0);
      legR.castShadow = cast;
      this.registerHitMesh(legR, 'body');
      this.root.add(legL, legR);
      this.legL = legL;
      this.legR = legR;

      // Angular obsidian torso + crimson crystalline chest plates
      const chest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.56, 0.68, 0.34)), this.bodyMat);
      chest.position.set(0, 1.18, 0);
      chest.castShadow = cast;
      this.registerHitMesh(chest, 'body');
      this.torsoGroup.add(chest);

      const corePlate = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.18, 0)), this.crystalMat);
      corePlate.scale.set(1.2, 1.1, 0.48);
      corePlate.position.set(0, 1.24, 0.18);
      this.torsoGroup.add(corePlate);

      // Detachable shoulder pauldron (flies off at <50% HP)
      const pauldron = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.28, 0.34)), this.bodyMat);
      pauldron.position.set(-0.38, 1.4, 0);
      pauldron.rotation.z = 0.22;
      this.torsoGroup.add(pauldron);
      this.detachableArmor = pauldron;

      // Slit-visor tactical head (2.2x crit)
      const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.32)), this.bodyMat);
      head.position.set(0, 1.69, 0.02);
      head.castShadow = cast;
      this.registerHitMesh(head, 'head');
      const visor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.26, 0.07, 0.06)), this.crystalMat);
      visor.position.set(0, 0.02, 0.15);
      head.add(visor);
      this.torsoGroup.add(head);

      // Right-arm kinetic burst rifle
      const rifle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, 0.14, 0.78)), this.bodyMat);
      rifle.position.set(0.36, 1.22, 0.32);
      const barrelGlow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.04, 0.35)), this.crystalMat);
      barrelGlow.position.set(0, 0.04, 0.2);
      rifle.add(barrelGlow);
      this.torsoGroup.add(rifle);
      this.weaponMuzzleLocal.set(0.36, 1.25, 0.78);
      return head;
    }

    if (this.type === 'aegis_v') {
      // Heavy Armored Phalanx (2.15m tall)
      this.shieldIntact = true;
      this.shieldCoreMaxHp = this.config.shieldCoreHp;
      this.shieldCoreHp = this.config.shieldCoreHp;

      const legGeo = this.trackGeo(new THREE.BoxGeometry(0.26, 0.96, 0.3));
      const legL = new THREE.Mesh(legGeo, this.bodyMat);
      legL.position.set(-0.24, 0.48, 0);
      legL.castShadow = cast;
      this.registerHitMesh(legL, 'body');
      const legR = new THREE.Mesh(legGeo, this.bodyMat);
      legR.position.set(0.24, 0.48, 0);
      legR.castShadow = cast;
      this.registerHitMesh(legR, 'body');
      this.root.add(legL, legR);
      this.legL = legL;
      this.legR = legR;

      const torso = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.82, 0.88, 0.52)), this.bodyMat);
      torso.position.set(0, 1.38, 0);
      torso.castShadow = cast;
      this.registerHitMesh(torso, 'body');
      this.torsoGroup.add(torso);

      // Exposed Glowing Crimson Back Reactor (2.5x flanking crit!)
      const backReactorMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff1e42,
          emissive: new THREE.Color(0xff1e42),
          emissiveIntensity: 2.3,
          roughness: 0.14,
        })
      );
      const backReactor = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.56, 6)),
        backReactorMat
      );
      backReactor.position.set(0, 1.44, -0.34);
      this.registerHitMesh(backReactor, 'back_reactor');
      this.torsoGroup.add(backReactor);

      const pauldron = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.46)), this.bodyMat);
      pauldron.position.set(0.52, 1.66, 0);
      this.torsoGroup.add(pauldron);
      this.detachableArmor = pauldron;

      // Armored helm
      const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.32, 0.3, 0.34)), this.bodyMat);
      head.position.set(0, 1.98, 0.04);
      head.castShadow = cast;
      this.registerHitMesh(head, 'head');
      const visor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.07, 0.06)), this.crystalMat);
      visor.position.set(0, 0.01, 0.16);
      head.add(visor);
      this.torsoGroup.add(head);

      // Right-arm heavy scatter cannon
      const cannon = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.2, 0.22, 0.85)), this.bodyMat);
      cannon.position.set(0.52, 1.28, 0.36);
      this.torsoGroup.add(cannon);
      this.weaponMuzzleLocal.set(0.52, 1.28, 0.85);

      // Massive Left-Arm Translucent Crimson-Obsidian Prism Riot Shield + Gold Capacitor Core
      const shieldGroup = new THREE.Group();
      shieldGroup.position.set(-0.22, 1.18, 0.56);
      const shieldMat = this.trackMat(
        new THREE.MeshPhysicalMaterial({
          color: 0x3b1220,
          emissive: new THREE.Color(0x881028),
          emissiveIntensity: 0.65,
          roughness: 0.14,
          metalness: 0.45,
          transparent: true,
          opacity: 0.82,
          clearcoat: 1.0,
        })
      );
      const shieldPlate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.18, 1.72, 0.12)), shieldMat);
      shieldPlate.castShadow = cast;
      this.registerHitMesh(shieldPlate, 'shield');
      shieldGroup.add(shieldPlate);

      // Gold Shield Capacitor Core inset in center of shield
      const coreMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffb800,
          emissive: new THREE.Color(0xffb800),
          emissiveIntensity: 2.6,
          roughness: 0.12,
        })
      );
      this.shieldCoreMat = coreMat;
      const shieldCore = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.24, 0)), coreMat);
      shieldCore.scale.set(1.0, 1.25, 0.55);
      shieldCore.position.set(0, 0.06, 0.09);
      this.registerHitMesh(shieldCore, 'shield_core');
      shieldGroup.add(shieldCore);

      this.torsoGroup.add(shieldGroup);
      this.shieldGroup = shieldGroup;
      return head;
    }

    if (this.type === 'stalker_x') {
      // Low hunched reverse-jointed cyber-crystalline assassin
      const legGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.78, 0.18));
      const legL = new THREE.Mesh(legGeo, this.bodyMat);
      legL.position.set(-0.2, 0.39, -0.05);
      legL.rotation.x = 0.25;
      this.registerHitMesh(legL, 'body');
      const legR = new THREE.Mesh(legGeo, this.bodyMat);
      legR.position.set(0.2, 0.39, -0.05);
      legR.rotation.x = 0.25;
      this.registerHitMesh(legR, 'body');
      this.root.add(legL, legR);
      this.legL = legL;
      this.legR = legR;

      const torso = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.46, 0.56, 0.36)), this.bodyMat);
      torso.position.set(0, 0.98, 0.1);
      torso.rotation.x = 0.34;
      torso.castShadow = cast;
      this.registerHitMesh(torso, 'body');
      this.torsoGroup.add(torso);

      const spine = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.16, 0)), this.crystalMat);
      spine.scale.set(0.7, 1.9, 0.7);
      spine.position.set(0, 1.15, -0.1);
      this.torsoGroup.add(spine);
      this.detachableArmor = spine;

      // Predatory angular head
      const head = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.2, 0)), this.bodyMat);
      head.scale.set(0.95, 0.85, 1.35);
      head.position.set(0, 1.36, 0.28);
      this.registerHitMesh(head, 'head');
      const eyes = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.06, 0.08)), this.crystalMat);
      eyes.position.set(0, 0.01, 0.16);
      head.add(eyes);
      this.torsoGroup.add(head);

      // Dual serrated crimson crystal forearm blades
      const bladeGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.14, 0.86));
      const bladeL = new THREE.Mesh(bladeGeo, this.crystalMat);
      bladeL.position.set(-0.36, 0.96, 0.48);
      bladeL.rotation.y = 0.18;
      const bladeR = new THREE.Mesh(bladeGeo, this.crystalMat);
      bladeR.position.set(0.36, 0.96, 0.48);
      bladeR.rotation.y = -0.18;
      this.torsoGroup.add(bladeL, bladeR);
      this.bladeL = bladeL;
      this.bladeR = bladeR;

      // 3 translucent crimson hologram afterimages for Phase-Dash trails
      const holoMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff1e42,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const holoGeo = this.trackGeo(new THREE.OctahedronGeometry(0.42, 0));
      for (let i = 0; i < 3; i++) {
        const holo = new THREE.Mesh(holoGeo, holoMat);
        holo.scale.set(0.85, 1.7, 0.85);
        holo.visible = false;
        this.afterimageMeshes.push(holo);
      }

      this.weaponMuzzleLocal.set(0, 1.0, 0.65);
      return head;
    }

    if (this.type === 'specter_9') {
      // Tall slender asymmetric sniper (2.0m)
      const legGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.96, 0.16));
      const legL = new THREE.Mesh(legGeo, this.bodyMat);
      legL.position.set(-0.15, 0.48, 0);
      this.registerHitMesh(legL, 'body');
      const legR = new THREE.Mesh(legGeo, this.bodyMat);
      legR.position.set(0.15, 0.48, 0);
      this.registerHitMesh(legR, 'body');
      this.root.add(legL, legR);
      this.legL = legL;
      this.legR = legR;

      const torso = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.44, 0.72, 0.28)), this.bodyMat);
      torso.position.set(0, 1.32, 0);
      torso.castShadow = cast;
      this.registerHitMesh(torso, 'body');
      this.torsoGroup.add(torso);

      const cloakFin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.36, 0.68, 0.06)), this.bodyMat);
      cloakFin.position.set(-0.26, 1.48, -0.14);
      cloakFin.rotation.z = 0.14;
      this.torsoGroup.add(cloakFin);
      this.detachableArmor = cloakFin;

      // Oversized optical sniper head
      const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.3, 0.34)), this.bodyMat);
      head.position.set(0, 1.84, 0.04);
      this.registerHitMesh(head, 'head');
      const monoEye = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 8)), this.crystalMat);
      monoEye.rotation.x = Math.PI / 2;
      monoEye.position.set(0.04, 0.02, 0.17);
      head.add(monoEye);
      this.torsoGroup.add(head);

      // Twin-barrel electromagnetic sniper rifle
      const rifle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.14, 1.42)), this.bodyMat);
      rifle.position.set(0.28, 1.46, 0.56);
      const railCore = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.04, 0.05, 1.25)), this.crystalMat);
      railCore.position.set(0, 0.03, 0.1);
      rifle.add(railCore);
      this.torsoGroup.add(rifle);
      this.weaponMuzzleLocal.set(0.28, 1.48, 1.28);

      // 3D Volumetric Crimson Targeting Laser Beam (unit length along +Z, scaled dynamically!)
      const laserGeo = this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.0, 6));
      laserGeo.rotateX(Math.PI / 2);
      laserGeo.translate(0, 0, 0.5);
      this.laserBeamMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xff1e42,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      this.laserBeamMesh = new THREE.Mesh(laserGeo, this.laserBeamMat);
      this.laserBeamMesh.visible = false;
      return head;
    }

    if (this.type === 'wasp_drone') {
      // Hovering obsidian octahedron + 4 articulated crystal stabilizer fins
      const hull = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.42, 0)), this.bodyMat);
      hull.scale.set(1.1, 0.78, 1.25);
      hull.castShadow = cast;
      this.registerHitMesh(hull, 'body');
      this.torsoGroup.add(hull);

      const eye = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.22, 0)), this.crystalMat);
      eye.position.set(0, 0.02, 0.44);
      this.registerHitMesh(eye, 'head');
      this.torsoGroup.add(eye);

      const finGroup = new THREE.Group();
      const finGeo = this.trackGeo(new THREE.BoxGeometry(0.54, 0.06, 0.16));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
        const fin = new THREE.Mesh(finGeo, this.crystalMat);
        fin.position.set(Math.cos(a) * 0.56, 0.12, Math.sin(a) * 0.56);
        fin.rotation.y = -a;
        finGroup.add(fin);
      }
      this.torsoGroup.add(finGroup);
      this.finGroup = finGroup;
      this.detachableArmor = finGroup.children[0] ?? null;

      this.weaponMuzzleLocal.set(0, -0.1, 0.52);
      return eye;
    }

    // OBELISK-WARDEN (Tier 3 Elite Resonance Commander / Mini-Boss — 3.1m levitating monolith)
    const monolithBody = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.88, 0)), this.bodyMat);
    monolithBody.scale.set(0.82, 1.85, 0.82);
    monolithBody.position.set(0, 1.9, 0);
    monolithBody.castShadow = cast;
    this.registerHitMesh(monolithBody, 'body');
    this.torsoGroup.add(monolithBody);

    // Architectural obsidian crown collar
    const crown = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.92, 0.08, 6, 6)), this.bodyMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(0, 2.75, 0);
    this.torsoGroup.add(crown);
    this.detachableArmor = crown;

    // Central glowing Prism Heart (2.5x crit when orbiters are broken)
    const heart = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.38, 0)), this.crystalMat);
    heart.scale.set(0.9, 1.35, 0.9);
    heart.position.set(0, 1.95, 0.55);
    this.registerHitMesh(heart, 'head');
    this.torsoGroup.add(heart);

    // 3 Detached Rotating Crystalline Shield Orbiter Nodes
    this.orbiterMaxHp = this.config.orbiterNodeHp;
    this.orbiterHp = [this.orbiterMaxHp, this.orbiterMaxHp, this.orbiterMaxHp];
    this.orbiterGroup = new THREE.Group();
    this.orbiterGroup.position.set(0, 1.95, 0);
    const orbGeo = this.trackGeo(new THREE.OctahedronGeometry(0.34, 0));
    const orbMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffb800,
        emissive: new THREE.Color(0xffb800),
        emissiveIntensity: 2.2,
        roughness: 0.14,
        metalness: 0.3,
      })
    );
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const orb = new THREE.Mesh(orbGeo, orbMat.clone());
      this.trackMat(orb.material as THREE.Material);
      orb.scale.set(0.75, 1.5, 0.75);
      orb.position.set(Math.cos(a) * 1.48, 0, Math.sin(a) * 1.48);
      this.registerHitMesh(orb, 'orbiter_node', i);
      this.orbiterGroup.add(orb);
      this.orbiterMeshes.push(orb);
    }
    this.torsoGroup.add(this.orbiterGroup);

    // 2 Golden Resonance Tether Beams (world-space meshes added by EnemyManager)
    const tetherGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.0, 6));
    tetherGeo.rotateX(Math.PI / 2);
    tetherGeo.translate(0, 0, 0.5);
    const tetherMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffb800,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    for (let i = 0; i < 2; i++) {
      const beam = new THREE.Mesh(tetherGeo, tetherMat);
      beam.visible = false;
      this.tetherBeams.push(beam);
    }

    this.weaponMuzzleLocal.set(0, 1.95, 0.9);
    return heart;
  }

  public getWorldExtras(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    if (this.laserBeamMesh) out.push(this.laserBeamMesh);
    for (const h of this.afterimageMeshes) out.push(h);
    for (const t of this.tetherBeams) out.push(t);
    return out;
  }

  public getMuzzleWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    out.copy(this.weaponMuzzleLocal);
    this.root.localToWorld(out);
    return out;
  }

  public getCenterWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    const yOff = this.type === 'wasp_drone' ? 0 : this.config.height * 0.55;
    return out.set(this.position.x, this.position.y + yOff, this.position.z);
  }

  public getActiveOrbiterCount(): number {
    let count = 0;
    for (let i = 0; i < this.orbiterHp.length; i++) {
      if (this.orbiterHp[i] > 0) count++;
    }
    return count;
  }

  public getShieldBarRatio(): number {
    if (this.type === 'aegis_v' && this.shieldCoreMaxHp > 0) {
      return this.shieldIntact ? Math.max(0, this.shieldCoreHp / this.shieldCoreMaxHp) : 0;
    }
    if (this.type === 'obelisk_warden' && this.orbiterMaxHp > 0) {
      const sum = this.orbiterHp.reduce((a, b) => a + Math.max(0, b), 0);
      return sum / (this.orbiterMaxHp * 3);
    }
    return this.tetheredByWarden ? 1 : 0;
  }

  public shatterAegisShield(): void {
    this.shieldIntact = false;
    this.shieldCoreHp = 0;
    if (this.shieldGroup) this.shieldGroup.visible = false;
    this.staggerTimer = 2.5;
    this.state = 'staggered';
    this.hitFlinchTimer = 0.4;
  }

  public damageOrbiter(index: number, damage: number): { destroyed: boolean; allBroken: boolean; worldPos: THREE.Vector3 } {
    const pos = new THREE.Vector3();
    if (index < 0 || index >= this.orbiterHp.length || this.orbiterHp[index] <= 0) {
      return { destroyed: false, allBroken: this.getActiveOrbiterCount() === 0, worldPos: this.getCenterWorldPos(pos) };
    }
    this.orbiterMeshes[index].getWorldPosition(pos);
    this.orbiterHp[index] = Math.max(0, this.orbiterHp[index] - damage);
    const destroyed = this.orbiterHp[index] <= 0;
    if (destroyed) {
      this.orbiterMeshes[index].visible = false;
    }
    const allBroken = this.getActiveOrbiterCount() === 0;
    if (allBroken) {
      this.staggerTimer = 1.6;
    }
    return { destroyed, allBroken, worldPos: pos };
  }

  public updateLaserBeam(visible: boolean, from: THREE.Vector3, to: THREE.Vector3, progress: number): void {
    if (!this.laserBeamMesh || !this.laserBeamMat) return;
    this.laserBeamMesh.visible = visible && this.alive;
    if (!visible || !this.alive) return;
    const dist = Math.max(0.2, from.distanceTo(to));
    this.laserBeamMesh.position.copy(from);
    this.laserBeamMesh.lookAt(to);
    const isFinalFlash = progress >= 0.82;
    const radiusScale = isFinalFlash ? 2.4 : 0.7 + progress * 0.9;
    this.laserBeamMesh.scale.set(radiusScale, radiusScale, dist);
    this.laserBeamMat.color.setHex(isFinalFlash ? 0xffffff : 0xff1e42);
    this.laserBeamMat.opacity = isFinalFlash ? 0.95 : 0.45 + progress * 0.45;
  }

  public updateTetherBeams(targets: Array<THREE.Vector3 | null>): void {
    if (this.tetherBeams.length === 0) return;
    const origin = new THREE.Vector3(this.position.x, this.position.y + 2.75, this.position.z);
    for (let i = 0; i < this.tetherBeams.length; i++) {
      const beam = this.tetherBeams[i];
      const tgt = targets[i];
      if (!this.alive || !tgt) {
        beam.visible = false;
        continue;
      }
      beam.visible = true;
      beam.position.copy(origin);
      beam.lookAt(tgt);
      beam.scale.set(1, 1, Math.max(0.2, origin.distanceTo(tgt)));
    }
  }

  public hideAfterimages(): void {
    for (const h of this.afterimageMeshes) h.visible = false;
  }

  public triggerHitFeedback(nowSec: number): boolean {
    this.hitFlashTimer = 0.075;
    this.hitFlinchTimer = 0.14;
    this.lastDamagedTime = nowSec;

    if (!this.armorDetached && this.hp <= this.maxHp * 0.5) {
      this.armorDetached = true;
      if (this.detachableArmor) this.detachableArmor.visible = false;
      return true; // signal EnemyManager to pop armor shards
    }
    return false;
  }

  public setThermalHighlight(active: boolean): void {
    this.thermalHighlight = active;
  }

  public updateVisuals(simDt: number, elapsed: number, moveSpeed: number): void {
    if (!this.alive) return;

    const cryoSpeed = this.cryoTimer > 0 ? 0.15 : this.cryoChillTimer > 0 ? 0.6 : 1.0;

    // Position & Facing
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    // Hit flash (75ms crisp emissive rim pulse), Thermal Resonance Optics, & Cryo frost tint
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - simDt);
      this.bodyMat.emissive.setHex(0xffffff);
      this.bodyMat.emissiveIntensity = 2.6;
      this.crystalMat.emissive.setHex(0xffffff);
      this.crystalMat.emissiveIntensity = 3.2;
    } else if (this.thermalHighlight) {
      // C3 Thermal Resonance Optics / Thermal Recon Optic: high-contrast fiery silhouette & crit core glow!
      this.bodyMat.color.setHex(0x4a2016);
      this.bodyMat.emissive.setHex(0xff5a18);
      this.bodyMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 12) * 0.22;
      this.crystalMat.color.setHex(0xffc438);
      this.crystalMat.emissive.setHex(0xff7414);
      this.crystalMat.emissiveIntensity = 3.4;
    } else if (this.cryoTimer > 0) {
      this.bodyMat.color.setHex(0x88f4ff);
      this.bodyMat.emissive.setHex(0x18b8ff);
      this.bodyMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 8) * 0.2;
      this.crystalMat.color.setHex(0x70f8ff);
      this.crystalMat.emissive.setHex(0x00e8ff);
      this.crystalMat.emissiveIntensity = 2.1;
    } else if (this.cryoChillTimer > 0) {
      this.bodyMat.color.setHex(0x4c788e);
      this.bodyMat.emissive.setHex(0x0d7fa8);
      this.bodyMat.emissiveIntensity = 0.65;
      this.crystalMat.color.setHex(0x52e6ff);
      this.crystalMat.emissive.setHex(0x00c8ff);
      this.crystalMat.emissiveIntensity = 2.1;
    } else {
      this.bodyMat.color.setHex(this.baseBodyHex);
      this.bodyMat.emissive.setHex(this.tetheredByWarden ? 0x664400 : 0x0b1018);
      this.bodyMat.emissiveIntensity = this.tetheredByWarden ? 0.72 : 0.25;
      if (this.type === 'wasp_drone' && this.kamikazeTriggered) {
        const strobe = Math.sin(elapsed * 28) > 0;
        this.crystalMat.color.setHex(strobe ? 0xffffff : 0xff1e42);
        this.crystalMat.emissive.setHex(strobe ? 0xffffff : 0xff1e42);
        this.crystalMat.emissiveIntensity = 3.6;
      } else {
        this.crystalMat.color.setHex(this.baseCrystalHex);
        this.crystalMat.emissive.setHex(this.baseCrystalHex);
        this.crystalMat.emissiveIntensity = this.state === 'dash_charge' ? 3.5 : 1.85;
      }
    }

    // Overshield tether ring pulse
    if (this.overshieldRing) {
      this.overshieldRing.visible = this.tetheredByWarden;
      if (this.tetheredByWarden) {
        this.overshieldRing.rotation.z = elapsed * 2.2;
      }
    }

    // Torso recoil flinch & crouch cover animation
    if (this.hitFlinchTimer > 0) {
      this.hitFlinchTimer = Math.max(0, this.hitFlinchTimer - simDt);
    }
    const targetCrouch = this.state === 'in_cover' ? 1 : 0;
    this.crouchAmount += (targetCrouch - this.crouchAmount) * Math.min(1, simDt * 8);
    const flinchRot = this.hitFlinchTimer > 0 ? -(this.hitFlinchTimer / 0.14) * 0.24 : 0;
    const staggerRot = this.staggerTimer > 0 ? Math.sin(elapsed * 14) * 0.14 - 0.22 : 0;
    this.torsoGroup.rotation.x = flinchRot + staggerRot + (moveSpeed > 2.5 ? 0.08 : 0);
    this.torsoGroup.position.y = -this.crouchAmount * 0.36;

    // Bipedal stride cycle
    if (this.legL && this.legR) {
      if (moveSpeed > 0.35 && this.staggerTimer <= 0) {
        this.stridePhase += simDt * moveSpeed * 1.95 * cryoSpeed;
        const swing = Math.sin(this.stridePhase) * (this.type === 'aegis_v' ? 0.34 : 0.55);
        this.legL.rotation.x = swing;
        this.legR.rotation.x = -swing;
      } else {
        this.legL.rotation.x *= 0.85;
        this.legR.rotation.x *= 0.85;
      }
    }

    // Archetype-specific kinetic animations
    if (this.type === 'aegis_v' && this.shieldCoreMat && this.shieldIntact) {
      const dmgRatio = 1 - this.shieldCoreHp / Math.max(1, this.shieldCoreMaxHp);
      this.shieldCoreMat.emissiveIntensity = 2.2 + dmgRatio * 2.4 + Math.sin(elapsed * 10) * 0.35;
    }

    if (this.type === 'stalker_x') {
      if (this.bladeL && this.bladeR) {
        const slash = this.state === 'dashing' ? Math.sin(elapsed * 26) * 0.8 : 0;
        this.bladeL.rotation.x = slash;
        this.bladeR.rotation.x = -slash;
      }
      if (this.state === 'dashing' || this.state === 'dash_charge') {
        this.afterimageTimer += simDt;
        if (this.afterimageTimer >= 0.06) {
          this.afterimageTimer = 0;
          for (let i = this.afterimageMeshes.length - 1; i > 0; i--) {
            this.afterimageMeshes[i].position.copy(this.afterimageMeshes[i - 1].position);
            this.afterimageMeshes[i].visible = this.afterimageMeshes[i - 1].visible;
          }
          if (this.afterimageMeshes[0]) {
            this.afterimageMeshes[0].position.set(this.position.x, this.position.y + 0.95, this.position.z);
            this.afterimageMeshes[0].visible = true;
          }
        }
      } else {
        this.hideAfterimages();
      }
    }

    if (this.type === 'wasp_drone') {
      if (this.finGroup) {
        this.finGroup.rotation.y += simDt * (this.kamikazeTriggered ? 16 : 6.5) * cryoSpeed;
      }
      this.torsoGroup.rotation.z = Math.sin(elapsed * 3.2 + this.hoverPhase) * 0.16;
    }

    if (this.type === 'obelisk_warden') {
      this.torsoGroup.position.y = Math.sin(elapsed * 1.8) * 0.24;
      if (this.orbiterGroup) {
        this.orbiterGroup.rotation.y += simDt * 1.45 * cryoSpeed;
        for (let i = 0; i < this.orbiterMeshes.length; i++) {
          const m = this.orbiterMeshes[i];
          if (!m.visible) continue;
          m.rotation.y -= simDt * 2.4 * cryoSpeed;
          m.position.y = Math.sin(elapsed * 2.8 + i * 2.1) * 0.28;
        }
      }
    }
  }

  public getHoverTargetAltitude(): number {
    return this.hoverAltitude;
  }

  public dispose(): void {
    for (const g of this.disposablesGeo) g.dispose();
    for (const m of this.disposablesMat) m.dispose();
  }
}
