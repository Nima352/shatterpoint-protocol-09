import * as THREE from 'three';
import type { WeaponId } from '../types/game';
import type { WeaponUpgradeState } from '../types/progression';
import type { ProceduralTextureLibrary } from '../engine/ProceduralTextures';
import { ATTACHMENTS } from './rpg/WeaponForgeData';
import { WEAPON_CONFIGS } from './rules';

export interface WeaponRig {
  weaponId: WeaponId;
  root: THREE.Group;
  slideOrBolt: THREE.Object3D;
  magazine: THREE.Object3D;
  muzzlePoint: THREE.Object3D;
  ejectPoint: THREE.Object3D;
  muzzleFlashMesh: THREE.Mesh;
  ammoCanvas: HTMLCanvasElement;
  ammoCtx: CanvasRenderingContext2D;
  ammoTex: THREE.CanvasTexture;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
  slideRestZ: number;
  magRestY: number;
  // Special animated parts
  pumpForend?: THREE.Object3D;
  pumpRestZ?: number;
  railCoilMats?: THREE.MeshStandardMaterial[];
  drumGroup?: THREE.Group;
  drumCanisters?: THREE.Object3D[];
  // Phase 4: Dynamic visual attachments & Resonance Core tinting
  coreAccentMats: THREE.MeshStandardMaterial[];
  defaultCoreHex: number;
  muzzleBaseZ: number;
  attachments: {
    barrelStandard?: THREE.Object3D;
    barrelSuppressor: THREE.Object3D;
    barrelCompensator: THREE.Object3D;
    opticFactory?: THREE.Object3D;
    opticReflex: THREE.Object3D;
    opticThermal: THREE.Object3D;
    magQuick: THREE.Object3D;
    magExtended: THREE.Object3D;
  };
  applyLoadoutVisuals: (equipped: WeaponUpgradeState['equipped']) => void;
}

export interface WeaponBuilderContext {
  rigs: Record<WeaponId, WeaponRig>;
  dispose: () => void;
}

export function buildAllWeaponRigs(textures?: ProceduralTextureLibrary): WeaponBuilderContext {
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const texturesToDispose: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometriesToDispose.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materialsToDispose.push(mat);
    return mat;
  };

  const gunmetalTex = textures?.getTextureSet('gunmetal');
  const gripTex = textures?.getTextureSet('carbonGrip');

  const gunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: gunmetalTex ? 0xffffff : 0x3b424d,
      map: gunmetalTex?.map ?? null,
      bumpMap: gunmetalTex?.bumpMap ?? null,
      bumpScale: 0.015,
      roughnessMap: gunmetalTex?.roughnessMap ?? null,
      roughness: 0.34,
      metalness: 0.86,
    })
  );

  const darkAlloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1f27,
      roughness: 0.56,
      metalness: 0.65,
    })
  );

  const matteSuppressorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x12151b,
      roughness: 0.72,
      metalness: 0.42,
    })
  );

  const gripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: gripTex ? 0xffffff : 0x181b21,
      map: gripTex?.map ?? null,
      bumpMap: gripTex?.bumpMap ?? null,
      bumpScale: 0.025,
      roughnessMap: gripTex?.roughnessMap ?? null,
      roughness: 0.82,
      metalness: 0.14,
    })
  );

  const chromeBarrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8c2d0,
      roughness: 0.18,
      metalness: 0.96,
    })
  );

  const cyanStaticMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: new THREE.Color(0x00f0ff),
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  const thermalLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a1e,
      emissive: new THREE.Color(0xff4518),
      emissiveIntensity: 2.4,
      roughness: 0.14,
      metalness: 0.45,
    })
  );

  const reflexGlassMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const makeCoreAccentMat = (defaultHex: number) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: defaultHex,
        emissive: new THREE.Color(defaultHex),
        emissiveIntensity: 2.3,
        roughness: 0.2,
        metalness: 0.15,
      })
    );

  const createDiegeticAmmoScreen = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    texturesToDispose.push(tex);
    const mat = trackMat(new THREE.MeshBasicMaterial({ map: tex }));
    return { canvas, ctx, tex, mat };
  };

  const createMuzzleFlashMesh = (colorHex: number, scale = 1.0): THREE.Mesh => {
    const geo = trackGeo(new THREE.OctahedronGeometry(0.068 * scale, 0));
    geo.scale(0.85, 0.85, 2.4);
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    return mesh;
  };

  // --- Shared Procedural 3D Attachment Builders ---

  const buildBarrelAttachments = (
    muzzleY: number,
    barrelTipZ: number,
    radius: number,
    coreMat: THREE.MeshStandardMaterial
  ) => {
    // 1. Cylindrical matte-black Tac-Suppressor with machined flutes
    const barrelSuppressor = new THREE.Group();
    const supLen = Math.max(0.14, radius * 8.5);
    const supBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 1.45, radius * 1.45, supLen, 14)),
      matteSuppressorMat
    );
    supBody.rotation.x = Math.PI / 2;
    supBody.position.set(0, muzzleY, barrelTipZ - supLen * 0.45);
    const supCollar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 1.58, radius * 1.58, 0.018, 12)),
      gunmetalMat
    );
    supCollar.rotation.x = Math.PI / 2;
    supCollar.position.set(0, muzzleY, barrelTipZ - 0.01);
    const supRing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 1.5, radius * 1.5, 0.008, 12)),
      coreMat
    );
    supRing.rotation.x = Math.PI / 2;
    supRing.position.set(0, muzzleY, barrelTipZ - supLen * 0.72);
    barrelSuppressor.add(supBody, supCollar, supRing);
    barrelSuppressor.visible = false;

    // 2. Angular Vented Kinetic Compensator
    const barrelCompensator = new THREE.Group();
    const cW = radius * 2.75;
    const cH = radius * 2.55;
    const cL = Math.max(0.085, radius * 4.8);
    const compMain = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cW, cH, cL)), gunmetalMat);
    compMain.position.set(0, muzzleY, barrelTipZ - cL * 0.45);
    const compTopFin = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cW * 0.55, cH * 0.32, cL * 0.85)),
      darkAlloyMat
    );
    compTopFin.position.set(0, muzzleY + cH * 0.52, barrelTipZ - cL * 0.48);
    const compVentL = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.004, cH * 0.45, cL * 0.55)),
      coreMat
    );
    compVentL.position.set(-cW * 0.52, muzzleY, barrelTipZ - cL * 0.48);
    const compVentR = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.004, cH * 0.45, cL * 0.55)),
      coreMat
    );
    compVentR.position.set(cW * 0.52, muzzleY, barrelTipZ - cL * 0.48);
    barrelCompensator.add(compMain, compTopFin, compVentL, compVentR);
    barrelCompensator.visible = false;

    return { barrelSuppressor, barrelCompensator, supLen, compLen: cL };
  };

  const buildOpticAttachments = (mountY: number, mountZ: number, scale = 1.0) => {
    // 1. Open-Frame Prism Reflex Sight (cyan holographic emitter)
    const opticReflex = new THREE.Group();
    opticReflex.position.set(0, mountY, mountZ);
    const rBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.044 * scale, 0.012 * scale, 0.072 * scale)),
      darkAlloyMat
    );
    const rLeft = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.006 * scale, 0.036 * scale, 0.018 * scale)),
      gunmetalMat
    );
    rLeft.position.set(-0.02 * scale, 0.022 * scale, 0);
    const rRight = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.006 * scale, 0.036 * scale, 0.018 * scale)),
      gunmetalMat
    );
    rRight.position.set(0.02 * scale, 0.022 * scale, 0);
    const rTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.046 * scale, 0.006 * scale, 0.018 * scale)),
      gunmetalMat
    );
    rTop.position.set(0, 0.041 * scale, 0);
    const rGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.034 * scale, 0.03 * scale)),
      reflexGlassMat
    );
    rGlass.position.set(0, 0.023 * scale, 0);
    const rDot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.004 * scale, 0.004 * scale, 0.004 * scale)),
      cyanStaticMat
    );
    rDot.position.set(0, 0.023 * scale, 0);
    opticReflex.add(rBase, rLeft, rRight, rTop, rGlass, rDot);
    opticReflex.visible = false;

    // 2. Armored Digital Thermal Recon Box-Optic
    const opticThermal = new THREE.Group();
    opticThermal.position.set(0, mountY, mountZ);
    const tBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.048 * scale, 0.014 * scale, 0.115 * scale)),
      darkAlloyMat
    );
    const tBox = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.052 * scale, 0.048 * scale, 0.105 * scale)),
      gunmetalMat
    );
    tBox.position.set(0, 0.03 * scale, -0.004 * scale);
    const tPod = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.018 * scale, 0.026 * scale, 0.072 * scale)),
      darkAlloyMat
    );
    tPod.position.set(0.032 * scale, 0.032 * scale, -0.008 * scale);
    const tFrontLens = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.036 * scale, 0.03 * scale, 0.006 * scale)),
      thermalLensMat
    );
    tFrontLens.position.set(0, 0.03 * scale, -0.058 * scale);
    const tRearEye = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.034 * scale, 0.026 * scale, 0.006 * scale)),
      thermalLensMat
    );
    tRearEye.position.set(0, 0.03 * scale, 0.05 * scale);
    const tTopStrip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.024 * scale, 0.005 * scale, 0.08 * scale)),
      thermalLensMat
    );
    tTopStrip.position.set(0, 0.056 * scale, -0.005 * scale);
    opticThermal.add(tBase, tBox, tPod, tFrontLens, tRearEye, tTopStrip);
    opticThermal.visible = false;

    return { opticReflex, opticThermal };
  };

  const buildMagazineAttachments = (
    parentMag: THREE.Object3D,
    coreMat: THREE.MeshStandardMaterial,
    baseOffsetY: number,
    scale = 1.0
  ) => {
    // 1. Quick-Eject Skeletonized Pull-Loop
    const magQuick = new THREE.Group();
    magQuick.position.set(0, baseOffsetY, 0);
    const qPlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.048 * scale, 0.016 * scale, 0.072 * scale)),
      coreMat
    );
    const qLoopL = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.008 * scale, 0.032 * scale, 0.012 * scale)),
      darkAlloyMat
    );
    qLoopL.position.set(-0.018 * scale, -0.022 * scale, 0);
    const qLoopR = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.008 * scale, 0.032 * scale, 0.012 * scale)),
      darkAlloyMat
    );
    qLoopR.position.set(0.018 * scale, -0.022 * scale, 0);
    const qLoopBottom = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.044 * scale, 0.008 * scale, 0.014 * scale)),
      chromeBarrelMat
    );
    qLoopBottom.position.set(0, -0.036 * scale, 0);
    magQuick.add(qPlate, qLoopL, qLoopR, qLoopBottom);
    magQuick.visible = false;
    parentMag.add(magQuick);

    // 2. Extended High-Capacity Drum / Dual Capacitor Cell
    const magExtended = new THREE.Group();
    magExtended.position.set(0, baseOffsetY - 0.012 * scale, 0);
    const drumL = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.042 * scale, 0.042 * scale, 0.068 * scale, 12)),
      darkAlloyMat
    );
    drumL.rotation.x = Math.PI / 2;
    drumL.position.set(-0.034 * scale, -0.018 * scale, 0);
    const drumR = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.042 * scale, 0.042 * scale, 0.068 * scale, 12)),
      darkAlloyMat
    );
    drumR.rotation.x = Math.PI / 2;
    drumR.position.set(0.034 * scale, -0.018 * scale, 0);
    const drumCore = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.088 * scale, 0.018 * scale, 0.072 * scale)),
      coreMat
    );
    drumCore.position.set(0, -0.018 * scale, 0);
    magExtended.add(drumL, drumR, drumCore);
    magExtended.visible = false;
    parentMag.add(magExtended);

    return { magQuick, magExtended };
  };

  const wireLoadoutApplier = (
    rig: WeaponRig,
    supExtension: number,
    compExtension: number
  ): void => {
    rig.applyLoadoutVisuals = (equipped: WeaponUpgradeState['equipped']) => {
      const barrelMod = equipped.barrel;
      const opticMod = equipped.optic;
      const magMod = equipped.magazine;
      const coreMod = equipped.core;

      if (rig.attachments.barrelStandard) {
        rig.attachments.barrelStandard.visible = barrelMod === 'barrel_standard';
      }
      rig.attachments.barrelSuppressor.visible = barrelMod === 'barrel_suppressor';
      rig.attachments.barrelCompensator.visible = barrelMod === 'barrel_compensator';

      // Move muzzlePoint to true barrel tip
      const zShift =
        barrelMod === 'barrel_suppressor'
          ? -supExtension
          : barrelMod === 'barrel_compensator'
            ? -compExtension
            : 0;
      rig.muzzlePoint.position.z = rig.muzzleBaseZ + zShift;

      if (rig.attachments.opticFactory) {
        rig.attachments.opticFactory.visible = opticMod === 'optic_factory';
      }
      rig.attachments.opticReflex.visible = opticMod === 'optic_reflex';
      rig.attachments.opticThermal.visible = opticMod === 'optic_thermal';

      rig.attachments.magQuick.visible = magMod === 'mag_quick';
      rig.attachments.magExtended.visible = magMod === 'mag_extended';

      // Shift weapon accent glow + muzzle flash tint based on Resonance Core!
      const coreDef = ATTACHMENTS[coreMod] ?? ATTACHMENTS.core_kinetic;
      const accentHex =
        coreMod === 'core_kinetic'
          ? rig.defaultCoreHex
          : (coreDef.visual.coreTintHex ?? rig.defaultCoreHex);

      for (const m of rig.coreAccentMats) {
        m.color.setHex(accentHex);
        m.emissive.setHex(accentHex);
      }

      const flashMat = rig.muzzleFlashMesh.material as THREE.MeshBasicMaterial;
      if (coreMod === 'core_cryo') {
        flashMat.color.setHex(0x48f5ff);
      } else if (coreMod === 'core_volt') {
        flashMat.color.setHex(0xffd24c);
      } else {
        flashMat.color.setHex(WEAPON_CONFIGS[rig.weaponId].tracerColor);
      }
    };
  };

  // ================= 1. K-9 SPECTRE =================
  const buildK9Spectre = (): WeaponRig => {
    const root = new THREE.Group();
    const coreMat = makeCoreAccentMat(0x00f0ff);

    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.036, 0.25)), darkAlloyMat);
    frame.position.set(0, -0.012, -0.02);
    root.add(frame);

    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.026, 0.11)), gunmetalMat);
    rail.position.set(0, -0.036, -0.088);
    root.add(rail);
    const railDiode = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 10)), coreMat);
    railDiode.rotation.x = Math.PI / 2;
    railDiode.position.set(0, -0.036, -0.145);
    root.add(railDiode);

    const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.125, 0.062)), gripMat);
    handle.position.set(0, -0.085, 0.056);
    handle.rotation.x = 0.22;
    root.add(handle);

    const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.034, 0.068)), darkAlloyMat);
    guard.position.set(0, -0.044, 0.0);
    root.add(guard);

    const magazine = new THREE.Group();
    const magBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.115, 0.046)), darkAlloyMat);
    const magPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.014, 0.056)), gunmetalMat);
    magPlate.position.set(0, -0.06, 0);
    magazine.add(magBody, magPlate);
    magazine.position.set(0, -0.095, 0.058);
    magazine.rotation.x = 0.22;
    root.add(magazine);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 12)), chromeBarrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.014, -0.055);
    root.add(barrel);

    const slideGroup = new THREE.Group();
    const slideMain = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.042, 0.26)), gunmetalMat);
    slideGroup.add(slideMain);

    const ventStripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.008, 0.08)), darkAlloyMat);
    ventStripe.position.set(0, 0.004, -0.055);
    slideGroup.add(ventStripe);

    const opticFactory = new THREE.Group();
    const rearL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.012, 0.01)), coreMat);
    rearL.position.set(-0.014, 0.026, 0.118);
    const rearR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.012, 0.01)), coreMat);
    rearR.position.set(0.014, 0.026, 0.118);
    const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.005, 0.014, 0.01)), coreMat);
    frontPost.position.set(0, 0.027, -0.118);
    opticFactory.add(rearL, rearR, frontPost);
    slideGroup.add(opticFactory);

    const screen = createDiegeticAmmoScreen();
    const screenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.036, 0.018)), screen.mat);
    screenMesh.position.set(0, 0.005, 0.131);
    slideGroup.add(screenMesh);

    slideGroup.position.set(0, 0.018, -0.015);
    root.add(slideGroup);

    // 3D Attachments
    const { barrelSuppressor, barrelCompensator, supLen, compLen } = buildBarrelAttachments(
      0.014,
      -0.175,
      0.012,
      coreMat
    );
    root.add(barrelSuppressor, barrelCompensator);

    const { opticReflex, opticThermal } = buildOpticAttachments(0.044, 0.03, 0.72);
    root.add(opticReflex, opticThermal);

    const { magQuick, magExtended } = buildMagazineAttachments(magazine, coreMat, -0.068, 0.65);

    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.set(0, 0.014, -0.19);
    root.add(muzzlePoint);

    const muzzleFlashMesh = createMuzzleFlashMesh(0x7af5ff, 0.9);
    muzzlePoint.add(muzzleFlashMesh);

    const ejectPoint = new THREE.Object3D();
    ejectPoint.position.set(0.032, 0.024, -0.01);
    root.add(ejectPoint);

    const rig: WeaponRig = {
      weaponId: 'k9_spectre',
      root,
      slideOrBolt: slideGroup,
      magazine,
      muzzlePoint,
      ejectPoint,
      muzzleFlashMesh,
      ammoCanvas: screen.canvas,
      ammoCtx: screen.ctx,
      ammoTex: screen.tex,
      hipPos: new THREE.Vector3(0.2, -0.155, -0.4),
      adsPos: new THREE.Vector3(0, -0.044, -0.34),
      slideRestZ: -0.015,
      magRestY: -0.095,
      coreAccentMats: [coreMat],
      defaultCoreHex: 0x00f0ff,
      muzzleBaseZ: -0.19,
      attachments: {
        barrelSuppressor,
        barrelCompensator,
        opticFactory,
        opticReflex,
        opticThermal,
        magQuick,
        magExtended,
      },
      applyLoadoutVisuals: () => {},
    };
    wireLoadoutApplier(rig, supLen * 0.85, compLen * 0.85);
    return rig;
  };

  // ================= 2. VX-47 PULSE CARBINE =================
  const buildVX47Carbine = (): WeaponRig => {
    const root = new THREE.Group();
    const coreMat = makeCoreAccentMat(0xff1e42);

    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.066, 0.072, 0.44)), gunmetalMat);
    upper.position.set(0, 0.012, -0.06);
    root.add(upper);

    const lower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.05, 0.34)), darkAlloyMat);
    lower.position.set(0, -0.036, -0.01);
    root.add(lower);

    const shroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.054, 0.058, 0.28)), darkAlloyMat);
    shroud.position.set(0, 0.008, -0.41);
    root.add(shroud);

    const accentL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.006, 0.22)), coreMat);
    accentL.position.set(-0.028, 0.018, -0.41);
    const accentR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.006, 0.22)), coreMat);
    accentR.position.set(0.028, 0.018, -0.41);
    root.add(accentL, accentR);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.46, 12)), chromeBarrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.46);
    root.add(barrel);

    const barrelStandard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.036, 0.075)), gunmetalMat);
    barrelStandard.position.set(0, 0.012, -0.68);
    root.add(barrelStandard);

    const rearGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.125, 0.056)), gripMat);
    rearGrip.position.set(0, -0.105, 0.095);
    rearGrip.rotation.x = 0.26;
    root.add(rearGrip);

    const foreGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.088, 0.044)), gripMat);
    foreGrip.position.set(0, -0.058, -0.37);
    foreGrip.rotation.x = -0.32;
    root.add(foreGrip);

    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.078, 0.22)), darkAlloyMat);
    stock.position.set(0, -0.01, 0.25);
    root.add(stock);

    const magazine = new THREE.Group();
    const magBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.175, 0.064)), gripMat);
    const magBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.014, 0.068)), coreMat);
    magBand.position.set(0, -0.04, 0);
    magazine.add(magBody, magBand);
    magazine.position.set(0, -0.13, -0.125);
    magazine.rotation.x = -0.16;
    root.add(magazine);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.022, 0.11)), chromeBarrelMat);
    bolt.position.set(0.032, 0.018, -0.06);
    root.add(bolt);

    const opticFactory = new THREE.Group();
    const holoBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.018, 0.12)), darkAlloyMat);
    holoBase.position.set(0, 0.056, -0.04);
    const hoodL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.054, 0.092)), gunmetalMat);
    hoodL.position.set(-0.024, 0.088, -0.04);
    const hoodR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.054, 0.092)), gunmetalMat);
    hoodR.position.set(0.024, 0.088, -0.04);
    const hoodTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.008, 0.092)), gunmetalMat);
    hoodTop.position.set(0, 0.112, -0.04);

    const opticCanvas = document.createElement('canvas');
    opticCanvas.width = 128;
    opticCanvas.height = 128;
    const oCtx = opticCanvas.getContext('2d')!;
    oCtx.clearRect(0, 0, 128, 128);
    oCtx.fillStyle = 'rgba(0, 240, 255, 0.06)';
    oCtx.fillRect(0, 0, 128, 128);
    oCtx.strokeStyle = '#00F0FF';
    oCtx.lineWidth = 3;
    oCtx.beginPath();
    oCtx.arc(64, 64, 24, 0.25, Math.PI * 0.75);
    oCtx.stroke();
    oCtx.beginPath();
    oCtx.arc(64, 64, 24, Math.PI * 1.25, Math.PI * 1.75);
    oCtx.stroke();
    oCtx.fillStyle = '#FF1E42';
    oCtx.beginPath();
    oCtx.arc(64, 64, 4.5, 0, Math.PI * 2);
    oCtx.fill();

    const opticTex = new THREE.CanvasTexture(opticCanvas);
    opticTex.colorSpace = THREE.SRGBColorSpace;
    texturesToDispose.push(opticTex);
    const opticMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: opticTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const opticGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.044, 0.044)), opticMat);
    opticGlass.position.set(0, 0.088, -0.04);
    opticFactory.add(holoBase, hoodL, hoodR, hoodTop, opticGlass);
    root.add(opticFactory);

    const screen = createDiegeticAmmoScreen();
    const screenHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.032, 0.068)), darkAlloyMat);
    screenHousing.position.set(-0.036, 0.025, 0.07);
    root.add(screenHousing);
    const screenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.062, 0.028)), screen.mat);
    screenMesh.position.set(-0.043, 0.025, 0.07);
    screenMesh.rotation.y = -Math.PI / 2;
    root.add(screenMesh);

    const statusBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.004, 0.026, 0.006)), coreMat);
    statusBar.position.set(-0.043, 0.025, 0.034);
    root.add(statusBar);

    // 3D Attachments
    const { barrelSuppressor, barrelCompensator, supLen, compLen } = buildBarrelAttachments(
      0.012,
      -0.68,
      0.016,
      coreMat
    );
    root.add(barrelSuppressor, barrelCompensator);

    const { opticReflex, opticThermal } = buildOpticAttachments(0.056, -0.04, 1.05);
    root.add(opticReflex, opticThermal);

    const { magQuick, magExtended } = buildMagazineAttachments(magazine, coreMat, -0.095, 0.95);

    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.set(0, 0.012, -0.73);
    root.add(muzzlePoint);

    const muzzleFlashMesh = createMuzzleFlashMesh(0xffb45c, 1.0);
    muzzlePoint.add(muzzleFlashMesh);

    const ejectPoint = new THREE.Object3D();
    ejectPoint.position.set(0.044, 0.022, -0.07);
    root.add(ejectPoint);

    const rig: WeaponRig = {
      weaponId: 'vx47_carbine',
      root,
      slideOrBolt: bolt,
      magazine,
      muzzlePoint,
      ejectPoint,
      muzzleFlashMesh,
      ammoCanvas: screen.canvas,
      ammoCtx: screen.ctx,
      ammoTex: screen.tex,
      hipPos: new THREE.Vector3(0.24, -0.22, -0.48),
      adsPos: new THREE.Vector3(0, -0.088, -0.3),
      slideRestZ: -0.06,
      magRestY: -0.13,
      coreAccentMats: [coreMat],
      defaultCoreHex: 0xff1e42,
      muzzleBaseZ: -0.73,
      attachments: {
        barrelStandard,
        barrelSuppressor,
        barrelCompensator,
        opticFactory,
        opticReflex,
        opticThermal,
        magQuick,
        magExtended,
      },
      applyLoadoutVisuals: () => {},
    };
    wireLoadoutApplier(rig, supLen * 0.85, compLen * 0.7);
    return rig;
  };

  // ================= 3. M88 SHARD-BREAKER =================
  const buildM88ShardBreaker = (): WeaponRig => {
    const root = new THREE.Group();
    const coreMat = makeCoreAccentMat(0xffb800);

    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.074, 0.082, 0.36)), gunmetalMat);
    receiver.position.set(0, 0.004, -0.02);
    root.add(receiver);

    const topRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.014, 0.54)), darkAlloyMat);
    topRail.position.set(0, 0.05, -0.24);
    root.add(topRail);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.021, 0.022, 0.62, 12)), darkAlloyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.022, -0.46);
    root.add(barrel);

    const barrelStandard = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.027, 0.025, 0.07, 8)), gunmetalMat);
    barrelStandard.rotation.x = Math.PI / 2;
    barrelStandard.position.set(0, 0.022, -0.76);
    root.add(barrelStandard);

    const magTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.56, 10)), chromeBarrelMat);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, -0.022, -0.43);
    root.add(magTube);

    const pumpGroup = new THREE.Group();
    const pumpBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.056, 0.23)), gripMat);
    const pumpLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.074, 0.012, 0.024)), coreMat);
    pumpLip.position.set(0, 0.024, 0.1);
    pumpGroup.add(pumpBody, pumpLip);
    pumpGroup.position.set(0, -0.022, -0.42);
    root.add(pumpGroup);

    const shellRackGeo = trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.055, 8));
    for (let i = 0; i < 4; i++) {
      const sh = new THREE.Mesh(shellRackGeo, coreMat);
      sh.position.set(-0.044, -0.006, -0.08 + i * 0.032);
      root.add(sh);
    }

    const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.125, 0.06)), gripMat);
    handle.position.set(0, -0.095, 0.14);
    handle.rotation.x = 0.28;
    root.add(handle);

    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.085, 0.24)), darkAlloyMat);
    stock.position.set(0, -0.012, 0.28);
    root.add(stock);

    const opticFactory = new THREE.Group();
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.018, 0.004, 6, 12)), gunmetalMat);
    ring.position.set(0, 0.072, 0.04);
    const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.02, 0.008)), coreMat);
    frontPost.position.set(0, 0.068, -0.71);
    opticFactory.add(ring, frontPost);
    root.add(opticFactory);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.028, 0.095)), chromeBarrelMat);
    bolt.position.set(0.034, 0.014, -0.03);
    root.add(bolt);

    const magazine = new THREE.Group();
    magazine.position.set(0, -0.045, -0.14);
    root.add(magazine);

    const screen = createDiegeticAmmoScreen();
    const screenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.052, 0.025)), screen.mat);
    screenMesh.position.set(0, 0.048, 0.135);
    screenMesh.rotation.x = -0.38;
    root.add(screenMesh);

    const { barrelSuppressor, barrelCompensator, supLen, compLen } = buildBarrelAttachments(
      0.022,
      -0.76,
      0.023,
      coreMat
    );
    root.add(barrelSuppressor, barrelCompensator);

    const { opticReflex, opticThermal } = buildOpticAttachments(0.058, -0.02, 1.05);
    root.add(opticReflex, opticThermal);

    // M88 mag attachments: Quick-load side carrier OR Extended drum box under breech
    const { magQuick, magExtended } = buildMagazineAttachments(magazine, coreMat, -0.015, 0.95);

    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.set(0, 0.022, -0.82);
    root.add(muzzlePoint);

    const muzzleFlashMesh = createMuzzleFlashMesh(0xffc966, 1.45);
    muzzlePoint.add(muzzleFlashMesh);

    const ejectPoint = new THREE.Object3D();
    ejectPoint.position.set(0.048, 0.022, -0.04);
    root.add(ejectPoint);

    const rig: WeaponRig = {
      weaponId: 'm88_shardbreaker',
      root,
      slideOrBolt: bolt,
      magazine,
      muzzlePoint,
      ejectPoint,
      muzzleFlashMesh,
      ammoCanvas: screen.canvas,
      ammoCtx: screen.ctx,
      ammoTex: screen.tex,
      hipPos: new THREE.Vector3(0.25, -0.23, -0.45),
      adsPos: new THREE.Vector3(0, -0.072, -0.34),
      slideRestZ: -0.03,
      magRestY: -0.045,
      pumpForend: pumpGroup,
      pumpRestZ: -0.42,
      coreAccentMats: [coreMat],
      defaultCoreHex: 0xffb800,
      muzzleBaseZ: -0.82,
      attachments: {
        barrelStandard,
        barrelSuppressor,
        barrelCompensator,
        opticFactory,
        opticReflex,
        opticThermal,
        magQuick,
        magExtended,
      },
      applyLoadoutVisuals: () => {},
    };
    wireLoadoutApplier(rig, supLen * 0.85, compLen * 0.7);
    return rig;
  };

  // ================= 4. RAIL-LANCE MK.IV =================
  const buildRailLance = (): WeaponRig => {
    const root = new THREE.Group();

    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 0.088, 0.44)), darkAlloyMat);
    chassis.position.set(0, -0.004, 0.0);
    root.add(chassis);

    const upperRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.026, 0.68)), gunmetalMat);
    upperRail.position.set(0, 0.036, -0.52);
    const lowerRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.026, 0.68)), gunmetalMat);
    lowerRail.position.set(0, -0.026, -0.52);
    root.add(upperRail, lowerRail);

    const conduit = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.72, 8)), chromeBarrelMat);
    conduit.rotation.x = Math.PI / 2;
    conduit.position.set(0, 0.005, -0.53);
    root.add(conduit);

    const railCoilMats: THREE.MeshStandardMaterial[] = [];
    const coilGeo = trackGeo(new THREE.BoxGeometry(0.072, 0.076, 0.032));
    for (let i = 0; i < 4; i++) {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x00f0ff,
          emissive: new THREE.Color(0x00f0ff),
          emissiveIntensity: 0.9,
          roughness: 0.16,
          metalness: 0.3,
        })
      );
      railCoilMats.push(mat);
      const coil = new THREE.Mesh(coilGeo, mat);
      coil.position.set(0, 0.005, -0.27 - i * 0.145);
      root.add(coil);
    }

    const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.13, 0.058)), gripMat);
    handle.position.set(0, -0.105, 0.12);
    handle.rotation.x = 0.22;
    root.add(handle);

    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.092, 0.26)), darkAlloyMat);
    stock.position.set(0, -0.01, 0.31);
    root.add(stock);

    const magazine = new THREE.Group();
    const cellBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.14, 0.095)), gunmetalMat);
    const cellStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.09, 0.016)), railCoilMats[0]);
    magazine.add(cellBody, cellStrip);
    magazine.position.set(0, -0.105, -0.11);
    root.add(magazine);

    const opticFactory = new THREE.Group();
    const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.022, 0.28, 12)), darkAlloyMat);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.088, -0.06);
    const scopeMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.036, 0.16)), gunmetalMat);
    scopeMount.position.set(0, 0.058, -0.06);
    opticFactory.add(scopeTube, scopeMount);
    root.add(opticFactory);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.022, 0.12)), chromeBarrelMat);
    bolt.position.set(0.04, 0.012, 0.02);
    root.add(bolt);

    const screen = createDiegeticAmmoScreen();
    const screenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.068, 0.032)), screen.mat);
    screenMesh.position.set(-0.04, 0.022, 0.06);
    screenMesh.rotation.y = -Math.PI / 2;
    root.add(screenMesh);

    const { barrelSuppressor, barrelCompensator, supLen, compLen } = buildBarrelAttachments(
      0.005,
      -0.86,
      0.02,
      railCoilMats[3]
    );
    root.add(barrelSuppressor, barrelCompensator);

    const { opticReflex, opticThermal } = buildOpticAttachments(0.052, -0.06, 1.15);
    root.add(opticReflex, opticThermal);

    const { magQuick, magExtended } = buildMagazineAttachments(magazine, railCoilMats[0], -0.075, 1.0);

    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.set(0, 0.005, -0.92);
    root.add(muzzlePoint);

    const muzzleFlashMesh = createMuzzleFlashMesh(0x40f8ff, 1.5);
    muzzlePoint.add(muzzleFlashMesh);

    const ejectPoint = new THREE.Object3D();
    ejectPoint.position.set(0.05, 0.015, 0.0);
    root.add(ejectPoint);

    const rig: WeaponRig = {
      weaponId: 'rail_lance',
      root,
      slideOrBolt: bolt,
      magazine,
      muzzlePoint,
      ejectPoint,
      muzzleFlashMesh,
      ammoCanvas: screen.canvas,
      ammoCtx: screen.ctx,
      ammoTex: screen.tex,
      hipPos: new THREE.Vector3(0.24, -0.215, -0.46),
      adsPos: new THREE.Vector3(0, -0.088, -0.22),
      slideRestZ: 0.02,
      magRestY: -0.105,
      railCoilMats,
      coreAccentMats: [...railCoilMats],
      defaultCoreHex: 0x00f0ff,
      muzzleBaseZ: -0.92,
      attachments: {
        barrelSuppressor,
        barrelCompensator,
        opticFactory,
        opticReflex,
        opticThermal,
        magQuick,
        magExtended,
      },
      applyLoadoutVisuals: () => {},
    };
    wireLoadoutApplier(rig, supLen * 0.85, compLen * 0.7);
    return rig;
  };

  // ================= 5. PRISM-ARC LAUNCHER =================
  const buildPrismLauncher = (): WeaponRig => {
    const root = new THREE.Group();
    const coreMat = makeCoreAccentMat(0xff1e42);
    const ringMat = makeCoreAccentMat(0xffb800);

    const spine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.076, 0.042, 0.56)), gunmetalMat);
    spine.position.set(0, 0.068, -0.14);
    root.add(spine);

    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.046, 0.34, 10)), darkAlloyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.42);
    root.add(barrel);

    const barrelStandard = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.046, 0.007, 6, 10)), ringMat);
    barrelStandard.position.set(0, 0.01, -0.585);
    root.add(barrelStandard);

    const drumGroup = new THREE.Group();
    drumGroup.position.set(0, -0.012, -0.12);

    const drumCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.086, 0.086, 0.19, 8)), darkAlloyMat);
    drumCore.rotation.x = Math.PI / 2;
    drumGroup.add(drumCore);

    const drumFlangeF = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.094, 0.094, 0.022, 8)), gunmetalMat);
    drumFlangeF.rotation.x = Math.PI / 2;
    drumFlangeF.position.z = -0.092;
    const drumFlangeB = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.094, 0.094, 0.022, 8)), gunmetalMat);
    drumFlangeB.rotation.x = Math.PI / 2;
    drumFlangeB.position.z = 0.092;
    drumGroup.add(drumFlangeF, drumFlangeB);

    const drumCanisters: THREE.Object3D[] = [];
    const canisterGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.175, 8));
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2;
      const can = new THREE.Mesh(canisterGeo, coreMat);
      can.rotation.x = Math.PI / 2;
      can.position.set(Math.cos(angle) * 0.056, Math.sin(angle) * 0.056, 0);
      drumGroup.add(can);
      drumCanisters.push(can);
    }
    root.add(drumGroup);

    const rearGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.13, 0.062)), gripMat);
    rearGrip.position.set(0, -0.105, 0.12);
    rearGrip.rotation.x = 0.22;
    root.add(rearGrip);

    const foreGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.105, 0.048)), gripMat);
    foreGrip.position.set(0, -0.075, -0.36);
    root.add(foreGrip);

    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.095, 0.22)), darkAlloyMat);
    stock.position.set(0, 0.005, 0.26);
    root.add(stock);

    const opticFactory = new THREE.Group();
    const ladderFrameL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.056, 0.008)), gunmetalMat);
    ladderFrameL.position.set(-0.02, 0.115, -0.14);
    const ladderFrameR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.056, 0.008)), gunmetalMat);
    ladderFrameR.position.set(0.02, 0.115, -0.14);
    const rung1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.004, 0.006)), ringMat);
    rung1.position.set(0, 0.105, -0.14);
    const rung2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.026, 0.004, 0.006)), coreMat);
    rung2.position.set(0, 0.124, -0.14);
    opticFactory.add(ladderFrameL, ladderFrameR, rung1, rung2);
    root.add(opticFactory);

    const bolt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.022, 0.09)), chromeBarrelMat);
    bolt.position.set(0.042, 0.066, 0.04);
    root.add(bolt);

    const screen = createDiegeticAmmoScreen();
    const screenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.058, 0.028)), screen.mat);
    screenMesh.position.set(0, 0.072, 0.145);
    screenMesh.rotation.x = -0.3;
    root.add(screenMesh);

    const { barrelSuppressor, barrelCompensator, supLen, compLen } = buildBarrelAttachments(
      0.01,
      -0.59,
      0.035,
      coreMat
    );
    root.add(barrelSuppressor, barrelCompensator);

    const { opticReflex, opticThermal } = buildOpticAttachments(0.092, -0.14, 1.15);
    root.add(opticReflex, opticThermal);

    // Drum quick-latch vs expanded twin-side reserve pods
    const { magQuick, magExtended } = buildMagazineAttachments(drumGroup, coreMat, -0.088, 1.05);

    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.set(0, 0.01, -0.62);
    root.add(muzzlePoint);

    const muzzleFlashMesh = createMuzzleFlashMesh(0xff5228, 1.55);
    muzzlePoint.add(muzzleFlashMesh);

    const ejectPoint = new THREE.Object3D();
    ejectPoint.position.set(0.06, 0.02, -0.05);
    root.add(ejectPoint);

    const rig: WeaponRig = {
      weaponId: 'prism_launcher',
      root,
      slideOrBolt: bolt,
      magazine: drumGroup,
      muzzlePoint,
      ejectPoint,
      muzzleFlashMesh,
      ammoCanvas: screen.canvas,
      ammoCtx: screen.ctx,
      ammoTex: screen.tex,
      hipPos: new THREE.Vector3(0.26, -0.24, -0.47),
      adsPos: new THREE.Vector3(0, -0.115, -0.33),
      slideRestZ: 0.04,
      magRestY: -0.012,
      drumGroup,
      drumCanisters,
      coreAccentMats: [coreMat, ringMat],
      defaultCoreHex: 0xff1e42,
      muzzleBaseZ: -0.62,
      attachments: {
        barrelStandard,
        barrelSuppressor,
        barrelCompensator,
        opticFactory,
        opticReflex,
        opticThermal,
        magQuick,
        magExtended,
      },
      applyLoadoutVisuals: () => {},
    };
    wireLoadoutApplier(rig, supLen * 0.65, compLen * 0.65);
    return rig;
  };

  const rigs: Record<WeaponId, WeaponRig> = {
    k9_spectre: buildK9Spectre(),
    vx47_carbine: buildVX47Carbine(),
    m88_shardbreaker: buildM88ShardBreaker(),
    rail_lance: buildRailLance(),
    prism_launcher: buildPrismLauncher(),
  };

  return {
    rigs,
    dispose: () => {
      for (const t of texturesToDispose) t.dispose();
      for (const g of geometriesToDispose) g.dispose();
      for (const m of materialsToDispose) m.dispose();
    },
  };
}
