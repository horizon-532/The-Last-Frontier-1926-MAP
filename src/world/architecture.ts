import * as THREE from 'three';
import { WORLD_CONFIG } from './worldConfig';
import { getGroundHeightAt } from './terrain';
import type { MaterialLibrary } from './materials';

/**
 * Reusable multi-part 1920s Western frontier architecture builders.
 * Every structure is composed around local bottom-center (y = 0) and faces +Z,
 * then rotated and grounded strictly onto getGroundHeightAt(x, z).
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
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

/** Builds a detailed framed multi-pane window oriented facing +Z with lintel & optional shutters. */
function addWindow(
  parent: THREE.Object3D,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mats: MaterialLibrary,
  lit = false,
  barred = false,
  shutters = false,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  // Glass pane slightly recessed
  addBox(g, w, h, 0.06, 0, 0, 0, lit ? mats.windowAmber : mats.windowGlass, false, false);
  // Frame trim
  const ft = 0.095;
  addBox(g, w + ft * 2, ft, 0.16, 0, h * 0.5 + ft * 0.5, 0.045, mats.woodDark, true, false);
  // Projecting decorative crown lintel header
  addBox(g, w + ft * 3.8, ft * 1.15, 0.24, 0, h * 0.5 + ft * 1.45, 0.08, mats.woodDark, true, false);
  // Projecting stone/timber sill
  addBox(g, w + ft * 3.2, ft * 1.4, 0.25, 0, -h * 0.5 - ft * 0.55, 0.08, mats.woodDark, true, false);
  addBox(g, ft, h, 0.15, -w * 0.5 - ft * 0.5, 0, 0.045, mats.woodDark, true, false);
  addBox(g, ft, h, 0.15, w * 0.5 + ft * 0.5, 0, 0.045, mats.woodDark, true, false);
  // Mullions
  addBox(g, 0.045, h, 0.09, 0, 0, 0.045, mats.woodDark, false, false);
  addBox(g, w, 0.045, 0.09, 0, 0.08, 0.045, mats.woodDark, false, false);
  if (barred) {
    for (let i = -2; i <= 2; i++) {
      addBox(g, 0.04, h, 0.04, (i / 3) * w * 0.9, 0, 0.09, mats.ironBlack, false, false);
    }
  }
  if (shutters) {
    const sw = Math.min(0.46, w * 0.34);
    for (const sx of [-1, 1]) {
      const shX = sx * (w * 0.5 + ft + sw * 0.5 + 0.02);
      addBox(g, sw, h * 0.96, 0.06, shX, 0, 0.055, mats.woodAged, true, false);
      addBox(g, sw * 0.88, 0.08, 0.08, shX, h * 0.3, 0.07, mats.woodDark, false, false);
      addBox(g, sw * 0.88, 0.08, 0.08, shX, -h * 0.3, 0.07, mats.woodDark, false, false);
    }
  }
  parent.add(g);
}

/** Builds a wooden frontier door with recessed panel, transom, and casing. */
function addDoor(
  parent: THREE.Object3D,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mats: MaterialLibrary,
  doubleDoor = false,
  batwing = false,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const ft = 0.1;
  addBox(g, w + ft * 2, ft, 0.18, 0, h * 0.5 + ft * 0.5, 0.05, mats.woodDark, true, false);
  addBox(g, ft, h, 0.18, -w * 0.5 - ft * 0.5, 0, 0.05, mats.woodDark, true, false);
  addBox(g, ft, h, 0.18, w * 0.5 + ft * 0.5, 0, 0.05, mats.woodDark, true, false);

  if (batwing) {
    // Dark saloon doorway interior backing
    addBox(g, w, h, 0.06, 0, 0, -0.02, mats.windowDark, false, false);
    // Warm amber interior transom glow above batwing doors
    addBox(g, w - 0.1, 0.42, 0.08, 0, h * 0.5 - 0.25, 0.02, mats.windowAmber, false, false);
    // Iconic twin swinging batwing doors
    addBox(g, w * 0.46, 1.05, 0.06, -w * 0.25, -0.18, 0.08, mats.woodRaw, true, false);
    addBox(g, w * 0.46, 1.05, 0.06, w * 0.25, -0.18, 0.08, mats.woodRaw, true, false);
  } else if (doubleDoor) {
    addBox(g, w * 0.48, h, 0.08, -w * 0.25, 0, 0.02, mats.woodAged, true, true);
    addBox(g, w * 0.48, h, 0.08, w * 0.25, 0, 0.02, mats.woodAged, true, true);
    addBox(g, w * 0.34, h * 0.36, 0.05, -w * 0.25, h * 0.2, 0.05, mats.windowGlass, false, false);
    addBox(g, w * 0.34, h * 0.36, 0.05, w * 0.25, h * 0.2, 0.05, mats.windowGlass, false, false);
    addBox(g, 0.07, 0.18, 0.08, -0.1, -0.08, 0.08, mats.brass, false, false);
    addBox(g, 0.07, 0.18, 0.08, 0.1, -0.08, 0.08, mats.brass, false, false);
  } else {
    addBox(g, w, h, 0.08, 0, 0, 0.02, mats.woodAged, true, true);
    addBox(g, w * 0.62, h * 0.34, 0.05, 0, h * 0.2, 0.05, mats.windowGlass, false, false);
    addBox(g, 0.08, 0.08, 0.09, w * 0.34, -0.1, 0.08, mats.brass, false, false);
  }
  parent.add(g);
}

/** Builds a wooden porch roof + posts + simple knee braces extending forward on +Z. */
function addPorch(
  parent: THREE.Object3D,
  width: number,
  depth: number,
  deckY: number,
  roofY: number,
  posts: number,
  mats: MaterialLibrary,
  roofMat: THREE.Material,
  addBalustrade = false,
): void {
  const g = new THREE.Group();
  // Deck platform
  addBox(g, width, Math.max(0.22, deckY), depth, 0, deckY * 0.5, depth * 0.5, mats.woodBoardwalk);
  // Sloped porch roof
  const roof = addBox(g, width + 0.4, 0.16, depth + 0.45, 0, roofY, depth * 0.5 + 0.12, roofMat);
  roof.rotation.x = 0.18;
  // Front fascia board
  addBox(g, width + 0.45, 0.22, 0.1, 0, roofY - 0.16, depth + 0.28, mats.woodDark);
  // Exposed carpentry rafter tails projecting beneath front fascia
  const rafterCount = Math.max(5, Math.floor(width / 1.45));
  for (let i = 0; i < rafterCount; i++) {
    const rx = -width * 0.46 + (i / (rafterCount - 1)) * width * 0.92;
    addBox(g, 0.09, 0.12, depth + 0.36, rx, roofY - 0.14, depth * 0.5 + 0.08, mats.woodDark, false, false);
  }
  // Low front wooden steps if elevated
  if (deckY > 0.2) {
    addBox(g, Math.min(2.8, width * 0.32), deckY * 0.55, 0.45, 0, deckY * 0.275, depth + 0.22, mats.woodBoardwalk);
  }

  // Support posts
  const postH = roofY - deckY - 0.18;
  for (let i = 0; i < posts; i++) {
    const px = posts === 1 ? 0 : -width * 0.46 + (i / (posts - 1)) * width * 0.92;
    addBox(g, 0.19, postH, 0.19, px, deckY + postH * 0.5, depth - 0.22, mats.woodDark);
    // Decorative cap
    addBox(g, 0.28, 0.12, 0.28, px, deckY + postH - 0.06, depth - 0.22, mats.woodRaw);
    // Diagonal knee braces along X
    const braceL = addBox(g, 0.52, 0.1, 0.1, px - 0.22, deckY + postH - 0.28, depth - 0.22, mats.woodDark);
    braceL.rotation.z = Math.PI * 0.25;
    const braceR = addBox(g, 0.52, 0.1, 0.1, px + 0.22, deckY + postH - 0.28, depth - 0.22, mats.woodDark);
    braceR.rotation.z = -Math.PI * 0.25;
  }

  if (addBalustrade) {
    // Upper railing
    const railH = 0.92;
    addBox(g, width * 0.92, 0.09, 0.12, 0, deckY + railH, depth - 0.22, mats.woodDark);
    addBox(g, width * 0.92, 0.08, 0.1, 0, deckY + 0.14, depth - 0.22, mats.woodDark);
    const balCount = Math.max(8, Math.floor(width * 2.2));
    for (let i = 0; i <= balCount; i++) {
      const bx = -width * 0.44 + (i / balCount) * width * 0.88;
      addBox(g, 0.055, railH - 0.14, 0.055, bx, deckY + railH * 0.5, depth - 0.22, mats.woodRaw, false, false);
    }
  }
  parent.add(g);
}

/** Adds a pitched gable roof prism extruded along X or Z. */
function addGableRoof(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  yBase: number,
  mat: THREE.Material,
  gableWallMat: THREE.Material,
  overhang = 0.45,
): void {
  const shape = new THREE.Shape();
  shape.moveTo(-d * 0.5 - overhang, -0.05);
  shape.lineTo(0, h);
  shape.lineTo(d * 0.5 + overhang, -0.05);
  shape.lineTo(d * 0.5 + overhang, 0.1);
  shape.lineTo(0, h + 0.18);
  shape.lineTo(-d * 0.5 - overhang, 0.1);
  shape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: w + overhang * 2, bevelEnabled: false });
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.translate(-(w + overhang * 2) * 0.5, yBase, 0);
  const roofMesh = new THREE.Mesh(roofGeo, mat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  parent.add(roofMesh);

  // Fill gable triangular end walls
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-d * 0.5, 0);
  wallShape.lineTo(0, h);
  wallShape.lineTo(d * 0.5, 0);
  wallShape.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: w - 0.04, bevelEnabled: false });
  wallGeo.rotateY(Math.PI / 2);
  wallGeo.translate(-(w - 0.04) * 0.5, yBase, 0);
  const wallMesh = new THREE.Mesh(wallGeo, gableWallMat);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  parent.add(wallMesh);

  // Subtle ridge cap beam along the apex for crisp architectural silhouette
  addBox(parent, w + overhang * 2 + 0.08, 0.18, 0.28, 0, yBase + h + 0.14, 0, mat, true, true);
}

/** Places a building cleanly on the terrain heightfield. */
function placeOnGround(obj: THREE.Object3D, x: number, z: number, rotY: number): void {
  obj.position.set(x, getGroundHeightAt(x, z), z);
  obj.rotation.y = rotY;
}

function addBaseAoSkirt(
  parent: THREE.Object3D,
  w: number,
  d: number,
  mat: THREE.Material,
): void {
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.2, d + 2.2), mat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = 0.04;
  skirt.renderOrder = 1;
  parent.add(skirt);
}

/** Builds a classic 1- or 2-story Western false-front commercial building. */
function buildFalseFrontBuilding(
  name: string,
  opts: {
    w: number;
    d: number;
    stories: 1 | 2;
    wallMat: THREE.Material;
    trimMat: THREE.Material;
    roofMat: THREE.Material;
    signTitle: string;
    signSub?: string;
    signBg?: string;
    awningMat?: THREE.Material;
    lit?: boolean;
    balcony?: boolean;
    batwing?: boolean;
    chimney?: boolean;
    parapetExtra?: number;
  },
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const { w, d, stories } = opts;
  const floorH = 3.8;
  const bodyH = stories * floorH;
  const foundH = 0.36;

  addBaseAoSkirt(g, w, d, mats.baseAoSkirt);
  // Stone foundation
  addBox(g, w + 0.28, foundH, d + 0.28, 0, foundH * 0.5, 0, mats.stoneFoundation);
  // Main building box
  addBox(g, w, bodyH, d, 0, foundH + bodyH * 0.5, 0, opts.wallMat);
  // Slight rear sloped roof hidden behind false front
  const roof = addBox(g, w + 0.5, 0.22, d + 0.7, 0, foundH + bodyH + 0.15, -0.1, opts.roofMat);
  roof.rotation.x = -0.08;

  // False-front parapet facade
  const parapetH = (opts.parapetExtra ?? 1.45) + 0.6;
  addBox(g, w + 0.12, parapetH, 0.42, 0, foundH + bodyH + parapetH * 0.5 - 0.1, d * 0.5 - 0.12, opts.wallMat);
  // Stepped decorative crown cornice with subtle dentil trim brackets
  const topY = foundH + bodyH + parapetH - 0.1;
  addBox(g, w + 0.68, 0.32, 0.76, 0, topY, d * 0.5 + 0.04, opts.trimMat);
  const dentilCount = Math.max(6, Math.floor(w / 1.15));
  for (let i = 0; i < dentilCount; i++) {
    const dx = -w * 0.46 + (i / (dentilCount - 1)) * w * 0.92;
    addBox(g, 0.24, 0.2, 0.24, dx, topY - 0.24, d * 0.5 + 0.26, opts.trimMat, false, false);
  }
  addBox(g, w * 0.48, 0.55, 0.52, 0, topY + 0.35, d * 0.5 - 0.08, opts.wallMat);
  addBox(g, w * 0.58, 0.22, 0.7, 0, topY + 0.68, d * 0.5 - 0.02, opts.trimMat);

  // Corner pilasters
  for (const sx of [-1, 1]) {
    addBox(g, 0.32, bodyH + parapetH * 0.7, 0.26, sx * (w * 0.5 - 0.08), foundH + (bodyH + parapetH * 0.7) * 0.5, d * 0.5 + 0.04, opts.trimMat);
  }

  // Painted wooden signboard
  const signW = Math.min(w * 0.84, 9.2);
  const signH = 1.45;
  const signMat = mats.createSignMaterial(opts.signTitle, opts.signSub, opts.signBg);
  addBox(g, signW, signH, 0.14, 0, foundH + bodyH + parapetH * 0.46, d * 0.5 + 0.16, signMat, true, false);

  // Ground floor storefront door + large display windows
  addDoor(g, 1.9, 2.55, 0, foundH + 1.28, d * 0.5 + 0.02, mats, !opts.batwing && w > 10, opts.batwing);
  const winOffset = w * 0.28;
  addWindow(g, 2.2, 2.0, -winOffset, foundH + 1.75, d * 0.5 + 0.03, mats, opts.lit);
  addWindow(g, 2.2, 2.0, winOffset, foundH + 1.75, d * 0.5 + 0.03, mats, opts.lit);

  // Front porch or canvas awning
  if (opts.awningMat) {
    const aw = addBox(g, w - 0.6, 0.08, 2.4, 0, foundH + 3.25, d * 0.5 + 1.15, opts.awningMat);
    aw.rotation.x = 0.34;
    addBox(g, w - 0.6, 0.28, 0.08, 0, foundH + 2.8, d * 0.5 + 2.25, opts.awningMat);
  } else {
    addPorch(g, w + 0.2, 2.6, 0.22, foundH + 3.55, w > 13 ? 4 : 3, mats, opts.roofMat, false);
  }

  // Upper story windows & optional balcony
  if (stories === 2) {
    const uY = foundH + floorH + 1.85;
    const cols = Math.max(3, Math.floor(w / 3.4));
    for (let i = 0; i < cols; i++) {
      const wx = -w * 0.36 + (i / (cols - 1)) * w * 0.72;
      addWindow(g, 1.25, 1.95, wx, uY, d * 0.5 + 0.03, mats, opts.lit && i % 2 === 0);
    }
    if (opts.balcony) {
      addPorch(g, w * 0.94, 2.3, foundH + 3.58, foundH + 7.25, 4, mats, opts.roofMat, true);
    }
    // Side windows
    for (const sx of [-1, 1]) {
      for (const sz of [-d * 0.24, d * 0.2]) {
        const w1 = new THREE.Group();
        w1.position.set(sx * (w * 0.5 + 0.03), uY, sz);
        w1.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        addWindow(w1, 1.15, 1.75, 0, 0, 0, mats, false);
        g.add(w1);
      }
    }
  }

  // Back door & rear service window
  const rear = new THREE.Group();
  rear.position.set(0, 0, -d * 0.5 - 0.03);
  rear.rotation.y = Math.PI;
  addDoor(rear, 1.2, 2.2, -w * 0.2, foundH + 1.1, 0, mats);
  addWindow(rear, 1.2, 1.3, w * 0.2, foundH + 1.6, 0, mats);
  g.add(rear);

  if (opts.chimney) {
    addBox(g, 0.95, 2.4, 0.95, w * 0.32, foundH + bodyH + 1.0, -d * 0.28, mats.brickRed);
    addBox(g, 1.18, 0.22, 1.18, w * 0.32, foundH + bodyH + 2.25, -d * 0.28, mats.sandstone);
  }

  return g;
}

/** First National Bank of Blackwater — 1920s red-brick & dressed limestone landmark. */
function buildBankBuilding(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'First_National_Bank';
  const w = 16.5;
  const d = 14.5;
  const h = 9.4;
  const foundH = 0.55;

  addBaseAoSkirt(g, w, d, mats.baseAoSkirt);
  // Heavy limestone base plinth
  addBox(g, w + 0.6, foundH, d + 0.6, 0, foundH * 0.5, 0, mats.sandstone);
  // Brick main hall
  addBox(g, w, h, d, 0, foundH + h * 0.5, 0, mats.brickRed);
  // Limestone belt course & projecting entablature cornice
  addBox(g, w + 0.35, 0.38, d + 0.35, 0, foundH + 4.4, 0, mats.sandstone);
  addBox(g, w + 0.78, 0.56, d + 0.78, 0, foundH + h + 0.18, 0, mats.sandstone);
  addBox(g, w + 0.2, 1.05, d + 0.2, 0, foundH + h + 0.92, 0, mats.brickRed);
  addBox(g, w + 0.5, 0.26, d + 0.5, 0, foundH + h + 1.52, 0, mats.sandstone);
  // Flat tar roof
  addBox(g, w - 0.5, 0.25, d - 0.5, 0, foundH + h + 0.35, 0, mats.shingleSlate);

  // Classical stone pediment on front facade
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-4.8, 0);
  pedShape.lineTo(0, 1.85);
  pedShape.lineTo(4.8, 0);
  pedShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 0.7, bevelEnabled: false });
  pedGeo.translate(0, foundH + h + 1.6, d * 0.5 - 0.25);
  const pedMesh = new THREE.Mesh(pedGeo, mats.sandstone);
  pedMesh.castShadow = true;
  g.add(pedMesh);

  // Four classical limestone pilasters framing the front
  for (const px of [-6.8, -2.9, 2.9, 6.8]) {
    addBox(g, 0.85, h - 0.2, 0.52, px, foundH + h * 0.5, d * 0.5 + 0.2, mats.sandstone);
    addBox(g, 1.12, 0.42, 0.72, px, foundH + 0.25, d * 0.5 + 0.25, mats.sandstone);
    addBox(g, 1.15, 0.38, 0.74, px, foundH + h - 0.22, d * 0.5 + 0.26, mats.sandstone);
  }

  // Front steps & grand double entrance
  addBox(g, 5.8, 0.26, 1.8, 0, 0.13, d * 0.5 + 0.85, mats.sandstone);
  addBox(g, 5.2, 0.26, 1.2, 0, 0.39, d * 0.5 + 0.55, mats.sandstone);
  addDoor(g, 2.4, 3.15, 0, foundH + 1.58, d * 0.5 + 0.04, mats, true, false);
  // Brass bank sign plaque
  const bankSign = mats.createSignMaterial('FIRST NATIONAL BANK', 'BLACKWATER COUNTY · EST. 1906', '#211c17', '#e7cf93', '#c49b4f');
  addBox(g, 8.2, 1.22, 0.14, 0, foundH + 5.38, d * 0.5 + 0.28, bankSign, true, false);

  // Barred ground-floor bank windows
  addWindow(g, 1.9, 2.55, -4.85, foundH + 2.1, d * 0.5 + 0.04, mats, true, true);
  addWindow(g, 1.9, 2.55, 4.85, foundH + 2.1, d * 0.5 + 0.04, mats, true, true);
  // Tall upper arched-feel windows
  for (const wx of [-4.85, 0, 4.85]) {
    addWindow(g, 1.65, 2.4, wx, foundH + 7.2, d * 0.5 + 0.04, mats, false, false);
  }
  // Side windows
  for (const sx of [-1, 1]) {
    for (const sz of [-3.6, 0, 3.6]) {
      const sg = new THREE.Group();
      sg.position.set(sx * (w * 0.5 + 0.04), 0, sz);
      sg.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      addWindow(sg, 1.5, 2.2, 0, foundH + 2.1, 0, mats, false, true);
      addWindow(sg, 1.4, 2.0, 0, foundH + 6.9, 0, mats, false, false);
      g.add(sg);
    }
  }
  // Ornamental parapet clock medallion (simple round brass bezel)
  const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.18, 16), mats.brass);
  clockRim.rotation.x = Math.PI / 2;
  clockRim.position.set(0, foundH + h + 2.25, d * 0.5 + 0.45);
  g.add(clockRim);
  const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.2, 16), mats.crossbuckWhite);
  clockFace.rotation.x = Math.PI / 2;
  clockFace.position.set(0, foundH + h + 2.25, d * 0.5 + 0.46);
  g.add(clockFace);

  return g;
}

/** Grand 3-story Hotel Blackwater with wrap-around veranda and rooftop water cistern. */
function buildGrandHotel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Hotel_Blackwater';
  const w = 22.0;
  const d = 15.0;
  const h = 11.4;
  const foundH = 0.42;

  addBaseAoSkirt(g, w, d, mats.baseAoSkirt);
  addBox(g, w + 0.4, foundH, d + 0.4, 0, foundH * 0.5, 0, mats.stoneFoundation);
  addBox(g, w, h, d, 0, foundH + h * 0.5, 0, mats.clapboardCream);
  // Subtle brick lower ground story
  addBox(g, w + 0.14, 3.85, d + 0.14, 0, foundH + 1.92, 0, mats.brickBrown);
  // Corner trim boards
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.34, h, 0.34, sx * (w * 0.5 + 0.04), foundH + h * 0.5, sz * (d * 0.5 + 0.04), mats.woodDark);
    }
  }
  // Steep hipped / pitched mansard-inspired shingle roof
  addGableRoof(g, w, 2.8, d, foundH + h, mats.shingleSlate, mats.clapboardCream, 0.65);

  // Two brick chimneys
  addBox(g, 1.1, 3.6, 1.1, -w * 0.34, foundH + h + 1.8, -d * 0.18, mats.brickRed);
  addBox(g, 1.1, 3.6, 1.1, w * 0.34, foundH + h + 1.8, d * 0.18, mats.brickRed);

  // Double-decker front veranda & upper balcony
  addPorch(g, w + 0.3, 3.0, 0.24, foundH + 3.72, 6, mats, mats.shingleDark, false);
  addPorch(g, w + 0.3, 2.7, foundH + 3.82, foundH + 7.45, 6, mats, mats.shingleDark, true);

  // Entrance & signage
  addDoor(g, 2.3, 2.75, 0, foundH + 1.38, d * 0.5 + 0.09, mats, true, false);
  const signMat = mats.createSignMaterial('HOTEL BLACKWATER', 'ROOMS · DINING · BATHS', '#261d14', '#f2e3c2', '#c8a359');
  addBox(g, 9.8, 1.35, 0.15, 0, foundH + 7.85, d * 0.5 + 2.72, signMat, true, false);

  // Windows across 3 stories
  const xs = [-8.4, -4.8, -1.6, 1.6, 4.8, 8.4];
  for (let row = 0; row < 3; row++) {
    const wy = foundH + 1.9 + row * 3.75;
    for (const wx of xs) {
      if (row === 0 && Math.abs(wx) < 2.2) continue;
      addWindow(g, 1.3, 2.05, wx, wy, d * 0.5 + (row === 0 ? 0.08 : 0.03), mats, row === 0 || (row === 1 && Math.abs(wx) === 4.8));
    }
  }
  // Side facade windows
  for (const sx of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      for (const sz of [-4.4, 0, 4.4]) {
        const sg = new THREE.Group();
        sg.position.set(sx * (w * 0.5 + (row === 0 ? 0.08 : 0.03)), foundH + 1.9 + row * 3.75, sz);
        sg.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        addWindow(sg, 1.2, 1.85, 0, 0, 0, mats, false);
        g.add(sg);
      }
    }
  }

  // Dormer vents on roof facing Main Street
  for (const dx of [-5.8, 0, 5.8]) {
    addBox(g, 2.0, 1.45, 2.2, dx, foundH + h + 0.9, d * 0.34, mats.clapboardCream);
    addBox(g, 2.35, 0.22, 2.5, dx, foundH + h + 1.65, d * 0.34, mats.shingleSlate);
    addWindow(g, 0.95, 1.0, dx, foundH + h + 0.88, d * 0.34 + 1.12, mats, false);
  }

  return g;
}

/** Sheriff's Office & Stone Jail Wing with bell cupola. */
function buildSheriffOffice(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Sheriff_Office_And_Jail';

  // Main wooden sheriff office
  const officeW = 10.5;
  const officeD = 9.5;
  const officeH = 4.4;
  addBaseAoSkirt(g, 17.5, 9.8, mats.baseAoSkirt);
  addBox(g, officeW + 0.3, 0.35, officeD + 0.3, -2.5, 0.175, 0, mats.stoneFoundation);
  addBox(g, officeW, officeH, officeD, -2.5, 0.35 + officeH * 0.5, 0, mats.clapboardWhite);
  addGableRoof(g, officeW, 2.1, officeD, 0.35 + officeH, mats.shingleDark, mats.clapboardWhite, 0.45);
  addPorch(g, officeW + 0.1, 2.5, 0.22, 3.65, 3, mats, mats.shingleDark, false);
  addDoor(g, 1.45, 2.45, -2.5, 0.35 + 1.22, officeD * 0.5 + 0.03, mats);
  addWindow(g, 1.45, 1.65, -5.6, 0.35 + 1.8, officeD * 0.5 + 0.03, mats, true);
  addWindow(g, 1.45, 1.65, 0.6, 0.35 + 1.8, officeD * 0.5 + 0.03, mats, true);

  const sheriffSign = mats.createSignMaterial('SHERIFF', 'BLACKWATER COUNTY JAIL', '#2b2218', '#f2e6cb', '#c2a055');
  addBox(g, 6.8, 1.15, 0.14, -2.5, 4.35, officeD * 0.5 + 0.25, sheriffSign, true, false);

  // Small wooden bell cupola on ridge
  addBox(g, 1.6, 1.4, 1.6, -2.5, 6.85, 0, mats.clapboardWhite);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.25, 4), mats.shingleSlate);
  spire.rotation.y = Math.PI / 4;
  spire.position.set(-2.5, 8.15, 0);
  spire.castShadow = true;
  g.add(spire);

  // Heavy sandstone jail wing on right side
  const jailW = 6.2;
  const jailD = 8.4;
  const jailH = 4.2;
  addBox(g, jailW, jailH, jailD, 5.7, 0.35 + jailH * 0.5, -0.4, mats.sandstone);
  addBox(g, jailW + 0.4, 0.38, jailD + 0.4, 5.7, 0.35 + jailH + 0.12, -0.4, mats.stoneFoundation);
  addBox(g, jailW + 0.2, 0.35, 0.35, 5.7, 0.175, -0.4 + jailD * 0.5, mats.stoneFoundation);
  // Barred cell windows
  addWindow(g, 1.25, 1.0, 5.7, 2.75, -0.4 + jailD * 0.5 + 0.04, mats, false, true);
  const sideJail = new THREE.Group();
  sideJail.position.set(5.7 + jailW * 0.5 + 0.04, 2.75, -0.4);
  sideJail.rotation.y = Math.PI / 2;
  addWindow(sideJail, 1.25, 1.0, -1.6, 0, 0, mats, false, true);
  addWindow(sideJail, 1.25, 1.0, 1.6, 0, 0, mats, false, true);
  g.add(sideJail);

  // Flagless timber flagpole outside
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 9.2, 8), mats.woodRaw);
  pole.position.set(4.5, 4.6, 6.2);
  pole.castShadow = true;
  g.add(pole);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mats.brass);
  finial.position.set(4.5, 9.25, 6.2);
  g.add(finial);

  return g;
}

/** Open-front Blacksmith & Wagonwright forge shed. */
function buildBlacksmith(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Blacksmith_Forge';
  const w = 13;
  const d = 10;
  const h = 4.2;

  addBaseAoSkirt(g, w, d, mats.baseAoSkirt);
  addBox(g, w, 0.28, d, 0, 0.14, 0, mats.stoneFoundation);
  // Three enclosed walls (open facing +Z)
  addBox(g, w, h, 0.32, 0, 0.28 + h * 0.5, -d * 0.5 + 0.16, mats.woodAged);
  addBox(g, 0.32, h, d, -w * 0.5 + 0.16, 0.28 + h * 0.5, 0, mats.woodAged);
  addBox(g, 0.32, h, d, w * 0.5 - 0.16, 0.28 + h * 0.5, 0, mats.woodAged);
  // Front roof posts
  for (const px of [-w * 0.45, -1.8, 1.8, w * 0.45]) {
    addBox(g, 0.26, h, 0.26, px, 0.28 + h * 0.5, d * 0.5 - 0.2, mats.woodDark);
  }
  addGableRoof(g, w, 2.3, d, 0.28 + h, mats.corrugatedRust, mats.woodAged, 0.65);

  // Heavy stone chimney & forge hearth
  addBox(g, 2.6, 1.25, 2.2, -3.6, 0.9, -2.5, mats.stoneFoundation);
  addBox(g, 1.35, 7.6, 1.35, -3.6, 3.8, -3.2, mats.stoneFoundation);
  // Faint ember bed
  addBox(g, 1.2, 0.25, 0.95, -3.6, 1.56, -2.4, mats.windowAmber, false, false);
  // Iron anvil block
  addBox(g, 0.55, 0.65, 0.55, 0, 0.6, 0.5, mats.woodDark);
  addBox(g, 0.85, 0.34, 0.35, 0, 1.05, 0.5, mats.ironBlack);

  // Signboard over open front bay
  const sign = mats.createSignMaterial('BLACKSMITH & WAGONWRIGHT', 'SHOEING · FORGING · REPAIRS', '#261e18', '#e6dac4', '#9e7c4d');
  addBox(g, 8.6, 1.15, 0.14, 0, 4.95, d * 0.5 + 0.1, sign, true, false);

  // Spare wagon wheels leaning outside
  for (let i = 0; i < 3; i++) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 8, 16), mats.woodRaw);
    wheel.position.set(4.5 + i * 0.42, 0.68, d * 0.5 + 0.5);
    wheel.rotation.y = 0.25 + i * 0.1;
    wheel.rotation.x = -0.18;
    wheel.castShadow = true;
    g.add(wheel);
  }

  return g;
}

/** 1926 Frontier Chapel / Church on the western lane. */
function buildFrontierChapel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Blackwater_Chapel';
  const w = 9.6;
  const d = 17.0;
  const h = 5.4;

  addBaseAoSkirt(g, w, d + 2.4, mats.baseAoSkirt);
  addBox(g, w + 0.4, 0.42, d + 0.4, 0, 0.21, 0, mats.stoneFoundation);
  addBox(g, w, h, d, 0, 0.42 + h * 0.5, 0, mats.clapboardWhite);
  // Roof rotated along Z (long axis)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w * 0.5 - 0.55, 0);
  roofShape.lineTo(0, 3.6);
  roofShape.lineTo(w * 0.5 + 0.55, 0);
  roofShape.lineTo(w * 0.5 + 0.55, 0.18);
  roofShape.lineTo(0, 3.78);
  roofShape.lineTo(-w * 0.5 - 0.55, 0.18);
  roofShape.closePath();
  const rGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d + 1.0, bevelEnabled: false });
  rGeo.translate(0, 0.42 + h, -(d + 1.0) * 0.5);
  const rMesh = new THREE.Mesh(rGeo, mats.shingleSlate);
  rMesh.castShadow = true;
  rMesh.receiveShadow = true;
  g.add(rMesh);

  // Fill front & back gable walls
  const wgShape = new THREE.Shape();
  wgShape.moveTo(-w * 0.5, 0);
  wgShape.lineTo(0, 3.6);
  wgShape.lineTo(w * 0.5, 0);
  wgShape.closePath();
  const wgGeo = new THREE.ExtrudeGeometry(wgShape, { depth: d - 0.04, bevelEnabled: false });
  wgGeo.translate(0, 0.42 + h, -(d - 0.04) * 0.5);
  const wgMesh = new THREE.Mesh(wgGeo, mats.clapboardWhite);
  wgMesh.castShadow = true;
  g.add(wgMesh);

  // Tall narrow front bell tower & pointed steeple
  addBox(g, 3.2, 10.6, 3.2, 0, 5.72, d * 0.5 + 0.65, mats.clapboardWhite);
  addBox(g, 3.55, 0.25, 3.55, 0, 11.05, d * 0.5 + 0.65, mats.woodDark);
  // Open belfry louvers
  addBox(g, 2.35, 2.4, 2.35, 0, 12.3, d * 0.5 + 0.65, mats.clapboardWhite);
  addBox(g, 1.5, 1.4, 2.45, 0, 12.35, d * 0.5 + 0.65, mats.windowDark);
  addBox(g, 2.45, 1.4, 1.5, 0, 12.35, d * 0.5 + 0.65, mats.windowDark);
  const steeple = new THREE.Mesh(new THREE.ConeGeometry(1.95, 5.2, 4), mats.shingleSlate);
  steeple.rotation.y = Math.PI / 4;
  steeple.position.set(0, 16.05, d * 0.5 + 0.65);
  steeple.castShadow = true;
  g.add(steeple);

  // Simple timber cross finial
  addBox(g, 0.14, 1.4, 0.14, 0, 19.1, d * 0.5 + 0.65, mats.brass);
  addBox(g, 0.72, 0.14, 0.14, 0, 19.35, d * 0.5 + 0.65, mats.brass);

  // Entry stairs & double door
  addBox(g, 3.8, 0.24, 1.6, 0, 0.12, d * 0.5 + 2.8, mats.woodBoardwalk);
  addBox(g, 3.4, 0.22, 1.0, 0, 0.34, d * 0.5 + 2.5, mats.woodBoardwalk);
  addDoor(g, 1.8, 2.75, 0, 0.42 + 1.38, d * 0.5 + 2.28, mats, true);

  // Tall side nave windows
  for (const sx of [-1, 1]) {
    for (const sz of [-5.2, -1.6, 2.0, 5.4]) {
      const sg = new THREE.Group();
      sg.position.set(sx * (w * 0.5 + 0.03), 0.42 + 2.9, sz);
      sg.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      addWindow(sg, 1.15, 2.85, 0, 0, 0, mats, true);
      g.add(sg);
    }
  }

  return g;
}

/** Builds a charming 1920s frontier residential house or cottage. */
export function buildFrontierHouse(
  name: string,
  opts: {
    w: number;
    d: number;
    wallMat: THREE.Material;
    roofMat: THREE.Material;
    stories?: 1 | 2;
    hasPorch?: boolean;
    hasFence?: boolean;
    shedSide?: -1 | 1 | 0;
  },
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const stories = opts.stories ?? 1;
  const h = stories === 2 ? 6.2 : 3.4;
  const foundH = 0.36;

  addBaseAoSkirt(g, opts.w, opts.d, mats.baseAoSkirt);
  addBox(g, opts.w + 0.25, foundH, opts.d + 0.25, 0, foundH * 0.5, 0, mats.stoneFoundation);
  addBox(g, opts.w, h, opts.d, 0, foundH + h * 0.5, 0, opts.wallMat);
  // Vertical corner trim pilasters so houses never look like bare boxes
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(g, 0.22, h + 0.06, 0.22, sx * (opts.w * 0.5 - 0.02), foundH + h * 0.5, sz * (opts.d * 0.5 - 0.02), mats.woodDark, true, false);
    }
  }
  addGableRoof(g, opts.w, stories === 2 ? 2.4 : 2.1, opts.d, foundH + h, opts.roofMat, opts.wallMat, 0.42);

  // Brick chimney with sandstone cap & metal flue pipe
  addBox(g, 0.82, 2.5, 0.82, opts.w * 0.3, foundH + h + 1.35, -opts.d * 0.16, mats.brickRed);
  addBox(g, 1.02, 0.18, 1.02, opts.w * 0.3, foundH + h + 2.65, -opts.d * 0.16, mats.sandstone);
  const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.5, 8), mats.ironBlack);
  flue.position.set(opts.w * 0.3, foundH + h + 2.95, -opts.d * 0.16);
  g.add(flue);

  // Door & shuttered windows
  addDoor(g, 1.15, 2.25, 0, foundH + 1.12, opts.d * 0.5 + 0.03, mats);
  addWindow(g, 1.25, 1.45, -opts.w * 0.29, foundH + 1.65, opts.d * 0.5 + 0.03, mats, false, false, true);
  addWindow(g, 1.25, 1.45, opts.w * 0.29, foundH + 1.65, opts.d * 0.5 + 0.03, mats, false, false, true);
  if (stories === 2) {
    addWindow(g, 1.15, 1.4, -opts.w * 0.26, foundH + 4.7, opts.d * 0.5 + 0.03, mats, false, false, true);
    addWindow(g, 1.15, 1.4, opts.w * 0.26, foundH + 4.7, opts.d * 0.5 + 0.03, mats, false, false, true);
  }
  for (const sx of [-1, 1]) {
    const sg = new THREE.Group();
    sg.position.set(sx * (opts.w * 0.5 + 0.03), foundH + 1.65, 0);
    sg.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    addWindow(sg, 1.2, 1.35, -opts.d * 0.2, 0, 0, mats, false, false, true);
    addWindow(sg, 1.2, 1.35, opts.d * 0.2, 0, 0, mats, false, false, true);
    g.add(sg);
  }

  if (opts.hasPorch !== false) {
    addPorch(g, opts.w * 0.92, 2.2, 0.22, foundH + 2.95, 3, mats, opts.roofMat, false);
  }

  // Optional backyard woodshed
  if (opts.shedSide) {
    addBox(g, 3.0, 2.35, 2.4, opts.shedSide * (opts.w * 0.5 + 2.8), 1.18, -opts.d * 0.5 - 1.5, mats.woodAged);
    const sr = addBox(g, 3.3, 0.14, 2.8, opts.shedSide * (opts.w * 0.5 + 2.8), 2.45, -opts.d * 0.5 - 1.5, mats.corrugatedRust);
    sr.rotation.x = 0.14;
  }

  // Optional neat whitewashed yard fence
  if (opts.hasFence) {
    const fw = opts.w + 4.6;
    const fz = opts.d * 0.5 + 3.8;
    const fPostCount = 8;
    for (let i = 0; i <= fPostCount; i++) {
      const fx = -fw * 0.5 + (i / fPostCount) * fw;
      if (Math.abs(fx) < 1.0) continue; // front gate gap
      addBox(g, 0.14, 0.95, 0.14, fx, 0.475, fz, mats.clapboardWhite, true, false);
    }
    addBox(g, fw * 0.5 - 1.0, 0.08, 0.07, -fw * 0.25 - 0.5, 0.78, fz, mats.clapboardWhite, false, false);
    addBox(g, fw * 0.5 - 1.0, 0.08, 0.07, fw * 0.25 + 0.5, 0.78, fz, mats.clapboardWhite, false, false);
    addBox(g, fw * 0.5 - 1.0, 0.08, 0.07, -fw * 0.25 - 0.5, 0.34, fz, mats.clapboardWhite, false, false);
    addBox(g, fw * 0.5 - 1.0, 0.08, 0.07, fw * 0.25 + 0.5, 0.34, fz, mats.clapboardWhite, false, false);
    for (const sx of [-1, 1]) {
      const depthF = opts.d + 4.4;
      addBox(g, 0.07, 0.08, depthF, sx * fw * 0.5, 0.78, fz - depthF * 0.5, mats.clapboardWhite, false, false);
      addBox(g, 0.07, 0.08, depthF, sx * fw * 0.5, 0.34, fz - depthF * 0.5, mats.clapboardWhite, false, false);
      for (let i = 1; i <= 5; i++) {
        addBox(g, 0.14, 0.95, 0.14, sx * fw * 0.5, 0.475, fz - (i / 5) * depthF, mats.clapboardWhite, true, false);
      }
    }
  }

  return g;
}

/** Builds continuous raised wooden boardwalks lining Main Street & Town Plaza. */
function buildBoardwalks(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Main_Street_Boardwalks';
  const bh = WORLD_CONFIG.boardwalkHeight;
  const bw = WORLD_CONFIG.boardwalkWidth;

  const stretches: Array<[number, number, number]> = [
    // North side of Main Street (west block, center Saloon+Bank block, east Hotel+Assay block)
    [-58, -8.8, 36],
    [-4, -8.8, 44],
    [54, -8.8, 42],
    // South side of Main Street (Blacksmith+Sheriff block, Livery block, Apothecary+Gazette block)
    [-58, 8.8, 36],
    [14, 8.8, 17],
    [56, 8.8, 42],
  ];
  for (const [cx, cz, len] of stretches) {
    const gy = getGroundHeightAt(cx, cz);
    addBox(g, len, bh, bw, cx, gy + bh * 0.5, cz, mats.woodBoardwalk);
    // Curb edge beam
    addBox(g, len, 0.1, 0.18, cx, gy + bh - 0.05, cz + (cz < 0 ? bw * 0.5 : -bw * 0.5), mats.woodDark);
  }
  return g;
}

/** Town Square / Courthouse Green with stone-rimmed well & timber canopy. */
function buildTownPlaza(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Town_Plaza';
  const cx = -11;
  const cz = 18.5;
  const gy = getGroundHeightAt(cx, cz);
  g.position.set(cx, gy, cz);

  // Subtle flagstone plaza pad
  addBox(g, 20, 0.12, 16, 0, 0.06, 0, mats.sandstone, false, true);
  // Central stone well ring
  const wellOuter = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.88, 1.05, 12), mats.stoneFoundation);
  wellOuter.position.set(0, 0.6, 0);
  wellOuter.castShadow = true;
  wellOuter.receiveShadow = true;
  g.add(wellOuter);
  const wellWater = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 0.1, 12), mats.waterTrough);
  wellWater.position.set(0, 0.92, 0);
  g.add(wellWater);

  // Timber well canopy
  addBox(g, 0.18, 2.55, 0.18, -1.55, 1.9, 0, mats.woodDark);
  addBox(g, 0.18, 2.55, 0.18, 1.55, 1.9, 0, mats.woodDark);
  addBox(g, 3.2, 0.14, 0.14, 0, 2.15, 0, mats.ironBlack);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.65, 1.35, 4), mats.shingleDark);
  canopy.rotation.y = Math.PI / 4;
  canopy.position.set(0, 3.8, 0);
  canopy.castShadow = true;
  g.add(canopy);

  // Four simple wooden park benches around the well
  const benchOffsets: Array<[number, number, number]> = [
    [0, -4.5, 0],
    [0, 4.5, Math.PI],
    [-5.8, 0, Math.PI / 2],
    [5.8, 0, -Math.PI / 2],
  ];
  for (const [bx, bz, ry] of benchOffsets) {
    const bg = new THREE.Group();
    bg.position.set(bx, 0.12, bz);
    bg.rotation.y = ry;
    addBox(bg, 2.4, 0.1, 0.56, 0, 0.48, 0, mats.woodRaw);
    addBox(bg, 2.4, 0.42, 0.08, 0, 0.8, -0.24, mats.woodRaw);
    addBox(bg, 0.1, 0.48, 0.5, -1.0, 0.24, 0, mats.ironBlack);
    addBox(bg, 0.1, 0.48, 0.5, 1.0, 0.24, 0, mats.ironBlack);
    g.add(bg);
  }

  return g;
}

/** Assembles the entire commercial core, civic landmarks, chapel, and residential streets. */
export function buildTownArchitecture(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Blackwater_Architecture';

  group.add(buildBoardwalks(mats));
  group.add(buildTownPlaza(mats));

  // === NORTH SIDE OF MAIN STREET (facing South, rotY = 0) ===
  const telegraph = buildFalseFrontBuilding(
    'Telegraph_And_Post_Office',
    {
      w: 11.2,
      d: 10.5,
      stories: 1,
      wallMat: mats.clapboardSage,
      trimMat: mats.woodDark,
      roofMat: mats.shingleDark,
      signTitle: 'TELEGRAPH & POST',
      signSub: 'WESTERN DISPATCH · 1926',
      awningMat: mats.canvasAwningCream,
      chimney: true,
    },
    mats,
  );
  placeOnGround(telegraph, -68, -16.8, 0);
  group.add(telegraph);

  const generalStore = buildFalseFrontBuilding(
    'General_Store',
    {
      w: 15.0,
      d: 13.0,
      stories: 2,
      wallMat: mats.clapboardWhite,
      trimMat: mats.woodDark,
      roofMat: mats.shingleBrown,
      signTitle: 'HENDERSON & SONS',
      signSub: 'GENERAL MERCHANDISE · EST. 1898',
      signBg: '#273026',
      awningMat: mats.canvasAwningGreen,
      lit: true,
      chimney: true,
      parapetExtra: 1.75,
    },
    mats,
  );
  placeOnGround(generalStore, -48, -18.0, 0);
  group.add(generalStore);

  const saloon = buildFalseFrontBuilding(
    'Silver_Spur_Saloon',
    {
      w: 16.5,
      d: 14.5,
      stories: 2,
      wallMat: mats.clapboardCedar,
      trimMat: mats.woodDark,
      roofMat: mats.shingleDark,
      signTitle: 'SILVER SPUR SALOON',
      signSub: 'BILLIARDS · LODGING · ESTABLISHED 1894',
      signBg: '#361a14',
      lit: true,
      balcony: true,
      batwing: true,
      chimney: true,
      parapetExtra: 2.15,
    },
    mats,
  );
  placeOnGround(saloon, -18, -18.5, 0);
  group.add(saloon);

  const bank = buildBankBuilding(mats);
  placeOnGround(bank, 6.5, -18.6, 0);
  group.add(bank);

  const hotel = buildGrandHotel(mats);
  placeOnGround(hotel, 45, -18.8, 0);
  group.add(hotel);

  const assayBarber = buildFalseFrontBuilding(
    'Assay_And_Barber_Shop',
    {
      w: 11.8,
      d: 11.2,
      stories: 1,
      wallMat: mats.clapboardBlue,
      trimMat: mats.clapboardWhite,
      roofMat: mats.shingleSlate,
      signTitle: 'ASSAY & BARBER',
      signSub: 'MINING CLAIMS · FINE GROOMING',
      signBg: '#222b33',
      awningMat: mats.canvasAwningRed,
    },
    mats,
  );
  placeOnGround(assayBarber, 68, -17.2, 0);
  group.add(assayBarber);

  // === SOUTH SIDE OF MAIN STREET (facing North, rotY = PI) ===
  const blacksmith = buildBlacksmith(mats);
  placeOnGround(blacksmith, -68, 17.5, Math.PI);
  group.add(blacksmith);

  const sheriff = buildSheriffOffice(mats);
  placeOnGround(sheriff, -46, 17.2, Math.PI);
  group.add(sheriff);

  const liveryFront = buildFalseFrontBuilding(
    'Livery_And_Feed_Mercantile',
    {
      w: 14.5,
      d: 11.5,
      stories: 1,
      wallMat: mats.clapboardOchre,
      trimMat: mats.woodDark,
      roofMat: mats.corrugatedRust,
      signTitle: 'LIVERY & FEED',
      signSub: 'STABLES · TACK · GRAIN COURTYARD',
      signBg: '#322414',
      chimney: false,
      parapetExtra: 1.55,
    },
    mats,
  );
  placeOnGround(liveryFront, 14, 17.5, Math.PI);
  group.add(liveryFront);

  const apothecary = buildFalseFrontBuilding(
    'Apothecary_And_Tailor',
    {
      w: 13.8,
      d: 12.2,
      stories: 2,
      wallMat: mats.clapboardWhite,
      trimMat: mats.woodDark,
      roofMat: mats.shingleBrown,
      signTitle: 'APOTHECARY & TAILOR',
      signSub: 'REMEDIES · DRY GOODS · 1926',
      signBg: '#23282e',
      awningMat: mats.canvasAwningGreen,
      chimney: true,
    },
    mats,
  );
  placeOnGround(apothecary, 46, 18.0, Math.PI);
  group.add(apothecary);

  const gazette = buildFalseFrontBuilding(
    'Blackwater_Gazette',
    {
      w: 12.4,
      d: 11.8,
      stories: 2,
      wallMat: mats.brickBrown,
      trimMat: mats.sandstone,
      roofMat: mats.shingleSlate,
      signTitle: 'BLACKWATER GAZETTE',
      signSub: 'DAILY PRINT · COUNTY RECORD',
      signBg: '#241e19',
      awningMat: mats.canvasAwningCream,
      lit: true,
      chimney: true,
    },
    mats,
  );
  placeOnGround(gazette, 67, 17.8, Math.PI);
  group.add(gazette);

  // === FRONTIER CHAPEL (quiet western knoll facing East) ===
  const chapel = buildFrontierChapel(mats);
  placeOnGround(chapel, -106, 40, Math.PI / 2);
  group.add(chapel);

  // === RESIDENTIAL HOUSES (South Avenue & West Lane) ===
  const houses: Array<{
    name: string;
    x: number;
    z: number;
    rot: number;
    w: number;
    d: number;
    wall: THREE.Material;
    roof: THREE.Material;
    stories?: 1 | 2;
    fence?: boolean;
    shed?: -1 | 1 | 0;
  }> = [
    { name: 'House_West_01', x: -64, z: 62, rot: 0, w: 9.2, d: 8.0, wall: mats.clapboardSage, roof: mats.shingleBrown, fence: true, shed: -1 },
    { name: 'House_West_02', x: -46, z: 62, rot: 0, w: 8.6, d: 7.8, wall: mats.clapboardWhite, roof: mats.shingleDark, stories: 2, fence: true },
    { name: 'House_South_01', x: -68, z: 90, rot: Math.PI, w: 9.4, d: 8.2, wall: mats.clapboardOchre, roof: mats.shingleDark, fence: true, shed: 1 },
    { name: 'House_South_02', x: -46, z: 90, rot: Math.PI, w: 10.0, d: 8.4, wall: mats.clapboardBlue, roof: mats.shingleSlate, stories: 2, fence: true },
    { name: 'House_South_03', x: -16, z: 90, rot: Math.PI, w: 9.0, d: 7.8, wall: mats.clapboardCream, roof: mats.shingleBrown, fence: true, shed: -1 },
    { name: 'House_South_04', x: 8, z: 90, rot: Math.PI, w: 9.8, d: 8.6, wall: mats.clapboardWhite, roof: mats.shingleSlate, stories: 2, fence: true },
    { name: 'House_South_05', x: 34, z: 90, rot: Math.PI, w: 8.8, d: 7.6, wall: mats.clapboardSage, roof: mats.shingleBrown, fence: true },
    { name: 'House_South_06', x: 58, z: 90, rot: Math.PI, w: 9.6, d: 8.2, wall: mats.clapboardCedar, roof: mats.shingleDark, fence: true, shed: 1 },
    { name: 'House_East_01', x: 64, z: 62, rot: 0, w: 9.2, d: 7.8, wall: mats.clapboardCream, roof: mats.shingleSlate, fence: true },
    { name: 'House_West_Lane', x: -102, z: 66, rot: Math.PI / 2, w: 8.8, d: 7.8, wall: mats.clapboardWhite, roof: mats.shingleBrown, fence: true },
  ];

  for (const h of houses) {
    const house = buildFrontierHouse(
      h.name,
      {
        w: h.w,
        d: h.d,
        wallMat: h.wall,
        roofMat: h.roof,
        stories: h.stories,
        hasFence: h.fence,
        shedSide: h.shed,
      },
      mats,
    );
    placeOnGround(house, h.x, h.z, h.rot);
    group.add(house);
  }

  return group;
}
