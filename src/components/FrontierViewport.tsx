import { useEffect, useImperativeHandle, useRef, forwardRef, useState } from 'react';
import * as THREE from 'three';
import { buildBlackwaterWorld, type BlackwaterWorldHandle } from '../world/buildBlackwaterWorld';
import { buildSkyAndLighting, type SkyAndLightingRig } from '../world/skyAndLighting';
import { INSPECTION_VIEWPOINTS, type ViewpointPreset } from '../world/worldConfig';
import { createDroneController, type DroneControllerHandle } from '../dev/droneController';
import { buildExplorationCollider } from '../dev/explorationCollisions';
import { createThirdPersonController, type ThirdPersonHandle } from '../dev/thirdPersonController';
import { exportWorldAsGlb, exportWorldManifestJson } from '../export/sceneExporter';

import type { SettlementLodConfig } from '../world/extremeSettlements';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type ExplorationMode = 'explore' | 'drone';

const GROUND_EXPLORE_TELEPORTS: Record<string, { x: number; z: number; yaw: number }> = {
  main_street: { x: -46, z: 2.0, yaw: Math.PI * 0.5 },
  overview: { x: 12, z: 2.0, yaw: -Math.PI * 0.5 },
  courthouse: { x: 112, z: 16, yaw: Math.PI },
  station: { x: -16, z: -42, yaw: Math.PI },
  stables: { x: 4, z: 36, yaw: Math.PI * 0.25 },
  river: { x: -392, z: 88, yaw: -Math.PI * 0.5 },
  sawmill: { x: -405, z: -235, yaw: -Math.PI * 0.65 },
  county_vista: { x: -85, z: 2.0, yaw: Math.PI * 0.5 },
  industrial: { x: 650, z: -260, yaw: Math.PI * 0.6 },
  silverhill: { x: 965, z: 360, yaw: Math.PI * 0.25 },
  city_4km: { x: 220, z: 110, yaw: 0 },
};

interface QualityPresetConfig {
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  shadowSpan: number;
  anisotropy: number;
  detailMaxY: number;
  exposure: number;
  envIntensity: number;
  fogDensity: number;
  settlementLod: SettlementLodConfig;
}

const QUALITY_PRESETS: Record<GraphicsQuality, QualityPresetConfig> = {
  low: {
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    shadowSpan: 130,
    anisotropy: 1,
    detailMaxY: -1,
    exposure: 1.0,
    envIntensity: 0.36,
    fogDensity: 0.00042,
    settlementLod: { lod0Dist: 145, lod1Dist: 340, maxDist: 980, castLod1Shadow: false, showProps: false, showSmoke: false },
  },
  medium: {
    maxPixelRatio: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    shadowSpan: 165,
    anisotropy: 2,
    detailMaxY: 160,
    exposure: 1.03,
    envIntensity: 0.42,
    fogDensity: 0.00038,
    settlementLod: { lod0Dist: 205, lod1Dist: 490, maxDist: 1480, castLod1Shadow: false, showProps: true, showSmoke: true },
  },
  high: {
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    shadowSpan: 225,
    anisotropy: 4,
    detailMaxY: 280,
    exposure: 1.05,
    envIntensity: 0.48,
    fogDensity: 0.00035,
    settlementLod: { lod0Dist: 270, lod1Dist: 680, maxDist: 2150, castLod1Shadow: false, showProps: true, showSmoke: true },
  },
  ultra: {
    maxPixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 4096,
    shadowSpan: 280,
    anisotropy: 16,
    detailMaxY: 440,
    exposure: 1.07,
    envIntensity: 0.54,
    fogDensity: 0.00032,
    settlementLod: { lod0Dist: 360, lod1Dist: 900, maxDist: 2850, castLod1Shadow: true, showProps: true, showSmoke: true },
  },
};

export interface FrontierViewportHandle {
  flyToViewpoint: (preset: ViewpointPreset) => void;
  exportGlb: () => Promise<void>;
  exportManifest: () => void;
  requestPointerLock: () => void;
  setTouchMove: (mx: number, my: number) => void;
  setTouchRun: (running: boolean) => void;
  triggerJump: () => void;
  applyTouchLook: (dx: number, dy: number) => void;
  adjustCameraDistance: (delta: number) => void;
}

interface FrontierViewportProps {
  mode: ExplorationMode;
  graphicsQuality: GraphicsQuality;
  onSpeedChange: (speed: number) => void;
  onPointerLockChange: (locked: boolean) => void;
  onCameraDistanceChange?: (distance: number) => void;
  onReady?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const FrontierViewport = forwardRef<FrontierViewportHandle, FrontierViewportProps>(
  function FrontierViewport(
    { mode, graphicsQuality, onSpeedChange, onPointerLockChange, onCameraDistanceChange, onReady },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const skyRigRef = useRef<SkyAndLightingRig | null>(null);
    const worldRef = useRef<BlackwaterWorldHandle | null>(null);
    const droneRef = useRef<DroneControllerHandle | null>(null);
    const thirdPersonRef = useRef<ThirdPersonHandle | null>(null);
    const modeRef = useRef<ExplorationMode>(mode);
    const isSoftwareGlRef = useRef(false);
    const maxAnisoRef = useRef(1);
    const detailMaxYRef = useRef(QUALITY_PRESETS[graphicsQuality].detailMaxY);
    const settlementLodRef = useRef<SettlementLodConfig>(QUALITY_PRESETS[graphicsQuality].settlementLod);
    const speedCbRef = useRef(onSpeedChange);
    const lockCbRef = useRef(onPointerLockChange);
    const distCbRef = useRef(onCameraDistanceChange);
    const readyCbRef = useRef(onReady);
    const [contextLost, setContextLost] = useState(false);

    speedCbRef.current = onSpeedChange;
    lockCbRef.current = onPointerLockChange;
    distCbRef.current = onCameraDistanceChange;
    readyCbRef.current = onReady;

    const applyPresetToEngine = (quality: GraphicsQuality) => {
      const renderer = rendererRef.current;
      const skyRig = skyRigRef.current;
      const world = worldRef.current;
      if (!renderer || !skyRig || !world) return;

      const cfg = QUALITY_PRESETS[quality];
      const isSw = isSoftwareGlRef.current;
      const dpr = window.devicePixelRatio || 1;

      renderer.setPixelRatio(isSw ? 1 : Math.min(dpr, cfg.maxPixelRatio));
      renderer.toneMappingExposure = cfg.exposure;
      renderer.shadowMap.enabled = cfg.shadows && !isSw;
      renderer.shadowMap.needsUpdate = true;

      skyRig.applyQuality({
        shadows: cfg.shadows,
        mapSize: cfg.shadowMapSize,
        shadowSpan: cfg.shadowSpan,
        envIntensity: cfg.envIntensity,
        fogDensity: cfg.fogDensity,
      });

      world.setAnisotropy(Math.min(cfg.anisotropy, maxAnisoRef.current));
      detailMaxYRef.current = cfg.detailMaxY;
      settlementLodRef.current = cfg.settlementLod;
      if (cfg.detailMaxY < 0) {
        world.updateDetailLod(false);
      }
    };

    useEffect(() => {
      applyPresetToEngine(graphicsQuality);
    }, [graphicsQuality]);

    useEffect(() => {
      const prev = modeRef.current;
      modeRef.current = mode;
      if (prev !== mode) {
        try {
          if (document.pointerLockElement) document.exitPointerLock?.();
        } catch {
          // Ignore pointer-lock release errors inside restricted iframes.
        }
        if (mode === 'drone') {
          droneRef.current?.syncFromCamera(6);
        }
      }
      thirdPersonRef.current?.setActive(mode === 'explore');
      droneRef.current?.setActive(mode === 'drone');
    }, [mode]);

    useImperativeHandle(ref, () => ({
      flyToViewpoint: (preset) => {
        if (modeRef.current === 'explore' && thirdPersonRef.current) {
          const target = GROUND_EXPLORE_TELEPORTS[preset.id];
          if (target) {
            thirdPersonRef.current.teleportTo(target.x, target.z, target.yaw);
          } else {
            const yaw = Math.atan2(
              preset.lookAt[0] - preset.position[0],
              preset.lookAt[2] - preset.position[2],
            );
            thirdPersonRef.current.teleportTo(preset.lookAt[0], preset.lookAt[2], yaw);
          }
          return;
        }
        droneRef.current?.setPose(preset.position, preset.lookAt, false);
      },
      exportGlb: async () => {
        if (!worldRef.current) return;
        await exportWorldAsGlb(worldRef.current.worldGroup);
      },
      exportManifest: () => {
        if (!worldRef.current) return;
        exportWorldManifestJson(worldRef.current.buildManifest());
      },
      requestPointerLock: () => {
        if (modeRef.current === 'explore') {
          thirdPersonRef.current?.requestLock();
        } else {
          droneRef.current?.requestLock();
        }
      },
      setTouchMove: (mx, my) => {
        thirdPersonRef.current?.setTouchMove(mx, my);
      },
      setTouchRun: (running) => {
        thirdPersonRef.current?.setTouchRun(running);
      },
      triggerJump: () => {
        thirdPersonRef.current?.triggerJump();
      },
      applyTouchLook: (dx, dy) => {
        thirdPersonRef.current?.applyTouchLook(dx, dy);
      },
      adjustCameraDistance: (delta) => {
        thirdPersonRef.current?.adjustDistance(delta);
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      isSoftwareGlRef.current = isSoftwareGl;
      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      rendererRef.current = renderer;
      maxAnisoRef.current = renderer.capabilities.getMaxAnisotropy();

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = QUALITY_PRESETS[graphicsQuality].exposure;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[graphicsQuality].maxPixelRatio),
      );
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl && QUALITY_PRESETS[graphicsQuality].shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.cursor = 'grab';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(58, width / height, 0.35, 9500);

      // Build atmospheric sky, lighting, fog, and PMREM environment
      const skyRig = buildSkyAndLighting(scene, renderer, isSoftwareGl);
      skyRigRef.current = skyRig;
      scene.add(skyRig.group);

      // Build standalone Blackwater County world module (zero drone dependency)
      const initialAniso = Math.min(QUALITY_PRESETS[graphicsQuality].anisotropy, maxAnisoRef.current);
      const world = buildBlackwaterWorld(initialAniso);
      worldRef.current = world;
      scene.add(world.worldGroup);

      // Build spatial-hash collider BEFORE initial LOD streaming hides distant LOD0 chunks
      const collider = buildExplorationCollider(world.worldGroup);

      // Sync initial preset cleanly
      applyPresetToEngine(graphicsQuality);

      // Attach strictly separate temporary third-person city exploration controller
      // (added directly to scene, NOT inside worldGroup, so GLB/JSON exports remain clean)
      const thirdPerson = createThirdPersonController(camera, renderer.domElement, {
        getGroundHeight: world.getGroundHeightAt,
        collider,
        onPointerLockChange: (locked) => {
          if (modeRef.current === 'explore') lockCbRef.current(locked);
        },
        onDistanceChange: (dist) => distCbRef.current?.(dist),
      });
      thirdPerson.setActive(modeRef.current === 'explore');
      scene.add(thirdPerson.group);
      thirdPersonRef.current = thirdPerson;

      // Attach strictly separate temporary drone exploration controller
      const initialPreset = INSPECTION_VIEWPOINTS[0];
      const drone = createDroneController(camera, renderer.domElement, {
        initialSpeed: 28,
        minSpeed: 4,
        maxSpeed: 100000,
        onSpeedChange: (spd) => speedCbRef.current(spd),
        onPointerLockChange: (locked) => {
          if (modeRef.current === 'drone') lockCbRef.current(locked);
        },
      });
      drone.setPose(initialPreset.position, initialPreset.lookAt, true);
      drone.setActive(modeRef.current === 'drone');
      droneRef.current = drone;

      // Handle pointer cursor feedback while dragging
      const onDown = () => {
        renderer.domElement.style.cursor = 'grabbing';
      };
      const onUp = () => {
        renderer.domElement.style.cursor = 'grab';
      };
      renderer.domElement.addEventListener('pointerdown', onDown);
      window.addEventListener('pointerup', onUp);

      // Pre-compile shaders on hardware GPUs
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Context loss resilience
      const onContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      // Resize observer for crisp aspect handling
      const onResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', onResize);

      // Render loop (paced via afterDraw fence sync on software WebGL)
      let disposed = false;
      let frameId = 0;
      let lastTime = performance.now();
      let elapsed = 0;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.08, (now - lastTime) * 0.001);
        lastTime = now;
        elapsed += dt;

        if (modeRef.current === 'explore') {
          thirdPerson.update(dt, elapsed);
        } else {
          // Keep companion horse gently idling even while flying in Drone mode
          thirdPerson.update(dt, elapsed);
          drone.update(dt);
        }
        skyRig.updateShadowTarget(camera.position);
        world.updateDetailLod(camera.position.y < detailMaxYRef.current);
        world.updateAmbient(dt);
        world.updateSettlements(camera.position, settlementLodRef.current);
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      readyCbRef.current?.();
      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('pointerup', onUp);
        renderer.domElement.removeEventListener('pointerdown', onDown);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        scene.remove(thirdPerson.group);
        thirdPerson.dispose();
        drone.dispose();
        world.dispose();
        skyRig.dispose();
        renderer.dispose();
        if (renderer.domElement.parentElement === container) {
          container.removeChild(renderer.domElement);
        }
        rendererRef.current = null;
        skyRigRef.current = null;
        worldRef.current = null;
        droneRef.current = null;
        thirdPersonRef.current = null;
      };
      // Mount once; quality changes are applied dynamically via applyPresetToEngine.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#1e1914]">
        <div ref={mountRef} className="w-full h-full" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#1b1713]/90 text-[#f2e9d8] z-30">
            <p className="text-sm tracking-wide">Graphics context paused. Restoring viewport…</p>
          </div>
        )}
      </div>
    );
  },
);
