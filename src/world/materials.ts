import * as THREE from 'three';
import { createSeededRandom } from './worldConfig';

/**
 * AAA procedural PBR material library for Blackwater County (1926).
 * Features:
 * - True tangent-space Normal Maps (3x3 wrapping Sobel from height canvases)
 * - Roughness Maps & weathered Albedo Maps with base/crevice AO
 * - Alpha-cutout botanical foliage textures (Ponderosa pine boughs, cottonwood
 *   leaf sprays, silvery sagebrush twigs, arched prairie grass tufts, river reeds)
 * - World-space slope-stratified terrain shader (automatic sedimentary cliffs,
 *   erosion gullies, macro anti-tiling, pine floor, snow crests — zero extra texture fetches)
 * - Feathered alpha-edged dirt roads with wheel ruts & compacted-earth roughness
 * - Rich multi-octave flowing River Water Shader with sky/cloud/mountain reflections,
 *   shallow caustics, foam eddies, solar sparkles, and soft shoreline feathering
 */

export interface MaterialLibrary {
  woodRaw: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  woodAged: THREE.MeshStandardMaterial;
  woodBoardwalk: THREE.MeshStandardMaterial;
  woodSleeper: THREE.MeshStandardMaterial;
  clapboardWhite: THREE.MeshStandardMaterial;
  clapboardCream: THREE.MeshStandardMaterial;
  clapboardSage: THREE.MeshStandardMaterial;
  clapboardBlue: THREE.MeshStandardMaterial;
  clapboardOchre: THREE.MeshStandardMaterial;
  clapboardRed: THREE.MeshStandardMaterial;
  clapboardCedar: THREE.MeshStandardMaterial;
  brickRed: THREE.MeshStandardMaterial;
  brickBrown: THREE.MeshStandardMaterial;
  brickTan: THREE.MeshStandardMaterial;
  sandstone: THREE.MeshStandardMaterial;
  stoneFoundation: THREE.MeshStandardMaterial;
  baseAoSkirt: THREE.MeshBasicMaterial;
  shingleDark: THREE.MeshStandardMaterial;
  shingleBrown: THREE.MeshStandardMaterial;
  shingleSlate: THREE.MeshStandardMaterial;
  corrugatedTin: THREE.MeshStandardMaterial;
  corrugatedRust: THREE.MeshStandardMaterial;
  siloMetal: THREE.MeshStandardMaterial;
  ironBlack: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  railSteel: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  windowAmber: THREE.MeshStandardMaterial;
  windowDark: THREE.MeshStandardMaterial;
  canvasAwningRed: THREE.MeshStandardMaterial;
  canvasAwningGreen: THREE.MeshStandardMaterial;
  canvasAwningCream: THREE.MeshStandardMaterial;
  hayBale: THREE.MeshStandardMaterial;
  barrelWood: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  waterTrough: THREE.MeshStandardMaterial;
  riverWater: THREE.ShaderMaterial;
  wetRiverRock: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  terrainGround: THREE.MeshStandardMaterial;
  terrainDistant: THREE.MeshStandardMaterial;
  roadMain: THREE.MeshStandardMaterial;
  roadDirt: THREE.MeshStandardMaterial;
  yardDirt: THREE.MeshStandardMaterial;
  ballastGravel: THREE.MeshStandardMaterial;
  wheatField: THREE.MeshStandardMaterial;
  barleyField: THREE.MeshStandardMaterial;
  plowedSoil: THREE.MeshStandardMaterial;
  barkPine: THREE.MeshStandardMaterial;
  barkCottonwood: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  cottonwoodFoliage: THREE.MeshStandardMaterial;
  sagebrush: THREE.MeshStandardMaterial;
  riverReeds: THREE.MeshStandardMaterial;
  rockSandstone: THREE.MeshStandardMaterial;
  rockGranite: THREE.MeshStandardMaterial;
  dryGrass: THREE.MeshStandardMaterial;
  crossbuckWhite: THREE.MeshStandardMaterial;
  boxcarRed: THREE.MeshStandardMaterial;
  tankCarBlack: THREE.MeshStandardMaterial;
  graniteTunnel: THREE.MeshStandardMaterial;
  headstone: THREE.MeshStandardMaterial;
  createSignMaterial: (
    title: string,
    subtitle?: string,
    bgHex?: string,
    fgHex?: string,
    borderHex?: string,
  ) => THREE.MeshStandardMaterial;
  setAnisotropy: (anisotropy: number) => void;
  updateWater: (elapsedSeconds: number) => void;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
  clampS = false,
  clampT = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clampS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height canvas into a true tangent-space OpenGL normal map
 * using a seamless wrapping 3x3 Sobel filter.
 */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.6): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const [nCanvas, nCtx] = makeCanvas(w, h);
  const dst = nCtx.createImageData(w, h);
  const out = dst.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dst, 0, 0);
  return nCanvas;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shiftRgb([r, g, b]: [number, number, number], delta: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r + delta)},${clamp(g + delta * 0.96)},${clamp(b + delta * 0.9)})`;
}

// ---------------------------------------------------------------------------
// ARCHITECTURAL & STRUCTURAL PBR MAP GENERATORS
// ---------------------------------------------------------------------------

function makePlankMaps(
  baseHex: string,
  planks: number,
  horizontal: boolean,
  seed: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  contrast = 26,
  addWeathering = true,
  normalStrength = 2.8,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 512;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#909090';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d8d8d8';
  rctx.fillRect(0, 0, size, size);

  const step = size / planks;
  for (let i = 0; i < planks; i++) {
    const shade = (rand() - 0.5) * contrast * 2;
    const x = horizontal ? 0 : i * step;
    const y = horizontal ? i * step : 0;
    const w = horizontal ? size : step;
    const h = horizontal ? step : size;

    ctx.fillStyle = shiftRgb(base, shade);
    ctx.fillRect(x, y, w, h);

    const hv = Math.round(145 + (rand() - 0.5) * 44);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, w, h);

    const rv = Math.round(196 + (rand() - 0.5) * 42);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, w, h);

    // Rich wood grain fibers & age checks
    for (let g = 0; g < 38; g++) {
      const gs = (rand() - 0.5) * 24;
      ctx.fillStyle = gs > 0 ? 'rgba(255,244,220,0.085)' : 'rgba(20,12,6,0.12)';
      hctx.fillStyle = gs > 0 ? 'rgba(228,228,228,0.14)' : 'rgba(48,48,48,0.18)';
      if (horizontal) {
        const gy = y + rand() * h;
        const gh = 1 + rand() * 2.6;
        ctx.fillRect(0, gy, size, gh);
        hctx.fillRect(0, gy, size, gh);
      } else {
        const gx = x + rand() * w;
        const gw = 1 + rand() * 2.6;
        ctx.fillRect(gx, 0, gw, size);
        hctx.fillRect(gx, 0, gw, size);
      }
    }

    // Subtle knot rings
    if (rand() > 0.55) {
      const kx = horizontal ? rand() * size : x + w * (0.25 + rand() * 0.5);
      const ky = horizontal ? y + h * (0.25 + rand() * 0.5) : rand() * size;
      ctx.fillStyle = 'rgba(26,15,8,0.32)';
      hctx.fillStyle = 'rgba(35,35,35,0.48)';
      ctx.beginPath();
      ctx.ellipse(kx, ky, horizontal ? 8 : 3, horizontal ? 3 : 8, 0, 0, Math.PI * 2);
      ctx.fill();
      hctx.beginPath();
      hctx.ellipse(kx, ky, horizontal ? 8 : 3, horizontal ? 3 : 8, 0, 0, Math.PI * 2);
      hctx.fill();
    }

    // Butt-joints & rusted nail heads
    if (rand() > 0.2) {
      const jPos = Math.floor(rand() * (size - 16)) + 8;
      ctx.fillStyle = 'rgba(18,12,6,0.58)';
      hctx.fillStyle = '#151515';
      if (horizontal) {
        ctx.fillRect(jPos, y, 3, h);
        hctx.fillRect(jPos, y, 3, h);
        ctx.fillStyle = 'rgba(20,14,10,0.58)';
        ctx.fillRect(jPos + 6, y + h * 0.24, 3.5, 3.5);
        ctx.fillRect(jPos + 6, y + h * 0.72, 3.5, 3.5);
      } else {
        ctx.fillRect(x, jPos, w, 3);
        hctx.fillRect(x, jPos, w, 3);
      }
    }

    // Deep bevel seam with crevice AO + warm catchlight lip
    ctx.fillStyle = 'rgba(14,8,4,0.62)';
    hctx.fillStyle = '#101010';
    rctx.fillStyle = '#f8f8f8';
    if (horizontal) {
      ctx.fillRect(0, y + h - 4, size, 4);
      ctx.fillStyle = 'rgba(255,248,232,0.18)';
      ctx.fillRect(0, y, size, 2.5);
      hctx.fillRect(0, y + h - 4, size, 4);
      rctx.fillRect(0, y + h - 4, size, 4);
    } else {
      ctx.fillRect(x + w - 4, 0, 4, size);
      hctx.fillRect(x + w - 4, 0, 4, size);
      rctx.fillRect(x + w - 4, 0, 4, size);
    }
  }

  // Sun-bleached upper patina, dusty bottom grime & rain streaks
  if (addWeathering) {
    const grad = ctx.createLinearGradient(0, size * 0.58, 0, size);
    grad.addColorStop(0, 'rgba(65,48,30,0)');
    grad.addColorStop(1, 'rgba(42,30,18,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, size * 0.58, size, size * 0.42);

    for (let s = 0; s < 18; s++) {
      const sx = rand() * size;
      const sw = 7 + rand() * 24;
      const sg = ctx.createLinearGradient(sx, 0, sx, size * 0.48);
      sg.addColorStop(0, 'rgba(30,22,14,0.14)');
      sg.addColorStop(1, 'rgba(30,22,14,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(sx, 0, sw, size * 0.48);
    }
  }

  const normalCanvas = heightToNormalCanvas(cHeight, normalStrength);
  return {
    map: configureTexture(cColor, repeatX, repeatY, true, anisotropy),
    normal: configureTexture(normalCanvas, repeatX, repeatY, false, anisotropy),
    rough: configureTexture(cRough, repeatX, repeatY, false, anisotropy),
  };
}

function makeBarkMaps(
  baseHex: string,
  furrowHex: string,
  seed: number,
  anisotropy: number,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 256;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  ctx.fillStyle = furrowHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#202020';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#f2f2f2';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 64; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 5 + rand() * 14;
    const h = 36 + rand() * 110;
    const d = (rand() - 0.5) * 34;
    ctx.fillStyle = shiftRgb(base, d);
    ctx.fillRect(x, y, w, h);
    ctx.fillRect(x, y - size, w, h);
    const hv = Math.round(135 + rand() * 90);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x + 1, y, Math.max(2, w - 2), h);
    hctx.fillRect(x + 1, y - size, Math.max(2, w - 2), h);
    const rv = Math.round(215 + rand() * 35);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, w, h);
  }

  for (let i = 0; i < 380; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(18,12,8,0.28)' : 'rgba(215,195,165,0.12)';
    ctx.fillRect(rand() * size, rand() * size, 2, 8 + rand() * 20);
  }

  return {
    map: configureTexture(cColor, 1, 2.5, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(cHeight, 3.8), 1, 2.5, false, anisotropy),
    rough: configureTexture(cRough, 1, 2.5, false, anisotropy),
  };
}

function makeRockMaps(
  baseHex: string,
  crackHex: string,
  seed: number,
  anisotropy: number,
  repeatX = 1.5,
  repeatY = 1.5,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 256;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#888888';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#e0e0e0';
  rctx.fillRect(0, 0, size, size);

  // Horizontal sedimentary rock strata bands
  for (let y = 0; y < size; y += 6) {
    const band = Math.sin(y * 0.14 + seed) * 14 + (rand() - 0.5) * 18;
    ctx.fillStyle = shiftRgb(base, band);
    ctx.globalAlpha = 0.45;
    ctx.fillRect(0, y, size, 6 + rand() * 6);
    const hv = Math.max(20, Math.min(240, Math.round(135 + band * 2.5)));
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.globalAlpha = 0.5;
    hctx.fillRect(0, y, size, 6 + rand() * 5);
  }
  ctx.globalAlpha = 1;
  hctx.globalAlpha = 1;

  // Fractures & rock chips
  ctx.strokeStyle = crackHex;
  hctx.strokeStyle = '#1a1a1a';
  for (let i = 0; i < 24; i++) {
    let px = rand() * size;
    let py = rand() * size;
    ctx.lineWidth = 1 + rand() * 2;
    hctx.lineWidth = 1.5 + rand() * 2;
    ctx.globalAlpha = 0.35 + rand() * 0.35;
    ctx.beginPath();
    hctx.beginPath();
    ctx.moveTo(px, py);
    hctx.moveTo(px, py);
    for (let s = 0; s < 5; s++) {
      px += (rand() - 0.5) * 38;
      py += (rand() - 0.35) * 26;
      ctx.lineTo(px, py);
      hctx.lineTo(px, py);
    }
    ctx.stroke();
    hctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 2200; i++) {
    const d = (rand() - 0.5) * 42;
    ctx.fillStyle = shiftRgb(base, d);
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
    const rv = Math.max(120, Math.min(250, Math.round(215 + (rand() - 0.5) * 48)));
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(rand() * size, rand() * size, 3, 3);
  }

  return {
    map: configureTexture(cColor, repeatX, repeatY, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(cHeight, 3.6), repeatX, repeatY, false, anisotropy),
    rough: configureTexture(cRough, repeatX, repeatY, false, anisotropy),
  };
}

function makeBrickMaps(
  baseHex: string,
  mortarHex: string,
  seed: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  normalStrength = 3.6,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 512;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#222222';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#f2f2f2';
  rctx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 4.2;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset + mortar * 0.5;
      const by = r * rowH + mortar * 0.5;
      const bw = colW - mortar;
      const bh = rowH - mortar;
      const delta = (rand() - 0.5) * 52;
      ctx.fillStyle = shiftRgb(base, delta);
      ctx.fillRect(bx, by, bw, bh);

      const hv = Math.round(182 + (rand() - 0.5) * 55);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(bx, by, bw, bh);

      const rv = Math.round(196 + (rand() - 0.5) * 44);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(bx, by, bw, bh);

      for (let s = 0; s < 10; s++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(20,10,6,0.16)' : 'rgba(255,235,215,0.1)';
        ctx.fillRect(bx + rand() * bw, by + rand() * bh, 4, 3);
        hctx.fillStyle = rand() > 0.5 ? 'rgba(75,75,75,0.34)' : 'rgba(235,235,235,0.22)';
        hctx.fillRect(bx + rand() * bw, by + rand() * bh, 3, 3);
      }
    }
  }

  // Subtle base AO grime & efflorescence
  const grad = ctx.createLinearGradient(0, size * 0.62, 0, size);
  grad.addColorStop(0, 'rgba(30,22,16,0)');
  grad.addColorStop(1, 'rgba(28,20,14,0.3)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, size * 0.62, size, size * 0.38);

  const normalCanvas = heightToNormalCanvas(cHeight, normalStrength);
  return {
    map: configureTexture(cColor, repeatX, repeatY, true, anisotropy),
    normal: configureTexture(normalCanvas, repeatX, repeatY, false, anisotropy),
    rough: configureTexture(cRough, repeatX, repeatY, false, anisotropy),
  };
}

function makeShingleMaps(
  baseHex: string,
  seed: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 512;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  ctx.fillStyle = shiftRgb(base, -32);
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#1c1c1c';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#e8e8e8';
  rctx.fillRect(0, 0, size, size);

  const rows = 14;
  const cols = 12;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const off = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + off + 1.5;
      const y = r * rowH;
      const w = colW - 3;
      const h = rowH - 2;
      ctx.fillStyle = shiftRgb(base, (rand() - 0.5) * 40);
      ctx.fillRect(x, y, w, h);

      const hGrad = hctx.createLinearGradient(0, y, 0, y + h);
      const hvTop = Math.round(92 + (rand() - 0.5) * 28);
      const hvBot = Math.round(218 + (rand() - 0.5) * 32);
      hGrad.addColorStop(0, `rgb(${hvTop},${hvTop},${hvTop})`);
      hGrad.addColorStop(1, `rgb(${hvBot},${hvBot},${hvBot})`);
      hctx.fillStyle = hGrad;
      hctx.fillRect(x, y, w, h - 3);

      ctx.fillStyle = 'rgba(10,6,3,0.6)';
      ctx.fillRect(x, y + h - 4.5, w, 4.5);

      const rv = Math.round(202 + (rand() - 0.5) * 40);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, w, h - 3);
    }
  }

  const normalCanvas = heightToNormalCanvas(cHeight, 3.8);
  return {
    map: configureTexture(cColor, repeatX, repeatY, true, anisotropy),
    normal: configureTexture(normalCanvas, repeatX, repeatY, false, anisotropy),
    rough: configureTexture(cRough, repeatX, repeatY, false, anisotropy),
  };
}

function makeCorrugatedMaps(
  baseHex: string,
  rustAmount: number,
  seed: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 512;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  const ribs = 24;
  const ribW = size / ribs;
  for (let x = 0; x < size; x++) {
    const phase = ((x % ribW) / ribW) * Math.PI * 2;
    const s = Math.sin(phase);
    ctx.fillStyle = shiftRgb(base, s * 28);
    ctx.fillRect(x, 0, 1, size);
    const hv = Math.round(128 + s * 105);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, 0, 1, size);
    const rv = Math.round(112 - s * 22);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, 0, 1, size);
  }

  if (rustAmount > 0) {
    for (let i = 0; i < Math.round(135 * rustAmount); i++) {
      const rx = rand() * size;
      const ry = rand() * size;
      const rw = 5 + rand() * 24;
      const rh = 24 + rand() * 145;
      const grad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
      grad.addColorStop(0, `rgba(128, 56, 24, ${0.2 + rand() * 0.36})`);
      grad.addColorStop(1, 'rgba(128, 56, 24, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, rw, rh);

      const rGrad = rctx.createLinearGradient(rx, ry, rx, ry + rh);
      rGrad.addColorStop(0, `rgba(245, 245, 245, ${0.42 + rand() * 0.45})`);
      rGrad.addColorStop(1, 'rgba(245, 245, 245, 0)');
      rctx.fillStyle = rGrad;
      rctx.fillRect(rx, ry, rw, rh);
    }
  }

  const normalCanvas = heightToNormalCanvas(cHeight, 3.2);
  return {
    map: configureTexture(cColor, repeatX, repeatY, true, anisotropy),
    normal: configureTexture(normalCanvas, repeatX, repeatY, false, anisotropy),
    rough: configureTexture(cRough, repeatX, repeatY, false, anisotropy),
  };
}

function makeNoiseGroundMaps(
  baseHex: string,
  grainDelta: number,
  seed: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  normalStrength = 2.4,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 512;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#eaeaea';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 16 + rand() * 74;
    const d = (rand() - 0.5) * grainDelta * 0.85;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, shiftRgb(base, d));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 12000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 4.2;
    const d = (rand() - 0.5) * grainDelta;
    ctx.fillStyle = shiftRgb(base, d);
    ctx.fillRect(x, y, r, r);

    const hv = Math.round(128 + d * 2.4);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, r, r);

    const rv = Math.round(230 + (rand() - 0.5) * 32);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, r, r);
  }

  const normalCanvas = heightToNormalCanvas(cHeight, normalStrength);
  return {
    map: configureTexture(cColor, repeatX, repeatY, true, anisotropy),
    normal: configureTexture(normalCanvas, repeatX, repeatY, false, anisotropy),
    rough: configureTexture(cRough, repeatX, repeatY, false, anisotropy),
  };
}

/**
 * Generates realistic Western dirt/gravel roads with soft irregular feathered alpha
 * edges (blending organically into prairie grass), compacted twin wheel ruts with
 * damp sheen contrast, scattered pebbles, and dusty center crown.
 */
function makeFeatheredRoadMaps(
  baseHex: string,
  seed: number,
  repeatY: number,
  anisotropy: number,
  isMainStreet: boolean,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const size = 512;
  const rand = createSeededRandom(seed);
  const base = hexToRgb(baseHex);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  const [cRough, rctx] = makeCanvas(size, size);

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#888888';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#e8e8e8';
  rctx.fillRect(0, 0, size, size);

  // Subtle shoulder dust & gravel mottling
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 14 + rand() * 52;
    const d = (rand() - 0.5) * 38;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, shiftRgb(base, d));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Fine gravel, dust & pebbles scattered across roadbed
  for (let i = 0; i < 10500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.8;
    const d = (rand() - 0.5) * 44;
    ctx.fillStyle = shiftRgb(base, d);
    ctx.fillRect(x, y, r, r);

    const hv = Math.round(128 + d * 2.5);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, r, r);
  }

  // Twin recessed wagon/car wheel ruts with slightly smoother packed-earth roughness
  const rutPositions = isMainStreet ? [126, 200, 312, 386] : [132, 380];
  const rutWidth = isMainStreet ? 32 : 48;
  for (const rx of rutPositions) {
    const rGrad = ctx.createLinearGradient(rx - rutWidth * 0.6, 0, rx + rutWidth * 0.6, 0);
    rGrad.addColorStop(0, 'rgba(42,28,16,0)');
    rGrad.addColorStop(0.5, 'rgba(38,24,12,0.42)');
    rGrad.addColorStop(1, 'rgba(42,28,16,0)');
    ctx.fillStyle = rGrad;
    ctx.fillRect(rx - rutWidth * 0.6, 0, rutWidth * 1.2, size);

    const hGrad = hctx.createLinearGradient(rx - rutWidth * 0.5, 0, rx + rutWidth * 0.5, 0);
    hGrad.addColorStop(0, 'rgba(30,30,30,0)');
    hGrad.addColorStop(0.5, 'rgba(20,20,20,0.72)');
    hGrad.addColorStop(1, 'rgba(30,30,30,0)');
    hctx.fillStyle = hGrad;
    hctx.fillRect(rx - rutWidth * 0.5, 0, rutWidth, size);

    const roughGrad = rctx.createLinearGradient(rx - rutWidth * 0.5, 0, rx + rutWidth * 0.5, 0);
    roughGrad.addColorStop(0, 'rgba(145,145,145,0)');
    roughGrad.addColorStop(0.5, 'rgba(145,145,145,0.62)');
    roughGrad.addColorStop(1, 'rgba(145,145,145,0)');
    rctx.fillStyle = roughGrad;
    rctx.fillRect(rx - rutWidth * 0.5, 0, rutWidth, size);
  }

  // Slight lighter dusty center crown
  if (!isMainStreet) {
    const cGrad = ctx.createLinearGradient(185, 0, 327, 0);
    cGrad.addColorStop(0, 'rgba(185,168,125,0)');
    cGrad.addColorStop(0.5, 'rgba(165,152,102,0.22)');
    cGrad.addColorStop(1, 'rgba(185,168,125,0)');
    ctx.fillStyle = cGrad;
    ctx.fillRect(185, 0, 142, size);
  }

  // Organic feathered alpha mask along road shoulders (U = 0 and U = 1)
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const wobble =
      Math.sin((y / size) * Math.PI * 2 * 3) * 0.028 +
      Math.cos((y / size) * Math.PI * 2 * 7 + 1.2) * 0.016 +
      (rand() - 0.5) * 0.018;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const distEdge = Math.min(u, 1.0 - u) + wobble;
      const fadeStart = isMainStreet ? 0.0 : 0.015;
      const fadeEnd = isMainStreet ? 0.095 : 0.19;
      const t = Math.max(0, Math.min(1, (distEdge - fadeStart) / (fadeEnd - fadeStart)));
      const alpha = t * t * (3 - 2 * t);
      d[(y * size + x) * 4 + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(cColor, 1, repeatY, true, anisotropy, true, false),
    normal: configureTexture(heightToNormalCanvas(cHeight, 3.0), 1, repeatY, false, anisotropy, true, false),
    rough: configureTexture(cRough, 1, repeatY, false, anisotropy, true, false),
  };
}

function makeFieldRowsTexture(
  baseHex: string,
  stripeHex: string,
  seed: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const size = 256;
  const rand = createSeededRandom(seed);
  const [cColor, ctx] = makeCanvas(size, size);
  const [cHeight, hctx] = makeCanvas(size, size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#909090';
  hctx.fillRect(0, 0, size, size);
  const rows = 28;
  const rowH = size / rows;
  for (let i = 0; i < rows; i++) {
    ctx.fillStyle = stripeHex;
    ctx.globalAlpha = 0.28 + rand() * 0.35;
    ctx.fillRect(0, i * rowH, size, rowH * 0.5);
    hctx.fillStyle = '#383838';
    hctx.fillRect(0, i * rowH, size, rowH * 0.45);
  }
  ctx.globalAlpha = 1;
  return {
    map: configureTexture(cColor, repeatX, repeatY, true, anisotropy),
    normal: configureTexture(heightToNormalCanvas(cHeight, 2.5), repeatX, repeatY, false, anisotropy),
  };
}

function makeAwningTexture(stripeA: string, stripeB: string, anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const stripes = 8;
  const w = 128 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(i * w, 0, w, 128);
  }
  return configureTexture(canvas, 2, 1, true, anisotropy);
}

/** Realistic window pane texture with soft sky reflection & dark interior drapery. */
function makeWindowGlassTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#4f7391');
  grad.addColorStop(0.45, '#7e9cb2');
  grad.addColorStop(0.54, '#2a2a26');
  grad.addColorStop(1, '#181412');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle side drapery / roller blind
  ctx.fillStyle = 'rgba(28, 22, 17, 0.58)';
  ctx.fillRect(0, 0, 22, 128);
  ctx.fillRect(106, 0, 22, 128);
  ctx.fillStyle = 'rgba(218, 206, 178, 0.22)';
  ctx.fillRect(22, 0, 84, 24);

  // Subtle diagonal sky specular reflection streak
  ctx.fillStyle = 'rgba(245, 248, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.lineTo(68, 0);
  ctx.lineTo(24, 128);
  ctx.lineTo(8, 128);
  ctx.closePath();
  ctx.fill();

  return configureTexture(canvas, 1, 1, true, anisotropy, true, true);
}

// ---------------------------------------------------------------------------
// ALPHA-CUTOUT BOTANICAL FOLIAGE TEXTURES (NO MORE GEOMETRIC CONES/BALLS!)
// ---------------------------------------------------------------------------

/** Detailed Ponderosa pine bough spray painted with hundreds of needle clusters. */
function makePineBoughTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createSeededRandom(4401);
  ctx.clearRect(0, 0, size, size);

  // Central woody stem radiating from bottom-center (trunk attachment) toward tip
  ctx.strokeStyle = '#3b2b1e';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 248);
  ctx.quadraticCurveTo(126, 140, 128, 18);
  ctx.stroke();

  const shades = ['#1e311d', '#284026', '#33502f', '#426139', '#507241'];

  // Lateral sub-twigs with feathered conifer needle fans
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const baseY = 236 - t * 204;
    const spread = (1.0 - t * 0.62) * 102;
    for (const side of [-1, 1]) {
      const tipX = 128 + side * spread * (0.78 + rand() * 0.28);
      const tipY = baseY - (14 + rand() * 26) * (0.7 + t * 0.5);

      // Sub-branch woody twig
      ctx.strokeStyle = '#403022';
      ctx.lineWidth = Math.max(1.5, 3.6 * (1 - t * 0.6));
      ctx.beginPath();
      ctx.moveTo(128, baseY);
      ctx.quadraticCurveTo(128 + side * spread * 0.45, baseY - 4, tipX, tipY);
      ctx.stroke();

      // Fan of overlapping individual pine needles along each sub-twig
      const needleCount = Math.floor(24 * (1 - t * 0.35));
      for (let n = 0; n < needleCount; n++) {
        const u = n / needleCount;
        const nx = 128 + (tipX - 128) * u;
        const ny = baseY + (tipY - baseY) * u;
        const len = (14 + rand() * 14) * (1 - t * 0.25);
        for (const ns of [-1, 1]) {
          const ang =
            Math.atan2(tipY - baseY, tipX - 128) + ns * (0.48 + rand() * 0.48);
          ctx.strokeStyle = shades[Math.min(shades.length - 1, Math.floor((rand() * 0.7 + u * 0.35) * shades.length))];
          ctx.lineWidth = 2.6 + rand() * 1.6;
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(nx + Math.cos(ang) * len, ny + Math.sin(ang) * len);
          ctx.stroke();
        }
      }
    }
  }

  // Dense lush central crown needle tufts to hide stem join
  for (let i = 0; i < 65; i++) {
    const cx = 128 + (rand() - 0.5) * 44;
    const cy = 22 + rand() * 195;
    const ang = -Math.PI / 2 + (rand() - 0.5) * 1.8;
    const len = 14 + rand() * 18;
    ctx.strokeStyle = shades[Math.floor(rand() * shades.length)];
    ctx.lineWidth = 3 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    ctx.stroke();
  }

  return configureTexture(canvas, 1, 1, true, anisotropy, true, true);
}

/** Lush branching cottonwood & golden aspen leaf spray with ~200 individual leaves. */
function makeCottonwoodLeafTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createSeededRandom(4402);
  ctx.clearRect(0, 0, size, size);

  // Subtle branching twig skeleton
  ctx.strokeStyle = '#4e4132';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const branchEnds: Array<[number, number]> = [
    [128, 36], [62, 68], [194, 72], [44, 134], [212, 138], [86, 178], [174, 174],
  ];
  for (const [ex, ey] of branchEnds) {
    ctx.beginPath();
    ctx.moveTo(128, 224);
    ctx.quadraticCurveTo(128 + (ex - 128) * 0.4, 150, ex, ey);
    ctx.stroke();
  }

  // Painted overlapping heart-shaped cottonwood leaves (tinted per-instance for green/gold variety)
  const tones = ['#7d8c50', '#929e5a', '#a8b064', '#6d7c46', '#bcc072'];
  for (let i = 0; i < 215; i++) {
    const rad = Math.pow(rand(), 0.62) * 98;
    const ang = rand() * Math.PI * 2;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 122 + Math.sin(ang) * rad * 0.9;
    const ls = 6.5 + rand() * 8.5;
    const rot = rand() * Math.PI * 2;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    // Use brighter neutral-olive tones so Three.js instanceColor tints naturally
    ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
    ctx.beginPath();
    ctx.moveTo(0, -ls);
    ctx.quadraticCurveTo(ls * 0.95, -ls * 0.1, 0, ls);
    ctx.quadraticCurveTo(-ls * 0.95, -ls * 0.1, 0, -ls);
    ctx.fill();
    ctx.restore();
  }

  return configureTexture(canvas, 1, 1, true, anisotropy, true, true);
}

/** Gnarled silvery-green western sagebrush woody twig cluster. */
function makeSagebrushTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createSeededRandom(4403);
  ctx.clearRect(0, 0, size, size);

  // Woody crooked twigs fanning up from base
  ctx.strokeStyle = '#4e4438';
  ctx.lineCap = 'round';
  const tips: Array<[number, number]> = [];
  for (let i = 0; i < 11; i++) {
    const ang = -Math.PI * 0.88 + (i / 10) * Math.PI * 0.76 + (rand() - 0.5) * 0.12;
    const len = 105 + rand() * 82;
    const tx = 128 + Math.cos(ang) * len;
    const ty = 242 + Math.sin(ang) * len;
    ctx.lineWidth = 3 + rand() * 2.5;
    ctx.beginPath();
    ctx.moveTo(128, 246);
    ctx.quadraticCurveTo(128 + (tx - 128) * 0.4 + (rand() - 0.5) * 24, 185, tx, ty);
    ctx.stroke();
    tips.push([tx, ty]);
  }

  // Dense silvery-sage leaf sprigs around twig tips
  const sageTones = ['#788363', '#8c9675', '#a1a988', '#687354'];
  for (const [tx, ty] of tips) {
    for (let j = 0; j < 28; j++) {
      const lx = tx + (rand() - 0.5) * 52;
      const ly = ty + (rand() - 0.5) * 46;
      const len = 9 + rand() * 12;
      const a = -Math.PI / 2 + (rand() - 0.5) * 2.2;
      ctx.strokeStyle = sageTones[Math.floor(rand() * sageTones.length)];
      ctx.lineWidth = 4.2 + rand() * 2.5;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + Math.cos(a) * len, ly + Math.sin(a) * len);
      ctx.stroke();
    }
  }

  return configureTexture(canvas, 1, 1, true, anisotropy, true, true);
}

/** Graceful arched dry prairie grass tuft with feathery seedheads. */
function makePrairieGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createSeededRandom(4404);
  ctx.clearRect(0, 0, size, size);

  const bladeTones = ['#8f824b', '#ab9a5a', '#c4b16e', '#7b7544', '#d1c183'];
  for (let i = 0; i < 32; i++) {
    const bx = 46 + rand() * 164;
    const h = 115 + rand() * 128;
    const lean = (bx - 128) * 0.55 + (rand() - 0.5) * 65;
    const tipX = Math.max(8, Math.min(248, bx + lean));
    const tipY = 254 - h;

    ctx.fillStyle = bladeTones[Math.floor(rand() * bladeTones.length)];
    const halfW = 3.5 + rand() * 3.5;
    ctx.beginPath();
    ctx.moveTo(bx - halfW, 256);
    ctx.quadraticCurveTo(bx + lean * 0.35 - halfW * 0.5, 256 - h * 0.55, tipX, tipY);
    ctx.quadraticCurveTo(bx + lean * 0.35 + halfW * 0.5, 256 - h * 0.55, bx + halfW, 256);
    ctx.closePath();
    ctx.fill();

    // Subtle wheat-like seedhead on tallest blades
    if (h > 195 && rand() > 0.45) {
      ctx.fillStyle = '#ddd096';
      ctx.beginPath();
      ctx.ellipse(tipX, tipY + 6, 3.2, 11, lean * 0.004, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return configureTexture(canvas, 1, 1, true, anisotropy, true, true);
}

/** Tall slender riparian river reeds & dark cattails for shoreline banks. */
function makeReedTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const rand = createSeededRandom(4405);
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 20; i++) {
    const bx = 42 + rand() * 172;
    const h = 140 + rand() * 108;
    const lean = (rand() - 0.5) * 44;
    const tipX = bx + lean;
    const tipY = 256 - h;
    ctx.strokeStyle = rand() > 0.4 ? '#4a5f32' : '#65713c';
    ctx.lineWidth = 4.2 + rand() * 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, 256);
    ctx.quadraticCurveTo(bx + lean * 0.35, 256 - h * 0.55, tipX, tipY);
    ctx.stroke();

    // Cattail head on ~35% of stalks
    if (rand() > 0.65 && h > 180) {
      ctx.fillStyle = '#472c1b';
      ctx.beginPath();
      ctx.ellipse(tipX - lean * 0.12, tipY + 24, 6.2, 21, lean * 0.003, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return configureTexture(canvas, 1, 1, true, anisotropy, true, true);
}

// ---------------------------------------------------------------------------
// WORLD-SPACE SLOPE-STRATIFIED TERRAIN & CLIFF SHADER (ANTI-TILING)
// ---------------------------------------------------------------------------

/**
 * Enhances MeshStandardMaterial terrain with real-time world-space multi-layer
 * blending: automatic sedimentary cliff strata on steep slopes, erosion crevices,
 * macro anti-tiling breakup, pine needle understory, dry prairie sage variation,
 * and wind-scoured snow ledges — ZERO extra texture fetches for Intel iGPU speed!
 */
function applyTerrainWorldShader(mat: THREE.MeshStandardMaterial, macroScale: number): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;
        float tHash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float tNoise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(tHash2(i), tHash2(i + vec2(1.0, 0.0)), f.x),
            mix(tHash2(i + vec2(0.0, 1.0)), tHash2(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 twp = vTerrainWorldPos.xz;
        float ty = vTerrainWorldPos.y;
        float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);

        // Multi-octave world-space macro breakup (kills any tiling pattern completely)
        float m1 = tNoise2(twp * ${(macroScale).toFixed(5)});
        float m2 = tNoise2(mat2(0.8, -0.6, 0.6, 0.8) * twp * ${(macroScale * 3.1).toFixed(5)} + vec2(14.3, -9.1));
        float m3 = tNoise2(twp * ${(macroScale * 9.5).toFixed(5)} - vec2(5.7, 19.2));
        float macro = 0.78 + (m1 * 0.52 + m2 * 0.32 + m3 * 0.16) * 0.42;
        diffuseColor.rgb *= macro;

        // Subtle dry ochre / olive prairie patchiness
        vec3 dryGrassCol = vec3(0.56, 0.49, 0.31);
        float dryMask = smoothstep(0.42, 0.78, m2) * smoothstep(220.0, 40.0, ty) * (1.0 - smoothstep(0.18, 0.42, slope));
        diffuseColor.rgb = mix(diffuseColor.rgb, dryGrassCol, dryMask * 0.28);

        // Steep cliff faces & canyon walls reveal stratified sedimentary rock + granite
        float cliffMask = smoothstep(0.14, 0.38, slope);
        float strataWave = sin(ty * 0.26 + m1 * 5.2 + m2 * 2.4);
        float strataBand = 0.5 + 0.5 * strataWave;
        float erosion = tNoise2(vec2(twp.x * 0.04 + twp.y * 0.04, ty * 0.02));
        vec3 cliffRed = vec3(0.45, 0.28, 0.19);
        vec3 cliffTan = vec3(0.58, 0.49, 0.38);
        vec3 cliffGranite = vec3(0.36, 0.34, 0.32);
        vec3 cliffCol = mix(cliffRed, cliffTan, strataBand);
        cliffCol = mix(cliffCol, cliffGranite, smoothstep(130.0, 310.0, ty) * 0.78);
        cliffCol *= 0.78 + erosion * 0.38;
        diffuseColor.rgb = mix(diffuseColor.rgb, cliffCol, cliffMask * 0.88);

        // Alpine snow settles only on flatter high ledges (never coating vertical cliffs)
        float snowHeight = smoothstep(325.0, 495.0, ty + m1 * 45.0);
        float snowFlat = 1.0 - smoothstep(0.32, 0.56, slope);
        vec3 snowCol = vec3(0.86, 0.85, 0.82);
        diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowHeight * snowFlat * 0.82);

        // Darken wet river mud right near waterline
        float wetShore = smoothstep(-0.9, -2.55, ty);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.46, wetShore * 0.82);`,
      );
  };
}

export function createMaterialLibrary(maxAnisotropy: number): MaterialLibrary {
  const anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const makeWoodMat = (
    hex: string,
    planks: number,
    horizontal: boolean,
    seed: number,
    roughness: number,
    rx = 2,
    ry = 2,
    contrast = 24,
    weather = true,
  ) => {
    const { map, normal, rough } = makePlankMaps(
      hex,
      planks,
      horizontal,
      seed,
      rx,
      ry,
      anisotropy,
      contrast,
      weather,
    );
    trackTex(map);
    trackTex(normal);
    trackTex(rough);
    return trackMat(
      new THREE.MeshStandardMaterial({
        map,
        normalMap: normal,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: rough,
        roughness,
        metalness: 0.02,
      }),
    );
  };

  const brickR = makeBrickMaps('#8a4532', '#c4b8a4', 1101, 2.5, 2.5, anisotropy);
  trackTex(brickR.map);
  trackTex(brickR.normal);
  trackTex(brickR.rough);
  const brickB = makeBrickMaps('#6a4434', '#b4a796', 1102, 2.5, 2.5, anisotropy);
  trackTex(brickB.map);
  trackTex(brickB.normal);
  trackTex(brickB.rough);
  const brickT = makeBrickMaps('#a68664', '#c6b9a5', 1103, 2.5, 2.5, anisotropy);
  trackTex(brickT.map);
  trackTex(brickT.normal);
  trackTex(brickT.rough);

  const stone = makeBrickMaps('#c1ae8e', '#8f7f68', 1201, 2, 2, anisotropy, 3.2);
  trackTex(stone.map);
  trackTex(stone.normal);
  trackTex(stone.rough);
  const foundation = makeBrickMaps('#73685a', '#52493f', 1202, 3, 1.5, anisotropy, 3.8);
  trackTex(foundation.map);
  trackTex(foundation.normal);
  trackTex(foundation.rough);

  const shDark = makeShingleMaps('#3f332b', 1301, 3, 3, anisotropy);
  trackTex(shDark.map);
  trackTex(shDark.normal);
  trackTex(shDark.rough);
  const shBrown = makeShingleMaps('#5a4130', 1302, 3, 3, anisotropy);
  trackTex(shBrown.map);
  trackTex(shBrown.normal);
  trackTex(shBrown.rough);
  const shSlate = makeShingleMaps('#454b50', 1303, 3, 3, anisotropy);
  trackTex(shSlate.map);
  trackTex(shSlate.normal);
  trackTex(shSlate.rough);

  const tinClean = makeCorrugatedMaps('#8e9190', 0.25, 1401, 2, 1.5, anisotropy);
  trackTex(tinClean.map);
  trackTex(tinClean.normal);
  trackTex(tinClean.rough);
  const tinRust = makeCorrugatedMaps('#76675b', 0.92, 1402, 2, 1.5, anisotropy);
  trackTex(tinRust.map);
  trackTex(tinRust.normal);
  trackTex(tinRust.rough);

  const groundInner = makeNoiseGroundMaps('#d4c2a3', 38, 1501, 68, 68, anisotropy, 2.3);
  trackTex(groundInner.map);
  trackTex(groundInner.normal);
  trackTex(groundInner.rough);
  const groundOuter = makeNoiseGroundMaps('#d0be9e', 36, 1508, 160, 160, anisotropy, 2.1);
  trackTex(groundOuter.map);
  trackTex(groundOuter.normal);
  trackTex(groundOuter.rough);

  const roadMainTex = makeFeatheredRoadMaps('#93744d', 1502, 18, anisotropy, true);
  trackTex(roadMainTex.map);
  trackTex(roadMainTex.normal);
  trackTex(roadMainTex.rough);

  const roadDirtTex = makeFeatheredRoadMaps('#9d7e55', 1503, 14, anisotropy, false);
  trackTex(roadDirtTex.map);
  trackTex(roadDirtTex.normal);
  trackTex(roadDirtTex.rough);

  const yardTex = makeNoiseGroundMaps('#9f8057', 42, 1505, 3, 3, anisotropy, 2.4);
  trackTex(yardTex.map);
  trackTex(yardTex.normal);
  trackTex(yardTex.rough);

  const gravelTex = makeNoiseGroundMaps('#736c62', 62, 1504, 1, 95, anisotropy, 3.2);
  trackTex(gravelTex.map);
  trackTex(gravelTex.normal);
  trackTex(gravelTex.rough);

  const wheat = makeFieldRowsTexture('#c4a052', '#8a682e', 1601, 6, 6, anisotropy);
  trackTex(wheat.map);
  trackTex(wheat.normal);
  const barley = makeFieldRowsTexture('#b29855', '#786835', 1604, 5, 5, anisotropy);
  trackTex(barley.map);
  trackTex(barley.normal);
  const plowed = makeFieldRowsTexture('#6b4f33', '#44301c', 1602, 6, 6, anisotropy);
  trackTex(plowed.map);
  trackTex(plowed.normal);

  const hayTex = makeNoiseGroundMaps('#ceb064', 46, 1603, 2, 2, anisotropy, 2.8);
  trackTex(hayTex.map);
  trackTex(hayTex.normal);
  trackTex(hayTex.rough);

  const awningRed = makeAwningTexture('#7c2f26', '#e4d8c0', anisotropy);
  trackTex(awningRed);
  const awningGreen = makeAwningTexture('#314e39', '#e3dac3', anisotropy);
  trackTex(awningGreen);
  const awningCream = makeAwningTexture('#bfa984', '#947e5a', anisotropy);
  trackTex(awningCream);

  const winGlassTex = trackTex(makeWindowGlassTexture(anisotropy));

  // Bark & Natural Rock PBR textures
  const barkP = makeBarkMaps('#5c412d', '#2b1e14', 401, anisotropy);
  trackTex(barkP.map);
  trackTex(barkP.normal);
  trackTex(barkP.rough);
  const barkC = makeBarkMaps('#756958', '#3c342b', 402, anisotropy);
  trackTex(barkC.map);
  trackTex(barkC.normal);
  trackTex(barkC.rough);

  const rockSand = makeRockMaps('#9e8162', '#4a3625', 601, anisotropy);
  trackTex(rockSand.map);
  trackTex(rockSand.normal);
  trackTex(rockSand.rough);
  const rockGran = makeRockMaps('#706b64', '#33302c', 602, anisotropy);
  trackTex(rockGran.map);
  trackTex(rockGran.normal);
  trackTex(rockGran.rough);
  const rockWet = makeRockMaps('#4e4740', '#1d1916', 603, anisotropy);
  trackTex(rockWet.map);
  trackTex(rockWet.normal);
  trackTex(rockWet.rough);

  // Alpha-cutout botanical foliage textures
  const pineBoughTex = trackTex(makePineBoughTexture(anisotropy));
  const cottonwoodTex = trackTex(makeCottonwoodLeafTexture(anisotropy));
  const sageTex = trackTex(makeSagebrushTexture(anisotropy));
  const grassTex = trackTex(makePrairieGrassTexture(anisotropy));
  const reedTex = trackTex(makeReedTexture(anisotropy));

  // Soft radial ambient occlusion contact skirt
  const [aoCanvas, aoCtx] = makeCanvas(64, 64);
  const aoGrad = aoCtx.createRadialGradient(32, 32, 8, 32, 32, 32);
  aoGrad.addColorStop(0, 'rgba(18,12,7,0.52)');
  aoGrad.addColorStop(0.68, 'rgba(18,12,7,0.22)');
  aoGrad.addColorStop(1, 'rgba(18,12,7,0)');
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 64, 64);
  const aoTex = trackTex(configureTexture(aoCanvas, 1, 1, true, anisotropy, true, true));

  // Cinematic flowing Blackwater River Shader:
  // 5-octave rotated ripples, animated sky + drifting sunlit cloud reflections,
  // distant mountain reflection band, shallow pebble caustics, foam eddies & glints.
  const riverWater = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeepColor: { value: new THREE.Color('#132f35') },
        uMidColor: { value: new THREE.Color('#224b4a') },
        uShallowColor: { value: new THREE.Color('#5c5942') },
        uFoamColor: { value: new THREE.Color('#efe9dc') },
        uSkyZenith: { value: new THREE.Color('#4778a8') },
        uSkyMid: { value: new THREE.Color('#97b6cf') },
        uSkyHorizon: { value: new THREE.Color('#e1d2ba') },
        uSunColor: { value: new THREE.Color('#fff2d0') },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.54, 0.57).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uMidColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyMid;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float waterHeight(vec2 p, float t) {
          float h = 0.0;
          h += vnoise(p * 0.12 + vec2(0.0, -t * 0.48)) * 0.45;
          h += vnoise(mat2(0.8, -0.6, 0.6, 0.8) * p * 0.28 + vec2(t * 0.16, -t * 0.72)) * 0.26;
          h += vnoise(mat2(0.6, 0.8, -0.8, 0.6) * p * 0.65 + vec2(-t * 0.24, -t * 1.05)) * 0.15;
          h += vnoise(p * 1.38 + vec2(t * 0.34, -t * 1.38)) * 0.09;
          h += vnoise(p * 2.75 + vec2(-t * 0.28, -t * 1.82)) * 0.05;
          return h;
        }

        void main() {
          vec2 wp = vWorldPos.xz;
          float eps = 0.32;
          float hC = waterHeight(wp, uTime);
          float hX = waterHeight(wp + vec2(eps, 0.0), uTime);
          float hZ = waterHeight(wp + vec2(0.0, eps), uTime);
          vec3 normal = normalize(vec3((hC - hX) * 0.92, 1.0, (hC - hZ) * 0.92));

          float edgeDist = min(vUv.x, 1.0 - vUv.x);
          float depthT = smoothstep(0.015, 0.34, edgeDist);

          // Subtle shimmering shallow pebbles & caustic web near muddy banks
          float caustic = smoothstep(0.45, 0.85, vnoise(wp * 0.55 + vec2(uTime * 0.22, -uTime * 0.38)));
          vec3 shallowTint = uShallowColor + vec3(0.14, 0.13, 0.08) * caustic * (1.0 - depthT);

          vec3 waterBody = mix(shallowTint, uMidColor, smoothstep(0.0, 0.45, depthT));
          waterBody = mix(waterBody, uDeepColor, smoothstep(0.42, 1.0, depthT));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndotv = max(dot(viewDir, normal), 0.0);
          float fresnel = 0.06 + 0.9 * pow(1.0 - ndotv, 3.8);

          // Mirror actual procedural sky + sunlit clouds + distant ridge tint
          vec3 reflDir = reflect(-viewDir, normal);
          float rh = clamp(reflDir.y, 0.0, 1.0);
          vec3 skyRefl = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.26, rh));
          skyRefl = mix(skyRefl, uSkyZenith, smoothstep(0.2, 0.85, rh));
          if (reflDir.y > 0.04) {
            vec2 cuv = reflDir.xz / (reflDir.y + 0.22) * 1.4;
            float rc = vnoise(cuv * 1.6 + vec2(uTime * 0.008, 0.7)) * 0.6 + vnoise(cuv * 3.4 - vec2(0.4, 2.0)) * 0.4;
            float cloud = smoothstep(0.56, 0.84, rc) * smoothstep(0.04, 0.18, rh);
            skyRefl = mix(skyRefl, vec3(0.96, 0.92, 0.84), cloud * 0.45);
          }
          // Soft dark-olive mountain silhouette band right above reflected horizon
          float bankRefl = smoothstep(0.11, 0.01, abs(reflDir.y - 0.03)) * (0.4 + 0.6 * vnoise(vec2(atan(reflDir.z, reflDir.x) * 6.0, 1.0)));
          skyRefl = mix(skyRefl, vec3(0.28, 0.31, 0.25), bankRefl * 0.38);

          vec3 col = mix(waterBody, skyRefl, clamp(fresnel, 0.0, 0.92));

          // Animated shoreline foam ribbon & subtle mid-stream drift streaks
          float foamMask = smoothstep(0.115, 0.015, edgeDist);
          float foamPattern = smoothstep(0.48, 0.8, hC + vnoise(wp * 0.48 - vec2(0.0, uTime * 0.65)) * 0.32);
          float midStreak = smoothstep(0.84, 0.96, vnoise(vec2(wp.x * 0.28, wp.y * 0.045 - uTime * 0.18))) * depthT * 0.14;
          col = mix(col, uFoamColor, foamMask * foamPattern * 0.58 + midStreak);

          // Crisp afternoon solar sparkles across flowing crests
          vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
          float specBroad = pow(max(dot(normal, halfVec), 0.0), 42.0);
          float specSharp = pow(max(dot(normal, halfVec), 0.0), 280.0);
          col += uSunColor * (specBroad * 0.24 + specSharp * 1.65);

          float shoreAlpha = smoothstep(0.0, 0.065, edgeDist) * (0.74 + depthT * 0.24);
          gl_FragColor = vec4(col, shoreAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    }),
  );

  const terrainGround = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundInner.map,
      normalMap: groundInner.normal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: groundInner.rough,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );
  applyTerrainWorldShader(terrainGround, 0.0085);

  const terrainDistant = trackMat(
    new THREE.MeshStandardMaterial({
      map: groundOuter.map,
      normalMap: groundOuter.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: groundOuter.rough,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  applyTerrainWorldShader(terrainDistant, 0.0019);

  const createSignMaterial = (
    title: string,
    subtitle?: string,
    bgHex = '#2a1f16',
    fgHex = '#efe3c6',
    borderHex = '#b39053',
  ): THREE.MeshStandardMaterial => {
    const [canvas, ctx] = makeCanvas(512, 128);
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 512, 128);

    ctx.fillStyle = 'rgba(255,240,210,0.04)';
    for (let y = 0; y < 128; y += 6) {
      ctx.fillRect(0, y, 512, 2);
    }

    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, 480, 96);

    ctx.fillStyle = fgHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (subtitle) {
      ctx.font = '700 38px Georgia, serif';
      ctx.fillText(title, 256, 52);
      ctx.fillStyle = borderHex;
      ctx.font = '600 19px Georgia, serif';
      ctx.fillText(subtitle, 256, 92);
    } else {
      ctx.font = '700 46px Georgia, serif';
      ctx.fillText(title, 256, 66);
    }

    const tex = trackTex(configureTexture(canvas, 1, 1, true, anisotropy, true, true));
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.68,
        metalness: 0.08,
      }),
    );
  };

  return {
    woodRaw: makeWoodMat('#8c6844', 8, false, 101, 0.88, 2, 2, 26),
    woodDark: makeWoodMat('#4a3320', 8, false, 102, 0.86, 2, 2, 20),
    woodAged: makeWoodMat('#78624c', 8, false, 103, 0.92, 2, 2, 28),
    woodBoardwalk: makeWoodMat('#7d5e3f', 10, true, 104, 0.9, 6, 1.5, 26, false),
    woodSleeper: makeWoodMat('#3b2a1c', 6, true, 105, 0.95, 1, 1, 18, false),
    clapboardWhite: makeWoodMat('#dad0bc', 14, true, 201, 0.84, 2, 2, 13),
    clapboardCream: makeWoodMat('#cfb996', 14, true, 202, 0.84, 2, 2, 15),
    clapboardSage: makeWoodMat('#7f8a75', 14, true, 203, 0.86, 2, 2, 18),
    clapboardBlue: makeWoodMat('#6b7b87', 14, true, 204, 0.86, 2, 2, 18),
    clapboardOchre: makeWoodMat('#b58f55', 14, true, 205, 0.86, 2, 2, 20),
    clapboardRed: makeWoodMat('#82362a', 12, false, 206, 0.87, 2.5, 1.5, 20),
    clapboardCedar: makeWoodMat('#936540', 12, true, 207, 0.89, 2, 2, 22),
    brickRed: trackMat(
      new THREE.MeshStandardMaterial({
        map: brickR.map,
        normalMap: brickR.normal,
        normalScale: new THREE.Vector2(1.18, 1.18),
        roughnessMap: brickR.rough,
        roughness: 0.86,
        metalness: 0.03,
      }),
    ),
    brickBrown: trackMat(
      new THREE.MeshStandardMaterial({
        map: brickB.map,
        normalMap: brickB.normal,
        normalScale: new THREE.Vector2(1.12, 1.12),
        roughnessMap: brickB.rough,
        roughness: 0.88,
        metalness: 0.03,
      }),
    ),
    brickTan: trackMat(
      new THREE.MeshStandardMaterial({
        map: brickT.map,
        normalMap: brickT.normal,
        normalScale: new THREE.Vector2(1.08, 1.08),
        roughnessMap: brickT.rough,
        roughness: 0.85,
        metalness: 0.03,
      }),
    ),
    sandstone: trackMat(
      new THREE.MeshStandardMaterial({
        map: stone.map,
        normalMap: stone.normal,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: stone.rough,
        roughness: 0.88,
        metalness: 0.02,
      }),
    ),
    stoneFoundation: trackMat(
      new THREE.MeshStandardMaterial({
        map: foundation.map,
        normalMap: foundation.normal,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: foundation.rough,
        roughness: 0.94,
        metalness: 0.02,
      }),
    ),
    baseAoSkirt: trackMat(
      new THREE.MeshBasicMaterial({
        map: aoTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ),
    shingleDark: trackMat(
      new THREE.MeshStandardMaterial({
        map: shDark.map,
        normalMap: shDark.normal,
        normalScale: new THREE.Vector2(1.28, 1.28),
        roughnessMap: shDark.rough,
        roughness: 0.9,
        metalness: 0.02,
      }),
    ),
    shingleBrown: trackMat(
      new THREE.MeshStandardMaterial({
        map: shBrown.map,
        normalMap: shBrown.normal,
        normalScale: new THREE.Vector2(1.22, 1.22),
        roughnessMap: shBrown.rough,
        roughness: 0.9,
        metalness: 0.02,
      }),
    ),
    shingleSlate: trackMat(
      new THREE.MeshStandardMaterial({
        map: shSlate.map,
        normalMap: shSlate.normal,
        normalScale: new THREE.Vector2(1.12, 1.12),
        roughnessMap: shSlate.rough,
        roughness: 0.82,
        metalness: 0.06,
      }),
    ),
    corrugatedTin: trackMat(
      new THREE.MeshStandardMaterial({
        map: tinClean.map,
        normalMap: tinClean.normal,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: tinClean.rough,
        roughness: 0.44,
        metalness: 0.68,
      }),
    ),
    corrugatedRust: trackMat(
      new THREE.MeshStandardMaterial({
        map: tinRust.map,
        normalMap: tinRust.normal,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: tinRust.rough,
        roughness: 0.72,
        metalness: 0.36,
      }),
    ),
    siloMetal: trackMat(
      new THREE.MeshStandardMaterial({
        map: tinClean.map,
        normalMap: tinClean.normal,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: tinClean.rough,
        color: '#bac0c4',
        roughness: 0.32,
        metalness: 0.85,
      }),
    ),
    ironBlack: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2a2726',
        roughness: 0.4,
        metalness: 0.88,
      }),
    ),
    brass: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c69d52',
        roughness: 0.24,
        metalness: 0.92,
      }),
    ),
    railSteel: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#7a756f',
        roughness: 0.24,
        metalness: 0.94,
      }),
    ),
    windowGlass: trackMat(
      new THREE.MeshStandardMaterial({
        map: winGlassTex,
        roughness: 0.09,
        metalness: 0.42,
        envMapIntensity: 1.75,
      }),
    ),
    windowAmber: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d4954b',
        emissive: '#a86424',
        emissiveIntensity: 0.38,
        roughness: 0.18,
        metalness: 0.18,
      }),
    ),
    windowDark: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1b1511',
        roughness: 0.72,
        metalness: 0.06,
      }),
    ),
    canvasAwningRed: trackMat(
      new THREE.MeshStandardMaterial({
        map: awningRed,
        roughness: 0.92,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
    canvasAwningGreen: trackMat(
      new THREE.MeshStandardMaterial({
        map: awningGreen,
        roughness: 0.92,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
    canvasAwningCream: trackMat(
      new THREE.MeshStandardMaterial({
        map: awningCream,
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
    hayBale: trackMat(
      new THREE.MeshStandardMaterial({
        map: hayTex.map,
        normalMap: hayTex.normal,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: hayTex.rough,
        roughness: 0.96,
        metalness: 0.0,
      }),
    ),
    barrelWood: makeWoodMat('#704c2c', 12, false, 301, 0.86, 1, 1, 24),
    crateWood: makeWoodMat('#a37f52', 6, true, 302, 0.9, 1, 1, 22),
    waterTrough: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3f6268',
        roughness: 0.08,
        metalness: 0.32,
        envMapIntensity: 1.6,
      }),
    ),
    riverWater,
    wetRiverRock: trackMat(
      new THREE.MeshStandardMaterial({
        map: rockWet.map,
        normalMap: rockWet.normal,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: rockWet.rough,
        roughness: 0.38,
        metalness: 0.08,
      }),
    ),
    lampGlow: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe4ad',
        emissive: '#f5b856',
        emissiveIntensity: 0.88,
        roughness: 0.2,
        metalness: 0.0,
      }),
    ),
    terrainGround,
    terrainDistant,
    roadMain: trackMat(
      new THREE.MeshStandardMaterial({
        map: roadMainTex.map,
        normalMap: roadMainTex.normal,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: roadMainTex.rough,
        roughness: 0.94,
        metalness: 0.0,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    roadDirt: trackMat(
      new THREE.MeshStandardMaterial({
        map: roadDirtTex.map,
        normalMap: roadDirtTex.normal,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: roadDirtTex.rough,
        roughness: 0.95,
        metalness: 0.0,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    yardDirt: trackMat(
      new THREE.MeshStandardMaterial({
        map: yardTex.map,
        normalMap: yardTex.normal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: yardTex.rough,
        roughness: 0.96,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    ballastGravel: trackMat(
      new THREE.MeshStandardMaterial({
        map: gravelTex.map,
        normalMap: gravelTex.normal,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: gravelTex.rough,
        roughness: 0.96,
        metalness: 0.02,
      }),
    ),
    wheatField: trackMat(
      new THREE.MeshStandardMaterial({
        map: wheat.map,
        normalMap: wheat.normal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.96,
        metalness: 0.0,
      }),
    ),
    barleyField: trackMat(
      new THREE.MeshStandardMaterial({
        map: barley.map,
        normalMap: barley.normal,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughness: 0.96,
        metalness: 0.0,
      }),
    ),
    plowedSoil: trackMat(
      new THREE.MeshStandardMaterial({
        map: plowed.map,
        normalMap: plowed.normal,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.98,
        metalness: 0.0,
      }),
    ),
    barkPine: trackMat(
      new THREE.MeshStandardMaterial({
        map: barkP.map,
        normalMap: barkP.normal,
        normalScale: new THREE.Vector2(1.3, 1.3),
        roughnessMap: barkP.rough,
        roughness: 0.95,
        metalness: 0.0,
      }),
    ),
    barkCottonwood: trackMat(
      new THREE.MeshStandardMaterial({
        map: barkC.map,
        normalMap: barkC.normal,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: barkC.rough,
        roughness: 0.94,
        metalness: 0.0,
      }),
    ),
    // Alpha-cutout botanical foliage materials — smooth lighting, ZERO low-poly facets!
    pineFoliage: trackMat(
      new THREE.MeshStandardMaterial({
        map: pineBoughTex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.0,
      }),
    ),
    cottonwoodFoliage: trackMat(
      new THREE.MeshStandardMaterial({
        map: cottonwoodTex,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.84,
        metalness: 0.0,
      }),
    ),
    sagebrush: trackMat(
      new THREE.MeshStandardMaterial({
        map: sageTex,
        alphaTest: 0.38,
        side: THREE.DoubleSide,
        roughness: 0.92,
        metalness: 0.0,
      }),
    ),
    riverReeds: trackMat(
      new THREE.MeshStandardMaterial({
        map: reedTex,
        alphaTest: 0.38,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.0,
      }),
    ),
    rockSandstone: trackMat(
      new THREE.MeshStandardMaterial({
        map: rockSand.map,
        normalMap: rockSand.normal,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: rockSand.rough,
        roughness: 0.92,
        metalness: 0.02,
      }),
    ),
    rockGranite: trackMat(
      new THREE.MeshStandardMaterial({
        map: rockGran.map,
        normalMap: rockGran.normal,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: rockGran.rough,
        roughness: 0.9,
        metalness: 0.04,
      }),
    ),
    dryGrass: trackMat(
      new THREE.MeshStandardMaterial({
        map: grassTex,
        alphaTest: 0.34,
        side: THREE.DoubleSide,
        roughness: 0.94,
        metalness: 0.0,
      }),
    ),
    crossbuckWhite: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e5ddd0',
        roughness: 0.72,
        metalness: 0.04,
      }),
    ),
    boxcarRed: makeWoodMat('#752c22', 10, false, 501, 0.84, 3, 1, 20),
    tankCarBlack: trackMat(
      new THREE.MeshStandardMaterial({
        color: '#252423',
        roughness: 0.38,
        metalness: 0.72,
      }),
    ),
    graniteTunnel: trackMat(
      new THREE.MeshStandardMaterial({
        map: foundation.map,
        normalMap: foundation.normal,
        normalScale: new THREE.Vector2(1.3, 1.3),
        color: '#665e56',
        roughness: 0.94,
        metalness: 0.04,
      }),
    ),
    headstone: trackMat(
      new THREE.MeshStandardMaterial({
        map: stone.map,
        normalMap: stone.normal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        color: '#aba296',
        roughness: 0.92,
        metalness: 0.02,
      }),
    ),
    createSignMaterial,
    setAnisotropy: (newAniso: number) => {
      const clamped = Math.max(1, Math.min(8, newAniso));
      for (const tex of textures) {
        tex.anisotropy = clamped;
        tex.needsUpdate = true;
      }
    },
    updateWater: (elapsedSeconds: number) => {
      riverWater.uniforms.uTime.value = elapsedSeconds;
    },
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
