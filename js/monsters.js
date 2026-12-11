// The six monsters: their models, personalities, blinking and behaviour.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { litMaterial } from './scenery.js';
import { Wanderer, inSight } from './maze.js';

const MONSTER_HEIGHT = 2.4;
const MONSTER_WIDTH = 2.5;
const WATCH_RANGE = 15;
const STOP_RANGE = 5; // a monster this close stops to look at you...
const STOP_PATIENCE = 4; // ...for this many seconds, then goes on its way
const BLINK_PAUSE = [1.5, 5.0];
const DOUBLE_BLINK = 0.2;
const HOP_TIME = 0.8;
const HOP_HEIGHT = 0.4;
const MAX_EYES = 6;

// speed, breathe, bounce, float, sway, wiggle: the idle movement
// turn: how quickly it turns   jerky: separate steps per second (0 is smooth)
// walk: walking speed (the player walks at 6)
// lid: eyelid colour   pointed: almond shaped eyes   blinkTime: seconds
// eyes: [x, y, half width, half height, tilt in degrees, depth] on the model
// glints: [left, right, bottom, top] where reflection dots are hidden
const DEFAULT = {
  speed: 0.5, breathe: 0.03, bounce: 0, float: true, sway: 2, wiggle: 0,
  turn: 3, jerky: 0, walk: 1.2,
};

export const MONSTERS = {
  owl_monster: {
    speed: 0.9, breathe: 0.04, bounce: 0.16, float: false, sway: 3, turn: 5, walk: 1.7,
    lid: [238, 228, 208], pointed: true, blinkTime: 0.22, glints: [0.055, 0.19, 1.355, 1.47],
    eyes: [[0.0, 1.41, 0.318, 0.158, 0, -0.329]],
  },
  donkey_monster: {
    speed: 0.6, sway: 6, wiggle: 8, walk: 1.4,
    lid: [196, 193, 188], pointed: false, blinkTime: 0.18,
    eyes: [[-0.18, 1.713, 0.072, 0.083, 0, 0.021], [-0.015, 1.732, 0.065, 0.072, 0, 0.024]],
  },
  octopus_monster: {
    speed: 0.35, breathe: 0.07, bounce: 0.2, sway: 4, wiggle: 12, turn: 1.5, walk: 0.9,
    lid: [140, 40, 112], pointed: true, blinkTime: 0.2,
    eyes: [[-0.176, 1.43, 0.11, 0.052, -24, -0.085], [0.15, 1.43, 0.11, 0.052, 24, -0.089]],
  },
  alien_plant_monster: {
    speed: 0.25, breathe: 0.05, sway: 9, turn: 0.8, walk: 0.6,
    lid: [196, 193, 188], pointed: false, blinkTime: 0.25,
    eyes: [
      [0.214, 2.196, 0.066, 0.066, 0, 0.011], [-0.26, 1.974, 0.068, 0.068, 0, 0.016],
      [0.536, 2.006, 0.066, 0.066, 0, 0.02], [-0.406, 1.386, 0.074, 0.074, 0, 0.01],
      [0.526, 1.53, 0.06, 0.06, 0, 0.029], [0.432, 1.294, 0.058, 0.058, 0, 0.033],
    ],
  },
  pineapple_monster: {
    speed: 1.1, breathe: 0.08, bounce: 0.22, float: false, turn: 2, walk: 1.9,
    lid: [236, 146, 22], pointed: false, blinkTime: 0.45,
    eyes: [[0.038, 1.445, 0.185, 0.17, 0, -0.132], [-0.05, 1.055, 0.19, 0.125, 0, -0.241]],
  },
  robot_rabbit_monster: {
    speed: 0.5, breathe: 0.015, sway: 5, wiggle: 15, turn: 6, jerky: 5, walk: 1.3,
    lid: [126, 124, 120], pointed: false, blinkTime: 0.12,
    eyes: [[-0.101, 1.632, 0.042, 0.042, 0, -0.276], [0.129, 1.633, 0.042, 0.042, 0, -0.276]],
  },
};

// Eyelids are painted over the eyes. In these model files the front is +z.
const EYELIDS = `
uniform float blink, pointed;
uniform vec3 lidColour;
uniform vec4 glints;
uniform vec4 eyes[${MAX_EYES}];      // x, y, half width, half height
uniform vec2 eyesMore[${MAX_EYES}];  // tilt in radians, depth
uniform mat4 modelMatrix;
`;

const MODEL_BODY = `
  if (modelPlace.z > 0.3 && modelPlace.x > glints.x && modelPlace.x < glints.y
      && modelPlace.y > glints.z && modelPlace.y < glints.w
      && paint.g > 0.75 && paint.b > 0.4) discard;  // painted-on reflections

  vec3 base = pow(paint, vec3(1.0 / 2.2));  // model colours are linear
  for (int i = 0; i < ${MAX_EYES}; i++) {
    vec4 eye = eyes[i];
    vec2 more = eyesMore[i];
    if (blink <= 0.0 || eye.z <= 0.0) continue;
    if (modelPlace.z < -more.y || modelNormal.z < -0.1) continue;
    vec2 from = modelPlace.xy - eye.xy;
    float c = cos(more.x), s = sin(more.x);
    vec2 p = vec2(c * from.x + s * from.y, -s * from.x + c * from.y) / eye.zw;
    if (abs(p.x) >= 1.0) continue;
    float tall = mix(sqrt(1.0 - p.x * p.x), 1.0 - p.x * p.x, pointed);
    if (abs(p.y) > tall) continue;
    float v = p.y / max(tall, 0.001);
    float upper = 1.0 - 1.4 * blink;
    float lower = -1.0 + 0.62 * blink;
    if (v < upper && v > lower) continue;
    // A closed lid is lit smoothly, hiding the bumps of the eye under it
    direction = normalize(mat3(modelMatrix) * vec3(p.x * 0.4, p.y * 0.5, 1.0));
    bool lash = min(abs(v - upper), abs(v - lower)) < 0.16 && blink > 0.05;
    base = lash ? vec3(0.12, 0.09, 0.09) : lidColour * (0.92 + 0.08 * v);
  }
  gl_FragColor = vec4(lit(base, place, direction), 1.0);
`;

function modelMaterial(info) {
  const eyes = [];
  const eyesMore = [];
  for (let i = 0; i < MAX_EYES; i++) {
    const [x = 0, y = 0, w = 0, h = 0, tilt = 0, depth = 0] = info.eyes[i] ?? [];
    eyes.push(new THREE.Vector4(x, y, w, h));
    eyesMore.push(new THREE.Vector2(THREE.MathUtils.degToRad(tilt), depth));
  }
  return litMaterial(MODEL_BODY, {
    functions: EYELIDS,
    vertexColors: true,
    uniforms: {
      blink: { value: 0 },
      pointed: { value: info.pointed ? 1 : 0 },
      lidColour: { value: new THREE.Vector3(...info.lid.map((c) => c / 255)) },
      glints: { value: new THREE.Vector4(...(info.glints ?? [0, 0, 0, 0])) },
      eyes: { value: eyes },
      eyesMore: { value: eyesMore },
    },
  });
}

const random = ([low, high]) => low + Math.random() * (high - low);

export class Monster {
  constructor(name, model, cell) {
    this.name = name;
    this.manner = { ...DEFAULT, ...MONSTERS[name] };
    this.wanderer = new Wanderer(cell, this.manner.walk);
    this.material = modelMaterial(this.manner);
    model.traverse((part) => {
      if (part.isMesh) part.material = this.material;
    });

    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = Math.min(MONSTER_HEIGHT / size.y, MONSTER_WIDTH / Math.max(size.x, size.z));
    model.scale.setScalar(scale);
    model.position.y = -bounds.min.y * scale; // feet on the ground
    this.body = new THREE.Group(); // moves while the monster breathes and hops
    this.body.add(model);
    this.object = new THREE.Group();
    this.object.add(this.body);
    this.object.position.set(this.wanderer.x, 0, this.wanderer.z);

    this.age = Math.random() * 10;
    this.hopAge = null;
    this.attention = 0;
    this.blinkAge = null;
    this.blinkWait = Math.random() * BLINK_PAUSE[1];
  }

  get x() { return this.wanderer.x; }

  get z() { return this.wanderer.z; }

  hop() {
    this.hopAge ??= 0;
  }

  updateBlink(dt) {
    const { blink } = this.material.uniforms;
    if (this.blinkAge === null) {
      this.blinkWait -= dt;
      if (this.blinkWait <= 0) this.blinkAge = 0;
      return;
    }
    this.blinkAge += dt;
    const progress = this.blinkAge / this.manner.blinkTime;
    if (progress >= 1) {
      blink.value = 0;
      this.blinkAge = null;
      this.blinkWait = Math.random() < DOUBLE_BLINK ? 0.12 : random(BLINK_PAUSE);
    } else {
      blink.value = Math.min(1, 1.6 * Math.sin(Math.PI * progress));
    }
  }

  updateBody(dt) {
    this.age += dt;
    const m = this.manner;
    const t = m.jerky ? Math.floor(this.age * m.jerky) / m.jerky : this.age;
    const angle = 2 * Math.PI * m.speed * t;
    const wave = Math.sin(angle);
    let lift = m.bounce * (m.float ? 0.5 + 0.5 * wave : Math.abs(wave));
    let stretch = m.breathe * Math.sin(angle * 1.5);
    if (this.hopAge !== null) {
      this.hopAge += dt;
      const progress = this.hopAge / HOP_TIME;
      if (progress >= 1) {
        this.hopAge = null;
      } else {
        lift += HOP_HEIGHT * Math.sin(Math.PI * progress);
        stretch += 0.12 * Math.sin(2 * Math.PI * progress);
      }
    }
    this.body.position.y = lift;
    this.body.scale.set(1 - stretch / 2, 1 + stretch, 1 - stretch / 2);
    this.body.rotation.z = THREE.MathUtils.degToRad(m.sway * wave);
    this.body.rotation.y = THREE.MathUtils.degToRad(m.wiggle * Math.sin(angle * 0.7));
  }

  update(grid, dt, others, player) {
    this.updateBlink(dt);
    this.updateBody(dt);

    const distance = Math.hypot(player.x - this.x, player.z - this.z);
    const watching = distance < WATCH_RANGE && inSight(grid, this.x, this.z, player.x, player.z);
    const near = watching && distance < STOP_RANGE;
    this.attention = near ? Math.min(this.attention + dt, STOP_PATIENCE)
      : Math.max(this.attention - dt, 0);
    const looking = near && this.attention < STOP_PATIENCE;
    const walked = looking ? null : this.wanderer.update(grid, dt, others, player);
    this.object.position.set(this.x, 0, this.z);

    // Look where it is going, or at the player
    const toward = walked ?? (watching ? [player.x - this.x, player.z - this.z] : null);
    if (!toward) return;
    const turn = Math.atan2(toward[0], toward[1]) - this.object.rotation.y;
    this.object.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn))
      * Math.min(1, this.manner.turn * dt);
  }
}

export async function createMonsters(scene, cells) {
  const loader = new GLTFLoader();
  return Promise.all(Object.keys(MONSTERS).slice(0, cells.length).map(async (name, i) => {
    const gltf = await loader.loadAsync(`assets/monsters/${name}.glb`);
    const monster = new Monster(name, gltf.scene, cells[i]);
    scene.add(monster.object);
    return monster;
  }));
}
