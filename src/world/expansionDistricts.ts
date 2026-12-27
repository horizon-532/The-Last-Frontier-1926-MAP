import * as THREE from 'three';
import { WORLD_CONFIG, createSeededRandom, getCreekCenterX, getRiverCenterX } from './worldConfig';
import { getGroundHeightAt } from './terrain';
import { buildFrontierHouse } from './architecture';
import type { MaterialLibrary } from './materials';
import type { AnimatedWindmill } from './outskirts';

/**
 * Major Blackwater County expansion districts (1926):
 * Adds west/east commercial & civic blocks (Courthouse, Opera House, School,
 * Library, Grain Elevator, Lumber Yard, Stockyards), expanded residential
 * streets, Pioneer Cemetery, long river highway bridge, railway trestles &
 * granite tunnel portals, plus 6 distant county ranches, sawmill & lookout.
 * Preserves ALL original Phase 03 landmark coordinates untouched.
 */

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

function addBaseAoSkirt(
  parent: THREE.Object3D,
  w: number,
  d: number,
  mat: THREE.Material,
): void {
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.4, d + 2.4), mat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = 0.05;
  skirt.renderOrder = 1;
  parent.add(skirt);
}

function addWindow(
  parent: THREE.Object3D,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mats: MaterialLibrary,
  lit = false,
): void {
  addBox(parent, w, h, 0.06, x, y, z, lit ? mats.windowAmber : mats.windowGlass, false, false);
  addBox(parent, w + 0.16, 0.09, 0.12, x, y + h * 0.5 + 0.04, z + 0.03, mats.woodDark, false, false);
  addBox(parent, w + 0.18, 0.12, 0.16, x, y - h * 0.5 - 0.05, z + 0.05, mats.woodDark, false, false);
  addBox(parent, 0.05, h, 0.09, x, y, z + 0.04, mats.woodDark, false, false);
}

function placeGrounded(obj: THREE.Object3D, x: number, z: number, rotY = 0): void {
  obj.position.set(x, getGroundHeightAt(x, z), z);
  obj.rotation.y = rotY;
}

function addFence(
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
  const spans = Math.max(1, Math.round(len / 3.8));
  const g = new THREE.Group();
  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;
  g.position.set(cx, getGroundHeightAt(cx, cz), cz);
  g.rotation.y = angle;
  for (let i = 0; i <= spans; i++) {
    addBox(g, 0.17, 1.38, 0.17, 0, 0.69, -len * 0.5 + (i / spans) * len, mats.woodAged, true, false);
  }
  for (let r = 0; r < rails; r++) {
    addBox(g, 0.09, 0.1, len, 0, 0.36 + r * 0.38, 0, mats.woodRaw, true, false);
  }
  parent.add(g);
}

/** Stately 1920s Neo-Classical Blackwater County Courthouse with clock tower & dome. */
function buildCountyCourthouse(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Blackwater_County_Courthouse';
  const w = 26;
  const d = 18;
  const h = 11.2;

  addBaseAoSkirt(g, w + 3, d + 4, mats.baseAoSkirt);
  // Broad dressed-limestone podium steps
  addBox(g, w + 2.8, 0.65, d + 2.8, 0, 0.325, 0, mats.sandstone);
  addBox(g, 13, 0.55, 3.6, 0, 0.275, d * 0.5 + 2.8, mats.sandstone);
  addBox(g, 12, 0.45, 2.2, 0, 0.72, d * 0.5 + 2.1, mats.sandstone);

  // Brick main body with sandstone belt courses
  addBox(g, w, h, d, 0, 0.65 + h * 0.5, 0, mats.brickTan);
  addBox(g, w + 0.5, 0.45, d + 0.5, 0, 4.9, 0, mats.sandstone);
  addBox(g, w + 0.9, 0.75, d + 0.9, 0, 0.65 + h + 0.25, 0, mats.sandstone);
  addBox(g, w + 0.3, 1.3, d + 0.3, 0, 0.65 + h + 1.25, 0, mats.brickTan);
  addBox(g, w - 0.6, 0.4, d - 0.6, 0, 0.65 + h + 1.9, 0, mats.shingleSlate);

  // Portico pediment & 4 classical Ionic limestone columns
  for (const px of [-4.6, -1.6, 1.6, 4.6]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 8.6, 12), mats.sandstone);
    col.position.set(px, 5.1, d * 0.5 + 1.8);
    col.castShadow = true;
    g.add(col);
    addBox(g, 1.15, 0.42, 1.15, px, 1.0, d * 0.5 + 1.8, mats.sandstone);
    addBox(g, 1.2, 0.42, 1.2, px, 9.5, d * 0.5 + 1.8, mats.sandstone);
  }
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-6.2, 0);
  pedShape.lineTo(0, 2.75);
  pedShape.lineTo(6.2, 0);
  pedShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 3.1, bevelEnabled: false });
  pedGeo.translate(0, 9.75, d * 0.5 - 0.35);
  const ped = new THREE.Mesh(pedGeo, mats.sandstone);
  ped.castShadow = true;
  g.add(ped);

  // Clock Tower & Brass-Tipped Cupola Dome
  addBox(g, 6.2, 5.2, 6.2, 0, 15.2, 0, mats.sandstone);
  addBox(g, 6.7, 0.45, 6.7, 0, 17.9, 0, mats.woodDark);
  addBox(g, 4.8, 4.2, 4.8, 0, 20.1, 0, mats.clapboardWhite);
  for (let i = 0; i < 4; i++) {
    const cg = new THREE.Group();
    cg.position.set(0, 20.2, 0);
    cg.rotation.y = (i * Math.PI) / 2;
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.16, 16), mats.crossbuckWhite);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, 0, 2.45);
    cg.add(dial);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.09, 8, 18), mats.brass);
    rim.position.set(0, 0, 2.52);
    cg.add(rim);
    g.add(cg);
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.corrugatedTin);
  dome.position.y = 22.2;
  dome.castShadow = true;
  g.add(dome);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 3.6, 8), mats.brass);
  spire.position.y = 26.2;
  g.add(spire);

  // Windows across both facades
  for (const wx of [-9.4, -5.8, 5.8, 9.4]) {
    addWindow(g, 1.65, 2.4, wx, 2.9, d * 0.5 + 0.04, mats, true);
    addWindow(g, 1.65, 2.5, wx, 7.6, d * 0.5 + 0.04, mats, false);
    addWindow(g, 1.65, 2.4, wx, 2.9, -d * 0.5 - 0.04, mats, false);
    addWindow(g, 1.65, 2.5, wx, 7.6, -d * 0.5 - 0.04, mats, false);
  }
  const sign = mats.createSignMaterial('COUNTY COURTHOUSE', 'BLACKWATER COUNTY · EST. 1904', '#26201a', '#f2e4c2', '#c49b4f');
  addBox(g, 9.2, 1.2, 0.16, 0, 6.2, d * 0.5 + 0.15, sign, true, false);

  return g;
}

/** Ornate 1920s Western commercial storefront / Opera House / Mercantile. */
function buildCommercialBuilding(
  name: string,
  w: number,
  d: number,
  stories: 1 | 2,
  wallMat: THREE.Material,
  trimMat: THREE.Material,
  roofMat: THREE.Material,
  title: string,
  subtitle: string,
  mats: MaterialLibrary,
  awningMat?: THREE.Material,
  signBg = '#281f17',
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const h = stories === 2 ? 7.8 : 4.2;
  addBaseAoSkirt(g, w, d, mats.baseAoSkirt);
  addBox(g, w + 0.2, 0.36, d + 0.2, 0, 0.18, 0, mats.stoneFoundation);
  addBox(g, w, h, d, 0, 0.36 + h * 0.5, 0, wallMat);
  addBox(g, w + 0.5, 1.4, 0.42, 0, 0.36 + h + 0.55, d * 0.5 - 0.1, wallMat);
  addBox(g, w + 0.85, 0.32, 0.65, 0, 0.36 + h + 1.28, d * 0.5 + 0.04, trimMat);
  addBox(g, w + 0.4, 0.2, d + 0.4, 0, 0.36 + h + 0.12, 0, roofMat);

  const sign = mats.createSignMaterial(title, subtitle, signBg);
  addBox(g, Math.min(w * 0.86, 9.6), 1.28, 0.14, 0, 0.36 + h + 0.52, d * 0.5 + 0.18, sign, true, false);

  addBox(g, 2.0, 2.6, 0.1, 0, 1.66, d * 0.5 + 0.03, mats.woodDark);
  addWindow(g, 2.3, 2.0, -w * 0.29, 1.95, d * 0.5 + 0.04, mats, true);
  addWindow(g, 2.3, 2.0, w * 0.29, 1.95, d * 0.5 + 0.04, mats, true);
  if (stories === 2) {
    for (const wx of [-w * 0.32, 0, w * 0.32]) {
      addWindow(g, 1.35, 1.95, wx, 5.75, d * 0.5 + 0.04, mats, wx === 0);
    }
  }
  if (awningMat) {
    const aw = addBox(g, w - 0.8, 0.08, 2.4, 0, 3.55, d * 0.5 + 1.15, awningMat);
    aw.rotation.x = 0.32;
  }
  return g;
}

/** Prairie Grain Elevator alongside the east railway siding. */
function buildGrainElevator(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Blackwater_Grain_Elevator';
  addBaseAoSkirt(g, 18, 12, mats.baseAoSkirt);
  addBox(g, 16, 1.0, 10, 0, 0.5, 0, mats.stoneFoundation);
  // Twin tall cribbed grain storage bins
  addBox(g, 10.5, 22.0, 9.2, -2.0, 12.0, 0, mats.corrugatedTin);
  // Elevated headhouse cupola
  addBox(g, 5.6, 5.4, 5.2, -2.0, 25.7, 0, mats.clapboardCream);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 5.8), mats.corrugatedRust);
  cap.position.set(-2.0, 28.5, 0);
  g.add(cap);
  // Twin steel annex silos
  for (const sx of [5.8, 11.4]) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 17.5, 18), mats.siloMetal);
    cyl.position.set(sx, 9.25, 0);
    cyl.castShadow = true;
    g.add(cyl);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.9, 2.0, 18), mats.siloMetal);
    cone.position.set(sx, 19.0, 0);
    g.add(cone);
  }
  const sign = mats.createSignMaterial('BLACKWATER GRAIN CO.', 'ELEVATOR & FEED MILL', '#23282e', '#f2e8d4', '#c49b4f');
  addBox(g, 9.2, 1.5, 0.16, -2.0, 18.8, 4.7, sign, true, false);
  return g;
}

/** Open-sided sawmill / lumber yard shed with stacked pine boards. */
function buildSawmillShed(name: string, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  addBaseAoSkirt(g, 20, 14, mats.baseAoSkirt);
  addBox(g, 18, 0.45, 11, 0, 0.225, 0, mats.woodBoardwalk);
  for (const px of [-8, -2.7, 2.7, 8]) {
    addBox(g, 0.3, 5.2, 0.3, px, 3.0, -4.8, mats.woodDark);
    addBox(g, 0.3, 5.2, 0.3, px, 3.0, 4.8, mats.woodDark);
  }
  const rL = addBox(g, 19.6, 0.22, 7.2, 0, 6.2, -2.8, mats.corrugatedRust);
  rL.rotation.x = -0.26;
  const rR = addBox(g, 19.6, 0.22, 7.2, 0, 6.2, 2.8, mats.corrugatedRust);
  rR.rotation.x = 0.26;

  // Stacked sawn lumber piles
  for (let i = 0; i < 4; i++) {
    addBox(g, 3.2, 1.65, 1.8, -5.8 + i * 3.8, 1.25, -1.6, mats.woodRaw);
  }
  // Log deck next to mill
  const logGeo = new THREE.CylinderGeometry(0.36, 0.42, 8.2, 9);
  logGeo.rotateZ(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4 - row; col++) {
      const log = new THREE.Mesh(logGeo, mats.barkPine);
      log.position.set(13.5, 0.42 + row * 0.68, -2.0 + col * 0.85 + row * 0.42);
      log.castShadow = true;
      g.add(log);
    }
  }
  return g;
}

/** One-room 1912 frontier schoolhouse with bell cupola. */
function buildSchoolhouse(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Blackwater_Schoolhouse';
  addBaseAoSkirt(g, 14, 18, mats.baseAoSkirt);
  addBox(g, 10.6, 0.45, 14.5, 0, 0.225, 0, mats.stoneFoundation);
  addBox(g, 10.2, 4.8, 14.0, 0, 2.85, 0, mats.clapboardWhite);
  const rShape = new THREE.Shape();
  rShape.moveTo(-5.6, 0);
  rShape.lineTo(0, 3.2);
  rShape.lineTo(5.6, 0);
  rShape.closePath();
  const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: 15.0, bevelEnabled: false });
  rGeo.translate(0, 5.25, -7.5);
  const roof = new THREE.Mesh(rGeo, mats.shingleDark);
  roof.castShadow = true;
  g.add(roof);
  // Bell cupola
  addBox(g, 1.9, 1.8, 1.9, 0, 8.8, 4.2, mats.clapboardWhite);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.6, 4), mats.shingleSlate);
  spire.rotation.y = Math.PI / 4;
  spire.position.set(0, 10.5, 4.2);
  g.add(spire);
  addBox(g, 1.8, 2.6, 0.14, 0, 1.75, 7.05, mats.woodDark);
  for (const sx of [-1, 1]) {
    for (const sz of [-4.2, 0, 4.2]) {
      addBox(g, 0.12, 2.2, 1.5, sx * 5.14, 2.9, sz, mats.windowGlass, false, false);
    }
  }
  const sign = mats.createSignMaterial('PUBLIC SCHOOL', 'BLACKWATER · BUILT 1912', '#26201a', '#f2e8d4', '#b89658');
  addBox(g, 6.2, 1.0, 0.14, 0, 4.45, 7.12, sign, true, false);
  return g;
}

/** Stone-walled historic pioneer cemetery on a quiet western knoll. */
function buildPioneerCemetery(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Pioneer_Cemetery';
  const cx = -152;
  const cz = 58;
  g.position.set(cx, getGroundHeightAt(cx, cz), cz);

  // Low fieldstone perimeter wall
  addBox(g, 24, 0.95, 0.65, 0, 0.48, -11, mats.stoneFoundation);
  addBox(g, 24, 0.95, 0.65, 0, 0.48, 11, mats.stoneFoundation);
  addBox(g, 0.65, 0.95, 22, -12, 0.48, 0, mats.stoneFoundation);
  addBox(g, 0.65, 0.95, 9, 12, 0.48, -6.5, mats.stoneFoundation);
  addBox(g, 0.65, 0.95, 9, 12, 0.48, 6.5, mats.stoneFoundation);

  // Weathered headstones in quiet neat rows
  const rand = createSeededRandom(9201);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      if (rand() > 0.78) continue;
      const hx = -8 + col * 4.0 + (rand() - 0.5) * 0.4;
      const hz = -7 + row * 4.6 + (rand() - 0.5) * 0.4;
      const hh = 0.75 + rand() * 0.55;
      const hs = addBox(g, 0.58, hh, 0.18, hx, hh * 0.5, hz, mats.headstone);
      hs.rotation.z = (rand() - 0.5) * 0.09;
      hs.rotation.y = (rand() - 0.5) * 0.12;
    }
  }
  return g;
}

/** Long timber trestle bridge carrying a road or railway over a river/creek ravine. */
function buildTimberTrestleBridge(
  name: string,
  x: number,
  z: number,
  length: number,
  width: number,
  deckY: number,
  rotY: number,
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, deckY, z);
  g.rotation.y = rotY;

  addBox(g, length, 0.42, width, 0, 0, 0, mats.woodBoardwalk);
  // Twin deck trusses / guard rails
  for (const sz of [-width * 0.46, width * 0.46]) {
    addBox(g, length, 0.25, 0.25, 0, 1.25, sz, mats.woodDark);
    addBox(g, length, 0.2, 0.2, 0, 0.65, sz, mats.woodRaw);
  }
  // Timber bent piers plunging deeply below water level
  const bays = Math.max(4, Math.floor(length / 9.5));
  for (let i = 0; i <= bays; i++) {
    const px = -length * 0.5 + (i / bays) * length;
    addBox(g, 0.42, 11.5, 0.42, px, -5.6, -width * 0.36, mats.woodDark);
    addBox(g, 0.42, 11.5, 0.42, px, -5.6, width * 0.36, mats.woodDark);
    addBox(g, 0.32, 0.38, width * 0.9, px, -0.35, 0, mats.woodDark);
    addBox(g, 0.24, 0.24, width * 0.85, px, -3.2, 0, mats.woodRaw);
    // Guardrail upright post
    addBox(g, 0.22, 1.38, 0.22, px, 0.72, -width * 0.46, mats.woodDark);
    addBox(g, 0.22, 1.38, 0.22, px, 0.72, width * 0.46, mats.woodDark);
  }
  return g;
}

/** Granite canyon railroad tunnel portal at the distant East and West ends of the line. */
function buildRailTunnelPortal(x: number, z: number, facingEast: boolean, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = facingEast ? 'Rail_Tunnel_West' : 'Rail_Tunnel_East';
  g.position.set(x, getGroundHeightAt(x, z), z);
  g.rotation.y = facingEast ? Math.PI / 2 : -Math.PI / 2;

  addBox(g, 14.5, 11.5, 5.2, 0, 5.75, -1.6, mats.graniteTunnel);
  addBox(g, 16.0, 1.2, 6.0, 0, 11.8, -1.6, mats.sandstone);
  // Dark recessed tunnel mouth
  addBox(g, 5.8, 6.6, 1.4, 0, 3.3, 0.55, mats.windowDark, false, false);
  // Wing buttresses
  addBox(g, 3.2, 8.2, 3.2, -6.2, 4.1, 0.9, mats.graniteTunnel);
  addBox(g, 3.2, 8.2, 3.2, 6.2, 4.1, 0.9, mats.graniteTunnel);
  return g;
}

/** Simple distant timber windmill without duplicating full barn boilerplate. */
function buildSmallWindmill(
  x: number,
  z: number,
  mats: MaterialLibrary,
  animated: AnimatedWindmill[],
  speed: number,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, getGroundHeightAt(x, z), z);
  const h = 12.2;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = addBox(g, 0.17, h, 0.17, sx * 1.1, h * 0.5, sz * 1.1, mats.woodDark);
    leg.rotation.z = sx * 0.1;
    leg.rotation.x = -sz * 0.1;
  }
  addBox(g, 0.09, 0.95, 2.3, 0, h + 0.5, -1.7, mats.corrugatedTin);
  const blades = new THREE.Group();
  blades.position.set(0, h + 0.5, 0.72);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.0, 0.05), mats.corrugatedTin);
    b.position.set(Math.sin(a) * 1.2, Math.cos(a) * 1.2, 0);
    b.rotation.z = -a;
    blades.add(b);
  }
  g.add(blades);
  animated.push({ blades, speed });
  return g;
}

/** Fire-watch timber lookout tower perched on North Ridge overlooking the whole county. */
function buildLookoutTower(x: number, z: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'North_Ridge_Lookout_Tower';
  g.position.set(x, getGroundHeightAt(x, z), z);
  const h = 14.5;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    addBox(g, 0.36, h, 0.36, sx * 2.1, h * 0.5, sz * 2.1, mats.woodDark);
  }
  // Observation cab
  addBox(g, 5.4, 0.35, 5.4, 0, h, 0, mats.woodBoardwalk);
  addBox(g, 4.2, 3.0, 4.2, 0, h + 1.65, 0, mats.clapboardWhite);
  addBox(g, 4.35, 1.35, 4.35, 0, h + 2.05, 0, mats.windowGlass, false, false);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.85, 2.1, 4), mats.shingleSlate);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = h + 4.15;
  roof.castShadow = true;
  g.add(roof);
  return g;
}

/** Helper to place an expansive distant ranch/farmstead with barns, fields & fencing. */
function buildFarmComplex(
  name: string,
  cx: number,
  cz: number,
  mats: MaterialLibrary,
  animated: AnimatedWindmill[],
  scaleFields = 1.0,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;

  const house = buildFrontierHouse(
    `${name}_House`,
    { w: 10.6, d: 8.8, wallMat: mats.clapboardCream, roofMat: mats.shingleDark, stories: 2, hasFence: true },
    mats,
  );
  placeGrounded(house, cx - 22, cz - 14, 0.25);
  g.add(house);

  // Red barn
  const barn = new THREE.Group();
  barn.position.set(cx + 18, getGroundHeightAt(cx + 18, cz - 4), cz - 4);
  barn.rotation.y = -Math.PI / 2;
  addBaseAoSkirt(barn, 14, 20, mats.baseAoSkirt);
  addBox(barn, 13.5, 5.6, 19.0, 0, 2.8, 0, mats.clapboardRed);
  const bs = new THREE.Shape();
  bs.moveTo(-7.2, 0);
  bs.lineTo(-4.2, 2.8);
  bs.lineTo(0, 4.3);
  bs.lineTo(4.2, 2.8);
  bs.lineTo(7.2, 0);
  bs.closePath();
  const brGeo = new THREE.ExtrudeGeometry(bs, { depth: 20.0, bevelEnabled: false });
  brGeo.translate(0, 5.6, -10.0);
  const br = new THREE.Mesh(brGeo, mats.corrugatedTin);
  br.castShadow = true;
  barn.add(br);
  addBox(barn, 4.2, 3.6, 0.16, 0, 1.8, 9.55, mats.windowDark, false, false);
  g.add(barn);

  // Twin galvanized silos
  for (const ox of [31, 37.5]) {
    const sy = getGroundHeightAt(cx + ox, cz - 4);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 12.0, 16), mats.siloMetal);
    cyl.position.set(cx + ox, sy + 6.0, cz - 4);
    cyl.castShadow = true;
    g.add(cyl);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.72, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.siloMetal);
    dome.position.set(cx + ox, sy + 12.0, cz - 4);
    g.add(dome);
  }

  g.add(buildSmallWindmill(cx - 2, cz + 14, mats, animated, 0.45 + Math.random() * 0.25));

  // Large patchwork grain & plowed acreage conforming around flat settlement pads
  const fw = 68 * scaleFields;
  const fd = 48 * scaleFields;
  const wheat = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), mats.wheatField);
  wheat.rotation.x = -Math.PI / 2;
  wheat.position.set(cx + 12, getGroundHeightAt(cx + 12, cz + 44 * scaleFields) + 0.12, cz + 44 * scaleFields);
  wheat.receiveShadow = true;
  g.add(wheat);

  const barley = new THREE.Mesh(new THREE.PlaneGeometry(fw * 0.8, fd * 0.9), mats.barleyField);
  barley.rotation.x = -Math.PI / 2;
  barley.position.set(cx - 38 * scaleFields, getGroundHeightAt(cx - 38 * scaleFields, cz + 42 * scaleFields) + 0.12, cz + 42 * scaleFields);
  barley.receiveShadow = true;
  g.add(barley);

  const plowed = new THREE.Mesh(new THREE.PlaneGeometry(fw * 0.72, fd * 0.75), mats.plowedSoil);
  plowed.rotation.x = -Math.PI / 2;
  plowed.position.set(cx + 58 * scaleFields, getGroundHeightAt(cx + 58 * scaleFields, cz + 22 * scaleFields) + 0.12, cz + 22 * scaleFields);
  plowed.receiveShadow = true;
  g.add(plowed);

  // Post-and-rail pasture lines
  addFence(g, cx - 50, cz - 30, cx + 52, cz - 30, mats);
  addFence(g, cx - 50, cz + 22, cx + 52, cz + 22, mats);

  return g;
}

export function buildExpansionDistricts(mats: MaterialLibrary): {
  group: THREE.Group;
  windmills: AnimatedWindmill[];
} {
  const group = new THREE.Group();
  group.name = 'Blackwater_County_Expansion';
  const windmills: AnimatedWindmill[] = [];

  // === 1. WEST MAIN STREET COMMERCIAL EXTENSION (x = -165 to -96) ===
  const westBoardwalk = addBox(group, 66, WORLD_CONFIG.boardwalkHeight, WORLD_CONFIG.boardwalkWidth, -129, 0.11, -8.8, mats.woodBoardwalk);
  westBoardwalk.name = 'West_Boardwalk_N';
  addBox(group, 66, WORLD_CONFIG.boardwalkHeight, WORLD_CONFIG.boardwalkWidth, -129, 0.11, 8.8, mats.woodBoardwalk);

  const operaHouse = buildCommercialBuilding(
    'Frontier_Opera_House', 17.5, 14.5, 2, mats.brickRed, mats.sandstone, mats.shingleSlate,
    'OPERA HOUSE', 'THEATRE · MUSIC · LECTURES', mats, mats.canvasAwningRed, '#361918',
  );
  placeGrounded(operaHouse, -112, -18.8, 0);
  group.add(operaHouse);

  const hardware = buildCommercialBuilding(
    'Blackwater_Hardware', 13.5, 12.0, 2, mats.clapboardCream, mats.woodDark, mats.shingleDark,
    'HARDWARE & IMPLEMENTS', 'TOOLS · STOVES · WIRE', mats, mats.canvasAwningGreen, '#212b23',
  );
  placeGrounded(hardware, -156, -17.8, 0);
  group.add(hardware);

  const clinic = buildCommercialBuilding(
    'Medical_Clinic', 12.5, 11.2, 1, mats.clapboardWhite, mats.woodDark, mats.shingleSlate,
    'DR. WHITFIELD', 'PHYSICIAN & SURGEON', mats, mats.canvasAwningCream, '#242b33',
  );
  placeGrounded(clinic, -110, 17.5, Math.PI);
  group.add(clinic);

  const saddlery = buildCommercialBuilding(
    'Saddlery_And_Leather', 13.0, 11.5, 1, mats.clapboardCedar, mats.woodDark, mats.shingleBrown,
    'SADDLERY & HARNESS', 'BOOTS · LEATHER · REPAIR', mats, mats.canvasAwningRed, '#302014',
  );
  placeGrounded(saddlery, -154, 17.5, Math.PI);
  group.add(saddlery);

  // === 2. EAST CIVIC QUARTER & INDUSTRIAL RAIL YARD ===
  const courthouse = buildCountyCourthouse(mats);
  placeGrounded(courthouse, 112, -20, 0);
  group.add(courthouse);

  const school = buildSchoolhouse(mats);
  placeGrounded(school, 148, 124, Math.PI);
  group.add(school);

  const library = buildCommercialBuilding(
    'County_Library', 14.2, 12.0, 1, mats.brickTan, mats.sandstone, mats.shingleSlate,
    'CARNEGIE LIBRARY', 'BLACKWATER COUNTY · 1918', mats, undefined, '#26201a',
  );
  placeGrounded(library, 110, 18.5, Math.PI);
  group.add(library);

  const sawmillTown = buildSawmillShed('Town_Lumber_Mill', mats);
  placeGrounded(sawmillTown, 136, -50, 0);
  group.add(sawmillTown);

  const elevator = buildGrainElevator(mats);
  placeGrounded(elevator, 172, -79.5, 0);
  group.add(elevator);

  // === 3. NORTH RAILSIDE STOCKYARDS (empty timber pens + loading chute) ===
  const stockX = -98;
  const stockZ = -84;
  addFence(group, stockX - 18, stockZ - 10, stockX + 18, stockZ - 10, mats, 4);
  addFence(group, stockX - 18, stockZ + 10, stockX + 18, stockZ + 10, mats, 4);
  addFence(group, stockX - 18, stockZ - 10, stockX - 18, stockZ + 10, mats, 4);
  addFence(group, stockX, stockZ - 10, stockX, stockZ + 10, mats, 4);
  addFence(group, stockX + 18, stockZ - 10, stockX + 18, stockZ + 10, mats, 4);

  // Additional static oil/water tank car on far west siding
  const tankCar = new THREE.Group();
  tankCar.name = 'Static_Rail_Tank_Car';
  tankCar.position.set(-72, getGroundHeightAt(-72, WORLD_CONFIG.sidingZ) + 0.05, WORLD_CONFIG.sidingZ);
  addBox(tankCar, 11.4, 0.3, 2.8, 0, 1.0, 0, mats.ironBlack);
  const tankCyl = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 10.6, 16), mats.tankCarBlack);
  tankCyl.rotation.z = Math.PI / 2;
  tankCyl.position.y = 2.45;
  tankCyl.castShadow = true;
  tankCar.add(tankCyl);
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.65, 12), mats.tankCarBlack);
  dome.position.y = 3.92;
  tankCar.add(dome);
  group.add(tankCar);

  // === 4. EXPANDED RESIDENTIAL NEIGHBORHOODS (Oakwood Heights & East Terrace) ===
  const wallChoices = [
    mats.clapboardWhite, mats.clapboardCream, mats.clapboardSage,
    mats.clapboardBlue, mats.clapboardOchre, mats.clapboardCedar,
  ];
  const roofChoices = [mats.shingleDark, mats.shingleBrown, mats.shingleSlate];
  const rand = createSeededRandom(WORLD_CONFIG.seed + 420);

  const extraLots: Array<[number, number, number, 1 | 2]> = [
    // Oakwood Heights (south side of Grand South Blvd, z = 136..152)
    [-68, 138, 0, 1], [-48, 138, 0, 2], [-16, 138, 0, 1], [6, 138, 0, 2],
    [32, 138, 0, 1], [56, 138, 0, 1], [98, 138, 0, 2], [116, 138, 0, 1],
    // Oakwood South Lane facing north (z = 176)
    [-64, 176, Math.PI, 1], [-42, 176, Math.PI, 2], [-14, 176, Math.PI, 1],
    [14, 176, Math.PI, 1], [44, 176, Math.PI, 2], [72, 176, Math.PI, 1],
    [102, 176, Math.PI, 2], [136, 176, Math.PI, 1],
    // East Terrace Ave cottages
    [102, 92, -Math.PI / 2, 1], [102, 110, -Math.PI / 2, 2],
    [146, 92, Math.PI / 2, 1], [146, 108, Math.PI / 2, 1],
    // West Pine Lane cottages
    [-122, 90, Math.PI, 1], [-152, 90, Math.PI, 2],
  ];

  extraLots.forEach(([x, z, rot, stories], idx) => {
    const house = buildFrontierHouse(
      `Expanded_House_${idx + 1}`,
      {
        w: 8.6 + rand() * 2.2,
        d: 7.4 + rand() * 1.4,
        wallMat: wallChoices[idx % wallChoices.length],
        roofMat: roofChoices[idx % roofChoices.length],
        stories,
        hasFence: idx % 3 !== 0,
        shedSide: idx % 2 === 0 ? 1 : -1,
      },
      mats,
    );
    placeGrounded(house, x, z, rot);
    group.add(house);
  });

  group.add(buildPioneerCemetery(mats));

  // === 5. LONG TIMBER BRIDGES & CANYON RAILWAY TUNNEL PORTALS ===
  const riverRailX = getRiverCenterX(WORLD_CONFIG.railZ);
  group.add(buildTimberTrestleBridge('Railway_River_Trestle', riverRailX, WORLD_CONFIG.railZ, 128, 6.2, 0.25, 0, mats));

  const creekRailX = getCreekCenterX(WORLD_CONFIG.railZ);
  group.add(buildTimberTrestleBridge('Railway_Creek_Trestle', creekRailX, WORLD_CONFIG.railZ, 38, 6.0, 0.25, 0, mats));

  // Long western highway bridge across Blackwater River leading to Trading Post
  const riverHwyZ = 88;
  const riverHwyX = getRiverCenterX(riverHwyZ);
  group.add(buildTimberTrestleBridge('Blackwater_River_Highway_Bridge', riverHwyX, riverHwyZ, 126, 7.6, 0.85, -0.34, mats));

  // Granite tunnel portals framing the 3.6 km railway canyon ends
  group.add(buildRailTunnelPortal(-WORLD_CONFIG.railLength * 0.5 + 12, WORLD_CONFIG.railZ, true, mats));
  group.add(buildRailTunnelPortal(WORLD_CONFIG.railLength * 0.5 - 12, WORLD_CONFIG.railZ, false, mats));

  // === 6. SIX DISTANT COUNTY SETTLEMENTS & LANDMARKS (72 km² EXPANSION) ===
  group.add(buildFarmComplex('Red_Creek_Cattle_Ranch', 350, 265, mats, windmills, 1.25));
  group.add(buildFarmComplex('High_Mesa_Farmstead', 530, -340, mats, windmills, 1.15));
  group.add(buildFarmComplex('South_Valley_Grain_Farm', 115, 555, mats, windmills, 1.9));

  // Whispering Pines Sawmill & Logging Camp (NW foothills)
  const loggingCamp = new THREE.Group();
  loggingCamp.name = 'Whispering_Pines_Sawmill';
  const mainMill = buildSawmillShed('Logging_Camp_Mill', mats);
  placeGrounded(mainMill, -465, -260, 0.42);
  loggingCamp.add(mainMill);
  for (let i = 0; i < 3; i++) {
    const cabin = buildFrontierHouse(
      `Logger_Cabin_${i + 1}`,
      { w: 7.8, d: 6.4, wallMat: mats.clapboardCedar, roofMat: mats.shingleDark, hasFence: false },
      mats,
    );
    placeGrounded(cabin, -432 - i * 16, -295 + i * 8, 0.35);
    loggingCamp.add(cabin);
  }
  group.add(loggingCamp);

  // West River Crossing Trading Post
  const tradingPost = buildCommercialBuilding(
    'West_River_Trading_Post', 14.5, 11.5, 1, mats.woodAged, mats.woodDark, mats.corrugatedRust,
    'RIVER TRADING POST', 'SUPPLIES · FERRY · FEED', mats, mats.canvasAwningCream, '#2b2117',
  );
  placeGrounded(tradingPost, -572, 138, Math.PI * 0.35);
  group.add(tradingPost);

  // North Ridge Fire-Watch Lookout Tower overlooking the entire county
  group.add(buildLookoutTower(-255, -515, mats));

  return { group, windmills };
}
