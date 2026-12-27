import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Expanded atmospheric daylight sky dome (r = 6,200m), texel-snapped directional
 * sun key light tracking the active camera so crisp shadows follow anywhere in
 * the 72 km² county, cool/warm hemisphere fill, aerial perspective fog, and PMREM.
 */

export interface SkyQualityConfig {
  shadows: boolean;
  mapSize: number;
  shadowSpan: number;
  envIntensity: number;
  fogDensity: number;
}

export interface SkyAndLightingRig {
  group: THREE.Group;
  envRenderTarget: THREE.WebGLRenderTarget;
  fog: THREE.FogExp2;
  updateShadowTarget: (focusPos: THREE.Vector3) => void;
  applyQuality: (cfg: SkyQualityConfig) => void;
  dispose: () => void;
}

export function buildSkyAndLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): SkyAndLightingRig {
  const group = new THREE.Group();
  group.name = 'Sky_And_Lighting';

  const horizonHex = '#e0d1b8';
  const zenithHex = '#487aa9';
  // Tuned subtle aerial perspective so 3–4 km mountain peaks layer naturally
  const fog = new THREE.FogExp2(horizonHex, 0.00036);
  scene.fog = fog;
  scene.background = new THREE.Color(horizonHex);

  // Late-afternoon warm Western sun (~32° elevation)
  const sunDirection = new THREE.Vector3(-0.62, 0.54, 0.57).normalize();

  // Giant atmospheric sky dome accommodating 8.5 km county & camera far plane
  const skyGeo = new THREE.SphereGeometry(6200, 36, 22);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uMidSky: { value: new THREE.Color('#9ab8d0') },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uSunColor: { value: new THREE.Color('#fff2d2') },
      uSunDir: { value: sunDirection },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 sky = mix(uHorizon, uMidSky, smoothstep(0.0, 0.22, h));
        sky = mix(sky, uZenith, smoothstep(0.15, 0.85, h));

        // Layered volumetric-feeling western cumulus & high cirrus clouds
        if (dir.y > 0.018) {
          vec2 uv = dir.xz / (dir.y + 0.14) * 1.45;
          float c1 = noise(uv * 1.25 + vec2(1.3, 0.7));
          float c2 = noise(uv * 2.85 - vec2(0.4, 2.1));
          float c3 = noise(uv * 5.6 + vec2(3.1, -1.7));
          float c4 = noise(uv * 10.5 - vec2(1.9, 0.8));
          float density = c1 * 0.52 + c2 * 0.28 + c3 * 0.14 + c4 * 0.06;
          float cloud = smoothstep(0.51, 0.86, density);
          cloud *= smoothstep(0.018, 0.15, dir.y) * smoothstep(0.96, 0.34, dir.y);
          // Sample slightly toward sun for sunlit warm rims & cool blue-gray undersides
          vec2 sunStep = normalize(uSunDir.xz) * 0.16;
          float litSample = noise((uv + sunStep) * 1.25 + vec2(1.3, 0.7)) * 0.65 + noise((uv + sunStep) * 2.85 - vec2(0.4, 2.1)) * 0.35;
          float selfLit = clamp((density - litSample) * 3.5 + 0.55, 0.0, 1.0);
          float sunSide = max(dot(dir, normalize(uSunDir)), 0.0);
          vec3 cloudShadow = vec3(0.68, 0.73, 0.78);
          vec3 cloudBright = mix(vec3(0.96, 0.94, 0.89), vec3(1.0, 0.93, 0.78), pow(sunSide, 2.2) * 0.75);
          vec3 cloudCol = mix(cloudShadow, cloudBright, selfLit);
          sky = mix(sky, cloudCol, cloud * 0.54);
        }

        // Warm Mie horizon haze band & solar aureole
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        float horizonGlow = pow(1.0 - h, 4.5) * pow(sunAmt, 1.6);
        sky += uSunColor * horizonGlow * 0.26;
        sky += uSunColor * pow(sunAmt, 6.0) * 0.24;
        sky += uSunColor * pow(sunAmt, 240.0) * 1.3;

        if (dir.y < 0.0) {
          sky = mix(uHorizon, vec3(0.52, 0.44, 0.35), smoothstep(0.0, -0.35, dir.y));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'Atmospheric_Sky_Dome';
  group.add(skyDome);

  // Zero-dependency PMREM studio reflection map for crisp tin, glass, brass & rail steel
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.46;
  pmrem.dispose();

  // Warm key directional sun light casting texel-snapped shadows around the active area
  let shadowSpan = 215;
  let shadowMapRes = 2048;
  let texelSize = (shadowSpan * 2) / shadowMapRes;

  const sunLight = new THREE.DirectionalLight('#ffedd4', 2.75);
  sunLight.name = 'Sun_Key_Light';
  sunLight.position.copy(sunDirection).multiplyScalar(340);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(shadowMapRes, shadowMapRes);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 820;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.00038;
  sunLight.shadow.normalBias = 0.038;
  sunLight.shadow.radius = 2.2;
  group.add(sunLight);
  group.add(sunLight.target);

  // Cool sky / warm earth hemisphere fill (keeps shadows readable & never pitch black)
  const hemiLight = new THREE.HemisphereLight('#a6c9e8', '#987a56', 0.94);
  hemiLight.name = 'Sky_Ground_Hemisphere';
  group.add(hemiLight);

  // Subtle cool opposite rim light to sculpt shadowed facades & mountain flanks
  const fillLight = new THREE.DirectionalLight('#bcd3e8', 0.52);
  fillLight.name = 'Ambient_Rim_Fill';
  fillLight.position.set(180, 120, -180);
  group.add(fillLight);

  const applyQuality = (cfg: SkyQualityConfig) => {
    const enableShadows = cfg.shadows && !isSoftwareGl;
    sunLight.castShadow = enableShadows;
    fog.density = cfg.fogDensity;
    scene.environmentIntensity = cfg.envIntensity;

    const sizeChanged = cfg.mapSize !== shadowMapRes;
    shadowSpan = cfg.shadowSpan;
    shadowMapRes = cfg.mapSize;
    texelSize = (shadowSpan * 2) / Math.max(1, shadowMapRes);

    sunLight.shadow.camera.left = -shadowSpan;
    sunLight.shadow.camera.right = shadowSpan;
    sunLight.shadow.camera.top = shadowSpan;
    sunLight.shadow.camera.bottom = -shadowSpan;
    sunLight.shadow.camera.updateProjectionMatrix();

    if (sizeChanged) {
      sunLight.shadow.mapSize.set(shadowMapRes, shadowMapRes);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    renderer.shadowMap.needsUpdate = true;
  };

  // Track camera cleanly across the 72 km² world while snapping to texel grid (no shimmering)
  const updateShadowTarget = (focusPos: THREE.Vector3) => {
    const snapStep = texelSize * 8;
    const snapX = Math.round(focusPos.x / snapStep) * snapStep;
    const snapZ = Math.round(focusPos.z / snapStep) * snapStep;
    sunLight.target.position.set(snapX, 0, snapZ);
    sunLight.position.set(
      snapX + sunDirection.x * 320,
      sunDirection.y * 320,
      snapZ + sunDirection.z * 320,
    );
    skyDome.position.set(focusPos.x, 0, focusPos.z);
  };

  return {
    group,
    envRenderTarget,
    fog,
    updateShadowTarget,
    applyQuality,
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      envRenderTarget.dispose();
      scene.environment = null;
    },
  };
}
