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
import type { SettlementLodConfig } from './extremeSettlements';

/**
 * AAA 4,000 × 4,000 m (16 km²) Blackwater City Metropolitan Expansion (1926).
 *
 * Fits strictly inside the preserved 8,500 × 8,500 m (72.25 km²) Blackwater County.
 * Expands the existing town into 7 cohesive, distinct city districts WITHOUT removing
 * or altering a single original landmark, road, river, creek, or railway line:
 *   1. Historic Downtown (3–4 storey masonry commercial blocks, grand hotels, plazas)
 *   2. Extensive Residential Districts (Craftsman bungalows, family homes, row streets)
 *   3. Industrial District (sawtooth factories, smokestacks, warehouses, tank plants)
 *   4. Railway District Expansion (brick roundhouse, switching tower, freight platforms)
 *   5. Wealthy District — Silverhill Estates (turreted mansions, stone walls, fountain park)
 *   6. Working-Class District (tight twin rowhouses, narrow blocks, corner shops)
 *   7. City Outskirts (transitional barns, silos, farmsteads & ring parkway)
 *
 * Technical Architecture:
 * - 10 rich multi-part AAA metropolitan archetypes merged per material bucket
 * - 320m × 320m district chunk streaming with 3-level LOD (LOD0 / LOD1 / LOD2)
 * - GPU-instanced PBR color tinting, sidewalks/curbs, streetlamps, trees, and smoke plumes
 * - Handcrafted Pratt-truss river bridges, brick railway roundhouse, and fountain parks
 */

export type MetroArchetypeId =
  | 'mercantile_3story'
  | 'grand_hotel_4story'
  | 'sawtooth_factory'
  | 'freight_warehouse'
  | 'steel_tank_plant'
  | 'wealthy_mansion'
  | 'rowhouse_pair'
  | 'craftsman_bungalow'
  | 'civic_hall'
  | 'outskirt_farmstead';

export interface CityMetropolisHandle {
  group: THREE.Group;
  buildingCount: number;
  districtBreakdown: Record<string, number>;
  update: (elapsedSeconds: number, cameraPos: THREE.Vector3, cfg: SettlementLodConfig) => void;
  setAnisotropy: (anisotropy: number) => void;
  dispose: () => void;
}

// ---------------------------------------------------------------------------
// 1. MULTI-MATERIAL GEOMETRY MERGER
// ---------------------------------------------------------------------------

type MBucket = 'wall' | 'roof' | 'trim' | 'stone' | 'metal' | 'glass' | 'glassLit' | 'awning' | 'ao';

interface BufferAcc {
  pos: number[];
  norm: number[];
  uv: number[];
  idx: number[];
  count: number;
}

class MetroBuilder {
  private map: Partial<Record<MBucket, BufferAcc>> = {};
  private stacks: Array<{ pos: THREE.Vector3; scale: number }> = [];
  private fpW = 12;
  private fpD = 12;

  setFootprint(w: number, d: number): void {
    this.fpW = w;
    this.fpD = d;
  }

  addStack(x: number, y: number, z: number, scale = 1.0): void {
    this.stacks.push({ pos: new THREE.Vector3(x, y, z), scale });
  }

  private acc(k: MBucket): BufferAcc {
    let a = this.map[k];
    if (!a) {
      a = { pos: [], norm: [], uv: [], idx: [], count: 0 };
      this.map[k] = a;
    }
    return a;
  }

  geo(
    k: MBucket,
    g: THREE.BufferGeometry,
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
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const a = this.acc(k);
    const v = new THREE.Vector3();
    const nv = new THREE.Vector3();

    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      a.pos.push(v.x, v.y, v.z);
      if (n) {
        nv.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        a.norm.push(nv.x, nv.y, nv.z);
      } else a.norm.push(0, 1, 0);
      if (uv) a.uv.push(uv.getX(i) * uvScale, uv.getY(i) * uvScale);
      else a.uv.push(0, 0);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) a.idx.push(g.index.getX(i) + a.count);
    } else {
      for (let i = 0; i < p.count; i++) a.idx.push(a.count + i);
    }
    a.count += p.count;
    g.dispose();
  }

  box(k: MBucket, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, uv = 0.22): void {
    this.geo(k, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz, uv);
  }

  cyl(k: MBucket, rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    this.geo(k, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz, 0.28);
  }

  /** Deep masonry foundation skirt down to y = -3.8m so rolling city benches never float. */
  foundation(w: number, d: number, topY: number, ox = 0, oz = 0): void {
    const h = topY + 3.8;
    this.box('stone', w + 0.4, h, d + 0.4, ox, -3.8 + h * 0.5, oz, 0, 0, 0, 0.28);
  }

  ao(): void {
    const p = new THREE.PlaneGeometry(this.fpW + 3.6, this.fpD + 3.6);
    p.rotateX(-Math.PI / 2);
    this.geo('ao', p, 0, 0.055, 0);
  }

  windowRow(
    xStart: number,
    xEnd: number,
    y: number,
    z: number,
    count: number,
    w: number,
    h: number,
    rotY = 0,
    detailed = true,
    litMask = 0,
  ): void {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const lx = xStart + (xEnd - xStart) * t;
      const wx = lx * cos + z * sin;
      const wz = -lx * sin + z * cos;
      const lit = ((litMask >> i) & 1) === 1;
      this.box(lit ? 'glassLit' : 'glass', w, h, 0.08, wx, y, wz, 0, rotY, 0, 1);
      if (detailed) {
        const sOff = 0.08;
        const fx = lx * cos + (z + sOff) * sin;
        const fz = -lx * sin + (z + sOff) * cos;
        // Sandstone lintel header & sill
        this.box('stone', w + 0.28, 0.18, 0.22, fx, y + h * 0.5 + 0.09, fz, 0, rotY, 0, 0.4);
        this.box('stone', w + 0.3, 0.16, 0.24, fx, y - h * 0.5 - 0.08, fz, 0, rotY, 0, 0.4);
        // Dark window mullion cross
        this.box('trim', 0.06, h, 0.12, fx, y, fz, 0, rotY, 0, 1);
      }
    }
  }

  gable(w: number, d: number, yBase: number, rise: number, overhang: number, kRoof: MBucket = 'roof', kWall: MBucket = 'wall'): void {
    const s = new THREE.Shape();
    s.moveTo(-d * 0.5 - overhang, -0.06);
    s.lineTo(0, rise);
    s.lineTo(d * 0.5 + overhang, -0.06);
    s.lineTo(d * 0.5 + overhang, 0.16);
    s.lineTo(0, rise + 0.22);
    s.lineTo(-d * 0.5 - overhang, 0.16);
    s.closePath();
    const rg = new THREE.ExtrudeGeometry(s, { depth: w + overhang * 2, bevelEnabled: false });
    rg.rotateY(Math.PI / 2);
    rg.translate(-(w + overhang * 2) * 0.5, 0, 0);
    this.geo(kRoof, rg, 0, yBase, 0, 0, 0, 0, 0.22);

    const ws = new THREE.Shape();
    ws.moveTo(-d * 0.5, 0);
    ws.lineTo(0, rise);
    ws.lineTo(d * 0.5, 0);
    ws.closePath();
    const wg = new THREE.ExtrudeGeometry(ws, { depth: w - 0.04, bevelEnabled: false });
    wg.rotateY(Math.PI / 2);
    wg.translate(-(w - 0.04) * 0.5, 0, 0);
    this.geo(kWall, wg, 0, yBase, 0, 0, 0, 0, 0.22);
  }

  build(): {
    geometries: Partial<Record<MBucket, THREE.BufferGeometry>>;
    stacks: Array<{ pos: THREE.Vector3; scale: number }>;
  } {
    const geometries: Partial<Record<MBucket, THREE.BufferGeometry>> = {};
    for (const k of Object.keys(this.map) as MBucket[]) {
      const a = this.map[k]!;
      if (a.count === 0) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(a.norm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
      g.setIndex(a.idx);
      geometries[k] = g;
    }
    return { geometries, stacks: this.stacks };
  }
}

// ---------------------------------------------------------------------------
// 2. TEN AAA METROPOLITAN ARCHITECTURAL ARCHETYPES (LOD0 / LOD1 / LOD2)
// ---------------------------------------------------------------------------

interface MetroTemplate {
  id: MetroArchetypeId;
  wallKind: 'brick' | 'clapboard' | 'stone';
  lod0: Partial<Record<MBucket, THREE.BufferGeometry>>;
  lod1: Partial<Record<MBucket, THREE.BufferGeometry>>;
  lod2: Partial<Record<MBucket, THREE.BufferGeometry>>;
  stacks: Array<{ pos: THREE.Vector3; scale: number }>;
}

function buildMetroTemplate(id: MetroArchetypeId): MetroTemplate {
  let wallKind: 'brick' | 'clapboard' | 'stone' = 'brick';

  const make = (lod: 0 | 1 | 2): MetroBuilder => {
    const d0 = lod === 0;
    const d1 = lod <= 1;
    const b = new MetroBuilder();

    if (id === 'mercantile_3story') {
      const w = 15.5, d = 14.5, fH = 0.55, h = 11.4;
      b.setFootprint(w, d);
      if (d0) b.ao();
      b.foundation(w, d, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.2);
      // Raised sandstone parapet cornice + dentils + floor belt courses
      b.box('stone', w + 0.5, 0.45, d + 0.5, 0, fH + 4.1, 0);
      b.box('stone', w + 0.72, 0.55, d + 0.72, 0, fH + h + 0.2, 0);
      b.box('roof', w - 0.6, 0.24, d - 0.6, 0, fH + h + 0.04, 0);
      if (d1) {
        // Raised parapet front crest
        b.box('wall', w + 0.2, 1.35, 0.65, 0, fH + h + 0.85, d * 0.5 - 0.2);
        b.box('stone', w + 0.65, 0.28, 0.9, 0, fH + h + 1.56, d * 0.5 - 0.12);
        // Ground-floor retail display windows & canvas awning
        b.windowRow(-w * 0.36, w * 0.36, fH + 2.05, d * 0.5 + 0.02, 4, 2.35, 2.4, 0, d0, 0b1011);
        b.box('awning', w - 0.8, 0.14, 2.55, 0, fH + 3.65, d * 0.5 + 1.25, 0.3, 0, 0, 0.5);
        // Upper 2nd & 3rd floor windows front & back
        b.windowRow(-w * 0.36, w * 0.36, fH + 6.0, d * 0.5 + 0.02, 5, 1.35, 2.05, 0, d0, 0b01010);
        b.windowRow(-w * 0.36, w * 0.36, fH + 9.25, d * 0.5 + 0.02, 5, 1.35, 1.95, 0, d0, 0b00100);
        b.windowRow(-w * 0.36, w * 0.36, fH + 6.0, -d * 0.5 - 0.02, 4, 1.3, 1.95, Math.PI, false, 0);
        b.windowRow(-w * 0.36, w * 0.36, fH + 9.25, -d * 0.5 - 0.02, 4, 1.3, 1.95, Math.PI, false, 0);
        if (d0) {
          // Rooftop skylight & corner brick chimney
          b.box('glass', 4.6, 0.65, 3.2, 0, fH + h + 0.45, -1.2);
          b.box('metal', 0.9, 1.9, 0.9, -w * 0.36, fH + h + 0.95, -d * 0.34);
          // Front door recess
          b.box('trim', 2.0, 2.6, 0.16, 0, fH + 1.3, d * 0.5 + 0.04);
          // Cornice dentil brackets
          for (let i = 0; i < 9; i++) {
            const dx = -w * 0.44 + (i / 8) * w * 0.88;
            b.box('stone', 0.24, 0.32, 0.28, dx, fH + h - 0.2, d * 0.5 + 0.26);
          }
        }
      }
    } else if (id === 'grand_hotel_4story') {
      const w = 18.8, d = 16.5, fH = 0.65, h = 15.2;
      b.setFootprint(w, d);
      if (d0) b.ao();
      b.foundation(w, d, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.18);
      // Classical sandstone podium, mid belt, and crowned mansard cap
      b.box('stone', w + 0.55, 0.5, d + 0.55, 0, fH + 4.3, 0);
      b.box('stone', w + 0.9, 0.65, d + 0.9, 0, fH + h + 0.15, 0);
      b.box('roof', w - 0.4, 2.1, d - 0.4, 0, fH + h + 1.35, 0, 0, 0, 0, 0.24);
      if (d1) {
        // Grand entrance marquee canopy
        b.box('metal', 6.4, 0.24, 3.2, 0, fH + 3.9, d * 0.5 + 1.6);
        b.box('trim', 2.6, 2.9, 0.18, 0, fH + 1.45, d * 0.5 + 0.05);
        for (const fl of [6.3, 9.7, 13.0]) {
          b.windowRow(-w * 0.38, w * 0.38, fH + fl, d * 0.5 + 0.02, 5, 1.4, 2.1, 0, d0, fl === 6.3 ? 0b10101 : 0b01010);
          b.windowRow(-w * 0.38, w * 0.38, fH + fl, -d * 0.5 - 0.02, 5, 1.35, 2.0, Math.PI, false, 0);
          b.windowRow(-d * 0.34, d * 0.34, fH + fl, w * 0.5 + 0.02, 4, 1.35, 2.0, Math.PI / 2, false, 0);
          b.windowRow(-d * 0.34, d * 0.34, fH + fl, -w * 0.5 - 0.02, 4, 1.35, 2.0, -Math.PI / 2, false, 0);
        }
        if (d0) {
          // Rooftop timber water tank tower
          b.cyl('trim', 1.45, 1.55, 2.6, 10, w * 0.32, fH + h + 4.4, -d * 0.28);
          b.cyl('roof', 0.08, 1.65, 1.15, 10, w * 0.32, fH + h + 6.2, -d * 0.28);
          // Twin masonry chimneys
          b.box('wall', 1.15, 3.2, 1.15, -w * 0.34, fH + h + 2.8, -d * 0.25);
          b.addStack(-w * 0.34, fH + h + 4.5, -d * 0.25, 0.9);
          // Corner stone quoins / pilasters
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              b.box('stone', 0.72, h + 0.2, 0.72, sx * (w * 0.5), fH + h * 0.5, sz * (d * 0.5));
            }
          }
        }
      }
    } else if (id === 'sawtooth_factory') {
      const w = 24.0, d = 18.0, fH = 0.55, h = 7.4;
      b.setFootprint(w + 2.0, d + 2.0);
      if (d0) b.ao();
      b.foundation(w, d, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.16);
      // 3 sawtooth industrial skylight bays across the roof
      for (let i = -1; i <= 1; i++) {
        const bz = i * 5.6;
        b.box('roof', w + 0.3, 0.2, 5.9, 0, fH + h + 1.35, bz - 0.15, 0.48, 0, 0, 0.25);
        if (d1) {
          b.box('glass', w - 0.8, 2.2, 0.12, 0, fH + h + 1.1, bz + 2.35, 0, 0, 0, 0.5);
        }
      }
      // Tall 24m tapered brick smokestack + coal smoke origin!
      b.box('stone', 2.8, 2.8, 2.8, w * 0.42, fH + 1.4, -d * 0.36);
      b.cyl('wall', 0.85, 1.45, 22.0, 10, w * 0.42, fH + 13.8, -d * 0.36);
      b.cyl('stone', 1.15, 0.92, 0.85, 10, w * 0.42, fH + 24.8, -d * 0.36);
      b.addStack(w * 0.42, fH + 25.4, -d * 0.36, 1.9);
      if (d1) {
        b.windowRow(-w * 0.4, w * 0.4, fH + 3.9, d * 0.5 + 0.02, 6, 2.2, 3.2, 0, d0, 0b010110);
        b.windowRow(-w * 0.4, w * 0.4, fH + 3.9, -d * 0.5 - 0.02, 6, 2.2, 3.2, Math.PI, false, 0);
        // Side timber loading bay annex & canopy
        b.box('trim', 4.6, 3.8, 12.0, -w * 0.5 - 2.3, fH + 1.9, 1.2);
        b.box('metal', 5.4, 0.18, 12.8, -w * 0.5 - 2.6, fH + 3.95, 1.2, 0, 0, 0.15);
      }
    } else if (id === 'freight_warehouse') {
      const w = 22.0, d = 12.0, fH = 0.95, h = 5.6;
      b.setFootprint(w + 2.0, d + 4.0);
      if (d0) b.ao();
      // Raised freight loading dock platform
      b.foundation(w + 1.2, d + 3.2, fH, 0, 0.8);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.18);
      b.gable(w, d, fH + h, 2.4, 0.65, 'roof', 'wall');
      if (d1) {
        // Loading dock overhanging corrugated canopy
        b.box('metal', w + 0.6, 0.16, 3.4, 0, fH + 3.8, d * 0.5 + 1.7, 0.18, 0, 0, 0.35);
        for (let i = -2; i <= 2; i++) {
          b.box('trim', 3.0, 2.9, 0.14, i * 4.4, fH + 1.45, d * 0.5 + 0.05);
          if (d0) b.box('trim', 0.18, 3.8, 0.18, i * 4.4, fH + 1.9, d * 0.5 + 3.1);
        }
        // High clerestory monitor vents
        b.box('wall', w * 0.68, 1.15, 2.8, 0, fH + h + 2.55, 0);
        b.box('roof', w * 0.72, 0.22, 3.3, 0, fH + h + 3.18, 0);
      }
    } else if (id === 'steel_tank_plant') {
      const w = 18.0, d = 12.0;
      b.setFootprint(w, d);
      if (d0) b.ao();
      b.foundation(w, d, 0.5);
      // Twin riveted cylindrical oil/fuel storage tanks
      for (const sx of [-4.4, 4.4]) {
        b.cyl('metal', 3.6, 3.6, 9.2, 16, sx, 5.1, 0);
        b.cyl('metal', 0.4, 3.75, 1.2, 16, sx, 10.3, 0);
      }
      // Connecting elevated steel catwalk bridge
      if (d1) {
        b.box('metal', 8.8, 0.2, 1.35, 0, 9.8, 0);
        b.box('trim', 8.8, 0.08, 0.08, 0, 10.7, 0.62);
        b.box('trim', 8.8, 0.08, 0.08, 0, 10.7, -0.62);
        // Small brick pump house beside tanks
        b.box('wall', 4.6, 3.2, 4.0, 0, 2.1, d * 0.42);
        b.box('roof', 5.0, 0.22, 4.4, 0, 3.75, d * 0.42);
      }
    } else if (id === 'wealthy_mansion') {
      wallKind = 'clapboard';
      const w = 14.5, d = 12.5, fH = 0.75, h = 7.4;
      b.setFootprint(w + 3.5, d + 3.5);
      if (d0) b.ao();
      b.foundation(w, d, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.22);
      // Steep hipped slate roof
      const hip = new THREE.ConeGeometry(Math.max(w, d) * 0.76, 4.4, 4);
      hip.rotateY(Math.PI / 4);
      hip.scale(w / Math.max(w, d), 1, d / Math.max(w, d));
      b.geo('roof', hip, 0, fH + h + 2.2, 0, 0, 0, 0, 0.22);
      // Corner Queen Anne octagonal turret & spire!
      b.cyl('wall', 2.2, 2.2, h + 1.8, 8, w * 0.46, fH + (h + 1.8) * 0.5, d * 0.44);
      b.cyl('roof', 0.1, 2.75, 4.2, 8, w * 0.46, fH + h + 3.9, d * 0.44);
      if (d1) {
        // Grand wraparound colonnade veranda porch + steps
        b.foundation(w + 0.8, 3.4, fH, -0.8, d * 0.5 + 1.5);
        b.box('stone', w + 0.6, 0.24, 3.2, -0.8, fH + 0.12, d * 0.5 + 1.4);
        b.box('roof', w + 1.0, 0.22, 3.6, -0.8, fH + 3.65, d * 0.5 + 1.5, 0.16, 0, 0);
        for (const px of [-6.8, -3.6, -0.4, 2.8]) {
          b.cyl('stone', 0.18, 0.22, 3.4, 8, px, fH + 1.85, d * 0.5 + 2.8);
        }
        b.windowRow(-w * 0.4, w * 0.18, fH + 1.9, d * 0.5 + 0.03, 3, 1.35, 1.85, 0, d0, 0b101);
        b.windowRow(-w * 0.4, w * 0.22, fH + 5.5, d * 0.5 + 0.03, 3, 1.35, 1.8, 0, d0, 0b010);
        b.windowRow(-w * 0.36, w * 0.36, fH + 5.5, -d * 0.5 - 0.03, 4, 1.25, 1.75, Math.PI, false, 0);
        // Twin stately stone chimneys
        b.box('stone', 1.1, 3.8, 1.1, -w * 0.32, fH + h + 2.4, -d * 0.22);
        b.addStack(-w * 0.32, fH + h + 4.4, -d * 0.22, 0.72);
        if (d0) {
          // Ornamental front estate stone gate piers & low lawn wall
          b.box('stone', w + 3.8, 1.1, 0.48, 0, 0.55, d * 0.5 + 4.8);
          for (const gx of [-1.8, 1.8]) {
            b.box('stone', 0.85, 2.05, 0.85, gx, 1.02, d * 0.5 + 4.8);
          }
        }
      }
    } else if (id === 'rowhouse_pair') {
      const w = 12.6, d = 10.6, fH = 0.5, h = 6.6;
      b.setFootprint(w, d + 1.6);
      if (d0) b.ao();
      b.foundation(w, d, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.24);
      // Dividing masonry fire-wall parapet between twin rowhouses
      b.box('stone', 0.38, 1.25, d + 0.2, 0, fH + h + 0.55, 0);
      b.box('stone', w + 0.4, 0.36, d + 0.4, 0, fH + h + 0.08, 0);
      b.box('roof', w - 0.4, 0.22, d - 0.4, 0, fH + h - 0.05, 0);
      if (d1) {
        // Dual entry stoops & framed doors
        for (const sx of [-1, 1]) {
          b.box('stone', 2.4, fH + 0.2, 1.4, sx * 3.1, (fH + 0.2) * 0.5, d * 0.5 + 0.7);
          b.box('trim', 1.1, 2.15, 0.14, sx * 3.1, fH + 1.1, d * 0.5 + 0.04);
          b.box('stone', 2.6, 0.2, 1.5, sx * 3.1, fH + 2.85, d * 0.5 + 0.72);
        }
        b.windowRow(-w * 0.4, w * 0.4, fH + 1.85, d * 0.5 + 0.03, 4, 1.1, 1.55, 0, d0, 0b0110);
        b.windowRow(-w * 0.4, w * 0.4, fH + 5.0, d * 0.5 + 0.03, 4, 1.1, 1.55, 0, d0, 0b1001);
        b.windowRow(-w * 0.4, w * 0.4, fH + 5.0, -d * 0.5 - 0.03, 4, 1.05, 1.45, Math.PI, false, 0);
        if (d0) {
          b.box('wall', 0.9, 2.1, 0.9, -w * 0.26, fH + h + 1.0, -d * 0.22);
          b.box('wall', 0.9, 2.1, 0.9, w * 0.26, fH + h + 1.0, -d * 0.22);
          b.addStack(-w * 0.26, fH + h + 2.15, -d * 0.22, 0.6);
        }
      }
    } else if (id === 'craftsman_bungalow') {
      wallKind = 'clapboard';
      const w = 9.4, d = 8.4, fH = 0.48, h = 3.35;
      b.setFootprint(w + 1.0, d + 2.8);
      if (d0) b.ao();
      b.foundation(w, d, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.28);
      b.gable(w, d, fH + h, 2.55, 0.68, 'roof', 'wall');
      if (d1) {
        // Signature Craftsman wide gabled porch with tapered stone piers
        b.foundation(w * 0.88, 2.5, fH, 0, d * 0.5 + 1.25);
        b.gable(w * 0.86, 2.6, fH + 2.75, 1.3, 0.45, 'roof', 'wall');
        for (const px of [-w * 0.38, -1.45, 1.45, w * 0.38]) {
          b.box('stone', 0.56, 1.2, 0.56, px, fH + 0.6, d * 0.5 + 2.2);
          b.box('trim', 0.26, 1.55, 0.26, px, fH + 1.98, d * 0.5 + 2.2);
        }
        b.box('trim', 1.15, 2.12, 0.14, 0, fH + 1.06, d * 0.5 + 0.04);
        b.windowRow(-w * 0.34, w * 0.34, fH + 1.65, d * 0.5 + 0.03, 2, 1.75, 1.35, 0, d0, 0b10);
        b.windowRow(-w * 0.3, w * 0.3, fH + 1.65, -d * 0.5 - 0.03, 2, 1.2, 1.25, Math.PI, false, 0);
        b.box('stone', 0.96, 2.8, 0.96, w * 0.44, fH + h + 0.5, -0.8);
        if (d0) b.addStack(w * 0.44, fH + h + 2.0, -0.8, 0.58);
      }
    } else if (id === 'civic_hall') {
      wallKind = 'stone';
      const w = 22.0, d = 15.0, fH = 0.95, h = 9.8;
      b.setFootprint(w + 2.0, d + 3.0);
      if (d0) b.ao();
      b.foundation(w + 1.2, d + 1.6, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.18);
      b.box('stone', w + 0.9, 0.68, d + 0.9, 0, fH + h + 0.2, 0);
      b.gable(w - 0.4, d - 0.4, fH + h + 0.4, 3.2, 0.5, 'roof', 'wall');
      if (d1) {
        // Neo-classical front portico columns & pediment
        for (const px of [-4.2, -1.4, 1.4, 4.2]) {
          b.cyl('stone', 0.36, 0.42, 7.6, 10, px, fH + 3.8, d * 0.5 + 1.5);
        }
        b.box('stone', 10.2, 0.6, 3.0, 0, fH + 7.9, d * 0.5 + 1.2);
        // Central domed cupola
        b.box('stone', 3.8, 2.6, 3.8, 0, fH + h + 4.0, 0);
        b.geo('metal', new THREE.SphereGeometry(2.0, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, fH + h + 5.2, 0);
        b.windowRow(-w * 0.4, w * 0.4, fH + 3.0, d * 0.5 + 0.04, 4, 1.45, 2.4, 0, d0, 0b1111);
        b.windowRow(-w * 0.4, w * 0.4, fH + 6.9, d * 0.5 + 0.04, 4, 1.45, 2.3, 0, d0, 0b0110);
      }
    } else {
      // outskirt_farmstead: gambrel barn + silo + side equipment shed
      wallKind = 'clapboard';
      const w = 11.2, d = 14.4, fH = 0.45, h = 4.5;
      b.setFootprint(w + 5.5, d + 1.5);
      if (d0) b.ao();
      b.foundation(w, d, fH);
      b.box('wall', w, h, d, 0, fH + h * 0.5, 0, 0, 0, 0, 0.2);
      b.gable(w, d, fH + h, 3.6, 0.55, 'roof', 'wall');
      if (d1) {
        b.cyl('metal', 2.4, 2.4, 10.8, 12, w * 0.5 + 3.1, fH + 5.4, -2.0);
        b.geo('metal', new THREE.SphereGeometry(2.42, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), w * 0.5 + 3.1, fH + 10.8, -2.0);
        b.box('trim', 3.4, 3.0, 0.16, 0, fH + 1.5, d * 0.5 + 0.06);
        b.windowRow(-w * 0.35, w * 0.35, fH + 2.4, d * 0.5 + 0.04, 2, 1.2, 1.1, 0, false, 0);
      }
    }
    return b;
  };

  const l0 = make(0).build();
  const l1 = make(1).build();
  const l2 = make(2).build();
  return { id, wallKind, lod0: l0.geometries, lod1: l1.geometries, lod2: l2.geometries, stacks: l0.stacks };
}

// ---------------------------------------------------------------------------
// 3. HANDCRAFTED METROPOLITAN LANDMARKS (ROUNDHOUSE, BRIDGES, FOUNTAIN PARKS)
// ---------------------------------------------------------------------------

function buildPrattRiverBridge(name: string, z: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const rx = getRiverCenterX(z);
  const deckY = 1.6;
  const len = 136;
  const width = 9.6;
  g.position.set(rx, 0, z);

  // Timber deck & stone approach abutments
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.45, width), mats.woodBoardwalk);
  deck.position.y = deckY;
  deck.receiveShadow = true;
  deck.castShadow = true;
  g.add(deck);

  for (const ax of [-len * 0.5, len * 0.5]) {
    const ab = new THREE.Mesh(new THREE.BoxGeometry(10, 6.2, width + 1.4), mats.stoneFoundation);
    ab.position.set(ax, deckY - 3.1, 0);
    ab.castShadow = true;
    ab.receiveShadow = true;
    g.add(ab);
  }
  // Masonry river piers anchored cleanly into riverbed
  for (const px of [-36, 0, 36]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 9.0, width + 1.0), mats.stoneFoundation);
    pier.position.set(px, deckY - 4.5, 0);
    pier.castShadow = true;
    g.add(pier);
  }
  // Steel Pratt truss side frames & overhead cross-bracing
  const trussH = 5.4;
  for (const sz of [-width * 0.46, width * 0.46]) {
    const topChord = new THREE.Mesh(new THREE.BoxGeometry(len - 16, 0.34, 0.32), mats.ironBlack);
    topChord.position.set(0, deckY + trussH, sz);
    topChord.castShadow = true;
    g.add(topChord);
    const botChord = new THREE.Mesh(new THREE.BoxGeometry(len, 0.34, 0.36), mats.ironBlack);
    botChord.position.set(0, deckY + 0.35, sz);
    g.add(botChord);
    for (let x = -54; x <= 54; x += 13.5) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, trussH, 0.32), mats.ironBlack);
      post.position.set(x, deckY + trussH * 0.5, sz);
      post.castShadow = true;
      g.add(post);
      if (x < 54) {
        const diag = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.2, 0.2), mats.ironBlack);
        diag.position.set(x + 6.75, deckY + trussH * 0.5, sz);
        diag.rotation.z = x % 27 === 0 ? 0.38 : -0.38;
        g.add(diag);
      }
    }
  }
  // Overhead portal cross beams
  for (let x = -48; x <= 48; x += 24) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, width * 0.94), mats.ironBlack);
    beam.position.set(x, deckY + trussH, 0);
    g.add(beam);
  }
  return g;
}

function buildRailwayRoundhouse(x: number, z: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Blackwater_Brick_Roundhouse';
  g.position.set(x, getGroundHeightAt(x, z), z);

  // Curved semi-circular brick engine stalls framing a turntable pit!
  const pit = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 0.5, 24), mats.stoneFoundation);
  pit.position.y = -0.1;
  g.add(pit);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(26, 0.4, 3.8), mats.ironBlack);
  deck.position.y = 0.28;
  deck.rotation.y = 0.35;
  deck.castShadow = true;
  g.add(deck);

  for (let i = 0; i < 6; i++) {
    const ang = -Math.PI * 0.72 + (i / 5) * Math.PI * 0.65;
    const stall = new THREE.Group();
    const r = 24;
    stall.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    stall.rotation.y = -ang + Math.PI / 2;

    const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 8.2, 22), mats.brickRed);
    body.position.y = 4.1;
    body.castShadow = true;
    body.receiveShadow = true;
    stall.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.3, 23), mats.corrugatedRust);
    roof.position.y = 8.4;
    roof.rotation.x = -0.06;
    stall.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(4.8, 6.2, 0.2), mats.windowDark);
    door.position.set(0, 3.1, 11.05);
    stall.add(door);
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 3.0, 8), mats.ironBlack);
    stack.position.set(0, 9.8, 2.0);
    stall.add(stack);
    g.add(stall);
  }
  const sign = mats.createSignMaterial('BLACKWATER ROUNDHOUSE', 'LOCOMOTIVE SHOPS & YARD', '#261e1a', '#f2e4c4', '#c49b4f');
  const sb = new THREE.Mesh(new THREE.BoxGeometry(14, 1.8, 0.25), sign);
  sb.position.set(0, 11.2, -34);
  g.add(sb);
  return g;
}

function buildFountainPlaza(name: string, x: number, z: number, radius: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, getGroundHeightAt(x, z), z);

  // Paved sandstone octagonal court
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.6, 0.22, 12), mats.sandstone);
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  g.add(pad);

  // Central stone basin & water surface
  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.45, 8, 20), mats.stoneFoundation);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.62;
  rim.castShadow = true;
  g.add(rim);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.14, 20), mats.waterTrough);
  water.position.y = 0.62;
  g.add(water);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.15, 3.2, 10), mats.sandstone);
  ped.position.y = 1.65;
  ped.castShadow = true;
  g.add(ped);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 0.65, 0.55, 12), mats.sandstone);
  bowl.position.y = 3.2;
  bowl.castShadow = true;
  g.add(bowl);

  // 4 benches around plaza
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.52, 0.65), mats.woodAged);
    bench.position.set(Math.cos(a) * (radius - 3.6), 0.42, Math.sin(a) * (radius - 3.6));
    bench.rotation.y = -a + Math.PI / 2;
    bench.castShadow = true;
    g.add(bench);
  }
  return g;
}

// ---------------------------------------------------------------------------
// 4. MASTER 4×4 KM CITY GENERATOR (7 DISTINCT DISTRICTS + 3-LEVEL LOD)
// ---------------------------------------------------------------------------

interface MetroPlacement {
  archetype: MetroArchetypeId;
  district: string;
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

interface MetroDistrictSpec {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  stepX: number;
  stepZ: number;
  minGap: number;
  edgeFalloff: boolean;
  weights: Array<[MetroArchetypeId, number]>;
}

/** Existing core Blackwater County + extremeSettlements keep-out zones so ZERO overlap happens. */
const METRO_KEEP_OUT: Array<[number, number, number, number]> = [
  [-215, 258, -108, 428],    // Core Main St, Oakwood, Stables & Southside Township
  [112, 515, -125, 182],     // East Homestead & East Terrace Village
  [-205, 325, -295, -98],    // Northside Railside Heights & Stockyards
  [250, 515, 190, 412],      // Red Creek Ranch & Village
  [-665, -350, -395, -160],  // Whispering Pines Sawmill & Village
  [398, 725, -475, -195],    // High Mesa Farmstead & Village
  [-175, 395, 445, 745],     // South Valley Grain Farm & Town
  [-805, -520, 38, 270],     // West River Trading Post & Town
  [-295, -210, -555, -475],  // Lookout Tower
  [540, 622, -155, -72],     // New Brick Roundhouse Pit
  [1005, 1075, 385, 455],    // Silverhill Fountain Plaza
  [450, 520, 125, 195],      // East Downtown Square Plaza
];

const BRICK_TINTS = ['#ffffff', '#eccfc0', '#ffd8b5', '#d5b0a4', '#f0dec9', '#d8c9ba'];
const CLAP_TINTS = ['#ffffff', '#f4ebd7', '#dce2ce', '#ccd8e0', '#edd29e', '#e5c9ae', '#d4d0c6'];
const STONE_TINTS = ['#ffffff', '#f2e8d4', '#ded8ce', '#e6d8c3'];
const ROOF_TINTS = ['#f0e9e0', '#d4cec6', '#bcc6ce', '#e0baa6', '#cfc4b3'];

function pickW(list: Array<[MetroArchetypeId, number]>, r: number): MetroArchetypeId {
  let sum = 0;
  for (let i = 0; i < list.length; i++) sum += list[i][1];
  let acc = 0;
  const target = r * sum;
  for (let i = 0; i < list.length; i++) {
    acc += list[i][1];
    if (target <= acc) return list[i][0];
  }
  return list[0][0];
}

function makeSmokeTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, 'rgba(218, 212, 204, 0.72)');
  g.addColorStop(0.55, 'rgba(182, 178, 172, 0.34)');
  g.addColorStop(1, 'rgba(175, 172, 168, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeLampGeos(): { post: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const p = new MetroBuilder();
  p.cyl('trim', 0.16, 0.28, 0.65, 6, 0, 0.32, 0);
  p.cyl('trim', 0.06, 0.1, 4.4, 6, 0, 2.8, 0);
  p.box('trim', 0.9, 0.12, 0.14, 0, 4.95, 0);
  p.cyl('trim', 0.05, 0.38, 0.38, 4, 0, 5.65, 0, 0, Math.PI / 4, 0);
  const g = new MetroBuilder();
  g.box('glassLit', 0.34, 0.5, 0.34, 0, 5.25, 0);
  return { post: p.build().geometries.trim!, glow: g.build().geometries.glassLit! };
}

interface MetroChunk {
  cx: number;
  cz: number;
  lod0: THREE.Group;
  lod1: THREE.Group;
  lod2: THREE.Group;
  props: THREE.Group;
  activeLod: -1 | 0 | 1 | 2 | 3;
}

export function buildCityMetropolis(mats: MaterialLibrary): CityMetropolisHandle {
  const group = new THREE.Group();
  group.name = 'Blackwater_4km_Metropolis';

  const rand = createSeededRandom(WORLD_CONFIG.seed + 40004000);

  const ownedMats: THREE.Material[] = [];
  const cloneTint = (m: THREE.MeshStandardMaterial, rough?: number) => {
    const c = m.clone();
    c.color.set('#ffffff');
    if (rough !== undefined) c.roughness = rough;
    ownedMats.push(c);
    return c;
  };

  const brickMat = cloneTint(mats.brickTan, 0.9);
  const clapMat = cloneTint(mats.clapboardWhite, 0.9);
  const stoneMat = cloneTint(mats.sandstone, 0.88);
  const roofMat = cloneTint(mats.shingleBrown, 0.88);
  const lampGlowMat = mats.lampGlow.clone();
  const smokeTex = makeSmokeTex();
  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.44,
    side: THREE.DoubleSide,
  });
  ownedMats.push(lampGlowMat, smokeMat);

  const getWallMat = (t: MetroTemplate): THREE.Material =>
    t.wallKind === 'stone' ? stoneMat : t.wallKind === 'clapboard' ? clapMat : brickMat;

  const bucketMat = (t: MetroTemplate, k: MBucket): THREE.Material => {
    switch (k) {
      case 'wall': return getWallMat(t);
      case 'roof': return roofMat;
      case 'trim': return mats.woodDark;
      case 'stone': return mats.stoneFoundation;
      case 'metal': return mats.corrugatedTin;
      case 'glass': return mats.windowGlass;
      case 'glassLit': return mats.windowAmber;
      case 'awning': return mats.canvasAwningRed;
      case 'ao': return mats.baseAoSkirt;
    }
  };

  // 1) Handcrafted Major Metropolitan Landmarks (Roundhouse, River Bridges, Fountain Plazas)
  group.add(buildRailwayRoundhouse(580, -114, mats));
  group.add(buildPrattRiverBridge('North_River_Boulevard_Bridge', -560, mats));
  group.add(buildPrattRiverBridge('South_River_Boulevard_Bridge', 880, mats));
  group.add(buildFountainPlaza('Silverhill_Fountain_Plaza', 1040, 420, 18, mats));
  group.add(buildFountainPlaza('East_Downtown_Square', 485, 160, 16, mats));

  // 2) Pre-build all 10 AAA Metropolitan Archetypes × 3 LODs
  const ids: MetroArchetypeId[] = [
    'mercantile_3story', 'grand_hotel_4story', 'sawtooth_factory', 'freight_warehouse',
    'steel_tank_plant', 'wealthy_mansion', 'rowhouse_pair', 'craftsman_bungalow',
    'civic_hall', 'outskirt_farmstead',
  ];
  const templates = new Map<MetroArchetypeId, MetroTemplate>();
  for (const id of ids) templates.set(id, buildMetroTemplate(id));

  // 3) Define the 7 Cohesive Metropolitan Districts inside the 4,000 × 4,000 m city boundary
  const districtSpecs: MetroDistrictSpec[] = [
    {
      name: 'Historic_Downtown_Expansion',
      minX: 525, maxX: 730, minZ: -70, maxZ: 210,
      stepX: 25, stepZ: 24, minGap: 20, edgeFalloff: false,
      weights: [['mercantile_3story', 48], ['grand_hotel_4story', 24], ['civic_hall', 10], ['rowhouse_pair', 18]],
    },
    {
      name: 'Industrial_District',
      minX: 345, maxX: 1385, minZ: -535, maxZ: -118,
      stepX: 32, stepZ: 28, minGap: 24, edgeFalloff: false,
      weights: [['sawtooth_factory', 36], ['freight_warehouse', 34], ['steel_tank_plant', 18], ['mercantile_3story', 12]],
    },
    {
      name: 'Working_Class_North_Ward',
      minX: -155, maxX: 1085, minZ: -950, maxZ: -580,
      stepX: 20, stepZ: 20, minGap: 15.5, edgeFalloff: false,
      weights: [['rowhouse_pair', 52], ['craftsman_bungalow', 34], ['mercantile_3story', 8], ['freight_warehouse', 6]],
    },
    {
      name: 'Silverhill_Wealthy_Estates',
      minX: 685, maxX: 1410, minZ: 155, maxZ: 850,
      stepX: 32, stepZ: 32, minGap: 24, edgeFalloff: false,
      weights: [['wealthy_mansion', 68], ['craftsman_bungalow', 22], ['civic_hall', 10]],
    },
    {
      name: 'South_Residential_District',
      minX: 165, maxX: 1355, minZ: 805, maxZ: 1465,
      stepX: 24, stepZ: 24, minGap: 17.5, edgeFalloff: true,
      weights: [['craftsman_bungalow', 58], ['rowhouse_pair', 24], ['mercantile_3story', 10], ['wealthy_mansion', 8]],
    },
    {
      name: 'Southwest_Residential_Ward',
      minX: -620, maxX: -195, minZ: 455, maxZ: 1185,
      stepX: 24, stepZ: 24, minGap: 17.5, edgeFalloff: true,
      weights: [['craftsman_bungalow', 60], ['rowhouse_pair', 26], ['mercantile_3story', 8], ['outskirt_farmstead', 6]],
    },
    {
      name: 'West_Bank_Metropolis',
      minX: -1405, maxX: -705, minZ: -595, maxZ: 835,
      stepX: 26, stepZ: 25, minGap: 18.5, edgeFalloff: true,
      weights: [['craftsman_bungalow', 40], ['rowhouse_pair', 28], ['mercantile_3story', 12], ['freight_warehouse', 10], ['outskirt_farmstead', 10]],
    },
    {
      name: 'City_Outskirts_North_Ring',
      minX: -1380, maxX: 1420, minZ: -1320, maxZ: -1020,
      stepX: 68, stepZ: 62, minGap: 36, edgeFalloff: true,
      weights: [['outskirt_farmstead', 58], ['craftsman_bungalow', 34], ['freight_warehouse', 8]],
    },
    {
      name: 'City_Outskirts_East_Ring',
      minX: 1465, maxX: 1825, minZ: -1200, maxZ: 1450,
      stepX: 74, stepZ: 70, minGap: 38, edgeFalloff: true,
      weights: [['outskirt_farmstead', 64], ['craftsman_bungalow', 36]],
    },
    {
      name: 'City_Outskirts_South_Ring',
      minX: -1350, maxX: 1420, minZ: 1525, maxZ: 1825,
      stepX: 74, stepZ: 70, minGap: 38, edgeFalloff: true,
      weights: [['outskirt_farmstead', 66], ['craftsman_bungalow', 34]],
    },
    {
      name: 'City_Outskirts_West_Ring',
      minX: -1820, maxX: -1475, minZ: -1150, maxZ: 1200,
      stepX: 76, stepZ: 72, minGap: 38, edgeFalloff: true,
      weights: [['outskirt_farmstead', 66], ['craftsman_bungalow', 34]],
    },
  ];

  const isKeepOut = (x: number, z: number): boolean => {
    for (let i = 0; i < METRO_KEEP_OUT.length; i++) {
      const [a, b, c, d] = METRO_KEEP_OUT[i];
      if (x >= a - 8 && x <= b + 8 && z >= c - 8 && z <= d + 8) return true;
    }
    return false;
  };

  const nearestRoad = (x: number, z: number): { dist: number; angle: number } => {
    let best = Infinity;
    let angle = 0;
    for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
      const r = ROAD_SEGMENTS[i];
      const d = distanceToSegment(x, z, r.x1, r.z1, r.x2, r.z2) - r.width * 0.5;
      if (d < best) {
        best = d;
        const vx = r.x2 - r.x1;
        const vz = r.z2 - r.z1;
        const lSq = Math.max(1e-4, vx * vx + vz * vz);
        const t = Math.max(0, Math.min(1, ((x - r.x1) * vx + (z - r.z1) * vz) / lSq));
        angle = Math.atan2(r.x1 + t * vx - x, r.z1 + t * vz - z);
      }
    }
    return { dist: best, angle };
  };

  const cell = 24;
  const occ = new Map<string, Array<[number, number]>>();
  const placed: MetroPlacement[] = [];
  const districtBreakdown: Record<string, number> = {};

  for (const ds of districtSpecs) {
    let count = 0;
    for (let gz = ds.minZ; gz <= ds.maxZ; gz += ds.stepZ) {
      for (let gx = ds.minX; gx <= ds.maxX; gx += ds.stepX) {
        if (ds.edgeFalloff && rand() > 0.78) continue;
        const x = gx + (rand() - 0.5) * 3.8;
        const z = gz + (rand() - 0.5) * 3.8;
        if (Math.abs(x) > 1860 || Math.abs(z) > 1860) continue; // Strictly inside 4×4 km city
        if (isKeepOut(x, z)) continue;
        if (Math.abs(x - getRiverCenterX(z)) < 78) continue;
        if (z > -75 && z < 525 && Math.abs(x - getCreekCenterX(z)) < 28) continue;
        if (isNearRailway(x, z, 24)) continue;

        const rInfo = nearestRoad(x, z);
        if (rInfo.dist < 6.8) continue; // Keep all boulevards & arterial streets wide open

        const cy = getGroundHeightAt(x, z);
        if (cy < -0.1 || cy > 96) continue;
        const s1 = getGroundHeightAt(x - 8, z - 8);
        const s2 = getGroundHeightAt(x + 8, z - 8);
        const s3 = getGroundHeightAt(x - 8, z + 8);
        const s4 = getGroundHeightAt(x + 8, z + 8);
        if (Math.max(cy, s1, s2, s3, s4) - Math.min(cy, s1, s2, s3, s4) > 5.2) continue;

        // Overlap grid check
        const kx = Math.floor(x / cell);
        const kz = Math.floor(z / cell);
        let hit = false;
        for (let dx = -1; dx <= 1 && !hit; dx++) {
          for (let dz = -1; dz <= 1 && !hit; dz++) {
            const arr = occ.get(`${kx + dx},${kz + dz}`);
            if (arr) {
              for (let i = 0; i < arr.length; i++) {
                if (Math.hypot(x - arr[i][0], z - arr[i][1]) < ds.minGap) { hit = true; break; }
              }
            }
          }
        }
        if (hit) continue;
        const kStr = `${kx},${kz}`;
        if (!occ.has(kStr)) occ.set(kStr, []);
        occ.get(kStr)!.push([x, z]);

        const archId = pickW(ds.weights, rand());
        const tpl = templates.get(archId)!;
        const wallPal = tpl.wallKind === 'stone' ? STONE_TINTS : tpl.wallKind === 'clapboard' ? CLAP_TINTS : BRICK_TINTS;
        const sc = 0.92 + rand() * 0.16;

        placed.push({
          archetype: archId,
          district: ds.name,
          x,
          y: cy,
          z,
          rotY: rInfo.angle + (rand() - 0.5) * 0.05,
          scaleX: sc * (0.95 + rand() * 0.1),
          scaleY: sc * (0.93 + rand() * 0.16),
          scaleZ: sc * (0.95 + rand() * 0.1),
          wallColor: wallPal[Math.floor(rand() * wallPal.length)],
          roofColor: ROOF_TINTS[Math.floor(rand() * ROOF_TINTS.length)],
          radius: archId === 'sawtooth_factory' || archId === 'freight_warehouse' ? 12 : 9,
        });
        count++;
      }
    }
    districtBreakdown[ds.name] = count;
  }

  // 4) Stream into 320m × 320m district chunks with 3-level LOD & street lamps/sidewalks
  const CHUNK_SIZE = 320;
  const chunkMap = new Map<string, MetroPlacement[]>();
  for (const p of placed) {
    const key = `${Math.floor(p.x / CHUNK_SIZE)},${Math.floor(p.z / CHUNK_SIZE)}`;
    const list = chunkMap.get(key);
    if (list) list.push(p);
    else chunkMap.set(key, [p]);
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const chunks: MetroChunk[] = [];
  const lampGeos = makeLampGeos();
  const sidewalkGeo = new THREE.BoxGeometry(16, 0.22, 2.8);
  const stackPlumes: Array<{ x: number; y: number; z: number; scale: number; phase: number; speed: number }> = [];

  const populateLod = (target: THREE.Group, items: MetroPlacement[], lod: 0 | 1 | 2, shadow: boolean): void => {
    const byArch = new Map<MetroArchetypeId, MetroPlacement[]>();
    for (const p of items) {
      const a = byArch.get(p.archetype);
      if (a) a.push(p);
      else byArch.set(p.archetype, [p]);
    }
    for (const [id, list] of byArch.entries()) {
      const tpl = templates.get(id)!;
      const gMap = lod === 0 ? tpl.lod0 : lod === 1 ? tpl.lod1 : tpl.lod2;
      for (const k of Object.keys(gMap) as MBucket[]) {
        const g = gMap[k]!;
        const im = new THREE.InstancedMesh(g, bucketMat(tpl, k), list.length);
        const isAo = k === 'ao';
        const isGlass = k === 'glass' || k === 'glassLit';
        im.castShadow = !isAo && !isGlass && shadow;
        im.receiveShadow = !isAo && !isGlass;
        if (isAo) im.renderOrder = 1;

        for (let i = 0; i < list.length; i++) {
          const h = list[i];
          dummy.position.set(h.x, h.y, h.z);
          dummy.rotation.set(0, h.rotY, 0);
          dummy.scale.set(h.scaleX, h.scaleY, h.scaleZ);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
          if (k === 'wall') {
            color.set(h.wallColor);
            im.setColorAt(i, color);
          } else if (k === 'roof') {
            color.set(h.roofColor);
            im.setColorAt(i, color);
          }
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        target.add(im);
      }
    }
  };

  for (const [key, items] of chunkMap.entries()) {
    const [ix, iz] = key.split(',').map(Number);
    const cx = (ix + 0.5) * CHUNK_SIZE;
    const cz = (iz + 0.5) * CHUNK_SIZE;
    const lod0 = new THREE.Group();
    const lod1 = new THREE.Group();
    const lod2 = new THREE.Group();
    const props = new THREE.Group();

    populateLod(lod0, items, 0, true);
    populateLod(lod1, items, 1, false);
    populateLod(lod2, items, 2, false);

    // Sidewalk slabs & boulevard streetlamps along dense downtown / residential fronts
    const lamps: THREE.Matrix4[] = [];
    const sidewalks: THREE.Matrix4[] = [];
    for (let i = 0; i < items.length; i++) {
      const h = items[i];
      const cos = Math.cos(h.rotY);
      const sin = Math.sin(h.rotY);
      if (i % 5 === 0) {
        const lx = h.x + sin * (h.radius + 1.8) + cos * 5.2;
        const lz = h.z + cos * (h.radius + 1.8) - sin * 5.2;
        dummy.position.set(lx, getGroundHeightAt(lx, lz), lz);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lamps.push(dummy.matrix.clone());
      }
      if (h.archetype === 'mercantile_3story' || h.archetype === 'grand_hotel_4story' || h.archetype === 'rowhouse_pair') {
        const sx = h.x + sin * (h.radius * 0.96);
        const sz = h.z + cos * (h.radius * 0.96);
        dummy.position.set(sx, getGroundHeightAt(sx, sz) + 0.08, sz);
        dummy.rotation.set(0, h.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sidewalks.push(dummy.matrix.clone());
      }
      const tpl = templates.get(h.archetype)!;
      for (const st of tpl.stacks) {
        if (stackPlumes.length >= 160) break;
        if (h.archetype !== 'sawtooth_factory' && i % 4 !== 0) continue;
        const sx = h.x + (st.pos.x * h.scaleX * cos + st.pos.z * h.scaleZ * sin);
        const sz = h.z + (-st.pos.x * h.scaleX * sin + st.pos.z * h.scaleZ * cos);
        stackPlumes.push({
          x: sx,
          y: h.y + st.pos.y * h.scaleY,
          z: sz,
          scale: st.scale,
          phase: rand() * Math.PI * 2,
          speed: h.archetype === 'sawtooth_factory' ? 0.32 + rand() * 0.14 : 0.48 + rand() * 0.2,
        });
      }
    }

    if (lamps.length > 0) {
      const pI = new THREE.InstancedMesh(lampGeos.post, mats.ironBlack, lamps.length);
      pI.castShadow = true;
      const gI = new THREE.InstancedMesh(lampGeos.glow, lampGlowMat, lamps.length);
      for (let i = 0; i < lamps.length; i++) { pI.setMatrixAt(i, lamps[i]); gI.setMatrixAt(i, lamps[i]); }
      pI.instanceMatrix.needsUpdate = true;
      gI.instanceMatrix.needsUpdate = true;
      pI.computeBoundingSphere();
      gI.computeBoundingSphere();
      props.add(pI, gI);
    }

    if (sidewalks.length > 0) {
      const swI = new THREE.InstancedMesh(sidewalkGeo, mats.sandstone, sidewalks.length);
      swI.receiveShadow = true;
      for (let i = 0; i < sidewalks.length; i++) swI.setMatrixAt(i, sidewalks[i]);
      swI.instanceMatrix.needsUpdate = true;
      swI.computeBoundingSphere();
      props.add(swI);
    }

    lod1.visible = false;
    lod2.visible = false;
    group.add(lod0, lod1, lod2, props);
    chunks.push({ cx, cz, lod0, lod1, lod2, props, activeLod: -1 });
  }

  // 5) GPU-Instanced Industrial Smokestack & Urban Chimney Smoke Plumes
  const PUFFS = 4;
  const smokeGeo = new THREE.PlaneGeometry(4.4, 4.4);
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, Math.max(1, stackPlumes.length * PUFFS));
  smokeInst.frustumCulled = false;
  smokeInst.renderOrder = 3;
  smokeInst.visible = stackPlumes.length > 0;
  group.add(smokeInst);

  const _d = new THREE.Object3D();
  const _lastCam = new THREE.Vector3(999999, 999999, 999999);
  let _lastKey = '';

  const update = (elapsedSeconds: number, cameraPos: THREE.Vector3, cfg: SettlementLodConfig): void => {
    const key = `${cfg.lod0Dist}|${cfg.lod1Dist}|${cfg.maxDist}|${cfg.showProps}|${cfg.showSmoke}`;
    const moved =
      Math.abs(cameraPos.x - _lastCam.x) > 12 ||
      Math.abs(cameraPos.z - _lastCam.z) > 12 ||
      Math.abs(cameraPos.y - _lastCam.y) > 18;

    if (moved || key !== _lastKey) {
      _lastCam.copy(cameraPos);
      _lastKey = key;
      const d0 = cfg.lod0Dist * 1.05;
      const d1 = cfg.lod1Dist * 1.4;
      const dMax = cfg.maxDist * 1.45;
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        const dist = Math.hypot(cameraPos.x - ch.cx, cameraPos.z - ch.cz);
        const next: 0 | 1 | 2 | 3 = dist < d0 ? 0 : dist < d1 ? 1 : dist < dMax ? 2 : 3;
        if (next !== ch.activeLod) {
          ch.activeLod = next;
          ch.lod0.visible = next === 0;
          ch.lod1.visible = next === 1;
          ch.lod2.visible = next === 2;
        }
        ch.props.visible = cfg.showProps && next <= 1;
      }
    }

    const showSmoke = cfg.showSmoke && cameraPos.y < 620 && stackPlumes.length > 0;
    smokeInst.visible = showSmoke;
    if (showSmoke) {
      let idx = 0;
      for (let i = 0; i < stackPlumes.length; i++) {
        const s = stackPlumes[i];
        for (let k = 0; k < PUFFS; k++) {
          const cyc = ((elapsedSeconds * s.speed + s.phase + k / PUFFS) % 1 + 1) % 1;
          const rise = cyc * (18 * s.scale);
          const dx = cyc * 9.5 * s.scale + Math.sin(elapsedSeconds * 0.7 + s.phase + k) * 0.9;
          const dz = -cyc * 3.0 * s.scale;
          const sc = (0.55 + cyc * 2.1) * s.scale * Math.sin(cyc * Math.PI);
          _d.position.set(s.x + dx, s.y + rise, s.z + dz);
          _d.rotation.set(0, Math.atan2(cameraPos.x - (s.x + dx), cameraPos.z - (s.z + dz)), cyc * 1.4);
          _d.scale.set(sc, sc, 1);
          _d.updateMatrix();
          smokeInst.setMatrixAt(idx++, _d.matrix);
        }
      }
      smokeInst.instanceMatrix.needsUpdate = true;
    }
  };

  const setAnisotropy = (anisotropy: number): void => {
    for (const m of ownedMats) {
      const s = m as THREE.MeshStandardMaterial;
      if (s.map) s.map.anisotropy = anisotropy;
      if (s.normalMap) s.normalMap.anisotropy = anisotropy;
      if (s.roughnessMap) s.roughnessMap.anisotropy = anisotropy;
    }
  };

  const dispose = (): void => {
    smokeTex.dispose();
    smokeGeo.dispose();
    sidewalkGeo.dispose();
    lampGeos.post.dispose();
    lampGeos.glow.dispose();
    for (const tpl of templates.values()) {
      for (const mp of [tpl.lod0, tpl.lod1, tpl.lod2]) {
        for (const k of Object.keys(mp) as MBucket[]) mp[k]?.dispose();
      }
    }
    for (const m of ownedMats) m.dispose();
  };

  return { group, buildingCount: placed.length, districtBreakdown, update, setAnisotropy, dispose };
}
