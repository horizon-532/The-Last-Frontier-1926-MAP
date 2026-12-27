import * as THREE from 'three';
import { WORLD_CONFIG, createSeededRandom, getRiverCenterX, isOnRoad, isNearRailway } from './worldConfig';
import { getGroundHeightAt } from './terrain';
import { buildFrontierHouse } from './architecture';
import type { MaterialLibrary } from './materials';

/**
 * Density, inhabited village/city infill, rural farm details, micro-clutter,
 * and living 1926 frontier population (townsfolk, horses, cattle, wagons,
 * and period-accurate 1920s touring cars) for Blackwater County.
 *
 * Strictly additive: preserves ALL existing landmarks, roads, railway lines,
 * river, bridges, and the 8,500 × 8,500m terrain dimensions untouched.
 * Built with GPU InstancedMesh + contact AO skirts for smooth performance
 * on Intel Core i3-1315U / integrated graphics.
 */

export interface DensityAndLifeHandle {
  group: THREE.Group;
  detailGroups: THREE.Object3D[];
  updateLife: (elapsedSeconds: number) => void;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  parent.add(m);
  return m;
}

function addContactAo(
  parent: THREE.Object3D,
  w: number,
  d: number,
  mat: THREE.Material,
  y = 0.045,
): void {
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = y;
  skirt.renderOrder = 1;
  parent.add(skirt);
}

function placeGrounded(obj: THREE.Object3D, x: number, z: number, rotY = 0): void {
  obj.position.set(x, getGroundHeightAt(x, z), z);
  obj.rotation.y = rotY;
}

/** Merges multiple primitive parts into a single BufferGeometry for fast instancing. */
function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  for (const g of parts) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (norm) normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      else normals.push(0, 1, 0);
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices.push(g.index.getX(i) + vOffset);
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices.push(vOffset + i);
      }
    }
    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

function tf(geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(m);
  return geo;
}

// ---------------------------------------------------------------------------
// 1. ARCHITECTURAL INFILL BUILDERS (COMMERCIAL, WORKSHOPS, SHEDS, GARDENS)
// ---------------------------------------------------------------------------

function buildInfillStorefront(
  name: string,
  opts: {
    w: number;
    d: number;
    stories: 1 | 2;
    wallMat: THREE.Material;
    trimMat: THREE.Material;
    roofMat: THREE.Material;
    title: string;
    subtitle: string;
    signBg?: string;
    awningMat?: THREE.Material;
    balcony?: boolean;
    lit?: boolean;
  },
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const { w, d, stories } = opts;
  const h = stories === 2 ? 7.6 : 4.1;
  const foundH = 0.36;

  addContactAo(g, w + 2.4, d + 2.4, mats.baseAoSkirt);
  addBox(g, w + 0.28, foundH, d + 0.28, 0, foundH * 0.5, 0, mats.stoneFoundation);
  addBox(g, w, h, d, 0, foundH + h * 0.5, 0, opts.wallMat);
  // Roof with gentle rear slope
  const roof = addBox(g, w + 0.45, 0.2, d + 0.6, 0, foundH + h + 0.14, -0.05, opts.roofMat);
  roof.rotation.x = -0.07;
  // False-front parapet & projecting crown cornice with dentils
  const parH = 1.65;
  addBox(g, w + 0.14, parH, 0.4, 0, foundH + h + parH * 0.5 - 0.1, d * 0.5 - 0.12, opts.wallMat);
  const topY = foundH + h + parH - 0.1;
  addBox(g, w + 0.62, 0.3, 0.72, 0, topY, d * 0.5 + 0.04, opts.trimMat);
  const dentils = Math.max(5, Math.floor(w / 1.3));
  for (let i = 0; i < dentils; i++) {
    const dx = -w * 0.45 + (i / (dentils - 1)) * w * 0.9;
    addBox(g, 0.22, 0.18, 0.22, dx, topY - 0.22, d * 0.5 + 0.22, opts.trimMat, false, false);
  }
  // Corner pilasters
  for (const sx of [-1, 1]) {
    addBox(g, 0.28, h + parH * 0.75, 0.24, sx * (w * 0.5 - 0.08), foundH + (h + parH * 0.75) * 0.5, d * 0.5 + 0.04, opts.trimMat);
  }
  // Painted signboard
  const signMat = mats.createSignMaterial(opts.title, opts.subtitle, opts.signBg ?? '#281f17');
  addBox(g, Math.min(w * 0.84, 8.6), 1.2, 0.14, 0, foundH + h + parH * 0.45, d * 0.5 + 0.16, signMat, true, false);
  // Storefront door & display windows with sills & lintels
  addBox(g, 1.75, 2.5, 0.1, 0, foundH + 1.25, d * 0.5 + 0.03, mats.woodDark);
  for (const sx of [-1, 1]) {
    const wx = sx * w * 0.29;
    addBox(g, 2.1, 1.9, 0.06, wx, foundH + 1.72, d * 0.5 + 0.03, opts.lit ? mats.windowAmber : mats.windowGlass, false, false);
    addBox(g, 2.35, 0.12, 0.2, wx, foundH + 2.72, d * 0.5 + 0.07, mats.woodDark, true, false);
    addBox(g, 2.32, 0.14, 0.2, wx, foundH + 0.74, d * 0.5 + 0.07, mats.woodDark, true, false);
  }
  if (stories === 2) {
    const cols = Math.max(3, Math.floor(w / 3.4));
    for (let i = 0; i < cols; i++) {
      const wx = -w * 0.34 + (i / (cols - 1)) * w * 0.68;
      addBox(g, 1.2, 1.85, 0.06, wx, foundH + 5.6, d * 0.5 + 0.03, opts.lit && i % 2 === 0 ? mats.windowAmber : mats.windowGlass, false, false);
      addBox(g, 1.45, 0.12, 0.18, wx, foundH + 6.56, d * 0.5 + 0.06, mats.woodDark, false, false);
      addBox(g, 1.42, 0.14, 0.18, wx, foundH + 4.64, d * 0.5 + 0.06, mats.woodDark, false, false);
    }
    if (opts.balcony) {
      addBox(g, w * 0.92, 0.2, 2.1, 0, foundH + 3.65, d * 0.5 + 1.05, mats.woodBoardwalk);
      addBox(g, w * 0.92, 0.1, 0.12, 0, foundH + 4.55, d * 0.5 + 2.0, mats.woodDark);
      for (const px of [-w * 0.44, -w * 0.15, w * 0.15, w * 0.44]) {
        addBox(g, 0.16, 3.65, 0.16, px, foundH + 1.82, d * 0.5 + 1.98, mats.woodDark);
        addBox(g, 0.14, 0.9, 0.14, px, foundH + 4.1, d * 0.5 + 2.0, mats.woodDark);
      }
    }
  }
  if (opts.awningMat && !opts.balcony) {
    const aw = addBox(g, w - 0.6, 0.08, 2.3, 0, foundH + 3.2, d * 0.5 + 1.12, opts.awningMat);
    aw.rotation.x = 0.34;
    addBox(g, w - 0.6, 0.24, 0.08, 0, foundH + 2.8, d * 0.5 + 2.18, opts.awningMat);
  }
  // Brick chimney
  addBox(g, 0.85, 2.2, 0.85, w * 0.32, foundH + h + 0.95, -d * 0.25, mats.brickRed);
  return g;
}

/** Compact timber barn, shed, workshop, or chicken coop for rural villages & backyards. */
function buildOutbuilding(
  name: string,
  w: number,
  d: number,
  h: number,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  mats: MaterialLibrary,
  hasDoubleDoor = true,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  addContactAo(g, w + 1.8, d + 1.8, mats.baseAoSkirt);
  addBox(g, w + 0.2, 0.28, d + 0.2, 0, 0.14, 0, mats.stoneFoundation);
  addBox(g, w, h, d, 0, 0.28 + h * 0.5, 0, wallMat);
  const rShape = new THREE.Shape();
  rShape.moveTo(-d * 0.5 - 0.45, 0);
  rShape.lineTo(0, Math.min(2.6, d * 0.28));
  rShape.lineTo(d * 0.5 + 0.45, 0);
  rShape.lineTo(d * 0.5 + 0.45, 0.14);
  rShape.lineTo(0, Math.min(2.6, d * 0.28) + 0.16);
  rShape.lineTo(-d * 0.5 - 0.45, 0.14);
  rShape.closePath();
  const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: w + 0.8, bevelEnabled: false });
  rGeo.rotateY(Math.PI / 2);
  rGeo.translate(-(w + 0.8) * 0.5, 0.28 + h, 0);
  const roof = new THREE.Mesh(rGeo, roofMat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);
  // Corner trims
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.18, h + 0.05, 0.18, sx * (w * 0.5 - 0.02), 0.28 + h * 0.5, sz * (d * 0.5 - 0.02), mats.woodDark, true, false);
    }
  }
  if (hasDoubleDoor) {
    addBox(g, Math.min(2.8, w * 0.42), h * 0.72, 0.12, 0, 0.28 + h * 0.36, d * 0.5 + 0.04, mats.woodDark);
  }
  return g;
}

/** Small stone-rimmed rural water well with pitched shingle roof. */
function buildRuralWell(x: number, z: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  placeGrounded(g, x, z, 0);
  addContactAo(g, 3.6, 3.6, mats.baseAoSkirt);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.12, 0.92, 12), mats.stoneFoundation);
  rim.position.y = 0.46;
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(rim);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.1, 12), mats.waterTrough);
  water.position.y = 0.78;
  g.add(water);
  for (const sx of [-0.95, 0.95]) {
    addBox(g, 0.14, 1.95, 0.14, sx, 1.55, 0, mats.woodDark);
  }
  addBox(g, 2.0, 0.1, 0.1, 0, 1.95, 0, mats.ironBlack);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.0, 4), mats.shingleBrown);
  cap.rotation.y = Math.PI / 4;
  cap.position.y = 2.95;
  cap.castShadow = true;
  g.add(cap);
  return g;
}

/** Raised timber-bordered vegetable kitchen garden with planted leafy rows. */
function buildKitchenGarden(x: number, z: number, w: number, d: number, rotY: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  placeGrounded(g, x, z, rotY);
  // Tilled dark soil bed
  addBox(g, w, 0.14, d, 0, 0.07, 0, mats.plowedSoil, false, true);
  // Low timber border rails
  addBox(g, w + 0.2, 0.24, 0.14, 0, 0.12, -d * 0.5, mats.woodRaw, true, false);
  addBox(g, w + 0.2, 0.24, 0.14, 0, 0.12, d * 0.5, mats.woodRaw, true, false);
  addBox(g, 0.14, 0.24, d, -w * 0.5, 0.12, 0, mats.woodRaw, true, false);
  addBox(g, 0.14, 0.24, d, w * 0.5, 0.12, 0, mats.woodRaw, true, false);
  // Lush green vegetable crop mounds
  const rows = Math.max(2, Math.floor(d / 1.35));
  for (let i = 0; i < rows; i++) {
    const rz = -d * 0.36 + (i / Math.max(1, rows - 1)) * d * 0.72;
    addBox(g, w * 0.84, 0.28, 0.42, 0, 0.26, rz, mats.clapboardSage, false, true);
  }
  return g;
}

/** Stacked chopped firewood pile with tiny sawhorse feel. */
function buildWoodpile(x: number, z: number, rotY: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  placeGrounded(g, x, z, rotY);
  addContactAo(g, 3.2, 1.8, mats.baseAoSkirt);
  const logGeo = new THREE.CylinderGeometry(0.16, 0.18, 1.1, 7);
  logGeo.rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    const cols = 6 - row;
    for (let col = 0; col < cols; col++) {
      const m = new THREE.Mesh(logGeo, mats.barkPine);
      m.position.set(-0.9 + col * 0.36 + row * 0.18, 0.18 + row * 0.28, 0);
      m.castShadow = true;
      g.add(m);
    }
  }
  return g;
}

function addFenceSeg(
  parent: THREE.Object3D,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  mats: MaterialLibrary,
  rails = 3,
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const spans = Math.max(1, Math.round(len / 3.6));
  const fg = new THREE.Group();
  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;
  placeGrounded(fg, cx, cz, angle);
  for (let i = 0; i <= spans; i++) {
    addBox(fg, 0.16, 1.32, 0.16, 0, 0.66, -len * 0.5 + (i / spans) * len, mats.woodAged, true, false);
  }
  for (let r = 0; r < rails; r++) {
    addBox(fg, 0.08, 0.1, len, 0, 0.34 + r * 0.36, 0, mats.woodRaw, true, false);
  }
  parent.add(fg);
}

/** Wooden spoked-wheel wagon (freight dray, buckboard, or covered prairie schooner). */
function buildWagon(
  x: number,
  z: number,
  rotY: number,
  covered: boolean,
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  placeGrounded(g, x, z, rotY);
  addContactAo(g, 4.6, 2.7, mats.baseAoSkirt);
  addBox(g, 4.0, 0.18, 1.85, 0, 1.02, 0, mats.woodRaw);
  addBox(g, 4.0, 0.58, 0.1, 0, 1.38, -0.88, mats.woodAged);
  addBox(g, 4.0, 0.58, 0.1, 0, 1.38, 0.88, mats.woodAged);
  addBox(g, 0.1, 0.58, 1.85, -1.94, 1.38, 0, mats.woodAged);
  // Bench seat
  addBox(g, 0.52, 0.12, 1.72, 1.4, 1.72, 0, mats.woodDark);
  // Pulling shafts extending forward (+X)
  addBox(g, 2.2, 0.1, 0.1, 2.9, 0.92, -0.45, mats.woodDark);
  addBox(g, 2.2, 0.1, 0.1, 2.9, 0.92, 0.45, mats.woodDark);
  // Spoked wheels
  const wheelGeo = new THREE.TorusGeometry(0.58, 0.065, 8, 16);
  const axleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.1, 8);
  axleGeo.rotateX(Math.PI / 2);
  for (const wx of [-1.35, 1.35]) {
    const axle = new THREE.Mesh(axleGeo, mats.ironBlack);
    axle.position.set(wx, 0.62, 0);
    g.add(axle);
    for (const wz of [-0.98, 0.98]) {
      const wheel = new THREE.Mesh(wheelGeo, mats.woodDark);
      wheel.position.set(wx, 0.62, wz);
      wheel.castShadow = true;
      g.add(wheel);
      for (let s = 0; s < 4; s++) {
        const spoke = addBox(g, 0.055, 1.12, 0.055, wx, 0.62, wz, mats.woodRaw, false, false);
        spoke.rotation.z = (s * Math.PI) / 4;
      }
    }
  }
  if (covered) {
    const hoodGeo = new THREE.CylinderGeometry(1.06, 1.06, 3.65, 12, 1, false, 0, Math.PI);
    hoodGeo.rotateZ(Math.PI / 2);
    hoodGeo.rotateX(Math.PI / 2);
    const hood = new THREE.Mesh(hoodGeo, mats.canvasAwningCream);
    hood.position.set(-0.25, 1.65, 0);
    hood.castShadow = true;
    hood.receiveShadow = true;
    g.add(hood);
  } else {
    // Cargo crates or hay bales on flatbed
    addBox(g, 1.1, 0.8, 0.95, -0.8, 1.5, -0.2, mats.crateWood);
    addBox(g, 0.95, 0.72, 0.9, 0.25, 1.46, 0.22, mats.hayBale);
  }
  return g;
}

/** Period-accurate 1926 black steel touring automobile (Model-T inspired). */
function buildVintageAutomobile(x: number, z: number, rotY: number, bodyHex: string, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  placeGrounded(g, x, z, rotY);
  addContactAo(g, 4.4, 2.3, mats.baseAoSkirt);
  const paint = new THREE.MeshStandardMaterial({
    color: bodyHex,
    roughness: 0.28,
    metalness: 0.62,
  });
  // Chassis & running boards
  addBox(g, 3.85, 0.22, 1.68, 0, 0.54, 0, mats.ironBlack);
  // Hood & radiator grille
  addBox(g, 1.38, 0.68, 0.96, 1.05, 0.98, 0, paint);
  addBox(g, 0.14, 0.72, 0.92, 1.76, 0.96, 0, mats.brass);
  // Headlamps
  for (const lz of [-0.52, 0.52]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.16, 10), mats.lampGlow);
    lamp.rotation.z = Math.PI / 2;
    lamp.position.set(1.78, 0.94, lz);
    g.add(lamp);
  }
  // Cab body & tall boxy 1920s roof
  addBox(g, 1.95, 0.66, 1.38, -0.58, 0.96, 0, paint);
  addBox(g, 1.65, 0.88, 1.32, -0.68, 1.7, 0, mats.windowGlass, false, false);
  addBox(g, 1.82, 0.16, 1.46, -0.64, 2.18, 0, mats.ironBlack);
  // Windshield & cabin pillars
  for (const [px, pz] of [[0.14, -0.64], [0.14, 0.64], [-1.42, -0.64], [-1.42, 0.64]]) {
    addBox(g, 0.1, 0.9, 0.1, px, 1.7, pz, mats.ironBlack, false, false);
  }
  // Fenders & skinny rubber wheels
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.18, 14);
  wheelGeo.rotateX(Math.PI / 2);
  for (const [wx, wz] of [[-1.26, -0.82], [-1.26, 0.82], [1.26, -0.82], [1.26, 0.82]]) {
    const w = new THREE.Mesh(wheelGeo, mats.ironBlack);
    w.position.set(wx, 0.42, wz);
    w.castShadow = true;
    g.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 10), mats.brass);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, 0.42, wz);
    g.add(hub);
  }
  return g;
}

// ---------------------------------------------------------------------------
// 2. INSTANCED POPULATED LIFE GEOMETRIES (TOWNSFOLK, HORSES, CATTLE)
// ---------------------------------------------------------------------------

/** Builds a convincing 1926 frontier townsfolk silhouette (body + hat). */
function makeNpcBodyGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    // Left & right legs
    tf(new THREE.CylinderGeometry(0.085, 0.075, 0.86, 7), -0.1, 0.43, 0),
    tf(new THREE.CylinderGeometry(0.085, 0.075, 0.86, 7), 0.1, 0.43, 0),
    // Torso coat / vest
    tf(new THREE.BoxGeometry(0.42, 0.62, 0.25), 0, 1.15, 0),
    // Arms slightly relaxed at sides
    tf(new THREE.CylinderGeometry(0.06, 0.055, 0.56, 6), -0.27, 1.1, 0, 0, 0, 0.12),
    tf(new THREE.CylinderGeometry(0.06, 0.055, 0.56, 6), 0.27, 1.1, 0, 0, 0, -0.12),
    // Head
    tf(new THREE.SphereGeometry(0.135, 8, 7), 0, 1.62, 0),
  ]);
}

function makeNpcHatGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    // Wide-brim Western Stetson / felt hat brim + crown
    tf(new THREE.CylinderGeometry(0.28, 0.3, 0.035, 10), 0, 1.72, 0),
    tf(new THREE.CylinderGeometry(0.125, 0.145, 0.15, 9), 0, 1.81, 0),
  ]);
}

/** Builds a clean sculpted equine silhouette facing +X. */
function makeHorseGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    // Barrel chest & torso
    tf(new THREE.BoxGeometry(1.55, 0.56, 0.54), 0, 1.18, 0),
    tf(new THREE.SphereGeometry(0.32, 8, 7), 0.68, 1.18, 0),
    tf(new THREE.SphereGeometry(0.31, 8, 7), -0.68, 1.19, 0),
    // Arched neck & head
    tf(new THREE.BoxGeometry(0.32, 0.68, 0.26), 0.88, 1.54, 0, 0, 0, -0.52),
    tf(new THREE.BoxGeometry(0.48, 0.22, 0.21), 1.18, 1.82, 0, 0, 0, -0.25),
    // Ears
    tf(new THREE.ConeGeometry(0.04, 0.13, 5), 1.06, 1.98, -0.07),
    tf(new THREE.ConeGeometry(0.04, 0.13, 5), 1.06, 1.98, 0.07),
    // Four slender legs
    tf(new THREE.CylinderGeometry(0.068, 0.052, 0.96, 6), 0.58, 0.48, -0.18),
    tf(new THREE.CylinderGeometry(0.068, 0.052, 0.96, 6), 0.58, 0.48, 0.18),
    tf(new THREE.CylinderGeometry(0.075, 0.054, 0.96, 6), -0.58, 0.48, -0.18),
    tf(new THREE.CylinderGeometry(0.075, 0.054, 0.96, 6), -0.58, 0.48, 0.18),
    // Tail
    tf(new THREE.CylinderGeometry(0.045, 0.08, 0.68, 6), -1.04, 0.92, 0, 0, 0, 0.28),
  ]);
}

/** Builds a stocky frontier grazing cattle silhouette facing +X. */
function makeCattleGeo(): THREE.BufferGeometry {
  return mergeGeometries([
    tf(new THREE.BoxGeometry(1.65, 0.72, 0.68), 0, 1.02, 0),
    tf(new THREE.BoxGeometry(0.38, 0.46, 0.44), 0.92, 1.04, 0, 0, 0, -0.35),
    tf(new THREE.CylinderGeometry(0.08, 0.065, 0.72, 6), 0.58, 0.36, -0.22),
    tf(new THREE.CylinderGeometry(0.08, 0.065, 0.72, 6), 0.58, 0.36, 0.22),
    tf(new THREE.CylinderGeometry(0.085, 0.065, 0.72, 6), -0.58, 0.36, -0.22),
    tf(new THREE.CylinderGeometry(0.085, 0.065, 0.72, 6), -0.58, 0.36, 0.22),
    // Subtle horns
    tf(new THREE.ConeGeometry(0.032, 0.22, 5), 0.96, 1.28, -0.22, -0.8, 0, 0),
    tf(new THREE.ConeGeometry(0.032, 0.22, 5), 0.96, 1.28, 0.22, 0.8, 0, 0),
  ]);
}

// ---------------------------------------------------------------------------
// 3. MASTER BUILDER
// ---------------------------------------------------------------------------

export function buildDensityAndLife(mats: MaterialLibrary): DensityAndLifeHandle {
  const group = new THREE.Group();
  group.name = 'Blackwater_Density_And_Life';
  const detailGroups: THREE.Object3D[] = [];
  const rand = createSeededRandom(WORLD_CONFIG.seed + 1926);

  const walls = [
    mats.clapboardWhite, mats.clapboardCream, mats.clapboardSage,
    mats.clapboardBlue, mats.clapboardOchre, mats.clapboardCedar,
  ];
  const roofs = [mats.shingleDark, mats.shingleBrown, mats.shingleSlate, mats.corrugatedRust];

  // === A. CENTRAL CITY COMMERCIAL & RAILSIDE INFILL ===
  const commercialGroup = new THREE.Group();
  commercialGroup.name = 'City_Commercial_Infill';

  const shops: Array<{
    name: string; x: number; z: number; rot: number; w: number; d: number;
    stories: 1 | 2; wall: THREE.Material; trim: THREE.Material; roof: THREE.Material;
    title: string; sub: string; bg?: string; awning?: THREE.Material; balcony?: boolean; lit?: boolean;
  }> = [
    { name: 'Dry_Goods_Bakery', x: -134, z: -18.2, rot: 0, w: 14.0, d: 12.2, stories: 2, wall: mats.brickTan, trim: mats.sandstone, roof: mats.shingleDark, title: 'BLACKWATER BAKERY', sub: 'BREAD · FLOUR · DRY GOODS', bg: '#302216', awning: mats.canvasAwningCream, lit: true },
    { name: 'Pioneer_Tailor', x: -132, z: 17.5, rot: Math.PI, w: 12.2, d: 11.2, stories: 1, wall: mats.clapboardSage, trim: mats.woodDark, roof: mats.shingleBrown, title: 'TAILOR & SHOEMAKER', sub: 'FINE MENSWEAR · REPAIRS', bg: '#202b24', awning: mats.canvasAwningGreen },
    { name: 'East_Boarding_House', x: 148, z: -18.8, rot: 0, w: 16.5, d: 13.0, stories: 2, wall: mats.clapboardCream, trim: mats.woodDark, roof: mats.shingleSlate, title: 'BOARDING HOUSE', sub: 'MEALS & ROOMS BY WEEK', bg: '#26201a', balcony: true, lit: true },
    { name: 'East_Express_Office', x: 162, z: 16.8, rot: Math.PI, w: 13.2, d: 11.0, stories: 1, wall: mats.brickBrown, trim: mats.sandstone, roof: mats.shingleSlate, title: 'COUNTY EXPRESS', sub: 'PARCELS · STAGE LINE', bg: '#2b1e16', awning: mats.canvasAwningRed },
    // Railside commercial / industrial corridor (north side of rail_blvd)
    { name: 'Depot_Hotel_Saloon', x: -48, z: -48.5, rot: 0, w: 15.8, d: 11.0, stories: 2, wall: mats.clapboardCedar, trim: mats.woodDark, roof: mats.shingleDark, title: 'RAILROAD SALOON', sub: 'REFRESHMENTS · ROOMS', bg: '#361a14', balcony: true, lit: true },
    { name: 'Union_Express_Shed', x: -68, z: -48.5, rot: 0, w: 13.0, d: 10.5, stories: 1, wall: mats.brickRed, trim: mats.sandstone, roof: mats.corrugatedRust, title: 'UNION EXPRESS', sub: 'RAIL FREIGHT & COAL', bg: '#26201a', awning: mats.canvasAwningCream },
    { name: 'Western_Supply_Warehouse', x: -104, z: -48.5, rot: 0, w: 16.0, d: 10.8, stories: 1, wall: mats.woodAged, trim: mats.woodDark, roof: mats.corrugatedTin, title: 'SUPPLY WAREHOUSE', sub: 'TOOLS · GRAIN · TIMBER', bg: '#26201a' },
    { name: 'Timber_Hardware_Depot', x: -124, z: -48.5, rot: 0, w: 12.2, d: 10.5, stories: 1, wall: mats.clapboardOchre, trim: mats.woodDark, roof: mats.shingleBrown, title: 'TIMBER & IRON', sub: 'BUILDERS HARDWARE', bg: '#2b2014' },
    { name: 'Railroad_Cafe_Hotel', x: 46, z: -48.5, rot: 0, w: 15.2, d: 10.8, stories: 2, wall: mats.clapboardWhite, trim: mats.woodDark, roof: mats.shingleSlate, title: 'STATION HOTEL', sub: 'DINING ROOM · BEDS', bg: '#232c28', awning: mats.canvasAwningGreen, lit: true },
    { name: 'Wheelwright_Workshop', x: 66, z: -48.5, rot: 0, w: 12.8, d: 10.4, stories: 1, wall: mats.clapboardRed, trim: mats.woodDark, roof: mats.corrugatedRust, title: 'WHEELWRIGHT SHOP', sub: 'WAGONS · CARRIAGES', bg: '#2f1c14' },
    { name: 'Lumber_Scale_House', x: 104, z: -48.5, rot: 0, w: 11.4, d: 9.8, stories: 1, wall: mats.clapboardBlue, trim: mats.clapboardWhite, roof: mats.shingleDark, title: 'LUMBER OFFICE', sub: 'WEIGHING & ORDERS', bg: '#1e2730' },
    // Small corner village grocery along Grand South Blvd
    { name: 'Oakwood_Corner_Store', x: 98, z: 108, rot: 0, w: 12.5, d: 10.2, stories: 1, wall: mats.clapboardOchre, trim: mats.woodDark, roof: mats.shingleBrown, title: 'OAKWOOD GROCERY', sub: 'PROVISIONS · MILK · ICE', bg: '#292218', awning: mats.canvasAwningCream, lit: true },
  ];

  for (const s of shops) {
    const b = buildInfillStorefront(
      s.name,
      {
        w: s.w, d: s.d, stories: s.stories, wallMat: s.wall, trimMat: s.trim,
        roofMat: s.roof, title: s.title, subtitle: s.sub, signBg: s.bg,
        awningMat: s.awning, balcony: s.balcony, lit: s.lit,
      },
      mats,
    );
    placeGrounded(b, s.x, s.z, s.rot);
    commercialGroup.add(b);
  }

  // Timber connecting boardwalk along rail_blvd storefront blocks
  addBox(commercialGroup, 62, 0.2, 2.8, -58, 0.1, -41.6, mats.woodBoardwalk);
  addBox(commercialGroup, 42, 0.2, 2.8, 56, 0.1, -41.6, mats.woodBoardwalk);
  group.add(commercialGroup);

  // === B. DENSE RESIDENTIAL NEIGHBORHOOD INFILL ===
  const residentialGroup = new THREE.Group();
  residentialGroup.name = 'Residential_Village_Infill';

  const cityHouses: Array<[number, number, number, 1 | 2]> = [
    // New row along north side of Grand South Blvd (z = 108, facing south)
    [-68, 108, 0, 1], [-48, 108, 0, 2], [-16, 108, 0, 1], [6, 108, 0, 2],
    [32, 108, 0, 1], [54, 108, 0, 1], [69, 108, 0, 2],
    // Fill West Pine Lane & Oakwood Heights gaps
    [-124, 44, Math.PI / 2, 1], [-124, 64, Math.PI / 2, 2],
    [-102, 92, Math.PI / 2, 1], [-96, 138, 0, 1], [70, 138, 0, 1],
    [-94, 176, Math.PI, 1], [118, 176, Math.PI, 1], [156, 176, Math.PI, 2],
    // Cozy cottage filling block south of plaza west flank
    [-16, 62, 0, 1], [-96, 62, 0, 1],
    // Secondary East Terrace cluster south of main street
    [146, 142, Math.PI / 2, 1], [146, 160, Math.PI / 2, 1],
    // Extra row across north tracks flanking North Homestead
    [112, -118, -0.2, 1], [154, -118, 0.18, 1],
    // Quiet cottages along west river road approach
    [-198, 22, -0.2, 1], [-212, -24, 0.1, 1],
  ];

  cityHouses.forEach(([x, z, rot, stories], idx) => {
    const h = buildFrontierHouse(
      `Infill_House_${idx + 1}`,
      {
        w: 8.2 + rand() * 2.4,
        d: 7.2 + rand() * 1.4,
        wallMat: walls[idx % walls.length],
        roofMat: roofs[idx % roofs.length],
        stories,
        hasFence: idx % 2 === 0,
        shedSide: idx % 3 === 0 ? 1 : -1,
      },
      mats,
    );
    placeGrounded(h, x, z, rot);
    residentialGroup.add(h);
  });
  group.add(residentialGroup);

  // === C. INHABITED RURAL VILLAGE CLUSTERS, GARDENS, SHEDS, WELLS & WOODPILES ===
  const villagesGroup = new THREE.Group();
  villagesGroup.name = 'Rural_Village_Clusters';

  // East Homestead upgrades
  const ehCottage = buildFrontierHouse('East_Worker_Cottage', { w: 7.8, d: 6.6, wallMat: mats.clapboardSage, roofMat: mats.shingleBrown, hasFence: false }, mats);
  placeGrounded(ehCottage, 184, 24, -Math.PI / 2);
  villagesGroup.add(ehCottage);
  const ehShed = buildOutbuilding('East_Storage_Shed', 6.5, 5.2, 3.2, mats.woodAged, mats.corrugatedRust, mats);
  placeGrounded(ehShed, 144, 34, 0.08);
  villagesGroup.add(ehShed);
  villagesGroup.add(buildKitchenGarden(124, 34, 8.5, 6.2, 0, mats));
  villagesGroup.add(buildRuralWell(141, 24, mats));
  villagesGroup.add(buildWoodpile(177, 19, 0.12, mats));

  // Southwest Ranch upgrades
  const swCottage = buildFrontierHouse('SW_Ranch_Cottage', { w: 8.0, d: 6.8, wallMat: mats.clapboardCedar, roofMat: mats.shingleDark, hasFence: false }, mats);
  placeGrounded(swCottage, -162, 114, 0.15);
  villagesGroup.add(swCottage);
  const swShed = buildOutbuilding('SW_Tack_Shed', 6.2, 4.8, 3.0, mats.woodAged, mats.corrugatedTin, mats);
  placeGrounded(swShed, -142, 134, Math.PI / 2);
  villagesGroup.add(swShed);
  villagesGroup.add(buildKitchenGarden(-124, 116, 7.6, 5.8, 0, mats));
  villagesGroup.add(buildRuralWell(-150, 126, mats));
  villagesGroup.add(buildWoodpile(-169, 120, 0.25, mats));

  // North Homestead upgrades
  const nhBarn = buildOutbuilding('North_Small_Barn', 8.5, 6.8, 4.2, mats.clapboardRed, mats.corrugatedRust, mats);
  placeGrounded(nhBarn, 118, -138, 0.1);
  villagesGroup.add(nhBarn);
  villagesGroup.add(buildKitchenGarden(144, -124, 7.0, 5.4, 0, mats));
  villagesGroup.add(buildRuralWell(126, -118, mats));
  villagesGroup.add(buildWoodpile(137, -132, 0.4, mats));

  // Red Creek Cattle Ranch (350, 265) → bustling ranch hamlet
  for (let i = 0; i < 3; i++) {
    const c = buildFrontierHouse(
      `Red_Creek_Cottage_${i + 1}`,
      { w: 8.2, d: 6.8, wallMat: walls[(i + 1) % walls.length], roofMat: roofs[i % roofs.length], hasFence: i === 0 },
      mats,
    );
    placeGrounded(c, 314 + i * 20, 232 + (i % 2) * 14, 0.2 - i * 0.12);
    villagesGroup.add(c);
  }
  const rcShop = buildOutbuilding('Red_Creek_Workshop', 8.4, 6.2, 3.8, mats.woodAged, mats.corrugatedRust, mats);
  placeGrounded(rcShop, 392, 248, -0.3);
  villagesGroup.add(rcShop);
  villagesGroup.add(buildRuralWell(340, 250, mats));
  villagesGroup.add(buildKitchenGarden(326, 268, 9.2, 6.4, 0.1, mats));
  villagesGroup.add(buildWoodpile(310, 244, 0.2, mats));
  addFenceSeg(villagesGroup, 305, 252, 345, 252, mats, 3);

  // High Mesa Farmstead (530, -340)
  for (let i = 0; i < 2; i++) {
    const c = buildFrontierHouse(
      `High_Mesa_Cottage_${i + 1}`,
      { w: 8.0, d: 6.8, wallMat: walls[(i + 3) % walls.length], roofMat: roofs[(i + 1) % roofs.length], hasFence: false },
      mats,
    );
    placeGrounded(c, 494 + i * 22, -366 + i * 10, 0.25);
    villagesGroup.add(c);
  }
  const hmShed = buildOutbuilding('High_Mesa_Shed', 7.4, 5.6, 3.4, mats.clapboardCedar, mats.corrugatedTin, mats);
  placeGrounded(hmShed, 520, -318, -0.2);
  villagesGroup.add(hmShed);
  villagesGroup.add(buildRuralWell(522, -346, mats));
  villagesGroup.add(buildKitchenGarden(502, -326, 8.8, 6.0, 0, mats));

  // South Valley Grain Farm (115, 555) → full rural village cluster
  const svStore = buildInfillStorefront(
    'South_Valley_Store',
    { w: 12.2, d: 9.8, stories: 1, wallMat: mats.clapboardCream, trimMat: mats.woodDark, roofMat: mats.shingleBrown, title: 'VALLEY SUPPLY', subtitle: 'SEED · FEED · DRY GOODS', awningMat: mats.canvasAwningGreen },
    mats,
  );
  placeGrounded(svStore, 74, 522, 0.15);
  villagesGroup.add(svStore);
  for (let i = 0; i < 4; i++) {
    const c = buildFrontierHouse(
      `South_Valley_Cottage_${i + 1}`,
      { w: 8.4 + (i % 2), d: 7.0, wallMat: walls[(i + 2) % walls.length], roofMat: roofs[i % roofs.length], stories: i === 2 ? 2 : 1, hasFence: true },
      mats,
    );
    placeGrounded(c, 58 + i * 24, 502 + (i % 2) * 8, 0.08 - i * 0.05);
    villagesGroup.add(c);
  }
  const svShed = buildOutbuilding('South_Valley_Machine_Shed', 11.2, 6.8, 4.0, mats.woodAged, mats.corrugatedRust, mats);
  placeGrounded(svShed, 166, 540, 0);
  villagesGroup.add(svShed);
  villagesGroup.add(buildRuralWell(102, 536, mats));
  villagesGroup.add(buildKitchenGarden(76, 544, 10.2, 6.8, 0, mats));
  villagesGroup.add(buildWoodpile(64, 514, 0.2, mats));

  // Whispering Pines Sawmill Camp (-465, -260) → populated logging village
  const cookhouse = buildInfillStorefront(
    'Sawmill_Cookhouse',
    { w: 13.0, d: 9.2, stories: 1, wallMat: mats.woodAged, trimMat: mats.woodDark, roofMat: mats.corrugatedRust, title: 'CAMP COOKHOUSE', subtitle: 'MESS HALL & BUNKHOUSE', awningMat: mats.canvasAwningCream },
    mats,
  );
  placeGrounded(cookhouse, -492, -238, 0.42);
  villagesGroup.add(cookhouse);
  for (let i = 0; i < 4; i++) {
    const c = buildFrontierHouse(
      `Sawmill_Cabin_${i + 1}`,
      { w: 7.6, d: 6.2, wallMat: mats.clapboardCedar, roofMat: mats.shingleDark, hasFence: false },
      mats,
    );
    placeGrounded(c, -498 + i * 16, -282 - (i % 2) * 14, 0.4);
    villagesGroup.add(c);
  }
  villagesGroup.add(buildRuralWell(-474, -242, mats));
  villagesGroup.add(buildWoodpile(-456, -284, 0.35, mats));

  // West River Trading Post (-572, 138) → riverside hamlet
  for (let i = 0; i < 2; i++) {
    const c = buildFrontierHouse(
      `River_Hamlet_Cabin_${i + 1}`,
      { w: 8.2, d: 6.8, wallMat: i === 0 ? mats.clapboardWhite : mats.woodAged, roofMat: mats.shingleBrown, hasFence: i === 0 },
      mats,
    );
    placeGrounded(c, -552 - i * 18, 168 + i * 10, Math.PI * 0.4);
    villagesGroup.add(c);
  }
  const rpShed = buildOutbuilding('River_Freight_Shed', 9.2, 6.2, 3.8, mats.clapboardRed, mats.corrugatedRust, mats);
  placeGrounded(rpShed, -592, 120, Math.PI * 0.35);
  villagesGroup.add(rpShed);
  villagesGroup.add(buildRuralWell(-562, 152, mats));
  villagesGroup.add(buildKitchenGarden(-544, 154, 7.6, 5.4, 0.35, mats));

  group.add(villagesGroup);

  // === D. WAGONS & PERIOD 1926 AUTOMOBILES ===
  const vehiclesGroup = new THREE.Group();
  vehiclesGroup.name = 'Frontier_Wagons_And_Vehicles';
  const wagonPlacements: Array<[number, number, number, boolean]> = [
    [-62, -4.4, 0.08, false],
    [-28, -4.2, -0.05, true],
    [16, -4.5, 0.04, false],
    [54, 4.4, Math.PI + 0.08, true],
    [-118, 4.2, Math.PI - 0.06, false],
    [118, -4.2, 0.12, false],
    [-38, -72.0, 0.08, false],
    [12, -40.5, -0.1, true],
    [144, 44, 0.35, false],
    [-136, 124, -0.25, false],
    [330, 260, 0.4, true],
    [515, -330, 0.22, false],
    [122, 526, -0.15, true],
    [-456, -246, 0.48, false],
    [-556, 134, Math.PI * 0.32, true],
  ];
  for (const [wx, wz, rot, covered] of wagonPlacements) {
    vehiclesGroup.add(buildWagon(wx, wz, rot, covered, mats));
  }
  // Two iconic 1926 dark touring automobiles outside Bank & Grand Hotel
  vehiclesGroup.add(buildVintageAutomobile(6, -5.2, 0.02, '#1f2428', mats));
  vehiclesGroup.add(buildVintageAutomobile(42, -5.2, -0.04, '#2d2320', mats));
  group.add(vehiclesGroup);

  // === E. INSTANCED TOWNSFOLK (NPCs), HORSES & LIVESTOCK ===
  const lifeGroup = new THREE.Group();
  lifeGroup.name = 'Populated_Frontier_Life';

  // NPC coordinates across Main Street, Depot, Plaza, shops, and rural villages
  const npcCoords: Array<[number, number, number]> = [
    // Main Street boardwalks & plaza
    [-134, -10.8, 0.2], [-126, -10.4, -0.6], [-112, -10.5, 0.1], [-108, -10.2, 2.2],
    [-70, -10.2, 0.4], [-58, -10.0, -0.4], [-48, -9.8, 0.0], [-44, -10.4, 2.8],
    [-22, -9.8, 0.3], [-16, -9.9, -0.5], [-13, -10.2, 1.9], [4, -10.2, 0.2],
    [10, -10.2, -0.8], [38, -9.9, 0.5], [46, -10.0, 2.6], [52, -10.3, -0.3],
    [66, -10.0, 0.4], [104, -11.0, 0.1], [114, -10.6, 2.9], [148, -10.8, 0.2],
    [-132, 10.2, Math.PI], [-110, 10.0, Math.PI - 0.5], [-68, 10.5, Math.PI + 0.3],
    [-46, 10.0, Math.PI], [-16, 16.5, 0.7], [-9, 17.5, -1.2], [-6, 19.5, 2.5],
    [14, 10.2, Math.PI], [44, 10.0, Math.PI + 0.4], [66, 10.0, Math.PI - 0.3],
    [110, 10.6, Math.PI + 0.2],
    // Railway depot & freight yard
    [-8, -42.5, 0.2], [-4, -42.8, 2.8], [4, -42.5, -0.5], [10, -42.2, 1.4],
    [-38, -74.0, 0.4], [-44, -74.2, -0.6], [-48, -41.5, 0.3], [46, -41.5, -0.2],
    // Stables & residential lanes
    [18, 38, 1.2], [22, 44, -0.8], [-58, 68, 0.5], [-46, 70, -0.3],
    [-16, 114, 0.2], [8, 114, -0.4], [32, 115, 0.6], [96, 114, 0.2],
    [102, 115, 2.6], [146, 134, Math.PI],
    // Outskirts & rural villages
    [136, 30, 0.4], [148, 36, -0.8], [160, 26, 2.1], [176, 30, 0.2],
    [-142, 122, 0.5], [-152, 130, -0.7], [130, -120, 0.3],
    [322, 240, 0.4], [338, 246, -0.5], [352, 258, 1.8], [364, 242, 0.2],
    [498, -356, 0.3], [520, -342, -0.6], [534, -330, 1.5],
    [76, 528, 0.2], [90, 514, -0.5], [104, 530, 1.4], [122, 518, 0.6], [142, 532, -0.4],
    [-486, -242, 0.3], [-472, -252, -0.8], [-460, -264, 2.1], [-442, -274, 0.5],
    [-564, 146, 0.6], [-556, 154, -0.4], [-580, 132, 1.8],
  ];

  const npcCount = npcCoords.length;
  const npcBodyGeo = makeNpcBodyGeo();
  const npcHatGeo = makeNpcHatGeo();
  const npcBodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0.0 });
  const npcHatMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.0 });
  const npcBodies = new THREE.InstancedMesh(npcBodyGeo, npcBodyMat, npcCount);
  const npcHats = new THREE.InstancedMesh(npcHatGeo, npcHatMat, npcCount);
  npcBodies.castShadow = true;
  npcHats.castShadow = true;

  const coatColors = ['#3d4b59', '#634734', '#8f7d62', '#3f4a3c', '#5b3430', '#4f463e', '#b5a284', '#2e3034'];
  const hatColors = ['#3c2e22', '#6e573e', '#231f1d', '#9b835f', '#4e3f32'];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < npcCount; i++) {
    const [nx, nz, ry] = npcCoords[i];
    const gy = getGroundHeightAt(nx, nz) + (Math.abs(nz) > 7 && Math.abs(nz) < 12 && Math.abs(nx) < 160 ? 0.22 : 0);
    const sc = 0.94 + rand() * 0.14;
    dummy.position.set(nx, gy, nz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    npcBodies.setMatrixAt(i, dummy.matrix);
    npcHats.setMatrixAt(i, dummy.matrix);
    color.set(coatColors[i % coatColors.length]);
    npcBodies.setColorAt(i, color);
    color.set(hatColors[i % hatColors.length]);
    npcHats.setColorAt(i, color);
  }
  [npcBodies, npcHats].forEach((im) => {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    lifeGroup.add(im);
  });

  // Soft contact shadow discs under every NPC, horse, and cattle
  const aoDiscGeo = new THREE.PlaneGeometry(1.0, 1.0);
  aoDiscGeo.rotateX(-Math.PI / 2);

  // Horses at hitching rails, stables courtyard, pastures & hamlets
  const horseCoords: Array<[number, number, number]> = [
    [-112, -5.8, 0.2], [-64, -5.8, -0.1], [-44, -5.8, 0.15], [-21, -5.8, -0.2],
    [36, -5.8, 0.05], [-154, 5.8, Math.PI], [-44, 5.8, Math.PI + 0.1], [14, 5.8, Math.PI - 0.1],
    [50, 5.8, Math.PI],
    // Stables courtyard
    [10, 42, 0.8], [14, 48, 2.2], [22, 36, -0.6], [26, 52, 1.6], [30, 40, -1.2],
    // Stockyards & farmsteads
    [-108, -80, 0.4], [-90, -86, 2.4], [134, 42, 0.5], [146, 52, -1.1],
    [-150, 132, 0.8], [-126, 130, 2.1], [126, -134, -0.4],
    [326, 276, 0.3], [336, 282, 1.8], [362, 274, -0.9],
    [510, -350, 0.5], [542, -326, -1.2],
    [92, 548, 0.2], [116, 544, 2.4], [136, 546, -0.6],
    [-462, -252, 0.4], [-478, -268, 2.2],
    [-554, 142, 0.8], [-568, 128, -0.5],
  ];
  const horseGeo = makeHorseGeo();
  const horseMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.78, metalness: 0.02 });
  const horseInst = new THREE.InstancedMesh(horseGeo, horseMat, horseCoords.length);
  horseInst.castShadow = true;
  horseInst.receiveShadow = true;
  const horseCoats = ['#5a3921', '#7a4a2a', '#2b2420', '#9e7c52', '#7d7770', '#4a2e1a'];

  for (let i = 0; i < horseCoords.length; i++) {
    const [hx, hz, ry] = horseCoords[i];
    const s = 0.94 + rand() * 0.14;
    dummy.position.set(hx, getGroundHeightAt(hx, hz), hz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    horseInst.setMatrixAt(i, dummy.matrix);
    color.set(horseCoats[i % horseCoats.length]);
    horseInst.setColorAt(i, color);
  }
  horseInst.instanceMatrix.needsUpdate = true;
  if (horseInst.instanceColor) horseInst.instanceColor.needsUpdate = true;
  horseInst.computeBoundingSphere();
  lifeGroup.add(horseInst);

  // Livestock (cattle) in stockyards & farm pastures
  const cattleCoords: Array<[number, number, number]> = [];
  const herdCenters: Array<[number, number, number, number]> = [
    [-106, -84, 8, 6],
    [-90, -84, 7, 5],
    [164, 62, 14, 7],
    [-136, 144, 14, 6],
    [358, 286, 18, 9],
    [548, -310, 16, 6],
    [142, 575, 22, 8],
  ];
  for (const [cx, cz, spread, count] of herdCenters) {
    for (let i = 0; i < count; i++) {
      cattleCoords.push([
        cx + (rand() - 0.5) * spread,
        cz + (rand() - 0.5) * spread * 0.72,
        rand() * Math.PI * 2,
      ]);
    }
  }
  const cattleGeo = makeCattleGeo();
  const cattleMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0.0 });
  const cattleInst = new THREE.InstancedMesh(cattleGeo, cattleMat, cattleCoords.length);
  cattleInst.castShadow = true;
  cattleInst.receiveShadow = true;
  const cattleCoats = ['#7c4a2e', '#2f2926', '#9e7c58', '#d2c8ba', '#5b3926'];

  for (let i = 0; i < cattleCoords.length; i++) {
    const [cx, cz, ry] = cattleCoords[i];
    const s = 0.9 + rand() * 0.2;
    dummy.position.set(cx, getGroundHeightAt(cx, cz), cz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    cattleInst.setMatrixAt(i, dummy.matrix);
    color.set(cattleCoats[i % cattleCoats.length]);
    cattleInst.setColorAt(i, color);
  }
  cattleInst.instanceMatrix.needsUpdate = true;
  if (cattleInst.instanceColor) cattleInst.instanceColor.needsUpdate = true;
  cattleInst.computeBoundingSphere();
  lifeGroup.add(cattleInst);

  // One instanced contact-shadow pass covering NPCs + horses + cattle
  const totalAo = npcCoords.length + horseCoords.length + cattleCoords.length;
  const aoInst = new THREE.InstancedMesh(aoDiscGeo, mats.baseAoSkirt, totalAo);
  aoInst.renderOrder = 1;
  let aoIdx = 0;
  for (const [x, z] of npcCoords) {
    const bw = Math.abs(z) > 7 && Math.abs(z) < 12 && Math.abs(x) < 160 ? 0.22 : 0;
    dummy.position.set(x, getGroundHeightAt(x, z) + bw + 0.04, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1.15, 1, 1.15);
    dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx++, dummy.matrix);
  }
  for (const [x, z, ry] of horseCoords) {
    dummy.position.set(x, getGroundHeightAt(x, z) + 0.045, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(2.4, 1, 1.25);
    dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx++, dummy.matrix);
  }
  for (const [x, z, ry] of cattleCoords) {
    dummy.position.set(x, getGroundHeightAt(x, z) + 0.045, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(2.25, 1, 1.35);
    dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx++, dummy.matrix);
  }
  aoInst.instanceMatrix.needsUpdate = true;
  aoInst.computeBoundingSphere();
  lifeGroup.add(aoInst);
  group.add(lifeGroup);

  // === F. ENVIRONMENTAL GROUND CLUTTER (FALLEN BRANCHES & TRAIL STONES) ===
  const clutterGroup = new THREE.Group();
  clutterGroup.name = 'Ground_Clutter_Logs_And_Stones';

  const logCount = 190;
  const logGeo = new THREE.CylinderGeometry(0.14, 0.22, 3.8, 7);
  logGeo.rotateZ(Math.PI / 2);
  const logInst = new THREE.InstancedMesh(logGeo, mats.barkPine, logCount);
  logInst.castShadow = true;
  logInst.receiveShadow = true;
  let placedLogs = 0;
  for (let i = 0; i < 1400 && placedLogs < logCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 165 + rand() * 880;
    const lx = Math.cos(ang) * rad;
    const lz = Math.sin(ang) * rad;
    if (isOnRoad(lx, lz, 4) || isNearRailway(lx, lz, 9)) continue;
    const gy = getGroundHeightAt(lx, lz);
    if (gy < -0.5 || gy > 180) continue;
    const s = 0.72 + rand() * 0.9;
    dummy.position.set(lx, gy + 0.1 * s, lz);
    dummy.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    logInst.setMatrixAt(placedLogs++, dummy.matrix);
  }
  logInst.count = placedLogs;
  logInst.instanceMatrix.needsUpdate = true;
  logInst.computeBoundingSphere();
  clutterGroup.add(logInst);

  // Scattered small road-shoulder & field cobble stones
  const stoneCount = 460;
  const stoneGeo = new THREE.IcosahedronGeometry(0.32, 1);
  const stoneInst = new THREE.InstancedMesh(stoneGeo, mats.rockGranite, stoneCount);
  stoneInst.receiveShadow = true;
  let placedStones = 0;
  for (let i = 0; i < 1800 && placedStones < stoneCount; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 60 + Math.pow(rand(), 0.75) * 650;
    const sx = Math.cos(ang) * rad;
    const sz = Math.sin(ang) * rad;
    if (isNearRailway(sx, sz, 6)) continue;
    if (Math.abs(sx - getRiverCenterX(sz)) < 40) continue;
    const gy = getGroundHeightAt(sx, sz);
    if (gy < -1.0 || gy > 90) continue;
    const s = 0.5 + rand() * 1.45;
    dummy.position.set(sx, gy + 0.08 * s, sz);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    dummy.scale.set(s * 1.25, s * 0.55, s * 1.0);
    dummy.updateMatrix();
    stoneInst.setMatrixAt(placedStones++, dummy.matrix);
  }
  stoneInst.count = placedStones;
  stoneInst.instanceMatrix.needsUpdate = true;
  stoneInst.computeBoundingSphere();
  clutterGroup.add(stoneInst);

  group.add(clutterGroup);
  detailGroups.push(clutterGroup);

  // Subtle living idle sway animation for horses & townsfolk hats (near-zero CPU cost)
  const updateLife = (elapsedSeconds: number) => {
    npcHats.position.y = Math.sin(elapsedSeconds * 1.6) * 0.012;
    horseInst.position.y = Math.sin(elapsedSeconds * 1.2 + 0.7) * 0.008;
  };

  return { group, detailGroups, updateLife };
}
