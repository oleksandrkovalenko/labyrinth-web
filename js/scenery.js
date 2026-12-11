// The look of the maze: textures, sky, fog, torches and lighting moods.
// The shaders work directly with screen (sRGB) colours, as the desktop game does.
import * as THREE from 'three';
import { CELL_SIZE, PILLAR, PILLAR_RADIUS } from './maze.js';

export const WALL_HEIGHT = 3;
const WALL_TEXTURES = { 1: 'stone_wall', 3: 'blue_wall', 7: 'red_wall' };

export const START_MOOD = 'Sunset';

// ambient: light everywhere   sun: light from one side (sun or moon)
// fog: colour and thickness   torches: strength of the wall torches
// lantern: light around the player
export const MOODS = {
  Day: {
    ambient: [0.68, 0.70, 0.76], sun: [0.50, 0.46, 0.38], sunDirection: [-0.5, 0.75, -0.35],
    fog: [0.70, 0.82, 0.93], fogDensity: 0.012, torches: 0.15, lantern: 0.0,
    zenith: [0.22, 0.46, 0.85], horizon: [0.70, 0.82, 0.93],
    disc: [1.0, 0.96, 0.75], stars: 0.0, clouds: 0.8,
  },
  Sunset: {
    ambient: [0.50, 0.38, 0.44], sun: [0.75, 0.40, 0.18], sunDirection: [-0.8, 0.30, 0.45],
    fog: [0.80, 0.46, 0.36], fogDensity: 0.022, torches: 0.80, lantern: 0.0,
    zenith: [0.16, 0.14, 0.38], horizon: [0.98, 0.52, 0.28],
    disc: [1.0, 0.70, 0.35], stars: 0.15, clouds: 0.7,
  },
  Night: {
    ambient: [0.13, 0.16, 0.28], sun: [0.10, 0.14, 0.24], sunDirection: [0.4, 0.65, 0.6],
    fog: [0.03, 0.05, 0.11], fogDensity: 0.032, torches: 1.50, lantern: 0.35,
    zenith: [0.01, 0.01, 0.05], horizon: [0.05, 0.08, 0.17],
    disc: [0.85, 0.90, 1.0], stars: 1.0, clouds: 0.15,
  },
  Mist: {
    ambient: [0.68, 0.70, 0.72], sun: [0.12, 0.12, 0.12], sunDirection: [-0.3, 0.9, -0.2],
    fog: [0.66, 0.70, 0.72], fogDensity: 0.11, torches: 0.60, lantern: 0.0,
    zenith: [0.55, 0.60, 0.64], horizon: [0.66, 0.70, 0.72],
    disc: [0, 0, 0], stars: 0.0, clouds: 0.3,
  },
  Darkness: {
    ambient: [0.035, 0.035, 0.05], sun: [0, 0, 0], sunDirection: [0, 1, 0],
    fog: [0, 0, 0], fogDensity: 0.055, torches: 1.70, lantern: 0.75,
    zenith: [0, 0, 0], horizon: [0, 0, 0], disc: [0, 0, 0], stars: 0.35, clouds: 0.0,
  },
};

const TORCH_COLOURS = [[1.0, 0.55, 0.20], [0.20, 0.85, 0.95], [0.75, 0.35, 1.0], [0.40, 1.0, 0.35]];
const TORCH_SPACING = 5; // cells between torches, at least
const TORCH_REACH = 2.6; // how far the light spreads, in cells
const LIGHTMAP_PIXELS = 8;

// Inputs shared by every material, so one change reaches all of them
export const shared = {
  clock: { value: 0 },
  cameraPlace: { value: new THREE.Vector3() },
  lightmap: { value: null },
  mazeSize: { value: new THREE.Vector2() },
};
for (const [name, value] of Object.entries(MOODS[START_MOOD])) {
  shared[name] = { value: Array.isArray(value) ? new THREE.Vector3(...value) : value };
}

const LIGHT_FUNCTIONS = `
uniform vec3 ambient, sun, sunDirection, fog, cameraPlace;
uniform float fogDensity, torches, lantern, clock;
uniform sampler2D lightmap;
uniform vec2 mazeSize;

vec3 lit(vec3 base, vec3 place, vec3 facing) {
  vec3 light = ambient + sun * max(dot(facing, normalize(sunDirection)), 0.0);

  // Torch light, looked up just in front of the surface
  vec2 spot = (place.xz + facing.xz * 0.4) / mazeSize;
  spot.y = 1.0 - spot.y;  // the picture's top row is the near edge, z = 0
  float flicker = 1.0 + 0.07 * sin(clock * 11.0 + place.x * 0.7)
                      + 0.05 * sin(clock * 17.0 + place.z * 0.9);
  float height = 1.0 - 0.18 * abs(place.y - 2.0);
  light += texture2D(lightmap, spot).rgb * 2.0 * torches * flicker * height;

  float distance = length(place - cameraPlace);
  float near = max(1.0 - distance / 11.0, 0.0);
  light += vec3(1.0, 0.85, 0.65) * lantern * near * near;

  float haze = 1.0 - exp(-max(distance - 1.5, 0.0) * fogDensity);
  return mix(base * light, fog, haze);
}
`;

const LIT_VERTEX = `
uniform vec2 uvScale;
varying vec2 uvs;
varying vec3 place;
varying vec3 facing;
varying vec3 modelNormal;
varying vec3 modelPlace;
varying vec3 paint;

void main() {
  vec4 local = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
  #endif
  vec4 world = modelMatrix * local;
  place = world.xyz;
  vec3 turned = normal;
  #ifdef USE_INSTANCING
    turned = mat3(instanceMatrix) * normal;
  #endif
  facing = normalize(mat3(modelMatrix) * turned);
  modelNormal = normal;
  modelPlace = position;
  uvs = uv * uvScale;
  paint = vec3(1.0);
  #ifdef USE_COLOR
    paint = color.rgb;
  #endif
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

// A material whose surface colour is lit by the maze's lighting
export function litMaterial(body, { uniforms = {}, functions = '', ...options } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uvScale: { value: new THREE.Vector2(1, 1) }, ...uniforms },
    vertexShader: LIT_VERTEX,
    fragmentShader: `
      varying vec2 uvs;
      varying vec3 place, facing, modelNormal, modelPlace, paint;
      ${LIGHT_FUNCTIONS}
      ${functions}
      void main() {
        vec3 direction = normalize(facing);
        ${body}
      }`,
    ...options,
  });
}

// Textured walls, a little darker where they meet the floor
export const surfaceMaterial = (map, uvScale = new THREE.Vector2(1, 1)) => litMaterial(`
  vec3 base = texture2D(map, uvs).rgb;
  if (abs(direction.y) < 0.5) base *= mix(0.6, 1.0, smoothstep(0.0, 0.9, place.y));
  gl_FragColor = vec4(lit(base, place, direction), 1.0);
`, { uniforms: { map: { value: map }, uvScale: { value: uvScale } }, functions: 'uniform sampler2D map;' });

// Flames shine by themselves, and only the fog dims them
const flameMaterial = (colour) => litMaterial(`
  float distance = length(place - cameraPlace);
  float haze = 1.0 - exp(-max(distance - 1.5, 0.0) * fogDensity * 0.5);
  gl_FragColor = vec4(mix(tint, fog, haze), 1.0);
`, { uniforms: { tint: { value: new THREE.Vector3(...colour) } }, functions: 'uniform vec3 tint;' });

const SKY_FRAGMENT = `
uniform vec3 zenith, horizon, disc, sunDirection;
uniform float stars, clouds, clock;
varying vec3 direction;

float random(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(random(i), random(i + vec2(1.0, 0.0)), f.x),
             mix(random(i + vec2(0.0, 1.0)), random(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec3 d = normalize(direction);
  float up = max(d.y, 0.0);
  vec3 sky = mix(horizon, zenith, pow(up, 0.55));

  vec2 grid = vec2(atan(d.z, d.x) * 90.0, d.y * 140.0);
  float chance = random(floor(grid));
  float shape = smoothstep(0.45, 0.1, length(fract(grid) - 0.5));
  float twinkle = 0.75 + 0.25 * sin(clock * 3.0 + chance * 900.0);
  sky += vec3(step(0.975, chance) * shape * twinkle * stars * smoothstep(0.05, 0.3, up));

  float close = max(dot(d, normalize(sunDirection)), 0.0);
  sky += disc * (smoothstep(0.9985, 0.9991, close) + 0.35 * pow(close, 60.0));

  vec2 p = d.xz / (up + 0.18) * 1.6 + vec2(clock * 0.012, 0.0);
  float cloud = 0.55 * noise(p) + 0.3 * noise(p * 2.3) + 0.15 * noise(p * 5.1);
  float cover = smoothstep(0.5, 0.8, cloud) * clouds * smoothstep(0.03, 0.25, up);
  sky = mix(sky, mix(horizon, vec3(1.0), 0.45) * (0.35 + 0.65 * length(horizon) / 1.5), cover);

  gl_FragColor = vec4(sky, 1.0);
}
`;

function chooseTorches(grid, reserved) {
  const open = [];
  grid.forEach((values, row) => values.forEach((value, col) => {
    if (!value) open.push([col, row]);
  }));
  const torches = [];
  while (open.length) {
    const [col, row] = open.splice(Math.floor(Math.random() * open.length), 1)[0];
    if (reserved.has(`${col},${row}`)) continue;
    if (torches.some((t) => Math.abs(col - t.col) + Math.abs(row - t.row) < TORCH_SPACING)) continue;
    const walls = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => grid[row + dr][col + dc]);
    if (!walls.length) continue;
    const quarter = (col >= grid[0].length >> 1) + 2 * (row >= grid.length >> 1);
    const wall = walls[Math.floor(Math.random() * walls.length)];
    const host = grid[row + wall[1]][col + wall[0]]; // a wall or a pillar
    torches.push({ col, row, wall, host, colour: TORCH_COLOURS[quarter] });
  }
  return torches;
}

// How much torch light reaches every spot. Walls cast shadows.
function makeLightmap(grid, torches) {
  const pixels = LIGHTMAP_PIXELS;
  const width = grid[0].length * pixels;
  const height = grid.length * pixels;
  const light = new Float32Array(width * height * 3);
  const reach = TORCH_REACH * pixels;
  const wallAt = (x, y) => grid[Math.floor(y / pixels)][Math.floor(x / pixels)];

  for (const { col, row, wall, colour } of torches) {
    const fromX = (col + 0.5 + wall[0] * 0.3) * pixels;
    const fromY = (row + 0.5 + wall[1] * 0.3) * pixels;
    for (let y = Math.max(0, Math.floor(fromY - reach)); y < Math.min(height, fromY + reach); y++) {
      for (let x = Math.max(0, Math.floor(fromX - reach)); x < Math.min(width, fromX + reach); x++) {
        const dx = x + 0.5 - fromX;
        const dy = y + 0.5 - fromY;
        const distance = Math.hypot(dx, dy);
        if (distance >= reach || wallAt(x, y)) continue;
        const steps = Math.floor(distance / 2) + 1;
        let blocked = false;
        for (let i = 1; i < steps && !blocked; i++) {
          blocked = Boolean(wallAt(fromX + (dx * i) / steps, fromY + (dy * i) / steps));
        }
        if (blocked) continue;
        const strength = (1 - distance / reach) ** 1.5;
        for (let c = 0; c < 3; c++) light[(y * width + x) * 3 + c] += colour[c] * strength;
      }
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) image.data[i * 4 + c] = Math.min(255, light[i * 3 + c] * 127);
    image.data[i * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export async function loadTexture(name) {
  const texture = await new THREE.TextureLoader().loadAsync(`assets/textures/${name}.png`);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// Builds the floor, walls, sky and torches
export async function createScenery(scene, grid, doors = []) {
  const width = grid[0].length * CELL_SIZE;
  const depth = grid.length * CELL_SIZE;
  shared.mazeSize.value.set(width, depth);
  const torches = chooseTorches(grid, new Set(doors.map(({ col, row }) => `${col},${row}`)));
  shared.lightmap.value = makeLightmap(grid, torches);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    surfaceMaterial(await loadTexture('floor'), new THREE.Vector2(grid[0].length, grid.length)));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(width / 2, 0, depth / 2);
  scene.add(floor);

  const box = new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT, CELL_SIZE);
  for (const [number, name] of Object.entries(WALL_TEXTURES)) {
    const cells = [];
    grid.forEach((values, row) => values.forEach((value, col) => {
      if (value === Number(number)) cells.push([col, row]);
    }));
    const walls = new THREE.InstancedMesh(box, surfaceMaterial(await loadTexture(name)), cells.length);
    const matrix = new THREE.Matrix4();
    cells.forEach(([col, row], i) => {
      matrix.setPosition((col + 0.5) * CELL_SIZE, WALL_HEIGHT / 2, (row + 0.5) * CELL_SIZE);
      walls.setMatrixAt(i, matrix);
    });
    walls.frustumCulled = false;
    scene.add(walls);
  }

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(100, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: `varying vec3 direction;
        void main() {
          direction = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    }));
  sky.renderOrder = -1; // behind everything else
  scene.add(sky);

  // Torches: a holder on the wall with a flickering flame
  const holder = new THREE.BoxGeometry(0.1, 0.45, 0.1);
  const wood = flameMaterial([0.2, 0.13, 0.08]);
  const diamond = new THREE.OctahedronGeometry(0.5);
  const flames = torches.map(({ col, row, wall, host, colour }) => {
    const out = host === PILLAR ? CELL_SIZE - PILLAR_RADIUS - 0.08 : CELL_SIZE / 2 - 0.18;
    const torch = new THREE.Group();
    torch.position.set((col + 0.5) * CELL_SIZE + wall[0] * out, 1.9,
      (row + 0.5) * CELL_SIZE + wall[1] * out);
    const stick = new THREE.Mesh(holder, wood);
    stick.position.y = -0.15;
    const outer = new THREE.Mesh(diamond, flameMaterial(colour));
    outer.scale.set(0.24, 0.45, 0.24);
    outer.position.y = 0.28;
    const heart = new THREE.Mesh(diamond, flameMaterial(colour.map((c) => 0.5 + c / 2)));
    heart.scale.set(0.28, 0.2, 0.28);
    heart.position.y = 0.19;
    torch.add(stick, outer, heart);
    scene.add(torch);
    return { outer, heart, phase: Math.random() * 100 };
  });

  const names = Object.keys(MOODS);
  const scenery = {
    mood: START_MOOD,
    torches,
    setMood(name) {
      scenery.mood = name;
      for (const [key, value] of Object.entries(MOODS[name])) {
        if (Array.isArray(value)) shared[key].value.set(...value);
        else shared[key].value = value;
      }
    },
    nextMood() {
      scenery.setMood(names[(names.indexOf(scenery.mood) + 1) % names.length]);
      return scenery.mood;
    },
    update(dt, camera) {
      shared.clock.value += dt;
      shared.cameraPlace.value.copy(camera.position);
      sky.position.copy(camera.position);
      for (const { outer, heart, phase } of flames) {
        const t = shared.clock.value * 13 + phase;
        const stretch = 1 + 0.18 * Math.sin(t) + 0.1 * Math.sin(t * 2.3);
        outer.scale.y = 0.45 * stretch;
        heart.scale.y = 0.2 * stretch;
        outer.rotation.y = heart.rotation.y = t * 0.16;
      }
    },
  };
  return scenery;
}
