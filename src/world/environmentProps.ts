import * as THREE from 'three';
import {
  WORLD_CONFIG,
  createSeededRandom,
  isInExclusionZone,
  isNearRailway,
  isOnRoad,
  getCreekCenterX,
  getRiverCenterX,
} from './worldConfig';
import { getGroundHeightAt } from './terrain';
import type { MaterialLibrary } from './materials';

/**
 * Realistic instanced botanical & geological environment props for Blackwater County (1926):
 * - Ponderosa Pines: tapered bark trunks + 22 layered arched alpha-cutout pine bough cards
 * - Cottonwoods & Golden Aspens: forked branching bark trunks + multi-angled leaf spray crowns
 * - Silvery Sagebrush: crossed gnarled woody twig & leaf spray cards
 * - Prairie Grass: 3-plane arched alpha-cutout grass & seedhead tufts
 * - Riparian Reeds & Cattails hugging the muddy river and creek shorelines
 * - Smoothly subdivided, noise-displaced sandstone & wet river boulders (NO low-poly facets!)
 * Every category renders via GPU InstancedMesh (tiny draw call count for Intel integrated graphics).
 */

export interface EnvironmentPropsHandle {
  group: THREE.Group;
  detailGroups: THREE.Object3D[];
}

function appendQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  normalHint: THREE.Vector3,
): void {
  const base = positions.length / 3;
  positions.push(
    p0.x, p0.y, p0.z,
    p1.x, p1.y, p1.z,
    p2.x, p2.y, p2.z,
    p3.x, p3.y, p3.z,
  );
  for (let i = 0; i < 4; i++) {
    normals.push(normalHint.x, normalHint.y, normalHint.z);
  }
  uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
  indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
}

/**
 * Builds a feathered multi-whorl Ponderosa Pine canopy from 22 curved, drooping
 * alpha-cutout pine bough cards radiating around the trunk. Upward-biased normals
 * yield lush soft sun-to-shade transitions across the whole tree crown!
 */
function makePineCanopyGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rand = createSeededRandom(7101);

  const whorls: Array<{ y: number; len: number; width: number; count: number; droop: number }> = [
    { y: 5.0, len: 4.5, width: 3.1, count: 5, droop: 1.55 },
    { y: 7.4, len: 4.0, width: 2.8, count: 5, droop: 1.25 },
    { y: 9.8, len: 3.3, width: 2.4, count: 4, droop: 0.9 },
    { y: 12.1, len: 2.5, width: 1.9, count: 4, droop: 0.55 },
    { y: 14.1, len: 1.8, width: 1.5, count: 3, droop: 0.25 },
  ];

  for (let wi = 0; wi < whorls.length; wi++) {
    const w = whorls[wi];
    const phase = wi * 0.62;
    for (let i = 0; i < w.count; i++) {
      const ang = phase + (i / w.count) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const tx = -sin;
      const tz = cos;

      const boughLen = w.len * (0.86 + rand() * 0.26);
      const hw = w.width * 0.5;
      const yBase = w.y + (rand() - 0.5) * 0.45;
      const droop = w.droop * (0.85 + rand() * 0.3);

      // 2-segment arched bough card so needles droop naturally at the tip
      const midR = boughLen * 0.54;
      const midY = yBase - droop * 0.22;
      const tipR = boughLen;
      const tipY = yBase - droop;

      const p0 = new THREE.Vector3(-tx * hw * 0.52, yBase, -tz * hw * 0.52);
      const p1 = new THREE.Vector3(tx * hw * 0.52, yBase, tz * hw * 0.52);
      const pm0 = new THREE.Vector3(cos * midR - tx * hw, midY, sin * midR - tz * hw);
      const pm1 = new THREE.Vector3(cos * midR + tx * hw, midY, sin * midR + tz * hw);
      const pt0 = new THREE.Vector3(cos * tipR - tx * hw * 0.72, tipY, sin * tipR - tz * hw * 0.72);
      const pt1 = new THREE.Vector3(cos * tipR + tx * hw * 0.72, tipY, sin * tipR + tz * hw * 0.72);

      // Upward-blended radial normal softens harsh dark card undersides
      const nrm = new THREE.Vector3(cos * 0.45, 0.85, sin * 0.45).normalize();

      const b = positions.length / 3;
      positions.push(
        p0.x, p0.y, p0.z,
        p1.x, p1.y, p1.z,
        pm0.x, pm0.y, pm0.z,
        pm1.x, pm1.y, pm1.z,
        pt0.x, pt0.y, pt0.z,
        pt1.x, pt1.y, pt1.z,
      );
      for (let k = 0; k < 6; k++) normals.push(nrm.x, nrm.y, nrm.z);
      uvs.push(0, 0, 1, 0, 0, 0.55, 1, 0.55, 0, 1, 1, 1);
      indices.push(
        b, b + 1, b + 2, b + 1, b + 3, b + 2,
        b + 2, b + 3, b + 4, b + 3, b + 5, b + 4,
      );
    }
  }

  // Vertical crossed spire leader spray at the very apex
  for (const ang of [0, Math.PI / 2]) {
    const c = Math.cos(ang) * 1.15;
    const s = Math.sin(ang) * 1.15;
    const nrm = new THREE.Vector3(-Math.sin(ang) * 0.4, 0.9, Math.cos(ang) * 0.4).normalize();
    appendQuad(
      positions,
      normals,
      uvs,
      indices,
      new THREE.Vector3(-c, 13.5, -s),
      new THREE.Vector3(c, 13.5, s),
      new THREE.Vector3(-c * 0.72, 16.9, -s * 0.72),
      new THREE.Vector3(c * 0.72, 16.9, s * 0.72),
      nrm,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Merges multiple tapered cylinder branches into a single branching cottonwood trunk mesh. */
function makeCottonwoodTrunkGeo(): THREE.BufferGeometry {
  const parts: Array<{ rTop: number; rBot: number; h: number; x: number; y: number; z: number; rx: number; rz: number }> = [
    { rTop: 0.28, rBot: 0.52, h: 4.8, x: 0, y: 2.3, z: 0, rx: 0.04, rz: -0.02 },
    { rTop: 0.14, rBot: 0.24, h: 3.6, x: 0.85, y: 5.5, z: 0.25, rx: 0.18, rz: -0.52 },
    { rTop: 0.13, rBot: 0.22, h: 3.4, x: -0.82, y: 5.3, z: -0.35, rx: -0.22, rz: 0.5 },
    { rTop: 0.12, rBot: 0.2, h: 3.1, x: 0.15, y: 5.7, z: -0.9, rx: -0.55, rz: -0.1 },
    { rTop: 0.11, rBot: 0.19, h: 2.8, x: -0.25, y: 5.8, z: 0.82, rx: 0.5, rz: 0.14 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  let vOffset = 0;
  for (const p of parts) {
    const cyl = new THREE.CylinderGeometry(p.rTop, p.rBot, p.h, 7, 1);
    euler.set(p.rx, 0, p.rz);
    q.setFromEuler(euler);
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(1, 1, 1));
    const nm = new THREE.Matrix3().getNormalMatrix(m);

    const pos = cyl.attributes.position as THREE.BufferAttribute;
    const norm = cyl.attributes.normal as THREE.BufferAttribute;
    const uv = cyl.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      positions.push(v.x, v.y, v.z);
      n.fromBufferAttribute(norm, i).applyMatrix3(nm).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(uv.getX(i), uv.getY(i));
    }
    const idx = cyl.index!;
    for (let i = 0; i < idx.count; i++) {
      indices.push(idx.getX(i) + vOffset);
    }
    vOffset += pos.count;
    cyl.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a lush billowing Cottonwood/Aspen leaf crown from 11 overlapping
 * angled leaf-spray cards with outward/upward spherical normals so the entire
 * canopy reads as sunlit fluffy foliage instead of flat planes or faceted balls.
 */
function makeCottonwoodCanopyGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rand = createSeededRandom(7202);

  const clusters: Array<[number, number, number, number]> = [
    [0, 7.6, 0, 5.2],
    [1.9, 6.6, 0.8, 4.1],
    [-1.85, 6.5, -0.7, 4.0],
    [0.5, 6.8, -1.9, 3.8],
    [-0.6, 7.0, 1.75, 3.8],
    [0.8, 8.6, -0.5, 3.6],
    [-0.9, 8.4, 0.6, 3.5],
  ];

  const center = new THREE.Vector3(0, 6.8, 0);
  const up = new THREE.Vector3(0, 1, 0);

  for (const [cx, cy, cz, sz] of clusters) {
    const baseYaw = rand() * Math.PI;
    const hw = sz * 0.5;
    // Two crossed tilted leaf spray cards per sub-cluster
    for (let j = 0; j < 2; j++) {
      const yaw = baseYaw + j * (Math.PI * 0.5) + (rand() - 0.5) * 0.3;
      const pitch = (rand() - 0.5) * 0.6;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, (rand() - 0.5) * 0.35));
      const right = new THREE.Vector3(hw, 0, 0).applyQuaternion(q);
      const lift = new THREE.Vector3(0, hw * 0.88, 0).applyQuaternion(q);
      const cVec = new THREE.Vector3(cx, cy, cz);

      const nrm = cVec.clone().sub(center).addScaledVector(up, 1.8).normalize();
      appendQuad(
        positions,
        normals,
        uvs,
        indices,
        cVec.clone().sub(right).sub(lift),
        cVec.clone().add(right).sub(lift),
        cVec.clone().sub(right).add(lift),
        cVec.clone().add(right).add(lift),
        nrm,
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Creates a 3-plane crossed alpha-cutout card tuft (grass, sagebrush, reeds). */
function makeCrossedCardGeo(width: number, height: number, tilt = 0.08): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
  const hw = width * 0.5;
  const nrm = new THREE.Vector3(0, 1, 0);

  for (const ang of angles) {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    appendQuad(
      positions,
      normals,
      uvs,
      indices,
      new THREE.Vector3(-hw * cos, 0, -hw * sin),
      new THREE.Vector3(hw * cos, 0, hw * sin),
      new THREE.Vector3(-hw * cos + tilt * sin, height, -hw * sin - tilt * cos),
      new THREE.Vector3(hw * cos + tilt * sin, height, hw * sin - tilt * cos),
      nrm,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Creates a smoothly subdivided, naturally stratified/eroded boulder mesh (zero low-poly facets). */
function makeNaturalBoulderGeo(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const rand = createSeededRandom(seed);
  const phaseX = rand() * 10;
  const phaseY = rand() * 10;
  const phaseZ = rand() * 10;
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 1.45 + phaseX) * Math.cos(z * 1.35 + phaseZ) * 0.16;
    const n2 = Math.sin(y * 2.8 + phaseY) * 0.1;
    const n3 = Math.cos((x + z) * 2.2 - phaseY) * 0.08;
    const disp = 0.88 + n1 + n2 + n3;
    // Slight natural sedimentary flattening on bottom/top
    const yFlatten = y < 0 ? 0.62 : 0.82;
    pos.setXYZ(i, x * disp, y * disp * yFlatten, z * disp);
  }
  geo.computeVertexNormals();
  return geo;
}

function addLampPost(parent: THREE.Object3D, x: number, z: number, mats: MaterialLibrary): void {
  const g = new THREE.Group();
  g.position.set(x, getGroundHeightAt(x, z), z);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.65, 10), mats.ironBlack);
  base.position.y = 0.325;
  base.castShadow = true;
  g.add(base);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 3.6, 10), mats.ironBlack);
  post.position.y = 2.4;
  post.castShadow = true;
  g.add(post);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.14, 10), mats.brass);
  collar.position.y = 4.12;
  g.add(collar);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.36), mats.lampGlow);
  head.position.y = 4.38;
  g.add(head);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.28, 4), mats.ironBlack);
  cap.rotation.y = Math.PI / 4;
  cap.position.y = 4.74;
  g.add(cap);
  parent.add(g);
}

function addHitchingRail(parent: THREE.Object3D, x: number, z: number, rotY: number, mats: MaterialLibrary): void {
  const g = new THREE.Group();
  g.position.set(x, getGroundHeightAt(x, z), z);
  g.rotation.y = rotY;
  const postGeo = new THREE.CylinderGeometry(0.075, 0.09, 1.15, 8);
  for (const px of [-1.6, 1.6]) {
    const p = new THREE.Mesh(postGeo, mats.woodDark);
    p.position.set(px, 0.575, 0);
    p.castShadow = true;
    g.add(p);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), mats.woodRaw);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 1.0;
  bar.castShadow = true;
  g.add(bar);
  parent.add(g);
}

function addBarrelCluster(parent: THREE.Object3D, x: number, z: number, mats: MaterialLibrary): void {
  const g = new THREE.Group();
  g.position.set(x, getGroundHeightAt(x, z) + WORLD_CONFIG.boardwalkHeight, z);
  const bGeo = new THREE.CylinderGeometry(0.31, 0.34, 0.92, 12);
  const hoopGeo = new THREE.TorusGeometry(0.33, 0.018, 6, 14);
  for (const [bx, bz] of [[0, 0], [0.72, 0.14]] as Array<[number, number]>) {
    const b = new THREE.Mesh(bGeo, mats.barrelWood);
    b.position.set(bx, 0.46, bz);
    b.castShadow = true;
    g.add(b);
    for (const hy of [0.22, 0.72]) {
      const hoop = new THREE.Mesh(hoopGeo, mats.ironBlack);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(bx, hy, bz);
      g.add(hoop);
    }
  }
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.72, 0.75), mats.crateWood);
  crate.position.set(-0.78, 0.36, 0.1);
  crate.rotation.y = 0.22;
  crate.castShadow = true;
  g.add(crate);
  parent.add(g);
}

function buildTelegraphLine(
  points: Array<[number, number]>,
  mats: MaterialLibrary,
  wireMat: THREE.LineBasicMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const poleH = 8.4;
  const crossOffsets = [-0.95, 0.95];
  const tops: THREE.Vector3[] = [];

  for (const [x, z] of points) {
    const gy = getGroundHeightAt(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, poleH, 8), mats.woodDark);
    pole.position.set(x, gy + poleH * 0.5, z);
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.3), mats.woodRaw);
    arm.position.set(x, gy + poleH - 0.65, z);
    g.add(arm);

    for (const oz of crossOffsets) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 6), mats.windowGlass);
      ins.position.set(x, gy + poleH - 0.5, z + oz);
      g.add(ins);
    }

    tops.push(new THREE.Vector3(x, gy + poleH - 0.52, z));
  }

  for (let i = 0; i < tops.length - 1; i++) {
    const a = tops[i];
    const b = tops[i + 1];
    for (const czOff of crossOffsets) {
      const curvePts: THREE.Vector3[] = [];
      const steps = 6;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        curvePts.push(
          new THREE.Vector3(
            a.x + (b.x - a.x) * t,
            a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 0.72,
            a.z + (b.z - a.z) * t + czOff,
          ),
        );
      }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curvePts), wireMat));
    }
  }
  return g;
}

function buildInstancedNature(mats: MaterialLibrary): {
  group: THREE.Group;
  detailGroups: THREE.Object3D[];
} {
  const g = new THREE.Group();
  g.name = 'Frontier_Vegetation_And_Rocks';
  const detailGroups: THREE.Object3D[] = [];
  const rand = createSeededRandom(WORLD_CONFIG.seed + 77);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 1) Detailed Ponderosa Pine Forests (2 draw calls total: bark trunk + feathered bough whorls!)
  const maxPines = 1320;
  const pineData: Array<{ x: number; y: number; z: number; s: number; ry: number; tilt: number; shade: number }> = [];
  for (let i = 0; i < 8200 && pineData.length < maxPines; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = i < 3200 ? 178 + Math.pow(rand(), 0.72) * 860 : 650 + rand() * 1950;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getGroundHeightAt(x, z);
    if (y > 245 || y < -0.9) continue;
    if (isInExclusionZone(x, z, 10) || isOnRoad(x, z, 7.5) || isNearRailway(x, z, 12)) continue;
    if (Math.abs(x - getRiverCenterX(z)) < 58) continue;
    if (Math.abs(x - getCreekCenterX(z)) < 14 && z > -60 && z < 480) continue;
    pineData.push({
      x,
      y,
      z,
      s: 0.92 + rand() * 1.24,
      ry: rand() * Math.PI * 2,
      tilt: (rand() - 0.5) * 0.08,
      shade: rand(),
    });
  }

  const pCount = pineData.length;
  const pineTrunkGeo = new THREE.CylinderGeometry(0.14, 0.44, 14.5, 8);
  const pineCanopyGeo = makePineCanopyGeo();

  const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, mats.barkPine, pCount);
  const pineCanopyInst = new THREE.InstancedMesh(pineCanopyGeo, mats.pineFoliage, pCount);
  pineTrunkInst.castShadow = true;
  pineCanopyInst.castShadow = true;
  pineCanopyInst.receiveShadow = true;

  // Gentle warm/cool tinting multipliers so painted needle texture stays bright & organic
  const pTintCool = new THREE.Color('#dbe8dc');
  const pTintWarm = new THREE.Color('#eef0d2');
  for (let i = 0; i < pCount; i++) {
    const p = pineData[i];
    dummy.position.set(p.x, p.y + 7.1 * p.s, p.z);
    dummy.rotation.set(p.tilt, p.ry, p.tilt * 0.5);
    dummy.scale.set(p.s, p.s, p.s);
    dummy.updateMatrix();
    pineTrunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.set(p.s, p.s * (0.94 + p.shade * 0.16), p.s);
    dummy.updateMatrix();
    pineCanopyInst.setMatrixAt(i, dummy.matrix);

    color.copy(pTintCool).lerp(pTintWarm, p.shade);
    color.multiplyScalar(0.84 + p.shade * 0.24);
    pineCanopyInst.setColorAt(i, color);
  }
  [pineTrunkInst, pineCanopyInst].forEach((im) => {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    g.add(im);
  });

  // 2) Branching Cottonwoods & Golden Aspens (2 draw calls total!)
  const cwCoords: Array<[number, number, number]> = [
    [-19.5, 13.5, 1.05], [-3.0, 14.0, 1.15], [-19.0, 25.0, 0.96], [-2.5, 25.0, 1.02],
    [-22.5, -45, 1.1], [20.5, -44, 1.0], [98, -28, 1.12], [126, -28, 1.12],
    [-76, 62, 0.92], [-55, 62, 0.98], [-37, 65, 1.08], [-1, 86, 1.12],
    [22, 86, 0.96], [46, 86, 1.04], [74, 86, 1.1], [-116, 30, 1.2], [-115, 52, 1.12],
    [-96, 51, 0.9], [122, 18, 1.15], [140, 16, 1.05], [-128, 102, 1.15], [122, -120, 1.05],
    [-72, 152, 1.1], [-32, 156, 1.15], [22, 156, 1.06], [88, 156, 1.12], [134, 156, 1.05],
  ];
  for (let z = -1500; z <= 1500; z += 36) {
    const rx = getRiverCenterX(z);
    for (const side of [-1, 1]) {
      const cx = rx + side * (50 + rand() * 26);
      const cz = z + (rand() - 0.5) * 18;
      if (isOnRoad(cx, cz, 8) || isNearRailway(cx, cz, 12)) continue;
      cwCoords.push([cx, cz, 1.08 + rand() * 0.72]);
    }
  }
  for (let z = -20; z <= 420; z += 30) {
    cwCoords.push([getCreekCenterX(z) + (rand() > 0.5 ? 12 : -12), z, 0.98 + rand() * 0.48]);
  }

  const cwCount = cwCoords.length;
  const cwTrunkGeo = makeCottonwoodTrunkGeo();
  const cwCanopyGeo = makeCottonwoodCanopyGeo();
  const cwTrunkInst = new THREE.InstancedMesh(cwTrunkGeo, mats.barkCottonwood, cwCount);
  const cwCanopyInst = new THREE.InstancedMesh(cwCanopyGeo, mats.cottonwoodFoliage, cwCount);
  cwTrunkInst.castShadow = true;
  cwCanopyInst.castShadow = true;
  cwCanopyInst.receiveShadow = true;

  const cwTintGreen = new THREE.Color('#c8dda6');
  const cwTintGold = new THREE.Color('#f5d882');
  for (let i = 0; i < cwCount; i++) {
    const [cx, cz, s] = cwCoords[i];
    const gy = getGroundHeightAt(cx, cz);
    const ry = rand() * Math.PI * 2;
    dummy.position.set(cx, gy, cz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(s, s * (0.94 + rand() * 0.14), s);
    dummy.updateMatrix();
    cwTrunkInst.setMatrixAt(i, dummy.matrix);
    cwCanopyInst.setMatrixAt(i, dummy.matrix);

    color.copy(cwTintGreen).lerp(cwTintGold, rand() * 0.72);
    cwCanopyInst.setColorAt(i, color);
  }
  [cwTrunkInst, cwCanopyInst].forEach((im) => {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    g.add(im);
  });

  // 3) Smoothly displaced wet river cobble boulders lining Blackwater River banks
  const wetRocksMax = 280;
  const wetGeo = makeNaturalBoulderGeo(1.35, 801);
  const wetInst = new THREE.InstancedMesh(wetGeo, mats.wetRiverRock, wetRocksMax);
  wetInst.receiveShadow = true;
  wetInst.castShadow = false;
  let wetCount = 0;
  for (let i = 0; i < wetRocksMax; i++) {
    const z = -1550 + rand() * 3100;
    const rx = getRiverCenterX(z);
    const side = i % 2 === 0 ? -1 : 1;
    const x = rx + side * (36 + rand() * 14);
    const gy = getGroundHeightAt(x, z);
    if (isOnRoad(x, z, 6.5) || isNearRailway(x, z, 9)) continue;
    const s = 0.6 + rand() * 1.65;
    dummy.position.set(x, Math.max(-2.75, gy) + 0.12 * s, z);
    dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
    dummy.scale.set(s * 1.28, s * 0.62, s * 1.05);
    dummy.updateMatrix();
    wetInst.setMatrixAt(wetCount++, dummy.matrix);
  }
  wetInst.count = wetCount;
  wetInst.instanceMatrix.needsUpdate = true;
  wetInst.computeBoundingSphere();
  g.add(wetInst);

  // 4) Riparian cattails & river reeds hugging muddy shorelines (LOD-culled)
  const reedMax = 480;
  const reedGeo = makeCrossedCardGeo(1.85, 2.35, 0.18);
  const reedInst = new THREE.InstancedMesh(reedGeo, mats.riverReeds, reedMax);
  let placedReeds = 0;
  for (let i = 0; i < reedMax; i++) {
    const isCreek = i > 360;
    const z = isCreek ? -20 + rand() * 440 : -1450 + rand() * 2900;
    const side = rand() > 0.5 ? 1 : -1;
    const x = isCreek
      ? getCreekCenterX(z) + side * (7 + rand() * 3.8)
      : getRiverCenterX(z) + side * (38 + rand() * 9.5);
    if (isOnRoad(x, z, 6) || isNearRailway(x, z, 10)) continue;
    const gy = getGroundHeightAt(x, z);
    const s = 0.78 + rand() * 0.72;
    dummy.position.set(x, Math.max(isCreek ? -1.9 : -2.6, gy) - 0.08, z);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    reedInst.setMatrixAt(placedReeds++, dummy.matrix);
  }
  reedInst.count = placedReeds;
  reedInst.instanceMatrix.needsUpdate = true;
  reedInst.computeBoundingSphere();
  g.add(reedInst);
  detailGroups.push(reedInst);

  // 5) Alpha-cutout silvery sagebrush twig clusters (LOD-culled above high altitude)
  const bushCount = 720;
  const bushGeo = makeCrossedCardGeo(2.3, 1.55, 0.14);
  const bushInst = new THREE.InstancedMesh(bushGeo, mats.sagebrush, bushCount);
  bushInst.receiveShadow = true;
  const sColorA = new THREE.Color('#dbe2cb');
  const sColorB = new THREE.Color('#f0ebd2');
  let placedBushes = 0;
  for (let attempt = 0; attempt < 4600 && placedBushes < bushCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const radius = 128 + Math.pow(rand(), 0.74) * 1180;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isInExclusionZone(x, z, 4) || isOnRoad(x, z, 4.5) || isNearRailway(x, z, 8)) continue;
    if (Math.abs(x - getRiverCenterX(z)) < 48) continue;
    const gy = getGroundHeightAt(x, z);
    if (gy > 105 || gy < -1.0) continue;
    const s = 0.72 + rand() * 1.15;
    dummy.position.set(x, gy - 0.08, z);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(s * 1.15, s * 0.9, s * 1.15);
    dummy.updateMatrix();
    bushInst.setMatrixAt(placedBushes, dummy.matrix);
    color.copy(sColorA).lerp(sColorB, rand());
    bushInst.setColorAt(placedBushes, color);
    placedBushes++;
  }
  bushInst.count = placedBushes;
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  g.add(bushInst);
  detailGroups.push(bushInst);

  // 6) Graceful arched alpha-cutout prairie grass tufts (LOD-culled at high altitude)
  const grassCount = 1650;
  const grassGeo = makeCrossedCardGeo(1.75, 1.08, 0.16);
  const grassInst = new THREE.InstancedMesh(grassGeo, mats.dryGrass, grassCount);
  const gColA = new THREE.Color('#dbd4a4');
  const gColB = new THREE.Color('#f4e6b4');
  let placedGrass = 0;
  for (let attempt = 0; attempt < 5600 && placedGrass < grassCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const radius = 82 + Math.pow(rand(), 0.76) * 620;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isInExclusionZone(x, z, 2) || isOnRoad(x, z, 2.5) || isNearRailway(x, z, 6)) continue;
    if (Math.abs(x - getRiverCenterX(z)) < 45) continue;
    const gy = getGroundHeightAt(x, z);
    if (gy > 45 || gy < -0.95) continue;
    const s = 0.78 + rand() * 0.98;
    dummy.position.set(x, gy - 0.04, z);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placedGrass, dummy.matrix);
    color.copy(gColA).lerp(gColB, rand());
    grassInst.setColorAt(placedGrass, color);
    placedGrass++;
  }
  grassInst.count = placedGrass;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  g.add(grassInst);
  detailGroups.push(grassInst);

  // 7) Natural noise-displaced stratified sandstone & granite outcrops (zero low-poly facets!)
  const rockCount = 380;
  const rockGeo = makeNaturalBoulderGeo(2.0, 809);
  const rockInst = new THREE.InstancedMesh(rockGeo, mats.rockSandstone, rockCount);
  rockInst.receiveShadow = true;
  let placedRocks = 0;
  for (let attempt = 0; attempt < 2600 && placedRocks < rockCount; attempt++) {
    const angle = rand() * Math.PI * 2;
    const radius = 158 + rand() * 2100;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isInExclusionZone(x, z, 8) || isOnRoad(x, z, 6.5) || isNearRailway(x, z, 10)) continue;
    const gy = getGroundHeightAt(x, z);
    if (gy < -2.0) continue;
    const s = 0.85 + rand() * 4.2;
    dummy.position.set(x, gy + 0.16 * s, z);
    dummy.rotation.set((rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35);
    dummy.scale.set(s * (0.95 + rand() * 0.65), s * (0.55 + rand() * 0.42), s * (0.9 + rand() * 0.55));
    dummy.updateMatrix();
    rockInst.setMatrixAt(placedRocks, dummy.matrix);
    placedRocks++;
  }
  rockInst.count = placedRocks;
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  g.add(rockInst);

  return { group: g, detailGroups };
}

export function buildEnvironmentProps(mats: MaterialLibrary): EnvironmentPropsHandle {
  const group = new THREE.Group();
  group.name = 'Props_And_Nature';

  const lampXs = [-162, -138, -112, -74, -52, -30, -8, 18, 42, 66, 98, 128, 156];
  for (const lx of lampXs) {
    addLampPost(group, lx, -7.2, mats);
    if (Math.abs(lx - 14) > 5 && lx < 95) {
      addLampPost(group, lx, 7.2, mats);
    }
  }
  for (const dx of [-16, 0, 16, 102, 122]) {
    addLampPost(group, dx, dx < 50 ? -43.5 : -6.5, mats);
  }

  const hitchSpots: Array<[number, number]> = [
    [-112, -7.3], [-64, -7.3], [-44, -7.3], [-21, -7.3], [36, -7.3],
    [-154, 7.3], [-44, 7.3], [14, 7.3], [50, 7.3],
  ];
  for (const [hx, hz] of hitchSpots) {
    addHitchingRail(group, hx, hz, 0, mats);
  }

  for (const [cx, cz] of [
    [-122, -9.2], [-53, -9.2], [-25, -9.2], [53, -9.2], [-56, 9.2], [38, 9.2], [62, 9.2],
  ] as Array<[number, number]>) {
    addBarrelCluster(group, cx, cz, mats);
  }

  const wireMat = new THREE.LineBasicMaterial({ color: '#2b2622' });
  const mainPoles: Array<[number, number]> = [
    [-340, 26], [-265, 14], [-195, -8], [-150, -11], [-84, -10.5],
    [-40, -10.5], [24, -10.5], [78, -10.5], [140, -8], [210, 8], [285, 24], [360, 42],
  ];
  group.add(buildTelegraphLine(mainPoles, mats, wireMat));

  const railPoles: Array<[number, number]> = [];
  for (let x = -720; x <= 720; x += 60) {
    railPoles.push([x, WORLD_CONFIG.railZ - 7.0]);
  }
  group.add(buildTelegraphLine(railPoles, mats, wireMat));

  const { group: natureGroup, detailGroups } = buildInstancedNature(mats);
  group.add(natureGroup);

  return { group, detailGroups };
}
