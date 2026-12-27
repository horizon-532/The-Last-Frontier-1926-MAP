import * as THREE from 'three';

/**
 * High-speed spatial-hash 2D AABB collider grid for the entire 4 × 4 km city
 * and 8.5 × 8.5 km Blackwater County world.
 *
 * Collects exact footprints from both unique meshes (architecture, railway,
 * stables, storefronts) and GPU-instanced city/settlement buildings (LOD0/LOD1)
 * while skipping walkable ground, roads, boardwalks, water, AO skirts, smoke,
 * grass, and overhead canopies so players slide cleanly along walls & fences.
 */

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

export interface ExplorationCollider {
  resolveCircle: (x: number, z: number, radius: number, playerY: number) => [number, number];
  isBlocked: (x: number, z: number, y: number, pad?: number) => boolean;
  boxCount: number;
}

const SKIP_NAME_RE =
  /Terrain|Road|Yard|River|Creek|Boardwalk|Sidewalk|AoSkirt|Smoke|Grass|Reeds|Sagebrush|Sky|Ballast|Track|Rail|Sleeper|Trestle_Deck|Wheat|Barley|Plowed|Field|Platform/i;

const CELL_SIZE = 32;

export function buildExplorationCollider(worldGroup: THREE.Group): ExplorationCollider {
  worldGroup.updateMatrixWorld(true);

  const grid = new Map<string, ColliderBox[]>();
  const boxes: ColliderBox[] = [];

  const addBox = (b: ColliderBox) => {
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    // Skip tiny trim/rails and huge ground slabs
    if (w < 0.25 || d < 0.25 || w > 120 || d > 120) return;
    boxes.push(b);
    const x0 = Math.floor(b.minX / CELL_SIZE);
    const x1 = Math.floor(b.maxX / CELL_SIZE);
    const z0 = Math.floor(b.minZ / CELL_SIZE);
    const z1 = Math.floor(b.maxZ / CELL_SIZE);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const key = `${gx},${gz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(b);
      }
    }
  };

  const _box = new THREE.Box3();
  const _mat = new THREE.Matrix4();
  const _instBox = new THREE.Box3();

  // Track which LOD groups belong to extremeSettlements / cityMetropolis so we only index wall/body footprints once (LOD0)
  worldGroup.traverse((obj) => {
    if (SKIP_NAME_RE.test(obj.name)) return;

    // Walk up ancestry to skip excluded groups and non-structural clutter.
    let p: THREE.Object3D | null = obj;
    while (p && p !== worldGroup) {
      if (SKIP_NAME_RE.test(p.name)) return;
      if (p.name === 'Ground_Clutter_Logs_And_Stones' || p.name === 'Populated_Frontier_Life') return;
      p = p.parent;
    }

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    const stdMat = mesh.material as THREE.MeshStandardMaterial;
    // Skip transparent contact AO skirts, smoke, alpha-cutout leaves & emissive glass planes
    if (stdMat && (stdMat.transparent || stdMat.alphaTest > 0 || stdMat.depthWrite === false)) return;

    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const im = mesh as THREE.InstancedMesh;
      // Only collide against solid structural meshes (> 1.4m tall, e.g. trunks, buildings, barns, boulders)
      if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
      const bb = im.geometry.boundingBox;
      if (!bb) return;
      const geoH = bb.max.y - bb.min.y;
      const geoW = bb.max.x - bb.min.x;
      const geoD = bb.max.z - bb.min.z;
      if (geoH < 1.8) return;
      // Skip duplicated LOD1/LOD2 chunk layers (initially hidden) — index every LOD0 building once!
      if (im.parent && im.parent.parent && (im.parent.parent.name === 'Blackwater_Extreme_Settlements' || im.parent.parent.name === 'Blackwater_4km_Metropolis')) {
        if (!im.parent.visible) return;
        if (geoW < 1.0 || geoD < 1.0 || geoH < 2.2) return;
      }

      // Shrink slightly inward so player can walk cleanly under porches & eaves!
      const shrink = Math.min(1.4, Math.min(geoW, geoD) * 0.14);
      const localBox = new THREE.Box3(
        new THREE.Vector3(bb.min.x + shrink, bb.min.y, bb.min.z + shrink),
        new THREE.Vector3(bb.max.x - shrink, bb.max.y, bb.max.z - shrink),
      );
      // Skip huge merged meshes covering > 55m (like single-block roofs)
      if (geoW > 55 || geoD > 55) return;

      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, _mat);
        _instBox.copy(localBox).applyMatrix4(_mat).applyMatrix4(im.matrixWorld);
        if (_instBox.max.y - _instBox.min.y < 1.6) continue;
        // Skip floating canopy / second-floor trim boxes (only block if base touches near ground)
        if (_instBox.min.y > 1.8 && !im.parent?.parent?.name?.includes('Settlements') && !im.parent?.parent?.name?.includes('Metropolis')) continue;
        addBox({
          minX: _instBox.min.x,
          maxX: _instBox.max.x,
          minZ: _instBox.min.z,
          maxZ: _instBox.max.z,
          topY: _instBox.max.y,
        });
      }
      return;
    }

    // Standard single mesh (landmarks, storefronts, barns, bridge piers, fences)
    _box.setFromObject(mesh);
    const h = _box.max.y - _box.min.y;
    const w = _box.max.x - _box.min.x;
    const d = _box.max.z - _box.min.z;
    // Skip flat floors, high roofs, tiny trim & signboards
    if (h < 1.2 || _box.min.y > 2.2) return;
    if (w < 0.3 && d < 0.3) return;
    // Skip wide timber bridge decks & boardwalk platforms (walkable!)
    if (h < 0.7 && (w > 4 || d > 4)) return;
    addBox({
      minX: _box.min.x,
      maxX: _box.max.x,
      minZ: _box.min.z,
      maxZ: _box.max.z,
      topY: _box.max.y,
    });
  });

  const resolveCircle = (x: number, z: number, radius: number, playerY: number): [number, number] => {
    let px = x;
    let pz = z;
    const gx = Math.floor(px / CELL_SIZE);
    const gz = Math.floor(pz / CELL_SIZE);

    for (let pass = 0; pass < 2; pass++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(`${gx + dx},${gz + dz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const b = list[i];
            if (playerY > b.topY - 0.15) continue;
            const closestX = Math.max(b.minX, Math.min(px, b.maxX));
            const closestZ = Math.max(b.minZ, Math.min(pz, b.maxZ));
            const vx = px - closestX;
            const vz = pz - closestZ;
            const distSq = vx * vx + vz * vz;
            if (distSq < radius * radius) {
              if (distSq > 1e-6) {
                const dist = Math.sqrt(distSq);
                const push = radius - dist;
                px += (vx / dist) * push;
                pz += (vz / dist) * push;
              } else {
                // Inside box center — push out nearest axis
                const left = px - b.minX;
                const right = b.maxX - px;
                const back = pz - b.minZ;
                const front = b.maxZ - pz;
                const m = Math.min(left, right, back, front);
                if (m === left) px = b.minX - radius;
                else if (m === right) px = b.maxX + radius;
                else if (m === back) pz = b.minZ - radius;
                else pz = b.maxZ + radius;
              }
            }
          }
        }
      }
    }
    return [px, pz];
  };

  const isBlocked = (x: number, z: number, y: number, pad = 0.3): boolean => {
    const list = grid.get(`${Math.floor(x / CELL_SIZE)},${Math.floor(z / CELL_SIZE)}`);
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (y > b.topY) continue;
      if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
        return true;
      }
    }
    return false;
  };

  return { resolveCircle, isBlocked, boxCount: boxes.length };
}
