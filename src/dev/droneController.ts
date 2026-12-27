import * as THREE from 'three';

/**
 * TEMPORARY DEVELOPMENT DRONE CAMERA CONTROLLER
 * Strictly decoupled from /src/world so it can be removed without affecting
 * Blackwater County when player/horse/NPC systems are added later.
 *
 * Controls:
 * - W / A / S / D : Move forward, left, backward, right
 * - Space / Shift : Move upward / downward
 * - Mouse drag OR Pointer Lock : Freely rotate camera (yaw & pitch)
 * - Mouse Wheel   : Adjust movement speed
 */

export interface DroneControllerOptions {
  initialSpeed?: number;
  minSpeed?: number;
  maxSpeed?: number;
  mouseSensitivity?: number;
  onSpeedChange?: (speed: number) => void;
  onPointerLockChange?: (locked: boolean) => void;
}

export interface DroneControllerHandle {
  setActive: (active: boolean) => void;
  syncFromCamera: (liftY?: number) => void;
  update: (dt: number) => void;
  setPose: (position: [number, number, number], lookAt: [number, number, number], immediate?: boolean) => void;
  getSpeed: () => number;
  requestLock: () => void;
  exitLock: () => void;
  dispose: () => void;
}

// Pre-allocated math helpers outside update loop (zero GC churn)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _moveDir = new THREE.Vector3();
const _targetVel = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _lookMat = new THREE.Matrix4();
const _lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

export function createDroneController(
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement,
  options: DroneControllerOptions = {},
): DroneControllerHandle {
  const minSpeed = options.minSpeed ?? 4;
  const maxSpeed = options.maxSpeed ?? 140;
  const sensitivity = options.mouseSensitivity ?? 0.0024;
  let speed = options.initialSpeed ?? 24;

  const keys = new Set<string>();
  const velocity = new THREE.Vector3();

  // Rotation state (radians, YXZ intrinsic order)
  _euler.setFromQuaternion(camera.quaternion, 'YXZ');
  let targetYaw = _euler.y;
  let targetPitch = _euler.x;
  let currentYaw = targetYaw;
  let currentPitch = targetPitch;

  // Optional smooth fly-to transition for inspection viewpoint jumps
  let transitionActive = false;
  const transitionPos = new THREE.Vector3();
  let transitionYaw = targetYaw;
  let transitionPitch = targetPitch;

  let active = true;
  let isDragging = false;
  let isLocked = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const cancelTransition = () => {
    transitionActive = false;
  };

  const clampPitch = (p: number) => Math.max(-Math.PI * 0.49, Math.min(Math.PI * 0.49, p));

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active) return;
    // Do not hijack shortcuts while typing in inputs (none exist, defensive)
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown'
    ) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'Space' ||
      e.code === 'ShiftLeft' ||
      e.code === 'ShiftRight'
    ) {
      cancelTransition();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onWindowBlur = () => {
    keys.clear();
    isDragging = false;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!active) return;
    if (e.button !== 0 && e.button !== 2) return;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    cancelTransition();
  };

  const onPointerUp = () => {
    isDragging = false;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!active) return;
    if (isLocked) {
      targetYaw -= e.movementX * sensitivity;
      targetPitch = clampPitch(targetPitch - e.movementY * sensitivity);
      cancelTransition();
      return;
    }
    if (!isDragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    targetYaw -= dx * sensitivity * 1.15;
    targetPitch = clampPitch(targetPitch - dy * sensitivity * 1.15);
    cancelTransition();
  };

  const onWheel = (e: WheelEvent) => {
    if (!active) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.32 : 1 / 1.32;
    const raw = speed * factor;
    speed = raw < 100 ? Math.round(Math.max(minSpeed, Math.min(maxSpeed, raw))) : Math.round(Math.max(minSpeed, Math.min(maxSpeed, raw)) / 10) * 10;
    if (e.deltaY < 0 && speed <= 4) speed = 5;
    options.onSpeedChange?.(speed);
  };

  const onPointerLockChange = () => {
    isLocked = document.pointerLockElement === domElement;
    options.onPointerLockChange?.(isLocked);
  };

  const onContextMenu = (e: MouseEvent) => e.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerdown', onPointerDown);
  domElement.addEventListener('wheel', onWheel, { passive: false });
  domElement.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  const setPose = (
    position: [number, number, number],
    lookAt: [number, number, number],
    immediate = false,
  ) => {
    const posVec = _moveDir.set(position[0], position[1], position[2]);
    const targetVec = _targetVel.set(lookAt[0], lookAt[1], lookAt[2]);
    _lookMat.lookAt(posVec, targetVec, _up);
    _lookEuler.setFromRotationMatrix(_lookMat, 'YXZ');

    if (immediate) {
      camera.position.copy(posVec);
      targetYaw = currentYaw = _lookEuler.y;
      targetPitch = currentPitch = clampPitch(_lookEuler.x);
      velocity.set(0, 0, 0);
      transitionActive = false;
      _euler.set(currentPitch, currentYaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(_euler);
    } else {
      transitionPos.copy(posVec);
      // Shortest-angle yaw interpolation
      let deltaYaw = _lookEuler.y - targetYaw;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      transitionYaw = targetYaw + deltaYaw;
      transitionPitch = clampPitch(_lookEuler.x);
      transitionActive = true;
    }
  };

  const update = (rawDt: number) => {
    const dt = Math.min(0.08, Math.max(0.001, rawDt));

    if (transitionActive) {
      const tAlpha = 1 - Math.exp(-4.8 * dt);
      camera.position.lerp(transitionPos, tAlpha);
      targetYaw = currentYaw = THREE.MathUtils.lerp(currentYaw, transitionYaw, tAlpha);
      targetPitch = currentPitch = THREE.MathUtils.lerp(currentPitch, transitionPitch, tAlpha);
      _euler.set(currentPitch, currentYaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(_euler);
      if (
        camera.position.distanceTo(transitionPos) < 0.15 &&
        Math.abs(currentYaw - transitionYaw) < 0.004 &&
        Math.abs(currentPitch - transitionPitch) < 0.004
      ) {
        transitionActive = false;
      }
      return;
    }

    // Smooth rotational damping
    const rotAlpha = 1 - Math.exp(-18 * dt);
    currentYaw = THREE.MathUtils.lerp(currentYaw, targetYaw, rotAlpha);
    currentPitch = THREE.MathUtils.lerp(currentPitch, targetPitch, rotAlpha);
    _euler.set(currentPitch, currentYaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(_euler);

    // Derive horizontal movement basis from current yaw/pitch (free flight, no collisions)
    camera.getWorldDirection(_forward).normalize();
    _right.crossVectors(_forward, _up).normalize();

    _moveDir.set(0, 0, 0);
    if (keys.has('KeyW') || keys.has('ArrowUp')) _moveDir.add(_forward);
    if (keys.has('KeyS') || keys.has('ArrowDown')) _moveDir.sub(_forward);
    if (keys.has('KeyD') || keys.has('ArrowRight')) _moveDir.add(_right);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) _moveDir.sub(_right);
    if (keys.has('Space')) _moveDir.y += 1;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) _moveDir.y -= 1;

    if (_moveDir.lengthSq() > 0) {
      _moveDir.normalize();
      _targetVel.copy(_moveDir).multiplyScalar(speed);
    } else {
      _targetVel.set(0, 0, 0);
    }

    // Smooth momentum damping
    const moveAlpha = 1 - Math.exp(-8.5 * dt);
    velocity.lerp(_targetVel, moveAlpha);
    camera.position.addScaledVector(velocity, dt);
  };

  const requestLock = () => {
    try {
      const p = domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Pointer lock may be unavailable inside sandboxed frames; drag-look remains active.
        });
      }
    } catch {
      // Safe fallback to drag-look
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
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerdown', onPointerDown);
    domElement.removeEventListener('wheel', onWheel);
    domElement.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    exitLock();
  };

  return {
    setActive: (val) => {
      active = val;
      if (!val) {
        keys.clear();
        isDragging = false;
        velocity.set(0, 0, 0);
        transitionActive = false;
      }
    },
    syncFromCamera: (liftY = 0) => {
      if (liftY !== 0) camera.position.y += liftY;
      _euler.setFromQuaternion(camera.quaternion, 'YXZ');
      targetYaw = currentYaw = _euler.y;
      targetPitch = currentPitch = clampPitch(_euler.x);
      velocity.set(0, 0, 0);
      transitionActive = false;
    },
    update,
    setPose,
    getSpeed: () => speed,
    requestLock,
    exitLock,
    dispose,
  };
}
