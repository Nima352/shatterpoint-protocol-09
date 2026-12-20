import type { AABB } from '../../types/game';

export interface NavVec3 {
  x: number;
  y: number;
  z: number;
}

export interface NavCell {
  key: string;
  gx: number;
  gz: number;
  layer: 0 | 1; // 0 = ground (y=0), 1 = mezzanine (y=4.2)
  x: number;
  y: number;
  z: number;
  walkable: boolean;
  vaultable: boolean; // waist-high cover Stalkers can vault over
  blockedByGlassId: string | null;
}

export interface CoverNode {
  id: string;
  coverId: string;
  position: NavVec3;
  coverCenter: NavVec3;
  normalToCover: { x: number; z: number };
  layer: 0 | 1;
  isSniperPerch: boolean;
  destructible: boolean;
  valid: boolean;
}

export interface CryoHazardSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  venting: boolean;
}

export interface NavGridConfig {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  hasCentralPit: boolean;
  useFloorAABBs: boolean;
  sniperPerches?: Array<{ id: string; x: number; y: number; z: number }>;
}

const DEFAULT_NAV_CONFIG: NavGridConfig = {
  minX: -27.0,
  maxX: 27.0,
  minZ: -27.0,
  maxZ: 27.0,
  hasCentralPit: true,
  useFloorAABBs: false,
};

const CELL_SIZE = 1.5;

function cellKey(gx: number, gz: number, layer: 0 | 1): string {
  return `${layer}:${gx}:${gz}`;
}

export function segmentIntersectsAABB(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  box: AABB
): boolean {
  if (box.disabled) return false;
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;

  let tMin = 0;
  let tMax = 1;

  const checkAxis = (p0: number, d: number, minB: number, maxB: number): boolean => {
    if (Math.abs(d) < 1e-6) {
      return p0 >= minB && p0 <= maxB;
    }
    let t1 = (minB - p0) / d;
    let t2 = (maxB - p0) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    return tMin <= tMax;
  };

  if (!checkAxis(ax, dx, box.minX, box.maxX)) return false;
  if (!checkAxis(ay, dy, box.minY, box.maxY)) return false;
  if (!checkAxis(az, dz, box.minZ, box.maxZ)) return false;
  return tMax >= 0 && tMin <= 1;
}

export function hasLineOfSight(
  from: NavVec3,
  to: NavVec3,
  colliders: AABB[],
  ignoreGlass = false
): boolean {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.disabled || c.tag === 'floor') continue;
    if (ignoreGlass && c.tag === 'glass') continue;
    if (segmentIntersectsAABB(from.x, from.y, from.z, to.x, to.y, to.z, c)) {
      return false;
    }
  }
  return true;
}

export class NavigationGrid {
  private cells = new Map<string, NavCell>();
  private coverNodes: CoverNode[] = [];
  private stairPortals: Array<{ groundKey: string; mezzKey: string }> = [];
  private coverInvalidationListeners: Array<(coverId: string, nodeIds: string[]) => void> = [];
  private config: NavGridConfig = { ...DEFAULT_NAV_CONFIG };
  private dimX = 37;
  private dimZ = 37;

  constructor(colliders: AABB[], config?: Partial<NavGridConfig>) {
    this.rebuild(colliders, config);
  }

  public onCoverInvalidated(listener: (coverId: string, nodeIds: string[]) => void): () => void {
    this.coverInvalidationListeners.push(listener);
    return () => {
      const idx = this.coverInvalidationListeners.indexOf(listener);
      if (idx >= 0) this.coverInvalidationListeners.splice(idx, 1);
    };
  }

  public rebuild(colliders: AABB[], config?: Partial<NavGridConfig>): void {
    this.config = { ...DEFAULT_NAV_CONFIG, ...config };
    this.dimX = Math.max(4, Math.floor((this.config.maxX - this.config.minX) / CELL_SIZE) + 1);
    this.dimZ = Math.max(4, Math.floor((this.config.maxZ - this.config.minZ) / CELL_SIZE) + 1);

    this.cells.clear();
    this.coverNodes = [];
    this.stairPortals = [];

    const pad = 0.48;
    const floorBoxes = this.config.useFloorAABBs
      ? colliders.filter((c) => !c.disabled && c.tag === 'floor')
      : [];

    for (let gz = 0; gz < this.dimZ; gz++) {
      const wz = this.config.minZ + gz * CELL_SIZE;
      for (let gx = 0; gx < this.dimX; gx++) {
        const wx = this.config.minX + gx * CELL_SIZE;

        // --- LAYER 0: Ground Floor (y = 0) ---
        const inCentralPit =
          this.config.hasCentralPit && Math.abs(wx) < 5.05 && Math.abs(wz) < 5.05;
        let hasGroundFloor = true;
        if (this.config.useFloorAABBs) {
          hasGroundFloor = false;
          for (let fi = 0; fi < floorBoxes.length; fi++) {
            const f = floorBoxes[fi];
            if (
              f.maxY >= -0.6 &&
              f.maxY <= 1.2 &&
              wx >= f.minX + 0.25 &&
              wx <= f.maxX - 0.25 &&
              wz >= f.minZ + 0.25 &&
              wz <= f.maxZ - 0.25
            ) {
              hasGroundFloor = true;
              break;
            }
          }
        }
        let walkable0 = !inCentralPit && hasGroundFloor;
        let vaultable0 = false;
        let glassId0: string | null = null;

        if (walkable0) {
          for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i];
            if (c.disabled || c.tag === 'floor' || c.tag === 'stairs') continue;
            if (c.minY > 2.2 || c.maxY < 0.25) continue;
            if (
              wx >= c.minX - pad &&
              wx <= c.maxX + pad &&
              wz >= c.minZ - pad &&
              wz <= c.maxZ + pad
            ) {
              if (c.tag === 'glass') {
                walkable0 = false;
                glassId0 = c.id;
              } else if (c.tag === 'cover' && c.maxY <= 1.35) {
                walkable0 = false;
                vaultable0 = true;
              } else {
                walkable0 = false;
                vaultable0 = false;
                glassId0 = null;
                break;
              }
            }
          }
        }

        this.cells.set(cellKey(gx, gz, 0), {
          key: cellKey(gx, gz, 0),
          gx,
          gz,
          layer: 0,
          x: wx,
          y: 0,
          z: wz,
          walkable: walkable0,
          vaultable: vaultable0,
          blockedByGlassId: glassId0,
        });

        // --- LAYER 1: Elevated Mezzanines & Decks ---
        let onElevated = false;
        let elevY = 4.2;
        if (this.config.useFloorAABBs) {
          for (let fi = 0; fi < floorBoxes.length; fi++) {
            const f = floorBoxes[fi];
            if (
              f.maxY >= 2.8 &&
              wx >= f.minX + 0.25 &&
              wx <= f.maxX - 0.25 &&
              wz >= f.minZ + 0.25 &&
              wz <= f.maxZ - 0.25
            ) {
              onElevated = true;
              elevY = f.maxY;
              break;
            }
          }
        } else {
          const onWestMezz = wx <= -16.8 && wx >= -27.5 && wz >= -17.5 && wz <= 17.5;
          const onEastMezz = wx >= 16.8 && wx <= 27.5 && wz >= -17.5 && wz <= 17.5;
          const onNorthBridge = wx >= -17.5 && wx <= 17.5 && wz >= -23.6 && wz <= -18.4;
          onElevated = onWestMezz || onEastMezz || onNorthBridge;
        }

        if (onElevated) {
          let walkable1 = true;
          let vaultable1 = false;
          let glassId1: string | null = null;
          for (let i = 0; i < colliders.length; i++) {
            const c = colliders[i];
            if (c.disabled || c.tag === 'floor' || c.tag === 'stairs') continue;
            if (c.minY > elevY + 2.2 || c.maxY < elevY + 0.15) continue;
            if (
              wx >= c.minX - pad &&
              wx <= c.maxX + pad &&
              wz >= c.minZ - pad &&
              wz <= c.maxZ + pad
            ) {
              if (c.tag === 'glass') {
                walkable1 = false;
                glassId1 = c.id;
              } else if (c.tag === 'cover' && c.maxY <= elevY + 1.35) {
                walkable1 = false;
                vaultable1 = true;
              } else {
                walkable1 = false;
                vaultable1 = false;
                glassId1 = null;
                break;
              }
            }
          }

          this.cells.set(cellKey(gx, gz, 1), {
            key: cellKey(gx, gz, 1),
            gx,
            gz,
            layer: 1,
            x: wx,
            y: elevY,
            z: wz,
            walkable: walkable1,
            vaultable: vaultable1,
            blockedByGlassId: glassId1,
          });
        }
      }
    }

    // Register Sector 00 staircase elevation portals when using default Atrium layout
    if (!this.config.useFloorAABBs) {
      const swGround = this.worldToNearestCell(-21.5, 0, 26.2);
      const swMezz = this.worldToNearestCell(-21.5, 4.2, 16.5);
      if (swGround && swMezz) {
        this.stairPortals.push({ groundKey: swGround.key, mezzKey: swMezz.key });
      }
      const seGround = this.worldToNearestCell(21.5, 0, 26.2);
      const seMezz = this.worldToNearestCell(21.5, 4.2, 16.5);
      if (seGround && seMezz) {
        this.stairPortals.push({ groundKey: seGround.key, mezzKey: seMezz.key });
      }
    }

    this.generateCoverNodes(colliders);
  }

  private generateCoverNodes(colliders: AABB[]): void {
    const offsets: Array<[number, number]> = [
      [0, 1.35],
      [0, -1.35],
      [1.35, 0],
      [-1.35, 0],
    ];

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.disabled) continue;
      const isRebarUpper = c.id.startsWith('rebar_cov_') && c.id.endsWith('_upper');
      const isStaticCover = c.tag === 'cover' && !c.id.startsWith('rebar_cov_') && !c.id.startsWith('cryo_');
      if (!isRebarUpper && !isStaticCover) continue;

      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      const layer: 0 | 1 = c.minY >= 3.2 ? 1 : 0;
      const y = layer === 1 ? 4.2 : 0;
      const coverId = isRebarUpper ? c.id.replace('_upper', '') : c.id;
      const halfW = (c.maxX - c.minX) * 0.5;
      const halfD = (c.maxZ - c.minZ) * 0.5;

      for (let oi = 0; oi < offsets.length; oi++) {
        const [ox, oz] = offsets[oi];
        const px = cx + (ox !== 0 ? Math.sign(ox) * (halfW + 0.95) : 0);
        const pz = cz + (oz !== 0 ? Math.sign(oz) * (halfD + 0.95) : 0);
        const cell = this.worldToNearestCell(px, y, pz);
        if (!cell || !cell.walkable) continue;
        // Skip nodes facing directly off a mezzanine edge
        if (layer === 1 && Math.abs(px) < 16.6 && pz > -18.2) continue;

        const len = Math.hypot(cx - px, cz - pz) || 1;
        this.coverNodes.push({
          id: `covnode_${coverId}_${oi}`,
          coverId,
          position: { x: px, y, z: pz },
          coverCenter: { x: cx, y: y + 1.1, z: cz },
          normalToCover: { x: (cx - px) / len, z: (cz - pz) / len },
          layer,
          isSniperPerch: layer === 1,
          destructible: isRebarUpper,
          valid: true,
        });
      }
    }

    // Add dedicated elevated sniper perches overlooking combat lanes for SPECTER-9
    const sniperPerches: Array<{ id: string; x: number; y: number; z: number }> =
      this.config.sniperPerches ?? [
        { id: 'perch_nw', x: -18.2, y: 4.2, z: -10.5 },
        { id: 'perch_sw', x: -18.2, y: 4.2, z: 9.5 },
        { id: 'perch_ne', x: 18.2, y: 4.2, z: -10.5 },
        { id: 'perch_se', x: 18.2, y: 4.2, z: 9.5 },
        { id: 'perch_bridge_l', x: -7.5, y: 4.2, z: -20.2 },
        { id: 'perch_bridge_c', x: 0.0, y: 4.2, z: -20.2 },
        { id: 'perch_bridge_r', x: 7.5, y: 4.2, z: -20.2 },
      ];
    for (const p of sniperPerches) {
      this.coverNodes.push({
        id: p.id,
        coverId: p.id,
        position: { x: p.x, y: p.y, z: p.z },
        coverCenter: { x: p.x, y: p.y + 0.8, z: p.z },
        normalToCover: { x: -Math.sign(p.x), z: p.z < -17 ? 1 : 0 },
        layer: p.y >= 2.6 ? 1 : 0,
        isSniperPerch: true,
        destructible: false,
        valid: true,
      });
    }
  }

  public markGlassShattered(glassId: string, box: AABB): number {
    let opened = 0;
    const pad = 0.55;
    for (const cell of this.cells.values()) {
      if (
        cell.blockedByGlassId === glassId ||
        (!cell.walkable &&
          cell.x >= box.minX - pad &&
          cell.x <= box.maxX + pad &&
          cell.z >= box.minZ - pad &&
          cell.z <= box.maxZ + pad &&
          cell.y >= box.minY - 0.5 &&
          cell.y <= box.maxY + 0.5)
      ) {
        if (this.config.hasCentralPit && Math.abs(cell.x) < 5.05 && Math.abs(cell.z) < 5.05 && cell.layer === 0) continue;
        cell.walkable = true;
        cell.blockedByGlassId = null;
        opened++;
      }
    }
    return opened;
  }

  public invalidateConcreteCover(coverId: string): string[] {
    const affected: string[] = [];
    for (const node of this.coverNodes) {
      if (node.coverId === coverId && node.valid) {
        node.valid = false;
        affected.push(node.id);
      }
    }
    if (affected.length > 0) {
      for (const cb of this.coverInvalidationListeners) {
        cb(coverId, affected);
      }
    }
    return affected;
  }

  public getCoverNodes(): CoverNode[] {
    return this.coverNodes;
  }

  public isWorldWalkable(x: number, y: number, z: number): boolean {
    const cell = this.worldToNearestCell(x, y, z);
    return !!cell && cell.walkable;
  }

  public worldToNearestCell(x: number, y: number, z: number): NavCell | null {
    const layer: 0 | 1 = y >= 2.6 ? 1 : 0;
    const gx = Math.max(0, Math.min(this.dimX - 1, Math.round((x - this.config.minX) / CELL_SIZE)));
    const gz = Math.max(0, Math.min(this.dimZ - 1, Math.round((z - this.config.minZ) / CELL_SIZE)));
    const direct = this.cells.get(cellKey(gx, gz, layer));
    if (direct && direct.walkable) return direct;

    // Small 3-ring spiral search for nearest valid cell on same layer
    for (let r = 1; r <= 3; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const candidate = this.cells.get(cellKey(gx + dx, gz + dz, layer));
          if (candidate && candidate.walkable) return candidate;
        }
      }
    }
    return null;
  }

  public selectBestCoverNode(params: {
    enemyPos: NavVec3;
    playerPos: NavVec3;
    idealDist: number;
    preferElevated: boolean;
    occupiedNodeIds: Set<string>;
    cryoHazards: CryoHazardSnapshot[];
    colliders: AABB[];
    flankBiasSign?: number; // -1 left, +1 right, 0 neutral
  }): CoverNode | null {
    let best: CoverNode | null = null;
    let bestScore = -Infinity;

    const toPlayerX = params.playerPos.x - params.enemyPos.x;
    const toPlayerZ = params.playerPos.z - params.enemyPos.z;
    const toPlayerLen = Math.hypot(toPlayerX, toPlayerZ) || 1;
    const perpX = -toPlayerZ / toPlayerLen;
    const perpZ = toPlayerX / toPlayerLen;

    for (let i = 0; i < this.coverNodes.length; i++) {
      const node = this.coverNodes[i];
      if (!node.valid) continue;
      if (params.occupiedNodeIds.has(node.id)) continue;

      const distToPlayer = Math.hypot(
        node.position.x - params.playerPos.x,
        node.position.z - params.playerPos.z
      );
      if (distToPlayer < 4.2) continue;

      const distToEnemy = Math.hypot(
        node.position.x - params.enemyPos.x,
        node.position.z - params.enemyPos.z
      );

      let score = 100;

      // Elevation preference (Specters crave mezzanine perches; ground infantry prefers ground)
      if (params.preferElevated) {
        score += node.isSniperPerch ? 48 : -25;
      } else if (node.layer === 1 && params.enemyPos.y < 2.2) {
        score -= 22;
      }

      // Distance match against ideal engagement envelope
      score -= Math.abs(distToPlayer - params.idealDist) * 2.4;
      score -= distToEnemy * 0.75;

      // Check if cover lies between node and player (true crouch protection!)
      const toPlFromNodeX = params.playerPos.x - node.position.x;
      const toPlFromNodeZ = params.playerPos.z - node.position.z;
      const dPl = Math.hypot(toPlFromNodeX, toPlFromNodeZ) || 1;
      const dotCover =
        (toPlFromNodeX / dPl) * node.normalToCover.x +
        (toPlFromNodeZ / dPl) * node.normalToCover.z;

      if (dotCover > 0.35) {
        score += 36;
      } else if (!node.isSniperPerch) {
        score -= 32; // exposed side of cover!
      }

      // Verify standing peek LOS to player (can shoot when popping up)
      const peekFrom = { x: node.position.x, y: node.position.y + 1.68, z: node.position.z };
      const playerAim = { x: params.playerPos.x, y: params.playerPos.y + 1.4, z: params.playerPos.z };
      if (hasLineOfSight(peekFrom, playerAim, params.colliders, true)) {
        score += 24;
      } else {
        score -= 18;
      }

      // Flanking bias
      if (params.flankBiasSign) {
        const relX = node.position.x - params.enemyPos.x;
        const relZ = node.position.z - params.enemyPos.z;
        const lateral = (relX * perpX + relZ * perpZ) * params.flankBiasSign;
        score += Math.max(-15, Math.min(24, lateral * 1.4));
      }

      // Avoid standing next to Cryo Tanks (huge penalty if venting!)
      for (let h = 0; h < params.cryoHazards.length; h++) {
        const hz = params.cryoHazards[h];
        const hd = Math.hypot(node.position.x - hz.x, node.position.z - hz.z);
        if (hd < 6.5) {
          score -= hz.venting ? 120 : 28;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = node;
      }
    }

    return best;
  }

  public findPath(
    start: NavVec3,
    goal: NavVec3,
    options: { canVault?: boolean; maxExpansions?: number } = {}
  ): NavVec3[] {
    const startCell = this.worldToNearestCell(start.x, start.y, start.z);
    const goalCell = this.worldToNearestCell(goal.x, goal.y, goal.z);
    if (!startCell || !goalCell) return [goal];
    if (startCell.key === goalCell.key) return [goal];

    const canVault = options.canVault ?? false;
    const maxExpansions = options.maxExpansions ?? 220;

    const open: Array<{ cell: NavCell; f: number; g: number }> = [
      { cell: startCell, g: 0, f: this.heuristic(startCell, goalCell) },
    ];
    const gScore = new Map<string, number>([[startCell.key, 0]]);
    const cameFrom = new Map<string, NavCell>();
    const closed = new Set<string>();

    let bestClosest = startCell;
    let bestH = this.heuristic(startCell, goalCell);
    let expansions = 0;

    const dirs: Array<[number, number, number]> = [
      [1, 0, 1.0],
      [-1, 0, 1.0],
      [0, 1, 1.0],
      [0, -1, 1.0],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ];

    while (open.length > 0 && expansions < maxExpansions) {
      let bestIdx = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].f < open[bestIdx].f) bestIdx = i;
      }
      const current = open.splice(bestIdx, 1)[0];
      const curCell = current.cell;
      if (closed.has(curCell.key)) continue;
      closed.add(curCell.key);
      expansions++;

      if (curCell.key === goalCell.key) {
        return this.reconstructPath(cameFrom, curCell, goal);
      }

      const h = this.heuristic(curCell, goalCell);
      if (h < bestH) {
        bestH = h;
        bestClosest = curCell;
      }

      // 8-way planar neighbors
      for (let d = 0; d < dirs.length; d++) {
        const [dx, dz, cost] = dirs[d];
        const nk = cellKey(curCell.gx + dx, curCell.gz + dz, curCell.layer);
        if (closed.has(nk)) continue;
        const nCell = this.cells.get(nk);
        if (!nCell) continue;
        if (!nCell.walkable && !(canVault && nCell.vaultable)) continue;

        const stepCost = nCell.vaultable ? cost * 1.35 : cost;
        const tentativeG = current.g + stepCost * CELL_SIZE;
        const prevG = gScore.get(nk);
        if (prevG === undefined || tentativeG < prevG) {
          gScore.set(nk, tentativeG);
          cameFrom.set(nk, curCell);
          open.push({
            cell: nCell,
            g: tentativeG,
            f: tentativeG + this.heuristic(nCell, goalCell),
          });
        }
      }

      // Stair portal transitions between ground & mezzanine
      for (let p = 0; p < this.stairPortals.length; p++) {
        const portal = this.stairPortals[p];
        let targetKey: string | null = null;
        if (curCell.key === portal.groundKey) targetKey = portal.mezzKey;
        else if (curCell.key === portal.mezzKey) targetKey = portal.groundKey;
        if (!targetKey || closed.has(targetKey)) continue;
        const pCell = this.cells.get(targetKey);
        if (!pCell) continue;
        const tentativeG = current.g + 8.5;
        const prevG = gScore.get(targetKey);
        if (prevG === undefined || tentativeG < prevG) {
          gScore.set(targetKey, tentativeG);
          cameFrom.set(targetKey, curCell);
          open.push({
            cell: pCell,
            g: tentativeG,
            f: tentativeG + this.heuristic(pCell, goalCell),
          });
        }
      }
    }

    return this.reconstructPath(cameFrom, bestClosest, goal);
  }

  private heuristic(a: NavCell, b: NavCell): number {
    return Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y) * 1.8;
  }

  private reconstructPath(
    cameFrom: Map<string, NavCell>,
    endCell: NavCell,
    finalGoal: NavVec3
  ): NavVec3[] {
    const raw: NavVec3[] = [];
    let cur: NavCell | undefined = endCell;
    while (cur) {
      raw.push({ x: cur.x, y: cur.y, z: cur.z });
      cur = cameFrom.get(cur.key);
    }
    raw.reverse();
    if (raw.length > 1) raw.shift(); // skip starting cell
    // Lightly thin collinear waypoints
    const out: NavVec3[] = [];
    for (let i = 0; i < raw.length; i++) {
      if (i === 0 || i === raw.length - 1 || i % 2 === 0) {
        out.push(raw[i]);
      }
    }
    out.push({ x: finalGoal.x, y: finalGoal.y, z: finalGoal.z });
    return out;
  }
}
