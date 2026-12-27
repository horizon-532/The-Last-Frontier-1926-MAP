import * as THREE from 'three';
import {
  WORLD_CONFIG,
  ROAD_SEGMENTS,
  createSeededRandom,
  distanceToSegment,
  getCreekCenterX,
  getRiverCenterX,
  isNearRailway,
} from './worldConfig';
import { getGroundHeightAt } from './terrain';
import type { MaterialLibrary } from './materials';

/**
 * Extreme Settlement Density & Architectural Detail System for Blackwater County (1926).
 *
 * Adds ~1,300+ visually distinct, multi-part 1920s Western houses, cottages, log cabins,
 * brick residences, merchant homes, worker rows, boarding houses, barns, and workshops
 * across connected village grids and expanded town neighborhoods — while preserving ALL
 * existing 8,500 × 8,500m terrain, landmarks, roads, railway, river, and gameplay systems.
 *
 * Performance Architecture:
 * - 10 composite architectural archetypes merged per material bucket into LOD0 / LOD1 / LOD2
 * - Spatial 240m × 240m chunk streaming with distance-based 3-level LOD switching
 * - Per-instance PBR color tinting (SRGB weathered palettes) over shared normal/roughness maps
 * - GPU-instanced fences, street lamps, rain barrels, supply crates, carts, and chimney smoke
 * - Zero per-frame GC allocations; throttled LOD updates (runs only when camera moves >= 6m)
 */

export type ArchetypeId =
  | 'cottage'
  | 'family_house'
  | 'two_story_western'
  | 'farmhouse'
  | 'log_cabin'
  | 'brick_house'
  | 'merchant_house'
  | 'worker_cottage'
  | 'boarding_house'
  | 'barn_workshop';

export interface SettlementLodConfig {
  lod0Dist: number;
  lod1Dist: number;
  maxDist: number;
  castLod1Shadow: boolean;
  showProps: boolean;
  showSmoke: boolean;
}

export interface ExtremeSettlementsHandle {
  group: THREE.Group;
  houseCount: number;
  update: (elapsedSeconds: number, cameraPos: THREE.Vector3, cfg: SettlementLodConfig) => void;
  setAnisotropy: (anisotropy: number) => void;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// 1. GEOMETRY BUILDER (MERGED BY MATERIAL BUCKET, ZERO GARBAGE ATTRIBUTES)
// ---------------------------------------------------------------------------

type BucketName = 'wall' | 'roof' | 'trim' | 'porch' | 'stone' | 'brick' | 'glass' | 'glassLit' | 'ao';

interface GeoBucket {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  vertexCount: number;
}

function emptyBucket(): GeoBucket {
  return { positions: [], normals: [], uvs: [], indices: [], vertexCount: 0 };
}

class ArchetypeBuilder {
  private buckets: Partial<Record<BucketName, GeoBucket>> = {};
  private chimneyTop = new THREE.Vector3(0, 6, 0);
  private hasChimney = false;
  private footprintW = 8;
  private footprintD = 8;

  setFootprint(w: number, d: number): void {
    this.footprintW = w;
    this.footprintD = d;
  }

  setChimney(x: number, y: number, z: number): void {
    this.chimneyTop.set(x, y, z);
    this.hasChimney = true;
  }

  private getBucket(name: BucketName): GeoBucket {
    let b = this.buckets[name];
    if (!b) {
      b = emptyBucket();
      this.buckets[name] = b;
    }
    return b;
  }

  addGeo(
    bucketName: BucketName,
    geo: THREE.BufferGeometry,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    uvScale = 1,
  ): void {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1),
    );
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const b = this.getBucket(bucketName);
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      b.positions.push(v.x, v.y, v.z);
      if (norm) {
        n.fromBufferAttribute(norm, i).applyMatrix3(nm).normalize();
        b.normals.push(n.x, n.y, n.z);
      } else {
        b.normals.push(0, 1, 0);
      }
      if (uv) {
        b.uvs.push(uv.getX(i) * uvScale, uv.getY(i) * uvScale);
      } else {
        b.uvs.push(0, 0);
      }
    }

    if (geo.index) {
      for (let i = 0; i < geo.index.count; i++) {
        b.indices.push(geo.index.getX(i) + b.vertexCount);
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        b.indices.push(b.vertexCount + i);
      }
    }
    b.vertexCount += pos.count;
    geo.dispose();
  }

  box(
    bucket: BucketName,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    uvScale = 1,
  ): void {
    this.addGeo(bucket, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz, uvScale);
  }

  cyl(
    bucket: BucketName,
    rt: number,
    rb: number,
    h: number,
    seg: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void {
    this.addGeo(bucket, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz);
  }

  /** Extruded pitched gable roof (ridge along X) + triangular infill walls + ridge cap + rafter tails. */
  gableRoof(
    w: number,
    d: number,
    yBase: number,
    rise: number,
    overhang: number,
    detailed: boolean,
    wallBucket: BucketName = 'wall',
    offsetX = 0,
    offsetZ = 0,
    rotY = 0,
  ): void {
    const shape = new THREE.Shape();
    shape.moveTo(-d * 0.5 - overhang, -0.06);
    shape.lineTo(0, rise);
    shape.lineTo(d * 0.5 + overhang, -0.06);
    shape.lineTo(d * 0.5 + overhang, 0.14);
    shape.lineTo(0, rise + 0.2);
    shape.lineTo(-d * 0.5 - overhang, 0.14);
    shape.closePath();

    const rGeo = new THREE.ExtrudeGeometry(shape, { depth: w + overhang * 2, bevelEnabled: false });
    rGeo.rotateY(Math.PI / 2);
    rGeo.translate(-(w + overhang * 2) * 0.5, 0, 0);
    this.addGeo('roof', rGeo, offsetX, yBase, offsetZ, 0, rotY, 0, 0.24);

    // Triangular gable end wall infill
    const wShape = new THREE.Shape();
    wShape.moveTo(-d * 0.5, 0);
    wShape.lineTo(0, rise);
    wShape.lineTo(d * 0.5, 0);
    wShape.closePath();
    const wGeo = new THREE.ExtrudeGeometry(wShape, { depth: w - 0.04, bevelEnabled: false });
    wGeo.rotateY(Math.PI / 2);
    wGeo.translate(-(w - 0.04) * 0.5, 0, 0);
    this.addGeo(wallBucket, wGeo, offsetX, yBase, offsetZ, 0, rotY, 0, 0.25);

    if (detailed) {
      // Ridge cap beam & bargeboard trim
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const rxOff = (lx: number, lz: number): [number, number] => [
        offsetX + lx * cosR + lz * sinR,
        offsetZ - lx * sinR + lz * cosR,
      ];
      this.box('trim', w + overhang * 2 + 0.08, 0.18, 0.26, offsetX, yBase + rise + 0.16, offsetZ, 0, rotY, 0);
      // Exposed rafter tails along front and back eaves
      const rafters = Math.max(4, Math.floor(w / 1.55));
      for (const sz of [-1, 1]) {
        for (let i = 0; i < rafters; i++) {
          const lx = -w * 0.45 + (i / (rafters - 1)) * w * 0.9;
          const lz = sz * (d * 0.5 + overhang * 0.45);
          const [wx, wz] = rxOff(lx, lz);
          this.box('trim', 0.1, 0.13, overhang + 0.16, wx, yBase - 0.06, wz, sz * 0.28, rotY, 0);
        }
      }
    }
  }

  /** Extruded gambrel barn roof along Z. */
  gambrelRoof(w: number, d: number, yBase: number, rise: number, overhang: number, wallBucket: BucketName = 'wall'): void {
    const hw = w * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hw - overhang, -0.08);
    shape.lineTo(-hw * 0.62, rise * 0.64);
    shape.lineTo(0, rise);
    shape.lineTo(hw * 0.62, rise * 0.64);
    shape.lineTo(hw + overhang, -0.08);
    shape.lineTo(hw + overhang - 0.08, 0.16);
    shape.lineTo(hw * 0.62, rise * 0.64 + 0.22);
    shape.lineTo(0, rise + 0.22);
    shape.lineTo(-hw * 0.62, rise * 0.64 + 0.22);
    shape.lineTo(-hw - overhang + 0.08, 0.16);
    shape.closePath();

    const rGeo = new THREE.ExtrudeGeometry(shape, { depth: d + overhang * 2, bevelEnabled: false });
    rGeo.translate(0, 0, -(d + overhang * 2) * 0.5);
    this.addGeo('roof', rGeo, 0, yBase, 0, 0, 0, 0, 0.22);

    const wShape = new THREE.Shape();
    wShape.moveTo(-hw, 0);
    wShape.lineTo(-hw * 0.62, rise * 0.64);
    wShape.lineTo(0, rise);
    wShape.lineTo(hw * 0.62, rise * 0.64);
    wShape.lineTo(hw, 0);
    wShape.closePath();
    const wGeo = new THREE.ExtrudeGeometry(wShape, { depth: d - 0.04, bevelEnabled: false });
    wGeo.translate(0, 0, -(d - 0.04) * 0.5);
    this.addGeo(wallBucket, wGeo, 0, yBase, 0, 0, 0, 0, 0.22);
  }

  /** Horizontal beveled clapboard plank relief bands for authentic non-flat wall silhouettes. */
  clapboardRelief(w: number, h: number, d: number, yStart: number, step = 0.72, wallBucket: BucketName = 'wall'): void {
    const count = Math.floor(h / step);
    for (let i = 1; i < count; i++) {
      const py = yStart + i * step;
      this.box(wallBucket, w + 0.07, 0.09, d + 0.07, 0, py, 0);
    }
    // Corner timber trim boards
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box('trim', 0.19, h + 0.08, 0.19, sx * (w * 0.5), yStart + h * 0.5, sz * (d * 0.5));
      }
    }
  }

  /** Individually stacked horizontal notched log walls for authentic mountain log cabins. */
  logCourses(w: number, h: number, d: number, yStart: number, overhang = 0.42): void {
    const r = 0.175;
    const rows = Math.floor(h / (r * 1.82));
    for (let i = 0; i < rows; i++) {
      const ly = yStart + r + i * r * 1.82;
      // Front & back logs extending past corners for interlocking notches
      this.cyl('wall', r, r, w + overhang * 2, 6, 0, ly, d * 0.5, 0, 0, Math.PI / 2);
      this.cyl('wall', r, r, w + overhang * 2, 6, 0, ly, -d * 0.5, 0, 0, Math.PI / 2);
      // Left & right logs offset half a log height vertically
      this.cyl('wall', r, r, d + overhang * 2, 6, -w * 0.5, ly + r * 0.85, 0, Math.PI / 2, 0, 0);
      this.cyl('wall', r, r, d + overhang * 2, 6, w * 0.5, ly + r * 0.85, 0, Math.PI / 2, 0, 0);
    }
  }

  /** Multi-pane framed window with sill, crown lintel, mullions & optional shutters. */
  window(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY = 0,
    lit = false,
    shutters = false,
    detailed = true,
  ): void {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const wp = (lx: number, ly: number, lz: number): [number, number, number] => [
      x + lx * cos + lz * sin,
      y + ly,
      z - lx * sin + lz * cos,
    ];
    const [gx, gy, gz] = wp(0, 0, 0.02);
    this.box(lit ? 'glassLit' : 'glass', w, h, 0.05, gx, gy, gz, 0, rotY, 0);
    if (!detailed) return;

    const ft = 0.085;
    // Top crown lintel & bottom projecting sill
    const [lx1, ly1, lz1] = wp(0, h * 0.5 + ft * 0.8, 0.06);
    this.box('trim', w + ft * 3.2, ft * 1.4, 0.16, lx1, ly1, lz1, 0, rotY, 0);
    const [sx1, sy1, sz1] = wp(0, -h * 0.5 - ft * 0.55, 0.075);
    this.box('trim', w + ft * 3.0, ft * 1.35, 0.2, sx1, sy1, sz1, 0, rotY, 0);
    // Side jambs & mullions
    for (const sx of [-1, 1]) {
      const [jx, jy, jz] = wp(sx * (w * 0.5 + ft * 0.45), 0, 0.045);
      this.box('trim', ft, h, 0.12, jx, jy, jz, 0, rotY, 0);
    }
    const [mx, my, mz] = wp(0, 0, 0.05);
    this.box('trim', 0.045, h, 0.07, mx, my, mz, 0, rotY, 0);
    const [hx, hy, hz] = wp(0, 0.06, 0.05);
    this.box('trim', w, 0.045, 0.07, hx, hy, hz, 0, rotY, 0);

    if (shutters) {
      const sw = Math.min(0.42, w * 0.34);
      for (const sx of [-1, 1]) {
        const [shx, shy, shz] = wp(sx * (w * 0.5 + ft + sw * 0.5 + 0.02), 0, 0.05);
        this.box('trim', sw, h * 0.94, 0.06, shx, shy, shz, 0, rotY, 0);
      }
    }
  }

  /** Panelled frontier door with transom, frame casing & knob. */
  door(x: number, y: number, z: number, w = 1.05, h = 2.15, rotY = 0, detailed = true): void {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const wp = (lx: number, ly: number, lz: number): [number, number, number] => [
      x + lx * cos + lz * sin,
      y + ly,
      z - lx * sin + lz * cos,
    ];
    const [dx, dy, dz] = wp(0, 0, 0.02);
    this.box('trim', w, h, 0.08, dx, dy, dz, 0, rotY, 0);
    if (!detailed) return;
    const [gx, gy, gz] = wp(0, h * 0.22, 0.06);
    this.box('glass', w * 0.58, h * 0.32, 0.04, gx, gy, gz, 0, rotY, 0);
    const [tx, ty, tz] = wp(0, h * 0.5 + 0.08, 0.065);
    this.box('trim', w + 0.26, 0.14, 0.16, tx, ty, tz, 0, rotY, 0);
  }

  /** Covered front porch with plank deck, steps, posts, knee braces & optional railing. */
  porch(
    width: number,
    depth: number,
    deckY: number,
    roofY: number,
    posts: number,
    centerZ: number,
    rail: boolean,
    detailed: boolean,
    offsetX = 0,
  ): void {
    const pz = centerZ + depth * 0.5;
    // Deep foundation piers below porch so slopes never expose floating decks
    this.box('stone', width - 0.1, deckY + 3.0, depth - 0.1, offsetX, (deckY - 3.0) * 0.5, pz);
    this.box('porch', width, 0.2, depth, offsetX, deckY + 0.06, pz);

    const roofThick = 0.15;
    this.box('roof', width + 0.42, roofThick, depth + 0.42, offsetX, roofY, pz + 0.1, 0.17, 0, 0);
    if (!detailed) return;

    // Front fascia & exposed steps
    this.box('trim', width + 0.46, 0.18, 0.1, offsetX, roofY - 0.14, centerZ + depth + 0.26);
    this.box('porch', Math.min(2.4, width * 0.34), Math.max(0.18, deckY * 0.55), 0.46, offsetX, deckY * 0.275, centerZ + depth + 0.22);
    this.box('porch', Math.min(2.4, width * 0.34), 0.16, 0.44, offsetX, 0.08, centerZ + depth + 0.62);

    const postH = roofY - deckY - 0.18;
    for (let i = 0; i < posts; i++) {
      const px = offsetX + (posts === 1 ? 0 : -width * 0.45 + (i / (posts - 1)) * width * 0.9);
      this.box('trim', 0.16, postH, 0.16, px, deckY + postH * 0.5 + 0.1, centerZ + depth - 0.18);
      // Decorative diagonal knee braces
      this.box('trim', 0.46, 0.08, 0.09, px - 0.18, deckY + postH - 0.2, centerZ + depth - 0.18, 0, 0, Math.PI * 0.25);
      this.box('trim', 0.46, 0.08, 0.09, px + 0.18, deckY + postH - 0.2, centerZ + depth - 0.18, 0, 0, -Math.PI * 0.25);
    }

    if (rail) {
      const railH = 0.88;
      // Leave central opening for entry steps
      for (const sx of [-1, 1]) {
        const segW = Math.max(0.8, width * 0.32);
        const rx = offsetX + sx * (width * 0.46 - segW * 0.5);
        this.box('trim', segW, 0.08, 0.1, rx, deckY + railH, centerZ + depth - 0.18);
        this.box('trim', segW, 0.07, 0.08, rx, deckY + 0.22, centerZ + depth - 0.18);
        const bals = Math.max(3, Math.floor(segW * 2.1));
        for (let b = 0; b <= bals; b++) {
          const bx = rx - segW * 0.45 + (b / bals) * segW * 0.9;
          this.box('porch', 0.05, railH - 0.22, 0.05, bx, deckY + railH * 0.5 + 0.08, centerZ + depth - 0.18);
        }
      }
    }
  }

  /** Brick or stone chimney with stepped cap & iron flue pipe. */
  chimney(x: number, yBase: number, z: number, height: number, bucket: BucketName = 'brick', detailed = true): void {
    this.box(bucket, 0.86, height, 0.86, x, yBase + height * 0.5, z);
    if (detailed) {
      this.box('stone', 1.06, 0.22, 1.06, x, yBase + height + 0.08, z);
      this.cyl('trim', 0.18, 0.18, 0.55, 7, x, yBase + height + 0.42, z);
    }
    this.setChimney(x, yBase + height + 0.65, z);
  }

  /** Deep stone foundation plinth extending down to y = -3.4m so zero houses float on rolling terrain. */
  foundation(w: number, d: number, topY: number, offsetX = 0, offsetZ = 0): void {
    const h = topY + 3.4;
    this.box('stone', w + 0.32, h, d + 0.32, offsetX, -3.4 + h * 0.5, offsetZ, 0, 0, 0, 0.35);
  }

  /** Soft contact ambient occlusion skirt slightly above local ground. */
  contactAo(): void {
    const geo = new THREE.PlaneGeometry(this.footprintW + 3.0, this.footprintD + 3.4);
    geo.rotateX(-Math.PI / 2);
    this.addGeo('ao', geo, 0, 0.05, 0.4);
  }

  build(): {
    geometries: Partial<Record<BucketName, THREE.BufferGeometry>>;
    chimneyTop: THREE.Vector3 | null;
  } {
    const geometries: Partial<Record<BucketName, THREE.BufferGeometry>> = {};
    for (const key of Object.keys(this.buckets) as BucketName[]) {
      const b = this.buckets[key]!;
      if (b.vertexCount === 0) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
      g.setIndex(b.indices);
      geometries[key] = g;
    }
    return { geometries, chimneyTop: this.hasChimney ? this.chimneyTop.clone() : null };
  }
}

// ---------------------------------------------------------------------------
// 2. TEN DISTINCT 1926 WESTERN ARCHITECTURAL ARCHETYPES (LOD0 / LOD1 / LOD2)
// ---------------------------------------------------------------------------

interface ArchetypeTemplate {
  id: ArchetypeId;
  wallBucketType: 'clapboard' | 'brick' | 'log';
  lod0: Partial<Record<BucketName, THREE.BufferGeometry>>;
  lod1: Partial<Record<BucketName, THREE.BufferGeometry>>;
  lod2: Partial<Record<BucketName, THREE.BufferGeometry>>;
  chimneyTop: THREE.Vector3 | null;
}

function buildArchetype(id: ArchetypeId): ArchetypeTemplate {
  const mk = (lod: 0 | 1 | 2): { b: ArchetypeBuilder } => ({ b: new ArchetypeBuilder() });
  let wallBucketType: 'clapboard' | 'brick' | 'log' = 'clapboard';

  const assemble = (lod: 0 | 1 | 2): ArchetypeBuilder => {
    const d0 = lod === 0;
    const d1 = lod <= 1;
    const { b } = mk(lod);

    if (id === 'cottage') {
      const w = 7.4, d = 6.4, fH = 0.42, wH = 3.15;
      b.setFootprint(w, d + 2.0);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.32);
      if (d0) b.clapboardRelief(w, wH, d, fH, 0.65);
      b.gableRoof(w, d, fH + wH, 2.3, 0.46, d0);
      if (d1) {
        b.porch(w * 0.78, 1.95, fH, fH + 2.65, 3, d * 0.5, true, d0);
        b.door(0, fH + 1.1, d * 0.5, 1.0, 2.05, 0, d0);
        b.window(-2.2, fH + 1.55, d * 0.5, 1.05, 1.25, 0, false, true, d0);
        b.window(2.2, fH + 1.55, d * 0.5, 1.05, 1.25, 0, true, true, d0);
        b.window(-1.8, fH + 1.55, -d * 0.5, 1.0, 1.2, Math.PI, false, false, d0);
        b.window(1.8, fH + 1.55, -d * 0.5, 1.0, 1.2, Math.PI, false, false, d0);
        b.window(-w * 0.5, fH + 1.55, 0, 1.0, 1.2, -Math.PI / 2, false, true, d0);
        b.window(w * 0.5, fH + 1.55, 0, 1.0, 1.2, Math.PI / 2, false, true, d0);
        b.chimney(w * 0.28, fH + wH + 0.4, -d * 0.18, 2.6, 'brick', d0);
      }
    } else if (id === 'family_house') {
      // L-shaped intersecting cross-gable family house
      const w = 9.4, d = 7.4, fH = 0.48, wH = 3.55;
      b.setFootprint(w + 1.0, d + 2.8);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.28);
      b.foundation(4.4, 3.2, fH, -w * 0.26, d * 0.5 + 1.4);
      b.box('wall', 4.4, wH, 3.2, -w * 0.26, fH + wH * 0.5, d * 0.5 + 1.4, 0, 0, 0, 0.28);
      if (d0) b.clapboardRelief(w, wH, d, fH, 0.68);
      b.gableRoof(w, d, fH + wH, 2.85, 0.5, d0);
      b.gableRoof(3.6, 4.4, fH + wH, 2.35, 0.42, d0, 'wall', -w * 0.26, d * 0.5 + 1.15, Math.PI / 2);
      if (d1) {
        b.porch(5.0, 2.1, fH, fH + 2.85, 3, d * 0.5, true, d0, 2.0);
        b.door(1.5, fH + 1.12, d * 0.5, 1.08, 2.15, 0, d0);
        b.window(-w * 0.26, fH + 1.65, d * 0.5 + 3.0, 1.3, 1.45, 0, true, true, d0);
        b.window(3.3, fH + 1.65, d * 0.5, 1.15, 1.4, 0, false, true, d0);
        b.window(-2.8, fH + 1.65, -d * 0.5, 1.15, 1.4, Math.PI, false, false, d0);
        b.window(2.8, fH + 1.65, -d * 0.5, 1.15, 1.4, Math.PI, false, false, d0);
        b.window(w * 0.5, fH + 1.65, 0, 1.15, 1.4, Math.PI / 2, false, true, d0);
        b.chimney(w * 0.3, fH + wH + 0.6, -d * 0.2, 3.0, 'brick', d0);
      }
    } else if (id === 'two_story_western') {
      const w = 9.2, d = 8.0, fH = 0.52, wH = 6.35;
      b.setFootprint(w, d + 2.5);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.25);
      if (d0) {
        b.clapboardRelief(w, wH, d, fH, 0.78);
        // Floor belt course trim & heavy cornice band
        b.box('trim', w + 0.24, 0.18, d + 0.24, 0, fH + 3.25, 0);
        b.box('trim', w + 0.42, 0.24, d + 0.42, 0, fH + wH - 0.08, 0);
      }
      b.gableRoof(w, d, fH + wH, 3.1, 0.52, d0);
      // Front dormer window
      if (d1) {
        b.box('wall', 2.4, 1.65, 2.2, 0, fH + wH + 1.05, d * 0.24);
        b.gableRoof(2.2, 2.4, fH + wH + 1.85, 0.85, 0.22, false, 'wall', 0, d * 0.26, Math.PI / 2);
        // Double-height front porch + upper balcony deck & rail
        b.porch(w * 0.9, 2.15, fH, fH + 3.25, 4, d * 0.5, true, d0);
        if (d0) {
          b.box('porch', w * 0.88, 0.16, 2.05, 0, fH + 3.36, d * 0.5 + 1.02);
          b.box('trim', w * 0.88, 0.09, 0.1, 0, fH + 4.24, d * 0.5 + 1.96);
          for (const px of [-w * 0.4, -w * 0.14, w * 0.14, w * 0.4]) {
            b.box('trim', 0.14, 0.9, 0.14, px, fH + 3.8, d * 0.5 + 1.96);
          }
        }
        b.door(0, fH + 1.12, d * 0.5, 1.15, 2.15, 0, d0);
        for (const wx of [-2.8, 2.8]) {
          b.window(wx, fH + 1.65, d * 0.5, 1.15, 1.45, 0, wx > 0, true, d0);
          b.window(wx, fH + 4.85, d * 0.5, 1.15, 1.45, 0, false, true, d0);
          b.window(wx, fH + 1.65, -d * 0.5, 1.15, 1.45, Math.PI, false, false, d0);
          b.window(wx, fH + 4.85, -d * 0.5, 1.15, 1.45, Math.PI, false, false, d0);
        }
        b.window(0, fH + 4.85, d * 0.5, 1.1, 1.45, 0, true, false, d0);
        b.chimney(-w * 0.34, fH + wH + 0.5, -d * 0.2, 3.2, 'brick', d0);
        b.chimney(w * 0.34, fH + wH + 0.5, -d * 0.2, 3.0, 'brick', d0);
      }
    } else if (id === 'farmhouse') {
      const w = 10.2, d = 7.8, fH = 0.55, wH = 3.6;
      b.setFootprint(w + 2.8, d + 2.4);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.28);
      // Side lean-to summer kitchen wing
      b.foundation(2.8, 5.2, fH, w * 0.5 + 1.35, -0.4);
      b.box('wall', 2.8, 2.7, 5.2, w * 0.5 + 1.35, fH + 1.35, -0.4, 0, 0, 0, 0.32);
      b.box('roof', 3.4, 0.16, 5.8, w * 0.5 + 1.5, fH + 2.95, -0.4, 0, 0, -0.26, 0.28);
      if (d0) b.clapboardRelief(w, wH, d, fH, 0.7);
      b.gableRoof(w, d, fH + wH, 2.95, 0.54, d0);
      if (d1) {
        b.porch(w * 0.94, 2.2, fH, fH + 2.9, 4, d * 0.5, true, d0);
        b.door(0, fH + 1.12, d * 0.5, 1.1, 2.15, 0, d0);
        for (const wx of [-3.3, -1.7, 1.7, 3.3]) {
          b.window(wx, fH + 1.7, d * 0.5, 1.05, 1.4, 0, wx === 1.7, true, d0);
        }
        b.window(-2.8, fH + 1.7, -d * 0.5, 1.1, 1.35, Math.PI, false, true, d0);
        b.window(2.8, fH + 1.7, -d * 0.5, 1.1, 1.35, Math.PI, false, true, d0);
        b.chimney(-w * 0.26, fH + wH + 0.5, -d * 0.15, 3.1, 'brick', d0);
      }
    } else if (id === 'log_cabin') {
      wallBucketType = 'log';
      const w = 7.4, d = 6.0, fH = 0.42, wH = 3.05;
      b.setFootprint(w + 1.2, d + 2.4);
      if (d0) b.contactAo();
      b.foundation(w + 0.3, d + 0.3, fH);
      if (d0) {
        // Individually stacked horizontal cylindrical logs with notched corners!
        b.logCourses(w, wH, d, fH, 0.48);
      } else {
        b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.45);
      }
      b.gableRoof(w, d, fH + wH, 2.45, 0.62, d0);
      if (d1) {
        b.porch(w * 0.92, 1.95, fH, fH + 2.55, 3, d * 0.5, true, d0);
        b.door(0, fH + 1.05, d * 0.5, 0.98, 2.0, 0, d0);
        b.window(-2.1, fH + 1.5, d * 0.5, 0.98, 1.1, 0, true, true, d0);
        b.window(2.1, fH + 1.5, d * 0.5, 0.98, 1.1, 0, false, true, d0);
        b.window(0, fH + 1.5, -d * 0.5, 1.05, 1.1, Math.PI, false, false, d0);
        // Chunky tapered river-stone hearth chimney on side gable wall
        b.box('stone', 1.45, 2.4, 1.9, w * 0.5 + 0.55, fH + 1.2, 0);
        b.chimney(w * 0.5 + 0.48, fH + 2.2, 0, 3.85, 'stone', d0);
      }
    } else if (id === 'brick_house') {
      wallBucketType = 'brick';
      const w = 8.6, d = 9.2, fH = 0.58, wH = 6.2;
      b.setFootprint(w + 0.8, d + 2.0);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.25);
      // Sandstone corner quoins, mid belt course & cornice
      if (d1) {
        b.box('stone', w + 0.28, 0.28, d + 0.28, 0, fH + 3.1, 0);
        b.box('stone', w + 0.48, 0.36, d + 0.48, 0, fH + wH - 0.12, 0);
      }
      if (d0) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            for (let q = 0; q < 6; q++) {
              b.box('stone', 0.44, 0.42, 0.44, sx * (w * 0.5 + 0.02), fH + 0.55 + q * 0.96, sz * (d * 0.5 + 0.02));
            }
          }
        }
      }
      // Pitched slate gable roof tucked behind masonry parapet ends
      b.gableRoof(w, d, fH + wH, 2.35, 0.38, d0, 'wall');
      if (d1) {
        // Sandstone front stoop & stairs
        b.box('stone', 3.4, fH + 0.1, 1.85, 0, (fH + 0.1) * 0.5, d * 0.5 + 0.92);
        b.box('stone', 3.2, 0.24, 0.55, 0, 0.12, d * 0.5 + 2.1);
        b.box('trim', 3.6, 0.18, 2.0, 0, fH + 2.95, d * 0.5 + 0.98);
        b.door(0, fH + 1.15, d * 0.5, 1.15, 2.2, 0, d0);
        for (const wx of [-2.6, 2.6]) {
          b.window(wx, fH + 1.65, d * 0.5, 1.2, 1.6, 0, wx < 0, false, d0);
          b.window(wx, fH + 4.75, d * 0.5, 1.2, 1.6, 0, false, false, d0);
          b.window(wx, fH + 1.65, -d * 0.5, 1.2, 1.55, Math.PI, false, false, d0);
          b.window(wx, fH + 4.75, -d * 0.5, 1.2, 1.55, Math.PI, false, false, d0);
        }
        b.window(0, fH + 4.75, d * 0.5, 1.2, 1.6, 0, true, false, d0);
        b.chimney(-w * 0.38, fH + wH + 0.2, 0, 3.0, 'brick', d0);
        b.chimney(w * 0.38, fH + wH + 0.2, 0, 3.0, 'brick', d0);
      }
    } else if (id === 'merchant_house') {
      const w = 10.6, d = 9.0, fH = 0.62, wH = 6.75;
      b.setFootprint(w + 1.2, d + 2.8);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.24);
      // Projecting side/front polygonal bay window stack
      b.box('wall', 2.8, wH * 0.92, 1.4, w * 0.28, fH + wH * 0.46, d * 0.5 + 0.68);
      if (d0) {
        b.clapboardRelief(w, wH, d, fH, 0.78);
        b.box('trim', w + 0.34, 0.22, d + 0.34, 0, fH + 3.4, 0);
        b.box('trim', w + 0.65, 0.3, d + 0.65, 0, fH + wH, 0);
      }
      // Steep pyramidal/hipped roof with central ridge cupola
      const hip = new THREE.ConeGeometry(Math.max(w, d) * 0.76, 3.5, 4);
      hip.rotateY(Math.PI / 4);
      hip.scale(w / Math.max(w, d), 1, d / Math.max(w, d));
      b.addGeo('roof', hip, 0, fH + wH + 1.75, 0, 0, 0, 0, 0.22);
      if (d1) {
        b.box('wall', 2.4, 1.3, 2.4, 0, fH + wH + 3.3, 0);
        b.cyl('roof', 0.1, 2.1, 1.15, 4, 0, fH + wH + 4.45, 0, 0, Math.PI / 4, 0);
        b.porch(w * 0.56, 2.3, fH, fH + 3.3, 3, d * 0.5, true, d0, -w * 0.2);
        b.door(-w * 0.2, fH + 1.15, d * 0.5, 1.25, 2.25, 0, d0);
        b.window(w * 0.28, fH + 1.7, d * 0.5 + 1.38, 1.3, 1.6, 0, true, false, d0);
        b.window(w * 0.28, fH + 5.05, d * 0.5 + 1.38, 1.3, 1.6, 0, false, false, d0);
        b.window(-w * 0.32, fH + 5.05, d * 0.5, 1.2, 1.55, 0, true, true, d0);
        b.window(-w * 0.02, fH + 5.05, d * 0.5, 1.2, 1.55, 0, false, true, d0);
        b.window(-3.0, fH + 1.7, -d * 0.5, 1.2, 1.5, Math.PI, false, true, d0);
        b.window(3.0, fH + 1.7, -d * 0.5, 1.2, 1.5, Math.PI, false, true, d0);
        b.chimney(-w * 0.3, fH + wH + 1.2, -d * 0.18, 2.8, 'brick', d0);
      }
    } else if (id === 'worker_cottage') {
      // Compact narrow saltbox / shotgun worker cottage with rear shed lean-to
      const w = 6.2, d = 7.8, fH = 0.36, wH = 2.95;
      b.setFootprint(w, d + 1.8);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d * 0.72, 0, fH + wH * 0.5, d * 0.14, 0, 0, 0, 0.35);
      // Lower rear lean-to shed wing
      b.box('wall', w, 2.25, d * 0.28, 0, fH + 1.125, -d * 0.36, 0, 0, 0, 0.35);
      if (d0) b.clapboardRelief(w, wH, d * 0.72, fH, 0.65);
      b.gableRoof(w, d * 0.72, fH + wH, 1.95, 0.38, d0, 'wall', 0, d * 0.14);
      b.box('roof', w + 0.55, 0.15, d * 0.34, 0, fH + 2.48, -d * 0.38, -0.24, 0, 0);
      if (d1) {
        b.porch(w * 0.78, 1.65, fH, fH + 2.45, 2, d * 0.5, false, d0);
        b.door(-0.9, fH + 1.02, d * 0.5, 0.94, 1.98, 0, d0);
        b.window(1.25, fH + 1.48, d * 0.5, 0.98, 1.18, 0, true, true, d0);
        b.window(-w * 0.5, fH + 1.48, 0.8, 0.95, 1.15, -Math.PI / 2, false, false, d0);
        b.window(w * 0.5, fH + 1.48, 0.8, 0.95, 1.15, Math.PI / 2, false, false, d0);
        b.chimney(1.6, fH + wH + 0.2, -0.4, 2.2, 'brick', d0);
      }
    } else if (id === 'boarding_house') {
      // Grand long two-storey Western inn / boarding house with double veranda
      const w = 14.2, d = 8.6, fH = 0.52, wH = 6.5;
      b.setFootprint(w + 0.8, d + 2.8);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.24);
      if (d0) {
        b.clapboardRelief(w, wH, d, fH, 0.8);
        b.box('trim', w + 0.36, 0.2, d + 0.36, 0, fH + 3.3, 0);
      }
      b.gableRoof(w, d, fH + wH, 3.05, 0.55, d0);
      if (d1) {
        b.porch(w * 0.94, 2.25, fH, fH + 3.25, 5, d * 0.5, true, d0);
        if (d0) {
          b.box('porch', w * 0.94, 0.16, 2.2, 0, fH + 3.36, d * 0.5 + 1.08);
          b.box('roof', w * 0.96, 0.15, 2.55, 0, fH + 6.42, d * 0.5 + 1.18, 0.16, 0, 0);
          b.box('trim', w * 0.92, 0.09, 0.1, 0, fH + 4.24, d * 0.5 + 2.08);
          for (let i = 0; i < 5; i++) {
            const px = -w * 0.44 + (i / 4) * w * 0.88;
            b.box('trim', 0.15, 3.05, 0.15, px, fH + 4.88, d * 0.5 + 2.05);
          }
        }
        b.door(0, fH + 1.15, d * 0.5, 1.45, 2.2, 0, d0);
        for (const wx of [-5.2, -2.6, 2.6, 5.2]) {
          b.window(wx, fH + 1.65, d * 0.5, 1.15, 1.45, 0, wx === -2.6 || wx === 5.2, true, d0);
          b.window(wx, fH + 4.9, d * 0.5, 1.15, 1.45, 0, wx === 2.6, true, d0);
          b.window(wx, fH + 1.65, -d * 0.5, 1.15, 1.45, Math.PI, false, false, d0);
          b.window(wx, fH + 4.9, -d * 0.5, 1.15, 1.45, Math.PI, false, false, d0);
        }
        b.window(0, fH + 4.9, d * 0.5, 1.2, 1.5, 0, true, false, d0);
        b.chimney(-w * 0.36, fH + wH + 0.6, -d * 0.18, 3.0, 'brick', d0);
        b.chimney(w * 0.36, fH + wH + 0.6, -d * 0.18, 2.8, 'brick', d0);
      }
    } else {
      // barn_workshop: gambrel roof timber barn / carriage workshop with cupola
      const w = 9.2, d = 11.4, fH = 0.42, wH = 3.95;
      b.setFootprint(w + 0.8, d + 0.8);
      if (d0) b.contactAo();
      b.foundation(w, d, fH);
      b.box('wall', w, wH, d, 0, fH + wH * 0.5, 0, 0, 0, 0, 0.25);
      if (d0) b.clapboardRelief(w, wH, d, fH, 0.78);
      b.gambrelRoof(w, d, fH + wH, 3.25, 0.48);
      if (d1) {
        // Roof cupola ventilator
        b.box('wall', 1.6, 1.25, 1.6, 0, fH + wH + 3.55, 0);
        b.cyl('roof', 0.08, 1.45, 0.95, 4, 0, fH + wH + 4.6, 0, 0, Math.PI / 4, 0);
        // Large framed barn double doors + hayloft hood
        b.door(0, fH + 1.45, d * 0.5, 3.2, 2.85, 0, d0);
        if (d0) {
          b.box('trim', 3.4, 0.18, 0.14, 0, fH + 2.95, d * 0.5 + 0.08);
          b.box('trim', 1.8, 1.75, 0.08, 0, fH + 4.9, d * 0.5 + 0.04);
          b.box('trim', 0.22, 0.22, 1.35, 0, fH + 6.05, d * 0.5 + 0.6);
        }
        for (const sz of [-3.2, 0, 3.2]) {
          b.window(-w * 0.5, fH + 2.0, sz, 1.1, 0.95, -Math.PI / 2, false, false, d0);
          b.window(w * 0.5, fH + 2.0, sz, 1.1, 0.95, Math.PI / 2, false, false, d0);
        }
      }
    }

    return b;
  };

  const lod0Res = assemble(0).build();
  const lod1Res = assemble(1).build();
  const lod2Res = assemble(2).build();

  return {
    id,
    wallBucketType,
    lod0: lod0Res.geometries,
    lod1: lod1Res.geometries,
    lod2: lod2Res.geometries,
    chimneyTop: lod0Res.chimneyTop,
  };
}

// ---------------------------------------------------------------------------
// 3. COLOR PALETTES & AUTHENTIC 1920s WESTERN WEATHERED FINISHES
// ---------------------------------------------------------------------------

const CLAPBOARD_PALETTES = [
  '#ffffff', '#f5ecda', '#dce2ce', '#ccd8e0', '#eed29e',
  '#e2a18f', '#e7dac2', '#cbc5b8', '#e0cba8', '#f2ece0',
  '#b8cbbd', '#d89b88',
];
const BRICK_PALETTES = ['#ffffff', '#e8cfc2', '#ffd9ba', '#d8b4a8', '#f2decb'];
const LOG_PALETTES = ['#ffffff', '#d8c2ab', '#f2d9bf', '#c8b6a2', '#e8cbb0'];
const ROOF_PALETTES = ['#f2ece4', '#d8d2cb', '#c2ccd4', '#e8bfa8', '#dcd1be', '#b8b2aa'];

// ---------------------------------------------------------------------------
// 4. PLACEMENT ENGINE (STRICTLY SAFE, DENSE, CONNECTED, NO OVERLAPS)
// ---------------------------------------------------------------------------

interface PlacedHouse {
  archetype: ArchetypeId;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  wallColor: string;
  roofColor: string;
  radius: number;
}

/** Existing core building & farm field keep-out zones so zero overlap happens. */
const EXISTING_KEEP_OUT: Array<[number, number, number, number]> = [
  // [minX, maxX, minZ, maxZ]
  [-175, 175, -98, 28],       // Original Main Street + rail yard + Depot + Courthouse + Library
  [-2, 54, 24, 68],           // Horse stables barn & courtyard
  [-86, -56, 12, 44],         // Blacksmith yard
  [-168, -84, 24, 96],        // West cottages, Chapel & Pioneer Cemetery
  [-112, 168, 64, 182],       // Existing South/Oakwood/School/East Terrace residential blocks
  [112, 204, -10, 88],        // East Homestead & wheat/plowed fields
  [-186, -102, 86, 164],      // SW Ranch & pastures
  [104, 164, -156, -102],     // North Homestead
  // Outlying core farm barns, silos & fields
  [292, 412, 224, 344],       // Red Creek Ranch barn/silos/fields
  [474, 596, -372, -264],     // High Mesa barn/silos/fields
  [2, 255, 488, 675],         // South Valley Grain Farm barn/silos/fields
  [-512, -418, -305, -218],   // Whispering Pines main mill & cabins
  [-604, -536, 108, 178],     // West River Trading Post core
  [-288, -220, -545, -482],   // Lookout tower
];

function isInKeepOut(x: number, z: number, pad = 6): boolean {
  for (let i = 0; i < EXISTING_KEEP_OUT.length; i++) {
    const [minX, maxX, minZ, maxZ] = EXISTING_KEEP_OUT[i];
    if (x >= minX - pad && x <= maxX + pad && z >= minZ - pad && z <= maxZ + pad) return true;
  }
  return false;
}

function isFlatDrySite(x: number, z: number, halfSpan = 5.5): boolean {
  if (Math.hypot(x, z) > 1250) return false;
  if (Math.abs(x - getRiverCenterX(z)) < 68) return false;
  if (z > -75 && z < 525 && Math.abs(x - getCreekCenterX(z)) < 26) return false;
  if (isNearRailway(x, z, 18)) return false;

  const cy = getGroundHeightAt(x, z);
  if (cy < -0.1 || cy > 72) return false;

  const y1 = getGroundHeightAt(x - halfSpan, z - halfSpan);
  const y2 = getGroundHeightAt(x + halfSpan, z - halfSpan);
  const y3 = getGroundHeightAt(x - halfSpan, z + halfSpan);
  const y4 = getGroundHeightAt(x + halfSpan, z + halfSpan);
  const maxY = Math.max(cy, y1, y2, y3, y4);
  const minY = Math.min(cy, y1, y2, y3, y4);
  return maxY - minY < 4.2;
}

function distanceToNearestRoad(x: number, z: number): { dist: number; angle: number } {
  let best = Infinity;
  let bestAngle = 0;
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const r = ROAD_SEGMENTS[i];
    const d = distanceToSegment(x, z, r.x1, r.z1, r.x2, r.z2) - r.width * 0.5;
    if (d < best) {
      best = d;
      // Normal pointing toward road center
      const vx = r.x2 - r.x1;
      const vz = r.z2 - r.z1;
      const lenSq = Math.max(1e-4, vx * vx + vz * vz);
      const t = Math.max(0, Math.min(1, ((x - r.x1) * vx + (z - r.z1) * vz) / lenSq));
      const nx = r.x1 + t * vx - x;
      const nz = r.z1 + t * vz - z;
      bestAngle = Math.atan2(nx, nz);
    }
  }
  return { dist: best, angle: bestAngle };
}

interface DistrictSpec {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  stepX: number;
  stepZ: number;
  weights: Array<[ArchetypeId, number]>;
  jitter: number;
  minClearRadius: number;
}

function pickWeighted(weights: Array<[ArchetypeId, number]>, r: number): ArchetypeId {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i][1];
  let acc = 0;
  const target = r * total;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i][1];
    if (target <= acc) return weights[i][0];
  }
  return weights[0][0];
}

function archetypeRadius(id: ArchetypeId): number {
  switch (id) {
    case 'boarding_house': return 8.2;
    case 'merchant_house': return 7.4;
    case 'farmhouse': return 7.2;
    case 'barn_workshop': return 6.8;
    case 'family_house': return 6.6;
    case 'two_story_western': return 6.5;
    case 'brick_house': return 6.2;
    case 'cottage': return 5.5;
    case 'log_cabin': return 5.6;
    case 'worker_cottage': return 5.1;
  }
}

// ---------------------------------------------------------------------------
// 5. VILLAGE PROP GEOMETRIES (FENCES, LAMPS, BARRELS, CRATES, CARTS)
// ---------------------------------------------------------------------------

function makeStreetLampGeo(): { postGeo: THREE.BufferGeometry; glowGeo: THREE.BufferGeometry } {
  const bPost = new ArchetypeBuilder();
  bPost.cyl('trim', 0.14, 0.24, 0.5, 6, 0, 0.25, 0);
  bPost.cyl('trim', 0.055, 0.085, 3.6, 6, 0, 2.3, 0);
  bPost.box('trim', 0.52, 0.08, 0.52, 0, 4.15, 0);
  bPost.cyl('trim', 0.04, 0.34, 0.34, 4, 0, 4.86, 0, 0, Math.PI / 4, 0);
  const postRes = bPost.build();

  const bGlow = new ArchetypeBuilder();
  bGlow.box('glassLit', 0.28, 0.42, 0.28, 0, 4.46, 0);
  const glowRes = bGlow.build();

  return {
    postGeo: postRes.geometries.trim!,
    glowGeo: glowRes.geometries.glassLit!,
  };
}

function makeFenceSectionGeo(): THREE.BufferGeometry {
  const b = new ArchetypeBuilder();
  b.box('porch', 0.15, 1.15, 0.15, -1.65, 0.52, 0);
  b.box('porch', 0.15, 1.15, 0.15, 1.65, 0.52, 0);
  b.box('porch', 3.45, 0.09, 0.07, 0, 0.88, 0);
  b.box('porch', 3.45, 0.09, 0.07, 0, 0.45, 0);
  return b.build().geometries.porch!;
}

function makeBarrelCrateGeo(): THREE.BufferGeometry {
  const b = new ArchetypeBuilder();
  b.cyl('porch', 0.3, 0.32, 0.88, 8, -0.42, 0.44, 0);
  b.box('porch', 0.72, 0.62, 0.72, 0.38, 0.31, 0.08, 0, 0.28, 0);
  return b.build().geometries.porch!;
}

function makeSmokeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(242, 236, 224, 0.65)');
  g.addColorStop(0.5, 'rgba(220, 214, 204, 0.32)');
  g.addColorStop(1, 'rgba(210, 205, 198, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 6. SPATIAL CHUNK STREAMING & MASTER BUILDER
// ---------------------------------------------------------------------------

interface ChunkEntry {
  centerX: number;
  centerZ: number;
  lod0: THREE.Group;
  lod1: THREE.Group;
  lod2: THREE.Group;
  props: THREE.Group;
  currentLod: -1 | 0 | 1 | 2 | 3; // 3 = culled beyond maxDist
  shadowEnabled: boolean;
}

export function buildExtremeSettlements(mats: MaterialLibrary): ExtremeSettlementsHandle {
  const group = new THREE.Group();
  group.name = 'Blackwater_Extreme_Settlements';

  const rand = createSeededRandom(WORLD_CONFIG.seed + 192607);

  // Clone neutral bright base materials so per-instance setColorAt preserves normal/roughness maps cleanly
  const cloneTintable = (base: THREE.MeshStandardMaterial, roughOverride?: number): THREE.MeshStandardMaterial => {
    const m = base.clone();
    m.color.set('#ffffff');
    if (roughOverride !== undefined) m.roughness = roughOverride;
    return m;
  };

  const ownedMaterials: THREE.Material[] = [];
  const wallClapboardMat = cloneTintable(mats.clapboardWhite, 0.9);
  const wallBrickMat = cloneTintable(mats.brickTan, 0.92);
  const wallLogMat = cloneTintable(mats.barkPine, 0.94);
  const roofTintMat = cloneTintable(mats.shingleBrown, 0.88);
  const lampGlowMat = mats.lampGlow.clone();
  const smokeTex = makeSmokeTexture();
  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });

  ownedMaterials.push(wallClapboardMat, wallBrickMat, wallLogMat, roofTintMat, lampGlowMat, smokeMat);

  const getWallMaterial = (t: ArchetypeTemplate): THREE.Material =>
    t.wallBucketType === 'brick' ? wallBrickMat : t.wallBucketType === 'log' ? wallLogMat : wallClapboardMat;

  const bucketMaterial = (t: ArchetypeTemplate, bucket: BucketName): THREE.Material => {
    switch (bucket) {
      case 'wall': return getWallMaterial(t);
      case 'roof': return roofTintMat;
      case 'trim': return mats.woodDark;
      case 'porch': return mats.woodBoardwalk;
      case 'stone': return mats.stoneFoundation;
      case 'brick': return mats.brickRed;
      case 'glass': return mats.windowGlass;
      case 'glassLit': return mats.windowAmber;
      case 'ao': return mats.baseAoSkirt;
    }
  };

  // Pre-build all 10 unique architectural templates × 3 LODs
  const archetypeIds: ArchetypeId[] = [
    'cottage', 'family_house', 'two_story_western', 'farmhouse', 'log_cabin',
    'brick_house', 'merchant_house', 'worker_cottage', 'boarding_house', 'barn_workshop',
  ];
  const templates = new Map<ArchetypeId, ArchetypeTemplate>();
  for (const id of archetypeIds) {
    templates.set(id, buildArchetype(id));
  }

  // Define 8 dense village & township expansion districts with distinct regional identities!
  const districts: DistrictSpec[] = [
    {
      name: 'Southside_Township',
      minX: -200, maxX: 245, minZ: 192, maxZ: 416,
      stepX: 14.5, stepZ: 15.2, jitter: 1.8, minClearRadius: 10.2,
      weights: [
        ['cottage', 26], ['worker_cottage', 18], ['family_house', 18],
        ['two_story_western', 14], ['brick_house', 9], ['merchant_house', 5],
        ['boarding_house', 3], ['barn_workshop', 7],
      ],
    },
    {
      name: 'East_Terrace_Village',
      minX: 215, maxX: 500, minZ: -116, maxZ: 155,
      stepX: 15.0, stepZ: 15.5, jitter: 2.0, minClearRadius: 10.5,
      weights: [
        ['cottage', 24], ['family_house', 18], ['farmhouse', 16],
        ['two_story_western', 12], ['brick_house', 8], ['merchant_house', 6],
        ['worker_cottage', 8], ['boarding_house', 3], ['barn_workshop', 8],
      ],
    },
    {
      name: 'Northside_Railside_Heights',
      minX: -195, maxX: 315, minZ: -282, maxZ: -110,
      stepX: 14.2, stepZ: 15.0, jitter: 1.8, minClearRadius: 10.0,
      weights: [
        ['worker_cottage', 30], ['cottage', 22], ['brick_house', 12],
        ['two_story_western', 10], ['boarding_house', 6], ['log_cabin', 8],
        ['family_house', 6], ['barn_workshop', 6],
      ],
    },
    {
      name: 'Red_Creek_Village',
      minX: 262, maxX: 502, minZ: 196, maxZ: 398,
      stepX: 15.2, stepZ: 15.8, jitter: 2.0, minClearRadius: 10.6,
      weights: [
        ['farmhouse', 22], ['cottage', 22], ['family_house', 16],
        ['log_cabin', 12], ['worker_cottage', 12], ['barn_workshop', 12],
        ['two_story_western', 4],
      ],
    },
    {
      name: 'South_Valley_Town',
      minX: -162, maxX: 378, minZ: 454, maxZ: 735,
      stepX: 15.5, stepZ: 16.0, jitter: 2.2, minClearRadius: 10.8,
      weights: [
        ['farmhouse', 26], ['cottage', 22], ['family_house', 16],
        ['barn_workshop', 12], ['two_story_western', 8], ['worker_cottage', 10],
        ['brick_house', 4], ['boarding_house', 2],
      ],
    },
    {
      name: 'High_Mesa_Village',
      minX: 405, maxX: 715, minZ: -468, maxZ: -202,
      stepX: 15.5, stepZ: 16.0, jitter: 2.2, minClearRadius: 10.8,
      weights: [
        ['cottage', 24], ['farmhouse', 22], ['log_cabin', 18],
        ['family_house', 14], ['barn_workshop', 12], ['brick_house', 6],
        ['worker_cottage', 4],
      ],
    },
    {
      name: 'Whispering_Pines_Village',
      minX: -655, maxX: -360, minZ: -385, maxZ: -168,
      stepX: 15.0, stepZ: 15.5, jitter: 2.0, minClearRadius: 10.4,
      weights: [
        ['log_cabin', 46], ['worker_cottage', 22], ['cottage', 12],
        ['boarding_house', 5], ['barn_workshop', 10], ['farmhouse', 5],
      ],
    },
    {
      name: 'West_River_Crossing_Town',
      minX: -792, maxX: -535, minZ: 48, maxZ: 260,
      stepX: 15.0, stepZ: 15.5, jitter: 2.0, minClearRadius: 10.4,
      weights: [
        ['cottage', 26], ['worker_cottage', 18], ['log_cabin', 14],
        ['brick_house', 10], ['merchant_house', 8], ['family_house', 12],
        ['boarding_house', 4], ['barn_workshop', 8],
      ],
    },
  ];

  // Fast spatial grid for overlap prevention between newly generated houses
  const cell = 16;
  const occ = new Map<string, PlacedHouse[]>();
  const placed: PlacedHouse[] = [];

  const registerPlaced = (h: PlacedHouse): void => {
    const key = `${Math.floor(h.x / cell)},${Math.floor(h.z / cell)}`;
    const arr = occ.get(key);
    if (arr) arr.push(h);
    else occ.set(key, [h]);
    placed.push(h);
  };

  const overlapsPlaced = (x: number, z: number, minGap: number): boolean => {
    const gx = Math.floor(x / cell);
    const gz = Math.floor(z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = occ.get(`${gx + dx},${gz + dz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const o = arr[i];
          if (Math.hypot(x - o.x, z - o.z) < minGap) return true;
        }
      }
    }
    return false;
  };

  // Generate organically clustered, street-aligned Western neighborhoods
  for (const dist of districts) {
    for (let gz = dist.minZ; gz <= dist.maxZ; gz += dist.stepZ) {
      for (let gx = dist.minX; gx <= dist.maxX; gx += dist.stepX) {
        // Gentle edge falloff so villages transition naturally into open countryside
        const nx = (gx - (dist.minX + dist.maxX) * 0.5) / ((dist.maxX - dist.minX) * 0.52);
        const nz = (gz - (dist.minZ + dist.maxZ) * 0.5) / ((dist.maxZ - dist.minZ) * 0.52);
        const edgeDist = Math.hypot(nx, nz);
        if (edgeDist > 1.02 && rand() > 0.25) continue;
        if (edgeDist > 0.85 && rand() > 0.72) continue;

        const x = gx + (rand() - 0.5) * dist.jitter * 2;
        const z = gz + (rand() - 0.5) * dist.jitter * 2;

        if (isInKeepOut(x, z, 7.2)) continue;
        const roadInfo = distanceToNearestRoad(x, z);
        if (roadInfo.dist < 4.2) continue; // Keep all streets and shoulders open
        if (!isFlatDrySite(x, z, 5.8)) continue;

        const archId = pickWeighted(dist.weights, rand());
        const rad = archetypeRadius(archId);
        if (overlapsPlaced(x, z, Math.max(dist.minClearRadius, rad + 3.6))) continue;

        // Orient front porch cleanly toward the nearest village street with subtle organic sway
        const rotY = roadInfo.angle + (rand() - 0.5) * 0.08;
        const baseScale = 0.9 + rand() * 0.2;
        const scaleX = baseScale * (0.94 + rand() * 0.14);
        const scaleY = baseScale * (0.93 + rand() * 0.16);
        const scaleZ = baseScale * (0.94 + rand() * 0.14);

        const tpl = templates.get(archId)!;
        const wallPal =
          tpl.wallBucketType === 'brick'
            ? BRICK_PALETTES
            : tpl.wallBucketType === 'log'
              ? LOG_PALETTES
              : CLAPBOARD_PALETTES;

        const wallColor = wallPal[Math.floor(rand() * wallPal.length)];
        const roofColor = ROOF_PALETTES[Math.floor(rand() * ROOF_PALETTES.length)];
        const gy = getGroundHeightAt(x, z);

        registerPlaced({
          archetype: archId,
          x,
          y: gy,
          z,
          rotY,
          scaleX,
          scaleY,
          scaleZ,
          wallColor,
          roofColor,
          radius: rad,
        });
      }
    }
  }

  // Bucket houses into 240m × 240m streaming chunks for efficient frustum & LOD culling
  const CHUNK_SIZE = 240;
  const chunkBuckets = new Map<string, PlacedHouse[]>();
  for (const h of placed) {
    const key = `${Math.floor(h.x / CHUNK_SIZE)},${Math.floor(h.z / CHUNK_SIZE)}`;
    const list = chunkBuckets.get(key);
    if (list) list.push(h);
    else chunkBuckets.set(key, [h]);
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const chunks: ChunkEntry[] = [];
  const lampGeoPair = makeStreetLampGeo();
  const fenceGeo = makeFenceSectionGeo();
  const barrelCrateGeo = makeBarrelCrateGeo();
  const chimneyPlumes: Array<{ x: number; y: number; z: number; phase: number; speed: number }> = [];

  const createLodLayer = (
    targetGroup: THREE.Group,
    houses: PlacedHouse[],
    lod: 0 | 1 | 2,
    castShadowDefault: boolean,
  ): void => {
    const byArch = new Map<ArchetypeId, PlacedHouse[]>();
    for (const h of houses) {
      const a = byArch.get(h.archetype);
      if (a) a.push(h);
      else byArch.set(h.archetype, [h]);
    }

    for (const [archId, list] of byArch.entries()) {
      const tpl = templates.get(archId)!;
      const geoMap = lod === 0 ? tpl.lod0 : lod === 1 ? tpl.lod1 : tpl.lod2;

      for (const bucketName of Object.keys(geoMap) as BucketName[]) {
        const geo = geoMap[bucketName]!;
        const mat = bucketMaterial(tpl, bucketName);
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        const isAo = bucketName === 'ao';
        const isGlass = bucketName === 'glass' || bucketName === 'glassLit';
        im.castShadow = !isAo && !isGlass && castShadowDefault;
        im.receiveShadow = !isAo && !isGlass;
        if (isAo) im.renderOrder = 1;

        for (let i = 0; i < list.length; i++) {
          const h = list[i];
          dummy.position.set(h.x, h.y, h.z);
          dummy.rotation.set(0, h.rotY, 0);
          dummy.scale.set(h.scaleX, h.scaleY, h.scaleZ);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
          if (bucketName === 'wall') {
            color.set(h.wallColor);
            im.setColorAt(i, color);
          } else if (bucketName === 'roof') {
            color.set(h.roofColor);
            im.setColorAt(i, color);
          }
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        targetGroup.add(im);
      }
    }
  };

  for (const [key, houses] of chunkBuckets.entries()) {
    const [cxIdx, czIdx] = key.split(',').map(Number);
    const centerX = (cxIdx + 0.5) * CHUNK_SIZE;
    const centerZ = (czIdx + 0.5) * CHUNK_SIZE;

    const lod0 = new THREE.Group();
    const lod1 = new THREE.Group();
    const lod2 = new THREE.Group();
    const props = new THREE.Group();

    createLodLayer(lod0, houses, 0, true);
    createLodLayer(lod1, houses, 1, false);
    createLodLayer(lod2, houses, 2, false);

    // Build chunk-local fences, street lamps, rain barrels & crates!
    const fenceMats: THREE.Matrix4[] = [];
    const lampMats: THREE.Matrix4[] = [];
    const clutterMats: THREE.Matrix4[] = [];

    for (let i = 0; i < houses.length; i++) {
      const h = houses[i];
      const cos = Math.cos(h.rotY);
      const sin = Math.sin(h.rotY);

      // Front yard low wooden fence flanking porch walkway on ~60% of houses
      if (i % 5 < 3) {
        const fx = h.x + sin * (h.radius * 0.88);
        const fz = h.z + cos * (h.radius * 0.88);
        dummy.position.set(fx, getGroundHeightAt(fx, fz), fz);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fenceMats.push(dummy.matrix.clone());
      }

      // Warm iron frontier street lamps along major blocks
      if (i % 6 === 0) {
        const lx = h.x + sin * (h.radius + 1.8) + cos * 3.8;
        const lz = h.z + cos * (h.radius + 1.8) - sin * 3.8;
        dummy.position.set(lx, getGroundHeightAt(lx, lz), lz);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampMats.push(dummy.matrix.clone());
      }

      // Rain barrels & timber supply crates tucked beside porch/side walls
      if (i % 2 === 0) {
        const side = i % 4 === 0 ? 1 : -1;
        const bx = h.x + cos * side * (h.radius * 0.72) + sin * 0.8;
        const bz = h.z - sin * side * (h.radius * 0.72) + cos * 0.8;
        dummy.position.set(bx, getGroundHeightAt(bx, bz), bz);
        dummy.rotation.set(0, h.rotY + side * 0.4, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        clutterMats.push(dummy.matrix.clone());
      }

      // Register active chimneys for subtle rising wood smoke plumes
      const tpl = templates.get(h.archetype)!;
      if (tpl.chimneyTop && i % 7 === 0 && chimneyPlumes.length < 180) {
        const cx = h.x + (tpl.chimneyTop.x * h.scaleX * cos + tpl.chimneyTop.z * h.scaleZ * sin);
        const cz = h.z + (-tpl.chimneyTop.x * h.scaleX * sin + tpl.chimneyTop.z * h.scaleZ * cos);
        const cy = h.y + tpl.chimneyTop.y * h.scaleY;
        chimneyPlumes.push({ x: cx, y: cy, z: cz, phase: rand() * Math.PI * 2, speed: 0.45 + rand() * 0.25 });
      }
    }

    if (fenceMats.length > 0) {
      const fInst = new THREE.InstancedMesh(fenceGeo, mats.woodBoardwalk, fenceMats.length);
      fInst.castShadow = true;
      fInst.receiveShadow = true;
      for (let i = 0; i < fenceMats.length; i++) fInst.setMatrixAt(i, fenceMats[i]);
      fInst.instanceMatrix.needsUpdate = true;
      fInst.computeBoundingSphere();
      props.add(fInst);
    }

    if (lampMats.length > 0) {
      const pInst = new THREE.InstancedMesh(lampGeoPair.postGeo, mats.ironBlack, lampMats.length);
      pInst.castShadow = true;
      const gInst = new THREE.InstancedMesh(lampGeoPair.glowGeo, lampGlowMat, lampMats.length);
      for (let i = 0; i < lampMats.length; i++) {
        pInst.setMatrixAt(i, lampMats[i]);
        gInst.setMatrixAt(i, lampMats[i]);
      }
      pInst.instanceMatrix.needsUpdate = true;
      gInst.instanceMatrix.needsUpdate = true;
      pInst.computeBoundingSphere();
      gInst.computeBoundingSphere();
      props.add(pInst, gInst);
    }

    if (clutterMats.length > 0) {
      const cInst = new THREE.InstancedMesh(barrelCrateGeo, mats.barrelWood, clutterMats.length);
      cInst.castShadow = true;
      cInst.receiveShadow = true;
      for (let i = 0; i < clutterMats.length; i++) cInst.setMatrixAt(i, clutterMats[i]);
      cInst.instanceMatrix.needsUpdate = true;
      cInst.computeBoundingSphere();
      props.add(cInst);
    }

    lod1.visible = false;
    lod2.visible = false;
    group.add(lod0, lod1, lod2, props);

    chunks.push({
      centerX,
      centerZ,
      lod0,
      lod1,
      lod2,
      props,
      currentLod: -1,
      shadowEnabled: false,
    });
  }

  // Soft animated wood-smoke plumes above active house chimneys (3 puffs per chimney = 1 draw call!)
  const PUFFS_PER_CHIMNEY = 3;
  const totalPuffs = chimneyPlumes.length * PUFFS_PER_CHIMNEY;
  const smokeGeo = new THREE.PlaneGeometry(2.6, 2.6);
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, Math.max(1, totalPuffs));
  smokeInst.frustumCulled = false;
  smokeInst.renderOrder = 3;
  smokeInst.visible = totalPuffs > 0;
  group.add(smokeInst);

  // Zero-GC update scratch objects
  const _dummy = new THREE.Object3D();
  const _lastCamPos = new THREE.Vector3(999999, 999999, 999999);
  let _lastLodCfgKey = '';

  const update = (elapsedSeconds: number, cameraPos: THREE.Vector3, cfg: SettlementLodConfig): void => {
    const cfgKey = `${cfg.lod0Dist}|${cfg.lod1Dist}|${cfg.maxDist}|${cfg.castLod1Shadow}|${cfg.showProps}|${cfg.showSmoke}`;
    const moved =
      Math.abs(cameraPos.x - _lastCamPos.x) > 8 ||
      Math.abs(cameraPos.z - _lastCamPos.z) > 8 ||
      Math.abs(cameraPos.y - _lastCamPos.y) > 12;

    if (moved || cfgKey !== _lastLodCfgKey) {
      _lastCamPos.copy(cameraPos);
      _lastLodCfgKey = cfgKey;
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        const dist = Math.hypot(cameraPos.x - ch.centerX, cameraPos.z - ch.centerZ);
        let nextLod: 0 | 1 | 2 | 3;
        if (dist < cfg.lod0Dist) nextLod = 0;
        else if (dist < cfg.lod1Dist) nextLod = 1;
        else if (dist < cfg.maxDist) nextLod = 2;
        else nextLod = 3;

        if (nextLod !== ch.currentLod) {
          ch.currentLod = nextLod;
          ch.lod0.visible = nextLod === 0;
          ch.lod1.visible = nextLod === 1;
          ch.lod2.visible = nextLod === 2;
        }
        ch.props.visible = cfg.showProps && nextLod === 0;

        if (ch.shadowEnabled !== cfg.castLod1Shadow && nextLod === 1) {
          ch.shadowEnabled = cfg.castLod1Shadow;
          ch.lod1.traverse((o) => {
            const im = o as THREE.InstancedMesh;
            if (im.isInstancedMesh && im.material !== mats.baseAoSkirt) {
              im.castShadow = cfg.castLod1Shadow;
            }
          });
        }
      }
    }

    // Animate gently rising & drifting chimney smoke puffs (only when enabled & camera close)
    const showSmokeNow = cfg.showSmoke && cameraPos.y < 320 && totalPuffs > 0;
    smokeInst.visible = showSmokeNow;
    if (showSmokeNow) {
      let idx = 0;
      for (let i = 0; i < chimneyPlumes.length; i++) {
        const p = chimneyPlumes[i];
        for (let k = 0; k < PUFFS_PER_CHIMNEY; k++) {
          const cycle = ((elapsedSeconds * p.speed + p.phase + k * 0.333) % 1 + 1) % 1;
          const rise = cycle * 8.5;
          const driftX = cycle * 3.8 + Math.sin(elapsedSeconds * 0.9 + p.phase + k) * 0.45;
          const driftZ = -cycle * 1.4;
          const s = (0.45 + cycle * 1.65) * Math.sin(cycle * Math.PI);
          _dummy.position.set(p.x + driftX, p.y + rise, p.z + driftZ);
          _dummy.rotation.set(0, Math.atan2(cameraPos.x - (p.x + driftX), cameraPos.z - (p.z + driftZ)), cycle * 1.2);
          _dummy.scale.set(s, s, 1);
          _dummy.updateMatrix();
          smokeInst.setMatrixAt(idx++, _dummy.matrix);
        }
      }
      smokeInst.instanceMatrix.needsUpdate = true;
    }
  };

  const setAnisotropy = (anisotropy: number): void => {
    for (const m of ownedMaterials) {
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) std.map.anisotropy = anisotropy;
      if (std.normalMap) std.normalMap.anisotropy = anisotropy;
      if (std.roughnessMap) std.roughnessMap.anisotropy = anisotropy;
    }
  };

  const dispose = (): void => {
    smokeTex.dispose();
    lampGeoPair.postGeo.dispose();
    lampGeoPair.glowGeo.dispose();
    fenceGeo.dispose();
    barrelCrateGeo.dispose();
    smokeGeo.dispose();
    for (const tpl of templates.values()) {
      for (const map of [tpl.lod0, tpl.lod1, tpl.lod2]) {
        for (const key of Object.keys(map) as BucketName[]) {
          map[key]?.dispose();
        }
      }
    }
    for (const m of ownedMaterials) m.dispose();
  };

  return {
    group,
    houseCount: placed.length,
    update,
    setAnisotropy,
    dispose,
  };
}
