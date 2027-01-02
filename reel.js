import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ==================== LIVE 3D GARDEN STAGE (TOP 60%) ====================
const stage = document.getElementById('gardenStage');
const wrap = document.getElementById('reel-canvas-wrap');
const clockEl = document.getElementById('reelClock');

const SPECIES = [
  { col: 0, row: 0, h: 1.05, w: 0.92 }, // Crimson Rose
  { col: 1, row: 0, h: 1.00, w: 0.95 }, // Blush Peony
  { col: 2, row: 0, h: 1.65, w: 1.15 }, // Golden Sunflower
  { col: 3, row: 0, h: 1.18, w: 0.98 }, // Stargazer Lily
  { col: 0, row: 1, h: 0.92, w: 0.72 }, // Coral Tulip
  { col: 1, row: 1, h: 1.08, w: 0.88 }, // Lavender
  { col: 2, row: 1, h: 0.85, w: 0.80 }, // Daisy
  { col: 3, row: 1, h: 1.12, w: 0.88 }, // Blue Orchid
  { col: 0, row: 2, h: 1.24, w: 1.02 }, // Hibiscus
  { col: 2, row: 2, h: 0.88, w: 0.82 }, // Marigold
  { col: 3, row: 2, h: 0.96, w: 0.84 }, // Poppy
  { col: 1, row: 3, h: 1.28, w: 0.88 }, // Lupine
  { col: 3, row: 3, h: 1.08, w: 0.94 }, // Cosmos
  { col: 2, row: 3, h: 0.78, w: 0.96 }, // Fern
];

const WORLD_RADIUS = 46;
const FLOWER_COUNT = 12000;

function getTerrainHeight(x, z) {
  const h1 = Math.sin(x * 0.05) * Math.cos(z * 0.05) * 1.1;
  const h2 = Math.sin(x * 0.11 + 1.3) * Math.sin(z * 0.09 + 0.7) * 0.35;
  const dist = Math.hypot(x, z);
  const bowl = THREE.MathUtils.smoothstep(dist, 20, WORLD_RADIUS) * 3.5;
  return (h1 + h2) * THREE.MathUtils.smoothstep(dist, 1.5, 10) + bowl;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, stage.clientWidth / stage.clientHeight, 0.08, 320);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(stage.clientWidth, stage.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
wrap.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(stage.clientWidth, stage.clientHeight), 0.25, 0.55, 0.82));
composer.addPass(new OutputPass());

// Sky dome
const skyUniforms = {
  uTime: { value: 0 },
  uTopColor: { value: new THREE.Color('#1a1b3a') },
  uMidColor: { value: new THREE.Color('#9e426c') },
  uHorizonColor: { value: new THREE.Color('#f79b5c') },
  uSunDir: { value: new THREE.Vector3(0.35, 0.12, -0.92).normalize() },
  uSunColor: { value: new THREE.Color('#ffd084') },
  uNightMix: { value: 0.0 },
};

const skyMesh = new THREE.Mesh(
  new THREE.SphereGeometry(220, 40, 28),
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

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        vec3 sDir = normalize(uSunDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float sunAmt = max(dot(dir, sDir), 0.0);

        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.20, 0.85, h));
        col += uSunColor * pow(sunAmt, 4.0) * smoothstep(0.65, 0.0, h) * mix(0.38, 0.14, uNightMix);
        col += uSunColor * pow(sunAmt, 16.0) * mix(0.45, 0.24, uNightMix);
        col += uSunColor * smoothstep(0.9991, 0.9996, dot(dir, sDir)) * 1.8;

        if (dir.y > 0.03) {
          vec2 cuv = dir.xz / (dir.y + 0.18) * 0.82 + vec2(uTime * 0.01, uTime * 0.004);
          float c = fbm(cuv);
          float mask = smoothstep(0.48, 0.82, c) * smoothstep(0.03, 0.22, dir.y);
          vec3 cCol = mix(uMidColor * 0.9, uSunColor * 1.15, smoothstep(0.45, 0.78, c));
          cCol = mix(cCol, vec3(0.18, 0.24, 0.38), uNightMix);
          col = mix(col, cCol, mask * mix(0.55, 0.22, uNightMix));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyMesh);

// Stars
const starCount = 700;
const sPos = new Float32Array(starCount * 3);
const sPhase = new Float32Array(starCount);
for (let i = 0; i < starCount; i++) {
  const t = Math.random() * Math.PI * 2;
  const p = Math.acos(0.1 + Math.random() * 0.9);
  sPos[i * 3] = 200 * Math.sin(p) * Math.cos(t);
  sPos[i * 3 + 1] = 200 * Math.cos(p);
  sPos[i * 3 + 2] = 200 * Math.sin(p) * Math.sin(t);
  sPhase[i] = Math.random() * Math.PI * 2;
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
const starMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uTime: { value: 0 }, uAlpha: { value: 0.3 } },
  vertexShader: `
    attribute float aPhase;
    varying float vPhase;
    void main() {
      vPhase = aPhase;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = 2.4 * (180.0 / -mv.z);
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
      float tw = 0.55 + 0.45 * sin(uTime * 2.2 + vPhase);
      gl_FragColor = vec4(0.96, 0.98, 1.0, smoothstep(0.5, 0.05, d) * tw * uAlpha);
    }
  `,
});
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// Textures & Terrain
const loader = new THREE.TextureLoader();
const dayAtlas = loader.load('assets/flowers_atlas.png');
dayAtlas.colorSpace = THREE.SRGBColorSpace;
const nightAtlas = loader.load('assets/flowers_night_atlas.png');
nightAtlas.colorSpace = THREE.SRGBColorSpace;

const terrainGeo = new THREE.PlaneGeometry(WORLD_RADIUS * 2.6, WORLD_RADIUS * 2.6, 96, 96);
terrainGeo.rotateX(-Math.PI / 2);
const tPos = terrainGeo.attributes.position;
for (let i = 0; i < tPos.count; i++) {
  tPos.setY(i, getTerrainHeight(tPos.getX(i), tPos.getZ(i)));
}
terrainGeo.computeVertexNormals();

const terrain = new THREE.Mesh(
  terrainGeo,
  new THREE.ShaderMaterial({
    uniforms: { uFogColor: skyUniforms.uHorizonColor, uNightMix: skyUniforms.uNightMix },
    vertexShader: `
      varying float vDist;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uFogColor;
      uniform float uNightMix;
      varying float vDist;
      void main() {
        vec3 col = mix(vec3(0.06, 0.14, 0.05), vec3(0.02, 0.04, 0.06), uNightMix);
        float fog = smoothstep(14.0, 50.0, vDist);
        gl_FragColor = vec4(mix(col, uFogColor, fog), 1.0);
      }
    `,
  })
);
scene.add(terrain);

// 12,000+ Dense Real Photo Flowers
const fPlane = new THREE.PlaneGeometry(1, 1, 1, 5);
fPlane.translate(0, 0.5, 0);
const fGeo = new THREE.InstancedBufferGeometry();
fGeo.index = fPlane.index;
fGeo.attributes.position = fPlane.attributes.position;
fGeo.attributes.uv = fPlane.attributes.uv;
fGeo.instanceCount = FLOWER_COUNT;

const fOffsets = new Float32Array(FLOWER_COUNT * 3);
const fScales = new Float32Array(FLOWER_COUNT * 2);
const fCells = new Float32Array(FLOWER_COUNT * 2);
const fPhases = new Float32Array(FLOWER_COUNT);

for (let i = 0; i < FLOWER_COUNT; i++) {
  const ang = Math.random() * Math.PI * 2;
  const r = 1.2 + Math.pow(Math.random(), 0.55) * (WORLD_RADIUS - 1.5);
  const x = Math.cos(ang) * r;
  const z = Math.sin(ang) * r;
  const y = getTerrainHeight(x, z) - 0.03;

  const sp = SPECIES[Math.floor(Math.random() * SPECIES.length)];
  const j = 0.78 + Math.random() * 0.42;
  fOffsets[i * 3] = x;
  fOffsets[i * 3 + 1] = y;
  fOffsets[i * 3 + 2] = z;
  fScales[i * 2] = sp.w * j;
  fScales[i * 2 + 1] = sp.h * j;
  fCells[i * 2] = sp.col;
  fCells[i * 2 + 1] = sp.row;
  fPhases[i] = Math.random() * Math.PI * 2;
}

fGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(fOffsets, 3));
fGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(fScales, 2));
fGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(fCells, 2));
fGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(fPhases, 1));

const flowerUniforms = {
  uTime: { value: 0 },
  uDayAtlas: { value: dayAtlas },
  uNightAtlas: { value: nightAtlas },
  uNightMix: skyUniforms.uNightMix,
  uSunsetMix: { value: 0.8 },
  uFogColor: skyUniforms.uHorizonColor,
  uSunColor: skyUniforms.uSunColor,
};

const flowerMesh = new THREE.Mesh(
  fGeo,
  new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: flowerUniforms,
    vertexShader: `
      attribute vec3 aOffset;
      attribute vec2 aScale;
      attribute vec2 aCell;
      attribute float aPhase;
      uniform float uTime;
      varying vec2 vUv;
      varying float vDist;
      varying float vH;
      void main() {
        vH = uv.y;
        float pad = 0.005;
        vUv = vec2(
          (aCell.x + mix(pad, 1.0 - pad, uv.x)) * 0.25,
          (3.0 - aCell.y + mix(pad, 1.0 - pad, uv.y)) * 0.25
        );
        vec3 toCam = normalize(vec3(cameraPosition.x - aOffset.x, 0.0, cameraPosition.z - aOffset.z));
        vec3 right = cross(vec3(0.0, 1.0, 0.0), toCam);
        vec3 lp = right * (position.x * aScale.x) + vec3(0.0, position.y * aScale.y, 0.0);
        float sway = sin(uTime * 1.3 + aOffset.x * 0.2 + aOffset.z * 0.17 + aPhase) * 0.07;
        lp += right * (pow(uv.y, 1.5) * aScale.y * sway);
        vec4 mv = modelViewMatrix * vec4(aOffset + lp, 1.0);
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
      varying vec2 vUv;
      varying float vDist;
      varying float vH;
      void main() {
        vec4 day = texture2D(uDayAtlas, vUv);
        vec4 night = texture2D(uNightAtlas, vUv);
        float alpha = day.a * smoothstep(0.0, 0.08, vH);
        if (alpha < 0.26) discard;
        float ao = mix(0.55, 1.0, smoothstep(0.0, 0.35, vH));
        vec3 litDay = day.rgb * ao * mix(vec3(1.0), vec3(1.12, 0.86, 0.72), uSunsetMix);
        litDay += uSunColor * pow(vH, 2.0) * 0.12;
        vec3 moonLit = day.rgb * ao * vec3(0.22, 0.30, 0.48) + night.rgb * ao * 0.58;
        vec3 col = mix(litDay, moonLit, uNightMix);
        col = mix(col, uFogColor, smoothstep(14.0, 50.0, vDist));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  })
);
flowerMesh.frustumCulled = false;
scene.add(flowerMesh);

// ==================== SKY MOOD CYCLE ====================
let mood = 'auto';
let cycle = 0.35;

const PRESETS = {
  sunset: {
    top: new THREE.Color('#1a1b3a'),
    mid: new THREE.Color('#9e426c'),
    horizon: new THREE.Color('#f79b5c'),
    sunColor: new THREE.Color('#ffd084'),
    sunY: 0.09,
    nightMix: 0.08,
    sunsetMix: 1.0,
    stars: 0.35,
    clock: '19:11 ☀',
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
    clock: '22:40 ☾',
  },
};

function updateSky(dt) {
  let target;
  if (mood === 'auto') {
    cycle = (cycle + dt * 0.045) % 1.0;
    const t = 0.5 - 0.5 * Math.cos(cycle * Math.PI * 2);
    target = {
      top: PRESETS.sunset.top.clone().lerp(PRESETS.night.top, t),
      mid: PRESETS.sunset.mid.clone().lerp(PRESETS.night.mid, t),
      horizon: PRESETS.sunset.horizon.clone().lerp(PRESETS.night.horizon, t),
      sunColor: PRESETS.sunset.sunColor.clone().lerp(PRESETS.night.sunColor, t),
      sunY: THREE.MathUtils.lerp(PRESETS.sunset.sunY, PRESETS.night.sunY, t),
      nightMix: THREE.MathUtils.lerp(PRESETS.sunset.nightMix, PRESETS.night.nightMix, t),
      sunsetMix: THREE.MathUtils.lerp(PRESETS.sunset.sunsetMix, PRESETS.night.sunsetMix, t),
      stars: THREE.MathUtils.lerp(PRESETS.sunset.stars, PRESETS.night.stars, t),
    };
    clockEl.textContent = t > 0.55 ? '22:40 ☾' : '19:11 ☀';
  } else {
    target = PRESETS[mood];
    clockEl.textContent = target.clock;
  }

  const s = Math.min(1, dt * 2.5);
  skyUniforms.uTopColor.value.lerp(target.top, s);
  skyUniforms.uMidColor.value.lerp(target.mid, s);
  skyUniforms.uHorizonColor.value.lerp(target.horizon, s);
  skyUniforms.uSunColor.value.lerp(target.sunColor, s);
  skyUniforms.uSunDir.value.y = THREE.MathUtils.lerp(skyUniforms.uSunDir.value.y, target.sunY, s);
  skyUniforms.uSunDir.value.normalize();
  skyUniforms.uNightMix.value = THREE.MathUtils.lerp(skyUniforms.uNightMix.value, target.nightMix, s);
  flowerUniforms.uSunsetMix.value = THREE.MathUtils.lerp(flowerUniforms.uSunsetMix.value, target.sunsetMix, s);
  starMat.uniforms.uAlpha.value = THREE.MathUtils.lerp(starMat.uniforms.uAlpha.value, target.stars, s);
}

// ==================== TYPING CODE ENGINE (BOTTOM 40%) ====================
const CODE_SNIPPET = [
  '// 12,000 real flowers, each with a glowing night twin',
  'vec4 day   = texture2D(atlas, uvDay);',
  'vec4 night = texture2D(atlas, uvNight);',
  '',
  'float breeze = sin(uTime * 1.3 + pos.x * 0.2) * 0.07;',
  'vec3 worldPos = flowerAnchor + right * (bend * breeze);',
  '',
  '// Blend golden sunset into moonlit bloom',
  'vec3 sunsetGlow = day.rgb * vec3(1.12, 0.86, 0.72);',
  'vec3 moonBloom  = night.rgb * 0.58 + skyRim;',
  'vec3 finalColor = mix(sunsetGlow, moonBloom, uNightMix);',
  '',
  'gl_FragColor = vec4(finalColor, day.a);',
];

const codeLinesEl = document.getElementById('codeLines');
const editorBodyEl = document.getElementById('editorBody');
const cursorPosEl = document.getElementById('cursorPos');

let lineIdx = 0;
let charIdx = 0;
let typingSpeed = 1; // 1 or 1.5
let charAccum = 0;

function highlightGLSL(text) {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  if (escaped.trimStart().startsWith('//')) {
    return `<span class="tok-com">${escaped}</span>`;
  }

  return escaped
    .replace(/\b(vec2|vec3|vec4|float|void|uniform|varying)\b/g, '<span class="tok-type">$1</span>')
    .replace(/\b(texture2D|sin|mix|vec3|vec4)\b/g, '<span class="tok-fn">$1</span>')
    .replace(/\b(\d+\.\d+|\d+)\b/g, '<span class="tok-num">$1</span>');
}

function resetTyping() {
  lineIdx = 0;
  charIdx = 0;
  charAccum = 0;
  codeLinesEl.innerHTML = '';
}

function renderTyping(dt) {
  if (lineIdx >= CODE_SNIPPET.length) return;

  // ~26 chars/sec natural coding rhythm
  charAccum += dt * 26 * typingSpeed;
  while (charAccum >= 1 && lineIdx < CODE_SNIPPET.length) {
    charAccum -= 1;
    const currentLine = CODE_SNIPPET[lineIdx];
    if (charIdx < currentLine.length) {
      charIdx++;
    } else {
      lineIdx++;
      charIdx = 0;
    }
  }

  let html = '';
  const visibleCount = Math.min(lineIdx + 1, CODE_SNIPPET.length);
  for (let i = 0; i < visibleCount; i++) {
    const raw = i < lineIdx ? CODE_SNIPPET[i] : CODE_SNIPPET[i].slice(0, charIdx);
    const isActive = i === lineIdx || (lineIdx === CODE_SNIPPET.length && i === CODE_SNIPPET.length - 1);
    const cursorHtml = isActive ? '<span class="cursor"></span>' : '';
    html += `<div class="code-line"><span class="ln">${i + 1}</span><span class="code-text">${highlightGLSL(raw)}${cursorHtml}</span></div>`;
  }
  codeLinesEl.innerHTML = html;
  editorBodyEl.scrollTop = editorBodyEl.scrollHeight;

  const ln = Math.min(lineIdx + 1, CODE_SNIPPET.length);
  const col = (lineIdx < CODE_SNIPPET.length ? charIdx : CODE_SNIPPET[CODE_SNIPPET.length - 1].length) + 1;
  cursorPosEl.textContent = `Ln ${ln}, Col ${col}`;
}

// ==================== STUDIO CONTROLS ====================
document.getElementById('replayBtn').addEventListener('click', resetTyping);

document.querySelectorAll('.s-btn[data-mood]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.s-btn[data-mood]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    mood = btn.dataset.mood;
  });
});

document.getElementById('speedBtn').addEventListener('click', (e) => {
  typingSpeed = typingSpeed === 1 ? 1.5 : 1;
  e.currentTarget.textContent = `Speed: ${typingSpeed}x`;
});

function toggleCleanMode() {
  document.body.classList.toggle('clean-mode');
  onResize();
}

document.getElementById('cleanBtn').addEventListener('click', toggleCleanMode);
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'f') toggleCleanMode();
});

// ==================== ANIMATION LOOP ====================
const clock = new THREE.Clock();
let camYaw = 0;

function onResize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
}
window.addEventListener('resize', onResize);

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  skyUniforms.uTime.value = elapsed;
  flowerUniforms.uTime.value = elapsed;
  starMat.uniforms.uTime.value = elapsed;

  updateSky(dt);
  renderTyping(dt);

  // Dreamy slow 360° camera drift through the flower valley
  camYaw += dt * 0.085;
  const cx = Math.sin(camYaw * 0.5) * 4.5;
  const cz = Math.cos(camYaw * 0.5) * 4.5;
  const cy = getTerrainHeight(cx, cz) + 1.15;

  camera.position.set(cx, cy, cz);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = -camYaw;
  camera.rotation.x = 0.03;

  skyMesh.position.copy(camera.position);
  stars.position.copy(camera.position);

  composer.render();
}

animate();
