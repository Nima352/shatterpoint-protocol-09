import * as THREE from 'three';
import type { EnemyHudOverlaySnapshot } from '../game/ai/EnemyManager';
import type { CampaignWaypoint } from '../types/campaign';

interface FloatingDamageItem {
  active: boolean;
  text: string;
  worldPos: THREE.Vector3;
  velY: number;
  driftX: number;
  color: 'white' | 'gold' | 'cyan' | 'gray';
  isCrit: boolean;
  age: number;
  maxAge: number;
}

const MAX_DAMAGE_POPUPS = 48;
const _projVec = new THREE.Vector3();

/**
 * Zero-React-churn 2D Canvas Overlay driven directly from GameEngine.tick().
 * Renders crisp Swiss-Brutalist World-Space Floating Damage Numbers and
 * sleek 1px Enemy HP + Shield bars without causing a single React re-render.
 */
export class CombatCanvasOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private popups: FloatingDamageItem[] = [];
  private cursor = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.position = 'fixed';
    this.canvas.style.inset = '0';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.zIndex = '11';
    this.canvas.setAttribute('data-testid', 'combat-overlay-canvas');
    container.appendChild(this.canvas);

    this.ctx = this.canvas.getContext('2d')!;
    for (let i = 0; i < MAX_DAMAGE_POPUPS; i++) {
      this.popups.push({
        active: false,
        text: '',
        worldPos: new THREE.Vector3(),
        velY: 1.4,
        driftX: 0,
        color: 'white',
        isCrit: false,
        age: 0,
        maxAge: 0.8,
      });
    }
    this.resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  public spawnDamageNumber(
    worldPos: THREE.Vector3,
    text: string,
    color: 'white' | 'gold' | 'cyan' | 'gray',
    isCrit: boolean
  ): void {
    const slot = this.popups[this.cursor % MAX_DAMAGE_POPUPS];
    this.cursor = (this.cursor + 1) % MAX_DAMAGE_POPUPS;
    slot.active = true;
    slot.text = text;
    slot.worldPos.copy(worldPos);
    slot.worldPos.x += (Math.random() - 0.5) * 0.25;
    slot.worldPos.y += 0.15 + Math.random() * 0.15;
    slot.velY = isCrit ? 1.85 : 1.35;
    slot.driftX = (Math.random() - 0.5) * 28;
    slot.color = color;
    slot.isCrit = isCrit;
    slot.age = 0;
    slot.maxAge = isCrit ? 0.92 : 0.72;
  }

  public clear(): void {
    for (const p of this.popups) p.active = false;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  public render(
    realDt: number,
    camera: THREE.PerspectiveCamera,
    enemies: EnemyHudOverlaySnapshot[],
    showDamageNumbers: boolean,
    activePlaying: boolean,
    waypoint?: CampaignWaypoint | null
  ): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    if (!activePlaying) return;

    // 0. Render 3D-Projected Campaign Objective Diamond Waypoint
    if (waypoint && waypoint.active) {
      const distMeters = Math.round(
        Math.hypot(
          waypoint.worldX - camera.position.x,
          waypoint.worldY - camera.position.y,
          waypoint.worldZ - camera.position.z
        )
      );
      _projVec.set(waypoint.worldX, waypoint.worldY, waypoint.worldZ);
      _projVec.project(camera);
      const inFront = _projVec.z <= 1;
      let sx = (_projVec.x * 0.5 + 0.5) * this.width;
      let sy = (-_projVec.y * 0.5 + 0.5) * this.height;
      if (!inFront) {
        sx = this.width - sx;
        sy = this.height - 64;
      }
      sx = Math.max(48, Math.min(this.width - 48, sx));
      sy = Math.max(76, Math.min(this.height - 76, sy));

      const accent =
        waypoint.color === 'gold'
          ? '#FFB800'
          : waypoint.color === 'crimson'
            ? '#FF1E42'
            : waypoint.color === 'white'
              ? '#FFFFFF'
              : '#00F0FF';

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(7, 8, 12, 0.72)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.fillRect(-6, -6, 12, 12);
      ctx.strokeRect(-6, -6, 12, 12);
      ctx.fillStyle = accent;
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();

      ctx.save();
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(7, 8, 12, 0.85)';
      ctx.fillText(`${waypoint.label} · ${distMeters}M`, sx + 1, sy + 22);
      ctx.fillStyle = accent;
      ctx.fillText(`${waypoint.label} · ${distMeters}M`, sx, sy + 21);
      ctx.restore();
    }

    // 1. Render Sleek 1px Architectural Enemy HP + Shield Hairline Bars
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      _projVec.set(e.worldPos.x, e.worldPos.y, e.worldPos.z);
      _projVec.project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) continue;

      const sx = (_projVec.x * 0.5 + 0.5) * this.width;
      const sy = (-_projVec.y * 0.5 + 0.5) * this.height;
      if (sx < -80 || sx > this.width + 80 || sy < -40 || sy > this.height + 40) continue;

      const barW = e.isBoss ? 124 : 62;
      const barH = e.isBoss ? 4 : 3;
      const bx = Math.round(sx - barW * 0.5);
      const by = Math.round(sy);

      // Minimal code name + level header above HP bar
      const lvlTag = `LV ${String(e.enemyLevel).padStart(2, '0')}`;
      ctx.font = e.isBoss
        ? '700 10px "JetBrains Mono", monospace'
        : '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = e.highThreat ? '#FF1E42' : '#9AA4B4';
      const threatPrefix = e.highThreat ? '▲ ' : '';
      ctx.fillText(`${threatPrefix}${lvlTag}`, bx, by - 5);

      if (e.isBoss || e.cryoBrittle || e.tethered) {
        ctx.textAlign = 'right';
        ctx.fillStyle = e.cryoBrittle
          ? '#00F0FF'
          : e.tethered || e.isBoss
            ? '#FFB800'
            : '#E4E6EB';
        const tag = e.cryoBrittle
          ? 'CRYO'
          : e.tethered
            ? 'SHIELDED'
            : e.codeName;
        ctx.fillText(tag, bx + barW, by - 5);
      }

      // 1px dark architectural plate behind HP bar
      ctx.fillStyle = 'rgba(7, 8, 12, 0.88)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + (e.shieldRatio > 0 ? 5 : 2));

      // Shield / Orbiter / Tether bar (gold or cyan)
      if (e.shieldRatio > 0) {
        ctx.fillStyle = e.tethered || e.isBoss ? '#FFB800' : '#00F0FF';
        ctx.fillRect(bx, by, Math.max(1, Math.round(barW * e.shieldRatio)), 2);
      }

      // Core Health bar (crimson, frost-cyan when Cryo-Brittle)
      const hpY = e.shieldRatio > 0 ? by + 3 : by;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(bx, hpY, barW, barH);
      ctx.fillStyle = e.cryoBrittle ? '#00F0FF' : '#FF1E42';
      ctx.fillRect(bx, hpY, Math.max(1, Math.round(barW * e.hpRatio)), barH);
    }

    // 2. Render Floating Damage Telemetry Numbers
    for (let i = 0; i < MAX_DAMAGE_POPUPS; i++) {
      const p = this.popups[i];
      if (!p.active) continue;
      p.age += realDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      if (!showDamageNumbers) continue;

      p.worldPos.y += p.velY * realDt;
      _projVec.copy(p.worldPos).project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) continue;

      const t = p.age / p.maxAge;
      const alpha = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
      const sx = (_projVec.x * 0.5 + 0.5) * this.width + p.driftX * t;
      const sy = (-_projVec.y * 0.5 + 0.5) * this.height - t * 24;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = p.isCrit
        ? '700 17px "JetBrains Mono", monospace'
        : p.color === 'gray'
          ? '700 11px "JetBrains Mono", monospace'
          : '600 13px "JetBrains Mono", monospace';

      ctx.fillStyle = 'rgba(7, 8, 12, 0.9)';
      ctx.fillText(p.text, sx + 1, sy + 1);

      ctx.fillStyle =
        p.color === 'gold'
          ? '#FFB800'
          : p.color === 'cyan'
            ? '#00F0FF'
            : p.color === 'gray'
              ? '#9CA3AF'
              : '#E4E6EB';
      ctx.fillText(p.text, sx, sy);
      ctx.restore();
    }
  }

  public dispose(): void {
    if (this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
  }
}
