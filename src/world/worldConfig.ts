/**
 * Master spatial blueprint & deterministic PRNG for expanded Blackwater County (1926).
 * Area expanded ~50x from the initial 1.44 km² map to 72.25 km² (8,500m × 8,500m).
 * All original Phase 03 landmark coordinates are preserved verbatim.
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface RectBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoadSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  kind: 'main' | 'street' | 'dirt' | 'yard';
}

export interface ViewpointPreset {
  id: string;
  label: string;
  position: [number, number, number];
  lookAt: [number, number, number];
}

export const WORLD_CONFIG = {
  name: 'Blackwater County',
  project: 'The Last Frontier',
  era: 1926,
  seed: 19260417,
  // 50x ground area: 8,500 × 8,500 m = 72.25 km² (previous 1,200 × 1,200 m = 1.44 km²)
  terrainSize: 8500,
  outerTerrainSegments: 236,
  innerTerrainSize: 2600,
  innerTerrainSegments: 216,
  railZ: -62,
  sidingZ: -70,
  railLength: 3600,
  boardwalkHeight: 0.22,
  boardwalkWidth: 3.2,
  mainStreetHalfWidth: 7.0,
} as const;

/** Seeded Mulberry32 PRNG for reproducible layouts and vegetation scattering. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 2D hash returning [0, 1). */
export function hash2D(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Smooth value noise in [0, 1). */
export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Multi-octave fractal Brownian motion in [0, 1). */
export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * valueNoise2D(x * frequency, z * frequency);
    norm += amplitude;
    frequency *= 2.02;
    amplitude *= 0.5;
  }
  return value / norm;
}

/** Canonical road network spanning the town core, expanded blocks, and 72 km² county. */
export const ROAD_SEGMENTS: RoadSegment[] = [
  // === ORIGINAL CORE TOWN ROADS (preserved) ===
  { id: 'main_st', x1: -175, z1: 0, x2: 175, z2: 0, width: 14.0, kind: 'main' },
  { id: 'rail_blvd', x1: -145, z1: -36, x2: 155, z2: -36, width: 9.2, kind: 'street' },
  { id: 'south_ave', x1: -165, z1: 76, x2: 165, z2: 76, width: 8.8, kind: 'street' },
  { id: 'west_st', x1: -82, z1: -102, x2: -82, z2: 152, width: 8.5, kind: 'street' },
  { id: 'oak_ave', x1: -32, z1: -38, x2: -32, z2: 156, width: 7.8, kind: 'street' },
  { id: 'depot_ave', x1: 28, z1: -102, x2: 28, z2: 18, width: 8.5, kind: 'street' },
  { id: 'east_st', x1: 82, z1: -56, x2: 82, z2: 162, width: 8.5, kind: 'street' },

  // === EXPANDED NEIGHBORHOOD GRID ===
  { id: 'far_west_ave', x1: -138, z1: -62, x2: -138, z2: 82, width: 8.0, kind: 'street' },
  { id: 'grand_south_blvd', x1: -108, z1: 122, x2: 165, z2: 122, width: 8.6, kind: 'street' },
  { id: 'oakwood_south_ln', x1: -92, z1: 162, x2: 155, z2: 162, width: 7.8, kind: 'street' },
  { id: 'east_terrace_ave', x1: 128, z1: -44, x2: 128, z2: 168, width: 8.0, kind: 'street' },
  { id: 'courthouse_plaza', x1: 94, z1: -18, x2: 132, z2: -18, width: 16.0, kind: 'yard' },

  // === COUNTY OUTSKIRTS & LONG-RANGE FRONTIER ROADS ===
  // East Highway to Red Creek Ranch & High Mesa
  { id: 'east_farm_rd', x1: 175, z1: 0, x2: 340, z2: 42, width: 6.4, kind: 'dirt' },
  { id: 'east_farm_spur', x1: 148, z1: 11, x2: 148, z2: 44, width: 5.5, kind: 'dirt' },
  { id: 'east_mesa_rd', x1: 340, z1: 42, x2: 525, z2: -160, width: 5.8, kind: 'dirt' },
  { id: 'east_mesa_spur', x1: 525, z1: -160, x2: 520, z2: -325, width: 5.5, kind: 'dirt' },
  { id: 'east_valley_pass', x1: 340, z1: 42, x2: 920, z2: 115, width: 5.8, kind: 'dirt' },

  // Southeast Road to Red Creek Cattle Ranch
  { id: 'red_creek_rd', x1: 165, z1: 122, x2: 330, z2: 245, width: 6.0, kind: 'dirt' },
  { id: 'red_creek_far', x1: 330, z1: 245, x2: 680, z2: 520, width: 5.4, kind: 'dirt' },

  // West Highway across Blackwater River Bridge to Trading Post & Quarry
  { id: 'west_canyon_rd', x1: -175, z1: 0, x2: -345, z2: 34, width: 6.2, kind: 'dirt' },
  { id: 'west_river_approach', x1: -345, z1: 34, x2: -468, z2: 88, width: 6.0, kind: 'dirt' },
  { id: 'west_trading_post_rd', x1: -468, z1: 88, x2: -585, z2: 138, width: 5.8, kind: 'dirt' },
  { id: 'west_far_pass', x1: -585, z1: 138, x2: -1020, z2: 210, width: 5.4, kind: 'dirt' },

  // Northwest Timber Trail to Whispering Pines Sawmill
  { id: 'logging_rd_1', x1: -138, z1: -62, x2: -290, z2: -165, width: 5.8, kind: 'dirt' },
  { id: 'logging_rd_2', x1: -290, z1: -165, x2: -465, z2: -255, width: 5.8, kind: 'dirt' },
  { id: 'logging_rd_3', x1: -465, z1: -255, x2: -760, z2: -410, width: 5.2, kind: 'dirt' },

  // South Ranch & Valley Grain Farm Highway
  { id: 'south_ranch_rd', x1: -32, z1: 156, x2: -18, z2: 340, width: 6.0, kind: 'dirt' },
  { id: 'south_ranch_spur', x1: -40, z1: 120, x2: -135, z2: 114, width: 5.5, kind: 'dirt' },
  { id: 'south_valley_rd', x1: -18, z1: 340, x2: 112, z2: 530, width: 5.8, kind: 'dirt' },
  { id: 'south_valley_far', x1: 112, z1: 530, x2: 185, z2: 960, width: 5.4, kind: 'dirt' },

  // North Homestead & Ridge Lookout Trail
  { id: 'north_homestead_rd', x1: 28, z1: -92, x2: 126, z2: -126, width: 5.6, kind: 'dirt' },
  { id: 'north_ridge_rd', x1: 28, z1: -92, x2: -120, z2: -290, width: 5.4, kind: 'dirt' },
  { id: 'north_lookout_rd', x1: -120, z1: -290, x2: -255, z2: -510, width: 5.2, kind: 'dirt' },

  // Chapel lane & courtyards
  { id: 'chapel_lane', x1: -82, z1: 38, x2: -112, z2: 38, width: 5.2, kind: 'dirt' },
  { id: 'stable_yard', x1: 6, z1: 42, x2: 44, z2: 42, width: 22, kind: 'yard' },
  { id: 'depot_plaza', x1: -18, z1: -45, x2: 24, z2: -45, width: 12, kind: 'yard' },
  { id: 'freight_yard', x1: -98, z1: -86, x2: -18, z2: -86, width: 16, kind: 'yard' },
  { id: 'lumber_yard', x1: 102, z1: -50, x2: 164, z2: -50, width: 16, kind: 'yard' },

  // === DENSE VILLAGE & SUBURBAN SETTLEMENT STREET GRIDS (EXTREME DENSITY UPGRADE) ===
  // Southside Township (x = -195..255, z = 204..418)
  { id: 'ss_blvd_208', x1: -195, z1: 208, x2: 245, z2: 208, width: 7.4, kind: 'street' },
  { id: 'ss_ave_250', x1: -185, z1: 250, x2: 245, z2: 250, width: 6.8, kind: 'dirt' },
  { id: 'ss_ave_292', x1: -170, z1: 292, x2: 235, z2: 292, width: 6.6, kind: 'dirt' },
  { id: 'ss_ave_334', x1: -155, z1: 334, x2: 215, z2: 334, width: 6.4, kind: 'dirt' },
  { id: 'ss_ave_378', x1: -125, z1: 378, x2: 175, z2: 378, width: 6.0, kind: 'dirt' },
  { id: 'ss_cross_w', x1: -128, z1: 162, x2: -128, z2: 378, width: 6.2, kind: 'dirt' },
  { id: 'ss_cross_e1', x1: 68, z1: 162, x2: 68, z2: 378, width: 6.4, kind: 'dirt' },
  { id: 'ss_cross_e2', x1: 158, z1: 168, x2: 158, z2: 378, width: 6.2, kind: 'dirt' },
  { id: 'ss_cross_e3', x1: 228, z1: 208, x2: 228, z2: 334, width: 5.8, kind: 'dirt' },

  // East Terrace Village (x = 225..500, z = -110..175)
  { id: 'et_main_lane', x1: 210, z1: -28, x2: 490, z2: -28, width: 6.6, kind: 'dirt' },
  { id: 'et_south_lane', x1: 220, z1: 98, x2: 475, z2: 98, width: 6.4, kind: 'dirt' },
  { id: 'et_north_lane', x1: 210, z1: -98, x2: 440, z2: -98, width: 6.0, kind: 'dirt' },
  { id: 'et_cross_1', x1: 268, z1: -98, x2: 268, z2: 148, width: 6.0, kind: 'dirt' },
  { id: 'et_cross_2', x1: 356, z1: -98, x2: 356, z2: 148, width: 6.0, kind: 'dirt' },
  { id: 'et_cross_3', x1: 440, z1: -98, x2: 440, z2: 120, width: 5.8, kind: 'dirt' },

  // Northside Railside & Depot Heights (x = -195..315, z = -310..-112)
  { id: 'ns_ave_145', x1: -195, z1: -146, x2: 310, z2: -146, width: 6.6, kind: 'dirt' },
  { id: 'ns_ave_195', x1: -185, z1: -196, x2: 280, z2: -196, width: 6.4, kind: 'dirt' },
  { id: 'ns_ave_245', x1: -155, z1: -246, x2: 235, z2: -246, width: 6.0, kind: 'dirt' },
  { id: 'ns_cross_w', x1: -115, z1: -246, x2: -115, z2: -102, width: 6.0, kind: 'dirt' },
  { id: 'ns_cross_c', x1: -15, z1: -246, x2: -15, z2: -102, width: 6.0, kind: 'dirt' },
  { id: 'ns_cross_e', x1: 205, z1: -246, x2: 205, z2: -102, width: 6.0, kind: 'dirt' },

  // Red Creek Village Streets
  { id: 'rc_village_n', x1: 265, z1: 206, x2: 495, z2: 206, width: 6.0, kind: 'dirt' },
  { id: 'rc_village_s', x1: 265, z1: 375, x2: 485, z2: 375, width: 5.8, kind: 'dirt' },
  { id: 'rc_village_e', x1: 455, z1: 206, x2: 455, z2: 375, width: 5.8, kind: 'dirt' },

  // South Valley Agricultural Town Streets
  { id: 'sv_west_ln', x1: -155, z1: 468, x2: 365, z2: 468, width: 6.4, kind: 'dirt' },
  { id: 'sv_south_ln', x1: -135, z1: 710, x2: 345, z2: 710, width: 6.2, kind: 'dirt' },
  { id: 'sv_west_st', x1: -85, z1: 468, x2: -85, z2: 710, width: 6.0, kind: 'dirt' },
  { id: 'sv_east_st', x1: 305, z1: 468, x2: 305, z2: 710, width: 6.0, kind: 'dirt' },

  // High Mesa Village Streets
  { id: 'hm_north_ln', x1: 415, z1: -445, x2: 695, z2: -445, width: 5.8, kind: 'dirt' },
  { id: 'hm_south_ln', x1: 415, z1: -215, x2: 695, z2: -215, width: 5.8, kind: 'dirt' },
  { id: 'hm_east_st', x1: 645, z1: -445, x2: 645, z2: -215, width: 5.8, kind: 'dirt' },

  // Whispering Pines Logging Village Streets
  { id: 'wp_loop_n', x1: -645, z1: -368, x2: -365, z2: -368, width: 5.6, kind: 'dirt' },
  { id: 'wp_loop_w', x1: -595, z1: -368, x2: -595, z2: -175, width: 5.6, kind: 'dirt' },

  // West River Crossing Town Streets
  { id: 'wr_north_ln', x1: -785, z1: 62, x2: -565, z2: 62, width: 5.8, kind: 'dirt' },
  { id: 'wr_south_ln', x1: -785, z1: 238, x2: -555, z2: 238, width: 5.8, kind: 'dirt' },
  { id: 'wr_west_st', x1: -705, z1: 62, x2: -705, z2: 238, width: 5.8, kind: 'dirt' },

  // === 4,000 × 4,000 m (16 km²) BLACKWATER CITY ARTERIAL BOULEVARD GRID ===
  // East–West Metropolitan Arterials
  { id: 'metro_n_1260', x1: -1450, z1: -1260, x2: 1450, z2: -1260, width: 8.6, kind: 'dirt' },
  { id: 'metro_n_880', x1: -1450, z1: -880, x2: 1450, z2: -880, width: 9.2, kind: 'street' },
  { id: 'metro_n_560', x1: -1450, z1: -560, x2: 1450, z2: -560, width: 9.8, kind: 'street' },
  { id: 'metro_n_290_e', x1: 315, z1: -290, x2: 1450, z2: -290, width: 9.2, kind: 'street' },
  { id: 'metro_s_880', x1: -1450, z1: 880, x2: 1450, z2: 880, width: 9.8, kind: 'street' },
  { id: 'metro_s_1240', x1: -1450, z1: 1240, x2: 1450, z2: 1240, width: 9.0, kind: 'street' },
  { id: 'metro_s_1600', x1: -1250, z1: 1600, x2: 1350, z2: 1600, width: 7.4, kind: 'dirt' },

  // North–South Metropolitan Boulevards
  { id: 'metro_w_1420', x1: -1420, z1: -1260, x2: -1420, z2: 1240, width: 8.4, kind: 'dirt' },
  { id: 'metro_w_1040', x1: -1040, z1: -1260, x2: -1040, z2: 1240, width: 9.2, kind: 'street' },
  { id: 'metro_w_720_s', x1: -720, z1: 260, x2: -720, z2: 1240, width: 8.4, kind: 'street' },
  { id: 'metro_e_740', x1: 740, z1: -1260, x2: 740, z2: 1600, width: 9.6, kind: 'street' },
  { id: 'metro_e_1100', x1: 1100, z1: -1260, x2: 1100, z2: 1600, width: 9.4, kind: 'street' },
  { id: 'metro_e_1450', x1: 1450, z1: -1260, x2: 1450, z2: 1600, width: 8.2, kind: 'dirt' },

  // Industrial District Access Spine (north of rail corridor)
  { id: 'ind_spine_n', x1: 320, z1: -145, x2: 1380, z2: -145, width: 10.2, kind: 'street' },
  { id: 'ind_spine_s', x1: 320, z1: -425, x2: 1380, z2: -425, width: 9.2, kind: 'street' },

  // Wealthy Silverhill Estates Grand Drives
  { id: 'silverhill_d1', x1: 660, z1: 280, x2: 1420, z2: 280, width: 9.2, kind: 'street' },
  { id: 'silverhill_d2', x1: 660, z1: 560, x2: 1420, z2: 560, width: 9.2, kind: 'street' },

  // 4×4 km City Boundary Scenic Ring Road (x/z = ±1,880)
  { id: 'ring_n', x1: -1880, z1: -1880, x2: 1880, z2: -1880, width: 6.4, kind: 'dirt' },
  { id: 'ring_s', x1: -1880, z1: 1880, x2: 1880, z2: 1880, width: 6.4, kind: 'dirt' },
  { id: 'ring_w', x1: -1880, z1: -1880, x2: -1880, z2: 1880, width: 6.4, kind: 'dirt' },
  { id: 'ring_e', x1: 1880, z1: -1880, x2: 1880, z2: 1880, width: 6.4, kind: 'dirt' },
];

/** Exclusion zones where trees, boulders, and wild scrub must never spawn. */
export const EXCLUSION_ZONES: RectBounds[] = [
  // Core town + expanded West & East commercial blocks
  { minX: -178, maxX: 165, minZ: -44, maxZ: 28 },
  // Stables courtyard & barn
  { minX: -2, maxX: 52, minZ: 24, maxZ: 68 },
  // Expanded South & Oakwood residential blocks
  { minX: -112, maxX: 168, minZ: 64, maxZ: 178 },
  // Southside Township dense residential district
  { minX: -212, maxX: 258, minZ: 185, maxZ: 428 },
  // West residential cottages & chapel & pioneer cemetery
  { minX: -168, maxX: -84, minZ: 24, maxZ: 96 },
  // Expanded Railway depot, stockyards, warehouse, sawmill, grain elevator
  { minX: -135, maxX: 192, minZ: -102, maxZ: -38 },
  // Northside Railside & Depot Heights
  { minX: -205, maxX: 325, minZ: -292, maxZ: -102 },
  // East homestead farm & plowed fields
  { minX: 112, maxX: 204, minZ: -10, maxZ: 88 },
  // East Terrace Village
  { minX: 205, maxX: 515, minZ: -125, maxZ: 165 },
  // Southwest ranch & pastures
  { minX: -186, maxX: -102, minZ: 86, maxZ: 164 },
  // North homestead across tracks
  { minX: 104, maxX: 164, minZ: -156, maxZ: -102 },
  // Blacksmith yard
  { minX: -86, maxX: -56, minZ: 12, maxZ: 44 },
  // Town park south extension
  { minX: -28, maxX: 0, minZ: 10, maxZ: 34 },
  // Red Creek Cattle Ranch & Village (SE)
  { minX: 250, maxX: 515, minZ: 190, maxZ: 410 },
  // Whispering Pines Sawmill & Logging Village (NW)
  { minX: -665, maxX: -350, minZ: -395, maxZ: -160 },
  // High Mesa Farmstead & Village (NE)
  { minX: 398, maxX: 725, minZ: -475, maxZ: -195 },
  // South Valley Grain Farm & Town
  { minX: -175, maxX: 395, minZ: 445, maxZ: 745 },
  // West River Trading Post & Crossing Town
  { minX: -805, maxX: -520, minZ: 38, maxZ: 270 },
  // North Ridge Lookout
  { minX: -290, maxX: -220, minZ: -550, maxZ: -480 },
  // === 4 × 4 km METROPOLITAN DISTRICT EXCLUSION ZONES (prevents wild trees inside city streets) ===
  { minX: 320, maxX: 1410, minZ: -545, maxZ: -95 },     // Industrial District
  { minX: -160, maxX: 1090, minZ: -980, maxZ: -440 },   // Working-Class North Ward
  { minX: 660, maxX: 1440, minZ: 140, maxZ: 880 },      // Silverhill Wealthy Estates
  { minX: 120, maxX: 1380, minZ: 780, maxZ: 1480 },     // South Residential Districts
  { minX: -1430, maxX: -680, minZ: -620, maxZ: 860 },   // West Bank Metropolis Wards
  { minX: -640, maxX: -180, minZ: 440, maxZ: 1220 },    // Southwest Residential Ward
];

/** Distance from point (px, pz) to segment (x1, z1)-(x2, z2). */
export function distanceToSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const wx = px - x1;
  const wz = pz - z1;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  return Math.hypot(px - (x1 + t * vx), pz - (z1 + t * vz));
}

export function isOnRoad(x: number, z: number, margin = 0): boolean {
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const r = ROAD_SEGMENTS[i];
    if (distanceToSegment(x, z, r.x1, r.z1, r.x2, r.z2) < r.width * 0.5 + margin) {
      return true;
    }
  }
  return false;
}

export function isNearRailway(x: number, z: number, halfWidth = 10): boolean {
  return (
    Math.abs(x) < WORLD_CONFIG.railLength * 0.5 &&
    (Math.abs(z - WORLD_CONFIG.railZ) < halfWidth || Math.abs(z - WORLD_CONFIG.sidingZ) < halfWidth * 0.75)
  );
}

export function isInExclusionZone(x: number, z: number, pad = 0): boolean {
  for (let i = 0; i < EXCLUSION_ZONES.length; i++) {
    const b = EXCLUSION_ZONES[i];
    if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
      return true;
    }
  }
  return false;
}

/** Western seasonal creek (kept compatible with Phase 03 bridge & town flank). */
export function getCreekCenterX(z: number): number {
  return -238 + Math.sin(z * 0.011) * 34 + Math.cos(z * 0.023) * 14;
}

/** Wide scenic Blackwater River winding North–South through the far western valley. */
export function getRiverCenterX(z: number): number {
  return -445 + Math.sin(z * 0.0028) * 125 + Math.cos(z * 0.0062) * 42;
}

/** Named inspection camera viewpoints covering original landmarks + expanded county. */
export const INSPECTION_VIEWPOINTS: ViewpointPreset[] = [
  {
    id: 'main_street',
    label: 'Main Street',
    position: [-74, 6.8, 4.5],
    lookAt: [22, 5.2, -4],
  },
  {
    id: 'overview',
    label: 'Overview',
    position: [-195, 118, 225],
    lookAt: [12, 4, -18],
  },
  {
    id: 'courthouse',
    label: 'Courthouse',
    position: [112, 16, 16],
    lookAt: [114, 10, -24],
  },
  {
    id: 'station',
    label: 'Depot',
    position: [42, 11.5, -36],
    lookAt: [-16, 4.5, -62],
  },
  {
    id: 'stables',
    label: 'Stables',
    position: [-2, 10.5, 22],
    lookAt: [26, 4.5, 50],
  },
  {
    id: 'river',
    label: 'River Bridge',
    position: [-372, 26, 152],
    lookAt: [-465, 2, 86],
  },
  {
    id: 'sawmill',
    label: 'Sawmill',
    position: [-390, 28, -195],
    lookAt: [-465, 6, -260],
  },
  {
    id: 'county_vista',
    label: 'County Vista',
    position: [-255, 165, -495],
    lookAt: [40, 8, 40],
  },
  {
    id: 'industrial',
    label: 'Industrial',
    position: [480, 56, -240],
    lookAt: [780, 12, -310],
  },
  {
    id: 'silverhill',
    label: 'Silverhill',
    position: [965, 36, 355],
    lookAt: [1040, 10, 420],
  },
  {
    id: 'city_4km',
    label: 'City 4km',
    position: [-860, 460, 1480],
    lookAt: [220, 10, 120],
  },
];
