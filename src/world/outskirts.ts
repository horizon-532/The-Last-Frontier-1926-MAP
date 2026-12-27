import * as THREE from 'three';
import { getGroundHeightAt } from './terrain';
import { getCreekCenterX } from './worldConfig';
import { buildFrontierHouse } from './architecture';
import type { MaterialLibrary } from './materials';

/**
 * Stables, open courtyards (strictly empty of horses/animals), homestead farms,
 * wheat & plowed fields, galvanized silos, windmills, split-rail fencing, and
 * the timber creek trestle bridge on the southern ranch road.
 */

export interface AnimatedWindmill {
  blades: THREE.Group;
  speed: number;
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

/** Builds a wooden post-and-rail fence segment connecting (x1,z1) to (x2,z2). */
function addFenceLine(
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
  const spans = Math.max(1, Math.round(len / 3.4));
  const fg = new THREE.Group();
  const cx = (x1 + x2) * 0.5;
  const cz = (z1 + z2) * 0.5;
  fg.position.set(cx, getGroundHeightAt(cx, cz), cz);
  fg.rotation.y = angle;

  for (let i = 0; i <= spans; i++) {
    const lz = -len * 0.5 + (i / spans) * len;
    addBox(fg, 0.18, 1.38, 0.18, 0, 0.69, lz, mats.woodAged, true, false);
  }
  for (let r = 0; r < rails; r++) {
    const ry = 0.36 + r * 0.4;
    addBox(fg, 0.1, 0.11, len, 0, ry, 0, mats.woodRaw, true, false);
  }
  parent.add(fg);
}

/** Builds a classic gambrel-roof Western timber barn / horse stable. */
function buildGambrelBarn(
  name: string,
  w: number,
  d: number,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  trimMat: THREE.Material,
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const wallH = 4.6;

  addBox(g, w + 0.3, 0.32, d + 0.3, 0, 0.16, 0, mats.stoneFoundation);
  addBox(g, w, wallH, d, 0, 0.32 + wallH * 0.5, 0, wallMat);

  // Gambrel roof silhouette extruded along Z
  const hw = w * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw - 0.55, -0.1);
  shape.lineTo(-hw * 0.62, 2.55);
  shape.lineTo(0, 4.1);
  shape.lineTo(hw * 0.62, 2.55);
  shape.lineTo(hw + 0.55, -0.1);
  shape.lineTo(hw + 0.45, 0.12);
  shape.lineTo(hw * 0.62, 2.75);
  shape.lineTo(0, 4.3);
  shape.lineTo(-hw * 0.62, 2.75);
  shape.lineTo(-hw - 0.45, 0.12);
  shape.closePath();

  const rGeo = new THREE.ExtrudeGeometry(shape, { depth: d + 1.0, bevelEnabled: false });
  rGeo.translate(0, 0.32 + wallH, -(d + 1.0) * 0.5);
  const roof = new THREE.Mesh(rGeo, roofMat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // End gable infill walls
  const wShape = new THREE.Shape();
  wShape.moveTo(-hw, 0);
  wShape.lineTo(-hw * 0.62, 2.55);
  wShape.lineTo(0, 4.1);
  wShape.lineTo(hw * 0.62, 2.55);
  wShape.lineTo(hw, 0);
  wShape.closePath();
  const wGeo = new THREE.ExtrudeGeometry(wShape, { depth: d - 0.04, bevelEnabled: false });
  wGeo.translate(0, 0.32 + wallH, -(d - 0.04) * 0.5);
  const gWall = new THREE.Mesh(wGeo, wallMat);
  gWall.castShadow = true;
  g.add(gWall);

  // Roof ridge cupola ventilator
  addBox(g, 2.1, 1.5, 2.1, 0, 0.32 + wallH + 4.45, 0, wallMat);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.25, 4), roofMat);
  cap.rotation.y = Math.PI / 4;
  cap.position.set(0, 0.32 + wallH + 5.75, 0);
  cap.castShadow = true;
  g.add(cap);

  // Large double barn doors (front +Z slightly ajar feel via recessed dark interior)
  addBox(g, 4.2, 3.6, 0.12, 0, 2.12, d * 0.5 + 0.02, mats.windowDark, false, false);
  addBox(g, 2.0, 3.55, 0.14, -2.5, 2.1, d * 0.5 + 0.55, wallMat).rotation.y = 0.62;
  addBox(g, 2.0, 3.55, 0.14, 2.5, 2.1, d * 0.5 + 0.55, wallMat).rotation.y = -0.62;
  // White X-bracing trim on doors
  addBox(g, 4.5, 0.22, 0.16, 0, 3.98, d * 0.5 + 0.1, trimMat);
  // Hayloft opening + hoist boom
  addBox(g, 2.1, 2.0, 0.12, 0, 6.2, d * 0.5 + 0.06, mats.windowDark, false, false);
  addBox(g, 0.24, 0.24, 1.65, 0, 7.6, d * 0.5 + 0.72, mats.woodDark);

  // Side stable stall windows
  for (const sx of [-1, 1]) {
    for (const sz of [-d * 0.28, 0, d * 0.28]) {
      addBox(g, 0.12, 1.25, 1.45, sx * (hw + 0.05), 2.5, sz, mats.windowDark, false, false);
      addBox(g, 0.16, 1.4, 0.14, sx * (hw + 0.06), 2.5, sz - 0.75, trimMat, false, false);
      addBox(g, 0.16, 1.4, 0.14, sx * (hw + 0.06), 2.5, sz + 0.75, trimMat, false, false);
    }
  }

  return g;
}

/** Wooden watering trough filled with calm reflective water. */
function buildWaterTrough(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  addBox(g, 3.2, 0.78, 1.05, 0, 0.39, 0, mats.woodAged);
  addBox(g, 2.9, 0.1, 0.82, 0, 0.72, 0, mats.waterTrough, false, false);
  addBox(g, 3.26, 0.08, 1.1, 0, 0.22, 0, mats.ironBlack);
  addBox(g, 3.26, 0.08, 1.1, 0, 0.56, 0, mats.ironBlack);
  return g;
}

/** Empty wooden hay/farm wagon (no horses, no people). */
function buildEmptyWagon(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  addBox(g, 3.8, 0.16, 1.8, 0, 1.05, 0, mats.woodRaw);
  addBox(g, 3.8, 0.55, 0.1, 0, 1.38, -0.86, mats.woodRaw);
  addBox(g, 3.8, 0.55, 0.1, 0, 1.38, 0.86, mats.woodRaw);
  addBox(g, 0.1, 0.55, 1.8, -1.86, 1.38, 0, mats.woodRaw);
  // Four spoked-look iron-rimmed wheels
  const wheelGeo = new THREE.TorusGeometry(0.56, 0.06, 8, 16);
  for (const [wx, wz] of [[-1.35, -0.96], [-1.35, 0.96], [1.35, -0.96], [1.35, 0.96]]) {
    const w = new THREE.Mesh(wheelGeo, mats.woodDark);
    w.position.set(wx, 0.62, wz);
    w.castShadow = true;
    g.add(w);
  }
  return g;
}

/** Classic Western lattice-tower windmill with rotating metal fan blades. */
function buildWindmill(
  x: number,
  z: number,
  mats: MaterialLibrary,
  animated: AnimatedWindmill[],
  speed: number,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Frontier_Windmill';
  g.position.set(x, getGroundHeightAt(x, z), z);

  // 4 tapered angled timber/iron legs
  const height = 11.5;
  const baseSpread = 1.65;
  const topSpread = 0.42;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = addBox(g, 0.16, height, 0.16, sx * (baseSpread + topSpread) * 0.5, height * 0.5, sz * (baseSpread + topSpread) * 0.5, mats.woodDark);
    leg.rotation.z = sx * 0.1;
    leg.rotation.x = -sz * 0.1;
  }
  // Horizontal cross girts
  for (let i = 1; i <= 3; i++) {
    const frac = i / 4;
    const w = (baseSpread + (topSpread - baseSpread) * frac) * 2;
    addBox(g, w, 0.12, 0.12, 0, frac * height, -w * 0.5, mats.woodRaw, false, false);
    addBox(g, w, 0.12, 0.12, 0, frac * height, w * 0.5, mats.woodRaw, false, false);
    addBox(g, 0.12, 0.12, w, -w * 0.5, frac * height, 0, mats.woodRaw, false, false);
    addBox(g, 0.12, 0.12, w, w * 0.5, frac * height, 0, mats.woodRaw, false, false);
  }
  // Tail vane
  addBox(g, 0.08, 0.9, 2.2, 0, height + 0.55, -1.65, mats.corrugatedTin);
  // Rotating fan rotor
  const blades = new THREE.Group();
  blades.position.set(0, height + 0.55, 0.65);
  const bladeCount = 12;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.9, 0.05), mats.corrugatedTin);
    blade.position.set(Math.sin(angle) * 1.15, Math.cos(angle) * 1.15, 0);
    blade.rotation.z = -angle;
    blade.rotation.y = 0.25;
    blade.castShadow = true;
    blades.add(blade);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.25, 10), mats.ironBlack);
  hub.rotation.x = Math.PI / 2;
  blades.add(hub);
  g.add(blades);
  animated.push({ blades, speed });
  return g;
}

/** Cylindrical galvanized grain silo next to farm barn. */
function buildGrainSilo(x: number, z: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Grain_Silo';
  g.position.set(x, getGroundHeightAt(x, z), z);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 11.2, 20), mats.siloMetal);
  cyl.position.y = 5.6;
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  g.add(cyl);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.siloMetal);
  dome.position.y = 11.2;
  dome.castShadow = true;
  g.add(dome);
  return g;
}

/** Stacks neat rectangular hay bales. */
function addHayStack(parent: THREE.Object3D, x: number, z: number, mats: MaterialLibrary): void {
  const g = new THREE.Group();
  g.position.set(x, getGroundHeightAt(x, z), z);
  const offsets: Array<[number, number, number]> = [
    [-0.95, 0.42, 0], [0.95, 0.42, 0],
    [-0.95, 0.42, 1.0], [0.95, 0.42, 1.0],
    [0, 1.24, 0.5], [-0.95, 1.24, 0.5], [0.95, 1.24, 0.5],
  ];
  for (const [bx, by, bz] of offsets) {
    addBox(g, 1.65, 0.82, 0.92, bx, by, bz, mats.hayBale);
  }
  parent.add(g);
}

/** Builds the horse stables & open courtyards (south of Livery & Feed, EMPTY of animals). */
function buildStablesAndCourtyard(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Horse_Stables_And_Courtyard';

  const barn = buildGambrelBarn(
    'Blackwater_Stable_Barn',
    12.4,
    18.5,
    mats.clapboardCedar,
    mats.shingleDark,
    mats.woodDark,
    mats,
  );
  barn.position.set(36, getGroundHeightAt(36, 48), 48);
  barn.rotation.y = -Math.PI / 2;
  g.add(barn);

  // Split-rail courtyard corral perimeter (opening facing north toward Main Street livery)
  addFenceLine(g, 4, 30, 4, 58, mats);
  addFenceLine(g, 4, 58, 28, 58, mats);
  addFenceLine(g, 4, 30, 16, 30, mats);
  addFenceLine(g, 24, 30, 44, 30, mats);
  addFenceLine(g, 44, 30, 44, 40, mats);

  // Watering trough & hay stacks in courtyard
  const trough = buildWaterTrough(mats);
  trough.position.set(14, getGroundHeightAt(14, 35.5), 35.5);
  g.add(trough);

  addHayStack(g, 9.2, 52.5, mats);
  const wagon = buildEmptyWagon(mats);
  wagon.position.set(18.5, getGroundHeightAt(18.5, 48), 48);
  wagon.rotation.y = 0.28;
  g.add(wagon);

  return g;
}

/** Builds the East Homestead farmstead with red barn, silo, windmill & plowed/wheat fields. */
function buildEastFarmstead(mats: MaterialLibrary, animated: AnimatedWindmill[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'East_Homestead_Farm';

  // Farmhouse facing dirt road
  const farmhouse = buildFrontierHouse(
    'East_Farmhouse',
    { w: 11.2, d: 8.8, wallMat: mats.clapboardWhite, roofMat: mats.shingleDark, stories: 2, hasFence: true },
    mats,
  );
  farmhouse.position.set(132, getGroundHeightAt(132, 26), 26);
  farmhouse.rotation.y = Math.PI;
  g.add(farmhouse);

  // Classic red gambrel barn + galvanized grain silo
  const barn = buildGambrelBarn(
    'East_Red_Barn',
    13.2,
    18.0,
    mats.clapboardRed,
    mats.corrugatedTin,
    mats.clapboardWhite,
    mats,
  );
  barn.position.set(162, getGroundHeightAt(162, 34), 34);
  barn.rotation.y = -Math.PI / 2;
  g.add(barn);
  g.add(buildGrainSilo(173.5, 32, mats));
  g.add(buildWindmill(148, 42, mats, animated, 0.55));
  addHayStack(g, 152, 24, mats);

  // Wheat & plowed farmland plots (slight offset to prevent Z-fighting)
  const wheatPlot = new THREE.Mesh(new THREE.PlaneGeometry(52, 34), mats.wheatField);
  wheatPlot.rotation.x = -Math.PI / 2;
  wheatPlot.position.set(148, getGroundHeightAt(148, 66) + 0.08, 66);
  wheatPlot.receiveShadow = true;
  g.add(wheatPlot);

  const plowedPlot = new THREE.Mesh(new THREE.PlaneGeometry(36, 26), mats.plowedSoil);
  plowedPlot.rotation.x = -Math.PI / 2;
  plowedPlot.position.set(182, getGroundHeightAt(182, 58) + 0.08, 58);
  plowedPlot.receiveShadow = true;
  g.add(plowedPlot);

  // Farm perimeter fencing
  addFenceLine(g, 120, 48, 198, 48, mats, 3);
  addFenceLine(g, 120, 48, 120, 84, mats, 3);
  addFenceLine(g, 120, 84, 198, 84, mats, 3);
  addFenceLine(g, 198, 48, 198, 84, mats, 3);

  return g;
}

/** Builds Southwest ranch & North hillside homestead across the tracks. */
function buildSecondaryFarms(mats: MaterialLibrary, animated: AnimatedWindmill[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Outskirt_Ranches';

  // Southwest Ranch
  const swHouse = buildFrontierHouse(
    'Southwest_Ranch_House',
    { w: 10.6, d: 8.6, wallMat: mats.clapboardCream, roofMat: mats.shingleBrown, hasFence: true },
    mats,
  );
  swHouse.position.set(-142, getGroundHeightAt(-142, 114), 114);
  swHouse.rotation.y = Math.PI / 2;
  g.add(swHouse);

  const swBarn = buildGambrelBarn(
    'Southwest_Ranch_Barn',
    11.0,
    15.0,
    mats.woodAged,
    mats.corrugatedRust,
    mats.woodDark,
    mats,
  );
  swBarn.position.set(-158, getGroundHeightAt(-158, 138), 138);
  swBarn.rotation.y = 0;
  g.add(swBarn);
  g.add(buildWindmill(-132, 136, mats, animated, 0.42));
  addHayStack(g, -144, 142, mats);

  const swField = new THREE.Mesh(new THREE.PlaneGeometry(40, 28), mats.wheatField);
  swField.rotation.x = -Math.PI / 2;
  swField.position.set(-124, getGroundHeightAt(-124, 146) + 0.08, 146);
  swField.receiveShadow = true;
  g.add(swField);

  addFenceLine(g, -172, 122, -108, 122, mats, 3);
  addFenceLine(g, -172, 160, -108, 160, mats, 3);
  addFenceLine(g, -172, 122, -172, 160, mats, 3);

  // North Homestead (beyond the tracks on north hillside road)
  const nhHouse = buildFrontierHouse(
    'North_Homestead_Cabin',
    { w: 8.8, d: 7.4, wallMat: mats.clapboardCedar, roofMat: mats.shingleDark, hasFence: false, shedSide: 1 },
    mats,
  );
  nhHouse.position.set(132, getGroundHeightAt(132, -126), -126);
  nhHouse.rotation.y = -0.35;
  g.add(nhHouse);

  const nhPlot = new THREE.Mesh(new THREE.PlaneGeometry(26, 18), mats.plowedSoil);
  nhPlot.rotation.x = -Math.PI / 2;
  nhPlot.position.set(142, getGroundHeightAt(142, -142) + 0.08, -142);
  nhPlot.receiveShadow = true;
  g.add(nhPlot);
  addFenceLine(g, 118, -116, 158, -116, mats, 3);
  addFenceLine(g, 118, -152, 158, -152, mats, 3);

  return g;
}

/** Timber trestle plank bridge carrying the west canyon road across the seasonal creek. */
function buildCreekBridge(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Creek_Timber_Bridge';
  const z = 11.8;
  const x = getCreekCenterX(z);
  g.position.set(x, 0.36, z);
  g.rotation.y = -0.19;

  // Deck planking
  addBox(g, 20, 0.28, 6.2, 0, 0, 0, mats.woodBoardwalk);
  // Side guard rails
  for (const sz of [-2.85, 2.85]) {
    addBox(g, 20, 0.2, 0.22, 0, 1.05, sz, mats.woodDark);
    for (let i = -3; i <= 3; i++) {
      addBox(g, 0.24, 3.6, 0.24, i * 2.9, -0.65, sz, mats.woodDark);
    }
  }
  return g;
}

export function buildOutskirtsAndStables(mats: MaterialLibrary): {
  group: THREE.Group;
  windmills: AnimatedWindmill[];
} {
  const group = new THREE.Group();
  group.name = 'Stables_And_Outskirts';
  const windmills: AnimatedWindmill[] = [];

  group.add(buildStablesAndCourtyard(mats));
  group.add(buildEastFarmstead(mats, windmills));
  group.add(buildSecondaryFarms(mats, windmills));
  group.add(buildCreekBridge(mats));

  return { group, windmills };
}
