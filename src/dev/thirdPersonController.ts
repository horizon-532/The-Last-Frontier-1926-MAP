import * as THREE from 'three';
import { getCreekCenterX, getRiverCenterX, WORLD_CONFIG } from '../world/worldConfig';
import { buildProtagonistRig, buildCompanionHorseRig } from './protagonistModels';
import type { ExplorationCollider } from './explorationCollisions';

/**
 * TEMPORARY THIRD-PERSON CITY EXPLORATION CONTROLLER
 * Strictly decoupled inside /src/dev. Lets the developer walk and run at ground
 * level through every street, alley, district, bridge, and neighborhood of
 * Blackwater County (1926) with a calm, NON-rideable companion horse standing
 * beside them at spawn (and teleport points).
 *
 * Desktop: WASD/Arrows move · Shift run · Space jump · Drag/PointerLock look · Wheel distance
 * Mobile:  Virtual joystick · Touch right-side drag look · Run/Jump/Zoom buttons
 */

export interface ThirdPersonOptions {
  getGroundHeight: (x: number, z: number) => number;
  collider: ExplorationCollider;
  onPointerLockChange?: (locked: boolean) => void;
  onDistanceChange?: (distance: number) => void;
}

export interface ThirdPersonHandle {
  group: THREE.Group;
  setActive: (active: boolean) => void;
  update: (dt: number, elapsed: number) => void;
  teleportTo: (x: number, z: number, facingYaw?: number) => void;
  getPosition: () => THREE.Vector3;
  getDistance: () => number;
  adjustDistance: (delta: number) => void;
  setTouchMove: (mx: number, my: number) => void;
  setTouchRun: (running: boolean) => void;
  triggerJump: () => void;
  applyTouchLook: (dx: number, dy: number) => void;
  requestLock: () => void;
  exitLock: () => void;
  dispose: () => void;
}

const WALK_SPEED = 4.6;
const RUN_SPEED = 9.4;
const PLAYER_RADIUS = 0.42;
const GRAVITY = 22.0;
const JUMP_VEL = 7.4;

/** Smoothly resolves walkable surface height across terrain, boardwalks, and river/creek bridges. */
function getWalkableHeight(
  x: number,
  z: number,
  getGroundHeight: (x: number, z: number) => number,
): number {
  let y = getGroundHeight(x, z);

  // Main Street & rail_blvd elevated timber boardwalks
  if (Math.abs(x) < 166 && Math.abs(z) > 7.1 && Math.abs(z) < 10.6) {
    y = Math.max(y, getGroundHeight(x, z) + WORLD_CONFIG.boardwalkHeight);
  }
  if (x > -90 && x < 78 && z > -43.2 && z < -40.0) {
    y = Math.max(y, getGroundHeight(x, z) + 0.2);
  }

  // Timber Creek Bridge (west canyon road)
  if (Math.abs(z - 11.8) < 3.4 && Math.abs(x - getCreekCenterX(11.8)) < 11.0) {
    y = Math.max(y, 0.5);
  }
  // Blackwater River Highway Bridge (west trading post road, z ≈ 88)
  if (Math.abs(z - 88) < 16 && Math.abs(x - getRiverCenterX(88)) < 68) {
    y = Math.max(y, 0.95);
  }
  // North River Boulevard Pratt-Truss Bridge (z = -560)
  if (Math.abs(z - -560) < 5.6 && Math.abs(x - getRiverCenterX(-560)) < 72) {
    y = Math.max(y, 1.82);
  }
  // South River Boulevard Pratt-Truss Bridge (z = 880)
  if (Math.abs(z - 880) < 5.6 && Math.abs(x - getRiverCenterX(880)) < 72) {
    y = Math.max(y, 1.82);
  }
  // Railway river & creek trestles
  if (Math.abs(z - WORLD_CONFIG.railZ) < 3.4) {
    if (Math.abs(x - getRiverCenterX(WORLD_CONFIG.railZ)) < 66) y = Math.max(y, 0.45);
    if (Math.abs(x - getCreekCenterX(WORLD_CONFIG.railZ)) < 22) y = Math.max(y, 0.45);
  }

  return y;
}

const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _move = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export function createThirdPersonController(
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement,
  opts: ThirdPersonOptions,
): ThirdPersonHandle {
  const group = new THREE.Group();
  group.name = 'Temporary_Exploration_Entities';

  const protagonist = buildProtagonistRig();
  const horse = buildCompanionHorseRig();
  group.add(protagonist.root);
  group.add(horse.root);

  // Spawn right on Main Street near the Saloon & Bank facing east down Main Street
  const spawnX = -46;
  const spawnZ = 2.0;
  const spawnY = getWalkableHeight(spawnX, spawnZ, opts.getGroundHeight);
  const pos = new THREE.Vector3(spawnX, spawnY, spawnZ);
  let verticalVel = 0;
  let isGrounded = true;
  let charYaw = Math.PI * 0.5; // Facing +X down Main Street

  // Place calm non-rideable companion horse right beside the protagonist
  const placeHorseBeside = (px: number, pz: number, facing: number) => {
    const rightX = Math.cos(facing);
    const rightZ = -Math.sin(facing);
    const hx = px - rightX * 2.2 - Math.sin(facing) * 0.8;
    const hz = pz - rightZ * 2.2 - Math.cos(facing) * 0.8;
    const hy = getWalkableHeight(hx, hz, opts.getGroundHeight);
    horse.root.position.set(hx, hy, hz);
    horse.root.rotation.y = facing + 0.14;
  };
  placeHorseBeside(spawnX, spawnZ, charYaw);
  protagonist.root.position.copy(pos);
  protagonist.root.rotation.y = charYaw;

  // Camera orbit state
  let targetCamYaw = -Math.PI * 0.5; // Behind character looking +X down Main Street
  let targetCamPitch = 0.22;
  let camYaw = targetCamYaw;
  let camPitch = targetCamPitch;
  let targetDistance = 5.6;
  let currentDistance = targetDistance;
  const minDist = 2.8;
  const maxDist = 14.5;

  // Input state
  let active = true;
  const keys = new Set<string>();
  let isDragging = false;
  let isLocked = false;
  let lastX = 0;
  let lastY = 0;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let touchRun = false;
  let smoothSpeed = 0;
  const sensitivity = 0.0028;

  const clampPitch = (p: number) => Math.max(-0.22, Math.min(1.08, p));
  const clampDist = (d: number) => Math.max(minDist, Math.min(maxDist, d));

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault();
    }
    if (e.code === 'Space' && isGrounded) {
      verticalVel = JUMP_VEL;
      isGrounded = false;
    }
    keys.add(e.code);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => {
    keys.clear();
    isDragging = false;
    touchMoveX = 0;
    touchMoveY = 0;
    touchRun = false;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!active || e.pointerType === 'touch') return;
    if (e.button !== 0 && e.button !== 2) return;
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  };

  const onPointerUp = () => {
    isDragging = false;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!active || e.pointerType === 'touch') return;
    if (isLocked) {
      targetCamYaw -= e.movementX * sensitivity;
      targetCamPitch = clampPitch(targetCamPitch + e.movementY * sensitivity);
      return;
    }
    if (!isDragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    targetCamYaw -= dx * sensitivity * 1.15;
    targetCamPitch = clampPitch(targetCamPitch + dy * sensitivity * 1.15);
  };

  const onWheel = (e: WheelEvent) => {
    if (!active) return;
    e.preventDefault();
    targetDistance = clampDist(targetDistance + Math.sign(e.deltaY) * 0.85);
    opts.onDistanceChange?.(Number(targetDistance.toFixed(1)));
  };

  const onPointerLockChange = () => {
    isLocked = document.pointerLockElement === domElement;
    opts.onPointerLockChange?.(isLocked);
  };

  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerdown', onPointerDown);
  domElement.addEventListener('wheel', onWheel, { passive: false });
  domElement.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  const teleportTo = (x: number, z: number, facingYaw = Math.PI * 0.5) => {
    const safePos = opts.collider.resolveCircle(x, z, PLAYER_RADIUS, getWalkableHeight(x, z, opts.getGroundHeight));
    const groundY = getWalkableHeight(safePos[0], safePos[1], opts.getGroundHeight);
    pos.set(safePos[0], groundY, safePos[1]);
    verticalVel = 0;
    isGrounded = true;
    charYaw = facingYaw;
    targetCamYaw = camYaw = facingYaw + Math.PI;
    targetCamPitch = camPitch = 0.2;
    protagonist.root.position.copy(pos);
    protagonist.root.rotation.y = charYaw;
    placeHorseBeside(pos.x, pos.z, charYaw);
  };

  const update = (rawDt: number, elapsed: number) => {
    const dt = Math.min(0.06, Math.max(0.001, rawDt));

    // Companion horse gently idles even when inspecting from Drone mode!
    horse.animate(elapsed);
    if (!active) {
      protagonist.animate(0, true, dt, elapsed);
      return;
    }

    // Smooth camera orbit rotation
    camYaw = THREE.MathUtils.damp(camYaw, targetCamYaw, 15, dt);
    camPitch = THREE.MathUtils.damp(camPitch, targetCamPitch, 15, dt);

    // Derive horizontal movement basis from camera yaw
    _camForward.set(-Math.sin(camYaw), 0, -Math.cos(camYaw)).normalize();
    _camRight.crossVectors(_camForward, _up).normalize();

    let inFwd = 0;
    let inRight = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) inFwd += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) inFwd -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) inRight += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) inRight -= 1;

    // Combine keyboard & mobile virtual joystick
    inFwd -= touchMoveY;
    inRight += touchMoveX;

    _move.set(0, 0, 0);
    _move.addScaledVector(_camForward, inFwd);
    _move.addScaledVector(_camRight, inRight);

    const running = touchRun || keys.has('ShiftLeft') || keys.has('ShiftRight');
    const maxSpd = running ? RUN_SPEED : WALK_SPEED;
    const inputLen = Math.min(1, _move.length());
    let targetSpd = 0;

    if (inputLen > 0.04) {
      _move.normalize();
      targetSpd = maxSpd * inputLen;
      // Smoothly turn character toward travel direction
      const desiredYaw = Math.atan2(_move.x, _move.z);
      let dYaw = desiredYaw - charYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      charYaw += dYaw * (1 - Math.exp(-12 * dt));
    }

    smoothSpeed = THREE.MathUtils.damp(smoothSpeed, targetSpd, 10, dt);

    if (smoothSpeed > 0.02) {
      const nextX = pos.x + Math.sin(charYaw) * smoothSpeed * dt;
      const nextZ = pos.z + Math.cos(charYaw) * smoothSpeed * dt;
      // Keep inside 8,500 × 8,500m county boundary
      const clampedX = Math.max(-4100, Math.min(4100, nextX));
      const clampedZ = Math.max(-4100, Math.min(4100, nextZ));
      const [resX, resZ] = opts.collider.resolveCircle(clampedX, clampedZ, PLAYER_RADIUS, pos.y);
      pos.x = resX;
      pos.z = resZ;
    }

    // Ground detection & crisp jump gravity
    const groundY = getWalkableHeight(pos.x, pos.z, opts.getGroundHeight);
    if (!isGrounded) {
      verticalVel -= GRAVITY * dt;
      pos.y += verticalVel * dt;
      if (pos.y <= groundY) {
        pos.y = groundY;
        verticalVel = 0;
        isGrounded = true;
      }
    } else {
      // Smooth step-up / slope tracking (boardwalks, gentle hills, bridges)
      pos.y = THREE.MathUtils.damp(pos.y, groundY, 20, dt);
      if (pos.y < groundY) pos.y = groundY;
    }

    protagonist.root.position.copy(pos);
    protagonist.root.rotation.y = charYaw;
    protagonist.animate(smoothSpeed, isGrounded, dt, elapsed);

    // Camera follow pivot (slightly over right shoulder/head height)
    _pivot.set(pos.x, pos.y + 1.62, pos.z);
    const cosP = Math.cos(camPitch);
    const offsetX = Math.sin(camYaw) * cosP;
    const offsetY = Math.sin(camPitch);
    const offsetZ = Math.cos(camYaw) * cosP;

    // Camera collision ray-step pull-in against walls & buildings
    let allowedDist = targetDistance;
    const steps = 10;
    for (let s = 1; s <= steps; s++) {
      const testD = (s / steps) * targetDistance;
      const tx = _pivot.x + offsetX * testD;
      const ty = _pivot.y + offsetY * testD;
      const tz = _pivot.z + offsetZ * testD;
      if (opts.collider.isBlocked(tx, tz, ty, 0.35)) {
        allowedDist = Math.max(1.35, testD - 0.5);
        break;
      }
    }

    currentDistance = THREE.MathUtils.damp(currentDistance, allowedDist, 14, dt);
    _desiredCam.set(
      _pivot.x + offsetX * currentDistance,
      _pivot.y + offsetY * currentDistance,
      _pivot.z + offsetZ * currentDistance,
    );

    // Prevent camera from clipping below terrain surface
    const camGround = opts.getGroundHeight(_desiredCam.x, _desiredCam.z);
    if (_desiredCam.y < camGround + 0.55) {
      _desiredCam.y = camGround + 0.55;
    }

    camera.position.copy(_desiredCam);
    camera.lookAt(_pivot);
  };

  const requestLock = () => {
    try {
      const p = domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Fallback drag-look remains active
    }
  };

  const exitLock = () => {
    try {
      if (document.pointerLockElement === domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Ignore
    }
  };

  const dispose = () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerdown', onPointerDown);
    domElement.removeEventListener('wheel', onWheel);
    domElement.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    exitLock();
    protagonist.dispose();
    horse.dispose();
  };

  return {
    group,
    setActive: (val) => {
      active = val;
      if (!val) {
        keys.clear();
        isDragging = false;
        touchMoveX = 0;
        touchMoveY = 0;
        touchRun = false;
      }
    },
    update,
    teleportTo,
    getPosition: () => pos,
    getDistance: () => targetDistance,
    adjustDistance: (delta) => {
      targetDistance = clampDist(targetDistance + delta);
      opts.onDistanceChange?.(Number(targetDistance.toFixed(1)));
    },
    setTouchMove: (mx, my) => {
      touchMoveX = mx;
      touchMoveY = my;
    },
    setTouchRun: (running) => {
      touchRun = running;
    },
    triggerJump: () => {
      if (active && isGrounded) {
        verticalVel = JUMP_VEL;
        isGrounded = false;
      }
    },
    applyTouchLook: (dx, dy) => {
      if (!active) return;
      targetCamYaw -= dx * 0.0052;
      targetCamPitch = clampPitch(targetCamPitch + dy * 0.0046);
    },
    requestLock,
    exitLock,
    dispose,
  };
}
