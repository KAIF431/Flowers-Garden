import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 16 real DSLR botanical species mapped to our 4x4 texture atlas (col, row)
const SPECIES = [
  { col: 0, row: 0, name: 'Crimson Garden Rose', h: 1.05, w: 0.92 },     // 0
  { col: 1, row: 0, name: 'Blush Pink Peony', h: 1.00, w: 0.95 },        // 1
  { col: 2, row: 0, name: 'Golden Sunflower', h: 1.75, w: 1.18 },        // 2
  { col: 3, row: 0, name: 'Stargazer Lily', h: 1.18, w: 0.98 },          // 3

  { col: 0, row: 1, name: 'Coral Flame Tulip', h: 0.92, w: 0.72 },       // 4
  { col: 1, row: 1, name: 'English Lavender', h: 1.08, w: 0.88 },        // 5
  { col: 2, row: 1, name: 'White Shasta Daisy', h: 0.85, w: 0.80 },      // 6
  { col: 3, row: 1, name: 'Blue Vanda Orchid', h: 1.12, w: 0.88 },       // 7

  { col: 0, row: 2, name: 'Scarlet Hibiscus', h: 1.28, w: 1.05 },        // 8
  { col: 1, row: 2, name: 'Sacred Pink Lotus', h: 0.78, w: 0.86 },       // 9
  { col: 2, row: 2, name: 'Saffron Marigold', h: 0.88, w: 0.82 },        // 10
  { col: 3, row: 2, name: 'Scarlet Poppy', h: 0.96, w: 0.84 },           // 11

  { col: 0, row: 3, name: 'Wild Meadow Grass', h: 0.72, w: 0.92, isFoliage: true }, // 12
  { col: 1, row: 3, name: 'Wild Purple Lupine', h: 1.32, w: 0.88 },      // 13
  { col: 2, row: 3, name: 'Woodland Fern', h: 0.78, w: 0.98, isFoliage: true },     // 14
  { col: 3, row: 3, name: 'Pink Cosmos Blossom', h: 1.08, w: 0.94 },     // 15
];

const WORLD_RADIUS = 58;
const EYE_HEIGHT = 1.48;

// Pond location (front-left scenic pond)
const POND = { x: -11.5, z: -10.5, rx: 8.2, ry: 6.0 };

function isInsidePond(x, z, margin = 0) {
  const dx = (x - POND.x) / (POND.rx + margin);
  const dz = (z - POND.z) / (POND.ry + margin);
  return dx * dx + dz * dz < 1.0;
}

// Gentle winding garden path passing through the center
function distToPath(x, z) {
  const pathCenterX = Math.sin(z * 0.11) * 3.2;
  return Math.abs(x - pathCenterX);
}

function getTerrainHeight(x, z) {
  if (isInsidePond(x, z, 0.5)) {
    const dx = (x - POND.x) / POND.rx;
    const dz = (z - POND.z) / POND.ry;
    const d = Math.min(1, Math.hypot(dx, dz));
    return -0.65 * (1 - d * d);
  }
  const h1 = Math.sin(x * 0.045) * Math.cos(z * 0.045) * 1.25;
  const h2 = Math.sin(x * 0.1 + 1.3) * Math.sin(z * 0.09 + 0.7) * 0.38;
  const dist = Math.hypot(x, z);
  const centerFlatten = THREE.MathUtils.smoothstep(dist, 2, 12);
  const pondFlatten = THREE.MathUtils.smoothstep(Math.hypot(x - POND.x, z - POND.z), 7.5, 13.0);
  const bowl = THREE.MathUtils.smoothstep(dist, 28, WORLD_RADIUS) * 3.8;
  return (h1 + h2) * (0.2 + 0.8 * centerFlatten) * pondFlatten + bowl;
}

// ==================== SCENE, RENDERER & CINEMATIC BLOOM ====================
const wrap = document.getElementById('canvas-wrap');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.08, 360);
camera.position.set(0, getTerrainHeight(0, 0) + EYE_HEIGHT, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
wrap.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.22,
  0.55,
  0.84
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ==================== SKY DOME WITH CLOUDS & STARS ====================
const skyUniforms = {
  uTime: { value: 0 },
  uTopColor: { value: new THREE.Color('#3a7bd5') },
  uMidColor: { value: new THREE.Color('#8ec5fc') },
  uHorizonColor: { value: new THREE.Color('#f7e8c8') },
  uSunDir: { value: new THREE.Vector3(0.45, 0.25, -0.85).normalize() },
  uSunColor: { value: new THREE.Color('#fff5d6') },
  uNightMix: { value: 0.0 },
};

const skyMesh = new THREE.Mesh(
  new THREE.SphereGeometry(260, 48, 32),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uNightMix;
      varying vec3 vWorldPos;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        vec3 sDir = normalize(uSunDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float sunAmt = max(dot(dir, sDir), 0.0);

        // Physically-inspired 360° sky: warm sunward scattering vs deeper anti-solar sky
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.26, h));
        col = mix(col, uTopColor, smoothstep(0.18, 0.85, h));

        // Sunward atmospheric Mie glow (golden-peach sunset / silver moon halo)
        float horizonMask = smoothstep(0.65, 0.0, h);
        col += uSunColor * pow(sunAmt, 3.0) * horizonMask * mix(0.38, 0.14, uNightMix);
        col += uSunColor * pow(sunAmt, 14.0) * mix(0.45, 0.24, uNightMix);

        // Crisp Sun / Moon disc
        float disc = smoothstep(0.9991, 0.9996, dot(dir, sDir));
        col += uSunColor * disc * mix(2.2, 1.4, uNightMix);

        // Subtle Milky Way band at night
        if (uNightMix > 0.05 && dir.y > 0.02) {
          vec2 mwUv = vec2(dir.x * 1.4 + dir.z * 0.9, dir.y * 1.8 - dir.x * 0.7);
          float band = exp(-pow((dir.x * 0.65 + dir.z * 0.45 - dir.y * 0.55) * 3.4, 2.0));
          float dust = fbm(mwUv * 3.5);
          vec3 milkyCol = vec3(0.24, 0.30, 0.52) * band * smoothstep(0.32, 0.85, dust);
          col += milkyCol * uNightMix * 0.75 * smoothstep(0.02, 0.25, dir.y);
        }

        // Realistic multi-layered clouds lit from below by sun/sunset
        if (dir.y > 0.02) {
          vec2 cloudUv = dir.xz / (dir.y + 0.16) * 0.80 + vec2(uTime * 0.009, uTime * 0.0035);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.3 - vec2(uTime * 0.004, 0.0));
          float c = c1 * 0.7 + c2 * 0.3;
          float mask = smoothstep(0.47, 0.82, c) * smoothstep(0.02, 0.20, dir.y);

          // Sunlit cloud rim vs shadowed cloud belly
          vec3 cloudShadow = mix(uMidColor * 0.85, vec3(0.05, 0.08, 0.15), uNightMix);
          vec3 cloudLit = mix(vec3(1.0, 0.96, 0.90), uSunColor * 1.25, 0.6 + 0.4 * pow(sunAmt, 2.0));
          cloudLit = mix(cloudLit, vec3(0.22, 0.28, 0.42), uNightMix);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.45, 0.78, c1) * (0.45 + 0.55 * sunAmt));

          col = mix(col, cloudCol, mask * mix(0.62, 0.24, uNightMix));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyMesh);

// Twinkling stars
const starCount = 1000;
const starPos = new Float32Array(starCount * 3);
const starPhase = new Float32Array(starCount);
for (let i = 0; i < starCount; i++) {
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(0.1 + Math.random() * 0.9);
  const r = 235;
  starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
  starPos[i * 3 + 1] = r * Math.cos(phi);
  starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  starPhase[i] = Math.random() * Math.PI * 2;
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
const starMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uTime: { value: 0 }, uAlpha: { value: 0.0 } },
  vertexShader: `
    attribute float aPhase;
    varying float vPhase;
    void main() {
      vPhase = aPhase;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = 2.5 * (200.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uAlpha;
    varying float vPhase;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float twinkle = 0.55 + 0.45 * sin(uTime * 2.1 + vPhase);
      gl_FragColor = vec4(0.95, 0.97, 1.0, smoothstep(0.5, 0.05, d) * twinkle * uAlpha);
    }
  `,
});
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// ==================== TEXTURES, TERRAIN, GARDEN PATH & SHIMMERING POND ====================
const loader = new THREE.TextureLoader();
let loadedCount = 0;
function onAssetReady() {
  loadedCount++;
  if (loadedCount >= 3) {
    document.getElementById('loader').classList.add('done');
  }
}

const dayAtlas = loader.load('assets/flowers_atlas.png', onAssetReady);
dayAtlas.colorSpace = THREE.SRGBColorSpace;
dayAtlas.minFilter = THREE.LinearMipmapLinearFilter;
dayAtlas.magFilter = THREE.LinearFilter;

const nightAtlas = loader.load('assets/flowers_night_atlas.png', onAssetReady);
nightAtlas.colorSpace = THREE.SRGBColorSpace;
nightAtlas.minFilter = THREE.LinearMipmapLinearFilter;
nightAtlas.magFilter = THREE.LinearFilter;

const groundTex = loader.load('assets/meadow_ground.jpg', onAssetReady);
groundTex.colorSpace = THREE.SRGBColorSpace;
groundTex.wrapS = THREE.RepeatWrapping;
groundTex.wrapT = THREE.RepeatWrapping;

const terrainGeo = new THREE.PlaneGeometry(WORLD_RADIUS * 2.6, WORLD_RADIUS * 2.6, 140, 140);
terrainGeo.rotateX(-Math.PI / 2);
const posAttr = terrainGeo.attributes.position;
for (let i = 0; i < posAttr.count; i++) {
  const x = posAttr.getX(i);
  const z = posAttr.getZ(i);
  posAttr.setY(i, getTerrainHeight(x, z));
}
terrainGeo.computeVertexNormals();

const groundUniforms = {
  uMap: { value: groundTex },
  uFogColor: { value: new THREE.Color('#f7e8c8') },
  uNightMix: { value: 0.0 },
};

const terrain = new THREE.Mesh(
  terrainGeo,
  new THREE.ShaderMaterial({
    uniforms: groundUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying float vDist;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv * 30.0;
        vNormal = normal;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uFogColor;
      uniform float uNightMix;
      varying vec2 vUv;
      varying float vDist;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 tex = texture2D(uMap, vUv).rgb;
        // Soft winding stone-gravel pathway
        float pathCenter = sin(vWorldPos.z * 0.11) * 3.2;
        float dPath = abs(vWorldPos.x - pathCenter);
        float isPath = 1.0 - smoothstep(0.95, 1.65, dPath);

        vec3 meadow = mix(vec3(0.10, 0.24, 0.07), tex * vec3(0.9, 1.2, 0.75), 0.45);
        vec3 stonePath = vec3(0.46, 0.42, 0.35) * (0.85 + tex.g * 0.35);
        vec3 col = mix(meadow, stonePath, isPath);

        float slope = clamp(dot(vNormal, vec3(0.0, 1.0, 0.0)), 0.55, 1.0);
        col *= slope * mix(vec3(0.95, 0.92, 0.86), vec3(0.20, 0.28, 0.36), uNightMix);
        float fog = smoothstep(18.0, 62.0, vDist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(terrain);

// Shimmering Water Pond with animated ripples
const pondGeo = new THREE.CircleGeometry(1, 48);
pondGeo.rotateX(-Math.PI / 2);
pondGeo.scale(POND.rx, 1, POND.ry);
const pondUniforms = {
  uTime: { value: 0 },
  uSkyColor: skyUniforms.uMidColor,
  uHorizonColor: skyUniforms.uHorizonColor,
  uSunColor: skyUniforms.uSunColor,
  uNightMix: skyUniforms.uNightMix,
};
const pondMesh = new THREE.Mesh(
  pondGeo,
  new THREE.ShaderMaterial({
    transparent: true,
    uniforms: pondUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      varying float vDist;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform float uNightMix;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        float ripple = sin(vWorldPos.x * 3.5 + uTime * 2.2) * cos(vWorldPos.z * 3.2 - uTime * 1.8) * 0.5 + 0.5;
        vec3 deepWater = mix(vec3(0.06, 0.22, 0.26), vec3(0.02, 0.06, 0.12), uNightMix);
        vec3 reflectCol = mix(uSkyColor, uHorizonColor, 0.45);
        vec3 col = mix(deepWater, reflectCol, 0.48 + ripple * 0.18);
        col += uSunColor * pow(ripple, 8.0) * 0.28;
        float fog = smoothstep(18.0, 62.0, vDist);
        col = mix(col, uHorizonColor, fog);
        gl_FragColor = vec4(col, 0.90);
      }
    `,
  })
);
pondMesh.position.set(POND.x, -0.08, POND.z);
scene.add(pondMesh);

// Distant 360° misty mountain silhouettes
const mtnGeo = new THREE.CylinderGeometry(115, 130, 30, 96, 1, true);
const mPos = mtnGeo.attributes.position;
for (let i = 0; i < mPos.count; i++) {
  if (mPos.getY(i) > 0) {
    const ang = Math.atan2(mPos.getZ(i), mPos.getX(i));
    mPos.setY(i, 6.0 + Math.sin(ang * 5.0) * 5.5 + Math.cos(ang * 11.0 + 1.2) * 3.0 + Math.sin(ang * 23.0) * 1.2);
  } else {
    mPos.setY(i, -8.0);
  }
}
scene.add(
  new THREE.Mesh(
    mtnGeo,
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uFogColor: groundUniforms.uFogColor, uNightMix: groundUniforms.uNightMix },
      vertexShader: `
        varying float vH;
        void main() {
          vH = clamp((position.y + 4.0) / 18.0, 0.0, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uFogColor;
        uniform float uNightMix;
        varying float vH;
        void main() {
          vec3 ridgeCol = mix(uFogColor * 0.66, vec3(0.06, 0.09, 0.16), uNightMix);
          gl_FragColor = vec4(mix(uFogColor, ridgeCol, smoothstep(0.05, 0.9, vH)), 1.0);
        }
      `,
    })
  )
);

// ==================== CURATED 360° BOTANICAL ZONES (DISTINCT SPECIES) ====================
// Instead of random soup, each direction of the garden has curated flower beds:
// - Crimson Roses & Blush Peonies along the main path
// - Tall Golden Sunflowers in the sunlit east meadow
// - Purple Lavender & Lupine in the north-east slope
// - Coral Tulips, Daisies & Poppies in the south/west beds
// - Pink Lotus floating in the pond
const flowerItems = [];

function addFlower(x, z, spIdx, scaleMult = 1.0, yOverride = null) {
  const sp = SPECIES[spIdx];
  const y = yOverride !== null ? yOverride : getTerrainHeight(x, z) - 0.03;
  const jitter = 0.82 + Math.random() * 0.36;
  const w = sp.w * jitter * scaleMult;
  const h = sp.h * jitter * scaleMult;
  flowerItems.push({
    x,
    y,
    z,
    w,
    h,
    col: sp.col,
    row: sp.row,
    name: sp.name,
    isFoliage: !!sp.isFoliage,
    phase: Math.random() * Math.PI * 2,
    bloomDelay: Math.min(2.2, Math.hypot(x, z) * 0.045 + Math.random() * 0.6),
  });
}

// 1. Richer Lotus & water lily blooms inside the water pond
for (let i = 0; i < 85; i++) {
  const ang = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * 0.85;
  const x = POND.x + Math.cos(ang) * POND.rx * r;
  const z = POND.z + Math.sin(ang) * POND.ry * r;
  addFlower(x, z, 9, 0.85, -0.09);
}

// 2. Ultra-dense 22,000+ curated 360° flower beds + foliage borders
const TARGET_FLOWERS = 22000;
let attempts = 0;
while (flowerItems.length < TARGET_FLOWERS && attempts < 55000) {
  attempts++;
  const ang = Math.random() * Math.PI * 2;
  const r = 1.15 + Math.pow(Math.random(), 0.52) * (WORLD_RADIUS - 2.0);
  const x = Math.cos(ang) * r;
  const z = Math.sin(ang) * r;

  // Keep stone walkway & water pond clear
  if (distToPath(x, z) < 1.28 || isInsidePond(x, z, 0.5)) continue;

  // Choose species by botanical zone (angle + distance) with rich variety
  let spIdx;
  const normAng = (ang + Math.PI * 2) % (Math.PI * 2);

  if (distToPath(x, z) < 3.4) {
    // Path borders: Crimson Roses (0), Blush Peonies (1), White Daisies (6), Coral Tulips (4), Ferns (14)
    const borderPool = [0, 0, 1, 1, 6, 4, 15, 14, 12];
    spIdx = borderPool[Math.floor(Math.random() * borderPool.length)];
  } else if (normAng < Math.PI * 0.5) {
    // Quadrant 1: Tall Golden Sunflowers (2), Scarlet Hibiscus (8), Saffron Marigold (10), Crimson Roses (0)
    const q1 = [2, 2, 8, 8, 10, 0, 12, 14];
    spIdx = q1[Math.floor(Math.random() * q1.length)];
  } else if (normAng < Math.PI) {
    // Quadrant 2: Purple Lavender (5), Purple Lupine (13), Blue Orchid (7), White Daisies (6)
    const q2 = [5, 5, 13, 13, 7, 7, 6, 12];
    spIdx = q2[Math.floor(Math.random() * q2.length)];
  } else if (normAng < Math.PI * 1.5) {
    // Quadrant 3: Coral Tulips (4), Scarlet Poppies (11), Pink Cosmos (15), Saffron Marigold (10)
    const q3 = [4, 4, 11, 11, 15, 10, 14];
    spIdx = q3[Math.floor(Math.random() * q3.length)];
  } else {
    // Quadrant 4: Stargazer Lilies (3), Blush Peonies (1), Pink Cosmos (15), Blue Orchid (7), Daisies (6)
    const q4 = [3, 3, 1, 1, 15, 7, 6, 12];
    spIdx = q4[Math.floor(Math.random() * q4.length)];
  }

  // Spawn a lush, overflowing cluster (5-8 blooms together)
  const clusterSize = 5 + Math.floor(Math.random() * 4);
  for (let k = 0; k < clusterSize && flowerItems.length < TARGET_FLOWERS; k++) {
    const ox = x + (Math.random() - 0.5) * 1.15;
    const oz = z + (Math.random() - 0.5) * 1.15;
    if (distToPath(ox, oz) < 1.18 || isInsidePond(ox, oz, 0.45)) continue;
    const useFoliage = k === clusterSize - 1 && Math.random() < 0.4 ? (Math.random() < 0.5 ? 12 : 14) : spIdx;
    addFlower(ox, oz, useFoliage);
  }
}

const FLOWER_COUNT = flowerItems.length;
const flowerPlane = new THREE.PlaneGeometry(1, 1, 1, 5);
flowerPlane.translate(0, 0.5, 0);

const flowerGeo = new THREE.InstancedBufferGeometry();
flowerGeo.index = flowerPlane.index;
flowerGeo.attributes.position = flowerPlane.attributes.position;
flowerGeo.attributes.uv = flowerPlane.attributes.uv;
flowerGeo.instanceCount = FLOWER_COUNT;

const fOffsets = new Float32Array(FLOWER_COUNT * 3);
const fScales = new Float32Array(FLOWER_COUNT * 2);
const fCells = new Float32Array(FLOWER_COUNT * 2);
const fPhases = new Float32Array(FLOWER_COUNT);
const fDelays = new Float32Array(FLOWER_COUNT);
const fTints = new Float32Array(FLOWER_COUNT * 3);

flowerItems.forEach((f, i) => {
  fOffsets[i * 3] = f.x;
  fOffsets[i * 3 + 1] = f.y;
  fOffsets[i * 3 + 2] = f.z;
  fScales[i * 2] = f.w;
  fScales[i * 2 + 1] = f.h;
  fCells[i * 2] = f.col;
  fCells[i * 2 + 1] = f.row;
  fPhases[i] = f.phase;
  fDelays[i] = f.bloomDelay;
  fTints[i * 3] = 0.90 + Math.random() * 0.16;
  fTints[i * 3 + 1] = 0.90 + Math.random() * 0.16;
  fTints[i * 3 + 2] = 0.90 + Math.random() * 0.16;
});

flowerGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(fOffsets, 3));
flowerGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(fScales, 2));
flowerGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(fCells, 2));
flowerGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(fPhases, 1));
flowerGeo.setAttribute('aDelay', new THREE.InstancedBufferAttribute(fDelays, 1));
flowerGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(fTints, 3));

const flowerUniforms = {
  uTime: { value: 0 },
  uDayAtlas: { value: dayAtlas },
  uNightAtlas: { value: nightAtlas },
  uNightMix: { value: 0.0 },
  uSunsetMix: { value: 0.5 },
  uFogColor: groundUniforms.uFogColor,
  uSunColor: skyUniforms.uSunColor,
  uFocusActive: { value: 0.0 },
  uFocusTarget: { value: new THREE.Vector3() },
};

const flowerMat = new THREE.ShaderMaterial({
  transparent: true,
  side: THREE.DoubleSide,
  uniforms: flowerUniforms,
  vertexShader: `
    attribute vec3 aOffset;
    attribute vec2 aScale;
    attribute vec2 aCell;
    attribute float aPhase;
    attribute float aDelay;
    attribute vec3 aTint;

    uniform float uTime;

    varying vec2 vUv;
    varying vec3 vTint;
    varying float vDist;
    varying vec3 vWorldPos;
    varying float vHeightUv;

    void main() {
      vTint = aTint;
      vHeightUv = uv.y;

      float pad = 0.005;
      vUv = vec2(
        (aCell.x + mix(pad, 1.0 - pad, uv.x)) * 0.25,
        (3.0 - aCell.y + mix(pad, 1.0 - pad, uv.y)) * 0.25
      );

      // Smooth blooming growth animation when entering the garden
      float grow = smoothstep(aDelay, aDelay + 1.15, uTime);
      float bloomScale = mix(0.05, 1.0, grow);

      vec3 toCam = normalize(vec3(cameraPosition.x - aOffset.x, 0.0, cameraPosition.z - aOffset.z));
      vec3 right = cross(vec3(0.0, 1.0, 0.0), toCam);

      vec3 localPos = right * (position.x * aScale.x * bloomScale) + vec3(0.0, position.y * aScale.y * bloomScale, 0.0);

      float sway = sin(uTime * 1.25 + aOffset.x * 0.20 + aOffset.z * 0.16 + aPhase) * 0.065;
      float gust = cos(uTime * 0.58 - aOffset.x * 0.08) * 0.035;
      float bend = pow(uv.y, 1.55) * aScale.y * bloomScale * (sway + gust);
      localPos += right * bend + toCam * (bend * 0.18);

      vec3 worldPos = aOffset + localPos;
      vWorldPos = worldPos;

      vec4 mv = modelViewMatrix * vec4(worldPos, 1.0);
      vDist = -mv.z;
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    uniform sampler2D uDayAtlas;
    uniform sampler2D uNightAtlas;
    uniform float uNightMix;
    uniform float uSunsetMix;
    uniform vec3 uFogColor;
    uniform vec3 uSunColor;
    uniform float uFocusActive;
    uniform vec3 uFocusTarget;

    varying vec2 vUv;
    varying vec3 vTint;
    varying float vDist;
    varying vec3 vWorldPos;
    varying float vHeightUv;

    void main() {
      vec4 dayCol = texture2D(uDayAtlas, vUv);
      vec4 nightCol = texture2D(uNightAtlas, vUv);

      float baseFade = smoothstep(0.0, 0.08, vHeightUv);
      float alpha = dayCol.a * baseFade;
      if (alpha < 0.26) discard;

      float ao = mix(0.55, 1.0, smoothstep(0.0, 0.36, vHeightUv));
      vec3 litDay = dayCol.rgb * vTint * ao;
      // Rich golden-rose sunset grading + warm backlit petal translucency
      litDay *= mix(vec3(0.98, 0.99, 1.01), vec3(1.12, 0.86, 0.72), uSunsetMix);
      litDay += uSunColor * pow(vHeightUv, 2.0) * mix(0.07, 0.16, uSunsetMix);

      // Moonlit silver-indigo tint + subtle soft bioluminescent petal shimmer at night
      vec3 moonLit = dayCol.rgb * vTint * ao * vec3(0.22, 0.30, 0.48) + nightCol.rgb * vTint * ao * 0.55;
      vec3 col = mix(litDay, moonLit, uNightMix);

      float dofFade = 0.0;
      if (uFocusActive > 0.01) {
        float distToFocus = length(vWorldPos.xz - uFocusTarget.xz);
        dofFade = smoothstep(0.55, 3.8, distToFocus) * uFocusActive * 0.62;
        vec3 bokehCol = mix(col, uFogColor * 0.78 + col * 0.32, 0.50);
        col = mix(col, bokehCol, dofFade);
      }

      float fog = smoothstep(18.0, 62.0, vDist);
      col = mix(col, uFogColor, fog);

      gl_FragColor = vec4(col, alpha * (1.0 - dofFade * 0.30));
    }
  `,
});

const flowerMesh = new THREE.Mesh(flowerGeo, flowerMat);
flowerMesh.frustumCulled = false;
scene.add(flowerMesh);

// ==================== 3D ANIMATED BUTTERFLIES & SOARING BIRDS ====================
const butterflies = [];
const wingGeo = new THREE.PlaneGeometry(0.11, 0.14);
wingGeo.translate(0.055, 0, 0);
const bColors = ['#ff8c42', '#52b7ff', '#ff75a0', '#ffe066', '#c77dff'];

for (let i = 0; i < 18; i++) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: bColors[i % bColors.length],
    side: THREE.DoubleSide,
  });
  const leftWing = new THREE.Mesh(wingGeo, mat);
  const rightWing = new THREE.Mesh(wingGeo, mat);
  rightWing.scale.x = -1;
  leftWing.rotation.x = Math.PI * 0.35;
  rightWing.rotation.x = Math.PI * 0.35;
  group.add(leftWing, rightWing);

  const ang = Math.random() * Math.PI * 2;
  const r = 2.0 + Math.random() * 18.0;
  group.position.set(Math.cos(ang) * r, 1.0 + Math.random() * 1.4, Math.sin(ang) * r);
  scene.add(group);

  butterflies.push({
    group,
    leftWing,
    rightWing,
    target: new THREE.Vector3(Math.cos(ang + 0.5) * r, 1.2, Math.sin(ang + 0.5) * r),
    phase: Math.random() * Math.PI * 2,
    speed: 1.4 + Math.random() * 0.9,
  });
}

// Distant birds gliding across the sky
const birds = [];
const birdWingGeo = new THREE.PlaneGeometry(0.55, 0.16);
birdWingGeo.translate(0.275, 0, 0);
for (let i = 0; i < 10; i++) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: '#1b1d24', side: THREE.DoubleSide });
  const lw = new THREE.Mesh(birdWingGeo, m);
  const rw = new THREE.Mesh(birdWingGeo, m);
  rw.scale.x = -1;
  g.add(lw, rw);
  const ang = Math.random() * Math.PI * 2;
  const r = 24 + Math.random() * 32;
  g.position.set(Math.cos(ang) * r, 14 + Math.random() * 10, Math.sin(ang) * r);
  scene.add(g);
  birds.push({ group: g, lw, rw, ang, r, y: g.position.y, speed: 0.08 + Math.random() * 0.05, phase: Math.random() * 6 });
}

// ==================== FLOATING PETALS & NIGHT FIREFLIES ====================
const particleCount = 320;
const pPos = new Float32Array(particleCount * 3);
const pPhase = new Float32Array(particleCount);
const pCol = new Float32Array(particleCount * 3);
const petalPalette = [
  new THREE.Color('#ff9eb5'),
  new THREE.Color('#ffd6e0'),
  new THREE.Color('#ffe599'),
  new THREE.Color('#e2c2ff'),
];

for (let i = 0; i < particleCount; i++) {
  const ang = Math.random() * Math.PI * 2;
  const r = 1.5 + Math.random() * 42;
  pPos[i * 3] = Math.cos(ang) * r;
  pPos[i * 3 + 1] = 0.4 + Math.random() * 4.0;
  pPos[i * 3 + 2] = Math.sin(ang) * r;
  pPhase[i] = Math.random() * Math.PI * 2;
  const c = petalPalette[i % petalPalette.length];
  pCol[i * 3] = c.r;
  pCol[i * 3 + 1] = c.g;
  pCol[i * 3 + 2] = c.b;
}

const particleGeo = new THREE.BufferGeometry();
particleGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
particleGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
particleGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));

const particleMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uTime: { value: 0 }, uNightMix: groundUniforms.uNightMix },
  vertexShader: `
    attribute float aPhase;
    attribute vec3 aColor;
    uniform float uTime;
    varying vec3 vCol;
    varying float vAlpha;
    void main() {
      vCol = aColor;
      vec3 p = position;
      p.x += sin(uTime * 0.4 + aPhase) * 2.2 + mod(uTime * 0.45 + aPhase, 14.0) - 7.0;
      p.y += cos(uTime * 0.65 + aPhase) * 0.5;
      p.z += cos(uTime * 0.35 + aPhase) * 1.8;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vAlpha = smoothstep(48.0, 6.0, -mv.z);
      gl_PointSize = clamp(24.0 / -mv.z, 2.0, 8.5);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    uniform float uNightMix;
    varying vec3 vCol;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float glow = smoothstep(0.5, 0.05, d);
      vec3 firefly = vec3(0.82, 1.0, 0.48);
      vec3 col = mix(vCol, firefly, uNightMix);
      gl_FragColor = vec4(col, glow * vAlpha * mix(0.72, 0.95, uNightMix));
    }
  `,
});
scene.add(new THREE.Points(particleGeo, particleMat));

// ==================== CAMERA, 360° LOOK, WALK & MACRO FOCUS ====================
let yaw = 0;
let pitch = 0.0;
let targetYaw = 0;
let targetPitch = 0.0;
let yawVel = 0;
let pitchVel = 0;
let autoPan360 = false;

const camPos = new THREE.Vector3(0, getTerrainHeight(0, 0) + EYE_HEIGHT, 0);
const targetCamPos = camPos.clone();

let focusedFlower = null;
let focusStrength = 0;
const savedCamPos = new THREE.Vector3();
let savedYaw = 0;
let savedPitch = 0;

const keys = new Set();
let isDragging = false;
let dragMoved = false;
let downX = 0;
let downY = 0;
let lastX = 0;
let lastY = 0;

const hintPill = document.getElementById('hintPill');
const focusCard = document.getElementById('focusCard');
const focusName = document.getElementById('focusName');

function hideHint() {
  hintPill.classList.add('hidden');
}

function exitFocus() {
  if (!focusedFlower) return;
  focusedFlower = null;
  targetCamPos.copy(savedCamPos);
  targetYaw = savedYaw;
  targetPitch = savedPitch;
  focusCard.classList.remove('visible');
}

function focusOnFlower(f) {
  if (!focusedFlower) {
    savedCamPos.copy(targetCamPos);
    savedYaw = targetYaw;
    savedPitch = targetPitch;
  }
  focusedFlower = f;

  const dir = new THREE.Vector2(f.x - camPos.x, f.z - camPos.z);
  if (dir.lengthSq() < 0.01) dir.set(0, -1);
  dir.normalize();

  const stopDist = Math.max(1.1, f.h * 1.15);
  const destX = f.x - dir.x * stopDist;
  const destZ = f.z - dir.y * stopDist;
  const bloomY = f.y + f.h * 0.62;

  targetCamPos.set(destX, Math.max(getTerrainHeight(destX, destZ) + 0.55, bloomY + 0.08), destZ);
  targetYaw = Math.atan2(-dir.x, -dir.y);
  targetPitch = Math.atan2(bloomY - targetCamPos.y, stopDist);

  flowerUniforms.uFocusTarget.value.set(f.x, bloomY, f.z);
  focusName.textContent = f.name;
  focusCard.classList.add('visible');
}

function pickFlowerAt(clientX, clientY) {
  const ndcX = (clientX / window.innerWidth) * 2 - 1;
  const ndcY = -(clientY / window.innerHeight) * 2 + 1;
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const ray = raycaster.ray;

  let best = null;
  let bestScore = Infinity;
  const closestPt = new THREE.Vector3();

  for (const f of flowerItems) {
    if (f.isFoliage) continue;
    const center = new THREE.Vector3(f.x, f.y + f.h * 0.55, f.z);
    const distToCam = center.distanceTo(ray.origin);
    if (distToCam < 0.6 || distToCam > 52) continue;

    ray.closestPointToPoint(center, closestPt);
    const perpDist = closestPt.distanceTo(center);
    const hitRadius = Math.max(0.45, f.w * 0.55) + distToCam * 0.018;
    if (perpDist < hitRadius) {
      const score = perpDist * 3.0 + distToCam * 0.08;
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
  }
  return best;
}

wrap.addEventListener('pointerdown', (e) => {
  isDragging = true;
  dragMoved = false;
  downX = lastX = e.clientX;
  downY = lastY = e.clientY;
});

window.addEventListener('pointermove', (e) => {
  if (!isDragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;

  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) {
    dragMoved = true;
    hideHint();
  }

  yawVel = dx * 0.0048;
  pitchVel = dy * 0.0040;
  targetYaw += yawVel;
  targetPitch = THREE.MathUtils.clamp(targetPitch + pitchVel, -0.95, 1.45);
});

window.addEventListener('pointerup', (e) => {
  if (!isDragging) return;
  isDragging = false;
  if (!dragMoved) {
    hideHint();
    const hit = pickFlowerAt(e.clientX, e.clientY);
    if (hit) focusOnFlower(hit);
    else if (focusedFlower) exitFocus();
  }
});

wrap.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    hideHint();
    if (focusedFlower) exitFocus();
    const forward = new THREE.Vector3(-Math.sin(targetYaw), 0, -Math.cos(targetYaw));
    targetCamPos.addScaledVector(forward, -e.deltaY * 0.012);
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Escape') exitFocus();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// ==================== SKY MOOD (DEFAULT AUTO CYCLE) ====================
let skyMode = 'auto';
let cycleTime = 0.16; // starts in bright, crisp natural morning sunlight

const MOOD_PRESETS = {
  morning: {
    top: new THREE.Color('#3a7bd5'),
    mid: new THREE.Color('#8ec5fc'),
    horizon: new THREE.Color('#f7e8c8'),
    sunColor: new THREE.Color('#fff7d6'),
    sunY: 0.42,
    nightMix: 0.0,
    sunsetMix: 0.12,
    stars: 0.0,
    clock: '07:30 · Morning Dew',
  },
  sunset: {
    top: new THREE.Color('#1a1b3a'),
    mid: new THREE.Color('#9e426c'),
    horizon: new THREE.Color('#f79b5c'),
    sunColor: new THREE.Color('#ffd084'),
    sunY: 0.09,
    nightMix: 0.08,
    sunsetMix: 1.0,
    stars: 0.32,
    clock: '19:11 · Golden Dusk',
  },
  night: {
    top: new THREE.Color('#030612'),
    mid: new THREE.Color('#0a152e'),
    horizon: new THREE.Color('#152642'),
    sunColor: new THREE.Color('#e6efff'),
    sunY: 0.34,
    nightMix: 1.0,
    sunsetMix: 0.0,
    stars: 0.96,
    clock: '22:40 · Starry Night',
  },
};

const skyClockEl = document.getElementById('skyClock');
document.querySelectorAll('.mood-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    skyMode = btn.dataset.mood;
  });
});

function lerpPresets(a, b, t) {
  return {
    top: a.top.clone().lerp(b.top, t),
    mid: a.mid.clone().lerp(b.mid, t),
    horizon: a.horizon.clone().lerp(b.horizon, t),
    sunColor: a.sunColor.clone().lerp(b.sunColor, t),
    sunY: THREE.MathUtils.lerp(a.sunY, b.sunY, t),
    nightMix: THREE.MathUtils.lerp(a.nightMix, b.nightMix, t),
    sunsetMix: THREE.MathUtils.lerp(a.sunsetMix, b.sunsetMix, t),
    stars: THREE.MathUtils.lerp(a.stars, b.stars, t),
  };
}

function updateSkyMood(dt) {
  let preset;
  if (skyMode === 'auto') {
    cycleTime = (cycleTime + dt * 0.018) % 1.0;
    if (cycleTime < 0.33) {
      preset = lerpPresets(MOOD_PRESETS.morning, MOOD_PRESETS.sunset, cycleTime / 0.33);
      skyClockEl.textContent = 'Auto · Golden Hour';
    } else if (cycleTime < 0.66) {
      preset = lerpPresets(MOOD_PRESETS.sunset, MOOD_PRESETS.night, (cycleTime - 0.33) / 0.33);
      skyClockEl.textContent = 'Auto · Twilight';
    } else {
      preset = lerpPresets(MOOD_PRESETS.night, MOOD_PRESETS.morning, (cycleTime - 0.66) / 0.34);
      skyClockEl.textContent = 'Auto · Dawn';
    }
  } else {
    preset = MOOD_PRESETS[skyMode];
    skyClockEl.textContent = preset.clock;
  }

  const s = Math.min(1, dt * 2.5);
  skyUniforms.uTopColor.value.lerp(preset.top, s);
  skyUniforms.uMidColor.value.lerp(preset.mid, s);
  skyUniforms.uHorizonColor.value.lerp(preset.horizon, s);
  skyUniforms.uSunColor.value.lerp(preset.sunColor, s);
  skyUniforms.uSunDir.value.y = THREE.MathUtils.lerp(skyUniforms.uSunDir.value.y, preset.sunY, s);
  skyUniforms.uSunDir.value.normalize();
  skyUniforms.uNightMix.value = THREE.MathUtils.lerp(skyUniforms.uNightMix.value, preset.nightMix, s);

  flowerUniforms.uNightMix.value = skyUniforms.uNightMix.value;
  flowerUniforms.uSunsetMix.value = THREE.MathUtils.lerp(flowerUniforms.uSunsetMix.value, preset.sunsetMix, s);
  groundUniforms.uFogColor.value.copy(skyUniforms.uHorizonColor.value);
  groundUniforms.uNightMix.value = skyUniforms.uNightMix.value;
  starMat.uniforms.uAlpha.value = THREE.MathUtils.lerp(starMat.uniforms.uAlpha.value, preset.stars, s);
}

// ==================== AMBIENT SOUND & UI TOGGLES ====================
let audioCtx = null;
let soundOn = false;
let noiseSrc = null;
let birdTimer = null;

document.getElementById('soundBtn').addEventListener('click', (e) => {
  soundOn = !soundOn;
  e.currentTarget.setAttribute('aria-pressed', String(soundOn));
  if (soundOn) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    noiseSrc = audioCtx.createBufferSource();
    noiseSrc.buffer = buf;
    noiseSrc.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const gain = audioCtx.createGain();
    gain.gain.value = 0.032;

    noiseSrc.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    noiseSrc.start();

    birdTimer = setInterval(() => {
      if (!soundOn || !audioCtx) return;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      const now = audioCtx.currentTime;
      const f = skyUniforms.uNightMix.value > 0.5 ? 3100 : 1900 + Math.random() * 900;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.24, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.16);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.014, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    }, 3000);
  } else {
    if (noiseSrc) {
      noiseSrc.stop();
      noiseSrc.disconnect();
      noiseSrc = null;
    }
    if (birdTimer) {
      clearInterval(birdTimer);
      birdTimer = null;
    }
  }
});

document.getElementById('autoPanBtn').addEventListener('click', (e) => {
  autoPan360 = !autoPan360;
  e.currentTarget.setAttribute('aria-pressed', String(autoPan360));
});

document.getElementById('hideUiBtn').addEventListener('click', (e) => {
  const hidden = document.body.classList.toggle('ui-hidden');
  e.currentTarget.setAttribute('aria-pressed', String(hidden));
});

// ==================== MAIN LOOP ====================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  skyUniforms.uTime.value = elapsed;
  flowerUniforms.uTime.value = elapsed;
  pondUniforms.uTime.value = elapsed;
  particleMat.uniforms.uTime.value = elapsed;
  starMat.uniforms.uTime.value = elapsed;

  updateSkyMood(dt);

  // Update 3D Butterflies
  const isNight = skyUniforms.uNightMix.value > 0.6;
  for (const b of butterflies) {
    b.group.visible = !isNight;
    if (isNight) continue;
    b.phase += dt * 16;
    const flap = Math.sin(b.phase) * 0.9;
    b.leftWing.rotation.y = flap;
    b.rightWing.rotation.y = -flap;

    const toTarget = b.target.clone().sub(b.group.position);
    if (toTarget.length() < 0.4) {
      const f = flowerItems[Math.floor(Math.random() * Math.min(400, flowerItems.length))];
      b.target.set(f.x, f.y + f.h + 0.25 + Math.random() * 0.7, f.z);
    } else {
      toTarget.normalize();
      b.group.position.addScaledVector(toTarget, b.speed * dt);
      b.group.position.y += Math.sin(b.phase * 0.25) * 0.008;
      b.group.lookAt(b.group.position.clone().add(toTarget));
    }
  }

  // Update soaring Birds
  for (const bd of birds) {
    bd.group.visible = !isNight;
    if (isNight) continue;
    bd.ang += bd.speed * dt;
    const nx = Math.cos(bd.ang) * bd.r;
    const nz = Math.sin(bd.ang) * bd.r;
    bd.group.lookAt(nx, bd.y, nz);
    bd.group.position.set(nx, bd.y + Math.sin(elapsed + bd.phase) * 0.6, nz);
    const flap = Math.sin(elapsed * 6.5 + bd.phase) * 0.42;
    bd.lw.rotation.z = flap;
    bd.rw.rotation.z = -flap;
  }

  const moveSpeed = 4.8 * dt;
  const forward = new THREE.Vector3(-Math.sin(targetYaw), 0, -Math.cos(targetYaw));
  const right = new THREE.Vector3(Math.cos(targetYaw), 0, -Math.sin(targetYaw));

  let moved = false;
  if (keys.has('KeyW') || keys.has('ArrowUp')) {
    targetCamPos.addScaledVector(forward, moveSpeed);
    moved = true;
  }
  if (keys.has('KeyS') || keys.has('ArrowDown')) {
    targetCamPos.addScaledVector(forward, -moveSpeed);
    moved = true;
  }
  if (keys.has('KeyA') || keys.has('ArrowLeft')) {
    targetCamPos.addScaledVector(right, -moveSpeed);
    moved = true;
  }
  if (keys.has('KeyD') || keys.has('ArrowRight')) {
    targetCamPos.addScaledVector(right, moveSpeed);
    moved = true;
  }

  if (moved && focusedFlower) exitFocus();

  const radial = Math.hypot(targetCamPos.x, targetCamPos.z);
  if (radial > WORLD_RADIUS * 0.68) {
    targetCamPos.x *= (WORLD_RADIUS * 0.68) / radial;
    targetCamPos.z *= (WORLD_RADIUS * 0.68) / radial;
  }

  if (!focusedFlower) {
    targetCamPos.y = Math.max(0.4, getTerrainHeight(targetCamPos.x, targetCamPos.z)) + EYE_HEIGHT;
  }

  if (!isDragging) {
    targetYaw += yawVel;
    targetPitch = THREE.MathUtils.clamp(targetPitch + pitchVel, -0.95, 1.45);
    yawVel *= 0.90;
    pitchVel *= 0.90;
    if (autoPan360 && !focusedFlower) {
      targetYaw -= dt * 0.16;
    }
  }

  const smooth = 1 - Math.exp(-7.5 * dt);
  camPos.lerp(targetCamPos, smooth);

  const TWO_PI = Math.PI * 2;
  const dYaw = ((((targetYaw - yaw + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  yaw += dYaw * smooth;
  pitch = THREE.MathUtils.lerp(pitch, targetPitch, smooth);

  camera.position.copy(camPos);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;

  skyMesh.position.copy(camPos);
  stars.position.copy(camPos);

  focusStrength = THREE.MathUtils.lerp(focusStrength, focusedFlower ? 1.0 : 0.0, 1 - Math.exp(-4.0 * dt));
  flowerUniforms.uFocusActive.value = focusStrength;

  composer.render();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

animate();
