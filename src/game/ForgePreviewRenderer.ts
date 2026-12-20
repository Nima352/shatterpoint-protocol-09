import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { WeaponId } from '../types/game';
import type { WeaponUpgradeState } from '../types/progression';
import { buildAllWeaponRigs, type WeaponBuilderContext } from './WeaponMeshBuilder';
import { WEAPON_CONFIGS, WEAPON_ORDER } from './rules';

export class ForgePreviewRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private builder: WeaponBuilderContext;
  private pivot: THREE.Group;
  private reticleRing: THREE.Mesh;
  private scanPlane: THREE.Mesh;
  private scanMat: THREE.MeshBasicMaterial;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private activeWeaponId: WeaponId = 'vx47_carbine';
  private yaw = 0.55;
  private targetYaw = 0.55;
  private pitch = 0.14;
  private targetPitch = 0.14;
  private zoom = 1.48;
  private targetZoom = 1.48;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private autoRotate = true;

  // Holographic wireframe scan-line pulse when attachment or MK level changes
  private scanPulseTimer = 0;
  private readonly scanPulseDuration = 0.65;

  private rafId: number | null = null;
  private lastTime = 0;
  private disposed = false;
  private isSoftwareGl = false;
  private softwareRenderPending = false;

  private resizeObserver: ResizeObserver;
  private geosToDispose: THREE.BufferGeometry[] = [];
  private matsToDispose: THREE.Material[] = [];

  constructor(container: HTMLElement) {
    this.container = container;
    const width = Math.max(200, container.clientWidth || 560);
    const height = Math.max(200, container.clientHeight || 380);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.cursor = 'grab';

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    this.isSoftwareGl = /swiftshader|llvmpipe|software/i.test(gpuStr);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75)
    );

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090b11);
    this.scene.fog = new THREE.FogExp2(0x090b11, 0.22);

    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 25);
    this.camera.position.set(0, 0.16, 1.48);
    this.camera.lookAt(0, 0.01, 0);

    // Metallic PBR reflection studio via RoomEnvironment
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    // 3-point Swiss-Brutalist technical studio lighting
    const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x10131a, 0.65);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff4e4, 2.2);
    this.keyLight.position.set(1.8, 2.4, 2.0);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x00f0ff, 1.6);
    this.rimLight.position.set(-2.2, 0.8, -1.6);
    this.scene.add(this.rimLight);

    const crimsonFill = new THREE.PointLight(0xff1e42, 0.9, 6);
    crimsonFill.position.set(1.4, -0.6, -1.2);
    this.scene.add(crimsonFill);

    // Technical studio turntable floor & rotating reticle rings
    const floorGrid = new THREE.GridHelper(3.4, 24, 0x243040, 0x131822);
    floorGrid.position.set(0, -0.26, 0);
    this.scene.add(floorGrid);

    const reticleGeo = new THREE.RingGeometry(0.42, 0.432, 48);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    this.geosToDispose.push(reticleGeo);
    this.matsToDispose.push(reticleMat);
    this.reticleRing = new THREE.Mesh(reticleGeo, reticleMat);
    this.reticleRing.rotation.x = -Math.PI / 2;
    this.reticleRing.position.set(0, -0.255, 0);
    this.scene.add(this.reticleRing);

    const innerRingGeo = new THREE.RingGeometry(0.28, 0.285, 32);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xe4e6eb,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
    });
    this.geosToDispose.push(innerRingGeo);
    this.matsToDispose.push(innerRingMat);
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.set(0, -0.256, 0);
    this.scene.add(innerRing);

    // Weapon turntable pivot
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    // Shared procedural weapon builder (identical 3D models & attachments to first-person view!)
    this.builder = buildAllWeaponRigs();
    for (const wid of WEAPON_ORDER) {
      const rig = this.builder.rigs[wid];
      // Orient weapon sideways along +X for sleek side-profile presentation
      rig.root.rotation.set(0, Math.PI * 0.5, 0);
      this.centerWeaponRig(wid, rig.root);
      this.paintForgeAmmoScreen(wid, rig);
      rig.root.visible = wid === this.activeWeaponId;
      this.pivot.add(rig.root);
    }

    // Holographic vertical scan-line sweep plane
    const scanGeo = new THREE.PlaneGeometry(0.025, 0.52);
    this.scanMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.geosToDispose.push(scanGeo);
    this.matsToDispose.push(this.scanMat);
    this.scanPlane = new THREE.Mesh(scanGeo, this.scanMat);
    this.scanPlane.visible = false;
    this.scene.add(this.scanPlane);

    // Pointer orbit + wheel zoom controls
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.renderSingleFrame();
    if (!this.isSoftwareGl) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private centerWeaponRig(wid: WeaponId, root: THREE.Group): void {
    // Center each weapon nicely over the turntable pedestal with room for Suppressor + Extended Mag
    switch (wid) {
      case 'k9_spectre':
        root.position.set(0.02, 0.03, 0);
        root.scale.setScalar(1.45);
        break;
      case 'vx47_carbine':
        root.position.set(0.16, 0.02, 0);
        root.scale.setScalar(0.92);
        break;
      case 'm88_shardbreaker':
        root.position.set(0.2, 0.01, 0);
        root.scale.setScalar(0.86);
        break;
      case 'rail_lance':
        root.position.set(0.22, 0.01, 0);
        root.scale.setScalar(0.76);
        break;
      case 'prism_launcher':
        root.position.set(0.14, 0.0, 0);
        root.scale.setScalar(0.92);
        break;
    }
  }

  private paintForgeAmmoScreen(wid: WeaponId, rig: WeaponBuilderContext['rigs'][WeaponId]): void {
    const cfg = WEAPON_CONFIGS[wid];
    const ctx = rig.ammoCtx;
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(4, 4, 120, 4);
    ctx.font = '700 30px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#E4E6EB';
    ctx.fillText(String(cfg.magSize).padStart(2, '0'), 64, 36);
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(8, 54, 112, 5);
    rig.ammoTex.needsUpdate = true;
  }

  public setWeapon(
    weaponId: WeaponId,
    upgradeState: WeaponUpgradeState,
    triggerScanPulse = false
  ): void {
    if (this.disposed) return;
    this.activeWeaponId = weaponId;
    for (const wid of WEAPON_ORDER) {
      this.builder.rigs[wid].root.visible = wid === weaponId;
    }
    const rig = this.builder.rigs[weaponId];
    rig.applyLoadoutVisuals(upgradeState.equipped);

    // Update rim accent light tint to match equipped Resonance Core
    const core = upgradeState.equipped.core;
    if (core === 'core_cryo') {
      this.rimLight.color.setHex(0x00f0ff);
    } else if (core === 'core_volt') {
      this.rimLight.color.setHex(0xffb800);
    } else {
      this.rimLight.color.setHex(0x00f0ff);
    }

    if (triggerScanPulse) {
      this.triggerHologramScan();
    } else {
      this.requestSoftwareFrame();
    }
  }

  public triggerHologramScan(): void {
    this.scanPulseTimer = this.scanPulseDuration;
    this.scanPlane.visible = true;
    this.requestSoftwareFrame();
  }

  public resetCamera(): void {
    this.targetYaw = 0.55;
    this.targetPitch = 0.14;
    this.targetZoom = 1.48;
    this.autoRotate = true;
    this.requestSoftwareFrame();
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.autoRotate = false;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging || this.disposed) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.targetYaw += dx * 0.011;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.008, -0.55, 0.72);
    this.requestSoftwareFrame();
  };

  private onPointerUp = (): void => {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + e.deltaY * 0.0008, 0.75, 2.2);
    this.requestSoftwareFrame();
  };

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(200, this.container.clientWidth);
    const h = Math.max(200, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.requestSoftwareFrame();
  }

  private requestSoftwareFrame(): void {
    if (!this.isSoftwareGl || this.softwareRenderPending || this.disposed) return;
    this.softwareRenderPending = true;
    requestAnimationFrame(() => {
      this.softwareRenderPending = false;
      if (!this.disposed) {
        this.yaw = this.targetYaw;
        this.pitch = this.targetPitch;
        this.zoom = this.targetZoom;
        if (this.scanPulseTimer > 0) {
          this.scanPulseTimer = 0;
          this.scanPlane.visible = false;
        }
        this.renderSingleFrame();
      }
    });
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.autoRotate) {
      this.targetYaw += dt * 0.32;
    }

    this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, 10, dt);
    this.pitch = THREE.MathUtils.damp(this.pitch, this.targetPitch, 10, dt);
    this.zoom = THREE.MathUtils.damp(this.zoom, this.targetZoom, 10, dt);

    this.reticleRing.rotation.z += dt * 0.25;

    // Holographic scan-line sweep effect
    if (this.scanPulseTimer > 0) {
      this.scanPulseTimer = Math.max(0, this.scanPulseTimer - dt);
      const t = 1 - this.scanPulseTimer / this.scanPulseDuration;
      this.scanPlane.visible = true;
      this.scanPlane.position.set(THREE.MathUtils.lerp(-0.62, 0.62, t), 0.02, 0.14);
      this.scanMat.opacity = Math.sin(t * Math.PI) * 0.85;
      if (this.scanPulseTimer <= 0) {
        this.scanPlane.visible = false;
        this.scanMat.opacity = 0;
      }
    }

    this.renderSingleFrame();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private renderSingleFrame(): void {
    this.pivot.rotation.y = this.yaw;
    this.pivot.rotation.x = this.pitch;
    this.camera.position.set(0, 0.14, this.zoom);
    this.camera.lookAt(0, 0.02, 0);
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);

    this.builder.dispose();
    for (const g of this.geosToDispose) g.dispose();
    for (const m of this.matsToDispose) m.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
