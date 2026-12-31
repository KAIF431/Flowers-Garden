import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 16 real DSLR botanical species mapped to our 4x4 texture atlas (col, row)
const SPECIES = [
  { col: 0, row: 0, name: 'Crimson Garden Rose', h: 1.02, w: 0.92, weight: 12 },
  { col: 1, row: 0, name: 'Blush Pink Peony', h: 0.98, w: 0.94, weight: 12 },
  { col: 2, row: 0, name: 'Golden Sunflower', h: 1.48, w: 1.08, weight: 8 },
  { col: 3, row: 0, name: 'Stargazer Lily', h: 1.12, w: 0.96, weight: 10 },

  { col: 0, row: 1, name: 'Coral Flame Tulip', h: 0.88, w: 0.72, weight: 12 },
  { col: 1, row: 1, name: 'English Lavender', h: 1.04, w: 0.84, weight: 12 },
  { col: 2, row: 1, name: 'White Shasta Daisy', h: 0.84, w: 0.78, weight: 12 },
  { col: 3, row: 1, name: 'Blue Vanda Orchid', h: 1.08, w: 0.88, weight: 7 },

  { col: 0, row: 2, name: 'Scarlet Hibiscus', h: 1.18, w: 1.02, weight: 8 },
  { col: 1, row: 2, name: 'Sacred Pink Lotus', h: 0.90, w: 0.90, weight: 6 },
  { col: 2, row: 2, name: 'Saffron Marigold', h: 0.86, w: 0.82, weight: 11 },
  { col: 3, row: 2, name: 'Scarlet Poppy', h: 0.94, w: 0.84, weight: 11 },

  { col: 0, row: 3, name: 'Wild Meadow Grass', h: 0.76, w: 0.92, weight: 14, isFoliage: true },
  { col: 1, row: 3, name: 'Wild Purple Lupine', h: 1.22, w: 0.86, weight: 10 },
  { col: 2, row: 3, name: 'Woodland Fern', h: 0.80, w: 0.98, weight: 12, isFoliage: true },
  { col: 3, row: 3, name: 'Pink Cosmos Blossom', h: 1.05, w: 0.95, weight: 11 },
];

const BLOOM_INDICES = SPECIES.map((s, i) => (!s.isFoliage ? i : -1)).filter((i) => i >= 0);
const FOLIAGE_INDICES = SPECIES.map((s, i) => (s.isFoliage ? i : -1)).filter((i) => i >= 0);

const SPECIES_POOL = [];
SPECIES.forEach((sp, idx) => {
  for (let i = 0; i < sp.weight; i++) SPECIES_POOL.push(idx);
});

// Compact, ultra-dense valley so flowers & grass form a thick overflowing carpet to the horizon
const WORLD_RADIUS = 56;
const FLOWER_COUNT = 8200;
const GRASS_COUNT = 42000;
const EYE_HEIGHT = 1.38;

function getTerrainHeight(x, z) {
  const h1 = Math.sin(x * 0.045) * Math.cos(z * 0.045) * 1.45;
  const h2 = Math.sin(x * 0.11 + 1.3) * Math.sin(z * 0.09 + 0.7) * 0.45;
  const dist = Math.hypot(x, z);
  const centerFlatten = THREE.MathUtils.smoothstep(dist, 1.5, 10);
  // Gentle valley bowl rising softly toward the horizon so the flower sea fills the view
  const bowl = THREE.MathUtils.smoothstep(dist, 24, WORLD_RADIUS) * 4.2;
  return (h1 + h2) * (0.25 + 0.75 * centerFlatten) + bowl;
}

// ==================== SCENE, RENDERER & CINEMATIC BLOOM ====================
const wrap = document.getElementById('canvas-wrap');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.08, 360);
camera.position.set(0, getTerrainHeight(0, 0) + EYE_HEIGHT, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
wrap.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.24,
  0.55,
  0.84
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ==================== SKY DOME WITH CLOUDS & STARS ====================
const skyUniforms = {
  uTime: { value: 0 },
  uTopColor: { value: new THREE.Color('#232046') },
  uMidColor: { value: new THREE.Color('#b64c7d') },
  uHorizonColor: { value: new THREE.Color('#f7ad6e') },
  uSunDir: { value: new THREE.Vector3(0.42, 0.16, -0.89).normalize() },
  uSunColor: { value: new THREE.Color('#ffe2a8') },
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
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.04; a *= 0.5; }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.20, 0.85, h));

        if (dir.y > 0.03) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 0.85 + vec2(uTime * 0.011, uTime * 0.004);
          float c = fbm(cloudUv);
          float mask = smoothstep(0.49, 0.84, c) * smoothstep(0.03, 0.22, dir.y);
          vec3 cloudCol = mix(uHorizonColor * 1.12, vec3(0.98, 0.96, 0.94), 0.45);
          cloudCol = mix(cloudCol, uTopColor * 1.35, uNightMix * 0.85);
          col = mix(col, cloudCol, mask * mix(0.50, 0.15, uNightMix));
        }

        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 10.0) * mix(0.44, 0.18, uNightMix);
        col += uSunColor * pow(sunAmt, 210.0) * 1.25;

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

// ==================== TEXTURES, TERRAIN & DISTANT MOUNTAINS ====================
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

const terrainGeo = new THREE.PlaneGeometry(WORLD_RADIUS * 2.8, WORLD_RADIUS * 2.8, 128, 128);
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
  uFogColor: { value: new THREE.Color('#f7ad6e') },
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
      void main() {
        vUv = uv * 28.0;
        vNormal = normal;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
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
      void main() {
        vec3 tex = texture2D(uMap, vUv).rgb;
        // Rich lush meadow moss base so ground blends seamlessly under dense grass
        vec3 meadowBase = vec3(0.16, 0.34, 0.11);
        vec3 col = mix(meadowBase, tex * vec3(1.15, 1.45, 0.95), 0.55);
        float slope = clamp(dot(vNormal, vec3(0.0, 1.0, 0.0)), 0.55, 1.0);
        col *= slope * mix(vec3(0.95, 0.92, 0.85), vec3(0.20, 0.28, 0.36), uNightMix);
        float fog = smoothstep(18.0, 68.0, vDist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(terrain);

// Distant 360° misty mountain silhouettes
const mtnGeo = new THREE.CylinderGeometry(110, 125, 28, 96, 1, true);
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

// ==================== 42,000+ LUSH LOW MEADOW GRASS BLADES ====================
const bladeBase = new THREE.PlaneGeometry(0.055, 0.42, 1, 3);
bladeBase.translate(0, 0.21, 0);
const bPos = bladeBase.attributes.position;
for (let i = 0; i < bPos.count; i++) {
  const t = bPos.getY(i) / 0.42;
  bPos.setX(i, bPos.getX(i) * (1.0 - Math.pow(t, 1.25) * 0.90));
  bPos.setZ(i, Math.pow(t, 2.0) * 0.09);
}

const grassGeo = new THREE.InstancedBufferGeometry();
grassGeo.index = bladeBase.index;
grassGeo.attributes.position = bladeBase.attributes.position;
grassGeo.attributes.uv = bladeBase.attributes.uv;
grassGeo.instanceCount = GRASS_COUNT;

const gOffsets = new Float32Array(GRASS_COUNT * 3);
const gScales = new Float32Array(GRASS_COUNT);
const gRotations = new Float32Array(GRASS_COUNT);
const gPhases = new Float32Array(GRASS_COUNT);

for (let i = 0; i < GRASS_COUNT; i++) {
  const angle = Math.random() * Math.PI * 2;
  const r = 0.85 + Math.pow(Math.random(), 0.52) * (WORLD_RADIUS * 0.96);
  const x = Math.cos(angle) * r;
  const z = Math.sin(angle) * r;
  gOffsets[i * 3] = x;
  gOffsets[i * 3 + 1] = getTerrainHeight(x, z) - 0.02;
  gOffsets[i * 3 + 2] = z;
  gScales[i] = 0.65 + Math.random() * 0.75; // stays natural & below eye-level
  gRotations[i] = Math.random() * Math.PI * 2;
  gPhases[i] = Math.random() * Math.PI * 2;
}
grassGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(gOffsets, 3));
grassGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(gScales, 1));
grassGeo.setAttribute('aRot', new THREE.InstancedBufferAttribute(gRotations, 1));
grassGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(gPhases, 1));

const grassUniforms = {
  uTime: { value: 0 },
  uFogColor: groundUniforms.uFogColor,
  uSunColor: skyUniforms.uSunColor,
  uNightMix: groundUniforms.uNightMix,
};

const grassMesh = new THREE.Mesh(
  grassGeo,
  new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: grassUniforms,
    vertexShader: `
      attribute vec3 aOffset;
      attribute float aScale;
      attribute float aRot;
      attribute float aPhase;
      uniform float uTime;
      varying float vH;
      varying float vDist;
      varying float vWind;

      void main() {
        vH = uv.y;
        vec3 pos = position * vec3(1.0, aScale, 1.0);
        float c = cos(aRot);
        float s = sin(aRot);
        vec3 rotated = vec3(pos.x * c - pos.z * s, pos.y, pos.x * s + pos.z * c);

        float wind = sin(uTime * 1.85 + aOffset.x * 0.22 + aOffset.z * 0.18 + aPhase * 0.35) * 0.15;
        float gust = cos(uTime * 0.8 - aOffset.x * 0.09) * 0.08;
        vWind = wind + gust;
        rotated.x += pow(uv.y, 1.6) * vWind * aScale;
        rotated.z += pow(uv.y, 1.6) * (vWind * 0.45) * aScale;

        vec4 mv = modelViewMatrix * vec4(rotated + aOffset, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      uniform vec3 uSunColor;
      uniform float uNightMix;
      varying float vH;
      varying float vDist;
      varying float vWind;

      void main() {
        vec3 rootCol = vec3(0.08, 0.20, 0.06);
        vec3 midCol = vec3(0.20, 0.42, 0.14);
        vec3 tipCol = vec3(0.38, 0.56, 0.20);
        vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.55, vH));
        col = mix(col, tipCol, smoothstep(0.55, 1.0, vH));

        col += uSunColor * max(0.0, vWind) * vH * 0.34 * (1.0 - uNightMix);
        col *= mix(vec3(0.95, 0.92, 0.85), vec3(0.22, 0.32, 0.42), uNightMix);

        float fog = smoothstep(18.0, 68.0, vDist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
grassMesh.frustumCulled = false;
scene.add(grassMesh);

// ==================== 8,200+ CLUSTERED REAL PHOTO FLOWERS ("GUCCHA") ====================
const flowerPlane = new THREE.PlaneGeometry(1, 1, 1, 6);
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
const fTints = new Float32Array(FLOWER_COUNT * 3);

const flowerData = [];

// Create 680 rich botanical clusters ("guccha") packed across the 360° valley
const CLUSTER_COUNT = 680;
const clusters = [];
for (let c = 0; c < CLUSTER_COUNT; c++) {
  const ang = Math.random() * Math.PI * 2;
  const r = 1.4 + Math.pow(Math.random(), 0.56) * (WORLD_RADIUS - 2.0);
  clusters.push({
    x: Math.cos(ang) * r,
    z: Math.sin(ang) * r,
    primarySp: BLOOM_INDICES[Math.floor(Math.random() * BLOOM_INDICES.length)],
    secondarySp: BLOOM_INDICES[Math.floor(Math.random() * BLOOM_INDICES.length)],
    spread: 0.45 + Math.random() * 1.15,
  });
}

for (let i = 0; i < FLOWER_COUNT; i++) {
  const cl = clusters[i % CLUSTER_COUNT];
  const localAng = Math.random() * Math.PI * 2;
  const localR = Math.pow(Math.random(), 0.7) * cl.spread;
  const x = cl.x + Math.cos(localAng) * localR;
  const z = cl.z + Math.sin(localAng) * localR;
  const y = getTerrainHeight(x, z) - 0.04;

  // Mix primary bloom, secondary bloom, and lush foliage inside each cluster
  const roll = Math.random();
  let spIdx;
  if (roll < 0.52) spIdx = cl.primarySp;
  else if (roll < 0.76) spIdx = cl.secondarySp;
  else if (roll < 0.88) spIdx = SPECIES_POOL[Math.floor(Math.random() * SPECIES_POOL.length)];
  else spIdx = FOLIAGE_INDICES[Math.floor(Math.random() * FOLIAGE_INDICES.length)];

  const sp = SPECIES[spIdx];
  const sizeJitter = 0.72 + Math.random() * 0.48;
  const w = sp.w * sizeJitter;
  const h = sp.h * sizeJitter;

  fOffsets[i * 3] = x;
  fOffsets[i * 3 + 1] = y;
  fOffsets[i * 3 + 2] = z;
  fScales[i * 2] = w;
  fScales[i * 2 + 1] = h;
  fCells[i * 2] = sp.col;
  fCells[i * 2 + 1] = sp.row;
  fPhases[i] = Math.random() * Math.PI * 2;
  fTints[i * 3] = 0.88 + Math.random() * 0.22;
  fTints[i * 3 + 1] = 0.88 + Math.random() * 0.22;
  fTints[i * 3 + 2] = 0.88 + Math.random() * 0.22;

  flowerData.push({ index: i, x, y, z, w, h, name: sp.name, isFoliage: !!sp.isFoliage });
}

flowerGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(fOffsets, 3));
flowerGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(fScales, 2));
flowerGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(fCells, 2));
flowerGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(fPhases, 1));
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
      vec2 cellUv = vec2(
        (aCell.x + mix(pad, 1.0 - pad, uv.x)) * 0.25,
        (3.0 - aCell.y + mix(pad, 1.0 - pad, uv.y)) * 0.25
      );
      vUv = cellUv;

      vec3 toCam = normalize(vec3(cameraPosition.x - aOffset.x, 0.0, cameraPosition.z - aOffset.z));
      vec3 right = cross(vec3(0.0, 1.0, 0.0), toCam);

      vec3 localPos = right * (position.x * aScale.x) + vec3(0.0, position.y * aScale.y, 0.0);

      float sway = sin(uTime * 1.45 + aOffset.x * 0.22 + aOffset.z * 0.18 + aPhase) * 0.12;
      float gust = cos(uTime * 0.68 - aOffset.x * 0.09) * 0.06;
      float bend = pow(uv.y, 1.55) * aScale.y * (sway + gust);
      localPos += right * bend + toCam * (bend * 0.22);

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
      if (alpha < 0.28) discard;

      float ao = mix(0.55, 1.0, smoothstep(0.0, 0.36, vHeightUv));
      vec3 litDay = dayCol.rgb * vTint * ao;
      litDay *= mix(vec3(0.98, 0.99, 1.01), vec3(1.06, 0.90, 0.80), uSunsetMix);
      litDay += uSunColor * pow(vHeightUv, 2.2) * 0.08;

      vec3 col = mix(litDay, nightCol.rgb * vTint * ao, uNightMix);

      float dofFade = 0.0;
      if (uFocusActive > 0.01) {
        float distToFocus = length(vWorldPos.xz - uFocusTarget.xz);
        dofFade = smoothstep(0.55, 3.8, distToFocus) * uFocusActive * 0.62;
        vec3 bokehCol = mix(col, uFogColor * 0.78 + col * 0.32, 0.50);
        col = mix(col, bokehCol, dofFade);
      }

      float fog = smoothstep(18.0, 68.0, vDist);
      col = mix(col, uFogColor, fog);

      gl_FragColor = vec4(col, alpha * (1.0 - dofFade * 0.30));
    }
  `,
});

const flowerMesh = new THREE.Mesh(flowerGeo, flowerMat);
flowerMesh.frustumCulled = false;
scene.add(flowerMesh);

// ==================== FLOATING PETALS & NIGHT FIREFLIES ====================
const particleCount = 340;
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
let pitch = 0.01;
let targetYaw = 0;
let targetPitch = 0.01;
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

  for (const f of flowerData) {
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
let cycleTime = 0.28;

const MOOD_PRESETS = {
  morning: {
    top: new THREE.Color('#3a7bd5'),
    mid: new THREE.Color('#8ec5fc'),
    horizon: new THREE.Color('#f7e8c8'),
    sunColor: new THREE.Color('#fff7d6'),
    sunY: 0.42,
    nightMix: 0.0,
    sunsetMix: 0.15,
    stars: 0.0,
    clock: '07:30 · Morning Dew',
  },
  sunset: {
    top: new THREE.Color('#232046'),
    mid: new THREE.Color('#b64c7d'),
    horizon: new THREE.Color('#f7ad6e'),
    sunColor: new THREE.Color('#ffe09e'),
    sunY: 0.12,
    nightMix: 0.06,
    sunsetMix: 1.0,
    stars: 0.25,
    clock: '19:11 · Golden Dusk',
  },
  night: {
    top: new THREE.Color('#050814'),
    mid: new THREE.Color('#0e1a36'),
    horizon: new THREE.Color('#1c2d4a'),
    sunColor: new THREE.Color('#dce8ff'),
    sunY: 0.36,
    nightMix: 1.0,
    sunsetMix: 0.0,
    stars: 0.92,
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
    cycleTime = (cycleTime + dt * 0.022) % 1.0;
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
  grassUniforms.uTime.value = elapsed;
  particleMat.uniforms.uTime.value = elapsed;
  starMat.uniforms.uTime.value = elapsed;

  updateSkyMood(dt);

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
  if (radial > WORLD_RADIUS * 0.65) {
    targetCamPos.x *= (WORLD_RADIUS * 0.65) / radial;
    targetCamPos.z *= (WORLD_RADIUS * 0.65) / radial;
  }

  if (!focusedFlower) {
    targetCamPos.y = getTerrainHeight(targetCamPos.x, targetCamPos.z) + EYE_HEIGHT;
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
