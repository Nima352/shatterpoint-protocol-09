import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export type ProceduralMaterialKey =
  | 'concrete'
  | 'obsidian'
  | 'gunmetal'
  | 'carbonGrip'
  | 'hazardTrim'
  | 'crystal'
  | 'frostedGlass'
  | 'crackedGlass'
  | 'cryoTank'
  | 'rustyRebar';

export type DecalTextureKind = 'concrete' | 'obsidian' | 'metal' | 'explosion' | 'cryo';
export type DecalKind = DecalTextureKind;

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class ProceduralTextureLibrary {
  private cache = new Map<ProceduralMaterialKey, PBRTextureSet>();
  private decalCache = new Map<DecalTextureKind, THREE.CanvasTexture>();
  private contactShadowTex: THREE.CanvasTexture | null = null;
  private dustSpriteTex: THREE.CanvasTexture | null = null;
  private maxAnisotropy: number;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = Math.min(16, Math.max(1, maxAnisotropy));
  }

  public getTextureSet(key: ProceduralMaterialKey): PBRTextureSet {
    const existing = this.cache.get(key);
    if (existing) return existing;

    let set: PBRTextureSet;
    switch (key) {
      case 'concrete':
        set = this.generateBrutalistConcrete();
        break;
      case 'obsidian':
        set = this.generatePolishedObsidian();
        break;
      case 'gunmetal':
        set = this.generateBrushedGunmetal();
        break;
      case 'carbonGrip':
        set = this.generateCarbonGrip();
        break;
      case 'hazardTrim':
        set = this.generateHazardTrim();
        break;
      case 'crystal':
        set = this.generateFacetedCrystal();
        break;
      case 'frostedGlass':
        set = this.generateFrostedGlass(false);
        break;
      case 'crackedGlass':
        set = this.generateFrostedGlass(true);
        break;
      case 'cryoTank':
        set = this.generateCryoTank();
        break;
      case 'rustyRebar':
        set = this.generateRustyRebar();
        break;
    }
    this.cache.set(key, set);
    return set;
  }

  public cloneWithRepeat(
    key: ProceduralMaterialKey,
    repeatX: number,
    repeatY: number
  ): PBRTextureSet {
    const base = this.getTextureSet(key);
    const cloneTex = (t: THREE.CanvasTexture, isColor: boolean): THREE.CanvasTexture => {
      const c = t.clone();
      c.repeat.set(repeatX, repeatY);
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.anisotropy = this.maxAnisotropy;
      c.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      c.needsUpdate = true;
      return c;
    };
    return {
      map: cloneTex(base.map, true),
      bumpMap: cloneTex(base.bumpMap, false),
      roughnessMap: cloneTex(base.roughnessMap, false),
    };
  }

  public getDecalTexture(kind: DecalTextureKind): THREE.CanvasTexture {
    const existing = this.decalCache.get(kind);
    if (existing) return existing;

    const size = 128;
    const [canvas, ctx] = makeCanvas(size);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const rand = seededRand(kind.charCodeAt(0) * 997 + 1337);

    if (kind === 'concrete') {
      // Dark chipped concrete crater + subtle dusty rim
      const dust = ctx.createRadialGradient(cx, cy, 8, cx, cy, 56);
      dust.addColorStop(0, 'rgba(20, 22, 26, 0.96)');
      dust.addColorStop(0.32, 'rgba(34, 38, 44, 0.85)');
      dust.addColorStop(0.62, 'rgba(130, 136, 146, 0.35)');
      dust.addColorStop(1, 'rgba(130, 136, 146, 0)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, 0, size, size);

      // Jagged radial micro-chips
      ctx.strokeStyle = 'rgba(12, 14, 18, 0.82)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rand() * 0.4;
        const len = 18 + rand() * 24;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.fillStyle = '#090a0d';
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'obsidian') {
      // Sharp white star-fracture on glossy dark obsidian
      const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, 48);
      core.addColorStop(0, 'rgba(235, 245, 255, 0.92)');
      core.addColorStop(0.24, 'rgba(160, 185, 215, 0.52)');
      core.addColorStop(1, 'rgba(160, 185, 215, 0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = 'rgba(232, 244, 255, 0.85)';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + (rand() - 0.5) * 0.28;
        const len = 24 + rand() * 32;
        ctx.lineWidth = 0.8 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.stroke();
      }
    } else if (kind === 'metal') {
      // Glowing hot orange cooling ember-ring around scorched metallic dent
      const ember = ctx.createRadialGradient(cx, cy, 5, cx, cy, 44);
      ember.addColorStop(0, 'rgba(12, 12, 16, 0.96)');
      ember.addColorStop(0.28, 'rgba(255, 118, 28, 0.92)');
      ember.addColorStop(0.5, 'rgba(255, 62, 18, 0.45)');
      ember.addColorStop(1, 'rgba(255, 62, 18, 0)');
      ctx.fillStyle = ember;
      ctx.fillRect(0, 0, size, size);
    } else if (kind === 'explosion') {
      // Large soft-edged radial charcoal blast scorch mark
      const blast = ctx.createRadialGradient(cx, cy, 6, cx, cy, 60);
      blast.addColorStop(0, 'rgba(6, 7, 10, 0.95)');
      blast.addColorStop(0.45, 'rgba(14, 15, 20, 0.72)');
      blast.addColorStop(0.75, 'rgba(32, 24, 26, 0.28)');
      blast.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = blast;
      ctx.fillRect(0, 0, size, size);

      // Radial soot streaks
      ctx.strokeStyle = 'rgba(8, 9, 12, 0.45)';
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + rand() * 0.2;
        ctx.lineWidth = 2 + rand() * 4;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * (42 + rand() * 18), cy + Math.sin(a) * (42 + rand() * 18));
        ctx.stroke();
      }
    } else {
      // Cryo frost ice ring decal
      const frost = ctx.createRadialGradient(cx, cy, 4, cx, cy, 60);
      frost.addColorStop(0, 'rgba(195, 248, 255, 0.82)');
      frost.addColorStop(0.42, 'rgba(0, 224, 255, 0.46)');
      frost.addColorStop(0.78, 'rgba(130, 232, 255, 0.16)');
      frost.addColorStop(1, 'rgba(0, 224, 255, 0)');
      ctx.fillStyle = frost;
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = 'rgba(225, 252, 255, 0.78)';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = 34 + rand() * 22;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.decalCache.set(kind, tex);
    return tex;
  }

  public getContactShadowTexture(): THREE.CanvasTexture {
    if (this.contactShadowTex) return this.contactShadowTex;
    const [canvas, ctx] = makeCanvas(128);
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.contactShadowTex = tex;
    return tex;
  }

  public getDustSpriteTexture(): THREE.CanvasTexture {
    if (this.dustSpriteTex) return this.dustSpriteTex;
    const [canvas, ctx] = makeCanvas(64);
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(235, 242, 255, 0.95)');
    grad.addColorStop(0.35, 'rgba(210, 224, 240, 0.42)');
    grad.addColorStop(1, 'rgba(210, 224, 240, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.dustSpriteTex = tex;
    return tex;
  }

  private generateBrutalistConcrete(): PBRTextureSet {
    const size = 512;
    const rand = seededRand(104729);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    aCtx.fillStyle = '#5c626d';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 180; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 18 + rand() * 68;
      const shade = Math.floor(86 + (rand() - 0.5) * 30);
      const grad = aCtx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.16)`);
      grad.addColorStop(1, `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0)`);
      aCtx.fillStyle = grad;
      aCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

      const rShade = Math.floor(175 + rand() * 65);
      rCtx.fillStyle = `rgba(${rShade},${rShade},${rShade},0.18)`;
      rCtx.beginPath();
      rCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
      rCtx.fill();
    }

    for (let i = 0; i < 6500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * 2;
      const v = rand() > 0.5 ? 255 : 30;
      const alpha = 0.03 + rand() * 0.06;
      aCtx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
      aCtx.fillRect(x, y, w, w);

      const bv = Math.floor(105 + rand() * 50);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, w, w);
    }

    const rows = 4;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = Math.floor(r * rowH);
      const tint = Math.floor((rand() - 0.5) * 14);
      aCtx.fillStyle = tint > 0 ? `rgba(255,255,255,0.035)` : `rgba(0,0,0,0.045)`;
      aCtx.fillRect(0, y, size, rowH);

      aCtx.fillStyle = 'rgba(24, 28, 34, 0.55)';
      aCtx.fillRect(0, y, size, 3);
      aCtx.fillStyle = 'rgba(215, 222, 232, 0.22)';
      aCtx.fillRect(0, y + 3, size, 2);

      bCtx.fillStyle = '#262626';
      bCtx.fillRect(0, y, size, 3);
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillRect(0, y + 3, size, 2);

      rCtx.fillStyle = '#f0f0f0';
      rCtx.fillRect(0, y, size, 4);

      const vx = Math.floor(((r % 2) * 0.5 + 0.25) * size);
      aCtx.fillStyle = 'rgba(24, 28, 34, 0.38)';
      aCtx.fillRect(vx, y, 2, rowH);
      bCtx.fillStyle = '#383838';
      bCtx.fillRect(vx, y, 2, rowH);

      const holeY = y + rowH * 0.5;
      for (const hx of [size * 0.16, size * 0.42, size * 0.66, size * 0.91]) {
        aCtx.fillStyle = '#2d3138';
        aCtx.beginPath();
        aCtx.arc(hx, holeY, 5.5, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.strokeStyle = 'rgba(210,218,228,0.28)';
        aCtx.lineWidth = 1.2;
        aCtx.beginPath();
        aCtx.arc(hx, holeY, 6.2, 0.2, Math.PI * 1.1);
        aCtx.stroke();

        const dripGrad = aCtx.createLinearGradient(hx, holeY + 5, hx, holeY + 38);
        dripGrad.addColorStop(0, 'rgba(20,24,30,0.24)');
        dripGrad.addColorStop(1, 'rgba(20,24,30,0)');
        aCtx.fillStyle = dripGrad;
        aCtx.fillRect(hx - 2.5, holeY + 5, 5, 33);

        bCtx.fillStyle = '#0e0e0e';
        bCtx.beginPath();
        bCtx.arc(hx, holeY, 5.5, 0, Math.PI * 2);
        bCtx.fill();

        rCtx.fillStyle = '#ffffff';
        rCtx.beginPath();
        rCtx.arc(hx, holeY, 6, 0, Math.PI * 2);
        rCtx.fill();
      }
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy),
    };
  }

  private generatePolishedObsidian(): PBRTextureSet {
    const size = 512;
    const rand = seededRand(88123);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    aCtx.fillStyle = '#14171f';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#2d2d2d';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 42; i++) {
      const startX = rand() * size;
      const startY = rand() * size;
      aCtx.strokeStyle = `rgba(90, 108, 130, ${0.04 + rand() * 0.08})`;
      aCtx.lineWidth = 0.8 + rand() * 2.4;
      aCtx.beginPath();
      let cx = startX;
      let cy = startY;
      aCtx.moveTo(cx, cy);
      for (let s = 0; s < 7; s++) {
        cx += (rand() - 0.35) * 68;
        cy += (rand() - 0.5) * 52;
        aCtx.lineTo(cx, cy);
      }
      aCtx.stroke();

      rCtx.strokeStyle = `rgba(${70 + Math.floor(rand() * 45)},${70 + Math.floor(rand() * 45)},${70 + Math.floor(rand() * 45)},0.32)`;
      rCtx.lineWidth = 2 + rand() * 6;
      rCtx.beginPath();
      rCtx.moveTo(startX, startY);
      rCtx.lineTo(cx, cy);
      rCtx.stroke();
    }

    for (let i = 0; i < 24; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 28 + rand() * 82;
      const grad = rCtx.createRadialGradient(x, y, 4, x, y, rad);
      grad.addColorStop(0, 'rgba(14, 14, 14, 0.75)');
      grad.addColorStop(1, 'rgba(45, 45, 45, 0)');
      rCtx.fillStyle = grad;
      rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    const step = size / 2;
    for (let g = 0; g < size; g += step) {
      aCtx.fillStyle = 'rgba(4, 6, 10, 0.85)';
      aCtx.fillRect(0, g, size, 3);
      aCtx.fillRect(g, 0, 3, size);
      aCtx.fillStyle = 'rgba(120, 140, 165, 0.14)';
      aCtx.fillRect(0, g + 3, size, 1);
      aCtx.fillRect(g + 3, 0, 1, size);

      bCtx.fillStyle = '#1c1c1c';
      bCtx.fillRect(0, g, size, 3);
      bCtx.fillRect(g, 0, 3, size);

      rCtx.fillStyle = '#cfcfcf';
      rCtx.fillRect(0, g, size, 3);
      rCtx.fillRect(g, 0, 3, size);
    }

    for (let i = 0; i < 260; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 4 + rand() * 18;
      const ang = rand() * Math.PI * 2;
      rCtx.strokeStyle = 'rgba(130, 130, 130, 0.25)';
      rCtx.lineWidth = 0.7;
      rCtx.beginPath();
      rCtx.moveTo(x, y);
      rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      rCtx.stroke();
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy),
    };
  }

  private generateBrushedGunmetal(): PBRTextureSet {
    const size = 256;
    const rand = seededRand(44921);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    aCtx.fillStyle = '#333942';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#5a5a5a';
    rCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y++) {
      const delta = Math.floor((rand() - 0.5) * 24);
      const v = Math.max(20, Math.min(95, 54 + delta));
      aCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 10})`;
      aCtx.fillRect(0, y, size, 1);

      const bv = Math.max(60, Math.min(195, 128 + delta * 1.8));
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(0, y, size, 1);

      const rv = Math.max(45, Math.min(135, 86 + delta));
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y, size, 1);
    }

    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 18 + rand() * 80;
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(210,225,245,0.06)' : 'rgba(8,10,14,0.08)';
      aCtx.fillRect(x, y, w, 1);
      rCtx.fillStyle = 'rgba(42,42,42,0.18)';
      rCtx.fillRect(x, y, w, 1);
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy),
    };
  }

  private generateCarbonGrip(): PBRTextureSet {
    const size = 256;
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    aCtx.fillStyle = '#17191e';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#a8a8a8';
    rCtx.fillRect(0, 0, size, size);

    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const cx = x + cell * 0.5;
        const cy = y + cell * 0.5;

        const bGrad = bCtx.createRadialGradient(cx, cy, 1, cx, cy, cell * 0.58);
        bGrad.addColorStop(0, '#f2f2f2');
        bGrad.addColorStop(0.65, '#8c8c8c');
        bGrad.addColorStop(1, '#1e1e1e');
        bCtx.fillStyle = bGrad;
        bCtx.beginPath();
        bCtx.moveTo(cx, y + 1);
        bCtx.lineTo(x + cell - 1, cy);
        bCtx.lineTo(cx, y + cell - 1);
        bCtx.lineTo(x + 1, cy);
        bCtx.closePath();
        bCtx.fill();

        aCtx.fillStyle = ((x + y) / cell) % 2 === 0 ? '#22262e' : '#1b1e25';
        aCtx.beginPath();
        aCtx.moveTo(cx, y + 1);
        aCtx.lineTo(x + cell - 1, cy);
        aCtx.lineTo(cx, y + cell - 1);
        aCtx.lineTo(x + 1, cy);
        aCtx.closePath();
        aCtx.fill();

        rCtx.fillStyle = ((x + y) / cell) % 2 === 0 ? '#858585' : '#b8b8b8';
        rCtx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      }
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy, 3, 3),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy, 3, 3),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy, 3, 3),
    };
  }

  private generateHazardTrim(): PBRTextureSet {
    const size = 512;
    const rand = seededRand(99017);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    aCtx.fillStyle = '#1b1f27';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#9c9c9c';
    rCtx.fillRect(0, 0, size, size);

    aCtx.save();
    const stripeW = 42;
    for (let i = -size; i < size * 2; i += stripeW * 2) {
      aCtx.fillStyle = '#252a35';
      aCtx.beginPath();
      aCtx.moveTo(i, 0);
      aCtx.lineTo(i + stripeW, 0);
      aCtx.lineTo(i + stripeW - size, size);
      aCtx.lineTo(i - size, size);
      aCtx.closePath();
      aCtx.fill();
    }
    aCtx.restore();

    aCtx.fillStyle = '#c81936';
    aCtx.fillRect(0, size * 0.44, size, 26);
    aCtx.fillStyle = '#e4e6eb';
    aCtx.fillRect(0, size * 0.44 - 6, size, 3);
    aCtx.fillRect(0, size * 0.44 + 29, size, 3);

    for (let y = 16; y < size; y += 32) {
      bCtx.fillStyle = '#404040';
      bCtx.fillRect(0, y, size, 4);
      bCtx.fillStyle = '#b0b0b0';
      bCtx.fillRect(0, y + 4, size, 2);
    }

    for (let i = 0; i < 600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      aCtx.fillStyle = `rgba(220, 225, 235, ${0.03 + rand() * 0.05})`;
      aCtx.fillRect(x, y, 2 + rand() * 14, 1 + rand() * 2);
      rCtx.fillStyle = 'rgba(200,200,200,0.18)';
      rCtx.fillRect(x, y, 4 + rand() * 12, 2);
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy),
    };
  }

  private generateFacetedCrystal(): PBRTextureSet {
    const size = 256;
    const rand = seededRand(77411);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    aCtx.fillStyle = '#d8dde6';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#242424';
    rCtx.fillRect(0, 0, size, size);

    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 28; i++) {
      pts.push({ x: rand() * size, y: rand() * size });
    }

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const v = Math.floor(170 + rand() * 80);
      aCtx.fillStyle = `rgb(${v}, ${Math.min(255, v + 8)}, ${Math.min(255, v + 14)})`;
      bCtx.fillStyle = `rgb(${Math.floor(70 + rand() * 150)},${Math.floor(70 + rand() * 150)},${Math.floor(70 + rand() * 150)})`;
      rCtx.fillStyle = `rgb(${Math.floor(18 + rand() * 44)},${Math.floor(18 + rand() * 44)},${Math.floor(18 + rand() * 44)})`;

      const rad = 28 + rand() * 44;
      const sides = 3 + Math.floor(rand() * 3);
      const startA = rand() * Math.PI * 2;
      for (const ctx of [aCtx, bCtx, rCtx]) {
        ctx.beginPath();
        for (let s = 0; s < sides; s++) {
          const ang = startA + (s / sides) * Math.PI * 2;
          const px = p.x + Math.cos(ang) * rad;
          const py = p.y + Math.sin(ang) * rad;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }

      aCtx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      aCtx.lineWidth = 1.2;
      aCtx.stroke();
      bCtx.strokeStyle = '#ffffff';
      bCtx.lineWidth = 1.5;
      bCtx.stroke();
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy),
    };
  }

  private generateFrostedGlass(cracked: boolean): PBRTextureSet {
    const size = 256;
    const rand = seededRand(cracked ? 55109 : 55103);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    // Subtle cool cyan-tinted architectural tempered glass
    aCtx.fillStyle = '#a8cce0';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#222222';
    rCtx.fillRect(0, 0, size, size);

    // Frosted Swiss-Brutalist perimeter border etching
    aCtx.strokeStyle = 'rgba(235, 246, 255, 0.78)';
    aCtx.lineWidth = 14;
    aCtx.strokeRect(7, 7, size - 14, size - 14);

    // Architectural alignment hairline + corner ticks
    aCtx.strokeStyle = 'rgba(0, 240, 255, 0.42)';
    aCtx.lineWidth = 2;
    aCtx.strokeRect(20, 20, size - 40, size - 40);

    // Higher roughness on frosted border
    rCtx.strokeStyle = '#a8a8a8';
    rCtx.lineWidth = 16;
    rCtx.strokeRect(8, 8, size - 16, size - 16);

    // Subtle diagonal glass specular reflection band
    const sheen = aCtx.createLinearGradient(0, 0, size, size);
    sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(1, 'rgba(200,240,255,0.14)');
    aCtx.fillStyle = sheen;
    aCtx.fillRect(0, 0, size, size);

    if (cracked) {
      // Procedural spiderweb fracture network radiating from impact center
      const cx = size * 0.52;
      const cy = size * 0.48;
      const spokes = 14;
      for (let i = 0; i < spokes; i++) {
        const angle = (i / spokes) * Math.PI * 2 + (rand() - 0.5) * 0.25;
        let px = cx;
        let py = cy;
        for (const ctx of [aCtx, bCtx, rCtx]) {
          ctx.strokeStyle = ctx === aCtx ? 'rgba(255, 255, 255, 0.92)' : '#f2f2f2';
          ctx.lineWidth = ctx === aCtx ? 1.8 : 2.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          px = cx;
          py = cy;
          for (let seg = 0; seg < 4; seg++) {
            const step = 28 + rand() * 18;
            const jitter = (rand() - 0.5) * 0.22;
            px += Math.cos(angle + jitter) * step;
            py += Math.sin(angle + jitter) * step;
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }
      // Concentric fracture rings
      for (const rad of [24, 52, 86]) {
        aCtx.strokeStyle = 'rgba(240, 252, 255, 0.72)';
        aCtx.lineWidth = 1.3;
        aCtx.beginPath();
        aCtx.arc(cx, cy, rad, 0, Math.PI * 2);
        aCtx.stroke();

        bCtx.strokeStyle = '#ffffff';
        bCtx.lineWidth = 2;
        bCtx.beginPath();
        bCtx.arc(cx, cy, rad, 0, Math.PI * 2);
        bCtx.stroke();
      }
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy),
    };
  }

  private generateCryoTank(): PBRTextureSet {
    const size = 256;
    const rand = seededRand(61291);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    // Brushed frost-blue industrial pressure steel
    aCtx.fillStyle = '#25394d';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#525252';
    rCtx.fillRect(0, 0, size, size);

    // Subtle frosted metallic brush streaks
    for (let y = 0; y < size; y++) {
      const v = Math.floor((rand() - 0.5) * 18);
      aCtx.fillStyle = `rgb(${36 + v}, ${58 + v}, ${80 + v})`;
      aCtx.fillRect(0, y, size, 1);
    }

    // Crisp Swiss-Brutalist cryo warning stencil bands
    aCtx.fillStyle = '#d9ecf8';
    aCtx.fillRect(0, 44, size, 28);
    aCtx.fillStyle = '#00d8ff';
    aCtx.fillRect(0, 72, size, 10);
    aCtx.fillStyle = '#0e1722';
    aCtx.fillRect(0, 186, size, 24);

    // Diagonal frost hazard ticks inside white band
    aCtx.fillStyle = '#0d1b28';
    for (let x = -20; x < size + 20; x += 28) {
      aCtx.beginPath();
      aCtx.moveTo(x, 44);
      aCtx.lineTo(x + 12, 44);
      aCtx.lineTo(x + 2, 72);
      aCtx.lineTo(x - 10, 72);
      aCtx.closePath();
      aCtx.fill();
    }

    // Raised welded seam rings in bump map
    bCtx.fillStyle = '#dcdcdc';
    bCtx.fillRect(0, 40, size, 4);
    bCtx.fillRect(0, 182, size, 4);
    bCtx.fillRect(0, 210, size, 4);

    // Cold frost condensation patches in roughness map
    for (let i = 0; i < 45; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 8 + rand() * 24;
      rCtx.fillStyle = 'rgba(180,180,180,0.22)';
      rCtx.beginPath();
      rCtx.arc(x, y, r, 0, Math.PI * 2);
      rCtx.fill();
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy),
    };
  }

  private generateRustyRebar(): PBRTextureSet {
    const size = 128;
    const rand = seededRand(33409);
    const [albedoC, aCtx] = makeCanvas(size);
    const [bumpC, bCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);

    aCtx.fillStyle = '#5c3424';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#606060';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#b8b8b8';
    rCtx.fillRect(0, 0, size, size);

    // Ribbed steel deformation ridges
    for (let y = 0; y < size; y += 12) {
      aCtx.fillStyle = '#75412b';
      aCtx.fillRect(0, y, size, 5);
      bCtx.fillStyle = '#e0e0e0';
      bCtx.fillRect(0, y, size, 5);
    }

    // Oxidized dark steel & rust speckles
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      aCtx.fillStyle = rand() > 0.45 ? 'rgba(145, 74, 36, 0.35)' : 'rgba(42, 34, 32, 0.4)';
      aCtx.fillRect(x, y, 2 + rand() * 4, 2 + rand() * 4);
    }

    return {
      map: configureTexture(albedoC, true, this.maxAnisotropy, 1, 4),
      bumpMap: configureTexture(bumpC, false, this.maxAnisotropy, 1, 4),
      roughnessMap: configureTexture(roughC, false, this.maxAnisotropy, 1, 4),
    };
  }

  public dispose(): void {
    for (const set of this.cache.values()) {
      set.map.dispose();
      set.bumpMap.dispose();
      set.roughnessMap.dispose();
    }
    this.cache.clear();
    for (const d of this.decalCache.values()) {
      d.dispose();
    }
    this.decalCache.clear();
    this.contactShadowTex?.dispose();
    this.dustSpriteTex?.dispose();
  }
}
