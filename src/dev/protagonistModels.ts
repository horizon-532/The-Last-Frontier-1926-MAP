import * as THREE from 'three';

/**
 * TEMPORARY EXPLORATION CHARACTER & COMPANION HORSE RIGS
 * Strictly isolated inside /src/dev so they are never mixed into the exported
 * Blackwater County world GLB/JSON manifest.
 *
 * Protagonist: weathered 1926 Western frontier traveler (duster coat, vest,
 * cream shirt, neckerchief, cartridge belt, riding boots, Stetson hat).
 * Companion Horse: chestnut Quarter Horse with Western saddle, bedroll, bridle,
 * and idle animations. Explicitly NON-rideable (visual companion only).
 */

export interface ProtagonistRig {
  root: THREE.Group;
  animate: (horizontalSpeed: number, isGrounded: boolean, dt: number, elapsed: number) => void;
  dispose: () => void;
}

export interface CompanionHorseRig {
  root: THREE.Group;
  animate: (elapsed: number) => void;
  dispose: () => void;
}

function makeContactShadow(width: number, depth: number): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; tex: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  grad.addColorStop(0, 'rgba(18, 13, 9, 0.56)');
  grad.addColorStop(0.55, 'rgba(18, 13, 9, 0.24)');
  grad.addColorStop(1, 'rgba(18, 13, 9, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const geo = new THREE.PlaneGeometry(width, depth);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.035;
  mesh.renderOrder = 1;
  return { mesh, mat, tex };
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function buildProtagonistRig(): ProtagonistRig {
  const root = new THREE.Group();
  root.name = 'Temp_Protagonist';

  const mats: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  const skinMat = reg(new THREE.MeshStandardMaterial({ color: '#c89674', roughness: 0.72, metalness: 0.0 }));
  const shirtMat = reg(new THREE.MeshStandardMaterial({ color: '#dfd3bc', roughness: 0.92, metalness: 0.0 }));
  const vestMat = reg(new THREE.MeshStandardMaterial({ color: '#3b2c22', roughness: 0.85, metalness: 0.02 }));
  const coatMat = reg(new THREE.MeshStandardMaterial({ color: '#5c4632', roughness: 0.94, metalness: 0.0 }));
  const pantsMat = reg(new THREE.MeshStandardMaterial({ color: '#3a3b40', roughness: 0.92, metalness: 0.0 }));
  const bootMat = reg(new THREE.MeshStandardMaterial({ color: '#2b1c14', roughness: 0.52, metalness: 0.08 }));
  const hatMat = reg(new THREE.MeshStandardMaterial({ color: '#2f241c', roughness: 0.88, metalness: 0.0 }));
  const bandanaMat = reg(new THREE.MeshStandardMaterial({ color: '#7e2a23', roughness: 0.9, metalness: 0.0 }));
  const hairMat = reg(new THREE.MeshStandardMaterial({ color: '#38261a', roughness: 0.88, metalness: 0.0 }));
  const brassMat = reg(new THREE.MeshStandardMaterial({ color: '#c59d4a', roughness: 0.28, metalness: 0.85 }));

  const shadow = makeContactShadow(1.15, 1.05);
  root.add(shadow.mesh);

  // Body pivot for subtle vertical bobbing & forward run lean
  const body = new THREE.Group();
  root.add(body);

  // Pelvis / hips
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  body.add(hips);
  addPart(hips, new THREE.BoxGeometry(0.36, 0.2, 0.22), pantsMat, 0, 0, 0);

  // Leather belt & brass buckle
  addPart(hips, new THREE.BoxGeometry(0.39, 0.065, 0.245), bootMat, 0, 0.065, 0);
  addPart(hips, new THREE.BoxGeometry(0.08, 0.075, 0.04), brassMat, 0, 0.065, 0.13);

  // Duster coat split tails hanging behind/beside legs
  const coatTailL = new THREE.Group();
  coatTailL.position.set(-0.14, 0.04, -0.05);
  addPart(coatTailL, new THREE.BoxGeometry(0.22, 0.56, 0.12), coatMat, 0, -0.26, -0.05);
  hips.add(coatTailL);

  const coatTailR = new THREE.Group();
  coatTailR.position.set(0.14, 0.04, -0.05);
  addPart(coatTailR, new THREE.BoxGeometry(0.22, 0.56, 0.12), coatMat, 0, -0.26, -0.05);
  hips.add(coatTailR);

  // Torso (shirt, leather vest, open weathered duster shoulders & lapels)
  const torso = new THREE.Group();
  torso.position.y = 0.1;
  hips.add(torso);
  addPart(torso, new THREE.BoxGeometry(0.38, 0.5, 0.22), vestMat, 0, 0.25, 0);
  addPart(torso, new THREE.BoxGeometry(0.16, 0.42, 0.05), shirtMat, 0, 0.27, 0.1);
  // Coat side panels & broad shoulder mantle
  addPart(torso, new THREE.BoxGeometry(0.14, 0.52, 0.25), coatMat, -0.17, 0.26, -0.01);
  addPart(torso, new THREE.BoxGeometry(0.14, 0.52, 0.25), coatMat, 0.17, 0.26, -0.01);
  addPart(torso, new THREE.BoxGeometry(0.46, 0.52, 0.11), coatMat, 0, 0.26, -0.09);
  addPart(torso, new THREE.BoxGeometry(0.5, 0.13, 0.27), coatMat, 0, 0.48, -0.01);
  // Brass vest buttons
  for (let i = 0; i < 3; i++) {
    addPart(torso, new THREE.CylinderGeometry(0.014, 0.014, 0.02, 6), brassMat, 0, 0.14 + i * 0.11, 0.13, Math.PI / 2);
  }
  // Crimson frontier neckerchief bandana
  addPart(torso, new THREE.CylinderGeometry(0.115, 0.15, 0.11, 10), bandanaMat, 0, 0.54, 0.01);
  addPart(torso, new THREE.ConeGeometry(0.09, 0.16, 4), bandanaMat, 0, 0.44, 0.12, Math.PI, Math.PI / 4, 0);

  // Head & iconic broad-brimmed Stetson hat
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.01);
  torso.add(head);
  addPart(head, new THREE.CylinderGeometry(0.068, 0.08, 0.12, 8), skinMat, 0, -0.02, 0);
  addPart(head, new THREE.SphereGeometry(0.125, 12, 10), skinMat, 0, 0.12, 0);
  addPart(head, new THREE.BoxGeometry(0.16, 0.08, 0.1), skinMat, 0, 0.04, 0.05); // strong jaw
  addPart(head, new THREE.BoxGeometry(0.032, 0.048, 0.04), skinMat, 0, 0.11, 0.125); // nose
  addPart(head, new THREE.BoxGeometry(0.1, 0.028, 0.035), hairMat, 0, 0.068, 0.115); // mustache
  addPart(head, new THREE.BoxGeometry(0.22, 0.12, 0.13), hairMat, 0, 0.12, -0.045); // hair back

  // Hat brim + pinched Western crown + leather band
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.31, 0.024, 18), hatMat);
  brim.scale.set(0.95, 1, 1.12);
  brim.position.set(0, 0.215, 0.01);
  brim.rotation.x = -0.05;
  brim.castShadow = true;
  head.add(brim);
  addPart(head, new THREE.CylinderGeometry(0.12, 0.145, 0.16, 12), hatMat, 0, 0.295, 0);
  addPart(head, new THREE.CylinderGeometry(0.146, 0.146, 0.032, 12), bootMat, 0, 0.238, 0);
  addPart(head, new THREE.BoxGeometry(0.03, 0.028, 0.018), brassMat, 0.142, 0.238, 0.02);

  // Articulated Arms (facing +Z)
  const makeArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.27, 0.45, 0);
    addPart(pivot, new THREE.CylinderGeometry(0.066, 0.058, 0.3, 8), coatMat, 0, -0.13, 0);
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.28, 0);
    addPart(forearm, new THREE.CylinderGeometry(0.054, 0.048, 0.28, 8), coatMat, 0, -0.12, 0);
    addPart(forearm, new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), shirtMat, 0, -0.26, 0);
    addPart(forearm, new THREE.SphereGeometry(0.046, 8, 7), skinMat, 0, -0.31, 0.01);
    pivot.add(forearm);
    torso.add(pivot);
    return { pivot, forearm };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Articulated Legs with leather riding boots
  const makeLeg = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, -0.05, 0);
    addPart(pivot, new THREE.CylinderGeometry(0.088, 0.072, 0.44, 8), pantsMat, 0, -0.21, 0);
    const shin = new THREE.Group();
    shin.position.set(0, -0.43, 0);
    addPart(shin, new THREE.CylinderGeometry(0.07, 0.064, 0.4, 8), bootMat, 0, -0.2, 0);
    // Boot foot + subtle heel
    addPart(shin, new THREE.BoxGeometry(0.11, 0.085, 0.24), bootMat, 0, -0.41, 0.05);
    addPart(shin, new THREE.BoxGeometry(0.095, 0.035, 0.07), brassMat, 0, -0.39, -0.075); // tiny spur glint
    pivot.add(shin);
    hips.add(pivot);
    return { pivot, shin };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  let gaitPhase = 0;

  const animate = (horizontalSpeed: number, isGrounded: boolean, dt: number, elapsed: number) => {
    const normSpeed = Math.min(1.0, horizontalSpeed / 9.0);
    const isMoving = horizontalSpeed > 0.25;
    if (isMoving && isGrounded) {
      gaitPhase += dt * (4.2 + normSpeed * 7.2);
    }

    const swing = isMoving && isGrounded ? Math.sin(gaitPhase) * (0.36 + normSpeed * 0.44) : 0;
    const bob = isMoving && isGrounded ? Math.abs(Math.sin(gaitPhase)) * (0.035 + normSpeed * 0.04) : Math.sin(elapsed * 2.0) * 0.012;
    const lean = isMoving ? 0.05 + normSpeed * 0.14 : 0;

    body.position.y = bob;
    torso.rotation.x = THREE.MathUtils.damp(torso.rotation.x, lean, 10, dt);

    legL.pivot.rotation.x = THREE.MathUtils.damp(legL.pivot.rotation.x, swing, 12, dt);
    legR.pivot.rotation.x = THREE.MathUtils.damp(legR.pivot.rotation.x, -swing, 12, dt);
    legL.shin.rotation.x = THREE.MathUtils.damp(legL.shin.rotation.x, Math.max(0, -swing) * 0.85, 12, dt);
    legR.shin.rotation.x = THREE.MathUtils.damp(legR.shin.rotation.x, Math.max(0, swing) * 0.85, 12, dt);

    armL.pivot.rotation.x = THREE.MathUtils.damp(armL.pivot.rotation.x, -swing * 0.82, 12, dt);
    armR.pivot.rotation.x = THREE.MathUtils.damp(armR.pivot.rotation.x, swing * 0.82, 12, dt);
    armL.forearm.rotation.x = THREE.MathUtils.damp(armL.forearm.rotation.x, isMoving ? -0.25 - normSpeed * 0.35 : -0.1, 10, dt);
    armR.forearm.rotation.x = THREE.MathUtils.damp(armR.forearm.rotation.x, isMoving ? -0.25 - normSpeed * 0.35 : -0.1, 10, dt);

    // Coat tails trail gently behind stride
    const tailSweep = isMoving ? 0.14 + normSpeed * 0.3 : 0.02 + Math.sin(elapsed * 1.4) * 0.02;
    coatTailL.rotation.x = THREE.MathUtils.damp(coatTailL.rotation.x, tailSweep - swing * 0.15, 8, dt);
    coatTailR.rotation.x = THREE.MathUtils.damp(coatTailR.rotation.x, tailSweep + swing * 0.15, 8, dt);
    head.rotation.y = Math.sin(elapsed * 0.55) * (isMoving ? 0.02 : 0.07);
  };

  const dispose = () => {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry) m.geometry.dispose();
    });
    for (const m of mats) m.dispose();
    shadow.mat.dispose();
    shadow.tex.dispose();
  };

  return { root, animate, dispose };
}

export function buildCompanionHorseRig(): CompanionHorseRig {
  const root = new THREE.Group();
  root.name = 'Temp_Companion_Horse_NonRideable';

  const mats: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  const coatMat = reg(new THREE.MeshStandardMaterial({ color: '#6b3e23', roughness: 0.68, metalness: 0.02 }));
  const darkHairMat = reg(new THREE.MeshStandardMaterial({ color: '#1e1612', roughness: 0.88, metalness: 0.0 }));
  const hoofMat = reg(new THREE.MeshStandardMaterial({ color: '#26211e', roughness: 0.52, metalness: 0.05 }));
  const blazeMat = reg(new THREE.MeshStandardMaterial({ color: '#e8e0d2', roughness: 0.8, metalness: 0.0 }));
  const leatherMat = reg(new THREE.MeshStandardMaterial({ color: '#3f2616', roughness: 0.55, metalness: 0.04 }));
  const blanketMat = reg(new THREE.MeshStandardMaterial({ color: '#6e2e28', roughness: 0.94, metalness: 0.0 }));
  const bedrollMat = reg(new THREE.MeshStandardMaterial({ color: '#8f846e', roughness: 0.92, metalness: 0.0 }));
  const brassMat = reg(new THREE.MeshStandardMaterial({ color: '#c49b4f', roughness: 0.3, metalness: 0.82 }));

  const shadow = makeContactShadow(2.7, 1.35);
  root.add(shadow.mesh);

  // Horse faces +Z locally
  const body = new THREE.Group();
  body.position.y = 1.24;
  root.add(body);

  // Muscular torso / barrel chest / hindquarters
  addPart(body, new THREE.BoxGeometry(0.62, 0.58, 1.48), coatMat, 0, 0, 0);
  addPart(body, new THREE.SphereGeometry(0.35, 12, 10), coatMat, 0, 0.02, 0.68);
  addPart(body, new THREE.SphereGeometry(0.34, 12, 10), coatMat, 0, 0.03, -0.68);

  // Western saddle blanket, leather saddle, horn, cantle, saddlebags & bedroll
  addPart(body, new THREE.BoxGeometry(0.68, 0.24, 0.82), blanketMat, 0, 0.24, 0.04);
  addPart(body, new THREE.BoxGeometry(0.58, 0.14, 0.54), leatherMat, 0, 0.34, 0.02);
  addPart(body, new THREE.BoxGeometry(0.46, 0.18, 0.1), leatherMat, 0, 0.44, -0.22, -0.25); // cantle
  addPart(body, new THREE.CylinderGeometry(0.035, 0.055, 0.18, 8), leatherMat, 0, 0.46, 0.25); // saddle horn
  addPart(body, new THREE.CylinderGeometry(0.11, 0.11, 0.58, 10), bedrollMat, 0, 0.43, -0.4, 0, 0, Math.PI / 2); // bedroll
  // Saddlebags & stirrups
  for (const sx of [-1, 1]) {
    addPart(body, new THREE.BoxGeometry(0.12, 0.26, 0.28), leatherMat, sx * 0.36, 0.06, -0.32);
    addPart(body, new THREE.BoxGeometry(0.03, 0.52, 0.06), leatherMat, sx * 0.34, 0.02, 0.08);
    addPart(body, new THREE.BoxGeometry(0.06, 0.1, 0.12), brassMat, sx * 0.34, -0.24, 0.08);
  }

  // Articulated arched neck & head
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.14, 0.78);
  body.add(neckPivot);
  addPart(neckPivot, new THREE.BoxGeometry(0.28, 0.76, 0.36), coatMat, 0, 0.26, 0.18, 0.58);
  // Flowing dark mane along top crest
  addPart(neckPivot, new THREE.BoxGeometry(0.08, 0.68, 0.14), darkHairMat, 0, 0.32, 0.0, 0.58);

  const head = new THREE.Group();
  head.position.set(0, 0.6, 0.38);
  neckPivot.add(head);
  addPart(head, new THREE.BoxGeometry(0.24, 0.28, 0.52), coatMat, 0, -0.02, 0.18, 0.22);
  addPart(head, new THREE.BoxGeometry(0.09, 0.04, 0.42), blazeMat, 0, 0.08, 0.2, 0.22); // white blaze
  addPart(head, new THREE.BoxGeometry(0.26, 0.04, 0.04), leatherMat, 0, 0.0, 0.04, 0.22); // bridle strap
  addPart(head, new THREE.BoxGeometry(0.26, 0.05, 0.05), leatherMat, 0, -0.06, 0.36, 0.22); // noseband
  const earL = addPart(head, new THREE.ConeGeometry(0.042, 0.15, 6), coatMat, -0.075, 0.18, 0.02, -0.1, 0, 0.18);
  const earR = addPart(head, new THREE.ConeGeometry(0.042, 0.15, 6), coatMat, 0.075, 0.18, 0.02, -0.1, 0, -0.18);

  // Flowing tail pivot
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.14, -0.96);
  body.add(tailPivot);
  addPart(tailPivot, new THREE.CylinderGeometry(0.05, 0.095, 0.84, 7), darkHairMat, 0, -0.38, -0.1, -0.24);

  // Four sculpted grounded legs with dark hooves
  const legCoords: Array<[number, number]> = [[-0.2, 0.62], [0.2, 0.62], [-0.2, -0.62], [0.2, -0.62]];
  for (const [lx, lz] of legCoords) {
    addPart(root, new THREE.CylinderGeometry(0.086, 0.064, 0.56, 8), coatMat, lx, 0.84, lz);
    addPart(root, new THREE.CylinderGeometry(0.06, 0.05, 0.48, 8), coatMat, lx, 0.34, lz);
    addPart(root, new THREE.CylinderGeometry(0.065, 0.075, 0.12, 8), hoofMat, lx, 0.06, lz);
  }

  const animate = (elapsed: number) => {
    // Gentle calm breathing & subtle idle gestures
    body.scale.set(1 + Math.sin(elapsed * 1.4) * 0.012, 1 + Math.sin(elapsed * 1.4) * 0.01, 1);
    neckPivot.rotation.x = Math.sin(elapsed * 0.65) * 0.055;
    head.rotation.y = Math.sin(elapsed * 0.38) * 0.08;
    tailPivot.rotation.z = Math.sin(elapsed * 2.1) * 0.14;
    earL.rotation.x = -0.1 + Math.pow(Math.max(0, Math.sin(elapsed * 0.9)), 12) * 0.28;
    earR.rotation.x = -0.1 + Math.pow(Math.max(0, Math.sin(elapsed * 0.9 + 1.1)), 12) * 0.25;
  };

  const dispose = () => {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry) m.geometry.dispose();
    });
    for (const m of mats) m.dispose();
    shadow.mat.dispose();
    shadow.tex.dispose();
  };

  return { root, animate, dispose };
}
