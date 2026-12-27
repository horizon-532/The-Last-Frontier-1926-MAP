import * as THREE from 'three';
import { WORLD_CONFIG, ROAD_SEGMENTS, EXCLUSION_ZONES } from './worldConfig';
import { createMaterialLibrary } from './materials';
import { buildTerrainAndRoads, getGroundHeightAt } from './terrain';
import { buildTownArchitecture } from './architecture';
import { buildRailwayDistrict } from './railway';
import { buildOutskirtsAndStables, type AnimatedWindmill } from './outskirts';
import { buildExpansionDistricts } from './expansionDistricts';
import { buildEnvironmentProps } from './environmentProps';
import { buildDensityAndLife } from './densityAndLife';
import { buildExtremeSettlements, type SettlementLodConfig } from './extremeSettlements';
import { buildCityMetropolis } from './cityMetropolis';

/**
 * Standalone assembler for the expanded Blackwater County (1926) world module.
 * Total ground area: 8,500m × 8,500m = 72.25 km² (~50x original Phase 03 map).
 * Dedicated city boundary: 4,000m × 4,000m = 16 km² centered inside the county.
 * Zero dependency on any camera controller, player, NPC, or gameplay system.
 */

export interface BlackwaterWorldHandle {
  worldGroup: THREE.Group;
  getGroundHeightAt: (x: number, z: number) => number;
  updateAmbient: (dt: number) => void;
  updateSettlements: (cameraPos: THREE.Vector3, lodCfg: SettlementLodConfig) => void;
  setAnisotropy: (anisotropy: number) => void;
  updateDetailLod: (showDetails: boolean) => void;
  buildManifest: () => Record<string, unknown>;
  dispose: () => void;
}

export function buildBlackwaterWorld(maxAnisotropy: number): BlackwaterWorldHandle {
  const materials = createMaterialLibrary(maxAnisotropy);

  const worldGroup = new THREE.Group();
  worldGroup.name = 'Blackwater_County_1926';

  const terrain = buildTerrainAndRoads(materials);
  const architecture = buildTownArchitecture(materials);
  const railway = buildRailwayDistrict(materials);
  const { group: outskirts, windmills } = buildOutskirtsAndStables(materials);
  const { group: expansion, windmills: expansionWindmills } = buildExpansionDistricts(materials);
  const { group: propsAndNature, detailGroups } = buildEnvironmentProps(materials);
  const { group: densityAndLife, detailGroups: clutterGroups, updateLife } = buildDensityAndLife(materials);
  const extremeSettlements = buildExtremeSettlements(materials);
  const cityMetropolis = buildCityMetropolis(materials);
  const allDetailGroups = [...detailGroups, ...clutterGroups];

  const allWindmills: AnimatedWindmill[] = [...windmills, ...expansionWindmills];

  worldGroup.add(terrain);
  worldGroup.add(architecture);
  worldGroup.add(railway);
  worldGroup.add(outskirts);
  worldGroup.add(expansion);
  worldGroup.add(propsAndNature);
  worldGroup.add(densityAndLife);
  worldGroup.add(extremeSettlements.group);
  worldGroup.add(cityMetropolis.group);

  let elapsed = 0;
  const updateAmbient = (dt: number) => {
    elapsed += dt;
    materials.updateWater(elapsed);
    updateLife(elapsed);
    for (let i = 0; i < allWindmills.length; i++) {
      const wm = allWindmills[i];
      wm.blades.rotation.z -= wm.speed * dt;
    }
  };

  const updateSettlements = (cameraPos: THREE.Vector3, lodCfg: SettlementLodConfig) => {
    extremeSettlements.update(elapsed, cameraPos, lodCfg);
    cityMetropolis.update(elapsed, cameraPos, lodCfg);
  };

  let lastDetailVis = true;
  const updateDetailLod = (showDetails: boolean) => {
    if (showDetails === lastDetailVis) return;
    lastDetailVis = showDetails;
    for (let i = 0; i < allDetailGroups.length; i++) {
      allDetailGroups[i].visible = showDetails;
    }
  };

  const setAnisotropy = (anisotropy: number) => {
    materials.setAnisotropy(anisotropy);
    extremeSettlements.setAnisotropy(anisotropy);
    cityMetropolis.setAnisotropy(anisotropy);
  };

  const buildManifest = () => {
    let meshCount = 0;
    let instanceCount = 0;
    const namedLandmarks: string[] = [];
    worldGroup.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        instanceCount += (obj as THREE.InstancedMesh).count;
        meshCount += 1;
      } else if ((obj as THREE.Mesh).isMesh) {
        meshCount += 1;
      }
      if (obj.name && obj.type === 'Group' && obj !== worldGroup) {
        namedLandmarks.push(obj.name);
      }
    });

    const areaKm2 = (WORLD_CONFIG.terrainSize * WORLD_CONFIG.terrainSize) / 1_000_000;
    return {
      project: WORLD_CONFIG.project,
      city: WORLD_CONFIG.name,
      era: WORLD_CONFIG.era,
      seed: WORLD_CONFIG.seed,
      units: 'meters',
      coordinateSystem: 'Y-up right-handed (glTF / PlayCanvas compatible)',
      terrainSizeMeters: WORLD_CONFIG.terrainSize,
      totalAreaSqKm: Number(areaKm2.toFixed(2)),
      cityAreaMeters: { width: 4000, length: 4000, totalAreaSqKm: 16 },
      statistics: {
        meshNodes: meshCount,
        instancedItems: instanceCount,
        extremeSettlementHouses: extremeSettlements.houseCount,
        cityMetropolisBuildings: cityMetropolis.buildingCount,
        cityDistricts: cityMetropolis.districtBreakdown,
        landmarks: namedLandmarks.length,
      },
      roads: ROAD_SEGMENTS,
      exclusionZones: EXCLUSION_ZONES,
      landmarks: namedLandmarks,
      exportedAt: new Date().toISOString(),
    };
  };

  const dispose = () => {
    extremeSettlements.dispose();
    cityMetropolis.dispose();
    const disposedGeos = new Set<THREE.BufferGeometry>();
    worldGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    });
    materials.dispose();
  };

  return {
    worldGroup,
    getGroundHeightAt,
    updateAmbient,
    updateSettlements,
    setAnisotropy,
    updateDetailLod,
    buildManifest,
    dispose,
  };
}
