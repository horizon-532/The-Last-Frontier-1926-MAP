import * as THREE from 'three';
import { WORLD_CONFIG } from './worldConfig';
import { getGroundHeightAt } from './terrain';
import type { MaterialLibrary } from './materials';

/**
 * Blackwater County railway corridor (1926):
 * crushed-gravel ballast embankment, main line + freight siding with instanced
 * timber sleepers and continuous steel rails, passenger depot with covered
 * platform, goods/freight warehouse, elevated cedar water tower, static
 * vintage boxcar & log flatcar, and road grade crossings with crossbuck signs.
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

function buildTrackLine(
  name: string,
  zCenter: number,
  length: number,
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const gauge = 1.435; // Standard US rail gauge (meters)

  // Raised gravel ballast bed
  const ballast = new THREE.Mesh(
    new THREE.BoxGeometry(length, 0.36, 4.6),
    mats.ballastGravel,
  );
  ballast.position.set(0, 0.14, zCenter);
  ballast.receiveShadow = true;
  g.add(ballast);

  // Tapered gravel shoulders
  const shoulderGeo = new THREE.BoxGeometry(length, 0.18, 5.8);
  const shoulder = new THREE.Mesh(shoulderGeo, mats.ballastGravel);
  shoulder.position.set(0, 0.05, zCenter);
  shoulder.receiveShadow = true;
  g.add(shoulder);

  // Instanced creosote wooden sleepers (ties) for crisp detail & low draw calls
  const spacing = 0.85;
  const tieCount = Math.floor(length / spacing);
  const tieGeo = new THREE.BoxGeometry(0.24, 0.14, 2.55);
  const ties = new THREE.InstancedMesh(tieGeo, mats.woodSleeper, tieCount);
  ties.name = `${name}_Sleepers`;
  ties.receiveShadow = true;
  ties.castShadow = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < tieCount; i++) {
    const x = -length * 0.5 + (i + 0.5) * spacing;
    dummy.position.set(x, 0.33, zCenter);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ties.setMatrixAt(i, dummy.matrix);
  }
  ties.instanceMatrix.needsUpdate = true;
  ties.computeBoundingSphere();
  g.add(ties);

  // Continuous metallic steel rails
  for (const side of [-1, 1]) {
    const railZ = zCenter + side * (gauge * 0.5);
    const railHead = addBox(g, length, 0.13, 0.09, 0, 0.45, railZ, mats.railSteel, false, true);
    railHead.name = `${name}_Rail_${side < 0 ? 'N' : 'S'}`;
    addBox(g, length, 0.05, 0.18, 0, 0.39, railZ, mats.ironBlack, false, false);
  }

  return g;
}

/** Passenger Depot / Train Station facing track (-Z) and forecourt (+Z). */
function buildPassengerDepot(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Blackwater_Railway_Depot';
  const w = 26;
  const d = 10.5;
  const h = 4.9;

  // Raised timber/stone passenger platform running full length on track side
  const platW = 42;
  addBox(g, platW, 0.65, 5.2, 0, 0.325, -d * 0.5 - 2.6, mats.woodBoardwalk);
  addBox(g, platW, 0.55, 1.4, 0, 0.275, d * 0.5 + 0.7, mats.woodBoardwalk);
  // Platform end ramps
  const rampL = addBox(g, 3.0, 0.55, 5.0, -platW * 0.5 - 1.4, 0.16, -d * 0.5 - 2.6, mats.woodBoardwalk);
  rampL.rotation.z = 0.18;
  const rampR = addBox(g, 3.0, 0.55, 5.0, platW * 0.5 + 1.4, 0.16, -d * 0.5 - 2.6, mats.woodBoardwalk);
  rampR.rotation.z = -0.18;

  // Brick base dado & clapboard upper walls
  addBox(g, w, 1.55, d, 0, 0.4 + 0.775, 0, mats.brickRed);
  addBox(g, w, h - 1.55, d, 0, 0.4 + 1.55 + (h - 1.55) * 0.5, 0, mats.clapboardCream);
  addBox(g, w + 0.25, 0.22, d + 0.25, 0, 0.4 + 1.55, 0, mats.sandstone);

  // Projecting operator bay window overlooking track (-Z)
  addBox(g, 4.6, 4.1, 1.9, 0, 2.5, -d * 0.5 - 0.9, mats.clapboardCream);
  addBox(g, 4.8, 1.45, 2.0, 0, 1.15, -d * 0.5 - 0.9, mats.brickRed);
  addBox(g, 3.2, 1.55, 0.12, 0, 3.0, -d * 0.5 - 1.88, mats.windowAmber, false, false);
  // Bay roof cap
  const bayCap = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.6, 4), mats.shingleSlate);
  bayCap.rotation.y = Math.PI / 4;
  bayCap.position.set(0, 5.3, -d * 0.5 - 0.9);
  bayCap.castShadow = true;
  g.add(bayCap);

  // Deep overhanging steep hipped/gabled depot roof
  const rShape = new THREE.Shape();
  rShape.moveTo(-d * 0.5 - 3.9, -0.3);
  rShape.lineTo(0, 3.85);
  rShape.lineTo(d * 0.5 + 2.4, -0.15);
  rShape.lineTo(d * 0.5 + 2.4, 0.08);
  rShape.lineTo(0, 4.12);
  rShape.lineTo(-d * 0.5 - 3.9, -0.05);
  rShape.closePath();
  const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: w + 7.2, bevelEnabled: false });
  rGeo.rotateY(Math.PI / 2);
  rGeo.translate(-(w + 7.2) * 0.5, 0.4 + h, 0);
  const roof = new THREE.Mesh(rGeo, mats.shingleSlate);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Platform canopy support posts & diagonal timber brackets
  for (const px of [-14, -9, -4.5, 4.5, 9, 14]) {
    addBox(g, 0.24, 4.35, 0.24, px, 0.65 + 2.18, -d * 0.5 - 3.4, mats.woodDark);
    const brace = addBox(g, 0.14, 1.15, 0.14, px, 4.35, -d * 0.5 - 2.95, mats.woodDark);
    brace.rotation.x = 0.68;
  }

  // Station signage on both track side & town forecourt side
  const stationSign = mats.createSignMaterial('BLACKWATER DEPOT', 'PASSENGER & EXPRESS · ELEV. 4,210 FT', '#212b26', '#f2e8cf', '#c49b4f');
  addBox(g, 9.6, 1.4, 0.16, 0, 5.1, -d * 0.5 - 3.55, stationSign, true, false);
  addBox(g, 9.6, 1.4, 0.16, 0, 5.1, d * 0.5 + 0.18, stationSign, true, false);

  // Platform waiting benches
  for (const bx of [-10, 10]) {
    addBox(g, 2.8, 0.1, 0.62, bx, 1.12, -d * 0.5 - 1.4, mats.woodRaw);
    addBox(g, 2.8, 0.48, 0.08, bx, 1.48, -d * 0.5 - 1.12, mats.woodRaw);
    addBox(g, 0.1, 0.48, 0.56, bx - 1.2, 0.88, -d * 0.5 - 1.4, mats.ironBlack);
    addBox(g, 0.1, 0.48, 0.56, bx + 1.2, 0.88, -d * 0.5 - 1.4, mats.ironBlack);
  }

  // Empty baggage hand-cart
  addBox(g, 2.4, 0.14, 1.15, -16.5, 1.22, -d * 0.5 - 2.8, mats.woodRaw);
  for (const wx of [-17.4, -15.6]) {
    for (const wz of [-d * 0.5 - 3.3, -d * 0.5 - 2.3]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 12), mats.ironBlack);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.93, wz);
      g.add(wheel);
    }
  }

  // Windows & doors on town-facing wall
  for (const wx of [-9, -4.5, 4.5, 9]) {
    addBox(g, 1.45, 2.0, 0.1, wx, 2.95, d * 0.5 + 0.04, mats.windowGlass, false, false);
    addBox(g, 1.65, 2.18, 0.06, wx, 2.95, d * 0.5 + 0.02, mats.woodDark, false, false);
  }
  addBox(g, 2.2, 2.75, 0.12, 0, 1.78, d * 0.5 + 0.04, mats.woodDark, true, false);
  addBox(g, 1.85, 2.45, 0.08, 0, 1.78, d * 0.5 + 0.08, mats.woodAged, false, false);

  // Brick chimney
  addBox(g, 1.0, 2.6, 1.0, 8.2, 9.2, 1.2, mats.brickRed);

  return g;
}

/** Goods & Freight Warehouse beside the railway siding. */
function buildFreightWarehouse(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Goods_Freight_Warehouse';
  const w = 28;
  const d = 12;
  const h = 5.6;

  // Raised loading dock wrapping both track (+Z) and wagon yard (-Z)
  addBox(g, w + 4, 1.05, d + 4.8, 0, 0.525, 0, mats.woodBoardwalk);
  addBox(g, w, h, d, 0, 1.05 + h * 0.5, 0, mats.clapboardCedar);
  // Corrugated tin gable roof
  const rShape = new THREE.Shape();
  rShape.moveTo(-d * 0.5 - 1.6, 0);
  rShape.lineTo(0, 2.9);
  rShape.lineTo(d * 0.5 + 1.6, 0);
  rShape.lineTo(d * 0.5 + 1.6, 0.16);
  rShape.lineTo(0, 3.06);
  rShape.lineTo(-d * 0.5 - 1.6, 0.16);
  rShape.closePath();
  const rGeo = new THREE.ExtrudeGeometry(rShape, { depth: w + 1.8, bevelEnabled: false });
  rGeo.rotateY(Math.PI / 2);
  rGeo.translate(-(w + 1.8) * 0.5, 1.05 + h, 0);
  const roof = new THREE.Mesh(rGeo, mats.corrugatedRust);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Sliding barn freight doors
  for (const dx of [-8.2, 0, 8.2]) {
    addBox(g, 3.8, 3.4, 0.18, dx, 2.75, d * 0.5 + 0.08, mats.woodDark);
    addBox(g, 3.6, 0.14, 0.22, dx, 4.55, d * 0.5 + 0.12, mats.ironBlack);
    addBox(g, 3.8, 3.4, 0.18, dx, 2.75, -d * 0.5 - 0.08, mats.woodDark);
  }

  // Stacked timber crates & barrels on loading dock
  const cratePositions: Array<[number, number, number]> = [
    [-12.2, 1.55, d * 0.5 + 1.2],
    [-10.8, 1.55, d * 0.5 + 1.2],
    [-11.5, 2.55, d * 0.5 + 1.2],
    [11.4, 1.55, d * 0.5 + 1.1],
    [12.7, 1.45, d * 0.5 + 1.1],
    [5.2, 1.55, -d * 0.5 - 1.2],
    [6.5, 1.55, -d * 0.5 - 1.2],
  ];
  for (const [cx, cy, cz] of cratePositions) {
    addBox(g, 1.0, 1.0, 1.0, cx, cy, cz, mats.crateWood);
  }
  for (const bx of [-4.6, -3.7, -4.15]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 1.02, 10), mats.barrelWood);
    barrel.position.set(bx, 1.56, d * 0.5 + 1.1);
    barrel.castShadow = true;
    g.add(barrel);
  }

  const sign = mats.createSignMaterial('FREIGHT & GOODS', 'BLACKWATER RAILWAY WAREHOUSE', '#2c2219', '#ede2cb', '#a8844c');
  addBox(g, 10.6, 1.35, 0.16, 0, 5.75, d * 0.5 + 0.18, sign, true, false);
  addBox(g, 10.6, 1.35, 0.16, 0, 5.75, -d * 0.5 - 0.18, sign, true, false);

  return g;
}

/** Iconic elevated cedar-stave railway water tower with iron bands & spout. */
function buildWaterTower(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Railway_Water_Tower';

  // Concrete plinth base
  addBox(g, 6.2, 0.6, 6.2, 0, 0.3, 0, mats.stoneFoundation);
  // 8 timber trestle legs + cross bracing
  const legPos: Array<[number, number]> = [
    [-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2],
    [0, -2.5], [0, 2.5], [-2.5, 0], [2.5, 0],
  ];
  for (const [lx, lz] of legPos) {
    addBox(g, 0.34, 7.6, 0.34, lx, 4.1, lz, mats.woodDark);
  }
  // Horizontal deck beams
  addBox(g, 6.0, 0.42, 6.0, 0, 7.9, 0, mats.woodDark);
  // Cylindrical cedar stave tank
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.12, 5.4, 20), mats.woodRaw);
  tank.position.set(0, 10.8, 0);
  tank.castShadow = true;
  tank.receiveShadow = true;
  g.add(tank);
  // Iron tension hoops
  for (const hy of [8.7, 9.6, 10.7, 11.8, 12.8]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(3.13, 3.13, 0.12, 20), mats.ironBlack);
    hoop.position.set(0, hy, 0);
    g.add(hoop);
  }
  // Conical shingle roof
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.6, 2.6, 20), mats.shingleDark);
  cap.position.set(0, 14.8, 0);
  cap.castShadow = true;
  g.add(cap);
  // Finial spike
  addBox(g, 0.14, 1.1, 0.14, 0, 16.5, 0, mats.ironBlack);
  // Pivoting iron water spout facing track (+Z)
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.6, 8), mats.ironBlack);
  spout.position.set(0, 8.6, 3.85);
  spout.rotation.x = 0.72;
  spout.castShadow = true;
  g.add(spout);

  return g;
}

/** Static 1920s wooden freight boxcar sitting on the warehouse siding. */
function buildStaticBoxcar(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Static_Freight_Boxcar';
  const len = 12.6;
  const w = 2.95;
  const h = 3.2;

  // Steel chassis & trucks
  addBox(g, len, 0.32, w - 0.1, 0, 1.05, 0, mats.ironBlack);
  for (const tx of [-4.2, 4.2]) {
    addBox(g, 2.2, 0.48, 2.1, tx, 0.78, 0, mats.ironBlack);
    for (const wx of [-0.75, 0.75]) {
      for (const wz of [-0.78, 0.78]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 14), mats.railSteel);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(tx + wx, 0.56, wz);
        g.add(wheel);
      }
    }
  }
  // Wooden car body
  addBox(g, len - 0.2, h, w, 0, 1.2 + h * 0.5, 0, mats.boxcarRed);
  // Sliding side door
  addBox(g, 2.2, h - 0.4, 0.16, 0, 1.2 + h * 0.5, w * 0.5 + 0.06, mats.woodDark);
  addBox(g, 2.2, h - 0.4, 0.16, 0, 1.2 + h * 0.5, -w * 0.5 - 0.06, mats.woodDark);
  // Roof walkway catwalk
  addBox(g, len + 0.2, 0.18, w + 0.15, 0, 1.2 + h + 0.09, 0, mats.corrugatedRust);
  addBox(g, len + 0.4, 0.09, 0.58, 0, 1.2 + h + 0.22, 0, mats.woodRaw);

  return g;
}

/** Static wooden flatcar loaded with pine timber logs. */
function buildStaticLogFlatcar(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Static_Timber_Flatcar';
  const len = 11.4;
  const w = 2.85;

  addBox(g, len, 0.28, w, 0, 1.05, 0, mats.woodDark);
  for (const tx of [-3.7, 3.7]) {
    for (const wx of [-0.7, 0.7]) {
      for (const wz of [-0.78, 0.78]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.16, 12), mats.railSteel);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(tx + wx, 0.56, wz);
        g.add(wheel);
      }
    }
  }
  // Timber side stakes
  for (const sx of [-4.2, -1.4, 1.4, 4.2]) {
    addBox(g, 0.14, 1.85, 0.14, sx, 2.0, -w * 0.47, mats.ironBlack);
    addBox(g, 0.14, 1.85, 0.14, sx, 2.0, w * 0.47, mats.ironBlack);
  }
  // Stacked logs
  const logGeo = new THREE.CylinderGeometry(0.32, 0.36, 10.6, 10);
  logGeo.rotateZ(Math.PI / 2);
  const stackOffsets: Array<[number, number]> = [
    [1.52, -0.78], [1.52, 0], [1.52, 0.78],
    [2.08, -0.4], [2.08, 0.4],
  ];
  for (const [ly, lz] of stackOffsets) {
    const log = new THREE.Mesh(logGeo, mats.barkPine);
    log.position.set(0, ly, lz);
    log.castShadow = true;
    g.add(log);
  }
  return g;
}

/** Railroad crossing X-buck sign & timber deck planks. */
function buildCrossing(x: number, z: number, mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, getGroundHeightAt(x, z), z);
  // Crossing deck planking flush with rail head
  addBox(g, 9.2, 0.14, 4.2, 0, 0.38, 0, mats.woodBoardwalk, false, true);
  // Classic white X-buck warning signposts on opposite corners
  for (const [sx, sz] of [[-5.2, 4.0], [5.2, -4.0]]) {
    addBox(g, 0.18, 3.6, 0.18, sx, 1.8, sz, mats.crossbuckWhite);
    const b1 = addBox(g, 1.45, 0.22, 0.08, sx, 3.1, sz + 0.12, mats.crossbuckWhite);
    b1.rotation.z = Math.PI * 0.22;
    const b2 = addBox(g, 1.45, 0.22, 0.08, sx, 3.1, sz + 0.12, mats.crossbuckWhite);
    b2.rotation.z = -Math.PI * 0.22;
  }
  return g;
}

export function buildRailwayDistrict(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Blackwater_Railway_District';

  // Main line & freight warehouse passing siding
  group.add(buildTrackLine('Main_Line_Track', WORLD_CONFIG.railZ, WORLD_CONFIG.railLength, mats));
  group.add(buildTrackLine('Freight_Siding_Track', WORLD_CONFIG.sidingZ, 196, mats));

  // Passenger depot facing tracks (north) and town forecourt (south)
  const depot = buildPassengerDepot(mats);
  depot.position.set(0, getGroundHeightAt(0, -48.2), -48.2);
  group.add(depot);

  // Goods & freight warehouse along the northern siding (dock clears boxcar cleanly)
  const warehouse = buildFreightWarehouse(mats);
  warehouse.position.set(-42, getGroundHeightAt(-42, -80.4), -80.4);
  group.add(warehouse);

  // Cedar-stave water tower east of the station, clear of the siding track
  const tower = buildWaterTower(mats);
  tower.position.set(46, getGroundHeightAt(46, -76.5), -76.5);
  group.add(tower);

  // Static rolling stock parked neatly on the freight siding (no moving train / characters)
  const boxcar = buildStaticBoxcar(mats);
  boxcar.position.set(-16, getGroundHeightAt(-16, WORLD_CONFIG.sidingZ) + 0.05, WORLD_CONFIG.sidingZ);
  group.add(boxcar);

  const flatcar = buildStaticLogFlatcar(mats);
  flatcar.position.set(-3, getGroundHeightAt(-3, WORLD_CONFIG.sidingZ) + 0.05, WORLD_CONFIG.sidingZ);
  group.add(flatcar);

  // Road grade crossings
  group.add(buildCrossing(28, WORLD_CONFIG.railZ, mats));
  group.add(buildCrossing(28, WORLD_CONFIG.sidingZ, mats));
  group.add(buildCrossing(-82, WORLD_CONFIG.railZ, mats));
  group.add(buildCrossing(-82, WORLD_CONFIG.sidingZ, mats));

  return group;
}
