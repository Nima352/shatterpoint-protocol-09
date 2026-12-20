import type { AABB } from '../types/game';

export interface CylinderBody {
  x: number;
  y: number; // feet Y
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  height: number;
}

export interface CollisionResolution {
  grounded: boolean;
  hitWallNormalX: number;
  hitWallNormalZ: number;
  wallRunSurfaceSide: -1 | 0 | 1;
  wallRunNormalX: number;
  wallRunNormalZ: number;
  steppedUp: boolean;
  vaultCandidateTopY: number | null;
}

export const STEP_UP_HEIGHT = 0.52;
export const VAULT_MIN_HEIGHT = 0.55;
export const VAULT_MAX_HEIGHT = 1.48;

export function cylinderIntersectsAABB(
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  box: AABB
): boolean {
  if (box.disabled) return false;
  if (y + height <= box.minY + 0.001 || y >= box.maxY - 0.001) {
    return false;
  }
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  return dx * dx + dz * dz < radius * radius;
}

export function resolvePlayerCollisions(
  body: CylinderBody,
  colliders: readonly AABB[],
  forwardX: number,
  forwardZ: number,
  rightX: number,
  rightZ: number
): CollisionResolution {
  let grounded = false;
  let hitWallNormalX = 0;
  let hitWallNormalZ = 0;
  let steppedUp = false;
  let vaultCandidateTopY: number | null = null;

  // Floor clamp safety: arena lowest floor is at y = 0 (central pit floor is y = -1.6)
  // Resolve vertical contacts first for ceilings & landing
  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (box.disabled) continue;
    const closestX = Math.max(box.minX, Math.min(body.x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(body.z, box.maxZ));
    const dx = body.x - closestX;
    const dz = body.z - closestZ;
    const horizDistSq = dx * dx + dz * dz;

    if (horizDistSq >= body.radius * body.radius * 0.96) continue;

    // Standing on top of box or landing on it (stair step-up > 0.14m is handled below with headroom checks)
    if (body.vy <= 0.05 && body.y <= box.maxY + 0.08 && body.y >= box.maxY - 0.14) {
      body.y = box.maxY;
      body.vy = 0;
      grounded = true;
    } else if (body.vy > 0 && body.y + body.height >= box.minY && body.y < box.minY) {
      // Hitting ceiling
      body.y = box.minY - body.height;
      body.vy = 0;
    }
  }

  // Horizontal pushout + smooth step-up + vault detection
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.disabled) continue;
      if (!cylinderIntersectsAABB(body.x, body.y, body.z, body.radius, body.height, box)) {
        continue;
      }

      const deltaTop = box.maxY - body.y;
      // Smooth step-up for stairs and low curbs
      if (deltaTop > 0 && deltaTop <= STEP_UP_HEIGHT && body.vy <= 2.5) {
        // Verify headroom above box.maxY
        let blocked = false;
        for (let j = 0; j < colliders.length; j++) {
          if (j === i) continue;
          if (
            cylinderIntersectsAABB(
              body.x,
              box.maxY + 0.02,
              body.z,
              body.radius * 0.9,
              body.height,
              colliders[j]
            )
          ) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          body.y = box.maxY;
          if (body.vy < 0) body.vy = 0;
          grounded = true;
          steppedUp = true;
          continue;
        }
      }

      // Check vault candidate for waist-high tactical cover
      if (
        (box.tag === 'cover' || box.tag === 'stairs') &&
        deltaTop >= VAULT_MIN_HEIGHT &&
        deltaTop <= VAULT_MAX_HEIGHT
      ) {
        vaultCandidateTopY = box.maxY;
      }

      // Compute minimum horizontal penetration axis
      const closestX = Math.max(box.minX, Math.min(body.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(body.z, box.maxZ));
      let dx = body.x - closestX;
      let dz = body.z - closestZ;
      const distSq = dx * dx + dz * dz;

      let nx = 0;
      let nz = 0;
      let push = 0;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        push = body.radius - dist;
      } else {
        // Center is inside AABB: push out along shallowest axis
        const penLeft = body.x - box.minX;
        const penRight = box.maxX - body.x;
        const penBack = body.z - box.minZ;
        const penFront = box.maxZ - body.z;
        const minPen = Math.min(penLeft, penRight, penBack, penFront);
        if (minPen === penLeft) {
          nx = -1;
          push = penLeft + body.radius;
        } else if (minPen === penRight) {
          nx = 1;
          push = penRight + body.radius;
        } else if (minPen === penBack) {
          nz = -1;
          push = penBack + body.radius;
        } else {
          nz = 1;
          push = penFront + body.radius;
        }
      }

      body.x += nx * (push + 0.001);
      body.z += nz * (push + 0.001);
      hitWallNormalX = nx;
      hitWallNormalZ = nz;

      // Slide velocity along wall tangent
      const vn = body.vx * nx + body.vz * nz;
      if (vn < 0) {
        body.vx -= vn * nx;
        body.vz -= vn * nz;
      }
    }
  }

  // Detect nearby marked wall-run surfaces on left or right side
  let wallRunSurfaceSide: -1 | 0 | 1 = 0;
  let wallRunNormalX = 0;
  let wallRunNormalZ = 0;
  const probeDist = body.radius + 0.55;

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (box.disabled || box.tag !== 'wallrun') continue;
    if (body.y + body.height < box.minY + 0.4 || body.y > box.maxY - 0.4) continue;

    // Probe right side
    const rx = body.x + rightX * probeDist;
    const rz = body.z + rightZ * probeDist;
    if (rx >= box.minX && rx <= box.maxX && rz >= box.minZ && rz <= box.maxZ) {
      // Compute box normal facing player
      const cx = Math.max(box.minX, Math.min(body.x, box.maxX));
      const cz = Math.max(box.minZ, Math.min(body.z, box.maxZ));
      const dx = body.x - cx;
      const dz = body.z - cz;
      const len = Math.hypot(dx, dz) || 1;
      wallRunSurfaceSide = 1;
      wallRunNormalX = dx / len;
      wallRunNormalZ = dz / len;
      break;
    }

    // Probe left side
    const lx = body.x - rightX * probeDist;
    const lz = body.z - rightZ * probeDist;
    if (lx >= box.minX && lx <= box.maxX && lz >= box.minZ && lz <= box.maxZ) {
      const cx = Math.max(box.minX, Math.min(body.x, box.maxX));
      const cz = Math.max(box.minZ, Math.min(body.z, box.maxZ));
      const dx = body.x - cx;
      const dz = body.z - cz;
      const len = Math.hypot(dx, dz) || 1;
      wallRunSurfaceSide = -1;
      wallRunNormalX = dx / len;
      wallRunNormalZ = dz / len;
      break;
    }
  }

  // Also probe directly ahead for cover vaulting even if slightly separated
  if (vaultCandidateTopY === null) {
    const fx = body.x + forwardX * (body.radius + 0.42);
    const fz = body.z + forwardZ * (body.radius + 0.42);
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.disabled || box.tag !== 'cover') continue;
      if (fx >= box.minX && fx <= box.maxX && fz >= box.minZ && fz <= box.maxZ) {
        const deltaTop = box.maxY - body.y;
        if (deltaTop >= VAULT_MIN_HEIGHT && deltaTop <= VAULT_MAX_HEIGHT) {
          vaultCandidateTopY = box.maxY;
          break;
        }
      }
    }
  }

  // Absolute failsafe floor clamp so the player can never fall into the void
  if (body.y < -2.0) {
    body.y = 0.05;
    body.vy = 0;
    grounded = true;
  }

  return {
    grounded,
    hitWallNormalX,
    hitWallNormalZ,
    wallRunSurfaceSide,
    wallRunNormalX,
    wallRunNormalZ,
    steppedUp,
    vaultCandidateTopY,
  };
}
