// Puts the game together and handles the controls.
import * as THREE from 'three';
import { CELL_SIZE, generateMaze, monsterCells, movePlayer } from './maze.js';
import { createScenery } from './scenery.js';
import { MONSTERS, createMonsters } from './monsters.js';
import { createSounds } from './sounds.js';
import { createHud } from './hud.js';

const EYE_HEIGHT = 1.6;
const MOVE_SPEED = 6;
const TURN_SPEED = 2.1; // radians per second, arrow keys
const MOUSE_SENSITIVITY = 0.0022;
// Walking motion
const STEP_LENGTH = 2.2;
const SWAY_SIDEWAYS = 0.09;
const SWAY_UP_DOWN = 0.07;
const SWAY_TILT = 0.8; // degrees

export async function createGame(container) {
  const grid = generateMaze();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  camera.rotation.order = 'YXZ';

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.autoClear = false;
  container.appendChild(renderer.domElement);

  const scenery = await createScenery(scene, grid);
  const monsters = await createMonsters(
    scene, monsterCells(grid, Object.keys(MONSTERS).length));
  const sounds = await createSounds(monsters);
  const hud = createHud(container, grid, monsters);

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    for (const view of [camera, hud.camera]) {
      view.aspect = window.innerWidth / window.innerHeight;
      view.updateProjectionMatrix();
    }
  };
  window.addEventListener('resize', resize);
  resize();

  // yaw 0 looks towards -z; face down an open corridor from the start cell
  const player = {
    x: 1.5 * CELL_SIZE,
    z: 1.5 * CELL_SIZE,
    yaw: grid[1][2] === 0 ? -Math.PI / 2 : Math.PI,
    pitch: 0,
  };
  const keys = new Set();
  const walk = { stride: 0.5, steps: 0, amount: 0, shake: true };

  // Counts footsteps and moves the view as if walking
  function sway(dt, distance) {
    const moving = distance > MOVE_SPEED * dt * 0.2;
    if (moving) {
      walk.stride += distance / STEP_LENGTH;
      while (walk.stride >= walk.steps + 1) {
        walk.steps += 1;
        sounds.step(walk.steps);
      }
    } else if (!walk.amount) {
      walk.stride = walk.steps + 0.5;
    }
    walk.amount = THREE.MathUtils.clamp(walk.amount + (moving ? 6 : -6) * dt, 0, 1);

    const strength = walk.shake ? walk.amount : 0;
    const side = Math.sin(walk.stride * Math.PI);
    const across = side * SWAY_SIDEWAYS * strength;
    camera.position.set(
      player.x + Math.cos(player.yaw) * across,
      EYE_HEIGHT + (Math.abs(side) - 0.5) * SWAY_UP_DOWN * strength,
      player.z - Math.sin(player.yaw) * across);
    camera.rotation.set(player.pitch, player.yaw,
      -THREE.MathUtils.degToRad(side * SWAY_TILT * strength));
  }

  function update(dt) {
    const held = (...codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);
    player.yaw += (held('ArrowLeft') - held('ArrowRight')) * TURN_SPEED * dt;

    const [oldX, oldZ] = [player.x, player.z];
    const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    const strafe = held('KeyD') - held('KeyA');
    const length = Math.hypot(forward, strafe);
    if (length) {
      const step = (MOVE_SPEED * dt) / length;
      const sin = Math.sin(player.yaw);
      const cos = Math.cos(player.yaw);
      movePlayer(grid, player, monsters,
        (-sin * forward + cos * strafe) * step,
        (-cos * forward - sin * strafe) * step);
    }
    sway(dt, Math.hypot(player.x - oldX, player.z - oldZ));

    const wanderers = monsters.map((monster) => monster.wanderer);
    for (const monster of monsters) monster.update(grid, dt, wanderers, player);

    const fresh = hud.update(dt, player);
    for (const monster of fresh) sounds.meet(monster, hud.found.size === monsters.length);
    sounds.update(dt, player);
    scenery.update(dt, camera);
  }

  function render() {
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(hud.scene, hud.camera);
  }

  function press(code) {
    if (code === 'KeyM') hud.toggleMap();
    if (code === 'KeyN') sounds.toggle();
    if (code === 'KeyB') walk.shake = !walk.shake;
    if (code === 'KeyL') hud.announce(`Lighting: ${scenery.nextMood()}`);
  }

  function run(message) {
    const canvas = renderer.domElement;
    let playing = false;
    message.innerHTML = 'Click to play<br>Find all the monsters. The arrow shows the way.';
    message.addEventListener('click', () => canvas.requestPointerLock());
    document.addEventListener('pointerlockchange', () => {
      playing = document.pointerLockElement === canvas;
      message.hidden = playing;
      keys.clear();
      if (playing) sounds.resume();
      else sounds.suspend();
    });
    document.addEventListener('mousemove', (event) => {
      if (!playing) return;
      player.yaw -= event.movementX * MOUSE_SENSITIVITY;
      player.pitch = THREE.MathUtils.clamp(
        player.pitch - event.movementY * MOUSE_SENSITIVITY, -1.4, 1.4);
    });
    window.addEventListener('keydown', (event) => {
      if (!playing) return;
      keys.add(event.code);
      if (!event.repeat) press(event.code);
      if (event.code.startsWith('Arrow')) event.preventDefault();
    });
    window.addEventListener('keyup', (event) => keys.delete(event.code));
    window.addEventListener('blur', () => keys.clear());

    update(0);
    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      // A long frame must not jump through a wall
      const dt = Math.min(clock.getDelta(), 0.05);
      if (playing) update(dt); // paused while the mouse is free
      render();
    });
  }

  return {
    grid, scenery, monsters, sounds, hud, player, camera, walk, keys, update, render, press, run,
  };
}
