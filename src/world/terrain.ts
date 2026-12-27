import * as THREE from 'three';
import {
  WORLD_CONFIG,
  ROAD_SEGMENTS,
  distanceToSegment,
  fbm2D,
  getCreekCenterX,
  getRiverCenterX,
} from './worldConfig';
import type { MaterialLibrary } from './materials';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Dual-scale elevation field spanning 8,500m × 8,500m (72.25 km², ~50× Phase 03).
 * Preserves the flat basin of original Blackwater County and extends naturally
 * into rolling valleys, mesa terraces, deep Blackwater River channel, canyons,
 * timbered foothills, and soaring snow-dusted alpine peaks along the outer rim.
 */
export function getGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  // Preserve completely flat basin for core town, expanded neighborhoods, and rail yard
  const townFlat = smoothstep(195, 360, dist);

  // Flat pads around major town expansions & outlying county settlements (farms, sawmill, trading post)
  let settlementFlat = 1.0;
  const pads: Array<[number, number, number, number]> = [
    [22, 305, 175, 290],    // Southside Township bench
    [355, 20, 155, 265],    // East Terrace Village bench
    [55, -200, 185, 290],   // Northside Railside & Depot Heights bench
    [375, 290, 125, 225],   // Red Creek Cattle Ranch & Village
    [-495, -275, 120, 215], // Whispering Pines Sawmill & Logging Village
    [555, -335, 130, 225],  // High Mesa Farmstead & Village
    [115, 585, 210, 320],   // South Valley Grain Farm & Town
    [-645, 150, 125, 220],  // West River Trading Post & Crossing Town
  ];
  for (let i = 0; i < pads.length; i++) {
    const [px, pz, rIn, rOut] = pads[i];
    const pd = Math.hypot(x - px, z - pz);
    if (pd < rOut) {
      settlementFlat = Math.min(settlementFlat, smoothstep(rIn, rOut, pd));
    }
  }

  // Keep the 3.6 km East–West railway valley cleanly graded across the county
  const railDist = Math.abs(z - WORLD_CONFIG.railZ);
  const railPassMask =
    Math.abs(x) < 1850
      ? Math.abs(x) > 190
        ? smoothstep(20, 95, railDist)
        : 1.0
      : 1.0;

  // Gentle grading along far dirt roads
  let roadMask = 1.0;
  if (dist > 180 && dist < 1100) {
    for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
      const r = ROAD_SEGMENTS[i];
      if (r.kind !== 'dirt') continue;
      const d = distanceToSegment(x, z, r.x1, r.z1, r.x2, r.z2);
      if (d < 28) {
        roadMask = Math.min(roadMask, smoothstep(6, 28, d));
      }
    }
  }

  // Wide meandering Blackwater River valley cutting North–South on the western flank
  const riverX = getRiverCenterX(z);
  const riverDist = Math.abs(x - riverX);
  const riverCut = -6.8 * smoothstep(52, 16, riverDist) * smoothstep(2800, 1600, Math.abs(z));
  const riverFlatMask = smoothstep(38, 120, riverDist);

  // Subtle seasonal western tributary creek near the original Phase 03 bridge
  let creekCut = 0;
  if (z > -65 && z < 520) {
    const cx = getCreekCenterX(z);
    const cd = Math.abs(x - cx);
    creekCut = -2.4 * smoothstep(22, 0, cd) * smoothstep(-65, -10, z) * smoothstep(520, 380, z);
  }

  // Preserve broad rolling metropolitan basin across the 4 × 4 km city (x/z inside ±1,500)
  const metroFlat = smoothstep(1150, 2050, dist);

  // Broad rolling prairie swells across the mid-county (300m–2,200m)
  const midNoise = fbm2D(x * 0.0014 + 3.1, z * 0.0014 - 1.7, 4);
  const rollingHills = Math.pow(midNoise, 1.35) * 92 * townFlat * (0.28 + 0.72 * metroFlat) * riverFlatMask;

  // Dramatic terraced mesas & canyon foothills framing the 4 × 4 km city (1,380m–2,650m)
  const mesaBand = smoothstep(1380, 2380, dist);
  const mesaNoise = fbm2D(x * 0.00085 - 5.2, z * 0.00085 + 2.4, 4);
  const terraced = Math.floor(mesaNoise * 4.2) * 0.16 + mesaNoise * 0.84;
  const mesaHeight = Math.pow(terraced, 1.45) * 195 * mesaBand * Math.max(0.2, railPassMask);

  // Towering outer alpine Sierra-inspired mountain ring (1,950m–4,250m) with domain-warped ridge erosion
  const peakBand = smoothstep(1820, 3820, dist);
  const warpX = fbm2D(x * 0.00045 + 1.9, z * 0.00045 - 4.2, 3) * 420;
  const warpZ = fbm2D(x * 0.00045 - 6.1, z * 0.00045 + 3.4, 3) * 420;
  const ridgeNoise = fbm2D((x + warpX) * 0.00068 + 9.7, (z + warpZ) * 0.00068 - 6.3, 5);
  const ridgeCrest = 1.0 - Math.abs(ridgeNoise * 2.0 - 1.0);
  const subRidge = 1.0 - Math.abs(fbm2D(x * 0.0018 - 2.3, z * 0.0018 + 5.1, 3) * 2.0 - 1.0);
  const alpinePeaks =
    (Math.pow(ridgeCrest, 1.85) * 680 + Math.pow(subRidge, 1.5) * 145) * peakBand;

  const baseTerrain =
    (rollingHills + mesaHeight + alpinePeaks) *
    railPassMask *
    settlementFlat *
    (0.72 + 0.28 * roadMask);

  // Lift North Ridge Lookout slightly so it commands a sweeping county panorama
  const lookoutDist = Math.hypot(x - -255, z - -515);
  const lookoutKnoll = 58 * smoothstep(185, 42, lookoutDist);

  return baseTerrain + lookoutKnoll + riverCut + creekCut;
}

/** Vertex color & subtle AO shading helper shared by inner and outer LOD terrain meshes. */
function populateTerrainMesh(
  geo: THREE.PlaneGeometry,
  yOffset: number,
  isInner: boolean,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const colTownDirt = new THREE.Color('#b69771');
  const colPrairie = new THREE.Color('#9c9565');
  const colDrySage = new THREE.Color('#7f835a');
  const colPineFloor = new THREE.Color('#5a6748');
  const colOchreSlope = new THREE.Color('#9e7955');
  const colRedMesa = new THREE.Color('#8f5e42');
  const colRock = new THREE.Color('#6f6962');
  const colSnowPeak = new THREE.Color('#dcd7ce');
  const colRiverBank = new THREE.Color('#7c7366');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getGroundHeightAt(x, z);

    // Smoothly feather outer mesh below inner 2600m square so zero seam or Z-fighting occurs
    const edgeMax = Math.max(Math.abs(x), Math.abs(z));
    const drop = !isInner ? -1.4 * smoothstep(1335, 1245, edgeMax) : -0.18 * smoothstep(1260, 1300, edgeMax);
    pos.setY(i, y + yOffset + drop);

    const dist = Math.hypot(x, z);
    const patch = fbm2D(x * 0.0085 + 11, z * 0.0085 - 6, 3);
    const micro = fbm2D(x * 0.032 - 3, z * 0.032 + 7, 2);

    // Base valley prairie grass mottled with dry ochre sage & pine meadow tones
    tmp.copy(colPrairie).lerp(colDrySage, smoothstep(0.3, 0.72, patch));
    tmp.lerp(colPineFloor, smoothstep(25, 115, y) * smoothstep(0.35, 0.85, micro) * 0.48);

    // Compacted warm earth around town core
    const townMask = 1 - smoothstep(130, 265, dist);
    tmp.lerp(colTownDirt, townMask * 0.65);

    // Stratification: ochre foothills → red sandstone mesa bands → granite → snow
    tmp.lerp(colOchreSlope, smoothstep(32, 110, y) * 0.74);
    const strata = 0.5 + 0.5 * Math.sin(y * 0.14);
    tmp.lerp(colRedMesa, smoothstep(65, 195, y) * strata * 0.46);
    tmp.lerp(colRock, smoothstep(145, 290, y) * 0.88);
    tmp.lerp(colSnowPeak, smoothstep(340, 520, y) * 0.76);

    // River & creek wet gravel bank + ravine AO darkening
    if (y < -0.4) {
      tmp.lerp(colRiverBank, smoothstep(-0.3, -4.5, y) * 0.88);
    }

    // Subtle darkening along major roads
    if (dist < 1150) {
      for (let r = 0; r < ROAD_SEGMENTS.length; r++) {
        const seg = ROAD_SEGMENTS[r];
        const d = distanceToSegment(x, z, seg.x1, seg.z1, seg.x2, seg.z2);
        if (d < seg.width * 0.9) {
          const blend = 1 - smoothstep(seg.width * 0.4, seg.width * 0.9, d);
          tmp.lerp(colTownDirt, blend * 0.58);
        }
      }
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
}

/**
 * Generates Dual-LOD terrain (8.5 km × 8.5 km = 72.25 km² county + high-density
 * 1.6 km × 1.6 km inner town basin), conforming dirt roads, the wide animated
 * Blackwater River, and the western seasonal creek.
 */
export function buildTerrainAndRoads(materials: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Terrain_And_Roads';

  // 1) High-detail inner valley terrain mesh (1,600m × 1,600m)
  const innerGeo = new THREE.PlaneGeometry(
    WORLD_CONFIG.innerTerrainSize,
    WORLD_CONFIG.innerTerrainSize,
    WORLD_CONFIG.innerTerrainSegments,
    WORLD_CONFIG.innerTerrainSegments,
  );
  innerGeo.rotateX(-Math.PI / 2);
  populateTerrainMesh(innerGeo, 0, true);
  const innerMesh = new THREE.Mesh(innerGeo, materials.terrainGround);
  innerMesh.name = 'Blackwater_Terrain_Inner';
  innerMesh.receiveShadow = true;
  innerMesh.castShadow = false;
  group.add(innerMesh);

  // 2) Vast outer county & mountain horizon mesh (8,500m × 8,500m = 72.25 km²)
  const outerGeo = new THREE.PlaneGeometry(
    WORLD_CONFIG.terrainSize,
    WORLD_CONFIG.terrainSize,
    WORLD_CONFIG.outerTerrainSegments,
    WORLD_CONFIG.outerTerrainSegments,
  );
  outerGeo.rotateX(-Math.PI / 2);
  populateTerrainMesh(outerGeo, 0, false);
  const outerMesh = new THREE.Mesh(outerGeo, materials.terrainDistant);
  outerMesh.name = 'Blackwater_Terrain_Outer';
  outerMesh.receiveShadow = true;
  outerMesh.castShadow = false;
  group.add(outerMesh);

  // 3) Conforming dirt road strips across town and county highways
  const roadsGroup = new THREE.Group();
  roadsGroup.name = 'Road_Network';

  for (const seg of ROAD_SEGMENTS) {
    const dx = seg.x2 - seg.x1;
    const dz = seg.z2 - seg.z1;
    const length = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const samples = Math.max(4, Math.min(48, Math.ceil(length / 10)));
    const width = seg.width;

    if (seg.kind === 'yard') {
      const yardGeo = new THREE.PlaneGeometry(length, width, 4, 2);
      yardGeo.rotateX(-Math.PI / 2);
      const yard = new THREE.Mesh(yardGeo, materials.yardDirt);
      const cx = (seg.x1 + seg.x2) * 0.5;
      const cz = (seg.z1 + seg.z2) * 0.5;
      yard.position.set(cx, getGroundHeightAt(cx, cz) + 0.04, cz);
      yard.name = `Yard_${seg.id}`;
      yard.receiveShadow = true;
      roadsGroup.add(yard);
      continue;
    }

    // Widen slightly so feathered transparent shoulders leave true playable road width
    const featherPad = seg.kind === 'main' ? 1.4 : 2.2;
    const drawWidth = width + featherPad;
    const rGeo = new THREE.PlaneGeometry(drawWidth, length, 4, samples);
    rGeo.rotateX(-Math.PI / 2);
    const rPos = rGeo.attributes.position as THREE.BufferAttribute;
    const cx = (seg.x1 + seg.x2) * 0.5;
    const cz = (seg.z1 + seg.z2) * 0.5;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    for (let i = 0; i < rPos.count; i++) {
      const lx = rPos.getX(i);
      const lz = rPos.getZ(i);
      const wx = cx + lx * cosA + lz * sinA;
      const wz = cz - lx * sinA + lz * cosA;
      const gy = getGroundHeightAt(wx, wz);
      const crown = Math.abs(lx) < width * 0.25 ? 0.06 : 0.018;
      rPos.setY(i, Math.max(gy, -1.0) + crown);
    }
    rGeo.computeVertexNormals();

    const mat = seg.kind === 'main' ? materials.roadMain : materials.roadDirt;
    const mesh = new THREE.Mesh(rGeo, mat);
    mesh.name = `Road_${seg.id}`;
    mesh.position.set(cx, 0, cz);
    mesh.rotation.y = angle;
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    roadsGroup.add(mesh);
  }
  group.add(roadsGroup);

  // 4) Expansive meandering Blackwater River (animated reflective water surface)
  const riverLen = 4400;
  const riverWidth = 98;
  const riverGeo = new THREE.PlaneGeometry(riverWidth, riverLen, 10, 140);
  riverGeo.rotateX(-Math.PI / 2);
  const rvPos = riverGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rvPos.count; i++) {
    const wz = rvPos.getZ(i);
    const rx = getRiverCenterX(wz);
    rvPos.setX(i, rvPos.getX(i) + rx);
    rvPos.setY(i, -2.35);
  }
  riverGeo.computeVertexNormals();
  const riverMesh = new THREE.Mesh(riverGeo, materials.riverWater);
  riverMesh.name = 'Blackwater_River';
  riverMesh.receiveShadow = true;
  group.add(riverMesh);

  // 5) Western seasonal tributary creek beneath the original Phase 03 bridge
  const creekGeo = new THREE.PlaneGeometry(18, 480, 6, 60);
  creekGeo.rotateX(-Math.PI / 2);
  const cPos = creekGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const lz = cPos.getZ(i);
    const wz = lz + 175;
    const cx = getCreekCenterX(wz);
    cPos.setX(i, cPos.getX(i) + cx);
    cPos.setZ(i, wz);
    cPos.setY(i, -1.55);
  }
  creekGeo.computeVertexNormals();
  const creekMesh = new THREE.Mesh(creekGeo, materials.riverWater);
  creekMesh.name = 'Blackwater_Seasonal_Creek';
  creekMesh.receiveShadow = true;
  group.add(creekMesh);

  return group;
}
